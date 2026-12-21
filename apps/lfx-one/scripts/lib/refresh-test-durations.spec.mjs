// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { buildTestDurations, carryOver, describeSources, hasDrifted, latestAttempts, medianTimings, weightDrift } from './refresh-test-durations.mjs';

describe('medianTimings', () => {
  const run = (...timings) => timings.map(([file, ms, tests = 10]) => ({ file, tests, ms }));

  it.each([
    ['one run passes through', [run(['a', 5_000])], [{ file: 'a', tests: 10, ms: 5_000 }]],
    ['an odd count takes the middle time', [run(['a', 9_000]), run(['a', 4_000]), run(['a', 5_000])], [{ file: 'a', tests: 10, ms: 5_000 }]],
    ['an even count averages the middle two', [run(['a', 4_000]), run(['a', 30_000]), run(['a', 6_000]), run(['a', 5_000])], [{ file: 'a', tests: 10, ms: 5_500 }]],
    ['a spec in only some runs takes the median of those', [run(['a', 4_000], ['b', 8_000]), run(['a', 4_000]), run(['a', 4_000], ['b', 6_000])], [
      { file: 'a', tests: 10, ms: 4_000 },
      { file: 'b', tests: 10, ms: 7_000 },
    ]],
    ['a duplicate within a run keeps the slower timing', [run(['a', 2_000], ['a', 7_000]), run(['a', 5_000])], [{ file: 'a', tests: 10, ms: 6_000 }]],
    ['tests come from the first run that has the spec', [run(['a', 5_000, 12]), run(['a', 5_000, 9])], [{ file: 'a', tests: 12, ms: 5_000 }]],
    ['no runs', [], []],
  ])('%s', (_label, runs, expected) => {
    expect(medianTimings(runs)).toEqual(expected);
  });

  it('one outlier run does not move the weight', () => {
    const steady = [run(['a', 10_000]), run(['a', 10_400]), run(['a', 9_800])];
    expect(buildTestDurations(medianTimings([...steady, run(['a', 21_000])]))).toEqual({ a: 10.2 });
  });
});

describe('buildTestDurations', () => {
  it.each([
    ['drops files under 3 s', [{ file: 'a', ms: 2_999 }], {}],
    ['keeps exactly 3 s', [{ file: 'a', ms: 3_000 }], { a: 3 }],
    ['rounds to 0.1 s', [{ file: 'a', ms: 5_735 }], { a: 5.7 }],
    ['keeps the slower of duplicate timings', [{ file: 'a', ms: 4_000 }, { file: 'a', ms: 6_040 }], { a: 6 }],
  ])('%s', (_, timings, expected) => {
    expect(buildTestDurations(timings)).toEqual(expected);
  });

  it('sorts by path', () => {
    expect(Object.keys(buildTestDurations([{ file: 'b', ms: 5_000 }, { file: 'a', ms: 5_000 }]))).toEqual(['a', 'b']);
  });
});

describe('weightDrift', () => {
  it.each([
    ['unchanged', { a: 10 }, { a: 10 }, 0],
    ['one file doubles', { a: 10, b: 10 }, { a: 20, b: 10 }, 0.5],
    ['a file drops under 3 s counts down to one unit', { a: 10, b: 10 }, { b: 10 }, 0.45],
    ['a new slow file counts from one unit', { a: 10 }, { a: 10, b: 3 }, 2 / 11],
    ['empty maps', {}, {}, 0],
  ])('%s', (_, previous, next, expected) => {
    expect(weightDrift(previous, next)).toBeCloseTo(expected);
  });

  // #7638: twenty 40 s specs, so one spec is 5% of the weight.
  const suite = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`spec-${i}`, 40]));
  const scale = (weights, count, factor) => Object.fromEntries(Object.entries(weights).map(([file, seconds], i) => [file, i < count ? seconds * factor : seconds]));

  it.each([
    ['every spec 15% slower, about the noise of median-of-4 weights', scale(suite, 20, 1.15), false],
    ['one spec doubling, which the per-file budget catches instead', scale(suite, 1, 2), false],
    ['every spec 24% slower', scale(suite, 20, 1.24), false],
    ['every spec exactly 25% slower, the threshold itself', scale(suite, 20, 1.25), true],
    ['every spec 30% slower', scale(suite, 20, 1.3), true],
    ['six of twenty specs doubling', scale(suite, 6, 2), true],
  ])('%s: over the threshold is %s', (_label, next, over) => {
    expect(hasDrifted(weightDrift(suite, next))).toBe(over);
  });
});

describe('latestAttempts', () => {
  it.each([
    ['one attempt', [['Frontend Tests (1)', '1', '10', 'success']], [['10', 'success']]],
    [
      'a re-run of the failed shard keeps the passed shard from attempt 1',
      [
        ['Frontend Tests (1)', '1', '10', 'success'],
        ['Frontend Tests (2)', '1', '11', 'failure'],
        ['Frontend Tests (2)', '2', '21', 'success'],
      ],
      [
        ['10', 'success'],
        ['21', 'success'],
      ],
    ],
    ['a later failed attempt wins over an earlier pass', [['Frontend Tests (1)', '1', '10', 'success'], ['Frontend Tests (1)', '2', '20', 'failure']], [['20', 'failure']]],
  ])('%s', (_label, rows, expected) => {
    expect(latestAttempts(rows)).toEqual(expected);
  });
});

describe('carryOver', () => {
  it.each([
    ['nothing missing', { 'b.spec.ts': 5 }, { 'a.spec.ts': 9 }, [], { 'b.spec.ts': 5 }],
    ['an unmeasured spec keeps its saved entry', { 'b.spec.ts': 5 }, { 'a.spec.ts': 9 }, ['a.spec.ts'], { 'a.spec.ts': 9, 'b.spec.ts': 5 }],
    ['a measured spec is never overwritten by its saved entry', { 'a.spec.ts': 4 }, { 'a.spec.ts': 9 }, ['a.spec.ts'], { 'a.spec.ts': 4 }],
    ['a missing spec with no saved entry is not invented', { 'b.spec.ts': 5 }, {}, ['a.spec.ts'], { 'b.spec.ts': 5 }],
  ])('%s', (_label, rebuilt, previous, keep, expected) => {
    expect(carryOver(rebuilt, previous, keep)).toEqual(expected);
  });
});

describe('describeSources', () => {
  it.each([
    ['one run with its commit', [{ sha: '931b65ad7942b8e6', ref: 'main' }], 'in the source run (main at 931b65ad79)'],
    ['one local log directory', [{}], 'in the source run'],
    [
      'several runs, in the order given',
      [
        { sha: '1f8e9993b0f7eec2', ref: 'main' },
        { sha: '931b65ad7942b8e6', ref: 'main' },
      ],
      'as the median of the 2 source runs (main at 1f8e9993b0, main at 931b65ad79)',
    ],
    ['several local log directories', [{}, {}], 'as the median of the 2 source runs'],
  ])('%s', (_label, sources, expected) => {
    expect(describeSources(sources)).toBe(expected);
  });
});
