// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  REDDIT_KEYWORD_ADD_CONFLICTS,
  REDDIT_KEYWORD_ADD_ERROR_MESSAGES,
  REDDIT_KEYWORD_ADD_OUTCOME_UNCONFIRMED,
  REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE,
} from '../constants/campaign-reddit-keyword-add.constants';
import {
  classifyRedditKeywordAddFailure,
  readRedditKeywordAddBody,
  redditKeywordAddAnswerReadable,
  redditKeywordAddBlockedReason,
  redditKeywordAddConflictFor,
  redditKeywordAddHeld,
  redditKeywordAddOutcomeRows,
  redditKeywordAddRequestKeywords,
  redditKeywordAddShown,
  redditKeywordAddStagedAfter,
  redditKeywordFoldKey,
  summarizeRedditKeywordAdd,
} from './campaign-reddit-keyword-add.utils';

describe('redditKeywordAddRequestKeywords', () => {
  it('trims, collapses whitespace, drops refused entries and case-insensitive repeats, keeping the first spelling', () => {
    expect(redditKeywordAddRequestKeywords(['  Service   Mesh ', 'service mesh', '', '<b>', 'ebpf'])).toEqual(['Service Mesh', 'ebpf']);
  });
});

describe('redditKeywordAddBlockedReason', () => {
  it('allows a list with at least one new keyword', () => {
    expect(redditKeywordAddBlockedReason(['kubernetes', 'ebpf'], ['Kubernetes'])).toBe('');
  });

  it.each([
    ['nothing staged', [], [], 'at least one'],
    ['a keyword over 80 characters', ['k'.repeat(81)], [], '80 characters'],
    ['more than 20', Array.from({ length: 21 }, (_, i) => `k${i}`), [], 'at most 20'],
    ['every keyword already targeted', ['EBPF'], ['ebpf'], 'already targeted'],
  ])('holds %s', (_name, staged, targeted, contains) => {
    expect(redditKeywordAddBlockedReason(staged as string[], targeted as string[])).toContain(contains);
  });
});

describe('readRedditKeywordAddBody', () => {
  it('accepts a normalized list', () => {
    expect(readRedditKeywordAddBody({ briefId: ' b1 ', keywords: ['kubernetes', 'service mesh'] })).toEqual({
      briefId: 'b1',
      keywords: ['kubernetes', 'service mesh'],
    });
  });

  it.each([
    ['a non-object', [], 'body'],
    ['no brief', { keywords: ['a'] }, 'briefId'],
    ['no keywords', { briefId: 'b1', keywords: [] }, 'keywords'],
    ['21 keywords', { briefId: 'b1', keywords: Array.from({ length: 21 }, (_, i) => `k${i}`) }, 'keywords'],
    ['a non-string', { briefId: 'b1', keywords: [1] }, 'keywords'],
    ['an untrimmed keyword', { briefId: 'b1', keywords: [' a'] }, 'keywords'],
    ['a case-insensitive repeat', { briefId: 'b1', keywords: ['a', 'A'] }, 'keywords'],
    ['a keyword over 80 characters', { briefId: 'b1', keywords: ['k'.repeat(81)] }, 'keywords'],
    ['markup', { briefId: 'b1', keywords: ['<a>'] }, 'keywords'],
  ])('refuses %s', (_name, body, field) => {
    expect(readRedditKeywordAddBody(body)).toMatchObject({ field });
  });
});

describe('the answer', () => {
  const answer = {
    campaign_id: 'c1',
    results: [
      { keyword: 'a', outcome: 'APPLIED' as const },
      { keyword: 'b', outcome: 'ALREADY_PRESENT' as const },
      { keyword: 'c', outcome: 'UNCONFIRMED' as const },
    ],
    applied_count: 2,
  };

  it('is readable only when every result names the keyword sent at its index', () => {
    expect(redditKeywordAddAnswerReadable('c1', ['a', 'b', 'c'], answer)).toBe(true);
    expect(redditKeywordAddAnswerReadable('c2', ['a', 'b', 'c'], answer)).toBe(false);
    expect(redditKeywordAddAnswerReadable('c1', ['a', 'c', 'b'], answer)).toBe(false);
    expect(redditKeywordAddAnswerReadable('c1', ['a', 'b'], answer)).toBe(false);
    expect(redditKeywordAddAnswerReadable('c1', ['a'], { ...answer, results: [{ keyword: 'a', outcome: 'DONE' as never }] })).toBe(false);
    expect(redditKeywordAddAnswerReadable('c1', ['a'], { ...answer, results: [{ keyword: 'a', outcome: 'constructor' as never }] })).toBe(false);
  });

  it('becomes labelled rows and a one-line summary', () => {
    const rows = redditKeywordAddOutcomeRows(answer);
    expect(rows.map((row) => row.label)).toEqual(['Added', 'Already targeted', 'Not confirmed']);
    expect(summarizeRedditKeywordAdd(rows)).toBe('1 added, 1 already targeted, 1 not confirmed.');
  });
});

describe('classifyRedditKeywordAddFailure', () => {
  it('is unconfirmed unless the BFF answered a documented refusal', () => {
    for (const [status, code, enveloped] of [
      [0, null, false],
      [503, 'X', true],
      [409, REDDIT_KEYWORD_ADD_UNCONFIRMED_CODE, true],
      [409, null, false],
    ] as const) {
      expect(classifyRedditKeywordAddFailure(status, code, enveloped)).toEqual({ state: 'unconfirmed', message: REDDIT_KEYWORD_ADD_OUTCOME_UNCONFIRMED });
    }
  });

  it('words each known 409 by its code and every other refusal by status', () => {
    const [noGroup] = REDDIT_KEYWORD_ADD_CONFLICTS;
    expect(classifyRedditKeywordAddFailure(409, noGroup.code, true)).toEqual({ state: 'failed', message: noGroup.message });
    expect(classifyRedditKeywordAddFailure(409, 'CONFLICT', true).message).toContain('in progress');
    expect(classifyRedditKeywordAddFailure(400, 'BAD_REQUEST', true).message).toContain('not turned on');
    expect(classifyRedditKeywordAddFailure(403, 'FORBIDDEN', true).message).toContain('permission');
    expect(classifyRedditKeywordAddFailure(403, 'IMPERSONATION_READ_ONLY', true)).toEqual({
      state: 'failed',
      message: REDDIT_KEYWORD_ADD_ERROR_MESSAGES.impersonating,
    });
  });
});

describe('redditKeywordAddConflictFor', () => {
  it("matches campaign-service's fixed 409 sentences only", () => {
    expect(redditKeywordAddConflictFor('this campaign has no keyword-targeted ad group, so keywords cannot be added to it; nothing was changed')?.code).toBe(
      'REDDIT_KEYWORD_ADD_NO_KEYWORD_AD_GROUP'
    );
    expect(redditKeywordAddConflictFor('the ad group would hold more than 1000 keywords, counting those it already has')?.code).toBe(
      'REDDIT_KEYWORD_ADD_LIMIT'
    );
    expect(redditKeywordAddConflictFor('another change is in progress')).toBeNull();
    expect(redditKeywordAddConflictFor(undefined)).toBeNull();
  });
});

describe('redditKeywordAddShown', () => {
  const reddit = { platform: 'reddit-ads' } as never;
  const loaded = { status: 'loaded' as const, targeting: reddit, message: '' };

  it('shows for a loaded Reddit read with keywords, and not with the flag off or no keywords', () => {
    expect(redditKeywordAddShown(false, true, loaded, 2)).toBe(true);
    expect(redditKeywordAddShown(true, false, loaded, 2)).toBe(false);
    expect(redditKeywordAddShown(true, true, loaded, 0)).toBe(false);
    expect(redditKeywordAddShown(true, true, { ...loaded, targeting: { platform: 'twitter-ads' } as never }, 2)).toBe(false);
  });

  it('keeps the last answer while a re-read loads or fails', () => {
    expect(redditKeywordAddShown(true, true, { status: 'loading', targeting: null, message: '' }, 0)).toBe(true);
    expect(redditKeywordAddShown(true, true, { status: 'error', targeting: null, message: 'x' }, 0)).toBe(true);
    expect(redditKeywordAddShown(false, true, { status: 'loading', targeting: null, message: '' }, 0)).toBe(false);
  });
});

describe('redditKeywordAddStagedAfter', () => {
  const row = (keyword: string, outcome: 'APPLIED' | 'ALREADY_PRESENT' | 'FAILED' | 'UNCONFIRMED') => ({ keyword, outcome, label: '', detail: '' });
  const settled = {
    pending: false,
    outcomeRows: [row('Kubernetes', 'APPLIED'), row('Helm', 'FAILED'), row('Envoy', 'UNCONFIRMED')],
    batchOutcome: null,
    sent: ['Kubernetes', 'Helm', 'Envoy'],
  };

  it('takes out only confirmed keywords, keeping failed, unconfirmed and newly staged ones', () => {
    expect(redditKeywordAddStagedAfter([' kubernetes ', 'Helm', 'Envoy', 'istio'], settled)).toEqual(['Helm', 'Envoy', 'istio']);
  });

  it('keeps everything after a failure of the whole add', () => {
    const failed = { ...settled, batchOutcome: { state: 'failed', message: 'no' } as never };
    expect(redditKeywordAddStagedAfter(['Kubernetes'], failed)).toEqual(['Kubernetes']);
  });
});

describe('redditKeywordAddHeld', () => {
  it('compares by Unicode simple case folding, as campaign-service does', () => {
    expect(redditKeywordAddHeld(['σ'], 'ς')).toBe(true);
    expect(redditKeywordAddHeld(['k8s'], '\u212A8s')).toBe(true);
    expect(redditKeywordAddHeld(['straße'], 'STRASSE')).toBe(false);
  });

  it('folds the orbits upper and lower case miss, as Go unicode.SimpleFold does (#7504)', () => {
    // Micro sign and Greek mu are one keyword; dotless ı stays apart from i and I.
    expect(redditKeywordAddHeld(['\u00B5m'], 'μm')).toBe(true);
    expect(redditKeywordAddHeld(['ΜM'], '\u00B5m')).toBe(true);
    expect(redditKeywordAddHeld(['i'], '\u0131')).toBe(false);
    expect(redditKeywordAddHeld(['I'], '\u0131')).toBe(false);
    expect(redditKeywordAddHeld(['\u0131'], '\u0131')).toBe(true);
    // Iota folds with U+0345 and U+1FBE.
    expect(redditKeywordAddHeld(['ι'], '\u1FBE')).toBe(true);
    expect(redditKeywordAddHeld(['Ι'], '\u0345')).toBe(true);
  });

  // Every exception entry, so a typo in one of the table's values fails here.
  it.each([
    ['\u0131', '\u0131'],
    ['\u0399', '\u0345'],
    ['\u03B9', '\u0345'],
    ['\u1FBE', '\u0345'],
    ['\u039C', '\u00B5'],
    ['\u03BC', '\u00B5'],
    ['\u1FD3', '\u0390'],
    ['\u1FE3', '\u03B0'],
    ['\uA64A', '\u1C88'],
    ['\uA64B', '\u1C88'],
    ['\uFB06', '\uFB05'],
  ])('folds %s to %s', (input, key) => {
    expect(redditKeywordFoldKey(input)).toBe(key);
  });
});
