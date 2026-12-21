// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { discoverSpecs } from './lib/app-test-shards.mjs';
import { vitestNameForSpec } from './lib/spec-timings.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DURATIONS = join(APP_ROOT, 'scripts/frontend-test-durations.json');
// A spec with no saved weight weighs one unit, so its drift moves by exactly |new time - 1 s|
// whatever the checked-in file holds. Sorted, so the choice does not follow filesystem order.
const SAVED = JSON.parse(readFileSync(DURATIONS, 'utf8')).files;
const SPEC = discoverSpecs(join(APP_ROOT, 'src/app'), APP_ROOT)
  .filter((file) => !(file in SAVED))
  .sort()[0];

// The refresh CLI end to end (#7638). Every case is read-only: none passes --write, and the
// rejected inputs fail before any gh call, so nothing reaches the network or the checked-in files.
describe('refresh-test-durations CLI', () => {
  let scratch;
  beforeEach(() => {
    scratch = mkdtempSync(join(tmpdir(), 'refresh-durations-'));
  });
  afterEach(() => {
    rmSync(scratch, { recursive: true, force: true });
  });

  // GITHUB_OUTPUT always points into the scratch directory, so a CI run of this spec never
  // appends to the job's own step outputs.
  function run(...args) {
    const env = { ...process.env, GITHUB_OUTPUT: join(scratch, 'github-output') };
    return spawnSync(process.execPath, [join(APP_ROOT, 'scripts/refresh-test-durations.mjs'), ...args], { cwd: APP_ROOT, encoding: 'utf8', env });
  }

  /** The `drift=` the last run wrote to its step outputs. */
  function lastDrift() {
    const lines = readFileSync(join(scratch, 'github-output'), 'utf8').trim().split('\n');
    return lines.filter((line) => line.startsWith('drift=')).at(-1);
  }

  /** A log directory holding one Vitest per-file summary line per `[name, ms]`. */
  function logDir(name, lines) {
    const dir = join(scratch, name);
    mkdirSync(dir);
    writeFileSync(join(dir, 'shard.log'), lines.map(([spec, ms]) => ` ✓  lfx-one  ${spec} (3 tests) ${ms}ms`).join('\n'));
    return dir;
  }

  it.each([
    ['no source', [], 'Pass --run <run-id> or --logs <dir>'],
    ['--run mixed with --logs', ['--run', '1', '--logs', '.'], 'Pass --run <run-id> or --logs <dir>'],
    ['a non-numeric run id', ['--run', 'abc'], '--run takes a numeric workflow run id, not abc.'],
    ['a --run with no id', ['--run', '1', '--run'], '--run takes a numeric workflow run id, not nothing.'],
    ['a --logs with no directory', ['--logs'], '--logs takes a directory.'],
    ['the same run twice', ['--run', '5', '--run', '5'], 'Each --run or --logs may be given once.'],
    ['a budget baseline from several runs', ['--run', '1', '--run', '2', '--write-budget-baseline'], '--write-budget-baseline reads one run'],
  ])('rejects %s', (_label, args, message) => {
    const result = run(...args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
  });

  it('takes the median across repeated --logs and leaves the weights file alone without --write', () => {
    const before = readFileSync(DURATIONS, 'utf8');
    const fast = logDir('fast', [[vitestNameForSpec(SPEC), 4_000]]);
    const slow = logDir('slow', [
      [vitestNameForSpec(SPEC), 8_000],
      ['spec-app-deleted-long-ago.component.spec.js', 9_000],
    ]);

    const result = run('--logs', fast, '--logs', slow);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('[durations] 1 spec timings, median of 2 runs,');
    expect(result.stdout).toContain('ignoring 1 spec(s) no longer in src/app: spec-app-deleted-long-ago.component.spec.js');
    expect(readFileSync(DURATIONS, 'utf8')).toBe(before);
  });

  // The two single runs differ by 18 s of weight, far above drift's 0.001 rounding.
  it('weighs a spec at its median: 4 s and 40 s drift exactly like one 22 s run', () => {
    const spec = vitestNameForSpec(SPEC);
    expect(run('--logs', logDir('a', [[spec, 4_000]]), '--logs', logDir('b', [[spec, 40_000]])).status).toBe(0);
    const median = lastDrift();
    expect(run('--logs', logDir('c', [[spec, 22_000]])).status).toBe(0);
    expect(lastDrift()).toBe(median);
    expect(run('--logs', logDir('d', [[spec, 4_000]])).status).toBe(0);
    expect(lastDrift()).not.toBe(median);
  });

  it('names the run with no readable timings', () => {
    const result = run('--logs', logDir('good', [[vitestNameForSpec(SPEC), 4_000]]), '--logs', logDir('empty', []));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No per-file timings found in local logs in empty (1 files).');
  });
});
