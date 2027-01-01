// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaCallAdChosen, metaCallPhoneNumberRefusal } from './campaign-meta-call-ads.utils';

const NUMBER = '+14155550100';

describe('metaCallAdChosen (#7984)', () => {
  it("takes the lead form's place only for a number under Leads", () => {
    expect(metaCallAdChosen({ callPhoneNumber: NUMBER }, 'leads')).toBe(true);
    expect(metaCallAdChosen({ callPhoneNumber: NUMBER }, 'traffic')).toBe(false);
    expect(metaCallAdChosen({ callPhoneNumber: ' ' }, 'leads')).toBe(false);
  });
});

describe('metaCallPhoneNumberRefusal (#7984)', () => {
  const LEADS = { objective: ' Leads ' };

  it.each<[string, unknown, Record<string, unknown>]>([
    ['a number with nothing else', ` ${NUMBER} `, LEADS],
    ['a blank one beside anything', ' ', { objective: 'traffic', callToAction: 'SIGN_UP' }],
    ['one country named twice', NUMBER, { ...LEADS, geoTargets: ['US', 'us', ' '] }],
    ['phones only', NUMBER, { ...LEADS, targeting: { devicePlatforms: ['mobile'] } }],
    ['Stories and Reels', NUMBER, { ...LEADS, placements: { stories: true, reels: true, audienceNetwork: false } }],
    ['empty neighbours', NUMBER, { ...LEADS, format: 'single', callToAction: ' ', leadFormId: '', dynamicCreative: false, bidding: { strategy: 'automatic' } }],
  ])('takes %s', (_name, value, meta) => {
    expect(metaCallPhoneNumberRefusal(value, meta)).toBeNull();
  });

  it.each<[string, unknown, Record<string, unknown>, string]>([
    ['a number that is not text', 14155550100, LEADS, 'must be text'],
    ['no plus sign', '14155550100', LEADS, 'plus sign and its country code'],
    ['spaces and dashes', '+1 415-555-0100', LEADS, 'plus sign and its country code'],
    ['too many digits', '+1234567890123456', LEADS, 'plus sign and its country code'],
    ['a carousel', NUMBER, { ...LEADS, format: 'carousel' }, "can't use a carousel"],
    ['a call to action', NUMBER, { ...LEADS, callToAction: 'SIGN_UP' }, "can't use a call to action"],
    ['a lead form', NUMBER, { ...LEADS, leadFormId: '222' }, "can't use a lead form"],
    ['a conversion event', NUMBER, { objective: 'conversions', conversionEvent: 'LEAD' }, "can't use a conversion event"],
    ['a custom conversion', NUMBER, { objective: 'conversions', customConversionId: '11' }, "can't use a custom conversion"],
    ['an optimization goal', NUMBER, { objective: 'traffic', optimizationGoal: 'LINK_CLICKS' }, "can't use an optimization goal"],
    ['value bidding', NUMBER, { objective: 'conversions', valueBidding: {} }, "can't use the purchase value switch"],
    ['Advantage+ leads', NUMBER, { ...LEADS, advantagePlus: true }, "can't use the Advantage+ sales or leads switch"],
    ['dynamic creative', NUMBER, { ...LEADS, dynamicCreative: true }, "can't use dynamic creative"],
    ['manual bidding', NUMBER, { ...LEADS, bidding: { strategy: 'manual' } }, "can't use manual bidding"],
    ['Advantage+ placements', NUMBER, { ...LEADS, advantagePlacements: true }, "can't use Advantage+ placements"],
    ['Audience Network', NUMBER, { ...LEADS, placements: { audienceNetwork: true } }, "can't use the Audience Network placement"],
    [
      'a placement without such ads',
      '+14155550100',
      { ...LEADS, morePlacements: ['facebookMarketplace', 'threadsFeed'] },
      "can't use the Threads feed placement",
    ],
    ['desktop', NUMBER, { ...LEADS, targeting: { devicePlatforms: ['mobile', 'desktop'] } }, "can't use desktop devices"],
    ['another objective', NUMBER, { objective: 'traffic' }, 'need the Leads objective'],
    ['no objective, which runs as traffic', NUMBER, {}, 'need the Leads objective'],
    ['two countries', NUMBER, { ...LEADS, geoTargets: ['US', 'CA'] }, 'exactly one target country'],
    ['a lead form that is not text', NUMBER, { ...LEADS, leadFormId: { toString: null } }, "can't use a lead form"],
    ['a device that is not text', NUMBER, { ...LEADS, targeting: { devicePlatforms: [{ toString: null }] } }, "can't use desktop devices"],
  ])('refuses %s', (_name, value, meta, message) => {
    const refusal = metaCallPhoneNumberRefusal(value, meta);
    expect(refusal?.field).toBe('metaConfig.callPhoneNumber');
    expect(refusal?.message).toContain(message);
  });
});
