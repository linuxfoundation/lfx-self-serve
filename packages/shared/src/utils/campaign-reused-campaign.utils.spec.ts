// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { campaignReusedCampaignNote } from './campaign-reused-campaign.utils';

const SETTINGS = 'It keeps the budget, copy and settings it was created with; nothing set on this page was applied to it.';

describe('campaignReusedCampaignNote', () => {
  const campaigns = [
    { platform_campaign_id: '111', created_at: '2026-12-03T04:05:06Z' },
    { platform_campaign_id: '222', created_at: 'not a date' },
  ];

  it('names when the returned campaign was first created', () => {
    expect(campaignReusedCampaignNote('111', campaigns)).toBe(`First created 3 Dec 2026. ${SETTINGS}`);
  });

  it('leaves the date out when the campaign is not listed or its date is unreadable', () => {
    expect(campaignReusedCampaignNote('333', campaigns)).toBe(SETTINGS);
    expect(campaignReusedCampaignNote('222', campaigns)).toBe(SETTINGS);
    expect(campaignReusedCampaignNote(undefined, campaigns)).toBe(SETTINGS);
    expect(campaignReusedCampaignNote('111', null)).toBe(SETTINGS);
  });
});
