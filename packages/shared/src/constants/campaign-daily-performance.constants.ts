// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignMetaDailyPanelState } from '../interfaces/campaign-daily-performance.interface';

// A Meta campaign's results per day on the Optimize tab (#7965, lfx-v2-campaign-service#1009).

/** The daily table before the operator asks for a read. */
export const CAMPAIGN_META_DAILY_PANEL_IDLE: CampaignMetaDailyPanelState = { status: 'idle', table: null, message: '' };

/** What the daily table says when its read fails, by status; a 409's and campaign-service's own 404's sentence is kept instead. */
export const CAMPAIGN_META_DAILY_READ_ERRORS: Readonly<Record<number, string>> = {
  403: 'You do not have permission to read this campaign.',
  404: 'Results per day are not available: this project has no Meta connection.',
  500: 'Results per day could not be read because of a connection problem an administrator must fix.',
  503: 'Meta could not be reached, or answered with something LFX One could not trust. Try again.',
};

/** The fallback for a failed daily read with no mapped status. */
export const CAMPAIGN_META_DAILY_READ_FALLBACK = 'Results per day could not be read. Try again.';

/** The fallback for a 409 whose campaign-service sentence could not be read. */
export const CAMPAIGN_META_DAILY_READ_CONFLICT_FALLBACK =
  'This campaign cannot be read yet: it has not been created on Meta, or it belongs to another ad account.';

/** How far back a Meta daily range may start, in months: Meta keeps no older results (lfx-v2-campaign-service#1009). */
export const DAILY_PERFORMANCE_MAX_MONTHS_BACK = 37;

/** Why a pair of days cannot be read (#7969), checked before anything is asked of Meta. */
export const DAILY_PERFORMANCE_RANGE_REFUSALS = {
  incomplete: 'Pick both a first and a last day, or leave both blank for the last 30 days.',
  invalid: 'Enter each day as a real date.',
  order: 'The first day must not be after the last day.',
  future: 'The last day must not be after today (UTC).',
  tooOld: `The first day must be within the last ${DAILY_PERFORMANCE_MAX_MONTHS_BACK} months: Meta keeps no older results.`,
} as const;
