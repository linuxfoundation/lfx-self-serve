// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CAMPAIGN_CREATIVE_PERFORMANCE_NOT_MEASURED as NOT_MEASURED } from '../constants/campaign-creative-performance.constants';
import type { CampaignServiceConversionPerformance } from '../interfaces/campaign.interface';
import { buildConversionPerformanceTable } from './campaign-linkedin-conversion-performance.utils';

function read(overrides: Partial<CampaignServiceConversionPerformance> = {}): CampaignServiceConversionPerformance {
  return {
    campaign_id: 'c1',
    platform_campaign_id: '777',
    platform: 'linkedin-ads',
    days: 30,
    window_start: '2026-11-20',
    window_end: '2026-12-19',
    currency: 'EUR',
    read_at: '2026-12-19T10:00:00Z',
    conversion_rules: [],
    ...overrides,
  };
}

describe('buildConversionPerformanceTable (#7556)', () => {
  it('formats every reported figure, names each rule and keeps the read order', () => {
    const table = buildConversionPerformanceTable(
      read({
        conversion_rules: [
          {
            rule_id: '104012',
            rule_name: ' KubeCon registration ',
            conversions: 1200,
            post_click_conversions: 1100,
            post_view_conversions: 100,
            conversion_value: 3456.5,
          },
          { rule_id: '104004', conversions: 0 },
        ],
      })
    );
    expect(table.rows).toEqual([
      { ruleId: '104012', rule: 'KubeCon registration', conversions: '1,200', postClick: '1,100', postView: '100', value: '3,456.50' },
      { ruleId: '104004', rule: 'Rule 104004', conversions: '0', postClick: NOT_MEASURED, postView: NOT_MEASURED, value: NOT_MEASURED },
    ]);
    expect(table.valueLabel).toBe('Value (EUR)');
    expect(table.windowLabel).toBe('20 Nov – 19 Dec 2026 (UTC)');
  });

  it('keeps a small value distinguishable from 0', () => {
    expect(buildConversionPerformanceTable(read({ conversion_rules: [{ rule_id: '1', conversion_value: 0.004 }] })).rows[0].value).toBe('0.004');
  });

  it.each([
    ['an absent count', { rule_id: '1', post_click_conversions: 0 }, 'conversions'],
    ['a negative count', { rule_id: '1', conversions: -1, post_click_conversions: 0 }, 'conversions'],
    ['a negative value', { rule_id: '1', conversion_value: -5, conversions: 0 }, 'value'],
  ] as const)('reads %s as not measured, never 0', (_name, row, field) => {
    expect(buildConversionPerformanceTable(read({ conversion_rules: [row] })).rows[0][field]).toBe(NOT_MEASURED);
  });

  it('leaves out a rule with nothing measured but keeps one that reports an explicit 0', () => {
    const table = buildConversionPerformanceTable(
      read({ conversion_rules: [{ rule_id: 'none' }, { rule_id: 'neg', conversions: -1, conversion_value: -2 }, { rule_id: 'zero', conversion_value: 0 }] })
    );
    expect(table.rows.map((r) => r.ruleId)).toEqual(['zero']);
  });

  it.each([
    [undefined, 'Value (currency not reported)'],
    ['eur', 'Value (currency not reported)'],
  ])('names no currency it was not given (%s)', (currency, label) => {
    expect(buildConversionPerformanceTable(read({ currency })).valueLabel).toBe(label);
  });

  it('refuses a read with no rules list rather than calling it empty', () => {
    const malformed = read();
    // @ts-expect-error -- `conversion_rules` is required; this models an upstream answer that lacks it.
    delete malformed.conversion_rules;
    expect(() => buildConversionPerformanceTable(malformed)).toThrow();
    expect(buildConversionPerformanceTable(read({ conversion_rules: [] })).rows).toEqual([]);
  });
});
