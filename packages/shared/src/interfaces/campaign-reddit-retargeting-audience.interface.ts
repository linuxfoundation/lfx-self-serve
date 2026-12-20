// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  REDDIT_RETARGETING_AUDIENCE_TYPES,
  REDDIT_RETARGETING_CONVERSION_EVENTS,
  REDDIT_RETARGETING_TRACKING_TYPES,
} from '../constants/campaign-reddit-retargeting-audience.constants';
import type { RedditCustomAudienceOption } from './campaign.interface';

/** A Reddit retargeting audience type (`REDDIT_RETARGETING_AUDIENCE_TYPES`, #7567). */
export type RedditRetargetingAudienceType = (typeof REDDIT_RETARGETING_AUDIENCE_TYPES)[number];
/** A conversion event a website-visitor audience targets (`REDDIT_RETARGETING_CONVERSION_EVENTS`). */
export type RedditRetargetingConversionEvent = (typeof REDDIT_RETARGETING_CONVERSION_EVENTS)[number];
/** An engagement type an engagement audience tracks (`REDDIT_RETARGETING_TRACKING_TYPES`). */
export type RedditRetargetingTrackingType = (typeof REDDIT_RETARGETING_TRACKING_TYPES)[number];

/**
 * `POST /api/campaigns/reddit/retargeting-audiences?project=` body (#7567), camel-cased from campaign-service's
 * `create-reddit-ads-retargeting-audience` payload. `conversionEvents` belongs to PIXEL_RETARGETING; `trackingTypes` and
 * `campaignIds` to ENGAGEMENT_RETARGETING. The pixel is never sent: campaign-service uses the connection's.
 */
export interface RedditRetargetingAudienceCreateRequest {
  name: string;
  type: RedditRetargetingAudienceType;
  lookbackWindowDays: number;
  conversionEvents?: RedditRetargetingConversionEvent[];
  trackingTypes?: RedditRetargetingTrackingType[];
  campaignIds?: string[];
}

/** campaign-service's `create-reddit-ads-retargeting-audience` payload (linuxfoundation/lfx-v2-campaign-service#951). */
export interface CampaignServiceRedditRetargetingAudienceCreate {
  name: string;
  type: RedditRetargetingAudienceType;
  lookback_window_days: number;
  conversion_events?: RedditRetargetingConversionEvent[];
  tracking_types?: RedditRetargetingTrackingType[];
  campaign_ids?: string[];
}

/** campaign-service's 201 answer (`reddit-ads-retargeting-audience`): the new audience's id in the form `customAudienceIds` takes. */
export interface CampaignServiceRedditRetargetingAudience {
  account_id: string;
  id: string;
  name: string;
  type: string;
  status?: string;
}

/** The BFF's answer: the audience campaign-service created, camel-cased. `status` is `null` when Reddit sent none. */
export interface RedditRetargetingAudienceResult {
  accountId: string;
  id: string;
  name: string;
  type: string;
  status: string | null;
}

/** The "Create audience" form as the operator fills it. The lookback and campaign ids are kept as typed. */
export interface RedditRetargetingAudienceDraft {
  name: string;
  type: RedditRetargetingAudienceType;
  /** The lookback in days, as typed. */
  lookbackWindowDays: string;
  conversionEvents: RedditRetargetingConversionEvent[];
  trackingTypes: RedditRetargetingTrackingType[];
  /** Reddit campaign ids, separated by commas, spaces or new lines. */
  campaignIds: string;
}

/** A create body checked against campaign-service's rules: the request to send, or the field it fails and why. */
export type RedditRetargetingAudienceCheck =
  | { request: RedditRetargetingAudienceCreateRequest; field: null; error: null }
  | { request: null; field: string; error: string };

/**
 * A failed create: `failed` when it was definitely refused (a 4xx in the BFF's envelope, other than a 408 or 429: nothing
 * created, fix and try again), `unconfirmed` when the audience may exist (anything else), which offers no retry.
 */
export interface RedditRetargetingAudienceCreateFailure {
  state: 'failed' | 'unconfirmed';
  message: string;
}

/** What the custom-audience picker keeps of its last successful read (#7567): the project it read and its audiences. */
export interface RedditCustomAudiencePickerMemory {
  projectSlug: string;
  audiences: RedditCustomAudienceOption[];
}

/**
 * A create whose outcome is unknown, held for its project (#7567) so no second create is sent: the failure shown, and the
 * reload (an id from Reload audiences) whose successful read lets it go, or `null` until Reload audiences is selected.
 */
export interface RedditRetargetingAudienceCreateLock {
  failure: RedditRetargetingAudienceCreateFailure;
  awaitedReload: number | null;
}
