// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignBudgetOutcome } from './campaign.interface';

// ---------------------------------------------------------------------------
// LinkedIn end-date change on Optimize (LinkedIn brief row L20, #7462)
// ---------------------------------------------------------------------------

/** What the Optimize tab's LinkedIn end-date panel submits: the new end date, `YYYY-MM-DD`. */
export interface LinkedInScheduleUpdateChange {
  endDate: string;
}

/** `PATCH /api/campaigns/:campaignId/schedule?project=` body. */
export interface LinkedInScheduleUpdateRequest {
  /** Parent brief of the campaign being changed. */
  briefId: string;
  /** The campaign row's current ETag, sent as `If-Match`. A missing one is a 428 upstream and a stale one a 412. */
  etag: string;
  /** The new end date, `YYYY-MM-DD`; the campaign runs through 23:59:59.999 UTC of that day. */
  endDate: string;
}

/** Everything needed to address and authorize one end-date change, as the browser and server clients take it. */
export interface LinkedInScheduleUpdateParams {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  endDate: string;
  /** The etag read WITH the campaign, not one cached from an earlier render. */
  etag: string;
}

/** The BFF's answer to a confirmed end-date change. */
export interface LinkedInScheduleUpdateResult {
  campaignId: string;
  /** The end date campaign-service recorded, `YYYY-MM-DD`: the one requested. */
  endDate: string;
  /** The row's NEW ETag. The caller's own validator went stale when this write committed. */
  etag?: string;
  /** The row's status, which an end-date change leaves exactly as found. */
  serviceStatus: string;
}

/** The last non-success end-date change of a row, classified like a bid change. */
export type LinkedInScheduleUpdateOutcome = CampaignBudgetOutcome;
