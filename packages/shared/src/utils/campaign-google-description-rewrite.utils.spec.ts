// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GoogleDescriptionRewriteTarget } from '../interfaces/campaign.interface';
import { acceptedGoogleDescriptionRewrites, googleDescriptionRewritePrompt, googleDescriptionsToRewrite } from './campaign-google-description-rewrite.utils';

const FITS = 'Learn to build, secure and scale cloud native platforms from the maintainers who run them.';
const OVER = 'Learn to build, secure and scale cloud native platforms from the maintainers who run them every day in production.';

describe('googleDescriptionsToRewrite (#7088)', () => {
  it('picks only the lines over their list limit, with where each sits', () => {
    expect(
      googleDescriptionsToRewrite([
        { lines: [FITS, OVER], maxWidth: 90 },
        { lines: [`  ${OVER}  `, 'Short line.'], maxWidth: 90 },
      ])
    ).toEqual([
      { list: 0, index: 1, text: OVER, maxWidth: 90 },
      { list: 1, index: 0, text: OVER, maxWidth: 90 },
    ]);
  });

  it.each<[string, unknown]>([
    ['a blank line', '   '],
    ['a line that is not text', 42],
  ])('skips %s', (_label, line) => {
    expect(googleDescriptionsToRewrite([{ lines: [line], maxWidth: 90 }])).toEqual([]);
  });

  it("measures Google's display width, so a full-width line counts double", () => {
    const japanese = 'クラウドネイティブの最新技術を学び、世界中のメンテナーと交流しましょう。横浜で開催されるイベントです。';
    expect(googleDescriptionsToRewrite([{ lines: [japanese], maxWidth: 90 }])).toHaveLength(1);
  });
});

describe('googleDescriptionRewritePrompt (#7088)', () => {
  it('numbers each line with its span and asks for a JSON array back', () => {
    const { system, user } = googleDescriptionRewritePrompt([
      { list: 0, index: 1, text: OVER, maxWidth: 90 },
      { list: 1, index: 0, text: 'Second "quoted" line that runs long.', maxWidth: 90 },
    ]);
    expect(system).toContain('ONE complete sentence');
    expect(system).toContain('JSON array of strings');
    expect(user).toBe(`1. (80 to 88 characters) ${JSON.stringify(OVER)}\n2. (80 to 88 characters) "Second \\"quoted\\" line that runs long."`);
  });
});

describe('acceptedGoogleDescriptionRewrites (#7088)', () => {
  const targets: GoogleDescriptionRewriteTarget[] = [
    { list: 0, index: 1, text: OVER, maxWidth: 90 },
    { list: 1, index: 0, text: OVER, maxWidth: 90 },
  ];

  it('keeps a rewrite that fits and ends as a full sentence, trimmed', () => {
    expect(acceptedGoogleDescriptionRewrites(targets, [`  ${FITS} `, 'Meet the maintainers in Amsterdam, then bring what you learn home.'])).toEqual([
      { ...targets[0], text: FITS },
      { ...targets[1], text: 'Meet the maintainers in Amsterdam, then bring what you learn home.' },
    ]);
  });

  it.each<[string, unknown]>([
    ['still over the limit', OVER],
    ['not ending as a sentence', 'Learn to build, secure and scale cloud native platforms from the maintainers'],
    ['blank', '  '],
    ['not text', 7],
  ])('keeps the original when the rewrite is %s', (_label, rewrite) => {
    expect(acceptedGoogleDescriptionRewrites(targets, [rewrite, FITS])).toEqual([{ ...targets[1], text: FITS }]);
  });

  it.each<[string, unknown]>([
    ['not an array', { lines: [FITS, FITS] }],
    ['a different length', [FITS]],
  ])('keeps every original when the answer is %s', (_label, answer) => {
    expect(acceptedGoogleDescriptionRewrites(targets, answer)).toEqual([]);
  });
});
