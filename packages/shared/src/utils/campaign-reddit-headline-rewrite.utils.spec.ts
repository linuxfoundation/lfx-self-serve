// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { REDDIT_GENERATED_HEADLINE_MAX_CHARS } from '../constants/campaign.constants';
import { acceptedRedditHeadlineRewrites, redditHeadlineRewritePrompt, redditHeadlinesToRewrite } from './campaign-reddit-headline-rewrite.utils';

// One sentence of 118 characters: no whole sentence inside the 100, so the variant check would leave it out.
const LONG = 'Join Open Source Forum in Santa Monica to meet the engineers who build the open source tools behind film and animation.';
const FITS = 'Meet the engineers behind open source film tools at Open Source Forum.';

describe('redditHeadlinesToRewrite (#7476)', () => {
  it('picks only headlines with no whole sentence inside the limit, with their variant index', () => {
    const cutBack = `${FITS} ${LONG}`;
    expect(redditHeadlinesToRewrite([{ headline: FITS }, { headline: `  ${LONG}  ` }, { headline: cutBack }])).toEqual([{ index: 1, text: LONG }]);
  });

  it.each<[string, unknown]>([
    ['a blank headline', { headline: '   ' }],
    ['a headline that is not text', { headline: 42 }],
    ['a variant that is not an object', LONG],
    ['a variant with no headline', {}],
  ])('skips %s', (_label, variant) => {
    expect(redditHeadlinesToRewrite([variant])).toEqual([]);
  });
});

describe('redditHeadlineRewritePrompt (#7476)', () => {
  it('numbers each headline and asks for one sentence inside the limit, as a JSON array', () => {
    const { system, user } = redditHeadlineRewritePrompt([
      { index: 0, text: LONG },
      { index: 2, text: 'A "quoted" headline.' },
    ]);
    expect(system).toContain(`ONE complete sentence of at most ${REDDIT_GENERATED_HEADLINE_MAX_CHARS} characters`);
    expect(system).toContain('JSON array of strings');
    expect(user).toBe(`1. ${JSON.stringify(LONG)}\n2. "A \\"quoted\\" headline."`);
  });
});

describe('acceptedRedditHeadlineRewrites (#7476)', () => {
  const targets = [
    { index: 0, text: LONG },
    { index: 3, text: LONG },
  ];

  it.each<[string, unknown, number[]]>([
    ['keeps rewrites that fit and end as a sentence, trimmed', [`  ${FITS}  `, FITS], [0, 3]],
    ['refuses one over the limit', [`${FITS} ${FITS}`, FITS], [3]],
    ['refuses one that does not end as a sentence', ['Meet the engineers behind open source film tools', FITS], [3]],
    ['refuses a blank or non-text answer', ['  ', 42], []],
    ['keeps every original when the answer has the wrong length', [FITS], []],
    ['keeps every original when the answer is not a list', 'not a list', []],
  ])('%s', (_label, answer, kept) => {
    const accepted = acceptedRedditHeadlineRewrites(targets, answer);
    expect(accepted.map((rewrite) => rewrite.index)).toEqual(kept);
    for (const rewrite of accepted) expect(rewrite.text).toBe(FITS);
  });
});
