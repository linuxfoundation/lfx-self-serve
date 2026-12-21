// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleNegativeRemovalAnswerReadable,
  googleNegativesOfferedFor,
  googleSharedListChangeAnswerReadable,
  readGoogleNegativeRemovalBody,
  readGoogleSharedListChangeBody,
  summarizeGoogleNegativeEdit,
} from './campaign-google-negatives.utils';

const LIST_A = 'customers/123/sharedSets/55';
const LIST_B = 'customers/123/sharedSets/66';

describe('googleNegativesOfferedFor', () => {
  it('offers Google Search rows only, with the flag on', () => {
    expect(googleNegativesOfferedFor(true, 'google-ads', 'search')).toBe(true);
    expect(googleNegativesOfferedFor(true, 'google-ads', undefined)).toBe(true);
    expect(googleNegativesOfferedFor(true, 'google-ads', 'display')).toBe(false);
    expect(googleNegativesOfferedFor(true, 'microsoft-ads', 'search')).toBe(false);
    expect(googleNegativesOfferedFor(false, 'google-ads', 'search')).toBe(false);
  });
});

describe('readGoogleNegativeRemovalBody', () => {
  it('reads a well-formed body', () => {
    expect(readGoogleNegativeRemovalBody({ briefId: ' b-1 ', criterionIds: ['11', '12'] })).toEqual({ briefId: 'b-1', criterionIds: ['11', '12'] });
  });

  it('refuses a missing brief, no ids, a repeat, a non-id and more than 60', () => {
    expect(readGoogleNegativeRemovalBody({ criterionIds: ['11'] })).toMatchObject({ field: 'briefId' });
    for (const criterionIds of [[], ['11', '11'], ['0'], ['1~2'], Array.from({ length: 61 }, (_, i) => String(i + 1))]) {
      expect(readGoogleNegativeRemovalBody({ briefId: 'b', criterionIds })).toMatchObject({ field: 'criterionIds' });
    }
  });
});

describe('readGoogleSharedListChangeBody', () => {
  it('reads attaches and detaches, each defaulting to none', () => {
    expect(readGoogleSharedListChangeBody({ briefId: 'b', attach: [LIST_A] })).toEqual({ briefId: 'b', attach: [LIST_A], detach: [] });
    expect(readGoogleSharedListChangeBody({ briefId: 'b', detach: [LIST_B] })).toEqual({ briefId: 'b', attach: [], detach: [LIST_B] });
  });

  it('refuses nothing to do, a malformed or repeated name, and the same list both ways', () => {
    expect(readGoogleSharedListChangeBody({ briefId: 'b' })).toMatchObject({ field: 'attach' });
    expect(readGoogleSharedListChangeBody({ briefId: 'b', attach: ['sharedSets/55'] })).toMatchObject({ field: 'attach' });
    expect(readGoogleSharedListChangeBody({ briefId: 'b', detach: [LIST_A, LIST_A] })).toMatchObject({ field: 'detach' });
    expect(readGoogleSharedListChangeBody({ briefId: 'b', attach: [LIST_A], detach: [LIST_A] })).toMatchObject({ field: 'detach' });
  });
});

describe('answer readability', () => {
  it('reads a removal answer only when it names each sent id in order', () => {
    const answer = { campaign_id: 'c', results: [{ criterion_id: '11', outcome: 'APPLIED' as const }], removed_count: 1 };
    expect(googleNegativeRemovalAnswerReadable('c', ['11'], answer)).toBe(true);
    expect(googleNegativeRemovalAnswerReadable('c', ['12'], answer)).toBe(false);
    expect(googleNegativeRemovalAnswerReadable('other', ['11'], answer)).toBe(false);
  });

  it('reads a list change answer as the attaches, then the detaches', () => {
    const answer = {
      campaign_id: 'c',
      results: [
        { resource_name: LIST_A, action: 'attach' as const, outcome: 'ALREADY_PRESENT' as const },
        { resource_name: LIST_B, action: 'detach' as const, outcome: 'APPLIED' as const },
      ],
      applied_count: 2,
    };
    expect(googleSharedListChangeAnswerReadable('c', { attach: [LIST_A], detach: [LIST_B] }, answer)).toBe(true);
    expect(googleSharedListChangeAnswerReadable('c', { attach: [LIST_B], detach: [LIST_A] }, answer)).toBe(false);
  });
});

describe('summarizeGoogleNegativeEdit', () => {
  it('counts each outcome kind', () => {
    expect(
      summarizeGoogleNegativeEdit(
        [{ outcome: 'APPLIED' }, { outcome: 'FAILED', error_code: 'REJECTED' }, { outcome: 'FAILED', error_code: 'NOT_SENT' }, { outcome: 'UNCONFIRMED' }],
        'negative keyword'
      )
    ).toBe(
      '1 negative keyword done, 1 negative keyword refused by Google, 1 negative keyword not sent; try again, 1 negative keyword unconfirmed; reload to check before retrying.'
    );
    expect(summarizeGoogleNegativeEdit([{ outcome: 'APPLIED' }, { outcome: 'APPLIED' }], 'list change')).toBe('2 list changes done.');
  });
});
