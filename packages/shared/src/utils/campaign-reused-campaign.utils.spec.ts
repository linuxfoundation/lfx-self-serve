// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CampaignReusedNoteSource } from '../interfaces/campaign.interface';
import { campaignReusedCampaignNote } from './campaign-reused-campaign.utils';

const SETTINGS = 'It keeps the budget, copy and settings it was created with; nothing set on this page was applied to it.';

describe('campaignReusedCampaignNote', () => {
  const campaigns: CampaignReusedNoteSource[] = [
    { platform: 'microsoft-ads', platform_campaign_id: '111', created_at: '2025-01-01T00:00:00Z', status: 'active', budget_amount: 50, budget_type: 'daily' },
    { platform: 'google-ads', platform_campaign_id: '111', created_at: '2026-12-03T04:05:06Z', status: 'created' },
    { platform: 'google-ads', platform_campaign_id: '222', created_at: 'not a date', status: 'created' },
    { platform: 'google-ads', platform_campaign_id: '444', created_at: '2026-12-03T04:05:06Z', status: 'paused', budget_amount: 194.17, budget_type: 'daily' },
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

  it('says whether the campaign is paused or running and what it spends, from the index', () => {
    expect(campaignReusedCampaignNote('google-ads', '444', campaigns)).toBe(
      `First created 3 Dec 2026. It is paused. Its budget is 194.17 a day, in the ad account's currency. ${SETTINGS}`
    );
    expect(campaignReusedCampaignNote('microsoft-ads', '111', campaigns)).toBe(
      `First created 1 Jan 2025. It is running. Its budget is 50 a day, in the ad account's currency. ${SETTINGS}`
    );
    const lifetime = [{ platform: 'google-ads', platform_campaign_id: '555', status: 'paused', budget_amount: 20000, budget_type: 'lifetime' }];
    expect(campaignReusedCampaignNote('google-ads', '555', lifetime)).toBe(
      `It is paused. Its budget is 20,000 in total, in the ad account's currency. ${SETTINGS}`
    );
  });

  it.each(['linkedin-ads', 'reddit-ads'])('names a %s budget as USD, the currency that platform budgets in', (platform) => {
    const list = [{ platform, platform_campaign_id: '777', status: 'active', budget_amount: 40, budget_type: 'daily' }];
    expect(campaignReusedCampaignNote(platform, '777', list)).toBe(`It is running. Its budget is 40 a day, in USD. ${SETTINGS}`);
  });

  it.each([
    [
      'a provisioning status',
      { status: 'created_degraded', budget_amount: 10, budget_type: 'daily' },
      `Its budget is 10 a day, in the ad account's currency. ${SETTINGS}`,
    ],
    ['an unknown status', { status: 'toString' }, SETTINGS],
    ['an amount without a pacing', { budget_amount: 10 }, SETTINGS],
    ['an unknown pacing', { budget_amount: 10, budget_type: 'monthly' }, SETTINGS],
    ['a zero amount', { budget_amount: 0, budget_type: 'daily' }, SETTINGS],
    ['a non-finite amount', { budget_amount: Number.NaN, budget_type: 'daily' }, SETTINGS],
  ])('leaves out what the index does not say plainly: %s', (_label, fields, expected) => {
    const list: CampaignReusedNoteSource[] = [{ platform: 'google-ads', platform_campaign_id: '666', status: 'created', ...fields }];
    expect(campaignReusedCampaignNote('google-ads', '666', list)).toBe(expected);
  });
});
