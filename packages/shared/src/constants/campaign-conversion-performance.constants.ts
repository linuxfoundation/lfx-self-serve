// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignConversionPerformancePanelState } from '../interfaces/campaign.interface';

// LinkedIn's conversions by conversion rule on the Optimize tab (#7556, lfx-v2-campaign-service#938).
// Deliberately NOT exported from the constants barrel, for the creative table's reason: import it by path.

/**
 * The code on the BFF's own 404 when this deployment does not serve the per-rule read: its briefs flag is
 * off, or campaign-service predates the route (lfx-v2-campaign-service#938) and answered an unknown-route
 * 404. The Optimize tab then says so quietly rather than show an error.
 */
export const CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED_CODE = 'CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED';

/** What the conversions-by-rule table says when this deployment does not serve the read. */
export const CAMPAIGN_CONVERSION_PERFORMANCE_UNAVAILABLE_MESSAGE = 'Conversions by rule are not available on this deployment yet.';

/** What the table says when its read fails, by status; a 409 keeps campaign-service's own sentence. */
export const CAMPAIGN_CONVERSION_PERFORMANCE_READ_ERRORS: Readonly<Record<number, string>> = {
  400: 'Conversions by rule are read for LinkedIn campaigns only.',
  403: 'You do not have permission to read this campaign.',
  404: 'Conversions by rule are not available: this project has no LinkedIn connection.',
  500: 'Conversions by rule could not be read because of a connection problem an administrator must fix.',
  503: 'LinkedIn could not be reached, or answered with something LFX One could not trust. Try again.',
};

/** The fallback for a failed read with no mapped status. */
export const CAMPAIGN_CONVERSION_PERFORMANCE_READ_FALLBACK = 'Conversions by rule could not be read. Try again.';

/** The fallback for a 409 whose campaign-service sentence could not be read. */
export const CAMPAIGN_CONVERSION_PERFORMANCE_READ_CONFLICT_FALLBACK =
  'This campaign cannot be read yet: it has not been created on LinkedIn, or it belongs to another account.';

/** The table before the operator asks for a read. */
export const CAMPAIGN_CONVERSION_PERFORMANCE_PANEL_IDLE: CampaignConversionPerformancePanelState = { status: 'idle', table: null, message: '' };
