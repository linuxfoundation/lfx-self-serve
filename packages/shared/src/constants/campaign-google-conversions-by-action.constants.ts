// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignGoogleConversionsByActionPanelState } from '../interfaces/campaign.interface';

// Google Ads conversions by conversion action on the Optimize tab (#7570, lfx-v2-campaign-service#952).

/**
 * The code on the BFF's own 404 when this deployment does not serve the per-action read: its briefs flag is
 * off, or campaign-service predates the route (lfx-v2-campaign-service#952) and answered an unknown-route
 * 404. The Optimize tab then says so quietly rather than show an error.
 */
export const CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED_CODE = 'CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED';

/** What the conversions-by-action table says when this deployment does not serve the read. */
export const CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_UNAVAILABLE_MESSAGE = 'Conversions by action are not available on this deployment yet.';

/** What the table says when its read fails, by status; a 409 keeps campaign-service's own sentence. */
export const CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_ERRORS: Readonly<Record<number, string>> = {
  400: 'Conversions by action are read for Google Ads campaigns only.',
  403: 'You do not have permission to read this campaign.',
  404: 'Conversions by action are not available: this project has no Google Ads connection, or Google no longer holds the campaign.',
  500: 'Conversions by action could not be read because of a connection problem an administrator must fix.',
  503: 'Google Ads could not be reached, or answered with something LFX One could not trust. Try again.',
};

/** The fallback for a failed read with no mapped status. */
export const CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_FALLBACK = 'Conversions by action could not be read. Try again.';

/** The fallback for a 409 whose campaign-service sentence could not be read. */
export const CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_CONFLICT_FALLBACK =
  'This campaign cannot be read yet: it has not been created on Google Ads, or it belongs to another account.';

/** The table before the operator asks for a read. */
export const CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_PANEL_IDLE: CampaignGoogleConversionsByActionPanelState = { status: 'idle', table: null, message: '' };
