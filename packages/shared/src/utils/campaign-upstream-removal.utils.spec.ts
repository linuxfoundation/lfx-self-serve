// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CampaignServiceSettingsReadback } from '../interfaces/campaign-optimize.interface';
import { CampaignIndexDoc } from '../interfaces/campaign.interface';
import { campaignExistingPlatformNotices, campaignRemovedUpstream, campaignsToCheckForUpstreamRemoval } from './campaign-upstream-removal.utils';

const doc = (id: string, platform: string, status = 'created', platformCampaignId: string | null = `pc-${id}`): CampaignIndexDoc => {
  const campaign: CampaignIndexDoc = { id, project_id: 'tlf', brief_id: 'b-1', platform, campaign_name: id, status, version: 1 };
  if (platformCampaignId !== null) {
    campaign.platform_campaign_id = platformCampaignId;
  }
  return campaign;
};

const readback = (status?: string): CampaignServiceSettingsReadback => ({
  campaign_id: 'c-1',
  platform_campaign_id: '1',
  platform: 'google-ads',
  read_at: '2026-12-12T00:00:00Z',
  fields: [
    { field: 'campaign_name', recorded: 'x', upstream: 'x', comparison: 'match' },
    ...(status === undefined ? [] : [{ field: 'status', upstream: status, comparison: 'unknown' as const }]),
  ],
  diverged_count: 0,
  unknown_count: 1,
});

const LABELS: Record<string, string> = { 'google-ads': 'Google Ads', 'reddit-ads': 'Reddit Ads' };
const labelOf = (platform: string): string => LABELS[platform] ?? platform;

describe('campaignsToCheckForUpstreamRemoval (#7107)', () => {
  it('asks only about Google campaigns with a platform id that LFX has not deleted', () => {
    const campaigns = [
      doc('g1', 'google-ads'),
      doc('g-deleted', 'google-ads', 'deleted'),
      doc('g-pending', 'google-ads', 'pending', null),
      doc('g-blank', 'google-ads', 'created', '  '),
      doc('r1', 'reddit-ads'),
    ];

    expect(campaignsToCheckForUpstreamRemoval(campaigns).map((c) => c.id)).toEqual(['g1']);
  });
});

describe('campaignRemovedUpstream (#7107)', () => {
  it.each([
    ['REMOVED', true],
    ['removed', true],
    ['ENABLED', false],
    ['PAUSED', false],
  ])('reads upstream status %s as removed: %s', (status, removed) => {
    expect(campaignRemovedUpstream(readback(status))).toBe(removed);
  });

  it('is not removed when the read reports no status', () => {
    expect(campaignRemovedUpstream(readback())).toBe(false);
  });
});

describe('campaignExistingPlatformNotices (#7107)', () => {
  it('counts every listed campaign but a deleted one when none was removed', () => {
    const notices = campaignExistingPlatformNotices(
      [doc('g1', 'google-ads'), doc('g2', 'google-ads'), doc('g3', 'google-ads', 'deleted'), doc('r1', 'reddit-ads')],
      new Set(),
      labelOf
    );

    expect(notices).toEqual([
      { platform: 'google-ads', label: 'Google Ads', count: 2, message: 'You already have 2 Google Ads campaigns for this event.' },
      { platform: 'reddit-ads', label: 'Reddit Ads', count: 1, message: 'You already have 1 Reddit Ads campaign for this event.' },
    ]);
  });

  it('leaves a removed campaign out of the count, and promises nothing while another is still live', () => {
    const [notice] = campaignExistingPlatformNotices([doc('g1', 'google-ads'), doc('g2', 'google-ads')], new Set(['g2']), labelOf);

    expect(notice.count).toBe(1);
    // campaign-service reuses a live campaign on the same channel, so "a create makes a new one" could be false here.
    expect(notice.message).toBe('You already have 1 Google Ads campaign for this event. 1 more was removed in Google Ads.');
  });

  it('says so when every campaign on the platform was removed', () => {
    const [notice] = campaignExistingPlatformNotices([doc('g1', 'google-ads'), doc('g2', 'google-ads')], new Set(['g1', 'g2']), labelOf);

    expect(notice.count).toBe(0);
    expect(notice.message).toBe('2 Google Ads campaigns for this event were removed in Google Ads; a create on their channels makes new campaigns.');
  });
});
