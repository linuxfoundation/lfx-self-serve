// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { REDDIT_TARGETING_UPDATE_MEMBERS, REDDIT_TARGETING_UPDATE_PLATFORM } from '../constants/campaign-reddit-targeting-update.constants';
import type { CampaignBudgetOutcome } from './campaign.interface';

/** One member of `reddit_targeting`: `communities`, `interests`, `geolocations` or `excluded_geolocations`. */
export type RedditTargetingUpdateMember = (typeof REDDIT_TARGETING_UPDATE_MEMBERS)[number];

/** The platform value the BFF's targeting routes take for a Reddit change (#7525). */
export type RedditTargetingUpdatePlatform = typeof REDDIT_TARGETING_UPDATE_PLATFORM;

/**
 * campaign-service's `RedditTargetingRead` (lfx-v2-campaign-service#912): a Reddit campaign's live targeting, each member
 * with whether an update would take it back and, for the two location lists, whether the ad groups disagree.
 */
export interface CampaignServiceRedditTargetingRead {
  /** Subreddit names without `r/`. Empty when there is no community ad group or it targets none. */
  communities: string[];
  /** Reddit interest ids. */
  interests: string[];
  /** Upper-cased countries and region, city or DMA ids: the union over every ad group. */
  geolocations: string[];
  excluded_geolocations: string[];
  geolocations_differ: boolean;
  excluded_geolocations_differ: boolean;
  communities_editable: boolean;
  interests_editable: boolean;
  geolocations_editable: boolean;
  excluded_geolocations_editable: boolean;
  /** Why, for each member whose `*_editable` is false. Absent when every member is editable. */
  not_editable_reasons?: Partial<Record<RedditTargetingUpdateMember, string>>;
}

/**
 * `GET /api/campaigns/:campaignId/targeting?project=&briefId=&platform=reddit-ads` (#7525): campaign-service's
 * `get-campaign-targeting` for a Reddit row (#912), passed through.
 */
export interface CampaignServiceRedditCampaignTargetingRead {
  campaign_id: string;
  platform_campaign_id: string;
  /** The row's version: sent back as If-Match on the update. */
  version: number;
  /** The ETag header, which mirrors `version`; the BFF sets it from the response header when one came. */
  etag?: string;
  /** Whether at least one member is editable. */
  editable: boolean;
  not_editable_reason?: string;
  reddit_targeting: CampaignServiceRedditTargetingRead;
}

/**
 * campaign-service's `RedditTargetingUpdate` (#909): each member present REPLACES that member on Reddit; an absent one is
 * left as Reddit holds it. `[]` clears `interests` or `excluded_geolocations`; communities and geolocations cannot be cleared.
 */
export interface RedditTargetingUpdateBody {
  communities?: string[];
  interests?: string[];
  geolocations?: string[];
  excluded_geolocations?: string[];
}

/** `PATCH /api/campaigns/:campaignId/targeting?project=` body for a Reddit campaign (#7525). */
export interface RedditTargetingUpdateRequest {
  briefId: string;
  /** The read's ETag, sent as If-Match. */
  etag: string;
  platform: RedditTargetingUpdatePlatform;
  redditTargeting: RedditTargetingUpdateBody;
}

/** Everything needed to address one Reddit targeting change, as the browser and server clients take it. */
export interface RedditTargetingUpdateParams {
  projectSlug: string;
  briefId: string;
  campaignId: string;
  redditTargeting: RedditTargetingUpdateBody;
  etag: string;
}

/** What the panel asks its parent to send: the changed members and the ETag of the live read they were made against. */
export interface RedditTargetingUpdateSubmission {
  redditTargeting: RedditTargetingUpdateBody;
  etag: string;
}

/** The BFF's answer to a confirmed Reddit targeting change. */
export interface RedditTargetingUpdateResult {
  campaignId: string;
  /** The row's NEW ETag: the next write on the row needs it. */
  etag?: string;
  /** The row's status, which a targeting change leaves as found. */
  serviceStatus: string;
}

/** What the panel edits: one list per member, as the panel holds them. */
export interface RedditTargetingUpdateDraft {
  communities: string[];
  interests: string[];
  geolocations: string[];
  excludedGeolocations: string[];
}

/** One member as the panel shows it: whether it can be edited, why not, and the differ warning. */
export interface RedditTargetingUpdateMemberState {
  member: RedditTargetingUpdateMember;
  label: string;
  editable: boolean;
  /** Why not, when not editable; else `''`. */
  reason: string;
  /** The differ warning for a location list whose ad groups disagree; else `''`. */
  warning: string;
}

/** What the panel opens on, built from a read by `redditTargetingUpdateStartFromRead`. */
export interface RedditTargetingUpdateStart {
  /** The If-Match a save sends. */
  etag: string;
  /** The read's lists, as the panel first holds them. */
  draft: RedditTargetingUpdateDraft;
  members: Record<RedditTargetingUpdateMember, RedditTargetingUpdateMemberState>;
  /** Why nothing can be saved (no member is editable), or `''`. */
  notEditableReason: string;
}

/** The panel's read: `start` only once loaded; `notEditable` for campaign-service's 409 (adopted, an unreadable ad group). */
export interface RedditTargetingReadState {
  status: 'loading' | 'failed' | 'not-editable' | 'loaded';
  start: RedditTargetingUpdateStart | null;
  message: string;
}

/** A field-named refusal of a `reddit_targeting` body. Messages never echo a caller value. */
export interface RedditTargetingUpdateRefusal {
  field: string;
  message: string;
}

/** The last outcome of a Reddit targeting change, classified like a bid change. */
export type RedditTargetingUpdateOutcome = CampaignBudgetOutcome;
