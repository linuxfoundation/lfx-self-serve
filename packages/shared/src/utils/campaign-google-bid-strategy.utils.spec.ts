// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  describeGoogleBidStrategy,
  googleBidStrategyChangeError,
  googleBidStrategyOfferedFor,
  googleBidStrategyRequestBody,
  googleBidStrategySaveUnconfirmed,
  googleBidStrategyTargetText,
  parseGoogleBidStrategyTarget,
  readGoogleBidStrategyBody,
} from './campaign-google-bid-strategy.utils';

const BRIEF = '6f9619ff-8b86-d011-b42d-00c04fc964ff';

describe('googleBidStrategyChangeError', () => {
  it.each<[string, { strategy: string; targetCpa?: number; targetRoas?: number }, string | undefined]>([
    ['manual CPC', { strategy: 'manual-cpc' }, undefined],
    ['maximize conversions without a target', { strategy: 'maximize-conversions' }, undefined],
    ['target CPA with its target', { strategy: 'target-cpa', targetCpa: 25 }, undefined],
    ['target ROAS with its target', { strategy: 'target-roas', targetRoas: 4 }, undefined],
    ['an unknown strategy', { strategy: 'target-impression-share' }, 'strategy'],
    ['target CPA without its target', { strategy: 'target-cpa' }, 'targetCpa'],
    ['target ROAS without its target', { strategy: 'target-roas' }, 'targetRoas'],
    ['a target CPA on maximize clicks', { strategy: 'maximize-clicks', targetCpa: 5 }, 'targetCpa'],
    ['a target ROAS on target CPA', { strategy: 'target-cpa', targetCpa: 5, targetRoas: 2 }, 'targetRoas'],
    ['a target CPA below the floor', { strategy: 'target-cpa', targetCpa: 0.001 }, 'targetCpa'],
    ['an unreadable target CPA', { strategy: 'target-cpa', targetCpa: NaN }, 'targetCpa'],
    ['a target ROAS over 1000', { strategy: 'target-roas', targetRoas: 1500 }, 'targetRoas'],
  ])('%s', (_label, change, field) => {
    expect(googleBidStrategyChangeError(change)?.field).toBe(field);
  });

  it("refuses a strategy outside the campaign's allowed set", () => {
    expect(googleBidStrategyChangeError({ strategy: 'manual-cpc' }, ['maximize-conversions', 'target-cpa'])?.field).toBe('strategy');
    expect(googleBidStrategyChangeError({ strategy: 'target-cpa', targetCpa: 9 }, ['maximize-conversions', 'target-cpa'])).toBeNull();
  });
});

describe('readGoogleBidStrategyBody', () => {
  it('reads a valid body and drops absent targets', () => {
    expect(readGoogleBidStrategyBody({ briefId: ` ${BRIEF} `, strategy: 'target-cpa', targetCpa: 12.5 })).toEqual({
      briefId: BRIEF,
      strategy: 'target-cpa',
      targetCpa: 12.5,
    });
  });

  it.each<[string, Record<string, unknown>, string]>([
    ['no brief', { strategy: 'manual-cpc' }, 'briefId'],
    ['a string target', { briefId: BRIEF, strategy: 'target-cpa', targetCpa: '12' }, 'targetCpa'],
    ['an unknown strategy', { briefId: BRIEF, strategy: 'MANUAL_CPC' }, 'strategy'],
  ])('refuses %s', (_label, body, field) => {
    expect(readGoogleBidStrategyBody(body)).toMatchObject({ field });
  });
});

describe('request body, target parsing, summary and offer', () => {
  it('sends only the targets given, in snake case', () => {
    expect(googleBidStrategyRequestBody({ strategy: 'maximize-conversion-value', targetRoas: 3 })).toEqual({
      strategy: 'maximize-conversion-value',
      target_roas: 3,
    });
    expect(googleBidStrategyRequestBody({ strategy: 'manual-cpc' })).toEqual({ strategy: 'manual-cpc' });
  });

  it('parses blank as no target and anything else as a number', () => {
    expect(parseGoogleBidStrategyTarget('  ')).toBeUndefined();
    expect(parseGoogleBidStrategyTarget('2.5')).toBe(2.5);
    expect(parseGoogleBidStrategyTarget('abc')).toBeNaN();
  });

  it('summarizes the current bidding', () => {
    const base = { campaign_id: 'c', platform_campaign_id: '1', channel_type: 'SEARCH', allowed_strategies: [] };
    expect(describeGoogleBidStrategy({ ...base, portfolio: false, strategy: 'target-cpa', target_cpa: 25 })).toBe('Target CPA: 25');
    expect(describeGoogleBidStrategy({ ...base, portfolio: true })).toContain('Portfolio');
    expect(describeGoogleBidStrategy({ ...base, portfolio: false, google_type: 'TARGET_IMPRESSION_SHARE' })).toContain('TARGET_IMPRESSION_SHARE');
  });

  it('offers the card on Google Ads rows behind the flag only', () => {
    expect(googleBidStrategyOfferedFor(true, 'google-ads', '123')).toBe(true);
    expect(googleBidStrategyOfferedFor(false, 'google-ads', '123')).toBe(false);
    expect(googleBidStrategyOfferedFor(true, 'linkedin-ads', '123')).toBe(false);
    expect(googleBidStrategyOfferedFor(true, 'google-ads', null)).toBe(false);
  });
});

describe('googleBidStrategyTargetText', () => {
  const state = { campaign_id: 'c', platform_campaign_id: '1', channel_type: 'SEARCH', portfolio: false, allowed_strategies: [], target_roas: 4 };

  it.each([
    ['target-roas', '4'],
    ['maximize-conversion-value', '4'],
    ['target-cpa', ''],
    ['manual-cpc', ''],
    [null, ''],
  ])('prefills %s with %j, never carrying a ROAS over as a CPA', (strategy, text) => {
    expect(googleBidStrategyTargetText(state, strategy)).toBe(text);
  });

  it('reads the CPA for a CPA strategy, and nothing without a read', () => {
    expect(googleBidStrategyTargetText({ ...state, target_roas: undefined, target_cpa: 25 }, 'maximize-conversions')).toBe('25');
    expect(googleBidStrategyTargetText(null, 'target-cpa')).toBe('');
  });
});

describe('googleBidStrategySaveUnconfirmed', () => {
  it.each<[number, unknown, string]>([
    [0, null, 'no answer'],
    [408, undefined, 'a timeout without the code'],
    [429, { message: 'Too many requests' }, 'a rate limit without the code'],
    [503, { code: 'GOOGLE_BID_STRATEGY_UNCONFIRMED', message: 'unconfirmed' }, 'the unconfirmed code'],
    [502, undefined, 'a 5xx with no body'],
    [500, { code: 'INTERNAL_ERROR', message: 'Internal server error' }, 'a 5xx with a body'],
    [400, { code: 'GOOGLE_BID_STRATEGY_UNCONFIRMED' }, 'the code on any status'],
  ])('treats status %i (%j) as unconfirmed: %s', (status, body) => {
    expect(googleBidStrategySaveUnconfirmed(status, body)).toBe(true);
  });

  it.each<[number, unknown]>([
    [400, { code: 'VALIDATION_ERROR', message: 'Target CPA must be from 0.01 to 1000000.' }],
    [404, { message: 'Campaign not found' }],
    [403, 'Forbidden'],
  ])('treats status %i as a definite refusal', (status, body) => {
    expect(googleBidStrategySaveUnconfirmed(status, body)).toBe(false);
  });
});
