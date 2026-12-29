// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { RedditSpendCapBudget } from '../interfaces/campaign.interface';

import { redditSpendCapFromDraft } from './campaign-reddit-create-controls-draft.utils';
import { redditSpendCapDraftRefusal, redditSpendCapField, redditAmountFromInput, redditSpendCapRefusal } from './campaign-reddit-spend-cap.utils';

const FIELD = 'redditConfig.spendCap';

describe('redditSpendCapRefusal (create route)', () => {
  it.each<[string, unknown, boolean]>([
    ['not an object', null, true],
    ['absent, without the flag', { budgetUsd: 100 }, false],
    ['a whole amount', { spendCap: 500, budgetType: 'daily' }, true],
    ['six decimal places', { spendCap: 12.345678, budgetType: 'daily' }, true],
    ['the most Reddit takes', { spendCap: 1e9, budgetType: 'daily' }, true],
    ['a daily budget in any case', { spendCap: 500, budgetType: ' Daily ' }, true],
    ['a lifetime budget with per-ad-group budgets', { spendCap: 500, budgetType: 'lifetime', adGroupBudgets: { adGroup: 50 } }, true],
  ])('accepts %s', (_name, raw, enabled) => {
    expect(redditSpendCapRefusal(raw, enabled)).toBeNull();
  });

  it.each<[string, unknown, boolean, string]>([
    ['a case variant of the key, whatever the flag', { SpendCap: 5 }, false, 'spelled exactly'],
    ['null', { spendCap: null }, true, 'as a number'],
    ['text', { spendCap: '500' }, true, 'as a number'],
    ['the field without the flag', { spendCap: 500 }, false, 'not enabled'],
    ['zero', { spendCap: 0 }, true, 'more than 0'],
    ['over 1e9', { spendCap: 1e9 + 1 }, true, 'at most'],
    ['seven decimal places, refused rather than rounded', { spendCap: 1.0000001 }, true, '6 decimal places'],
    ['one lifetime budget, the default (cs#1176)', { spendCap: 500 }, true, 'one lifetime budget'],
    ['one lifetime budget, sent', { spendCap: 500, budgetType: 'lifetime', adGroupBudgets: null }, true, 'one lifetime budget'],
  ])('refuses %s', (_name, raw, enabled, message) => {
    const refusal = redditSpendCapRefusal(raw, enabled);
    expect(refusal?.field).toBe(FIELD);
    expect(refusal?.message).toContain(message);
  });
});

describe('the spend cap box', () => {
  it('sends a set cap only on an explicit yes', () => {
    expect(redditSpendCapField(250, true)).toEqual({ spendCap: 250 });
    expect(redditSpendCapField(250, null)).toEqual({});
    expect(redditSpendCapField(null, true)).toEqual({});
  });

  it.each<[string, number | null, boolean | null, string | null]>([
    ['no cap', null, false, null],
    ['a sendable cap', 250, true, null],
    ['a cap held while the flag is off', 250, false, 'cannot send now'],
    ['a cap held while the flag is unanswered', 250, null, 'cannot send now'],
    ['an unreadable box', Number.NaN, true, 'not a number'],
    ['an unreadable box held while the flag is off', Number.NaN, false, 'cannot send now'],
  ])('holds Create for %s', (_name, cap, enabled, expected) => {
    const refusal = redditSpendCapDraftRefusal(cap, enabled, { budgetType: 'daily', adGroupBudgets: false });
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });

  it.each<[string, RedditSpendCapBudget, boolean]>([
    ['one lifetime budget', { budgetType: 'lifetime', adGroupBudgets: false }, true],
    ['one daily budget', { budgetType: 'daily', adGroupBudgets: false }, false],
    ['lifetime per-ad-group budgets', { budgetType: 'lifetime', adGroupBudgets: true }, false],
  ])('with %s, holds Create: %j', (_name, budget, held) => {
    expect(redditSpendCapDraftRefusal(250, true, budget)?.includes('daily budget or per-ad-group budgets') ?? false).toBe(held);
    expect(redditSpendCapDraftRefusal(null, true, budget)).toBeNull();
  });

  it.each<[string, string, number | null]>([
    ['blank, no cap', '  ', null],
    ['a number', ' 250.5 ', 250.5],
  ])('reads %s', (_name, text, expected) => {
    expect(redditAmountFromInput(text)).toBe(expected);
  });

  it.each<[string, unknown, number | undefined]>([
    ['a number', 300, 300],
    ['text', '300', undefined],
    ['null (a NaN once saved)', null, undefined],
    ['a box that did not read as a number', 'unreadable', Number.NaN],
  ])('restores %s from a draft', (_name, stored, expected) => {
    expect(redditSpendCapFromDraft(stored)).toBe(expected);
  });
});
