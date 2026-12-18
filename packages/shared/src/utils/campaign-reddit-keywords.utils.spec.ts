// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { REDDIT_KEYWORD_MAX_LENGTH } from '../constants/campaign.constants';
import { redditKeywordAddRefusal, redditKeywordEntry, redditKeywordHeld, redditKeywordsInEffect } from './campaign-reddit-keywords.utils';

describe('redditKeywordsInEffect', () => {
  it('sends the edits once made, an emptied list included, else the seed', () => {
    expect(redditKeywordsInEffect(['kubernetes'], null)).toEqual(['kubernetes']);
    expect(redditKeywordsInEffect(['kubernetes'], ['service mesh'])).toEqual(['service mesh']);
    expect(redditKeywordsInEffect(['kubernetes'], [])).toEqual([]);
  });
});

describe('redditKeywordEntry', () => {
  it('trims and collapses inner whitespace', () => {
    expect(redditKeywordEntry('  service \t mesh ')).toBe('service mesh');
  });
});

describe('redditKeywordHeld', () => {
  it('matches ignoring case and spacing', () => {
    expect(redditKeywordHeld(['Service  Mesh'], 'service mesh')).toBe(true);
    expect(redditKeywordHeld(['service mesh'], 'kubernetes')).toBe(false);
  });
});

describe('redditKeywordAddRefusal', () => {
  it.each([
    ['blank', '', 'Enter a keyword.'],
    ['too long', 'k'.repeat(REDDIT_KEYWORD_MAX_LENGTH + 1), `A keyword is at most ${REDDIT_KEYWORD_MAX_LENGTH} characters.`],
    ['markup', '<b>kubernetes</b>', 'A keyword cannot contain < or >.'],
    ['a zero-width space', 'service\u200Bmesh', 'A keyword cannot contain invisible or control characters.'],
    ['a bidi override', 'service\u202Emesh', 'A keyword cannot contain invisible or control characters.'],
    ['a control character', 'service\u0000mesh', 'A keyword cannot contain invisible or control characters.'],
    ['a phrase', 'service mesh', null],
    // Characters, not UTF-16 units: 200 emoji are 400 units but still a keyword campaign-service takes.
    ['the longest multibyte keyword', '🚀'.repeat(REDDIT_KEYWORD_MAX_LENGTH), null],
  ])('%s', (_label, entry, expected) => {
    expect(redditKeywordAddRefusal(entry)).toBe(expected);
  });
});
