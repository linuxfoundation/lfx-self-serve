// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaBoostInstagramRefusal, metaBoostPostChosen, metaBoostPostRefusal } from './campaign-meta-boost.utils';

describe('metaBoostPostChosen (#7981, #7988)', () => {
  it.each([
    ['11_22', '', true],
    ['', '33', true],
    [' ', ' ', false],
  ])('%j and %j: %j', (boostPost, boostInstagramMedia, expected) => {
    expect(metaBoostPostChosen({ boostPost, boostInstagramMedia })).toBe(expected);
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
    ['an Instagram post', '11_22', { ...TRAFFIC, boostInstagramMedia: '33' }, "can't use an existing Instagram post"],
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

describe('metaBoostInstagramRefusal (#7988)', () => {
  const POST = { objective: 'traffic', instagramUserId: '17841400000000000' };
  const SHAPE = 'a number of up to 20 digits';
  const NO_INSTAGRAM = { instagramFeed: false, stories: false, reels: false };

  it.each<[string, unknown, Record<string, unknown>]>([
    ['a padded id on the default placements', ' 33 ', POST],
    ['an id of 20 digits', '3'.repeat(20), POST],
    ['a blank one beside anything', ' ', { objective: 'conversions', variants: [{}], boostPost: '11_22' }],
    ['a blank Facebook post beside it', '33', { ...POST, boostPost: ' ' }],
  ])('takes %s', (_name, value, meta) => {
    expect(metaBoostInstagramRefusal(value, meta)).toBeNull();
  });

  it.each<[string, unknown, Record<string, unknown>, string]>([
    ['a number', 33, POST, 'must be text'],
    ['a link', 'https://www.instagram.com/p/abc/', POST, SHAPE],
    ['a Page post id', '11_22', POST, SHAPE],
    ['21 digits', '3'.repeat(21), POST, SHAPE],
    ['a Facebook post beside it', '33', { ...POST, boostPost: '11_22' }, "existing Instagram post can't use an existing Facebook post"],
    ['ads beside it', '33', { ...POST, variants: [{ primaryText: 'P' }] }, "can't use ads of its own"],
    ['conversions', '33', { ...POST, objective: 'conversions' }, 'needs the Awareness, Engagement or Traffic objective'],
    ['no placement on Instagram, before the account', '33', { objective: 'traffic', placements: NO_INSTAGRAM }, 'needs a placement on Instagram'],
    ['no Instagram account', '33', { objective: 'traffic', instagramUserId: ' ' }, "needs the campaign's Instagram account ID"],
  ])('refuses %s', (_name, value, meta, message) => {
    const refusal = metaBoostInstagramRefusal(value, meta);
    expect(refusal?.field).toBe('metaConfig.boostInstagramMedia');
    expect(refusal?.message).toContain(message);
  });
});
