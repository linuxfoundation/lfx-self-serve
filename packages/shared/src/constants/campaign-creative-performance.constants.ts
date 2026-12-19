// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignCreativePerformancePanelState } from '../interfaces/campaign.interface';

// LinkedIn's performance per creative on the Optimize tab (#7535, lfx-v2-campaign-service#917).
// Deliberately NOT exported from the constants barrel: everything here is used only by the deferred
// creative panel and its BFF route, and the barrel is part of the initial browser bundle, which sits
// at its size budget. Import it by path.

/**
 * The code on the BFF's own 404 when this deployment does not serve the per-creative read: its briefs
 * flag is off, or campaign-service predates the route (lfx-v2-campaign-service#917) and answered an
 * unknown-route 404. The Optimize tab then hides the creative table rather than show an error.
 */
export const CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED_CODE = 'CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED';

/** What the creative table says when this deployment does not serve the read. */
export const CAMPAIGN_CREATIVE_PERFORMANCE_UNAVAILABLE_MESSAGE = 'Performance per creative is not available on this deployment yet.';

/** What the creative table says when its read fails, by status; a 409 keeps campaign-service's own sentence. */
export const CAMPAIGN_CREATIVE_PERFORMANCE_READ_ERRORS: Readonly<Record<number, string>> = {
  400: 'Performance per creative is read for LinkedIn campaigns only.',
  403: 'You do not have permission to read this campaign.',
  404: 'Performance per creative is not available: this project has no LinkedIn connection.',
  500: 'Performance per creative could not be read because of a connection problem an administrator must fix.',
  503: 'LinkedIn could not be reached, or answered with something LFX One could not trust. Try again.',
};

/** The fallback for a failed creative read with no mapped status. */
export const CAMPAIGN_CREATIVE_PERFORMANCE_READ_FALLBACK = 'Performance per creative could not be read. Try again.';

/** The fallback for a 409 whose campaign-service sentence could not be read. */
export const CAMPAIGN_CREATIVE_PERFORMANCE_READ_CONFLICT_FALLBACK =
  'This campaign cannot be read yet: it has not been created on LinkedIn, or it belongs to another account.';

/** What a creative count or spend LinkedIn did not report reads as in the creative table: never 0. */
export const CAMPAIGN_CREATIVE_PERFORMANCE_NOT_MEASURED = 'Not measured';

/** Month abbreviations for the creative table's window caption ("20 Nov – 19 Dec 2026 (UTC)"). */
export const CAMPAIGN_CREATIVE_PERFORMANCE_MONTHS: readonly string[] = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The creative table before the operator asks for a read. */
export const CAMPAIGN_CREATIVE_PERFORMANCE_PANEL_IDLE: CampaignCreativePerformancePanelState = { status: 'idle', table: null, message: '' };
