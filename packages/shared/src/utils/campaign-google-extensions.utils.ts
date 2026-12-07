// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES,
  GOOGLE_BRIEF_CALLOUT_COUNT,
  GOOGLE_BRIEF_OFF_GOAL_SITELINK_PATH,
  googleAdsToLower,
  googleAdsTrimSpace,
} from '../constants/campaign.constants';

/**
 * Whether a sitelink destination is a page a brief never drafts (#6736, Google Ads reviewer B7): a sponsorship,
 * call-for-papers, talk-submission or volunteer page ({@link GOOGLE_BRIEF_OFF_GOAL_SITELINK_PATH}), judged on the URL's
 * path. `false` for anything that does not parse, which the callers' own URL checks refuse anyway.
 */
export function isOffGoalSitelinkUrl(url: string): boolean {
  try {
    return GOOGLE_BRIEF_OFF_GOAL_SITELINK_PATH.test(decodeURIComponent(new URL(url).pathname));
  } catch {
    return false;
  }
}

/**
 * Shape a model's callout response into the bounded, de-duplicated list the editor opens on (moved here from the
 * BFF in #6736 so the counts are tested on their own).
 *
 * Accepts the wrapped object form (`{ "callouts": [...] }`) alongside the bare array the prompt asks for: the same
 * model answers both, and it wraps intermittently.
 *
 * De-duplication is case-insensitive because the editor's own add-guard is (`googleAdsToLower(c) === key`): a list
 * seeded with both "Free To Attend" and "free to attend" would show two rows the operator then cannot re-add after
 * deleting either.
 *
 * An over-long answer is DROPPED, not shortened. Every other guard in this feature refuses over-long text instead of
 * rewriting it (`addGoogleCallout` returns false, upstream's `validateCallouts` refuses the whole create), so cutting
 * here would make the generator the one place that invents wording nobody wrote. The prompt asks for more candidates
 * than `max` (C3), so the drops still leave a full list. Stops at `max`, {@link GOOGLE_BRIEF_CALLOUT_COUNT} by default.
 */
export function shapeGoogleCallouts(parsed: unknown, max: number = GOOGLE_BRIEF_CALLOUT_COUNT): string[] {
  const raw = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>)['callouts'] : parsed;
  if (!Array.isArray(raw)) return [];
  const callouts: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (callouts.length >= max) break;
    if (typeof entry !== 'string') continue;
    const text = googleAdsTrimSpace(entry);
    if (!text || [...text].length > GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES) continue;
    const key = googleAdsToLower(text);
    if (seen.has(key)) continue;
    seen.add(key);
    callouts.push(text);
  }
  return callouts;
}
