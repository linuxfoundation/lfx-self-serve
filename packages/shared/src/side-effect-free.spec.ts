// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// package.json declares "sideEffects": false, so the build may drop what a shared file does when imported (#7522).
// See docs/architecture/shared/package-architecture.md § "Shared files have no import-time side effects".
const SRC_DIR = __dirname;
const BARE_IMPORT = /^import\s*['"]/;
const TOP_LEVEL_GLOBAL_WRITE = /^(globalThis|window|self)\./;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('packages/shared/src', () => {
  it('has no bare imports or top-level global writes', () => {
    const offenders = sourceFiles(SRC_DIR).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => BARE_IMPORT.test(line) || TOP_LEVEL_GLOBAL_WRITE.test(line))
        .map(({ line, index }) => `${relative(SRC_DIR, file)}:${index + 1}: ${line.trim()}`)
    );

    expect(offenders).toEqual([]);
  });
});
