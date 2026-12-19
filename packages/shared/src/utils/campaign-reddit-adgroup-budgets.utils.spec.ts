// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { redditAdGroupBudgetsFromDraft } from './campaign-reddit-create-controls-draft.utils';
import type { RedditAdGroupBudgetsConflictInput, RedditAdGroupBudgetsContext, RedditAdGroupBudgetsDraft } from '../interfaces/campaign.interface';
import {
  redditAdGroupBudgetsConflict,
  redditAdGroupBudgetsDraftRefusal,
  redditAdGroupBudgetsField,
  redditAdGroupBudgetsRefusal,
  redditAdGroupBudgetsToggled,
  redditSplitsAdGroups,
} from './campaign-reddit-adgroup-budgets.utils';

const FIELD = 'redditConfig.adGroupBudgets';
const SPLIT = { subreddits: ['kubernetes'], keywords: ['service mesh'] };
// A 10-day flight from a fixed "now", so the $5 daily floor is $50 per ad group on a lifetime budget.
const NOW = Date.parse('2027-01-01T00:00:00Z');
const FLIGHT = { budgetType: 'lifetime' as const, startDate: '2027-01-01', endDate: '2027-01-11', nowMs: NOW };

describe('redditSplitsAdGroups', () => {
  it.each<[string, string[], string[], boolean]>([
    ['subreddits and keywords', ['kubernetes'], ['mesh'], true],
    ['subreddits only', ['kubernetes'], [], false],
    ['keywords only', [], ['mesh'], false],
    ['subreddits that normalise away', ['r/', ' '], ['mesh'], false],
  ])('%s', (_name, subreddits, keywords, expected) => {
    expect(redditSplitsAdGroups(subreddits, keywords)).toBe(expected);
  });
});

describe('redditAdGroupBudgetsConflict', () => {
  // Text that is not a known window, as the create route can be sent it.
  const paddedWindow = (text: string): RedditAdGroupBudgetsConflictInput => ({
    attributionWindow: text as RedditAdGroupBudgetsConflictInput['attributionWindow'],
  });

  it.each<[string, RedditAdGroupBudgetsConflictInput, string | null]>([
    ['nothing conflicting', {}, null],
    ['a manual bid, which stays on the ad groups', { bidding: { strategy: 'manual' } }, null],
    ['an empty schedule', { schedule: [] }, null],
    ['an attribution window', { attributionWindow: 'SEVEN_DAY_CLICKS' }, 'attribution window'],
    // Go's strings.TrimSpace, as campaign-service reads it: U+0085 is space, U+FEFF is not.
    ['a window of only U+0085, blank to campaign-service', paddedWindow('\u0085 '), null],
    ['a window of only U+FEFF, not blank to campaign-service', paddedWindow('\uFEFF'), 'attribution window'],
    ['a schedule', { schedule: [{ startDay: 1, startHour: 9, endDay: 1, endHour: 17 }] }, 'dayparting schedule'],
    ['a target cost', { bidding: { strategy: 'targetCost' } }, 'target cost or cost cap'],
    ['a cost cap', { bidding: { strategy: 'costCap' } }, 'target cost or cost cap'],
  ])('%s', (_name, config, expected) => {
    const conflict = redditAdGroupBudgetsConflict(config);
    if (expected === null) expect(conflict).toBeNull();
    else expect(conflict).toContain(expected);
  });
});

describe('redditAdGroupBudgetsRefusal (create route)', () => {
  it.each<[string, unknown, boolean]>([
    ['not an object', null, true],
    ['absent, without the flag', { budgetUsd: 100 }, false],
    ['one ad group taking the budget', { budgetUsd: 100, adGroupBudgets: { adGroup: 100 } }, true],
    ['a split create, adding up to the micro-unit', { ...SPLIT, budgetUsd: 100.000001, adGroupBudgets: { communities: 60, keywords: 40.000001 } }, true],
    ['a manual bid', { budgetUsd: 100, adGroupBudgets: { adGroup: 100 }, bidding: { strategy: 'manual', bidAmount: 1 } }, true],
    // A conflicting field of the wrong type is its own check's refusal (campaign-service runs it first), never a throw here.
    ['an attribution window that is not text', { budgetUsd: 100, adGroupBudgets: { adGroup: 100 }, attributionWindow: 7 }, true],
    ['a schedule that is not a list', { budgetUsd: 100, adGroupBudgets: { adGroup: 100 }, schedule: 'weekdays' }, true],
    ['a bidding that is not an object', { budgetUsd: 100, adGroupBudgets: { adGroup: 100 }, bidding: 'costCap' }, true],
  ])('accepts %s', (_name, raw, enabled) => {
    expect(redditAdGroupBudgetsRefusal(raw, enabled)).toBeNull();
  });

  it.each<[string, unknown, boolean, string]>([
    ['a case variant of the key, whatever the flag', { AdGroupBudgets: { adGroup: 1 } }, false, 'spelled exactly'],
    ['null', { adGroupBudgets: null }, true, '{"communities"'],
    ['an empty object', { adGroupBudgets: {} }, true, '{"communities"'],
    ['an unknown key', { adGroupBudgets: { AdGroup: 100 } }, true, '{"communities"'],
    ['a non-number', { adGroupBudgets: { adGroup: '100' } }, true, '{"communities"'],
    ['the field without the flag', { budgetUsd: 100, adGroupBudgets: { adGroup: 100 } }, false, 'not enabled'],
    ['an attribution window', { budgetUsd: 100, adGroupBudgets: { adGroup: 100 }, attributionWindow: 'SEVEN_DAY_CLICKS' }, true, 'attribution window'],
    ['adGroup on a split create', { ...SPLIT, budgetUsd: 100, adGroupBudgets: { adGroup: 100 } }, true, 'two ad groups'],
    ['split keys on a single ad group', { budgetUsd: 100, adGroupBudgets: { communities: 50, keywords: 50 } }, true, 'one ad group'],
    ['a split create missing one key', { ...SPLIT, budgetUsd: 100, adGroupBudgets: { communities: 100 } }, true, "The keywords ad group's budget"],
    ['a zero amount', { budgetUsd: 0, adGroupBudgets: { adGroup: 0 } }, true, 'more than 0'],
    ['an amount over 1e9', { budgetUsd: 2e9, adGroupBudgets: { adGroup: 2e9 } }, true, 'at most'],
    ['an amount under one micro-unit', { budgetUsd: 1e-7, adGroupBudgets: { adGroup: 1e-7 } }, true, 'too small'],
    ['a total off by a micro-unit', { ...SPLIT, budgetUsd: 100, adGroupBudgets: { communities: 60, keywords: 40.000001 } }, true, 'add up'],
  ])('refuses %s', (_name, raw, enabled, message) => {
    const refusal = redditAdGroupBudgetsRefusal(raw, enabled);
    expect(refusal?.field).toBe(FIELD);
    expect(refusal?.message).toContain(message);
  });
});

describe('the per-ad-group budget editor', () => {
  const on: RedditAdGroupBudgetsDraft = { enabled: true, communitiesUsd: 60 };
  const single: RedditAdGroupBudgetsContext = { enabled: true, split: false, budgetUsd: 100 };
  const split: RedditAdGroupBudgetsContext = { enabled: true, split: true, budgetUsd: 100.1 };

  it('sends the one ad group the budget, or the communities share and the rest, only on an explicit yes and while on', () => {
    expect(redditAdGroupBudgetsField(on, single)).toEqual({ adGroupBudgets: { adGroup: 100 } });
    expect(redditAdGroupBudgetsField(on, split)).toEqual({ adGroupBudgets: { communities: 60, keywords: 40.1 } });
    expect(redditAdGroupBudgetsField(on, { ...split, enabled: null })).toEqual({});
    expect(redditAdGroupBudgetsField({ ...on, enabled: false }, split)).toEqual({});
  });

  it.each<[string, RedditAdGroupBudgetsDraft, RedditAdGroupBudgetsContext, RedditAdGroupBudgetsConflictInput, string | null]>([
    ['budgets off', { enabled: false, communitiesUsd: 1 }, { ...single, enabled: false }, { attributionWindow: 'SEVEN_DAY_CLICKS' }, null],
    ['one ad group over the floor', on, single, {}, null],
    ['a split over the floor', on, { ...split, budgetUsd: 120 }, {}, null],
    ['budgets held while the flag is unanswered', on, { ...single, enabled: null }, {}, 'cannot send now'],
    ['budgets held while the flag is off', on, { ...single, enabled: false }, {}, 'cannot send now'],
    ['a schedule beside them', on, single, { schedule: [{ startDay: 1, startHour: 9, endDay: 1, endHour: 17 }] }, 'dayparting'],
    ['no communities share', { enabled: true, communitiesUsd: null }, split, {}, "Enter the communities ad group's budget."],
    ['a communities share taking the whole budget', { enabled: true, communitiesUsd: 100.1 }, split, {}, "The keywords ad group's budget"],
    ['a keywords share under the floor', on, split, {}, 'The keywords ad group: Reddit needs at least $5 a day'],
    ['a communities share under the floor', { enabled: true, communitiesUsd: 20 }, split, {}, 'The communities ad group: Reddit needs'],
  ])('holds Create for %s', (_name, draft, context, conflict, expected) => {
    const refusal = redditAdGroupBudgetsDraftRefusal(draft, context, conflict, FLIGHT);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });

  it('seeds half the budget, to the cent, when turned on with no share yet', () => {
    expect(redditAdGroupBudgetsToggled({ enabled: false, communitiesUsd: null }, true, 125.55)).toEqual({ enabled: true, communitiesUsd: 62.78 });
    expect(redditAdGroupBudgetsToggled({ enabled: false, communitiesUsd: 30 }, true, 100)).toEqual({ enabled: true, communitiesUsd: 30 });
    expect(redditAdGroupBudgetsToggled(on, false, 100)).toEqual({ enabled: false, communitiesUsd: 60 });
  });

  it.each<[string, unknown, RedditAdGroupBudgetsDraft | undefined]>([
    ['not an object', true, undefined],
    ['no boolean enabled', { enabled: 'yes', communitiesUsd: 1 }, undefined],
    ['a held share', { enabled: true, communitiesUsd: 25 }, { enabled: true, communitiesUsd: 25 }],
    ['an unreadable share', { enabled: true, communitiesUsd: 'x' }, { enabled: true, communitiesUsd: null }],
  ])('restores %s from a draft', (_name, stored, expected) => {
    expect(redditAdGroupBudgetsFromDraft(stored)).toEqual(expected);
  });
});
