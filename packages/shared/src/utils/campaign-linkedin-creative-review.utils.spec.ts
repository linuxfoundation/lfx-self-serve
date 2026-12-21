// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { LinkedInCreativeReview } from '../interfaces/campaign.interface';
import { linkedInCreativeReviewBadge, linkedInCreativeReviewFromWire, linkedInReasonLabel } from './campaign-linkedin-creative-review.utils';

const wire = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  serving_state: 'serving',
  serving: 1,
  rejected: 0,
  in_review: 0,
  held: 0,
  paused: 0,
  campaign_hold: 0,
  archived: 0,
  unknown: 0,
  creatives_truncated: false,
  ...over,
});

const review = (over: Partial<LinkedInCreativeReview> = {}): LinkedInCreativeReview => ({
  servingState: 'serving',
  serving: 0,
  rejected: 0,
  inReview: 0,
  held: 0,
  paused: 0,
  campaignHold: 0,
  rejectionReasons: [],
  holdReasons: [],
  rejectionReasonsPartial: false,
  holdReasonsPartial: false,
  ...over,
});

describe('linkedInCreativeReviewFromWire', () => {
  it.each([
    ['absent', undefined],
    ['null', null],
    ['an array', []],
    ['no serving_state', wire({ serving_state: undefined })],
    ['an empty serving_state', wire({ serving_state: '' })],
    ['a serving_state that is not a string', wire({ serving_state: 3 })],
  ])('reads %s as no review', (_name, raw) => {
    expect(linkedInCreativeReviewFromWire(raw)).toBeUndefined();
  });

  it('maps the counts, and reads a malformed count as 0', () => {
    expect(linkedInCreativeReviewFromWire(wire({ serving_state: 'ads_held', rejected: 2, in_review: '1', held: -1, paused: 1.5, campaign_hold: 3 }))).toEqual({
      servingState: 'ads_held',
      serving: 1,
      rejected: 2,
      inReview: 0,
      held: 0,
      paused: 0,
      campaignHold: 3,
      rejectionReasons: [],
      holdReasons: [],
      rejectionReasonsPartial: true,
      holdReasonsPartial: false,
    });
  });

  it.each([
    ['every rejected and held ad listed', { rejected: 1, held: 1 }, [{ state: 'rejected' }, { state: 'held' }], false, false],
    ['rejected ads left out of the list', { rejected: 25 }, Array.from({ length: 20 }, () => ({ state: 'rejected' })), true, false],
    ['held ads left out after 20 rejected', { rejected: 20, held: 3 }, Array.from({ length: 20 }, () => ({ state: 'rejected' })), false, true],
    ['other ads left out, rejected all listed', { rejected: 2, in_review: 30 }, [{ state: 'rejected' }, { state: 'rejected' }], false, false],
  ])('reads %s as partial reasons accordingly', (_name, counts, creatives, rejectionPartial, holdPartial) => {
    const result = linkedInCreativeReviewFromWire(wire({ ...counts, creatives, creatives_truncated: true }));
    expect(result?.rejectionReasonsPartial).toBe(rejectionPartial);
    expect(result?.holdReasonsPartial).toBe(holdPartial);
  });

  it('collects the distinct rejection reasons, and only the LinkedIn-own hold reasons of held creatives', () => {
    const result = linkedInCreativeReviewFromWire(
      wire({
        creatives: [
          { creative_id: '1', state: 'rejected', rejection_reasons: ['MISLEADING_CLAIMS', 'LANDING_PAGE'], serving_hold_reasons: ['rejected'] },
          { creative_id: '2', state: 'rejected', rejection_reasons: ['MISLEADING_CLAIMS', 7, ''] },
          { creative_id: '3', state: 'held', serving_hold_reasons: ['form_hold', 'campaign_stopped', 'other'] },
          { creative_id: '4', state: 'campaign_hold', serving_hold_reasons: ['form_hold', 'campaign_total_budget_hold'] },
          { creative_id: '5', state: 'held', serving_hold_reasons: 'processing_failed' },
          'not an object',
          null,
        ],
      })
    );
    expect(result?.rejectionReasons).toEqual(['LANDING_PAGE', 'MISLEADING_CLAIMS']);
    expect(result?.holdReasons).toEqual(['form_hold']);
  });
});

describe('linkedInReasonLabel', () => {
  it.each([
    ['MISLEADING_CLAIMS', 'Misleading claims'],
    ['ADULT', 'Adult'],
    ['__ODD__TOKEN', 'Odd token'],
  ])('reads %s as %s', (token, label) => {
    expect(linkedInReasonLabel(token)).toBe(label);
  });
});

describe('linkedInCreativeReviewBadge', () => {
  it.each([
    ['no review', undefined],
    ['a serving campaign', review({ serving: 3 })],
    ['a serving campaign with some ads in review', review({ serving: 1, inReview: 2 })],
    ['a campaign-level hold', review({ servingState: 'campaign_hold', campaignHold: 2 })],
    ['an unknown read', review({ servingState: 'unknown' })],
    ['a state a later campaign-service adds, with no rejected ads', review({ servingState: 'something_new', held: 1 })],
  ])('shows nothing for %s', (_name, input) => {
    expect(linkedInCreativeReviewBadge(input)).toBeNull();
  });

  it.each([
    [
      'every ad rejected, with the reasons',
      review({ servingState: 'all_rejected', rejected: 2, rejectionReasons: ['MISLEADING_CLAIMS'] }),
      { label: 'Ads rejected', tone: 'danger', detail: "All 2 ads rejected by LinkedIn's review: Misleading claims" },
    ],
    [
      'one ad rejected, no reasons given',
      review({ servingState: 'all_rejected', rejected: 1 }),
      { label: 'Ads rejected', tone: 'danger', detail: "All 1 ad rejected by LinkedIn's review" },
    ],
    [
      'every ad only in review',
      review({ servingState: 'ads_held', inReview: 1 }),
      { label: 'In review', tone: 'info', detail: "No ad is serving yet: 1 ad in LinkedIn's review" },
    ],
    [
      'every ad held, rejected or in review',
      review({ servingState: 'ads_held', rejected: 1, held: 1, inReview: 2, rejectionReasons: ['ADULT'], holdReasons: ['form_hold'] }),
      { label: 'Serving hold', tone: 'danger', detail: 'LinkedIn holds every ad (1 rejected, 1 held, 2 in review): Adult, Lead form hold' },
    ],
    [
      'every ad paused',
      review({ servingState: 'ads_paused', paused: 3 }),
      { label: 'Ads paused', tone: 'neutral', detail: 'No ad is serving: 3 paused or draft' },
    ],
    [
      'paused ads beside a rejected one',
      review({ servingState: 'ads_paused', paused: 1, rejected: 1, rejectionReasons: ['SPAM'] }),
      { label: 'Ads paused', tone: 'neutral', detail: 'No ad is serving: 1 paused or draft, 1 rejected: Spam' },
    ],
    [
      'every ad archived',
      review({ servingState: 'ads_paused' }),
      { label: 'Ads paused', tone: 'neutral', detail: 'No ad is serving: every ad paused, a draft or archived' },
    ],
    [
      'a serving campaign with rejected ads',
      review({ serving: 2, rejected: 1, rejectionReasons: ['LANDING_PAGE'] }),
      { label: 'Ads rejected', tone: 'warning', detail: "1 ad rejected by LinkedIn's review: Landing page" },
    ],
    [
      'a serving campaign with a rejected ad and a held one, naming only the rejection',
      review({ serving: 1, rejected: 1, held: 1, rejectionReasons: ['SPAM'], holdReasons: ['form_hold'] }),
      { label: 'Ads rejected', tone: 'warning', detail: "1 ad rejected by LinkedIn's review: Spam" },
    ],
    [
      'a campaign-level hold with rejected ads',
      review({ servingState: 'campaign_hold', campaignHold: 1, rejected: 2 }),
      { label: 'Ads rejected', tone: 'warning', detail: "2 ads rejected by LinkedIn's review" },
    ],
  ])('flags %s', (_name, input, badge) => {
    expect(linkedInCreativeReviewBadge(input)).toEqual(badge);
  });

  it.each([
    [
      'rejected reasons left out',
      review({ servingState: 'all_rejected', rejected: 30, rejectionReasons: ['SPAM'], rejectionReasonsPartial: true }),
      "All 30 ads rejected by LinkedIn's review: Spam and more",
    ],
    [
      'more than five, some left out',
      review({ servingState: 'all_rejected', rejected: 30, rejectionReasons: ['A_1', 'B_2', 'C_3', 'D_4', 'E_5', 'F_6'], rejectionReasonsPartial: true }),
      "All 30 ads rejected by LinkedIn's review: A 1, B 2, C 3, D 4, E 5 and more",
    ],
    [
      'no reasons read and some left out',
      review({ servingState: 'all_rejected', rejected: 30, rejectionReasonsPartial: true }),
      "All 30 ads rejected by LinkedIn's review: not every ad's reasons were read",
    ],
    [
      'held reasons left out, on a badge that names holds',
      review({ servingState: 'ads_held', rejected: 20, held: 3, rejectionReasons: ['SPAM'], holdReasonsPartial: true }),
      'LinkedIn holds every ad (20 rejected, 3 held): Spam and more',
    ],
    [
      'held reasons left out, on a badge about rejections only',
      review({ serving: 1, rejected: 20, held: 3, rejectionReasons: ['SPAM'], holdReasonsPartial: true }),
      "20 ads rejected by LinkedIn's review: Spam",
    ],
  ])('marks the reasons partial only when ads of a named state were left out (%s)', (_name, input, detail) => {
    expect(linkedInCreativeReviewBadge(input)?.detail).toBe(detail);
  });

  it('names five reasons, then how many more', () => {
    const reasons = ['A_1', 'B_2', 'C_3', 'D_4', 'E_5', 'F_6', 'G_7'];
    expect(linkedInCreativeReviewBadge(review({ servingState: 'all_rejected', rejected: 7, rejectionReasons: reasons }))?.detail).toBe(
      "All 7 ads rejected by LinkedIn's review: A 1, B 2, C 3, D 4, E 5 and 2 more"
    );
  });
});
