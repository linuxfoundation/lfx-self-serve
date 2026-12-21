// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Rebuild frontend-test-durations.json from the shards' per-file timings (#5980). Pure; the
// CLI in scripts/refresh-test-durations.mjs fetches the logs and writes the file.

/** Only files at least this slow get a weight; every other spec costs the planner one unit. */
export const MIN_WEIGHT_SECONDS = 3;
/**
 * The refresh workflow asks for a new file when the weights moved by this much or more. Weights are
 * the median of 4 runs (#7638): run-to-run noise then peaks near 17%. Crossing 25% takes a
 * suite-wide slowdown of 25%, or about the 16 heaviest specs doubling; one spec doubling moves
 * the total only about 3%, which the per-file runtime budget catches instead.
 */
export const DRIFT_THRESHOLD = 0.25;

/** Whether weights that moved by `drift` call for a refresh: at the threshold counts. */
export function hasDrifted(drift) {
  return drift >= DRIFT_THRESHOLD;
}

/**
 * Where the timings came from, for the files' notes: one run, or the median across several.
 *
 * @param {{ sha?: string, ref?: string }[]} sources - One per run, in the order given.
 */
export function describeSources(sources) {
  const commits = sources.flatMap(({ sha, ref }) => (sha ? [`${ref} at ${sha.slice(0, 10)}`] : []));
  const at = commits.length > 0 ? ` (${commits.join(', ')})` : '';
  return sources.length === 1 ? `in the source run${at}` : `as the median of the ${sources.length} source runs${at}`;
}

/**
 * One timing per spec: the median of its time across runs, so one slow or fast runner does not
 * move the weights (#7638). A spec missing from some runs (added or split since) takes the
 * median of the runs that have it. Within a run, a duplicate keeps the slower timing, as
 * buildTestDurations does. `tests` comes from the first run that has the spec, so pass the
 * newest run first.
 *
 * @param {{ file: string, tests: number, ms: number }[][]} runs - Matched timings per run.
 * @returns {{ file: string, tests: number, ms: number }[]}
 */
export function medianTimings(runs) {
  const byFile = new Map();
  for (const timings of runs) {
    const slowest = new Map();
    for (const timing of timings) if (timing.ms > (slowest.get(timing.file)?.ms ?? -1)) slowest.set(timing.file, timing);
    for (const [file, { tests, ms }] of slowest) {
      const entry = byFile.get(file) ?? { tests, times: [] };
      entry.times.push(ms);
      byFile.set(file, entry);
    }
  }
  return [...byFile].map(([file, { tests, times }]) => ({ file, tests, ms: median(times) }));
}

/** @param {number[]} values - At least one. */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Seconds per spec file for every file that ran for 3 s or longer, rounded to 0.1 s and
 * sorted by path, which is the format #5985 and #6098 used.
 *
 * @param {{ file: string, ms: number }[]} timings
 * @returns {Record<string, number>}
 */
export function buildTestDurations(timings) {
  const slowest = new Map();
  for (const { file, ms } of timings) slowest.set(file, Math.max(ms, slowest.get(file) ?? 0));
  const entries = [...slowest]
    .filter(([, ms]) => ms >= MIN_WEIGHT_SECONDS * 1000)
    .map(([file, ms]) => [file, Math.round(ms / 100) / 10])
    .sort(([a], [b]) => (a < b ? -1 : Number(a > b)));
  return Object.fromEntries(entries);
}

/**
 * How far the planner's weights moved: the summed absolute change over the summed old weight,
 * across every file in either map. A file missing from a map weighs one unit, as it does in
 * createAppTestShards, so a spec crossing the 3 s line counts only by how far it crossed.
 *
 * @param {Record<string, number>} previous
 * @param {Record<string, number>} next
 */
export function weightDrift(previous, next) {
  let moved = 0;
  let total = 0;
  for (const file of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    const before = previous[file] ?? 1;
    moved += Math.abs((next[file] ?? 1) - before);
    total += before;
  }
  return total === 0 ? 0 : moved / total;
}

/**
 * One `[id, conclusion]` per job name: the row from its highest run attempt. The jobs API with
 * `filter=all` returns every attempt, and a "re-run failed jobs" leaves the passed shards only
 * on the earlier attempt.
 *
 * @param {string[][]} rows - `[name, runAttempt, id, conclusion]` per job and attempt.
 */
export function latestAttempts(rows) {
  const latest = new Map();
  for (const [name, attempt, id, conclusion] of rows) {
    const previous = latest.get(name);
    if (!previous || Number(attempt) > previous.attempt) latest.set(name, { attempt: Number(attempt), id, conclusion });
  }
  return [...latest.values()].map(({ id, conclusion }) => [id, conclusion]);
}

/**
 * `rebuilt` plus the `previous` entries of `keep` (specs with no timing line in the source logs),
 * sorted by path. Used for both the weights and the budget baseline, so a spec that went
 * unmeasured keeps what it had instead of losing its weight or its baseline exemption.
 *
 * @template T
 * @param {Record<string, T>} rebuilt
 * @param {Record<string, T>} previous
 * @param {string[]} keep
 * @returns {Record<string, T>}
 */
export function carryOver(rebuilt, previous, keep) {
  const merged = { ...rebuilt };
  for (const file of keep) if (Object.hasOwn(previous, file) && !Object.hasOwn(merged, file)) merged[file] = previous[file];
  return Object.fromEntries(Object.entries(merged).sort(([a], [b]) => (a < b ? -1 : Number(a > b))));
}
