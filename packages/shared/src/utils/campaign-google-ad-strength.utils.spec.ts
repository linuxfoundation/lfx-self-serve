// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignServiceAdStrength, CampaignServiceAdStrengthAd } from '../interfaces/campaign.interface';
import { adStrengthVerdict, googleAdApprovalVerdict, isAdStrengthReadable, summariseAdStrength } from './campaign-google-ad-strength.utils';

function ad(id: string, strength: CampaignServiceAdStrengthAd['ad_strength'], items: string[] = []): CampaignServiceAdStrengthAd {
  return {
    ad_group_id: `g${id}`,
    ad_group_name: `Group ${id}`,
    ad_id: id,
    ad_type: 'RESPONSIVE_SEARCH_AD',
    status: 'ENABLED',
    ad_strength: strength,
    action_items: items,
  };
}

function read(over: Partial<CampaignServiceAdStrength> = {}): CampaignServiceAdStrength {
  return {
    campaign_id: 'c1',
    platform_campaign_id: '555',
    platform: 'google-ads',
    read_at: '2026-12-12T10:00:00Z',
    ads: [],
    asset_groups: [],
    truncated: false,
    ...over,
  };
}

describe('adStrengthVerdict', () => {
  it.each([
    ['EXCELLENT', 'Excellent', 'good', false],
    ['GOOD', 'Good', 'warn', true],
    ['AVERAGE', 'Average', 'warn', true],
    ['POOR', 'Poor', 'bad', true],
    ['NO_ADS', 'No ads to rate yet', 'neutral', false],
    ['PENDING', 'Pending (Google is still rating)', 'neutral', false],
    ['UNSPECIFIED', 'Not rated', 'neutral', false],
    ['UNKNOWN', 'Not rated', 'neutral', false],
    [undefined, 'Not rated', 'neutral', false],
    [null, 'Not rated', 'neutral', false],
    ['constructor', 'Not rated', 'neutral', false],
  ])('%s → %s', (strength, label, tone, needsWork) => {
    expect(adStrengthVerdict(strength)).toEqual({ label, tone, needsWork });
  });
});

describe('summariseAdStrength', () => {
  it('takes the weakest rated item as the overall rating', () => {
    const s = summariseAdStrength(read({ ads: [ad('1', 'EXCELLENT'), ad('2', 'POOR'), ad('3', 'GOOD')] }));
    expect(s.overall.label).toBe('Poor');
    expect(s.needsWorkCount).toBe(2);
    expect(s.items.map((i) => i.verdict.label)).toEqual(['Excellent', 'Poor', 'Good']);
  });

  it('does not let an unrated, pending or no-ads item drag a rated campaign down', () => {
    const s = summariseAdStrength(read({ ads: [ad('1', 'EXCELLENT'), ad('2', undefined), ad('3', 'PENDING'), ad('4', 'NO_ADS')] }));
    expect(s.overall.label).toBe('Excellent');
    expect(s.needsWorkCount).toBe(0);
  });

  it('is Not rated with nothing to rate, and Pending when only pending items exist', () => {
    expect(summariseAdStrength(read()).overall.label).toBe('Not rated');
    expect(summariseAdStrength(read({ ads: [ad('1', 'PENDING')] })).overall.label).toBe('Pending (Google is still rating)');
  });

  it('includes Performance Max asset groups', () => {
    const s = summariseAdStrength(read({ asset_groups: [{ asset_group_id: '21', asset_group_name: 'AG', status: 'ENABLED', ad_strength: 'AVERAGE' }] }));
    expect(s.overall.label).toBe('Average');
    expect(s.items).toEqual([{ key: 'ag-21', name: 'AG', verdict: adStrengthVerdict('AVERAGE'), actionItems: [], approval: null }]);
  });

  it('lists each suggestion once, trimmed, in first-seen order', () => {
    const s = summariseAdStrength(
      read({ ads: [ad('1', 'POOR', ['Add more headlines', 'Include keywords']), ad('2', 'AVERAGE', [' add more headlines ', '', 'Make headlines unique'])] })
    );
    expect(s.actionItems).toEqual(['Add more headlines', 'Include keywords', 'Make headlines unique']);
  });

  it('carries truncated through', () => {
    expect(summariseAdStrength(read({ truncated: true })).truncated).toBe(true);
  });

  it('numbers the ads of a group that holds several, and leaves a lone ad plainly named', () => {
    const second = { ...ad('2', 'EXCELLENT'), ad_group_id: 'g1', ad_group_name: 'Group 1' };
    const s = summariseAdStrength(read({ ads: [ad('1', 'AVERAGE'), second, ad('3', 'GOOD')] }));
    expect(s.items.map((i) => i.name)).toEqual(['Group 1 (ad 1 of 2)', 'Group 1 (ad 2 of 2)', 'Group 3']);
  });
});

describe('googleAdApprovalVerdict (#7398)', () => {
  it.each([
    ['APPROVED', 'REVIEWED', { label: 'Approved', tone: 'good', disapproved: false }],
    ['APPROVED_LIMITED', undefined, { label: 'Approved (limited)', tone: 'warn', disapproved: false }],
    ['AREA_OF_INTEREST_ONLY', 'REVIEWED', { label: 'Approved (area of interest only)', tone: 'warn', disapproved: false }],
    ['DISAPPROVED', 'REVIEWED', { label: 'Disapproved', tone: 'bad', disapproved: true }],
    ['DISAPPROVED', 'UNDER_APPEAL', { label: 'Disapproved (under appeal)', tone: 'bad', disapproved: true }],
    [undefined, 'REVIEW_IN_PROGRESS', { label: 'Under review', tone: 'neutral', disapproved: false }],
    ['UNKNOWN', 'REVIEW_IN_PROGRESS', { label: 'Under review', tone: 'neutral', disapproved: false }],
    ['UNSPECIFIED', 'REVIEWED', null],
    [undefined, undefined, null],
  ] as const)('%s / %s', (approval, review, expected) => {
    expect(googleAdApprovalVerdict(approval, review)).toEqual(expected);
  });

  it('counts the disapproved ads of a read', () => {
    const s = summariseAdStrength(
      read({
        ads: [
          { ...ad('1', 'EXCELLENT'), approval_status: 'DISAPPROVED' },
          { ...ad('2', 'GOOD'), approval_status: 'APPROVED' },
          { ...ad('3', 'POOR'), approval_status: 'DISAPPROVED', review_status: 'UNDER_APPEAL' },
        ],
      })
    );
    expect(s.disapprovedCount).toBe(2);
    expect(s.approval?.label).toBe('Disapproved');
    expect(
      summariseAdStrength(
        read({
          ads: [
            { ...ad('1', 'GOOD'), approval_status: 'APPROVED' },
            { ...ad('2', 'GOOD'), approval_status: 'APPROVED_LIMITED' },
          ],
        })
      ).approval?.label
    ).toBe('Approved (limited)');
    expect(summariseAdStrength(read({ ads: [ad('1', 'GOOD')] })).approval).toBeNull();
    expect(s.items.map((i) => i.approval?.label)).toEqual(['Disapproved', 'Approved', 'Disapproved (under appeal)']);
  });
});

describe('isAdStrengthReadable', () => {
  const removed = new Set(['c-gone']);
  it.each([
    ['a live Google campaign', { id: 'c1', platform: 'google-ads', platform_campaign_id: '555' }, true],
    ['another platform', { id: 'c1', platform: 'linkedin', platform_campaign_id: '555' }, false],
    ['a create that never reached Google', { id: 'c1', platform: 'google-ads', platform_campaign_id: null }, false],
    ['a campaign removed in Google Ads', { id: 'c-gone', platform: 'google-ads', platform_campaign_id: '555' }, false],
  ])('%s → %s', (_label, campaign, expected) => {
    expect(isAdStrengthReadable(campaign, removed)).toBe(expected);
  });
});
