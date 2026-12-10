// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { PARALLEL_LANES, TSC_PROJECTS, planLanes, runLanes, tscArgs } from './check-types.mjs';

const names = (lanes) => lanes.map((lane) => lane.map(({ name }) => name));

describe('check-types runner', () => {
  it('runs every project in one lane, in order, unless parallel lanes are asked for', () => {
    expect(names(planLanes(false))).toEqual([TSC_PROJECTS.map(({ name }) => name)]);
  });

  it('puts each project in exactly one parallel lane', () => {
    expect(names(planLanes(true))).toEqual(PARALLEL_LANES);
    expect(PARALLEL_LANES.flat().sort()).toEqual(TSC_PROJECTS.map(({ name }) => name).sort());
  });

  it('writes each project to its own tsbuildinfo under the shared tsc cache', () => {
    const files = TSC_PROJECTS.map((project) => tscArgs(project).at(-1));
    expect(new Set(files).size).toBe(TSC_PROJECTS.length);
    for (const file of files) expect(file).toMatch(/^\.\.\/\.\.\/node_modules\/\.cache\/tsc\/lfx-one-[\w-]+\.tsbuildinfo$/);
  });

  it('passes only when every project passes', async () => {
    const runs = [];
    const code = await runLanes(planLanes(true), async (project) => {
      runs.push(project.name);
      return 0;
    });
    expect(code).toBe(0);
    expect(runs.sort()).toEqual(TSC_PROJECTS.map(({ name }) => name).sort());
  });

  it('stops a lane at its first failure, finishes the other lane, and fails the run', async () => {
    const [[failing, skipped], other] = PARALLEL_LANES;
    const runs = [];
    const code = await runLanes(planLanes(true), async (project) => {
      runs.push(project.name);
      return project.name === failing ? 2 : 0;
    });
    expect(code).toBe(2);
    expect(runs).not.toContain(skipped);
    expect(runs).toEqual(expect.arrayContaining(other));
  });

  it('stops the sequential run at the first failure, as the old && chain did', async () => {
    const runs = [];
    const code = await runLanes(planLanes(false), async (project) => {
      runs.push(project.name);
      return project === TSC_PROJECTS[1] ? 1 : 0;
    });
    expect(code).toBe(1);
    expect(runs).toEqual([TSC_PROJECTS[0].name, TSC_PROJECTS[1].name]);
  });
});
