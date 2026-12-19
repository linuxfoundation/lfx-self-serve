// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REDDIT_MAX_NEGATIVE_KEYWORDS, REDDIT_SPEND_CAP_UNREADABLE } from '../constants/campaign.constants';
import type { RedditAdGroupBudgetsDraft } from '../interfaces/campaign.interface';
import { redditKeywordEntry } from './campaign-reddit-keywords.utils';
import { redditNegativeKeywordHeld, redditNegativeKeywordTextRefusal } from './campaign-reddit-negative-keyword-text.utils';

// How a stored draft restores the Reddit create controls of cs#901/#902 (negative keywords, per-ad-group budgets, spend
// cap). campaign-reddit-draft.utils runs on the eager path, so these readers live apart from the create rules, which
// only the campaigns screens load.

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** A stored draft list as the editor holds it: text entries its rules take, each once, at most 60; else `undefined`. */
export function redditNegativeKeywordsFromDraft(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || redditNegativeKeywordTextRefusal(entry) !== null || redditNegativeKeywordHeld(out, entry)) continue;
    out.push(redditKeywordEntry(entry));
  }
  return out.slice(0, REDDIT_MAX_NEGATIVE_KEYWORDS);
}

/** A stored draft's budgets: an object with a boolean `enabled` and a finite `communitiesUsd` or `null`; else `undefined`. */
export function redditAdGroupBudgetsFromDraft(value: unknown): RedditAdGroupBudgetsDraft | undefined {
  const record = plainRecord(value);
  if (!record || typeof record['enabled'] !== 'boolean') return undefined;
  const communities = record['communitiesUsd'];
  return { enabled: record['enabled'], communitiesUsd: typeof communities === 'number' && Number.isFinite(communities) ? communities : null };
}

/**
 * A stored draft's spend cap: a finite number; `NaN` for a box that held text that is not a number
 * (`REDDIT_SPEND_CAP_UNREADABLE`), so Create stays held; else `undefined` (no cap).
 */
export function redditSpendCapFromDraft(value: unknown): number | undefined {
  if (value === REDDIT_SPEND_CAP_UNREADABLE) return Number.NaN;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
