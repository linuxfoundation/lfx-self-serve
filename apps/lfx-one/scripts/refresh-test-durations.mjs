#!/usr/bin/env node
// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Rebuild scripts/frontend-test-durations.json from Quality Checks runs' Frontend Tests shard
// logs (#5980). Read-only unless --write is passed. Repeat --run (or --logs) to take each spec's
// median time across several runs, which keeps runner-to-runner noise out of the weights (#7638);
// the Frontend Test Weights workflow passes the last 4 green pushes to main.
//
//   node scripts/refresh-test-durations.mjs --run <run-id> [--run <run-id> ...] [--write]
//   node scripts/refresh-test-durations.mjs --logs <dir-of-job-logs> [--logs <dir> ...] [--write]
//
// --write-budget-baseline also rewrites scripts/spec-budget-baseline.json, from a single run only:
// its per-test budget pairs a spec's time with its test count, which a median across runs would
// take from different runs. That loosens the ratchet, so do it only when resetting the budget.

import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { discoverSpecs } from './lib/app-test-shards.mjs';
import { buildSpecBudgetBaseline } from './lib/check-spec-budget.mjs';
import { DRIFT_THRESHOLD, buildTestDurations, carryOver, latestAttempts, medianTimings, weightDrift } from './lib/refresh-test-durations.mjs';
import { attachSpecPaths, missingSpecs, parseVitestFileLines } from './lib/spec-timings.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DURATIONS = join(APP_ROOT, 'scripts/frontend-test-durations.json');
const BASELINE = join(APP_ROOT, 'scripts/spec-budget-baseline.json');
const REPO = process.env.GITHUB_REPOSITORY || 'linuxfoundation/lfx-self-serve';

try {
  const args = process.argv.slice(2);
  const values = (name) => args.flatMap((arg, at) => (arg === name ? [args[at + 1]] : []));
  const runIds = values('--run');
  const logDirs = values('--logs');
  if ((runIds.length > 0) === (logDirs.length > 0)) throw new Error('Pass --run <run-id> or --logs <dir> (either one repeated), not both.');
  const badRun = runIds.findIndex((runId) => !/^\d+$/.test(runId ?? ''));
  if (badRun !== -1) throw new Error(`--run takes a numeric workflow run id, not ${runIds[badRun] ?? 'nothing'}.`);
  if (logDirs.some((dir) => !dir)) throw new Error('--logs takes a directory.');
  if (new Set([...runIds, ...logDirs]).size !== runIds.length + logDirs.length) throw new Error('Each --run or --logs may be given once.');
  if (args.includes('--write-budget-baseline') && runIds.length + logDirs.length > 1) {
    throw new Error('--write-budget-baseline reads one run: its per-test budget needs time and test count from the same run.');
  }

  // Newest run first, so medianTimings takes each spec's test count from the latest code.
  const sources = runIds.length > 0 ? runIds.map(fetchRunLogs) : logDirs.map((dir) => readLogDir(resolve(dir)));
  const discovered = discoverSpecs(join(APP_ROOT, 'src/app'), APP_ROOT);
  const unknown = new Set();
  const perRun = sources.map(({ logs, source }) => {
    const attached = attachSpecPaths(
      logs.flatMap((text) => parseVitestFileLines(text)),
      discovered
    );
    if (attached.matched.length === 0) throw new Error(`No per-file timings found in ${source}. Did the Vitest output format change?`);
    for (const name of attached.unknown) unknown.add(name);
    return attached.matched;
  });
  const matched = medianTimings(perRun);
  if (unknown.size > 0) console.log(`[durations] ignoring ${unknown.size} spec(s) no longer in src/app: ${[...unknown].join(', ')}`);

  const current = JSON.parse(readFileSync(DURATIONS, 'utf8'));
  // A spec with no readable timing line keeps its saved weight rather than being dropped (it may
  // also be newer than the source runs). The count is printed so a parser gap is visible.
  const missing = missingSpecs(matched, discovered);
  const kept = missing.filter((file) => file in current.files);
  if (missing.length > 0) console.log(`[durations] ${missing.length} spec(s) had no timing line; kept the saved weight for ${kept.length}: ${kept.join(', ') || 'none'}`);
  const files = carryOver(buildTestDurations(matched), current.files, missing);
  const drift = weightDrift(current.files, files);
  const drifted = drift > DRIFT_THRESHOLD;
  const across = sources.length === 1 ? '' : `, median of ${sources.length} runs`;
  console.log(
    `[durations] ${matched.length} spec timings${across}, ${Object.keys(files).length} at 3s or more; weights moved ${(drift * 100).toFixed(1)}% ` +
      `(${drifted ? 'over' : 'within'} the ${DRIFT_THRESHOLD * 100}% threshold).`
  );
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `drift=${drift.toFixed(3)}\ndrifted=${drifted}\nthreshold=${DRIFT_THRESHOLD}\n`);
  const source = sources.length === 1 ? sources[0].source : sources.map((run) => run.source);

  if (args.includes('--write')) {
    const note = `Seconds of test time for every spec that ran for 3s or longer ${describeSources(sources)}, rounded to 0.1s. Regenerated by scripts/refresh-test-durations.mjs.`;
    writeFileSync(DURATIONS, `${JSON.stringify({ source, note, files }, null, 2)}\n`);
    console.log(`[durations] wrote ${relative(process.cwd(), DURATIONS)}`);
  }
  if (args.includes('--write-budget-baseline')) {
    const note = `Spec files over the runtime budget ${describeSources(sources)}, at their measured time plus 25% headroom. A listed file fails only if it gets slower than this. See docs/architecture/testing/unit-testing.md.`;
    const { files: savedBaseline } = JSON.parse(readFileSync(BASELINE, 'utf8'));
    const baseline = carryOver(buildSpecBudgetBaseline(matched), savedBaseline, missing);
    writeFileSync(BASELINE, `${JSON.stringify({ source, note, files: baseline }, null, 2)}\n`);
    console.log(`[durations] wrote ${relative(process.cwd(), BASELINE)}`);
  }
} catch (error) {
  console.error(`[durations] ${error.message}`);
  process.exitCode = 1;
}

/** Where the timings came from, for the file's note: one run, or the median across several. */
function describeSources(sources) {
  const at = ({ sha, ref }) => (sha ? `${ref} at ${sha.slice(0, 10)}` : undefined);
  const commits = sources.map(at).filter(Boolean);
  if (sources.length === 1) return `in the source run${commits.length ? ` (${commits[0]})` : ''}`;
  return `as the median of the ${sources.length} source runs${commits.length ? ` (${commits.join(', ')})` : ''}`;
}

function gh(...args) {
  return execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

/**
 * Every Frontend Tests job of the run must have passed, or the weights would miss whole shards.
 * The jobs API defaults to `filter=latest`, which after a "re-run failed jobs" omits the shards
 * that passed on an earlier attempt, so fetch every attempt and keep each job's latest one.
 */
function fetchRunLogs(runId) {
  const run = JSON.parse(gh(`repos/${REPO}/actions/runs/${runId}`));
  const rows = gh(
    '--paginate',
    `repos/${REPO}/actions/runs/${runId}/jobs?filter=all&per_page=100`,
    '--jq',
    '.jobs[] | select(.name | startswith("Frontend Tests")) | [.name, (.run_attempt // 1), .id, .conclusion] | @tsv'
  )
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('\t'));
  const jobs = latestAttempts(rows);
  if (jobs.length === 0) throw new Error(`Run ${runId} has no Frontend Tests jobs.`);
  const failed = jobs.filter(([, conclusion]) => conclusion !== 'success');
  if (failed.length > 0) throw new Error(`Run ${runId} has ${failed.length} Frontend Tests job(s) that did not succeed; use a green run.`);
  // Job logs carry Vitest's ANSI colours, which current gh refuses to print without this flag;
  // parseVitestFileLines strips them.
  const logs = jobs.map(([id]) => gh('--allow-escape-sequences', `repos/${REPO}/actions/jobs/${id}/logs`));
  // A pull request run's head_sha is its branch head, not a main commit, so name that branch.
  return { logs, source: run.html_url, sha: run.head_sha, ref: run.event === 'pull_request' ? `${run.head_branch} (pull request)` : run.head_branch };
}

function readLogDir(directory) {
  const names = readdirSync(directory).filter((name) => name.endsWith('.log') || name.endsWith('.txt'));
  if (names.length === 0) throw new Error(`No .log or .txt files in ${directory}.`);
  return { logs: names.map((name) => readFileSync(join(directory, name), 'utf8')), source: `local logs in ${basename(directory)} (${names.length} files)`, sha: undefined, ref: undefined };
}
