// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  REDDIT_ADGROUP_BUDGET_KEYS,
  REDDIT_ADGROUP_BUDGETS_FIELD,
  REDDIT_BID_STRATEGIES,
  REDDIT_MAX_BUDGET_USD,
  REDDIT_MICROS_PER_UNIT,
} from '../constants/campaign.constants';
import type {
  RedditAdGroupBudgetKey,
  RedditAdGroupBudgets,
  RedditAdGroupBudgetsConflictInput,
  RedditAdGroupBudgetsContext,
  RedditAdGroupBudgetsDraft,
  RedditAdGroupBudgetsFlight,
  RedditConfigRefusal,
} from '../interfaces/campaign.interface';
import { foldKey } from './campaign-linkedin-config.utils';
import { goTrimSpace } from './campaign-linkedin.utils';
import { redditBudgetFloorWarning, redditEffectiveSubreddits } from './campaign-reddit-form.utils';

/**
 * Reddit per-ad-group budgets at create (cs#902): `redditConfig.adGroupBudgets` turns campaign budget optimization off
 * and gives each ad group its own budget. Held to campaign-service's `checkRedditAdGroupBudgets`: an object of numbers
 * keyed exactly `communities` and `keywords` on a create with both subreddits and keywords (the split ad groups), else
 * `adGroup`; each amount above zero, at most 1e9, at least one micro-unit; their total equal to `budgetUsd` to the
 * micro-unit; each clearing Reddit's $5 daily floor on its own; and never with an attribution window, a dayparting
 * schedule or a target cost or cost cap, which Reddit documents only under campaign budget optimization.
 *
 * The tab asks for the communities ad group's share on a split create and gives the keywords ad group the rest, so the
 * total always equals the budget; a single ad group takes the whole budget.
 */

const KEY = 'adGroupBudgets';
const SHAPE = 'Send the ad-group budgets as {"communities": n, "keywords": n} for a create with both subreddits and keywords, else {"adGroup": n}.';

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** An amount in micro-units, as campaign-service rounds it (`toMicrodollars`). */
function micros(amount: number): number {
  return Math.round(amount * REDDIT_MICROS_PER_UNIT);
}

/** What each ad group is called in a message. */
const AD_GROUP_LABELS: Readonly<Record<RedditAdGroupBudgetKey, string>> = {
  communities: 'The communities ad group',
  keywords: 'The keywords ad group',
  adGroup: 'The ad group',
};

/** Whether a create with these subreddits and keywords makes the split Communities and Keywords ad groups (`SplitsAdGroups`). */
export function redditSplitsAdGroups(subreddits: readonly string[], keywords: readonly string[]): boolean {
  return redditEffectiveSubreddits(subreddits).length > 0 && keywords.length > 0;
}

/**
 * Why per-ad-group budgets cannot go with the create's other choices, or `null` (`CheckAdGroupBudgetsCompatible`): an
 * attribution window, a dayparting schedule, or a target cost or cost cap, each of which needs campaign budget
 * optimization. Read off what the request carries, so a choice at its default (and so not sent) conflicts with nothing.
 */
export function redditAdGroupBudgetsConflict(config: RedditAdGroupBudgetsConflictInput): string | null {
  if (goTrimSpace(config.attributionWindow ?? '') !== '') {
    return 'Per-ad-group budgets turn off campaign budget optimization, which an attribution window needs. Set the attribution window back to its default, or keep one campaign budget.';
  }
  if ((config.schedule ?? []).length > 0) {
    return 'Per-ad-group budgets turn off campaign budget optimization, which a dayparting schedule needs. Remove the schedule, or keep one campaign budget.';
  }
  if ((REDDIT_BID_STRATEGIES as readonly unknown[]).includes(config.bidding?.strategy)) {
    return 'Per-ad-group budgets turn off campaign budget optimization, which a target cost or cost cap needs. Remove the target cost or cost cap, or keep one campaign budget.';
  }
  return null;
}

/**
 * The conflicting choices as campaign-service's best-effort decode reads them off the raw config: a field of the wrong
 * type decodes to its zero value (no window, no schedule, no strategy), so it conflicts with nothing here and is refused
 * by its own check, which campaign-service runs first (the attribution window, the schedule, the bidding).
 */
function conflictInput(config: Record<string, unknown>): RedditAdGroupBudgetsConflictInput {
  const window = config['attributionWindow'];
  const schedule = config['schedule'];
  const strategy = plainRecord(config['bidding'])?.['strategy'];
  return {
    // Any text, not only a known window: the conflict reads presence, and the window's own check judges the value.
    attributionWindow: typeof window === 'string' ? (window as RedditAdGroupBudgetsConflictInput['attributionWindow']) : undefined,
    schedule: Array.isArray(schedule) ? (schedule as RedditAdGroupBudgetsConflictInput['schedule']) : undefined,
    bidding: typeof strategy === 'string' ? { strategy } : undefined,
  };
}

/** Why one ad-group amount is refused, or `null`: above zero, at most 1e9, and at least one micro-unit. */
function amountRefusal(key: RedditAdGroupBudgetKey, amount: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0 || amount > REDDIT_MAX_BUDGET_USD) {
    return `${AD_GROUP_LABELS[key]}'s budget must be more than 0 and at most ${REDDIT_MAX_BUDGET_USD.toLocaleString('en-US')}.`;
  }
  if (micros(amount) < 1) return `${AD_GROUP_LABELS[key]}'s budget is too small to send.`;
  return null;
}

/**
 * Why the create route refuses `raw`'s per-ad-group budgets, or `null`, in campaign-service's order: a case variant of
 * the key, whatever the flag; a value that is not an object of known keys and numbers (`null` and `{}` included); the
 * field while this deployment cannot send it (`enabled`), refused, never dropped; a conflicting choice
 * ({@link redditAdGroupBudgetsConflict}); keys that do not match the ad groups the create makes; each amount; and the
 * total against `budgetUsd`. The $5 daily floor needs the flight and the clock, so it is left to campaign-service's own
 * 400 here and held on the tab ({@link redditAdGroupBudgetsDraftRefusal}). Absent, nothing is checked.
 */
export function redditAdGroupBudgetsRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  const config = plainRecord(raw);
  if (!config) return null;
  const field = REDDIT_ADGROUP_BUDGETS_FIELD;
  if (Object.keys(config).some((other) => other !== KEY && foldKey(other) === foldKey(KEY))) {
    return { field, message: `Send the ad-group budgets as "${KEY}", spelled exactly.` };
  }
  if (!(KEY in config) || config[KEY] === undefined) return null;
  const budgets = plainRecord(config[KEY]);
  if (!budgets || Object.keys(budgets).length === 0) return { field, message: SHAPE };
  const known = REDDIT_ADGROUP_BUDGET_KEYS as readonly string[];
  if (Object.entries(budgets).some(([key, value]) => !known.includes(key) || typeof value !== 'number')) return { field, message: SHAPE };
  if (!enabled) return { field, message: 'Reddit per-ad-group budgets are not enabled on this deployment. Remove them and create again.' };
  const conflict = redditAdGroupBudgetsConflict(conflictInput(config));
  if (conflict !== null) return { field, message: conflict };
  const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []);
  const split = redditSplitsAdGroups(strings(config['subreddits']), strings(config['keywords']));
  const amounts = budgets as RedditAdGroupBudgets;
  if (split && amounts.adGroup !== undefined) {
    return {
      field,
      message: 'This create targets communities and keywords, so it makes two ad groups: set "communities" and "keywords" instead of "adGroup".',
    };
  }
  if (!split && (amounts.communities !== undefined || amounts.keywords !== undefined)) {
    return { field, message: 'This create makes one ad group: set "adGroup" instead of "communities" and "keywords".' };
  }
  const keys: RedditAdGroupBudgetKey[] = split ? ['communities', 'keywords'] : ['adGroup'];
  for (const key of keys) {
    const refusal = amountRefusal(key, amounts[key] ?? 0);
    if (refusal !== null) return { field, message: refusal };
  }
  const total = keys.reduce((sum, key) => sum + micros(amounts[key] ?? 0), 0);
  const budget = config['budgetUsd'];
  if (typeof budget !== 'number' || micros(budget) !== total) return { field, message: 'The ad-group budgets must add up to the campaign budget exactly.' };
  return null;
}

// === The Implement tab's per-ad-group budgets (cs#902) ===

/** The keywords ad group's share on a split create: the budget less the communities share, to the micro-unit. */
export function redditKeywordsAdGroupBudget(budgetUsd: number, communitiesUsd: number | null): number {
  return (micros(budgetUsd) - micros(communitiesUsd ?? 0)) / REDDIT_MICROS_PER_UNIT;
}

/** The `redditConfig` key a create carries: only on an explicit yes and while turned on; the split pair or the one ad group. */
export function redditAdGroupBudgetsField(draft: RedditAdGroupBudgetsDraft, context: RedditAdGroupBudgetsContext): { adGroupBudgets?: RedditAdGroupBudgets } {
  if (context.enabled !== true || !draft.enabled) return {};
  if (!context.split) return { adGroupBudgets: { adGroup: context.budgetUsd } };
  const communities = draft.communitiesUsd ?? 0;
  return { adGroupBudgets: { communities, keywords: redditKeywordsAdGroupBudget(context.budgetUsd, communities) } };
}

/**
 * Why Create is held for the per-ad-group budgets, or `null`; nothing while they are off. In order: a draft holding them
 * while this deployment cannot send them (held, never dropped); a conflicting choice; a communities share that is not
 * set; then {@link redditAdGroupBudgetsRefusal} on what the create would send; then each ad group against Reddit's $5
 * daily floor for the flight (`redditBudgetFloorWarning`).
 */
export function redditAdGroupBudgetsDraftRefusal(
  draft: RedditAdGroupBudgetsDraft,
  context: RedditAdGroupBudgetsContext,
  conflictWith: RedditAdGroupBudgetsConflictInput,
  flight: RedditAdGroupBudgetsFlight
): string | null {
  if (!draft.enabled) return null;
  if (context.enabled !== true) {
    return 'This draft holds Reddit per-ad-group budgets, which this deployment cannot send now. Turn them off to create with one campaign budget.';
  }
  const conflict = redditAdGroupBudgetsConflict(conflictWith);
  if (conflict !== null) return conflict;
  if (context.split && draft.communitiesUsd === null) return "Enter the communities ad group's budget.";
  const field = redditAdGroupBudgetsField(draft, context);
  const refusal = redditAdGroupBudgetsRefusal(
    { ...field, budgetUsd: context.budgetUsd, ...(context.split ? { subreddits: ['x'], keywords: ['x'] } : {}) },
    true
  );
  if (refusal !== null) return refusal.message;
  for (const [key, amount] of Object.entries(field.adGroupBudgets ?? {}) as [RedditAdGroupBudgetKey, number][]) {
    const floor = redditBudgetFloorWarning(amount, flight.budgetType, flight.startDate, flight.endDate, flight.nowMs);
    if (floor !== null) return `${AD_GROUP_LABELS[key]}: ${floor}`;
  }
  return null;
}

/** The budgets after the toggle: turning them on with no communities share yet seeds half the budget, to the cent. */
export function redditAdGroupBudgetsToggled(draft: RedditAdGroupBudgetsDraft, enabled: boolean, budgetUsd: number): RedditAdGroupBudgetsDraft {
  const seed = Number.isFinite(budgetUsd) && budgetUsd > 0 ? Math.round(budgetUsd * 50) / 100 : null;
  return { enabled, communitiesUsd: enabled && draft.communitiesUsd === null ? seed : draft.communitiesUsd };
}
