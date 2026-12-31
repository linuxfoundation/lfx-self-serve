// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignMetaDailyPanelState } from '../interfaces/campaign-daily-performance.interface';

// A Meta campaign's results per day on the Optimize tab (#7965, lfx-v2-campaign-service#1009).
// Deliberately NOT exported from the constants barrel, like the creative table's: import it by path.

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
