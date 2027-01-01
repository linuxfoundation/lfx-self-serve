// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** What a new Meta ad says and shows (#7959). Text is held to `META_CHAR_LIMITS`, as at create. */
export interface MetaAdAddContent {
  primaryText: string;
  headline: string;
  description?: string;
  /** An image stored for this brief. With `videoAssetId` it is the video's thumbnail. */
  imageAssetId?: string;
  /** An MP4 stored for this brief. */
  videoAssetId?: string;
  /** Turn the new ad on once it exists; otherwise it stays paused. */
  activate: boolean;
  /** The ad set it goes into. Needed on a campaign made with several ad sets. */
  adSetId?: string;
  /** An ad of the same ad set to pause once the new one is on. Needs `activate`. */
  replacesAdId?: string;
}

/** The body of `POST /api/campaigns/:campaignId/meta-ads`. `etag` is the campaign row's and goes upstream as `If-Match`. */
export interface MetaAdAddRequest extends MetaAdAddContent {
  briefId: string;
  etag: string;
}

/** campaign-service's `add-meta-ad` body (linuxfoundation/lfx-v2-campaign-service#1105, #1125, #1163). */
export interface CampaignServiceMetaAdAddBody {
  primary_text: string;
  headline: string;
  description?: string;
  image_asset_id?: string;
  video_asset_id?: string;
  activate: boolean;
  ad_set_id?: string;
  replaces_ad_id?: string;
}

/** campaign-service's `add-meta-ad` answer: the ad exists, and is on when `status` is `ACTIVE`. */
export interface CampaignServiceMetaAdAdd {
  campaign_id: string;
  ad_set_id: string;
  ad_id: string;
  creative_id: string;
  /** The video uploaded for the ad; absent without one. */
  video_id?: string;
  status: 'PAUSED' | 'ACTIVE';
  /** The ad that was replaced, now paused; absent when nothing was replaced. */
  replaced_ad_id?: string;
  replaced_outcome?: 'APPLIED' | 'ALREADY_IN_STATE';
  /** The campaign row's version after the call. A replace changes it. */
  etag?: string;
}
