// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

import { createAppTestShards, parseShard } from './lib/app-test-shards.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('parseShard', () => {
  it('accepts one-based shards', () => {
    expect(parseShard('1/4')).toEqual({ index: 1, count: 4 });
    expect(parseShard('4/4')).toEqual({ index: 4, count: 4 });
  });

  it.each(['0/4', '5/4', '1/0', '1', '1/4oops', '-1/4', '1.5/4', '01/4', '1/9007199254740992', undefined])('rejects %s', (value) => {
    expect(() => parseShard(value)).toThrow();
  });
});

describe('createAppTestShards', () => {
  it('covers every file exactly once and does not depend on discovery order', () => {
    const files = ['new.spec.ts', 'c.spec.ts', 'a.spec.ts', 'b.spec.ts', 'd.spec.ts'];
    const plan = createAppTestShards(files, 4);
    expect(plan.flatMap((shard) => shard.files).sort()).toEqual([...files].sort());
    expect(plan.every((shard) => shard.files.length > 0)).toBe(true);
    expect(createAppTestShards([...files].reverse(), 4)).toEqual(plan);
  });

  it('balances expensive files instead of putting them in the same directory shard', () => {
    const files = ['a.spec.ts', 'b.spec.ts', 'c.spec.ts', 'new.spec.ts'];
    expect(createAppTestShards(files, 2, { 'a.spec.ts': 20, 'b.spec.ts': 19 })).toEqual([
      { files: ['a.spec.ts', 'new.spec.ts'], seconds: 21 },
      { files: ['b.spec.ts', 'c.spec.ts'], seconds: 20 },
    ]);
  });

  it('ignores timings for deleted files and uses a default for new files', () => {
    expect(createAppTestShards(['new.spec.ts'], 1, { 'deleted.spec.ts': 99 })).toEqual([{ files: ['new.spec.ts'], seconds: 1 }]);
  });

  it.each([0, -1, 1.5, 3, NaN])('rejects invalid or empty shard counts (%s)', (count) => {
    expect(() => createAppTestShards(['a.spec.ts', 'b.spec.ts'], count)).toThrow();
  });

  it('rejects empty discovery, duplicates, and invalid timing data', () => {
    expect(() => createAppTestShards([], 1)).toThrow();
    expect(() => createAppTestShards(['a', 'a'], 1)).toThrow('Duplicate');
    for (const value of [0, -1, NaN, Infinity, '10']) {
      expect(() => createAppTestShards(['a'], 1, { a: value })).toThrow('Invalid duration');
    }
  });
});

describe('shard CLI', () => {
  function run(...args) {
    return spawnSync(process.execPath, [join(APP_ROOT, 'scripts/run-app-test-shard.mjs'), ...args], { cwd: APP_ROOT, encoding: 'utf8' });
  }

  it('lists an exhaustive disjoint partition of the actual frontend specs without executing tests', () => {
    const selected = [1, 2, 3, 4].flatMap((index) => {
      const result = run(`${index}/4`, '--list');
      expect(result.status, result.stderr).toBe(0);
      const paths = result.stdout.split('\n').filter((line) => line.startsWith('src/'));
      expect(paths.length).toBeGreaterThan(0);
      return paths;
    });
    const disk = readdirSync(join(APP_ROOT, 'src/app'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.spec.ts'))
      .map((entry) => relative(APP_ROOT, join(entry.parentPath, entry.name)).split(sep).join('/'));
    expect(selected.sort()).toEqual(disk.sort());
    expect(new Set(selected).size).toBe(disk.length);
  });

  it('fails rather than ignoring invalid arguments', () => {
    expect(run('0/4', '--list').status).toBe(1);
    expect(run('1/4', '--unknown').status).toBe(1);
  });

  it.each(['SIGINT', 'SIGTERM'])('removes the temp tsconfig and still exits by %s when the runner is interrupted', async (signal) => {
    const work = mkdtempSync(join(tmpdir(), 'lfx-one-shard-spec-'));
    const bin = join(work, 'bin');
    const temp = join(work, 'tmp');
    const pidFile = join(work, 'yarn.pid');
    mkdirSync(bin);
    mkdirSync(temp);
    // A stand-in for yarn that records its pid and waits, so the runner is mid-shard when interrupted.
    writeFileSync(join(bin, 'yarn'), `#!/bin/sh\necho $$ > '${pidFile}'\nexec sleep 30\n`, { mode: 0o755 });
    const runner = spawn(process.execPath, [join(APP_ROOT, 'scripts/run-app-test-shard.mjs'), '1/30'], {
      cwd: APP_ROOT,
      env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, TMPDIR: temp },
      stdio: 'ignore',
    });
    const exited = new Promise((resolvePromise) => runner.on('exit', (code, received) => resolvePromise({ code, received })));
    try {
      await vi.waitFor(() => expect(existsSync(pidFile)).toBe(true), { timeout: 15_000, interval: 50 });
      expect(readdirSync(temp)).toEqual([expect.stringMatching(/^lfx-one-shard-/)]);
      runner.kill(signal);
      expect(await exited).toEqual({ code: null, received: signal });
      expect(readdirSync(temp)).toEqual([]);
    } finally {
      runner.kill('SIGKILL');
      if (existsSync(pidFile)) {
        try {
          process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL');
        } catch {
          // Already gone.
        }
      }
      rmSync(work, { recursive: true, force: true });
    }
  });

  it.each([{ include: ['src/**/*.spec.ts'] }, { exclude: ['src/app/shared/**'] }, { builder: 'another:builder' }, { defaultConfiguration: 'ci' }])(
    'fails closed when the Angular discovery contract changes (%j)',
    async (change) => {
      vi.resetModules();
      const fs = await vi.importActual('node:fs');
      vi.doMock('node:fs', () => ({
        ...fs,
        readFileSync: (file, encoding) => {
          const contents = fs.readFileSync(file, encoding);
          if (!file.endsWith('angular.json')) return contents;
          const config = JSON.parse(contents);
          const target = config.projects['lfx-one'].architect.test;
          Object.assign(target.options, change);
          if (change.builder) target.builder = change.builder;
          if (change.defaultConfiguration) target.defaultConfiguration = change.defaultConfiguration;
          return JSON.stringify(config);
        },
      }));
      const argv = process.argv;
      const exitCode = process.exitCode;
      const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        process.argv = ['node', 'run-app-test-shard.mjs', '1/4', '--list'];
        await import('./run-app-test-shard.mjs');
        expect(process.exitCode).toBe(1);
        expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('Angular test discovery changed'));
      } finally {
        process.argv = argv;
        process.exitCode = exitCode;
        errorLog.mockRestore();
        vi.doUnmock('node:fs');
        vi.resetModules();
      }
    }
  );

  it('passes only selected files to Angular, propagates failures and signals, and enforces the runtime budget', async () => {
    const { EventEmitter } = await import('node:events');
    const { vitestNameForSpec } = await import('./lib/spec-timings.mjs');
    // Each run's temp tsconfig, read while the fake child is alive (the runner deletes it afterwards).
    const tsConfigs = [];
    // A fake child: prints one Vitest file line per selected spec (none when ms is null), then exits.
    const fakeChild =
      ({ status = 0, signal = null, error, ms = 100 } = {}) =>
      (_command, args) => {
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        const path = join(APP_ROOT, args.find((arg) => arg.startsWith('--ts-config=')).slice('--ts-config='.length));
        tsConfigs.push({ path, config: JSON.parse(readFileSync(path, 'utf8')) });
        setImmediate(() => {
          if (error) return child.emit('error', error);
          if (ms !== null) {
            const files = args.filter((arg) => arg.startsWith('--include=')).map((arg) => arg.slice('--include='.length));
            child.stdout.emit('data', Buffer.from(files.map((file) => ` ✓ lfx-one ${vitestNameForSpec(file)} (10 tests) ${ms}ms\n`).join('')));
          }
          child.emit('close', status, signal);
        });
        return child;
      };
    const run = async (behaviour) => {
      vi.resetModules();
      spawn.mockImplementation(fakeChild(behaviour));
      await import('./run-app-test-shard.mjs');
    };

    vi.resetModules();
    const spawn = vi.fn();
    vi.doMock('node:child_process', () => ({ spawn }));
    const argv = process.argv;
    const exitCode = process.exitCode;
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      process.argv = ['node', 'run-app-test-shard.mjs', '1/4'];
      await run({ status: 7 });
      const [command, args, options] = spawn.mock.calls[0];
      expect(command).toBe('yarn');
      expect(args.slice(0, 2)).toEqual(['test:app', '--watch=false']);
      expect(args[2]).toMatch(/^--ts-config=(?!\/)/);
      const included = args.slice(3).map((arg) => arg.replace(/^--include=/, ''));
      expect(included.length).toBeGreaterThan(0);
      expect(included.every((file) => file.startsWith('src/app/') && file.endsWith('.spec.ts'))).toBe(true);
      // The shard program holds exactly the selected specs; the spec glob's siblings carry over.
      const [{ path, config }] = tsConfigs;
      expect(path.startsWith(APP_ROOT)).toBe(false);
      expect(config.extends).toBe(join(APP_ROOT, 'tsconfig.spec.json'));
      expect(config.files).toEqual(included.map((file) => join(APP_ROOT, file)));
      expect(config.include).toEqual(['src/app/**/*.d.ts', 'src/types/**/*.d.ts', 'src/test-providers.ts'].map((pattern) => join(APP_ROOT, pattern)));
      expect(options).toMatchObject({ cwd: APP_ROOT, shell: false, stdio: ['inherit', 'pipe', 'inherit'] });
      expect(process.exitCode).toBe(7);
      expect(write).toHaveBeenCalled();

      await run({ status: 0 });
      expect(process.exitCode).toBe(0);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('all within budget'));

      vi.stubEnv('GITHUB_EVENT_NAME', 'pull_request');
      await run({ status: 0, ms: 41_000 });
      expect(process.exitCode).toBe(1);
      expect(errorLog).toHaveBeenCalledWith(expect.stringMatching(/Spec runtime budget: src\/app\/.+ took 41\.0s, over .+unit-testing\.md/));

      // The same violation on a merge queue run is only a warning.
      vi.stubEnv('GITHUB_EVENT_NAME', 'merge_group');
      await run({ status: 0, ms: 41_000 });
      expect(process.exitCode).toBe(0);
      expect(errorLog).toHaveBeenCalledWith(expect.stringMatching(/Spec runtime budget \(warning only on merge_group runs\): src\/app\/.+ took 41\.0s/));
      vi.unstubAllEnvs();

      await run({ status: 0, ms: null });
      expect(process.exitCode).toBe(1);
      expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('Found no per-file Vitest timings'));

      await run({ status: null, signal: 'SIGTERM' });
      expect(process.exitCode).toBe(1);
      expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('SIGTERM'));

      await run({ error: new Error('Failed to start yarn') });
      expect(process.exitCode).toBe(1);
      expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('Failed to start yarn'));

      // Every run, including the failed, killed and unspawnable ones, removed its temp tsconfig.
      expect(tsConfigs).toHaveLength(7);
      expect(tsConfigs.filter(({ path }) => existsSync(dirname(path)))).toEqual([]);
    } finally {
      process.argv = argv;
      process.exitCode = exitCode;
      vi.unstubAllEnvs();
      log.mockRestore();
      errorLog.mockRestore();
      write.mockRestore();
      vi.doUnmock('node:child_process');
      vi.resetModules();
    }
  });
});
