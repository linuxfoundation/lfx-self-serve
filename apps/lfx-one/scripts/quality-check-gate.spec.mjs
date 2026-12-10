// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { PARALLEL_LANES, TSC_PROJECTS, tscArgs } from './check-types.mjs';

// Execute the workflow's actual Node payload, not a second implementation of the gate logic.
const workflow = readFileSync(new URL('../../../.github/workflows/quality-check.yml', import.meta.url), 'utf8');
const gate = workflow.slice(workflow.indexOf('\n  quality-checks:'));
const script = /node <<'NODE'\n([\s\S]*?)\n\s*NODE/.exec(gate)?.[1];
const dependencies = ['guards', 'format', 'lint', 'types', 'build', 'unit-tests', 'frontend-tests'];

function run(results) {
  return spawnSync(process.execPath, ['-e', script], {
    env: { ...process.env, JOB_RESULTS: JSON.stringify(results) },
    encoding: 'utf8',
  });
}

function successfulJobs() {
  return Object.fromEntries(dependencies.map((name) => [name, { result: 'success' }]));
}

describe('aggregate Code Quality Checks gate', () => {
  it('always waits for every prerequisite job', () => {
    expect(gate).toContain('if: always()');
    expect(gate).toContain(`needs: [${dependencies.join(', ')}]`);
    expect(script).toBeTruthy();
  });

  // A job that runs after the gate (`needs: quality-checks`, like the commented-out e2e-tests) is not a prerequisite.
  it('gates every upstream job in the workflow', () => {
    const jobs = workflow.slice(workflow.indexOf('\njobs:\n')).split(/^(?=  [a-z][\w-]*:$)/m).slice(1);
    const upstream = jobs
      .filter((body) => !/^    needs:.*\bquality-checks\b/m.test(body))
      .map((body) => /^  ([\w-]+):/.exec(body)[1])
      .filter((id) => id !== 'quality-checks');
    expect(upstream.sort()).toEqual([...dependencies].sort());
  });

  it('succeeds when every prerequisite succeeds', () => {
    const result = run(successfulJobs());
    expect(result.status, result.stderr).toBe(0);
  });

  it.each(dependencies.flatMap((name) => ['failure', 'cancelled', 'skipped'].map((result) => [name, result])))('fails when %s reports %s', (name, result) => {
    const jobs = successfulJobs();
    jobs[name].result = result;
    expect(run(jobs).status).toBe(1);
  });
});

describe('CI cache safety contract', () => {
  function job(name) {
    const match = new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [a-z][\\w-]*:|$)`).exec(workflow);
    expect(match, `Missing ${name} job`).toBeTruthy();
    return match[1];
  }

  function step(body, name) {
    const match = new RegExp(`      - name: ${name}\\n([\\s\\S]*?)(?=\\n      - name:|$)`).exec(body);
    expect(match, `Missing ${name} step`).toBeTruthy();
    return match[1];
  }

  it('enables the compiler cache in CI without disabling the existing local cache', () => {
    const angular = JSON.parse(readFileSync(new URL('../angular.json', import.meta.url), 'utf8'));
    expect(angular.cli.cache.environment).toBe('all');
    expect(angular.cli.cache.enabled).not.toBe(false);
  });

  it('caches production compiler state, never validation success', () => {
    const body = job('build');
    const namespace = step(body, 'Compute Angular cache namespace');
    expect(namespace).toContain('${RUNNER_OS}-${RUNNER_ARCH}-node${NODE_VERSION}-${CONFIG_HASH}-production-');
    expect(namespace).toContain('NODE_VERSION: ${{ steps.node.outputs.node-version }}');
    expect(namespace).toContain("hashFiles('yarn.lock'");
    expect(namespace).toContain("'apps/lfx-one/angular.json'");

    const restore = step(body, 'Restore Angular compiler cache');
    expect(restore).toMatch(/uses: actions\/cache\/restore@[a-f0-9]{40}/);
    expect(restore).toContain('path: apps/lfx-one/.angular/cache');
    expect(restore).toContain('key: ${{ steps.angular-cache-key.outputs.prefix }}${{ github.sha }}');
    expect(restore).toContain('restore-keys: ${{ steps.angular-cache-key.outputs.prefix }}');

    const validationStep = step(body, 'Build project');
    expect(validationStep).toContain('run: yarn build');
    expect(validationStep).not.toMatch(/^\s+if:/m);

    const save = step(body, 'Save Angular compiler cache');
    expect(save).toContain("success() && steps.angular-cache.outputs.cache-hit != 'true'");
    expect(save).toContain('github.event.pull_request.head.repo.full_name == github.repository');
    expect(save).not.toContain("github.event_name == 'merge_group'");
    expect(save).toContain('key: ${{ steps.angular-cache.outputs.cache-primary-key }}');
    expect(body).not.toMatch(/path:.*(?:dist|\.turbo|test-results)/);
  });

  // Prettier's and tsc's caches hold per-file results, so a cache hit must never skip the check itself:
  // each tool re-checks every file whose content, options or tool version differ from the stored entry (#6787).
  it.each([
    {
      name: 'format',
      label: 'prettier',
      check: 'Check formatting',
      run: 'yarn format:check --cache --cache-strategy content --cache-location node_modules/.cache/prettier/format-check.json',
      path: 'node_modules/.cache/prettier',
      hashed: ["'.prettierrc.js'", "'.prettierignore'", "'apps/lfx-one/.prettierrc.js'", "'apps/lfx-one/.prettierignore'"],
    },
    {
      name: 'types',
      label: 'tsc',
      check: 'Type checking',
      run: 'yarn check-types',
      path: 'node_modules/.cache/tsc',
      hashed: ["'apps/*/package.json'", "'packages/*/package.json'", "'apps/lfx-one/tsconfig*.json'", "'apps/lfx-one/.storybook/tsconfig*.json'", "'packages/shared/tsconfig*.json'"],
    },
  ])('restores the $label cache without ever skipping the $name check', ({ name, label, check, run, path, hashed }) => {
    const body = job(name);
    expect(step(body, 'Setup Node.js')).toContain('id: node');

    const namespace = step(body, `Compute ${label} cache namespace`);
    expect(namespace).toContain(`${label}-ci-v1-\${RUNNER_OS}-\${RUNNER_ARCH}-node\${NODE_VERSION}-\${CONFIG_HASH}-`);
    expect(namespace).toContain('NODE_VERSION: ${{ steps.node.outputs.node-version }}');
    for (const file of ["'yarn.lock'", "'package.json'", ...hashed]) expect(namespace).toContain(file);

    const restore = step(body, `Restore ${label} cache`);
    expect(restore).toContain(`path: ${path}`);
    expect(restore).toContain(`key: \${{ steps.${label}-cache-key.outputs.prefix }}\${{ github.sha }}`);
    expect(restore).toContain(`restore-keys: \${{ steps.${label}-cache-key.outputs.prefix }}`);

    const validationStep = step(body, check);
    expect(validationStep).toContain(`run: ${run}\n`);
    expect(validationStep).not.toMatch(/^\s+if:/m);
    // A failing check must fail the job, or the save below would store its results.
    expect(validationStep).not.toContain('continue-on-error');

    const save = step(body, `Save ${label} cache`);
    expect(save).toContain(`success() && steps.${label}-cache.outputs.cache-hit != 'true'`);
    expect(save).toContain('github.event.pull_request.head.repo.full_name == github.repository');
    expect(save).not.toContain("github.event_name == 'merge_group'");
    expect(save).toContain(`path: ${path}`);
    expect(save).toContain(`key: \${{ steps.${label}-cache.outputs.cache-primary-key }}`);

    // The order matters: restore after install, so Yarn never prunes the restored cache, and save after the check.
    const order = ['Install dependencies', `Restore ${label} cache`, check, `Save ${label} cache`].map((stepName) => body.indexOf(`- name: ${stepName}\n`));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  // The caches only pay off when the commands the jobs run point at the cached paths.
  it('writes each cache where the job restores and saves it', () => {
    // Prettier's cache stays CI-only. After a run that hits a parse error, prettier 3.7 keeps the file's old
    // passing entry and records its new checksum, so the next local run would pass it. CI never saves a failed run.
    const root = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
    expect(root.scripts['format:check']).not.toContain('--cache');

    const app = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const shared = JSON.parse(readFileSync(new URL('../../../packages/shared/package.json', import.meta.url), 'utf8'));
    // apps/lfx-one's script runs its four projects through scripts/check-types.mjs (#7078).
    expect(app.scripts['check-types']).toBe('yarn docs:build && node scripts/check-types.mjs');
    const tscCalls = [...TSC_PROJECTS.map((project) => ['tsc', ...tscArgs(project)].join(' ')), shared.scripts['check-types'].trim()];
    expect(tscCalls).toHaveLength(5);
    for (const call of tscCalls) expect(call).toMatch(/ --incremental --tsBuildInfoFile \.\.\/\.\.\/node_modules\/\.cache\/tsc\/[\w-]+\.tsbuildinfo$/);
    expect(new Set(tscCalls.map((call) => call.split('--tsBuildInfoFile ')[1])).size).toBe(5);
  });

  it.each([
    ['build', 'Restore Angular compiler cache', 'Save Angular compiler cache'],
    ['format', 'Restore prettier cache', 'Save prettier cache'],
    ['types', 'Restore tsc cache', 'Save tsc cache'],
  ])('pins %s restore and save to the same immutable release with version comments', (name, restoreStep, saveStep) => {
    const body = job(name);
    const restore = /uses: actions\/cache\/restore@([a-f0-9]{40}) # (v\d+\.\d+\.\d+)/.exec(step(body, restoreStep));
    const save = /uses: actions\/cache\/save@([a-f0-9]{40}) # (v\d+\.\d+\.\d+)/.exec(step(body, saveStep));
    expect(restore).toBeTruthy();
    expect(save).toBeTruthy();
    expect(restore[1]).toBe(save[1]);
    expect(restore[2]).toBe(save[2]);
  });

  it('keeps every frontend shard unconditional and avoids unproven cache-transfer overhead', () => {
    const body = job('frontend-tests');
    expect(body).not.toContain('uses: actions/cache/');
    const validation = step(body, 'Run frontend shard');
    expect(validation).toContain('run: node scripts/run-app-test-shard.mjs');
    expect(validation).not.toMatch(/^\s+if:/m);
  });

  // Static Checks (types) is what fails a spec type error once the shard build stops checking (#6789).
  it('skips the shard build type check only while the types job still checks every app spec', () => {
    expect(step(job('frontend-tests'), 'Run frontend shard')).toMatch(/^\s+NG_BUILD_TYPE_CHECK: "0"$/m);
    expect(step(job('types'), 'Type checking')).toContain('run: yarn check-types');
    const app = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(app.scripts['check-types']).toContain('node scripts/check-types.mjs');
    expect(TSC_PROJECTS.map(({ project }) => project)).toContain('tsconfig.spec.json');
  });

  // The types job runs the app's projects in two lanes (#7078). Each project must sit in exactly one lane,
  // or the parallel run would skip it or check it twice.
  it('runs every app tsc project exactly once in the types job', () => {
    expect(step(job('types'), 'Type checking')).toMatch(/^\s+CHECK_TYPES_PARALLEL: "true"$/m);
    expect(PARALLEL_LANES.flat().sort()).toEqual(TSC_PROJECTS.map(({ name }) => name).sort());
  });
});
