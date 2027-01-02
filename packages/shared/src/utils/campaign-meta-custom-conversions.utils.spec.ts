// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_CUSTOM_CONVERSIONS_REASONS } from '../constants/campaign.constants';
import {
  metaAdOptionsInForce,
  metaCustomConversionChosen,
  metaCustomConversionPickerReason,
  metaCustomConversionPickerView,
  metaCustomConversionRefusal,
  metaCustomConversionsFromPayload,
} from './campaign-meta-custom-conversions.utils';

describe('metaCustomConversionsFromPayload', () => {
  it('keeps the usable custom conversions, camel-cased and in order', () => {
    expect(
      metaCustomConversionsFromPayload({
        account_id: 'act_1',
        custom_conversions: [
          { id: '11', name: 'Event registration', custom_event_type: 'COMPLETE_REGISTRATION', is_archived: false, is_unavailable: false },
          { id: '12', name: 'Archived', is_archived: true },
          { id: '13', name: 'Unavailable', is_unavailable: true },
          { id: '14' },
          { id: '11', name: 'A repeat' },
          { id: 'x1', name: 'Not a Meta id' },
          null,
        ],
      })
    ).toEqual({
      accountId: 'act_1',
      customConversions: [
        { id: '11', name: 'Event registration', eventType: 'COMPLETE_REGISTRATION' },
        { id: '14', name: '' },
      ],
    });
  });

  it.each([[null], ['text'], [{ account_id: 'act_1' }], [{ custom_conversions: {} }]])('cannot read %j', (payload) => {
    expect(metaCustomConversionsFromPayload(payload)).toBeNull();
  });
});

describe('metaCustomConversionRefusal (#7979)', () => {
  const NEEDS_OBJECTIVE = 'A custom conversion needs the Conversions or Leads objective. Change the objective, or clear the custom conversion.';
  const BESIDE = (other: string): string => `A custom conversion can't be used with ${other}. Remove one of the two.`;

  it.each<[string, unknown, Record<string, unknown>, string | null]>([
    ['one on conversions', '11', { objective: 'conversions', bidding: { strategy: 'automatic' } }, null],
    ['one on leads, any case, padded', ' 11 ', { objective: ' LEADS ' }, null],
    ['a blank one on any objective', ' ', { objective: 'traffic', pixelId: '111' }, null],
    ['blank and null neighbours', '11', { objective: 'conversions', pixelId: ' ', conversionEvent: null, leadFormId: '' }, null],
    ['a number', 11, { objective: 'conversions' }, 'The custom conversion must be text.'],
    ['letters', 'cc-1', { objective: 'conversions' }, 'The custom conversion must be a Meta id of up to 20 digits.'],
    ['21 digits', '1'.repeat(21), { objective: 'conversions' }, 'The custom conversion must be a Meta id of up to 20 digits.'],
    ['another objective', '11', { objective: 'traffic' }, NEEDS_OBJECTIVE],
    ['no objective, which runs as traffic', '11', {}, NEEDS_OBJECTIVE],
    ['a pixel beside it', '11', { objective: 'conversions', pixelId: '111' }, BESIDE('a pixel')],
    ['a pixel sent as a number', '11', { objective: 'conversions', pixelId: 111 }, BESIDE('a pixel')],
    ['a pixel that is not text', '11', { objective: 'conversions', pixelId: { toString: null } }, BESIDE('a pixel')],
    ['a conversion event beside it', '11', { objective: 'conversions', conversionEvent: 'LEAD' }, BESIDE('a conversion event')],
    ['a lead form beside it', '11', { objective: 'leads', leadFormId: '222' }, BESIDE('a lead form')],
    ['manual bidding', '11', { objective: 'conversions', bidding: { strategy: 'manual', bidAmount: 2 } }, BESIDE('manual bidding')],
  ])('%s', (_name, value, meta, message) => {
    expect(metaCustomConversionRefusal(value, meta)?.message ?? null).toBe(message);
  });
});

describe('what a chosen custom conversion replaces (#7979)', () => {
  it.each([
    ['11', 'conversions', true],
    ['11', 'leads', true],
    ['11', 'traffic', false],
    [' ', 'conversions', false],
  ])('%j under %s: %j', (customConversionId, objective, expected) => {
    expect(metaCustomConversionChosen({ customConversionId }, objective)).toBe(expected);
  });

  it('leaves out the optimization goal on leads without a lead form (#8094)', () => {
    expect(metaAdOptionsInForce({ callToAction: 'SIGN_UP', optimizationGoal: 'QUALITY_LEAD' }, false, true)).toEqual({ callToAction: 'SIGN_UP' });
  });

  it('leaves out only the conversion event, and keeps the choices whole otherwise', () => {
    const options = { callToAction: 'SIGN_UP', conversionEvent: 'LEAD', attributionSetting: '7D_CLICK' };
    expect(metaAdOptionsInForce(options, true)).toEqual({ callToAction: 'SIGN_UP', attributionSetting: '7D_CLICK' });
    expect(metaAdOptionsInForce(options, false)).toBe(options);
  });
});

describe('the custom conversion picker (#7979)', () => {
  const LISTED = [
    { id: '11', name: ' Event registration ', eventType: 'COMPLETE_REGISTRATION' },
    { id: '14', name: '' },
  ];
  const CHOICES = [
    { value: '11', label: 'Event registration (11), counted as Complete registration' },
    { value: '14', label: '14' },
  ];

  it('lists each with its id and event, keeping a held id the list lacks', () => {
    const loaded = { status: 'loaded', customConversions: LISTED, reason: null } as const;
    const state = { ...loaded, customConversions: [...LISTED] };
    expect(metaCustomConversionPickerView(state, '11')).toEqual({ mode: 'select', choices: CHOICES, note: null });
    expect(metaCustomConversionPickerView(state, '99').choices).toEqual([{ value: '99', label: 'Custom conversion 99 (not listed)' }, ...CHOICES]);
  });

  it('waits while reading, and says why there is nothing to pick, still offering a held id to clear', () => {
    const reason = metaCustomConversionPickerReason(403);
    expect(reason).toBe(META_CUSTOM_CONVERSIONS_REASONS.restricted);
    expect(metaCustomConversionPickerReason(502)).toBe(META_CUSTOM_CONVERSIONS_REASONS.failed);
    expect(metaCustomConversionPickerView({ status: 'loading', customConversions: [], reason: null }, '11').mode).toBe('loading');
    expect(metaCustomConversionPickerView({ status: 'unavailable', customConversions: [], reason }, '')).toEqual({ mode: 'note', choices: [], note: reason });
    expect(metaCustomConversionPickerView({ status: 'unavailable', customConversions: [], reason }, '11')).toMatchObject({ mode: 'select', note: reason });
    expect(metaCustomConversionPickerView({ status: 'loaded', customConversions: [], reason: null }, '').note).toBe(META_CUSTOM_CONVERSIONS_REASONS.empty);
  });
});
