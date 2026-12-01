// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MIN_HIGH_INTENT_KEYWORDS } from '../constants/campaign.constants';
import type { CampaignGoal } from '../interfaces/campaign.interface';

/**
 * The generated keywords a brief keeps for its campaign goal (#6447). A conversions campaign keeps only its
 * High-intent keywords, because Medium and Low intent spend on people researching a topic rather than looking
 * for the event. If fewer than {@link MIN_HIGH_INTENT_KEYWORDS} would remain, the whole list is kept, so a thin
 * answer from the model never leaves the campaign nothing to serve on. Every other goal keeps the whole list.
 */
export function keywordsForCampaignGoal<T extends { intentLevel: string }>(keywords: T[], goal: CampaignGoal | null | undefined): T[] {
  if (goal !== 'conversions') return keywords;
  const high = keywords.filter((keyword) => keyword.intentLevel === 'High');
  return high.length >= MIN_HIGH_INTENT_KEYWORDS ? high : keywords;
}

/**
 * Drop every generated negative keyword that names a year (#6447). People search for last year's edition by name
 * when they look for this year's event ("kubecon 2026" for a 2027 event), so a year is never a safe exclusion,
 * and a bare year would block every "event + year" search outright.
 */
export function negativeKeywordsWithoutYears(negatives: string[]): string[] {
  return negatives.filter((term) => !/\b(19|20)\d{2}\b/u.test(term));
}
