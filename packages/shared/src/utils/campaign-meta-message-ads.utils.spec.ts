// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaMessageAppChoices, metaMessageAppRefusal, metaMessageAppToSend } from './campaign-meta-message-ads.utils';

describe('metaMessageAppChoices (#7982)', () => {
  it.each([
    ['both where the account field shows', '', true, ['messenger', 'instagram']],
    ['Messenger alone where it is hidden', '', false, ['messenger']],
    ['a held Instagram too, so it can be changed', 'instagram', false, ['messenger', 'instagram']],
  ] as const)('offers %s', (_name, chosen, shown, values) => {
    expect(metaMessageAppChoices(chosen, shown).map((app) => app.value)).toEqual(values);
  });

  it('marks a held Instagram that cannot be sent', () => {
    expect(metaMessageAppChoices('instagram', false)[1]?.label).toContain('not available');
    expect(metaMessageAppChoices('instagram', true)[1]?.label).not.toContain('not available');
  });
});

describe('metaMessageAppToSend (#7982)', () => {
  it.each([
    [' Messenger ', 'messenger'],
    ['INSTAGRAM', 'instagram'],
    ['whatsapp', null],
    ['', null],
    [7, null],
    [null, null],
  ])('%j: %j', (value, expected) => {
    expect(metaMessageAppToSend(value)).toBe(expected);
  });
});

describe('metaMessageAppRefusal (#7982)', () => {
  const ENGAGEMENT = { objective: ' Engagement ' };
  const INSTAGRAM = { ...ENGAGEMENT, instagramUserId: '17841400000000000', variants: [{ imageUrl: 'https://cdn.example/a.png' }, { videoAssetId: 'v-1' }] };
  const OFF_INSTAGRAM = { instagramFeed: false, stories: false, reels: false };

  it.each<[string, unknown, Record<string, unknown>]>([
    ['Messenger with nothing else', 'messenger', ENGAGEMENT],
    ['Messenger for ads without media or a placement on Instagram', 'messenger', { ...ENGAGEMENT, variants: [{}], placements: { instagramFeed: false } }],
    ['Instagram on the default placements', 'instagram', INSTAGRAM],
    ['Instagram on Stories only', 'instagram', { ...INSTAGRAM, placements: { instagramFeed: false, stories: true } }],
    ['Instagram on Instagram search alone', 'instagram', { ...INSTAGRAM, placements: OFF_INSTAGRAM, morePlacements: ['instagramSearch'] }],
    ['Instagram on a null placement, read as its default', 'instagram', { ...INSTAGRAM, placements: { instagramFeed: null } }],
    ['a blank one beside anything', ' ', { objective: 'traffic', callToAction: 'SIGN_UP' }],
    ['empty neighbours', 'messenger', { ...ENGAGEMENT, format: 'single', callToAction: ' ', boostPost: null, dynamicCreative: false }],
  ])('takes %s', (_name, value, meta) => {
    expect(metaMessageAppRefusal(value, meta)).toBeNull();
  });

  it.each<[string, unknown, Record<string, unknown>, string]>([
    ['an unknown app', 'whatsapp', ENGAGEMENT, 'must be messenger or instagram'],
    ['a number', 7, ENGAGEMENT, 'must be messenger or instagram'],
    ['a promoted post', 'messenger', { ...ENGAGEMENT, boostPost: '11_22' }, "can't use an existing Facebook post"],
    ['a promoted Instagram post', 'messenger', { ...ENGAGEMENT, boostInstagramMedia: '33' }, "can't use an existing Instagram post"],
    ['a carousel', 'messenger', { ...ENGAGEMENT, format: 'carousel' }, "can't use a carousel"],
    ['a call to action', 'messenger', { ...ENGAGEMENT, callToAction: 'SIGN_UP' }, "can't use a call to action"],
    ['a lead form', 'messenger', { objective: 'leads', leadFormId: '222' }, "can't use a lead form"],
    ['a lead form that is not text', 'messenger', { objective: 'leads', leadFormId: { toString: null } }, "can't use a lead form"],
    ['a custom conversion', 'messenger', { objective: 'conversions', customConversionId: '11' }, "can't use a custom conversion"],
    ['value bidding', 'messenger', { objective: 'conversions', valueBidding: {} }, "can't use the purchase value switch"],
    ['Advantage+ sales', 'messenger', { objective: 'conversions', advantagePlus: true }, "can't use the Advantage+ sales or leads switch"],
    ['dynamic creative', 'messenger', { objective: 'conversions', dynamicCreative: true }, "can't use dynamic creative"],
    ['another objective', 'messenger', { objective: 'traffic' }, 'need the Engagement objective'],
    ['no objective, which runs as traffic', 'messenger', {}, 'need the Engagement objective'],
    ['Instagram without an account', 'instagram', { ...INSTAGRAM, instagramUserId: ' ' }, "need the campaign's Instagram account ID"],
    ['Instagram without a placement there', 'instagram', { ...INSTAGRAM, placements: { instagramFeed: false } }, 'need a placement on Instagram'],
    [
      'Instagram without a placement there, so without the account',
      'instagram',
      { ...ENGAGEMENT, placements: { instagramFeed: false } },
      'need a placement on Instagram',
    ],
    [
      'Instagram on Instagram search alone without an account',
      'instagram',
      { ...INSTAGRAM, instagramUserId: '', placements: OFF_INSTAGRAM, morePlacements: ['instagramSearch'] },
      "need the campaign's Instagram account ID",
    ],
    ['Instagram with an ad without media', 'instagram', { ...INSTAGRAM, variants: [...INSTAGRAM.variants, {}] }, 'need an image or a video in every ad'],
  ])('refuses %s', (_name, value, meta, message) => {
    const refusal = metaMessageAppRefusal(value, meta);
    expect(refusal?.field).toBe('metaConfig.messageApp');
    expect(refusal?.message).toContain(message);
  });
});
