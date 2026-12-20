// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Changing one Reddit ad's creative from Optimize (#7566), through campaign-service's `change-reddit-ad-creative`
// (linuxfoundation/lfx-v2-campaign-service#950, cs#945). Behind campaign-service's `REDDIT_AD_CREATIVE_UPDATE_ENABLED`
// and this app's `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_CREATIVE_UPDATE`. campaign-service always authors a NEW image
// post (comments off, no display URL) and points the ad at it; the old post is not deleted.

/** Where the new post's image comes from: a public image URL, or an image stored for the brief. */
export type RedditAdCreativeImageSource = 'url' | 'asset';

/** The creative form as the operator filled it in. Every field is the raw text; `redditAdCreativeDraftErrors` judges it. */
export interface RedditAdCreativeDraft {
  headline: string;
  callToAction: string;
  imageSource: RedditAdCreativeImageSource;
  imageUrl: string;
  imageAssetId: string;
  /** Optional: empty keeps the ad's current destination. */
  clickUrl: string;
}

/** Which draft field is wrong, with why. */
export type RedditAdCreativeField = 'headline' | 'callToAction' | 'imageUrl' | 'imageAssetId' | 'clickUrl';
export type RedditAdCreativeFieldErrors = Partial<Record<RedditAdCreativeField, string>>;

/** A valid creative change: exactly one of `imageUrl` or `imageAssetId`, and `clickUrl` only when it changes. */
export interface RedditAdCreativeChange {
  headline: string;
  callToAction: string;
  imageUrl?: string;
  imageAssetId?: string;
  clickUrl?: string;
}

/** The BFF body: `POST /api/campaigns/:campaignId/reddit-ads/:adId/creative?project=`. `etag` is the row's validator. */
export interface RedditAdCreativeChangeRequest extends RedditAdCreativeChange {
  briefId: string;
  etag: string;
}

/** campaign-service's `change-reddit-ad-creative` body. */
export interface CampaignServiceRedditAdCreativeChangeBody {
  headline: string;
  call_to_action: string;
  image_url?: string;
  image_asset_id?: string;
  click_url?: string;
}

/** campaign-service's 200 (`reddit-ad-creative-change`), with the ETag header carried as `etag`. */
export interface CampaignServiceRedditAdCreativeChange {
  campaign_id: string;
  ad_id: string;
  /** The NEW post the ad now shows. */
  post_id: string;
  /** The post the ad showed before; not deleted, and other ads may still use it. */
  previous_post_id?: string;
  /** Whether the ad's destination URL was changed too. */
  click_url_changed: boolean;
  etag?: string;
}

/** One stored image the form offers as the new post's image. */
export interface RedditAdCreativeAssetOption {
  label: string;
  value: string;
}
