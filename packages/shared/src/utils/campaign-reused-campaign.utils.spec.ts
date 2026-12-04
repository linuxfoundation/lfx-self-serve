// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { campaignReusedCampaignNote } from './campaign-reused-campaign.utils';

const SETTINGS = 'It keeps the budget, copy and settings it was created with; nothing set on this page was applied to it.';

describe('campaignReusedCampaignNote', () => {
  const campaigns = [
    { platform: 'microsoft-ads', platform_campaign_id: '111', created_at: '2025-01-01T00:00:00Z' },
    { platform: 'google-ads', platform_campaign_id: '111', created_at: '2026-12-03T04:05:06Z' },
    { platform: 'google-ads', platform_campaign_id: '222', created_at: 'not a date' },
  ];

  it('names when the returned campaign was first created, matching its platform too', () => {
    expect(campaignReusedCampaignNote('google-ads', '111', campaigns)).toBe(`First created 3 Dec 2026. ${SETTINGS}`);
  });

  it('leaves the date out when the campaign is not listed or its date is unreadable', () => {
    expect(campaignReusedCampaignNote('google-ads', '333', campaigns)).toBe(SETTINGS);
    expect(campaignReusedCampaignNote('google-ads', '222', campaigns)).toBe(SETTINGS);
    expect(campaignReusedCampaignNote('google-ads', undefined, campaigns)).toBe(SETTINGS);
    expect(campaignReusedCampaignNote('google-ads', '111', null)).toBe(SETTINGS);
  });
});
