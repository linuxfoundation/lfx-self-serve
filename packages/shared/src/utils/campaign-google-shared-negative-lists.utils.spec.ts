// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleSharedNegativeKeywordListLabel,
  googleSharedNegativeKeywordListsKept,
  googleSharedNegativeKeywordListsPayload,
  googleSharedNegativeKeywordListsPicked,
  googleSharedNegativeKeywordListsRefusal,
  isGoogleSharedNegativeKeywordListResourceName,
} from './campaign-google-shared-negative-lists.utils';

const LIST_A = 'customers/1234567890/sharedSets/111';
const LIST_B = 'customers/1234567890/sharedSets/222';
const lists = (n: number): string[] => Array.from({ length: n }, (_v, i) => `customers/1234567890/sharedSets/${i + 1}`);

describe('isGoogleSharedNegativeKeywordListResourceName', () => {
  it.each([
    [LIST_A, true],
    ['customers/1234567890/sharedSets/9223372036854775807', true],
    ['customers/1234567890/sharedSets/9223372036854775808', false],
    ['customers/1234567890/sharedSets/0', false],
    ['customers/1234567890/sharedSets/0111', false],
    ['customers/123-456-7890/sharedSets/111', false],
    ['customers/1234567890/userLists/111', false],
  ])('%s → %s', (name, expected) => {
    expect(isGoogleSharedNegativeKeywordListResourceName(name)).toBe(expected);
  });
});

describe('googleSharedNegativeKeywordListLabel', () => {
  it.each([
    [177, 'Brand negatives (177 keywords)'],
    [1, 'Brand negatives (1 keyword)'],
    [null, 'Brand negatives'],
  ])('member count %s → %s', (memberCount, expected) => {
    expect(googleSharedNegativeKeywordListLabel({ resourceName: LIST_A, id: '111', name: 'Brand negatives', memberCount })).toBe(expected);
  });
});

describe('googleSharedNegativeKeywordListsPicked', () => {
  it.each([
    ['dedupes and trims', [], [LIST_A, ` ${LIST_A} `, LIST_B], [LIST_A, LIST_B]],
    ['keeps 20', [], lists(20), lists(20)],
    ['refuses the 21st pick, keeping the 20 held', lists(20), [...lists(20), LIST_A], lists(20)],
  ])('%s', (_name, previous, next, expected) => {
    expect(googleSharedNegativeKeywordListsPicked(previous, next)).toEqual(expected);
  });
});

describe('googleSharedNegativeKeywordListsKept', () => {
  it.each([
    ['keeps the listed ones in held order', [LIST_B, LIST_A], [{ resourceName: LIST_A }], [LIST_A]],
    ['keeps nothing when the read failed', [LIST_A], null, []],
  ])('%s', (_name, held, listed, expected) => {
    expect(googleSharedNegativeKeywordListsKept(held, listed)).toEqual(expected);
  });
});

describe('googleSharedNegativeKeywordListsPayload', () => {
  it.each([
    ['search', [LIST_A, LIST_A, LIST_B], { sharedNegativeKeywordLists: [LIST_A, LIST_B] }],
    ['search', [], {}],
    // A caller-controlled body can carry anything; a non-string entry is dropped, never trimmed.
    ['search', [LIST_A, 7, null] as unknown as string[], { sharedNegativeKeywordLists: [LIST_A] }],
    // Trimmed with Go's rules, as campaign-service trims: U+0085 is whitespace there and not to String.prototype.trim.
    ['search', [`\u0085${LIST_A}\u0085`], { sharedNegativeKeywordLists: [LIST_A] }],
    ['display', [LIST_A], {}],
    ['performance-max', [LIST_A], {}],
    [null, [LIST_A], {}],
  ])('%s with %j', (channel, held, expected) => {
    expect(googleSharedNegativeKeywordListsPayload(channel, held)).toEqual(expected);
  });
});

describe('googleSharedNegativeKeywordListsRefusal', () => {
  it.each([
    ['an empty list', [], 'display', null],
    ['20 distinct lists with a repeat on Search', [...lists(20), ' customers/1234567890/sharedSets/1'], 'search', null],
    ['a non-list', 'customers/1234567890/sharedSets/1', 'search', 'must be a list'],
    ['a non-string entry', [1], 'search', 'must be a list'],
    ['a list off Search', [LIST_A], 'display', 'not to Display campaigns'],
    ['a blank entry', [LIST_A, '  '], 'search', '(list 2)'],
    ['a user list', ['customers/1234567890/userLists/1'], 'search', 'list 1 is not a shared set resource name'],
    ['21 distinct lists', lists(21), 'search', 'this one has 21'],
  ])('%s', (_name, raw, channel, expected) => {
    const refusal = googleSharedNegativeKeywordListsRefusal(raw, channel);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });
});
