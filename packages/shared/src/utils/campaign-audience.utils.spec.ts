// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS } from '../constants/campaign.constants';
import type { MetaAudienceDimension } from '../interfaces/campaign-meta-audience.interface';
import {
  attachExceedsCombinedCap,
  platformAudienceBreakdownDimensions,
  platformAudienceBreakdownOptions,
  platformAudienceDimensionsFromQuery,
  toPlatformAudienceView,
} from './campaign-audience.utils';

describe('toPlatformAudienceView', () => {
  it('splits Meta buckets into age/gender and placement, labels missing values Unknown, and converts micros', () => {
    const view = toPlatformAudienceView('meta-ads', {
      window: 'last_30_days',
      bucket_count: 3,
      account_currency: 'EUR',
      buckets: [
        { dimension: 'age_gender', age: '25-34', gender: 'female', impressions: 1000, clicks: 50, cost_micros: 2_500_000, ctr: 0.05 },
        { dimension: 'age_gender', age: '35-44', impressions: 500, clicks: 5, cost_micros: 1_000_000, ctr: 0.01 },
        { dimension: 'placement', publisher_platform: 'instagram', platform_position: 'feed', impressions: 900, clicks: 9, cost_micros: 0, ctr: 0.01 },
      ],
    });

    expect(view.sections.map((s) => s.key)).toEqual(['age_gender', 'placement']);
    expect(view.currency).toBe('EUR');
    const [first, second] = view.sections[0].rows;
    expect(first).toMatchObject({ label: '25-34 · female', impressions: 1000, spend: 2.5, barPct: 100 });
    expect(second).toMatchObject({ label: '35-44 · Unknown', barPct: 50 });
    // A measured zero stays a zero: only an ABSENT counter is "not measured".
    expect(view.sections[1].rows[0].spend).toBe(0);
  });

  it('names Meta countries and devices, and lists hours in clock order (#7962)', () => {
    const labels = (buckets: [MetaAudienceDimension, string | undefined][]): string[] =>
      toPlatformAudienceView('meta-ads', {
        window: 'last_30_days',
        bucket_count: buckets.length,
        buckets: buckets.map(([dimension, value]) => ({ dimension, value, impressions: 1, clicks: 0, cost_micros: 0, ctr: 0 })),
      }).sections.flatMap(({ key, rows }) => rows.map(({ label }) => `${key}: ${label}`));

    expect(
      labels([
        ['country', 'DE'],
        ['country', 'unknown'],
        ['region', 'Bavaria'],
        ['device', 'mobile_app'],
        ['device', 'glasses'],
        ['device', undefined],
      ])
    ).toEqual(['country: Germany', 'country: unknown', 'region: Bavaria', 'device: Mobile app', 'device: glasses', 'device: Unknown']);
    expect(
      labels([
        ['hour', '14:00:00 - 14:59:59'],
        ['hour', '09:00:00 - 09:59:59'],
      ])
    ).toEqual(['hour: 09:00', 'hour: 14:00']);
  });

  it('reports a counter absent on the wire as not measured (null), never as 0', () => {
    const view = toPlatformAudienceView('meta-ads', {
      window: 'last_30_days',
      bucket_count: 1,
      buckets: [{ dimension: 'age_gender', age: '25-34', gender: 'male', impressions: 10 } as never],
    });

    const row = view.sections[0].rows[0];
    expect(row.impressions).toBe(10);
    expect(row.clicks).toBeNull();
    expect(row.spend).toBeNull();
    expect(row.ctr).toBeNull();
    expect(view.currency).toBeNull();
  });

  it('marks an all-zero X breakdown as NOT MEASURED when X says some counters were null', () => {
    const view = toPlatformAudienceView('twitter-ads', {
      window: 'last_7_days',
      bucket_count: 2,
      all_counters_null: true,
      buckets: [
        { dimension: 'age', value: '25-34', impressions: 100, clicks: 3, cost_micros: 10, ctr: 0.03 },
        { dimension: 'gender', value: 'Female', impressions: 0, clicks: 0, cost_micros: 0, ctr: 0 },
      ],
    });

    expect(view.someNotMeasured).toBe(true);
    const age = view.sections.find((s) => s.key === 'age');
    const gender = view.sections.find((s) => s.key === 'gender');
    expect(age?.notMeasured).toBe(false);
    expect(age?.rows[0].impressions).toBe(100);
    expect(gender?.notMeasured).toBe(true);
    expect(gender?.rows[0]).toMatchObject({ impressions: null, clicks: null, spend: null, ctr: null });
  });

  it('keeps an all-zero X breakdown as measured zeros when X did not flag null counters', () => {
    const view = toPlatformAudienceView('twitter-ads', {
      window: 'last_7_days',
      bucket_count: 1,
      all_counters_null: false,
      buckets: [{ dimension: 'platform', value: 'iOS', impressions: 0, clicks: 0, cost_micros: 0, ctr: 0 }],
    });

    expect(view.sections[0].notMeasured).toBe(false);
    expect(view.sections[0].rows[0].impressions).toBe(0);
  });

  it('states a Microsoft read with no finished report as building, not as empty data', () => {
    const view = toPlatformAudienceView('microsoft-ads', {
      window: 'last_30_days',
      buckets: [],
      bucket_count: 0,
      metrics_pending: true,
      data_incomplete: false,
    });

    expect(view.reportBuilding).toBe(true);
    expect(view.metricsPending).toBe(true);
    expect(view.empty).toBe(true);
  });

  it('splits Reddit into gender, country and community, and labels a value-less bucket Unattributed', () => {
    const view = toPlatformAudienceView('reddit-ads', {
      window: 'last_30_days',
      bucket_count: 3,
      buckets: [
        { dimension: 'community', value: 'kubernetes', impressions: 50, clicks: 5, cost_micros: 500_000, ctr: 0.1 },
        { dimension: 'gender', impressions: 30, clicks: 1, cost_micros: 0, ctr: 0.03 },
        { dimension: 'country', value: 'US', impressions: 80, clicks: 8, cost_micros: 1_000_000, ctr: 0.1 },
      ],
    });

    expect(view.sections.map((s) => s.title)).toEqual(['Gender', 'Country', 'Community (subreddit)']);
    expect(view.sections[0].rows[0].label).toBe('Unattributed');
    // Reddit does not report the account's currency.
    expect(view.currency).toBeNull();
  });

  it('shows Reddit placements in words and keeps the daily trend oldest first (#866, #879)', () => {
    const view = toPlatformAudienceView('reddit-ads', {
      window: 'last_7_days',
      bucket_count: 3,
      buckets: [
        { dimension: 'placement', value: 'COMMENTS_PAGE', impressions: 20, clicks: 1, cost_micros: 100_000, ctr: 0.05 },
        { dimension: 'date', value: '2026-12-01', date: '2026-12-01', impressions: 10, clicks: 1, cost_micros: 50_000, ctr: 0.1 },
        { dimension: 'date', value: '2026-12-02', date: '2026-12-02', impressions: 40, clicks: 2, cost_micros: 150_000, ctr: 0.05 },
      ],
    });

    expect(view.sections.map((s) => s.title)).toEqual(['Placement', 'Daily trend (UTC days with delivery)']);
    expect(view.sections[0].rows[0].label).toBe('Comments page');
    expect(view.sections[1].rows.map((r) => r.label)).toEqual(['2026-12-01', '2026-12-02']);
  });

  it("orders LinkedIn pivots by the contract, prices them in the account's named currency and flags them approximate", () => {
    const view = toPlatformAudienceView('linkedin-ads', {
      window: 'last_30_days',
      bucket_count: 3,
      account_currency: 'EUR',
      approximate: true,
      buckets: [
        { dimension: 'country', value: 'urn:li:geo:103644278', impressions: 10, clicks: 1, cost_micros: 1, ctr: 0.1 },
        { dimension: 'job_function', value: 'urn:li:function:8', impressions: 20, clicks: 2, cost_micros: 2, ctr: 0.1 },
        { dimension: 'industry', value: 'urn:li:industry:4', value_name: 'Software Development', impressions: 5, clicks: 1, cost_micros: 1, ctr: 0.2 },
      ],
    });

    expect(view.sections.map((s) => s.title)).toEqual(['Job function', 'Industry', 'Country']);
    expect(view.sections[0].rows[0].label).toBe('Engineering');
    // campaign-service's value_name names the industry (#7483).
    expect(view.sections[1].rows[0].label).toBe('Software Development');
    expect(view.sections[2].rows[0].label).toBe('United States');
    expect(view.currency).toBe('EUR');
    expect(view.approximate).toBe(true);
    // No account_currency: unknown, not USD (#7397).
    expect(toPlatformAudienceView('linkedin-ads', { window: 'last_30_days', bucket_count: 0, approximate: true, buckets: [] }).currency).toBeNull();
  });
});

describe('attachExceedsCombinedCap', () => {
  const cap = AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS;
  it.each([
    ['include lists and suppressions exactly at the cap', 150, cap - 150, false],
    ['include lists and suppressions one past the cap', 150, cap - 149, true],
    ['a single include list sent as include_list_ids, past the cap', 1, cap, true],
    ['the single-master form with a full suppression array, which campaign-service does not cap together', 0, cap, false],
    ['the single-master form past any sum', 0, cap * 2, false],
  ])('%s', (_label, includes, suppressions, expected) => {
    expect(attachExceedsCombinedCap(includes, suppressions)).toBe(expected);
  });
});

describe('the breakdowns a platform reads (#7962)', () => {
  it('every offered set is one the server passes on, and the first sends none', () => {
    for (const platform of ['meta-ads', 'reddit-ads'] as const) {
      const [first, ...rest] = platformAudienceBreakdownOptions(platform, true);
      expect([first.value, first.dimensions]).toEqual(['audience', []]);
      for (const { value, dimensions } of rest) {
        expect(platformAudienceBreakdownDimensions(platform, value)).toEqual(dimensions);
        expect(platformAudienceDimensionsFromQuery(platform, [...dimensions])).toEqual(dimensions);
      }
    }
    expect(platformAudienceBreakdownOptions('linkedin-ads', true)).toEqual([]);
    expect(platformAudienceDimensionsFromQuery('linkedin-ads', undefined)).toBeUndefined();
  });
});
