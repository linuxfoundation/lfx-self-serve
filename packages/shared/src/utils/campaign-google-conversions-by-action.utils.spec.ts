// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignServiceConversionsByAction } from '../interfaces/campaign.interface';
import { buildGoogleConversionsByActionTable } from './campaign-google-conversions-by-action.utils';

function read(overrides: Partial<CampaignServiceConversionsByAction> = {}): CampaignServiceConversionsByAction {
  return {
    campaign_id: 'c1',
    platform_campaign_id: '777',
    platform: 'google-ads',
    days: 30,
    window_start: '2026-11-20',
    window_end: '2026-12-19',
    currency: 'USD',
    read_at: '2026-12-19T10:00:00Z',
    view_through_conversions: 1200,
    actions: [],
    truncated: false,
    ...overrides,
  };
}

describe('buildGoogleConversionsByActionTable (#7570)', () => {
  it('formats every figure, names each action and keeps the read order', () => {
    const table = buildGoogleConversionsByActionTable(
      read({
        actions: [
          {
            conversion_action_id: '42',
            conversion_action_name: ' KubeCon registration ',
            conversions: 1234.567,
            all_conversions: 1300,
            conversions_value: 3456.5,
          },
          { conversion_action_id: '43', conversions: 0, all_conversions: 2, conversions_value: 0 },
        ],
      })
    );
    expect(table.rows).toEqual([
      { actionId: '42', action: 'KubeCon registration', conversions: '1,234.57', allConversions: '1,300', value: '3,456.50' },
      { actionId: '43', action: 'Conversion action 43', conversions: '0', allConversions: '2', value: '0.00' },
    ]);
    expect(table.valueLabel).toBe('Value (USD)');
    expect(table.windowLabel).toBe('20 Nov – 19 Dec 2026 (UTC)');
    expect(table.viewThrough).toBe('1,200');
    expect(table.truncated).toBe(false);
  });

  it('reads an unusable figure as not reported, never 0, and names no currency it was not given', () => {
    const table = buildGoogleConversionsByActionTable(
      read({
        currency: 'usd',
        view_through_conversions: -1,
        truncated: true,
        actions: [{ conversion_action_id: '1', conversions: -1, all_conversions: Number.NaN, conversions_value: -5 }],
      })
    );
    expect(table.rows[0]).toMatchObject({ conversions: 'Not reported', allConversions: 'Not reported', value: 'Not reported' });
    expect(table.viewThrough).toBe('Not reported');
    expect(table.valueLabel).toBe('Value (currency not reported)');
    expect(table.truncated).toBe(true);
  });

  it('refuses a read with no actions list rather than calling it empty', () => {
    const malformed = read();
    // @ts-expect-error -- `actions` is required; this models an upstream answer that lacks it.
    delete malformed.actions;
    expect(() => buildGoogleConversionsByActionTable(malformed)).toThrow();
    expect(buildGoogleConversionsByActionTable(read()).rows).toEqual([]);
  });
});
