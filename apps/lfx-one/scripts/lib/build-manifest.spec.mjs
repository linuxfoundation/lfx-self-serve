// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { buildDocsManifest } from './build-manifest.mjs';

const record = (slug, body, extra = {}) => ({
  sourcePath: `docs/user/${slug}/index.md`,
  slug,
  frontMatter: { title: body, description: `${body} description`, last_updated: '2026-12-01' },
  body: `# ${body}\n\n## Section\n\nText.\n`,
  mtimeIso: '2026-12-01',
  mtimeMs: 0,
  warnings: [],
  ...extra,
});

describe('buildDocsManifest variants', () => {
  it('attaches an index.<flag>.md text to its article, leaving the article and the topic as they were', () => {
    const { manifest } = buildDocsManifest({
      records: [
        record('meetings', 'Meetings'),
        record('meetings/dashboard', 'Dashboard'),
        record('meetings/dashboard', 'New dashboard', {
          sourcePath: 'docs/user/meetings/dashboard/index.meetings-redesign.md',
          variantFlag: 'meetings-redesign',
          frontMatter: { title: 'New dashboard', description: 'New description', last_updated: '2026-12-19' },
        }),
      ],
    });

    const article = manifest.articles['meetings/dashboard'];
    expect(article.title).toBe('Dashboard');
    expect(article.sourcePath).toBe('docs/user/meetings/dashboard/index.md');
    expect(article.variants).toEqual([
      expect.objectContaining({ flag: 'meetings-redesign', title: 'New dashboard', description: 'New description', lastUpdated: '2026-12-19' }),
    ]);
    expect(article.variants[0].bodyHtml).toContain('New dashboard');
    expect(manifest.topics.find((topic) => topic.slug === 'meetings').articleSlugs).toEqual(['meetings', 'meetings/dashboard']);
    expect(manifest.articles['meetings'].variants).toBeUndefined();
  });

  it('fails the build for a variant with no index.md beside it', () => {
    expect(() =>
      buildDocsManifest({
        records: [record('meetings/orphan', 'Orphan', { sourcePath: 'docs/user/meetings/orphan/index.meetings-redesign.md', variantFlag: 'meetings-redesign' })],
      })
    ).toThrow('variant has no index.md beside it');
  });
});
