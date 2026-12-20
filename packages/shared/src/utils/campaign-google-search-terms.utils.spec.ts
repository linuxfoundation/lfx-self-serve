// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignNegativeKeywordsRequestState, CampaignServiceSearchTermRow, CampaignServiceSearchTerms } from '../interfaces/campaign.interface';
import { buildGoogleSearchTermsTable, googleSearchTermNegativeAction, negativeKeywordOutcomesSeq } from './campaign-google-search-terms.utils';

function term(overrides: Partial<CampaignServiceSearchTermRow> = {}): CampaignServiceSearchTermRow {
  return {
    search_term: 'kubecon tickets',
    ad_group_id: '11',
    status: 'NONE',
    added: false,
    excluded: false,
    impressions: 1200,
    clicks: 31,
    cost_micros: 58_400_000,
    conversions: 2.5,
    ...overrides,
  };
}

function read(overrides: Partial<CampaignServiceSearchTerms> = {}): CampaignServiceSearchTerms {
  return {
    campaign_id: 'c1',
    platform_campaign_id: '777',
    platform: 'google-ads',
    days: 30,
    window_start: '2026-11-20',
    window_end: '2026-12-19',
    currency: 'USD',
    read_at: '2026-12-19T10:00:00Z',
    terms: [],
    truncated: false,
    ...overrides,
  };
}

function request(overrides: Partial<CampaignNegativeKeywordsRequestState> = {}): CampaignNegativeKeywordsRequestState {
  return {
    pending: false,
    outcomeRows: [],
    batchOutcome: null,
    batchKeywords: [],
    sent: [],
    matchType: 'Exact',
    platform: 'google-ads',
    settleCount: 1,
    keywordOutcomes: {},
    ...overrides,
  };
}

describe('buildGoogleSearchTermsTable', () => {
  it('formats each term, keeps the read order and says which can be added as a negative', () => {
    const table = buildGoogleSearchTermsTable(
      read({
        truncated: true,
        terms: [
          term(),
          term({ search_term: 'kubecon', ad_group_id: '12', status: 'EXCLUDED', excluded: true, cost_micros: 0, conversions: 0 }),
          term({ search_term: 'what is k8s?', status: 'SOMETHING_NEW' }),
        ],
      })
    );
    expect(table.costLabel).toBe('Cost (USD)');
    expect(table.windowLabel).toBe('20 Nov – 19 Dec 2026 (UTC)');
    expect(table.truncated).toBe(true);
    expect(table.rows.map((r) => [r.key, r.status, r.impressions, r.cost, r.conversions, r.negative, r.negativeText])).toEqual([
      ['11:kubecon tickets', 'None', '1,200', '58.40', '2.5', 'available', 'kubecon tickets'],
      ['12:kubecon', 'Excluded', '1,200', '0.00', '0', 'excluded', 'kubecon'],
      ['11:what is k8s?', 'Unknown', '1,200', '58.40', '2.5', 'unsendable', ''],
    ]);
    expect(table.rows[2].unsendableReason).toContain('letters, digits');
    expect(table.rows[0].unsendableReason).toBe('');
  });

  it('reads an empty terms list as a table with no rows', () => {
    expect(buildGoogleSearchTermsTable(read()).rows).toEqual([]);
  });

  it('refuses a term over 80 characters, names a missing currency and reports an unusable figure as not reported', () => {
    const table = buildGoogleSearchTermsTable(
      read({ currency: undefined, terms: [term({ search_term: 'a'.repeat(81), clicks: -1, cost_micros: Number.NaN })] })
    );
    expect(table.costLabel).toBe('Cost (currency not reported)');
    expect(table.rows[0]).toMatchObject({ negative: 'unsendable', clicks: 'Not reported', cost: 'Not reported' });
    expect(table.rows[0].unsendableReason).toContain('80');
  });

  it('throws on an answer with no terms list, so it is a failed read and never "no search terms"', () => {
    const fixture = read();
    // @ts-expect-error — models a response with no terms list
    delete fixture.terms;
    expect(() => buildGoogleSearchTermsTable(fixture)).toThrow();
  });
});

describe('googleSearchTermNegativeAction', () => {
  it('offers the action, holds it while a write of the campaign is out and marks the term sending when it is in the request', () => {
    expect(googleSearchTermNegativeAction('kubecon tickets', null, false).state).toBe('available');
    expect(googleSearchTermNegativeAction('kubecon tickets', null, true).state).toBe('busy');
    expect(googleSearchTermNegativeAction('kubecon tickets', request({ pending: true, sent: ['kubecon tickets'] }), false)).toMatchObject({
      state: 'busy',
      sending: true,
    });
    expect(googleSearchTermNegativeAction('other', request({ pending: true, sent: ['kubecon tickets'] }), false)).toMatchObject({
      state: 'busy',
      sending: false,
    });
    expect(googleSearchTermNegativeAction('', null, false).state).toBe('none');
  });

  it('shows an added term as a negative, and keeps a refused or unconfirmed one available with its outcome', () => {
    const outcome = (o: 'APPLIED' | 'ALREADY_PRESENT' | 'FAILED' | 'UNCONFIRMED') =>
      request({ keywordOutcomes: { 'kubecon tickets': { outcome: o, label: o.toLowerCase(), detail: 'why', seq: 1 } } });
    expect(googleSearchTermNegativeAction('kubecon tickets', outcome('APPLIED'), false)).toMatchObject({ state: 'negative', outcomeLabel: 'applied' });
    expect(googleSearchTermNegativeAction('kubecon tickets', outcome('ALREADY_PRESENT'), false).state).toBe('negative');
    expect(googleSearchTermNegativeAction('kubecon tickets', outcome('FAILED'), false)).toMatchObject({ state: 'available', outcomeTone: 'error' });
    expect(googleSearchTermNegativeAction('kubecon tickets', outcome('UNCONFIRMED'), false)).toMatchObject({ state: 'available', outcomeTone: 'warning' });
  });

  it('keeps a confirmed negative shown while another write runs, and matches outcomes without regard to case', () => {
    const applied = { 'KubeCon Tickets': { outcome: 'APPLIED' as const, label: 'Added', detail: '', seq: 3 } };
    expect(googleSearchTermNegativeAction('kubecon tickets', request({ pending: true, sent: ['other'], keywordOutcomes: applied }), true).state).toBe(
      'negative'
    );
    expect(
      googleSearchTermNegativeAction('kubecon tickets', request({ pending: true, sent: ['KUBECON TICKETS'], keywordOutcomes: applied }), true)
    ).toMatchObject({
      state: 'busy',
      sending: true,
    });
  });

  it('lets a read begun after an outcome supersede it, and keeps an outcome that settled after the read began', () => {
    const applied = request({ keywordOutcomes: { 'kubecon tickets': { outcome: 'APPLIED', label: 'Added', detail: '', seq: 5 } } });
    expect(googleSearchTermNegativeAction('kubecon tickets', applied, false, 5).state).toBe('available');
    expect(googleSearchTermNegativeAction('kubecon tickets', applied, false, 4).state).toBe('negative');
    expect(negativeKeywordOutcomesSeq(applied)).toBe(5);
    expect(negativeKeywordOutcomesSeq(null)).toBe(0);
  });
});
