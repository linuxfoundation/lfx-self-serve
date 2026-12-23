// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  RedditRetargetingAudienceDraft,
  RedditRetargetingAudienceType,
  RedditRetargetingConversionEvent,
  RedditRetargetingTrackingType,
} from '../interfaces/campaign-reddit-retargeting-audience.interface';

/**
 * Creating a Reddit retargeting audience from the custom-audience picker (#7567), through campaign-service's
 * `create-reddit-ads-retargeting-audience` (`POST /projects/{project_id}/reddit-ads/retargeting-audiences`,
 * linuxfoundation/lfx-v2-campaign-service#951). Every list and bound mirrors `internal/platform/reddit/retargeting_audiences.go`
 * there (`NormalizeRetargetingAudience`).
 */

/** The audience types the create makes: `reddit.RetargetingAudienceTypes`, in its order. Customer lists are not offered. */
export const REDDIT_RETARGETING_AUDIENCE_TYPES = ['PIXEL_RETARGETING', 'ENGAGEMENT_RETARGETING'] as const;

/** The conversion events a PIXEL_RETARGETING audience may target: `reddit.RetargetingConversionEvents` (no CUSTOM). */
export const REDDIT_RETARGETING_CONVERSION_EVENTS = [
  'PAGE_VISIT',
  'VIEW_CONTENT',
  'SEARCH',
  'ADD_TO_CART',
  'ADD_TO_WISHLIST',
  'PURCHASE',
  'LEAD',
  'SIGN_UP',
] as const;

/** The engagement types an ENGAGEMENT_RETARGETING audience may track: `reddit.RetargetingTrackingTypes`. */
export const REDDIT_RETARGETING_TRACKING_TYPES = [
  'IMPRESSIONS',
  'CLICKS',
  'UPVOTES',
  'COMMENT_SUBMISSIONS',
  'VIDEO_WATCHED_50_PERCENT',
  'VIDEO_WATCHED_100_PERCENT',
  'VIDEO_STARTED',
] as const;

/** The longest audience name, in characters after trimming: `reddit.MaxRetargetingAudienceNameLen`. */
export const MAX_REDDIT_RETARGETING_AUDIENCE_NAME_LENGTH = 100;

/** The longest lookback per type, in days (both minima are 1): `reddit.MaxPixelLookbackDays` and `MaxEngagementLookbackDays`. */
export const MAX_REDDIT_RETARGETING_LOOKBACK_DAYS: Readonly<Record<RedditRetargetingAudienceType, number>> = {
  PIXEL_RETARGETING: 90,
  ENGAGEMENT_RETARGETING: 180,
};

/** At most this many campaigns in an engagement audience: `reddit.MaxEngagementCampaignIDs`. */
export const MAX_REDDIT_RETARGETING_CAMPAIGN_IDS = 500;

/** One Reddit campaign id: 1–64 letters, digits or underscores, compared exactly (`reddit.ValidateCampaignID`). */
export const REDDIT_RETARGETING_CAMPAIGN_ID_PATTERN = /^[A-Za-z0-9_]{1,64}$/;

/** What the form calls each audience type. */
export const REDDIT_RETARGETING_AUDIENCE_TYPE_LABELS: Readonly<Record<RedditRetargetingAudienceType, string>> = {
  PIXEL_RETARGETING: 'Website visitors (Reddit pixel)',
  ENGAGEMENT_RETARGETING: 'People who engaged with campaigns',
};

/** What the form calls each conversion event. */
export const REDDIT_RETARGETING_CONVERSION_EVENT_LABELS: Readonly<Record<RedditRetargetingConversionEvent, string>> = {
  PAGE_VISIT: 'Page visit',
  VIEW_CONTENT: 'View content',
  SEARCH: 'Search',
  ADD_TO_CART: 'Add to cart',
  ADD_TO_WISHLIST: 'Add to wishlist',
  PURCHASE: 'Purchase',
  LEAD: 'Lead',
  SIGN_UP: 'Sign up',
};

/** What the form calls each engagement type. */
export const REDDIT_RETARGETING_TRACKING_TYPE_LABELS: Readonly<Record<RedditRetargetingTrackingType, string>> = {
  IMPRESSIONS: 'Saw an ad',
  CLICKS: 'Clicked an ad',
  UPVOTES: 'Upvoted an ad',
  COMMENT_SUBMISSIONS: 'Commented on an ad',
  VIDEO_WATCHED_50_PERCENT: 'Watched 50% of a video',
  VIDEO_WATCHED_100_PERCENT: 'Watched a whole video',
  VIDEO_STARTED: 'Started a video',
};

/** The form a fresh "Create audience" opens on: a 30-day website-visitor audience of page visits. */
export const DEFAULT_REDDIT_RETARGETING_AUDIENCE_DRAFT: Readonly<RedditRetargetingAudienceDraft> = {
  name: '',
  type: 'PIXEL_RETARGETING',
  lookbackWindowDays: '30',
  conversionEvents: ['PAGE_VISIT'],
  trackingTypes: ['CLICKS'],
  campaignIds: '',
};

/**
 * What the form says when the create's outcome is unknown: campaign-service's 503 (Reddit may have made it), a lost
 * answer, or an answer the BFF could not read. Creating again could make a second audience, so it points at the list.
 */
export const REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED =
  'Reddit may have created the audience, but LFX could not confirm it. Select Reload audiences and look for it in the list before you create it again.';

/** What the form says when the form comes back while its create is still in flight: it cannot be released yet. */
export const REDDIT_RETARGETING_AUDIENCE_CREATE_PENDING =
  'LFX is still waiting for Reddit to answer the create. Select Reload audiences once it settles and look for it in the list before you create it again.';

/** What the form says when campaign-service refused the create without a readable reason. Nothing was created. */
export const REDDIT_RETARGETING_AUDIENCE_CREATE_FAILURE_FALLBACK = 'Reddit did not create the audience. Check the details and try again.';
