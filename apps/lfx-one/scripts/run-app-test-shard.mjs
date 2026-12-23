#!/usr/bin/env node
// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { createAppTestShards, discoverSpecs, parseShard } from './lib/app-test-shards.mjs';
import { budgetBlocks, checkSpecBudget, formatViolation } from './lib/check-spec-budget.mjs';
import { attachSpecPaths, missingSpecs, parseVitestFileLines } from './lib/spec-timings.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SPEC_GLOB = 'src/app/**/*.spec.ts';

try {
  const [value, ...options] = process.argv.slice(2);
  if (options.length > 1 || options.some((option) => option !== '--list')) {
    throw new Error('Usage: node scripts/run-app-test-shard.mjs index/count [--list]');
  }
  const { index, count } = parseShard(value);
  const angular = JSON.parse(readFileSync(join(APP_ROOT, 'angular.json'), 'utf8'));
  const target = angular.projects['lfx-one'].architect.test;
  // Match the unsharded target exactly. A changed collection contract needs a corresponding
  // discovery update, not a green CI run that silently leaves new patterns untested.
  if (
    target.builder !== '@angular/build:unit-test' ||
    JSON.stringify(target.options.include) !== JSON.stringify([SPEC_GLOB]) ||
    (target.options.exclude?.length ?? 0) > 0 ||
    target.defaultConfiguration
  ) {
    throw new Error('Angular test discovery changed; update shard discovery to match before running CI.');
  }
  const files = discoverSpecs(join(APP_ROOT, 'src/app'), APP_ROOT);
  const { files: durations } = JSON.parse(readFileSync(join(APP_ROOT, 'scripts/frontend-test-durations.json'), 'utf8'));
  const shards = createAppTestShards(files, count, durations);
  for (const [offset, shard] of shards.entries()) {
    console.log(`[test:app] shard ${offset + 1}/${count}: ${shard.files.length} specs, estimated weight ${shard.seconds.toFixed(1)}s`);
  }
  const selected = shards[index - 1].files;
  if (options.includes('--list')) {
    console.log(selected.join('\n'));
  } else {
    const tsConfigDir = writeShardTsConfig(target.options.tsConfig, selected);
    // A signal ends Node without running `finally`. Clean up, then re-raise it so the runner
    // still exits as interrupted (the handler is gone, so the default action applies).
    const onSignal = (signal) => {
      rmSync(tsConfigDir, { recursive: true, force: true });
      process.kill(process.pid, signal);
    };
    process.once('SIGINT', onSignal).once('SIGTERM', onSignal);
    let result;
    try {
      result = await runShard(selected, `${index}/${count}`, join(tsConfigDir, 'tsconfig.json'));
    } finally {
      process.off('SIGINT', onSignal).off('SIGTERM', onSignal);
      rmSync(tsConfigDir, { recursive: true, force: true });
    }
    const { status, output } = result;
    // Only a completed run has timings to check. A compile error or crash already fails the
    // shard, and checking its output would wrongly blame the timing parser.
    if (status !== 0) console.error('[test:app] Spec runtime budget not checked: the test run did not complete successfully.');
    const budgetFailed = status === 0 && checkBudget(output, selected);
    process.exitCode = status === 0 && budgetFailed ? 1 : (status ?? 1);
  }
} catch (error) {
  console.error(`[test:app] ${error.message}`);
  process.exitCode = 1;
}

/**
 * Writes a tsconfig to a temp directory that extends the test target's config but lists only this
 * shard's specs (#6789). Every other entry of the base `include` (the .d.ts globs and the providers
 * file) carries over. Without this, Angular analyzes all app specs in every shard. Returns the directory.
 */
function writeShardTsConfig(baseName, selected) {
  const base = join(APP_ROOT, baseName);
  const { config, error } = ts.readConfigFile(base, ts.sys.readFile);
  if (error) throw new Error(`Could not read ${baseName}: ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`);
  if (config.files || !config.include?.includes(SPEC_GLOB)) {
    throw new Error(`${baseName} no longer includes ${SPEC_GLOB} without files; update the shard tsconfig to match.`);
  }
  const dir = mkdtempSync(join(tmpdir(), 'lfx-one-shard-'));
  // The config lives outside the app, so every path is absolute.
  const shardConfig = {
    extends: base,
    files: selected.map((file) => join(APP_ROOT, file)),
    // Always set: an omitted include is inherited from the base and brings every spec back.
    include: config.include.filter((pattern) => pattern !== SPEC_GLOB).map((pattern) => join(APP_ROOT, pattern)),
  };
  writeFileSync(join(dir, 'tsconfig.json'), `${JSON.stringify(shardConfig, null, 2)}\n`);
  return dir;
}

/**
 * Keep Angular compilation and TestBed initialization; plain Vitest cannot run these specs.
 * Stdout is mirrored live and kept, so the per-file timing lines can be checked afterwards.
 */
function runShard(selected, label, tsConfig) {
  return new Promise((resolvePromise, reject) => {
    // Piping stdout would otherwise turn colours off for a developer running a shard locally.
    const env = process.stdout.isTTY && !('FORCE_COLOR' in process.env) ? { ...process.env, FORCE_COLOR: '1' } : process.env;
    // The builder joins tsConfig onto the workspace root, so it has to be relative.
    const args = ['test:app', '--watch=false', `--ts-config=${relative(APP_ROOT, tsConfig)}`, ...selected.map((file) => `--include=${file}`)];
    const child = spawn('yarn', args, {
      cwd: APP_ROOT,
      env,
      stdio: ['inherit', 'pipe', 'inherit'],
      shell: false,
    });
    const chunks = [];
    child.stdout.on('data', (chunk) => {
      chunks.push(chunk);
      process.stdout.write(chunk);
    });
    child.on('error', reject);
    child.on('close', (status, signal) => {
      if (signal) console.error(`[test:app] shard ${label} was killed by ${signal}.`);
      resolvePromise({ status, output: Buffer.concat(chunks).toString('utf8') });
    });
  });
}

/** Returns true when the shard must fail on the per-file runtime budget (#5980); see budgetBlocks. */
function checkBudget(output, selected) {
  const { matched, unknown } = attachSpecPaths(parseVitestFileLines(output), selected);
  if (unknown.length > 0) console.log(`[test:app] timings for specs outside this shard were ignored: ${unknown.join(', ')}`);
  if (matched.length === 0) {
    console.error('[test:app] Found no per-file Vitest timings in the shard output, so the runtime budget could not be checked. Update scripts/lib/spec-timings.mjs to match the new output.');
    return true;
  }
  const missing = missingSpecs(matched, selected);
  if (missing.length > 0) {
    const shown = missing.slice(0, 10).join(', ');
    console.error(
      `[test:app] No Vitest timing line for ${missing.length} of ${selected.length} specs in this shard, so their runtime budget could not be checked: ` +
        `${shown}${missing.length > 10 ? ', ...' : ''}. Update scripts/lib/spec-timings.mjs to match the output.`
    );
    return true;
  }
  const { files: baseline } = JSON.parse(readFileSync(join(APP_ROOT, 'scripts/spec-budget-baseline.json'), 'utf8'));
  const violations = checkSpecBudget(matched, baseline);
  const blocks = budgetBlocks(process.env.GITHUB_EVENT_NAME);
  for (const violation of violations) {
    const message = formatViolation(violation);
    console.error(`[test:app] Spec runtime budget${blocks ? '' : ` (warning only on ${process.env.GITHUB_EVENT_NAME} runs)`}: ${message}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::${blocks ? 'error' : 'warning'} file=apps/lfx-one/${violation.file},title=Spec runtime budget::${message}`);
  }
  if (violations.length === 0) console.log(`[test:app] Spec runtime budget: ${matched.length} spec files checked, all within budget.`);
  return blocks && violations.length > 0;
}
