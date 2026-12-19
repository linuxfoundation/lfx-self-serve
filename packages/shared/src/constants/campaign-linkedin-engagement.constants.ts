// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignServiceLinkedInEngagement, LinkedInEngagementColumn, LinkedInEngagementColumnKey } from '../interfaces/campaign.interface';

// LinkedIn engagement columns on the Monitor panel and the Optimize creative table (#7549, lfx-v2-campaign-service#931).
// An unreported count reads CAMPAIGN_CREATIVE_PERFORMANCE_NOT_MEASURED.

/** What a video or document count reads as on a row of another format. */
export const LINKEDIN_ENGAGEMENT_NOT_APPLICABLE = '—';

/** campaign-service's wire name for each engagement column. */
export const LINKEDIN_ENGAGEMENT_WIRE_KEYS: Readonly<Record<LinkedInEngagementColumnKey, keyof CampaignServiceLinkedInEngagement>> = {
  videoViews: 'video_views',
  videoCompletions: 'video_completions',
  landingPageClicks: 'landing_page_clicks',
  totalEngagements: 'total_engagements',
  documentReads: 'document_first_quartile_completions',
  documentCompletions: 'document_completions',
  reach: 'reach',
  frequency: 'frequency',
};

/** Every column in display order, with its heading. */
export const LINKEDIN_ENGAGEMENT_COLUMNS: readonly LinkedInEngagementColumn[] = [
  { key: 'videoViews', label: 'Video views', srLabel: '' },
  { key: 'videoCompletions', label: 'Video completions', srLabel: '' },
  { key: 'documentReads', label: 'Doc. 25%', srLabel: ' (document ad reads to 25%)' },
  { key: 'documentCompletions', label: 'Doc. completions', srLabel: ' (document ad reads to the end)' },
  { key: 'landingPageClicks', label: 'Landing page clicks', srLabel: '' },
  { key: 'totalEngagements', label: 'Engagements', srLabel: ' (every interaction with the ad)' },
  { key: 'reach', label: 'Reach', srLabel: ' (estimated unique members reached)' },
  { key: 'frequency', label: 'Frequency', srLabel: ' (impressions per member reached)' },
];

/** The columns shown only for video ads. */
export const LINKEDIN_ENGAGEMENT_VIDEO_KEYS: readonly LinkedInEngagementColumnKey[] = ['videoViews', 'videoCompletions'];
/** The columns shown only for document ads. */
export const LINKEDIN_ENGAGEMENT_DOCUMENT_KEYS: readonly LinkedInEngagementColumnKey[] = ['documentReads', 'documentCompletions'];
