// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { walkDocsSource } from './walk-source.mjs';

/**
 * Pins front-matter parsing to data-only languages. A delimiter such as
 * `---js` selects a code-evaluating engine in gray-matter's defaults, so the
 * walker must reject it (FR-028 warning path) without running the block,
 * while YAML front matter keeps parsing as before.
 */

const FLAG = '__walkSourceSpecFlag';

/** @type {string} */
let repoRoot;
/** @type {string} */
let sourceRoot;

/**
 * Writes `<sourceRoot>/<slug>/index.md` and returns the single walked record.
 *
 * @param {string} slug
 * @param {string} content
 */
function walkOne(slug, content) {
  const dir = join(sourceRoot, slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.md'), content);
  const records = walkDocsSource({ sourceRoot, repoRoot });
  expect(records).toHaveLength(1);
  return records[0];
}

beforeEach(() => {
  repoRoot = mkdtempSync(join(tmpdir(), 'walk-source-spec-'));
  sourceRoot = join(repoRoot, 'docs', 'user');
  mkdirSync(sourceRoot, { recursive: true });
});

afterEach(() => {
  rmSync(repoRoot, { recursive: true, force: true });
  delete (/** @type {Record<string, unknown>} */ (globalThis))[FLAG];
});

describe('walkDocsSource front matter', () => {
  it.each(['js', 'javascript', 'JS'])('rejects a ---%s block without evaluating it and records a warning', (lang) => {
    const record = walkOne(`lang-${lang}`, `---${lang}\n{ title: (globalThis.${FLAG} = '${lang}', 'Set') }\n---\n\n# Body ${lang}\n`);

    expect((/** @type {Record<string, unknown>} */ (globalThis))[FLAG]).toBeUndefined();
    expect(record.frontMatter).toEqual({});
    expect(record.warnings).toHaveLength(1);
    expect(record.warnings[0]).toContain('malformed front-matter');
  });

  it('parses YAML front matter under a plain --- delimiter', () => {
    const record = walkOne('plain', '---\ntitle: Plain title\ndisplay_order: 2\naudience:\n  - maintainer\n---\n\n# Plain body\n');

    expect(record.frontMatter).toEqual({ title: 'Plain title', display_order: 2, audience: ['maintainer'] });
    expect(record.body).toBe('\n# Plain body\n');
    expect(record.warnings).toEqual([]);
  });

  it('parses YAML front matter under an explicit ---yaml delimiter', () => {
    const record = walkOne('explicit', '---yaml\ntitle: Explicit title\n---\n\n# Explicit body\n');

    expect(record.frontMatter).toEqual({ title: 'Explicit title' });
    expect(record.warnings).toEqual([]);
  });
});

describe('walkDocsSource variants', () => {
  it('skips a variant of the root landing, like the root index.md itself', () => {
    writeFileSync(join(sourceRoot, 'index.md'), '# Root\n');
    writeFileSync(join(sourceRoot, 'index.meetings-redesign.md'), '# Root variant\n');

    expect(walkDocsSource({ sourceRoot, repoRoot })).toEqual([]);
  });

  it('reads index.<flag>.md as a variant of the article at the same slug, after the base file', () => {
    const dir = join(sourceRoot, 'meetings', 'dashboard');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.md'), '# Base\n');
    writeFileSync(join(dir, 'index.meetings-redesign.md'), '# Variant\n');
    writeFileSync(join(dir, 'notes.md'), '# Ignored\n');

    const records = walkDocsSource({ sourceRoot, repoRoot });

    expect(records.map((r) => [r.slug, r.sourcePath, r.variantFlag])).toEqual([
      ['meetings/dashboard', 'docs/user/meetings/dashboard/index.md', undefined],
      ['meetings/dashboard', 'docs/user/meetings/dashboard/index.meetings-redesign.md', 'meetings-redesign'],
    ]);
  });
});
