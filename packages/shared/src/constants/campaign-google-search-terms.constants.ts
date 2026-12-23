// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignGoogleSearchTermsPanelState } from '../interfaces/campaign.interface';

// A Google Ads campaign's search terms on the Optimize tab (#7555, lfx-v2-campaign-service#935).

/**
 * The code on the BFF's own 404 when this deployment does not serve the search terms read: its briefs
 * flag is off, or campaign-service predates the route (lfx-v2-campaign-service#935) and answered an
 * unknown-route 404. The panel then says it is not available rather than show an error.
 */
export const CAMPAIGN_GOOGLE_SEARCH_TERMS_NOT_SERVED_CODE = 'CAMPAIGN_GOOGLE_SEARCH_TERMS_NOT_SERVED';

/** What the panel says when this deployment does not serve the read. */
export const CAMPAIGN_GOOGLE_SEARCH_TERMS_UNAVAILABLE_MESSAGE = 'Search terms are not available on this deployment yet.';

/** What the panel says when its read fails, by status; a 409 and campaign-service's own 404 keep its sentence. */
export const CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_ERRORS: Readonly<Record<number, string>> = {
  400: 'Search terms are read for Google Ads campaigns only.',
  403: 'You do not have permission to read this campaign.',
  404: 'Search terms are not available: this project has no Google Ads connection, or Google no longer holds this campaign.',
  500: 'Search terms could not be read because of a connection problem an administrator must fix.',
  503: 'Google Ads could not be reached, or answered with something LFX One could not trust. Try again.',
};

/** The fallback for a failed read with no mapped status. */
export const CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_FALLBACK = 'Search terms could not be read. Try again.';

/** The fallback for a 409 whose campaign-service sentence could not be read. */
export const CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_CONFLICT_FALLBACK =
  'This campaign cannot be read yet: it has not been created on Google Ads, or it belongs to another account.';

/** How each Google targeting status reads in the table. */
export const CAMPAIGN_GOOGLE_SEARCH_TERM_STATUS_LABELS: Readonly<Record<string, string>> = {
  ADDED: 'Keyword',
  EXCLUDED: 'Excluded',
  ADDED_EXCLUDED: 'Keyword, excluded',
  NONE: 'None',
  UNKNOWN: 'Unknown',
};

/** The row note when "Add as negative" was confirmed but another keyword write of the campaign had started. */
export const CAMPAIGN_GOOGLE_SEARCH_TERM_NEGATIVE_NOT_SENT_MESSAGE =
  'Not sent: another keyword change to this campaign was running. Try again when it finishes.';

/** The panel before the operator asks for a read. */
export const CAMPAIGN_GOOGLE_SEARCH_TERMS_PANEL_IDLE: CampaignGoogleSearchTermsPanelState = { status: 'idle', table: null, message: '' };
