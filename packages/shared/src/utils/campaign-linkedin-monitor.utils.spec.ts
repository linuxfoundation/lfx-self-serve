// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignServiceSettingsField, CampaignServiceSettingsReadback } from '../interfaces/campaign-optimize.interface';
import {
  linkedInBidCurrencyFromSettings,
  linkedInBidCurrencyWanted,
  linkedInCurrencyCode,
  linkedInLeadsTotals,
  linkedInLiveCostLabel,
  linkedInMonitorCount,
  linkedInRowLeads,
  linkedInSpendUnit,
} from './campaign-linkedin-monitor.utils';

describe('linkedInMonitorCount', () => {
  it.each([
    [3, 3],
    [0, 0],
    [undefined, undefined],
    [null, undefined],
    [-1, undefined],
    [1.5, undefined],
    ['3', undefined],
  ])('reads %s as %s', (value, expected) => {
    expect(linkedInMonitorCount(value)).toBe(expected);
  });
});

describe('linkedInCurrencyCode', () => {
  it.each([
    ['EUR', 'EUR'],
    ['usd', null],
    ['', null],
    [undefined, null],
    [42, null],
  ])('reads %s as %s', (value, expected) => {
    expect(linkedInCurrencyCode(value)).toBe(expected);
  });
});

describe('linkedInLiveCostLabel', () => {
  it.each([
    ['EUR', 'Cost (EUR)'],
    ['USD', 'Cost (USD)'],
    [undefined, 'Cost (currency not reported)'],
    ['eur', 'Cost (currency not reported)'],
  ])('labels %s as %s', (currency, expected) => {
    expect(linkedInLiveCostLabel(currency)).toBe(expected);
  });
});

describe('linkedInBidCurrencyFromSettings', () => {
  const readback = (fields: CampaignServiceSettingsField[]): CampaignServiceSettingsReadback => ({
    campaign_id: 'c',
    platform_campaign_id: '1',
    platform: 'linkedin-ads',
    read_at: '',
    fields,
    diverged_count: 0,
    unknown_count: 0,
  });

  it.each<[string, CampaignServiceSettingsField[], string | null]>([
    ['the upstream code', [{ field: 'unit_cost_currency', upstream: 'EUR', comparison: 'unknown' }], 'EUR'],
    ['no currency field', [{ field: 'unit_cost', upstream: '2.50', comparison: 'unknown' }], null],
    ['a malformed code', [{ field: 'unit_cost_currency', upstream: 'euro', comparison: 'unknown' }], null],
    ['only a recorded side', [{ field: 'unit_cost_currency', recorded: 'USD', comparison: 'unknown' }], null],
  ])('reads %s', (_name, fields, expected) => {
    expect(linkedInBidCurrencyFromSettings(readback(fields))).toBe(expected);
  });

  it('reads a missing readback as unknown', () => {
    expect(linkedInBidCurrencyFromSettings(null)).toBeNull();
  });
});

describe('linkedInBidCurrencyWanted', () => {
  it.each([
    ['a provisioned LinkedIn campaign with a bid', { platform: 'linkedin-ads', platform_campaign_id: '612', max_cpc_bid: 2.5 }, true],
    ['no bid to label', { platform: 'linkedin-ads', platform_campaign_id: '612' }, false],
    ['not yet on LinkedIn', { platform: 'linkedin-ads', platform_campaign_id: ' ', max_cpc_bid: 2.5 }, false],
    ['another platform', { platform: 'meta-ads', platform_campaign_id: '612', max_cpc_bid: 2.5 }, false],
  ])('%s → %s', (_name, campaign, expected) => {
    expect(linkedInBidCurrencyWanted(campaign)).toBe(expected);
  });
});

describe('linkedInRowLeads', () => {
  it.each([
    ['reported leads', { spend: 120, leads: 4 }, { leads: 4, costPerLead: 30 }],
    ['a measured 0, with no cost per lead', { spend: 120, leads: 0 }, { leads: 0, costPerLead: null }],
    ['unreported leads, never 0', { spend: 120 }, { leads: null, costPerLead: null }],
    ['a failed row: its leads, but no cost per lead', { spend: 0, leads: 4, fetchFailed: true }, { leads: 4, costPerLead: null }],
    ['a failed row with no leads reported', { spend: 0, fetchFailed: true }, { leads: null, costPerLead: null }],
    ['leads with a spend of 0: spend unreported, no cost per lead', { spend: 0, leads: 3 }, { leads: 3, costPerLead: null }],
    ['no leads and a spend of 0', { spend: 0, leads: 0 }, { leads: 0, costPerLead: null }],
  ])('reads %s', (_name, row, expected) => {
    expect(linkedInRowLeads(row)).toEqual(expected);
  });
});

describe('linkedInLeadsTotals', () => {
  it('names no cost per lead when a row reported leads with a spend of 0, since its spend may be unreported', () => {
    expect(
      linkedInLeadsTotals([
        { spend: 100, leads: 4 },
        { spend: 0, leads: 2 },
      ])
    ).toEqual({
      leads: 6,
      costPerLead: null,
      reportedCount: 2,
      rowCount: 2,
    });
  });

  it('keeps the rate when a row with a spend of 0 reported no leads', () => {
    expect(
      linkedInLeadsTotals([
        { spend: 100, leads: 4 },
        { spend: 0, leads: 0 },
      ])
    ).toEqual({
      leads: 4,
      costPerLead: 25,
      reportedCount: 2,
      rowCount: 2,
    });
  });

  it('sums only the rows that reported leads, and divides their spend alone', () => {
    expect(linkedInLeadsTotals([{ spend: 100, leads: 4 }, { spend: 50, leads: 1 }, { spend: 900 }])).toEqual({
      leads: 5,
      costPerLead: 30,
      reportedCount: 2,
      rowCount: 3,
    });
  });

  it('is unreported, not 0, when no row reported leads', () => {
    expect(linkedInLeadsTotals([{ spend: 100 }, { spend: 0, fetchFailed: true }])).toEqual({
      leads: null,
      costPerLead: null,
      reportedCount: 0,
      rowCount: 2,
    });
  });

  it('names no cost per lead when a failed row reported 0 leads, since its spend may be unread', () => {
    expect(
      linkedInLeadsTotals([
        { spend: 100, leads: 4 },
        { spend: 0, leads: 0, fetchFailed: true },
      ])
    ).toEqual({
      leads: 4,
      costPerLead: null,
      reportedCount: 2,
      rowCount: 2,
    });
  });

  it("counts a failed row's leads but then names no cost per lead", () => {
    expect(
      linkedInLeadsTotals([
        { spend: 100, leads: 4 },
        { spend: 0, leads: 2, fetchFailed: true },
      ])
    ).toEqual({
      leads: 6,
      costPerLead: null,
      reportedCount: 2,
      rowCount: 2,
    });
  });

  it('keeps a measured 0 with no cost per lead', () => {
    expect(linkedInLeadsTotals([{ spend: 100, leads: 0 }])).toEqual({ leads: 0, costPerLead: null, reportedCount: 1, rowCount: 1 });
  });
});

describe('linkedInSpendUnit', () => {
  it.each([
    ['EUR', 'EUR'],
    [undefined, 'currency not reported'],
    ['eur', 'currency not reported'],
  ])('labels %s spend as %s', (currency, expected) => {
    expect(linkedInSpendUnit(currency)).toBe(expected);
  });
});
