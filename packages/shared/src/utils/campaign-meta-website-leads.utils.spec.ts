// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaWebsiteLeadsChosen, metaWebsiteLeadsNamed, metaWebsiteLeadsPixelRefusal, metaWebsiteLeadsRefusal } from './campaign-meta-website-leads.utils';

const LEADS = { objective: 'leads', conversionEvent: 'LEAD', pixelId: '123' };

describe('a Meta website leads create (#8095)', () => {
  it.each([
    [LEADS, true],
    [{ ...LEADS, objective: ' Leads ' }, true],
    // A value of the wrong type still asks for one, so the access check is never skipped for it.
    [{ ...LEADS, conversionEvent: 5 }, true],
    [{ ...LEADS, conversionEvent: ' ' }, false],
    [{ ...LEADS, conversionEvent: null }, false],
    [{ ...LEADS, objective: 'conversions' }, false],
    [{ conversionEvent: 'LEAD' }, false],
    [undefined, false],
  ])('reads %j as %s', (meta, named) => {
    expect(metaWebsiteLeadsNamed(meta)).toBe(named);
  });

  it.each([
    ['a lead event', LEADS, false, null],
    ['one in lower case', { ...LEADS, conversionEvent: 'complete_registration' }, false, null],
    ['a purchase', { ...LEADS, conversionEvent: 'PURCHASE' }, false, 'must be one of Lead, Complete registration, Submit application, Subscribe'],
    ['a lead form beside it', { ...LEADS, leadFormId: '9' }, false, "can't be used with a lead form"],
    ['manual bidding', LEADS, true, 'manual bidding'],
    ['a purchase on conversions', { ...LEADS, objective: 'conversions', conversionEvent: 'PURCHASE' }, true, null],
  ])('takes or refuses %s', (_case, meta, manual, message) => {
    const refusal = metaWebsiteLeadsRefusal(meta, manual);
    if (message === null) expect(refusal).toBeNull();
    else expect(refusal).toMatchObject({ field: 'metaConfig.conversionEvent', message: expect.stringContaining(message) });
  });

  it.each([
    [LEADS, true],
    [{ ...LEADS, pixelId: undefined }, false],
    [{ ...LEADS, pixelId: 'abc' }, false],
    [{ ...LEADS, pixelId: '1'.repeat(21) }, false],
    [{ objective: 'traffic' }, true],
  ])('checks the pixel of %j', (meta, ok) => {
    expect(metaWebsiteLeadsPixelRefusal(meta)?.field ?? null).toBe(ok ? null : 'metaConfig.pixelId');
  });

  it('is chosen by the event, unless a custom conversion or a phone number replaces it', () => {
    expect(metaWebsiteLeadsChosen({ conversionEvent: 'LEAD' }, 'leads', false)).toBe(true);
    expect(metaWebsiteLeadsChosen({ conversionEvent: 'LEAD' }, 'leads', true)).toBe(false);
    expect(metaWebsiteLeadsChosen({}, 'leads', false)).toBe(false);
  });
});
