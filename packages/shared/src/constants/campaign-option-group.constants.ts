// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { GoogleOptionGroupId } from '../interfaces/campaign-option-group.interface';

/** The optional Google groups on Implement, in order, with what each says it holds (#8120). */
export const GOOGLE_OPTION_GROUPS = [
  { id: 'audience', title: 'Who sees the ads', hint: 'Languages, days and hours, devices, audiences, and who or where to leave out.' },
  { id: 'extras', title: 'Extra links, ads and negative keywords', hint: 'Sitelinks, callouts and other extras shown with the ad.' },
  { id: 'bidding', title: 'Bidding and conversions', hint: 'How Google spends the budget, and which actions it aims for.' },
  { id: 'tracking', title: 'Tracking and landing pages', hint: 'LFX already adds its campaign tracking to every link.' },
] as const satisfies readonly { id: GoogleOptionGroupId; title: string; hint: string }[];

export const CAMPAIGN_OPTION_GROUP_DEFAULT = 'Using defaults';
export const CAMPAIGN_OPTION_GROUP_PROBLEM = 'Needs a fix';
