// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { redditNegativeKeywordsFromDraft } from './campaign-reddit-create-controls-draft.utils';
import { redditNegativeKeywordTextRefusal } from './campaign-reddit-negative-keyword-text.utils';
import {
  redditNegativeKeywordAddRefusal,
  redditNegativeKeywordsDraftRefusal,
  redditNegativeKeywordsField,
  redditNegativeKeywordsRefusal,
} from './campaign-reddit-negative-keywords.utils';

const FIELD = 'redditConfig.negativeKeywords';
const broad = (text: string): { text: string; matchType: string } => ({ text, matchType: 'Broad' });
const withKeywords = (negativeKeywords: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  keywords: ['kubernetes', 'service mesh'],
  negativeKeywords,
  ...extra,
});

describe('redditNegativeKeywordTextRefusal', () => {
  it.each<[string, string, string | null]>([
    ['a plain keyword', 'free jobs', null],
    ['padding and inner runs, collapsed', '  free   jobs ', null],
    ['every allowed mark, apart', "R&D l'été x-ray v1.2", null],
    ['letters in other scripts', 'クラウド', null],
    ['100 characters', 'a'.repeat(100), null],
    ['blank', '   ', 'Enter a negative keyword.'],
    ['101 characters', 'a'.repeat(101), 'at most 100'],
    ['a control character', 'free\u0001jobs', 'control characters'],
    ['a tab at an end, before the trim', 'jobs\t', 'control characters'],
    ['a disallowed character', 'jobs!', "Use only letters, digits, spaces and & ' - ."],
    // campaign-service reads digits with unicode.IsDigit (Nd): full-width digits pass; fractions, superscripts and Roman numerals do not.
    ['full-width digits', 'web３ jobs', null],
    ['a vulgar fraction', 'free ½ day', 'Use only'],
    ['a superscript digit', 'm² office', 'Use only'],
    ['a Roman numeral', 'expo Ⅻ', 'Use only'],
    ['two marks side by side', 'a.-b', 'next to each other'],
    ['a repeated mark', "rock''roll", 'next to each other'],
  ])('%s', (_name, text, expected) => {
    const refusal = redditNegativeKeywordTextRefusal(text);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });
});

describe('redditNegativeKeywordsRefusal (create route)', () => {
  it.each<[string, unknown, boolean]>([
    ['not an object', null, true],
    ['absent, without the flag', { keywords: ['kubernetes'] }, false],
    ['one Broad negative beside keywords', withKeywords([broad('jobs')]), true],
    ['a match type in any case and padding', withKeywords([{ text: 'jobs', matchType: ' broad ' }]), true],
    ['a match type padded with U+0085, which Go trims', withKeywords([{ text: 'jobs', matchType: 'Broad\u0085' }]), true],
    ['60 negatives', withKeywords(Array.from({ length: 60 }, (_, i) => broad(`term ${i}`))), true],
    ['an empty subreddit list', withKeywords([broad('jobs')], { subreddits: [] }), true],
    ['subreddits that normalise away', withKeywords([broad('jobs')], { subreddits: ['  ', 'r/'] }), true],
  ])('accepts %s', (_name, raw, enabled) => {
    expect(redditNegativeKeywordsRefusal(raw, enabled)).toBeNull();
  });

  it.each<[string, unknown, boolean, string]>([
    ['a case variant of the key, whatever the flag', { NegativeKeywords: [broad('jobs')] }, false, 'spelled exactly'],
    ['null', withKeywords(null), true, 'list of {"text"'],
    ['not a list', withKeywords(broad('jobs')), true, 'list of {"text"'],
    ['a bare string entry', withKeywords(['jobs']), true, 'list of {"text"'],
    ['an entry without a match type', withKeywords([{ text: 'jobs' }]), true, 'list of {"text"'],
    ['an empty list', withKeywords([]), true, 'empty negative keyword list'],
    ['a list without the flag', withKeywords([broad('jobs')]), false, 'not enabled'],
    ['61 negatives', withKeywords(Array.from({ length: 61 }, (_, i) => broad(`term ${i}`))), true, 'at most 60'],
    ['a refused text', withKeywords([broad('jobs'), broad('a..b')]), true, 'Negative keyword 2:'],
    ['an Exact match type', withKeywords([{ text: 'jobs', matchType: 'Exact' }]), true, 'only the Broad match type'],
    ['a match type padded with U+FEFF, which Go keeps', withKeywords([{ text: 'jobs', matchType: '\uFEFFBroad' }]), true, 'only the Broad match type'],
    ['a case-insensitive repeat', withKeywords([broad('Free Jobs'), broad('free  jobs')]), true, 'Negative keyword 2 repeats'],
    ['no keywords', { negativeKeywords: [broad('jobs')] }, true, 'need keywords'],
    ['only blank keywords', { keywords: ['  '], negativeKeywords: [broad('jobs')] }, true, 'need keywords'],
    // cs#901 review: campaign-service refuses negatives on a split create (subreddits beside keywords).
    ['subreddits beside the keywords', withKeywords([broad('jobs')], { subreddits: ['kubernetes'] }), true, 'no communities'],
    ['a negative that is also a keyword', withKeywords([broad('jobs'), broad('Service  Mesh')]), true, 'Negative keyword 2 is also a keyword'],
    // campaign-service's order: the gate, then keywords, then no subreddits, then the batch, then the overlap; the first wins.
    ['every rule broken at once, without the flag', { subreddits: ['k8s'], negativeKeywords: [broad('a..b'), broad('a..b')] }, false, 'not enabled'],
    ['no keywords, beside subreddits and a bad batch', { subreddits: ['k8s'], negativeKeywords: [broad('a..b')] }, true, 'need keywords'],
    ['subreddits, beside a bad batch', withKeywords([broad('a..b')], { subreddits: ['k8s'] }), true, 'no communities'],
    ['a bad batch, beside an overlap', withKeywords([broad('kubernetes'), broad('a..b')]), true, 'Negative keyword 2:'],
  ])('refuses %s', (_name, raw, enabled, message) => {
    const refusal = redditNegativeKeywordsRefusal(raw, enabled);
    expect(refusal?.field).toBe(FIELD);
    expect(refusal?.message).toContain(message);
  });
});

describe('the negative keyword editor', () => {
  it('sends Broad negatives only on an explicit yes and with a negative', () => {
    expect(redditNegativeKeywordsField([' free  jobs '], true)).toEqual({ negativeKeywords: [{ text: 'free jobs', matchType: 'Broad' }] });
    expect(redditNegativeKeywordsField(['jobs'], null)).toEqual({});
    expect(redditNegativeKeywordsField(['jobs'], false)).toEqual({});
    expect(redditNegativeKeywordsField([], true)).toEqual({});
  });

  it.each<[string, string[], { subreddits: string[]; keywords: string[] }, boolean | null, string | null]>([
    ['nothing held', [], { subreddits: ['k8s'], keywords: [] }, null, null],
    ['a sendable list', ['jobs'], { subreddits: [], keywords: ['kubernetes'] }, true, null],
    ['a list held while the flag is unanswered', ['jobs'], { subreddits: [], keywords: ['kubernetes'] }, null, 'cannot send now'],
    ['a list held while the flag is off', ['jobs'], { subreddits: [], keywords: ['kubernetes'] }, false, 'cannot send now'],
    ['a list beside communities', ['jobs'], { subreddits: ['kubernetes'], keywords: ['kubernetes'] }, true, 'no communities'],
    ['a list with no keywords', ['jobs'], { subreddits: [], keywords: [] }, true, 'need keywords'],
  ])('holds Create for %s', (_name, negatives, targeting, enabled, expected) => {
    const refusal = redditNegativeKeywordsDraftRefusal(negatives, targeting, enabled);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });

  it.each<[string, string[], string, string | null]>([
    ['a new negative', [], 'jobs', null],
    ['a repeat, which changes nothing', ['Jobs'], 'jobs', null],
    ['a refused text', [], 'jobs!', 'Use only'],
    ['one of the keywords', [], 'KUBERNETES', 'one of the keywords'],
    ['a full list', Array.from({ length: 60 }, (_, i) => `term ${i}`), 'jobs', 'at most 60'],
  ])('add refuses %s', (_name, held, raw, expected) => {
    const refusal = redditNegativeKeywordAddRefusal(held, raw, ['kubernetes']);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });

  it.each<[string, unknown, string[] | undefined]>([
    ['not a list', 'jobs', undefined],
    ['texts, dropping unreadable, refused and repeated ones', ['jobs', 1, 'a..b', 'JOBS', ' free  jobs '], ['jobs', 'free jobs']],
    ['more than 60, cut to 60', Array.from({ length: 62 }, (_, i) => `t${i}`), Array.from({ length: 60 }, (_, i) => `t${i}`)],
  ])('restores %s from a draft', (_name, stored, expected) => {
    expect(redditNegativeKeywordsFromDraft(stored)).toEqual(expected);
  });
});
