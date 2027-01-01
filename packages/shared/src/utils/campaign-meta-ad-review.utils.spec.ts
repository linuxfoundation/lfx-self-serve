// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_AD_REVIEW_ACTIONS } from '../constants/campaign-meta-ad-review.constants';
import type { MetaAdReview } from '../interfaces/campaign.interface';
import type { CampaignServiceMetaAd, CampaignServiceMetaDeliveryIssue } from '../interfaces/campaign-optimize.interface';
import {
  metaAdRankings,
  metaAdReviewBadge,
  metaAdReviewFromWire,
  metaAdReviewView,
  metaAdSetHealth,
  metaEffectiveStatusFromWire,
  toMetaAdListRow,
} from './campaign-meta-ad-review.utils';
import { metaAdSetCampaignEligibility } from './meta-ad-set.utils';

describe('metaAdReviewFromWire', () => {
  it.each([
    ['every count absent (an older campaign-service)', undefined, undefined],
    ['one count absent', 1, undefined],
    ['a negative count', -1, 0],
    ['a fractional count', 1.5, 0],
    ['a string count', '1', 0],
  ])('is undefined for %s', (_name, rejected, pending) => {
    expect(metaAdReviewFromWire(rejected, pending, 1, ['Alcohol'], ['Payment issue'])).toBeUndefined();
  });

  it('keeps the counts and the distinct, sorted, non-empty texts verbatim', () => {
    expect(metaAdReviewFromWire(2, 1, 3, ['Misleading claims', 'Alcohol', 'Alcohol', ' ', 7], ['Payment issue'])).toEqual({
      rejected: 2,
      pendingReview: 1,
      withIssues: 3,
      rejectionReasons: ['Alcohol', 'Misleading claims'],
      issueSummaries: ['Payment issue'],
    });
  });

  it('reads an absent issues count as not sent, and absent texts as none', () => {
    expect(metaAdReviewFromWire(0, 0, undefined, undefined, null)).toEqual({
      rejected: 0,
      pendingReview: 0,
      withIssues: null,
      rejectionReasons: [],
      issueSummaries: [],
    });
  });

  it('reads the effective status only as a non-empty string', () => {
    expect(metaEffectiveStatusFromWire('WITH_ISSUES')).toBe('WITH_ISSUES');
    expect(metaEffectiveStatusFromWire('')).toBeUndefined();
    expect(metaEffectiveStatusFromWire(5)).toBeUndefined();
    expect(metaEffectiveStatusFromWire(undefined)).toBeUndefined();
  });
});

describe('metaAdReviewBadge', () => {
  const review = (over: Partial<MetaAdReview> = {}): MetaAdReview => ({
    rejected: 0,
    pendingReview: 0,
    withIssues: 0,
    rejectionReasons: [],
    issueSummaries: [],
    ...over,
  });

  it.each<[string, string, MetaAdReview | undefined, string | undefined, ReturnType<typeof metaAdReviewBadge>]>([
    ['not read, no effective status', 'ACTIVE', undefined, undefined, null],
    ['read, nothing flagged', 'ACTIVE', review(), 'ACTIVE', null],
    [
      'disapproved, with reasons and some in review',
      'ACTIVE',
      review({ rejected: 2, pendingReview: 1, rejectionReasons: ['Alcohol', 'Misleading claims', 'Personal attributes'] }),
      undefined,
      {
        label: 'Ads disapproved',
        tone: 'danger',
        detail: "2 ads disapproved by Meta's review (1 more in review): Alcohol; Misleading claims and 1 more",
      },
    ],
    ['only in review', 'ACTIVE', review({ pendingReview: 1 }), undefined, { label: 'In review', tone: 'info', detail: "1 ad still in Meta's review" }],
    [
      'ads with issues',
      'ACTIVE',
      review({ withIssues: 1, issueSummaries: ['Payment issue'] }),
      undefined,
      { label: 'Delivery issues', tone: 'warning', detail: '1 ad with delivery issues Meta reports: Payment issue' },
    ],
    [
      'campaign WITH_ISSUES, review not read',
      'ACTIVE',
      undefined,
      'WITH_ISSUES',
      { label: 'Delivery issues', tone: 'warning', detail: 'Meta reports delivery issues on this campaign' },
    ],
    ['a paused campaign is not flagged', 'PAUSED', review({ rejected: 1 }), 'WITH_ISSUES', null],
  ])('%s', (_name, status, r, effective, want) => {
    expect(metaAdReviewBadge(status, r, effective)).toEqual(want);
  });
});

describe('metaAdReviewView', () => {
  it('flags a disapproved ad with its reasons (placement named) and issues, capped, and what to do', () => {
    const view = metaAdReviewView({
      effective_status: 'DISAPPROVED',
      review_reasons: [
        { scope: 'global', key: 'Alcohol', description: 'Ads must not promote alcohol' },
        { scope: 'instagram', key: 'Text in image' },
        { scope: 'global', key: '' },
      ],
      issues: [{ error_summary: 'Ad disapproved', error_message: 'Edit the ad' }, { error_code: 9 }, { error_summary: 'Another' }],
    });
    expect(view).toEqual({
      badge: { label: 'Disapproved', tone: 'danger', detail: "Disapproved by Meta's review" },
      severity: 'danger',
      reasons: ['Alcohol: Ads must not promote alcohol', 'Text in image (Instagram)', 'Ad disapproved: Edit the ad', 'and 2 more'],
      action: META_AD_REVIEW_ACTIONS.disapproved,
    });
  });

  it('flags an ad in review and an ad with issues', () => {
    expect(metaAdReviewView({ effective_status: 'PENDING_REVIEW' })).toMatchObject({ badge: { label: 'In review' }, severity: 'info', reasons: [] });
    expect(metaAdReviewView({ effective_status: 'WITH_ISSUES', issues: [{ error_code: 1815869 }] })).toMatchObject({
      badge: { label: 'Delivery issues' },
      severity: 'warn',
      reasons: ['Meta error 1815869'],
      action: META_AD_REVIEW_ACTIONS.issues,
    });
  });

  it('skips a malformed issue or a non-string scope instead of throwing', () => {
    const view = metaAdReviewView({
      effective_status: 'DISAPPROVED',
      review_reasons: [{ scope: 7 as unknown as string, key: 'Alcohol' }],
      issues: [null as unknown as CampaignServiceMetaDeliveryIssue, { error_summary: 'Payment issue' }],
    });
    expect(view.reasons).toEqual(['Alcohol', 'Payment issue']);
  });

  it.each([['ACTIVE'], ['PAUSED'], [undefined]])('shows nothing for effective status %s', (status) => {
    expect(metaAdReviewView({ effective_status: status, review_reasons: [{ scope: 'global', key: 'Stale' }] })).toEqual({
      badge: null,
      severity: 'secondary',
      reasons: [],
      action: '',
    });
  });
});

describe('metaAdRankings', () => {
  it('words and tones each ranking, an unknown token in words, an absent one "Not ranked"', () => {
    expect(metaAdRankings({ quality_ranking: 'ABOVE_AVERAGE', engagement_rate_ranking: 'BELOW_AVERAGE_35', conversion_rate_ranking: 'NEW_TOKEN' })).toEqual({
      reported: true,
      items: [
        { name: 'Quality', label: 'Above average', tone: 'above' },
        { name: 'Engagement', label: 'Below average (bottom 35%)', tone: 'below' },
        { name: 'Conversion', label: 'New token', tone: 'none' },
      ],
    });
    // An unknown below-average token is shown in words, in grey, not as a known warning.
    expect(metaAdRankings({ quality_ranking: 'BELOW_AVERAGE_NEW' }).items[0]).toEqual({
      name: 'Quality',
      label: 'Below average new',
      tone: 'none',
    });
    expect(metaAdRankings({ quality_ranking: 'UNKNOWN' }).items[0]).toEqual({ name: 'Quality', label: 'Not ranked yet', tone: 'none' });
    expect(metaAdRankings({}).reported).toBe(false);
    expect(metaAdRankings({ conversion_rate_ranking: 'AVERAGE' })).toMatchObject({
      reported: true,
      items: [{ label: 'Not ranked' }, { label: 'Not ranked' }, { label: 'Average' }],
    });
  });
});

describe('toMetaAdListRow', () => {
  const eligibility = metaAdSetCampaignEligibility('active');
  const ad = (over: Partial<CampaignServiceMetaAd> = {}): CampaignServiceMetaAd => ({
    id: '999',
    listed: true,
    name: 'Leads — Image A',
    status: 'ACTIVE',
    effective_status: 'ACTIVE',
    impressions: 920,
    clicks: 21,
    cost_micros: 6_170_000,
    ctr: 0.0228,
    ...over,
  });

  it("adds a disapproved ad's review and its rankings to the display row", () => {
    const row = toMetaAdListRow(
      ad({ effective_status: 'DISAPPROVED', review_reasons: [{ scope: 'global', key: 'Alcohol' }], quality_ranking: 'AVERAGE' }),
      true,
      eligibility
    );
    expect(row).toMatchObject({ id: '999', spend: 6.17, action: 'PAUSED' });
    expect(row.review).toMatchObject({ badge: { label: 'Disapproved' }, severity: 'danger', reasons: ['Alcohol'] });
    expect(row.rankings).toMatchObject({ reported: true, items: [{ name: 'Quality', label: 'Average' }, {}, {}] });
  });

  it('shows no badge and "Not ranked" for an ad an older campaign-service sent without them', () => {
    const row = toMetaAdListRow(ad(), true, eligibility);
    expect(row.review).toEqual({ badge: null, severity: 'secondary', reasons: [], action: '' });
    expect(row.rankings.reported).toBe(false);
  });
});

describe('metaAdSetHealth (#7964)', () => {
  it.each([
    ['still learning', { status: 'LEARNING', conversions: 1 }, 'Learning', '1 conversion since the last significant edit.'],
    ['learning with no count', { status: 'LEARNING' }, 'Learning', 'so results may change.'],
    ['limited', { status: 'FAIL', conversions: 0 }, 'Learning limited', '0 conversions since the last significant edit.'],
    ['finished, whose 0 is not a count', { status: 'SUCCESS', conversions: 0 }, 'Learning complete', ''],
    ['a status it does not know', { status: 'NEW_STATE' }, 'Learning phase: New state', ''],
  ])('names an ad set that is %s', (_name, learning_phase, label, detailEnd) => {
    const { learning } = metaAdSetHealth({ learning_phase });
    expect(learning?.label).toBe(label);
    expect(learning?.detail.endsWith(detailEnd)).toBe(true);
    if (detailEnd === '') expect(learning?.detail).toBe('');
  });

  it('says nothing where Meta reports nothing, and lists at most three issues', () => {
    expect(metaAdSetHealth({})).toEqual({ learning: null, issues: [] });
    const issues = ['a', 'b', 'c', 'd'].map((error_summary) => ({ error_summary }));
    expect(metaAdSetHealth({ issues }).issues).toEqual(['a', 'b', 'c', 'and 1 more']);
  });
});
