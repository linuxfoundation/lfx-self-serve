#!/usr/bin/env node
// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The type-check half of `yarn check-types` for apps/lfx-one (#7078). `docs:build` runs first in the
 * package script, since the app projects import its generated manifest.
 *
 * Locally the four projects run one after another and stop at the first failure, as the old `&&`
 * chain did, so a laptop running the pre-commit hook never holds more than one `tsc` (about 3 GB each).
 * The Static Checks (types) job sets CHECK_TYPES_PARALLEL=true to run them in two lanes at once:
 * `tsc` is single-threaded and the runner has four cores and 16 GB.
 */

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Each `name` is the tsbuildinfo file the CI tsc cache restores and saves, so renaming one starts it cold.
export const TSC_PROJECTS = [
  { name: 'lfx-one-app', project: 'tsconfig.app.json' },
  { name: 'lfx-one-spec', project: 'tsconfig.spec.json' },
  { name: 'lfx-one-server-spec', project: 'tsconfig.server-spec.json' },
  { name: 'lfx-one-stories', project: '.storybook/tsconfig.stories.json' },
];

// Balanced on cold local timings: spec 15.2s + stories 2.5s against app 12.1s + server-spec 10.6s.
// Each lane holds at most one tsc, so the job peaks at about 7 GB.
export const PARALLEL_LANES = [
  ['lfx-one-app', 'lfx-one-server-spec'],
  ['lfx-one-spec', 'lfx-one-stories'],
];

/** The tsc arguments for one project, relative to apps/lfx-one. */
export function tscArgs({ project, name }) {
  return ['--noEmit', '-p', project, '--incremental', '--tsBuildInfoFile', `../../node_modules/.cache/tsc/${name}.tsbuildinfo`];
}

/** One lane of every project in order, or the parallel lanes when `parallel` is set. */
export function planLanes(parallel) {
  if (!parallel) return [TSC_PROJECTS];
  const byName = new Map(TSC_PROJECTS.map((project) => [project.name, project]));
  return PARALLEL_LANES.map((lane) => lane.map((name) => byName.get(name)));
}

/**
 * Runs the lanes at once and each lane's projects in order, stopping a lane at its first failure.
 * `runOne(project)` resolves to the process exit code. Resolves to 0 only when every project passed.
 */
export async function runLanes(lanes, runOne) {
  const results = await Promise.all(
    lanes.map(async (lane) => {
      for (const project of lane) {
        const code = await runOne(project);
        if (code !== 0) return code;
      }
      return 0;
    })
  );
  return results.find((code) => code !== 0) ?? 0;
}

// Parallel runs buffer each tsc's output and print it in one piece, so two projects' errors never interleave.
function runTsc(project, { buffered }) {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  const started = Date.now();
  return new Promise((done) => {
    const child = spawn(process.execPath, [tsc, ...tscArgs(project)], { cwd: APP_ROOT, stdio: buffered ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
    const chunks = [];
    if (buffered) {
      child.stdout.on('data', (chunk) => chunks.push(chunk));
      child.stderr.on('data', (chunk) => chunks.push(chunk));
    }
    child.on('error', (error) => {
      chunks.push(Buffer.from(`${error.message}\n`));
      finish(1);
    });
    child.on('close', (code, signal) => finish(code ?? (signal ? 1 : 0)));

    let finished = false;
    function finish(code) {
      if (finished) return;
      finished = true;
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      process.stdout.write(`[check-types] tsc -p ${project.project}: ${code === 0 ? 'ok' : `exit ${code}`} in ${seconds}s\n`);
      if (chunks.length) process.stdout.write(Buffer.concat(chunks));
      done(code);
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const parallel = process.env.CHECK_TYPES_PARALLEL === 'true';
  process.exitCode = await runLanes(planLanes(parallel), (project) => runTsc(project, { buffered: parallel }));
}
