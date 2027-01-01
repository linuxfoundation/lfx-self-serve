// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignBudgetOutcome } from './campaign.interface';
import type { CampaignSchedulePlatform } from './campaign-schedule-update.interface';

// ---------------------------------------------------------------------------
// LinkedIn end-date change on Optimize (LinkedIn brief row L20, #7462)
// ---------------------------------------------------------------------------

/** What the Optimize tab's LinkedIn end-date panel submits: the new end date, `YYYY-MM-DD`. */
export interface LinkedInScheduleUpdateChange {
  endDate: string;
  /** Google Ads only (#7548): a new start date, `YYYY-MM-DD`, for a campaign that has not started. Absent keeps the start. */
  startDate?: string;
}

/** `PATCH /api/campaigns/:campaignId/schedule?project=` body. */
export interface LinkedInScheduleUpdateRequest {
  /** Parent brief of the campaign being changed. */
  briefId: string;
  /** The campaign row's current ETag, sent as `If-Match`. A missing one is a 428 upstream and a stale one a 412. */
  etag: string;
  /**
   * The new end date, `YYYY-MM-DD`. LinkedIn and Meta (#7952) run the campaign through that day in UTC; Reddit stops it at
   * 00:00 UTC of that day (#7515); Google Ads runs it through that day in the ad account's time zone (#7548).
   */
  endDate: string;
  /** Google Ads only (#7548): a new start date, `YYYY-MM-DD`, sent upstream as `start_date`. Refused for other platforms. */
  startDate?: string;
  /**
   * The campaign's platform, which picks the flag the BFF checks and the wording of an unconfirmed outcome (#7515).
   * Absent reads as LinkedIn, so a browser bundle that predates Reddit keeps working. Never sent upstream:
   * campaign-service routes by the row's own platform.
   */
  platform?: CampaignSchedulePlatform;
}

/** Everything needed to address and authorize one end-date change, as the browser and server clients take it. */
export interface LinkedInScheduleUpdateParams {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  endDate: string;
  /** The etag read WITH the campaign, not one cached from an earlier render. */
  etag: string;
  /** The campaign's platform (#7515); absent reads as LinkedIn. */
  platform?: CampaignSchedulePlatform;
  /** Google Ads only (#7548): a new start date, `YYYY-MM-DD`. */
  startDate?: string;
}

/** The BFF's answer to a confirmed end-date change. */
export interface LinkedInScheduleUpdateResult {
  campaignId: string;
  /** The end date campaign-service recorded, `YYYY-MM-DD`: the one requested. */
  endDate: string;
  /** The start date campaign-service recorded when one was requested (Google Ads, #7548). */
  startDate?: string;
  /** The row's NEW ETag. The caller's own validator went stale when this write committed. */
  etag?: string;
  /** The row's status, which an end-date change leaves exactly as found. */
  serviceStatus: string;
}

/** The last non-success end-date change of a row, classified like a bid change. */
export type LinkedInScheduleUpdateOutcome = CampaignBudgetOutcome;
