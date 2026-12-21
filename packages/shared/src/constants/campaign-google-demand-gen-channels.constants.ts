// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// Google Demand Gen channel controls at create (G14, #7591): campaign-service's `googleAdsConfig.demandGenChannels`
// (linuxfoundation/lfx-v2-campaign-service#967), behind its own `GOOGLE_ADS_DEMAND_GEN_CHANNELS_ENABLED` and this
// app's `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_DEMAND_GEN_CHANNELS`. The channels every Demand Gen ad group serves on;
// left out, Google serves on all of them.
// ---------------------------------------------------------------------------

/** The channels campaign-service accepts, in its exact spelling and the order the tab lists them. */
export const GOOGLE_DEMAND_GEN_CHANNELS = ['YOUTUBE_IN_STREAM', 'YOUTUBE_IN_FEED', 'YOUTUBE_SHORTS', 'DISCOVER', 'GMAIL', 'DISPLAY'] as const;

/** What the Implement tab calls each {@link GOOGLE_DEMAND_GEN_CHANNELS} value. */
export const GOOGLE_DEMAND_GEN_CHANNEL_LABELS: Readonly<Record<(typeof GOOGLE_DEMAND_GEN_CHANNELS)[number], string>> = {
  YOUTUBE_IN_STREAM: 'YouTube in-stream',
  YOUTUBE_IN_FEED: 'YouTube in-feed',
  YOUTUBE_SHORTS: 'YouTube Shorts',
  DISCOVER: 'Discover',
  GMAIL: 'Gmail',
  DISPLAY: 'Display',
};
