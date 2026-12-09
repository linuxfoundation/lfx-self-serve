// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CampaignReusedNoteSource } from '../interfaces/campaign.interface';
import { campaignReusedCampaignFacts, campaignReusedCampaignNote } from './campaign-reused-campaign.utils';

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

  describe('with what the platform reported about a campaign it found by name (lfx-v2-campaign-service#722)', () => {
    // The brief's list holds campaign-service's NEW record of the LinkedIn campaign: today's date and the requested budget.
    const FOUND = "It keeps the bid, budget and settings it was created with; this page's ads were added to it, but its other settings were not applied.";
    const record = [
      {
        platform: 'linkedin-ads',
        platform_campaign_id: '777',
        created_at: '2026-12-09T10:00:00Z',
        status: 'created',
        budget_amount: 500,
        budget_type: 'lifetime',
      },
    ];

    it.each([
      [
        'every fact',
        { status: 'paused', budgetAmount: 2500, budgetType: 'lifetime', createdAt: '2026-03-02T09:15:00Z' },
        `First created 2 Mar 2026. It is paused. Its budget is 2,500 in total, in USD. ${FOUND}`,
      ],
      [
        'a running daily campaign',
        { status: 'active', budgetAmount: 120.5, budgetType: 'daily' },
        `It is running. Its budget is 120.50 a day, in USD. ${FOUND}`,
      ],
      ['a draft, with no budget reported', { status: 'draft' }, `It is a draft and not running. ${FOUND}`],
      ['nothing reported', {}, FOUND],
      ['an ended campaign', { status: 'completed' }, `It is completed and no longer running. ${FOUND}`],
      ['a cancelled campaign', { status: 'canceled' }, `It is cancelled and not running. ${FOUND}`],
    ] as const)('reads the facts from the platform, never the record: %s', (_label, reported, expected) => {
      expect(campaignReusedCampaignNote('linkedin-ads', '777', record, reported)).toBe(expected);
    });

    it('reads the record when the platform reported nothing', () => {
      expect(campaignReusedCampaignNote('linkedin-ads', '777', record)).toBe(`First created 9 Dec 2026. Its budget is 500 in total, in USD. ${SETTINGS}`);
    });
  });
});

describe('campaignReusedCampaignFacts', () => {
  it.each([
    [
      'every field',
      { status: 'paused', budget_amount: 2500, budget_type: 'lifetime', created_at: '2026-03-02T09:15:00Z' },
      { status: 'paused', budgetAmount: 2500, budgetType: 'lifetime', createdAt: '2026-03-02T09:15:00Z' },
    ],
    ['a status alone', { status: 'active' }, { status: 'active' }],
    ['a budget without a pacing is dropped', { status: 'draft', budget_amount: 10 }, { status: 'draft' }],
    ['an unknown pacing is dropped', { budget_amount: 10, budget_type: 'monthly', status: 'active' }, { status: 'active' }],
    ['an infinite budget is dropped', { budget_amount: Number.POSITIVE_INFINITY, budget_type: 'daily', status: 'active' }, { status: 'active' }],
    ['a NaN budget is dropped', { budget_amount: Number.NaN, budget_type: 'daily', status: 'active' }, { status: 'active' }],
    ['a zero budget is dropped', { budget_amount: 0, budget_type: 'daily', status: 'active' }, { status: 'active' }],
    ['a negative budget is dropped', { budget_amount: -5, budget_type: 'daily', status: 'active' }, { status: 'active' }],
    [
      'a status that is not a short lower-case word is dropped',
      { status: 'Paused <b>', created_at: '2026-03-02T09:15:00Z' },
      { createdAt: '2026-03-02T09:15:00Z' },
    ],
    ['an unreadable date is dropped', { created_at: 'yesterday', status: 'paused' }, { status: 'paused' }],
    // Kept though empty: the object alone says the platform found the campaign by name.
    ['nothing usable', { status: 42, budget_amount: '10', created_at: 'x' }, {}],
    ['an empty object', {}, {}],
    ['not an object', 'paused', undefined],
    ['absent', undefined, undefined],
    ['null', null, undefined],
  ])('%s', (_label, value, expected) => {
    expect(campaignReusedCampaignFacts(value)).toEqual(expected);
  });
});
