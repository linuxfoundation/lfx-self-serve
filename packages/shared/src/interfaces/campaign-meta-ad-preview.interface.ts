// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** A placement campaign-service can preview a Meta ad in (linuxfoundation/lfx-v2-campaign-service#1132). */
export type MetaAdPreviewFormat =
  | 'facebook_feed'
  | 'facebook_feed_desktop'
  | 'facebook_stories'
  | 'facebook_reels'
  | 'instagram_feed'
  | 'instagram_stories'
  | 'instagram_reels';

/** `meta-ad-preview`: Meta's preview of one existing ad in one placement. */
export interface CampaignServiceMetaAdPreview {
  campaign_id: string;
  platform_campaign_id: string;
  ad_set_id: string;
  ad_id: string;
  format: MetaAdPreviewFormat;
  /** May grant access to the preview: never store, cache or log it. Meta documents it as valid for 24 hours. */
  preview_url: string;
  width?: number;
  height?: number;
  read_at: string;
}

/** What the preview control shows for the placement last asked for (#7966). */
export interface MetaAdPreviewState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  format: MetaAdPreviewFormat | null;
  url: string;
  message: string;
}
