// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaBoostPostChosen, metaBoostPostRefusal } from './campaign-meta-boost.utils';

describe('metaBoostPostChosen (#7981)', () => {
  it.each([
    ['11_22', true],
    [' ', false],
  ])('%j: %j', (boostPost, expected) => {
    expect(metaBoostPostChosen({ boostPost })).toBe(expected);
  });
});

describe('metaBoostPostRefusal (#7981)', () => {
  const TRAFFIC = { objective: 'traffic' };
  const SHAPE = 'The Facebook post must be its id, <page id>_<post id>, both numbers. A link does not work.';
  const OBJECTIVE = 'needs the Awareness, Engagement or Traffic objective';

  it.each<[string, unknown, Record<string, unknown>]>([
    ['a padded id on traffic', ' 11_22 ', TRAFFIC],
    ['awareness, any case', '11_22', { objective: ' Awareness ' }],
    ['engagement', '11_22', { objective: 'engagement' }],
    ['no objective, which runs as traffic', '11_22', {}],
    ['ids of 20 digits', `${'1'.repeat(20)}_${'2'.repeat(20)}`, TRAFFIC],
    ['a blank one beside anything', ' ', { objective: 'conversions', variants: [{}], callToAction: 'SIGN_UP' }],
    ['empty neighbours', '11_22', { ...TRAFFIC, variants: [], format: 'single', callToAction: ' ', leadFormId: null, dynamicCreative: false }],
  ])('takes %s', (_name, value, meta) => {
    expect(metaBoostPostRefusal(value, meta)).toBeNull();
  });

  it.each<[string, unknown, Record<string, unknown>, string]>([
    ['a number', 11, TRAFFIC, 'must be text'],
    ['a link', 'https://www.facebook.com/lf/posts/22', TRAFFIC, SHAPE],
    ['a post id alone', '22', TRAFFIC, SHAPE],
    ['a leading zero', '011_22', TRAFFIC, SHAPE],
    ['21 digits', `${'1'.repeat(21)}_22`, TRAFFIC, SHAPE],
    ['a carousel', '11_22', { ...TRAFFIC, format: 'carousel' }, "can't use a carousel"],
    ['ads beside it', '11_22', { ...TRAFFIC, variants: [{ primaryText: 'P' }] }, "can't use ads of its own"],
    ['a lead form', '11_22', { objective: 'leads', leadFormId: '222' }, "can't use a lead form"],
    ['a call to action', '11_22', { ...TRAFFIC, callToAction: 'SIGN_UP' }, "can't use a call to action"],
    ['a custom conversion', '11_22', { objective: 'conversions', customConversionId: '11' }, "can't use a custom conversion"],
    ['a custom conversion that is not text', '11_22', { ...TRAFFIC, customConversionId: { toString: null } }, "can't use a custom conversion"],
    ['a pixel', '11_22', { objective: 'conversions', pixelId: '111' }, "can't use a pixel"],
    ['value bidding', '11_22', { objective: 'conversions', valueBidding: {} }, "can't use the purchase value switch"],
    ['Advantage+ sales', '11_22', { objective: 'conversions', advantagePlus: true }, "can't use the Advantage+ sales or leads switch"],
    ['dynamic creative', '11_22', { objective: 'conversions', dynamicCreative: true }, "can't use dynamic creative"],
    ['Advantage+ creative', '11_22', { ...TRAFFIC, advantageCreative: true }, "can't use Advantage+ creative"],
    ['manual bidding', '11_22', { ...TRAFFIC, bidding: { strategy: 'manual', bidAmount: 2 } }, "can't use manual bidding"],
    ['conversions', '11_22', { objective: 'conversions' }, OBJECTIVE],
    ['leads', '11_22', { objective: 'leads' }, OBJECTIVE],
  ])('refuses %s', (_name, value, meta, message) => {
    const refusal = metaBoostPostRefusal(value, meta);
    expect(refusal?.field).toBe('metaConfig.boostPost');
    expect(refusal?.message).toContain(message);
  });
});
