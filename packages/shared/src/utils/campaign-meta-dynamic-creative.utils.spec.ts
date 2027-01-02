// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaDynamicCreativeFromVariants, metaDynamicCreativeRefusal } from './campaign-meta-dynamic-creative.utils';

const IMAGE = { imageAssetId: 'a-1' };
const variant = (n: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ primaryText: `P${n}`, headline: `H${n}`, ...IMAGE, ...extra });
const many = (count: number, extra: (n: number) => Record<string, unknown> = () => ({})) => Array.from({ length: count }, (_, n) => variant(n, extra(n)));

describe('metaDynamicCreativeFromVariants (#7980)', () => {
  it('gathers each distinct image and text once, trimmed and in order, dropping blanks', () => {
    const variants = [
      variant(1, { description: ' D1 ' }),
      variant(2, { primaryText: ' P1 ', description: ' ' }),
      variant(3, { imageAssetId: undefined, imageUrl: 'https://cdn.example/b.png', headline: '' }),
    ];
    expect(metaDynamicCreativeFromVariants(variants)).toEqual({
      images: [{ imageAssetId: 'a-1' }, { imageUrl: 'https://cdn.example/b.png' }],
      primaryTexts: ['P1', 'P3'],
      headlines: ['H1', 'H2'],
      descriptions: ['D1'],
    });
  });

  it('trims as campaign-service does: U+0085 goes, U+FEFF stays', () => {
    const variants = [variant(1, { description: '\u0085' }), variant(2, { primaryText: '\u0085P1', headline: '\uFEFFH1' })];
    expect(metaDynamicCreativeFromVariants(variants)).toEqual({ images: [IMAGE], primaryTexts: ['P1'], headlines: ['H1', '\uFEFFH1'] });
  });

  it('leaves descriptions out when none has one, and reads nothing from what is not a list', () => {
    expect(metaDynamicCreativeFromVariants([variant(1)])).toEqual({ images: [IMAGE], primaryTexts: ['P1'], headlines: ['H1'] });
    expect(metaDynamicCreativeFromVariants('P1')).toEqual({ images: [], primaryTexts: [], headlines: [] });
  });
});

describe('metaDynamicCreativeRefusal (#7980)', () => {
  it.each(['Description', 'HEADLINE', 'imageURL'])('refuses a variant key spelled %s, which the pool would drop', (key) => {
    const refusal = metaDynamicCreativeRefusal({ objective: 'conversions', variants: [variant(1), variant(2, { [key]: 'x' })] });
    expect(refusal?.field).toBe('metaConfig.variants');
    expect(refusal?.message).toContain('under exactly that name');
  });

  it.each<[string, unknown, string]>([
    ['a headline that is a list', variant(2, { headline: ['H2'] }), "Send each variant's headline as text."],
    ['a description that is a number', variant(2, { description: 5 }), "Send each variant's description as text."],
    ['an image id that is false', variant(2, { imageAssetId: false }), "Send each variant's imageAssetId as text."],
    ['a video id that is an object', variant(2, { videoAssetId: { id: 'v-1' } }), "Send each variant's videoAssetId as text."],
    ['a variant that is text', 'H2', 'Send each variant as an object.'],
    ['a variant that is null', null, 'Send each variant as an object.'],
  ])('refuses %s, which the pool would drop', (_name, second, message) => {
    expect(metaDynamicCreativeRefusal({ objective: 'conversions', variants: [variant(1), second] })).toEqual({ field: 'metaConfig.variants', message });
  });

  const META = { objective: 'conversions', variants: many(5) };
  const LEADS = { ...META, objective: ' Leads ', customConversionId: '11' };

  it.each<[string, Record<string, unknown>]>([
    ['conversions with five variants sharing an image', META],
    ['leads with a custom conversion', LEADS],
    ['leads with a conversion event', { ...META, objective: 'leads', conversionEvent: 'LEAD' }],
    [
      'a single format, the website goal and Advantage+ creative off',
      { ...META, format: 'single', optimizationGoal: 'offsite_conversions', advantageCreative: false },
    ],
    ['six variants of five different texts', { ...META, variants: [...many(5), variant(0)] }],
    ['a null description, the same as none', { ...META, variants: [variant(1, { description: null })] }],
    ['ten images', { ...META, variants: many(10, (n) => ({ primaryText: 'P', headline: 'H', imageAssetId: `a-${n}` })) }],
    ['the longest texts, counted in characters', { ...META, variants: [variant(1, { primaryText: '🎉'.repeat(1024), headline: '🎉'.repeat(255) })] }],
  ])('takes %s', (_name, meta) => {
    expect(metaDynamicCreativeRefusal(meta)).toBeNull();
  });

  it.each<[string, Record<string, unknown>, string]>([
    ['another objective', { ...META, objective: 'traffic' }, 'needs the Conversions objective, or Leads with a conversion event or a custom conversion'],
    ['no objective, which runs as traffic', { variants: many(1) }, 'needs the Conversions objective'],
    ['a lead form', { ...META, objective: 'leads', leadFormId: '222' }, 'needs a conversion event or a custom conversion instead of a lead form'],
    ['leads alone', { ...META, objective: 'leads' }, 'needs a conversion event or a custom conversion for Leads'],
    ['a carousel', { ...META, format: 'carousel' }, 'needs the single image format'],
    ['Advantage+ creative', { ...META, advantageCreative: true }, 'needs Advantage+ creative off'],
    ['value bidding', { ...META, valueBidding: {} }, 'needs the purchase value switch off'],
    ['another optimization goal', { ...META, optimizationGoal: 'LINK_CLICKS' }, 'needs no other optimization goal'],
    ['a video', { ...META, variants: [variant(1), variant(2, { imageAssetId: undefined, videoAssetId: 'v-1' })] }, 'needs ads without a video'],
    ['no image', { ...META, variants: [variant(1, { imageAssetId: undefined })] }, 'needs an image'],
    ['eleven images', { ...META, variants: many(11, (n) => ({ imageAssetId: `a-${n}` })) }, 'at most 10 images'],
    ['no primary text', { ...META, variants: [variant(1, { primaryText: ' ' })] }, 'needs a primary text'],
    ['no headline', { ...META, variants: [variant(1, { headline: '' })] }, 'needs a headline'],
    ['a headline of only U+0085', { ...META, variants: [variant(1, { headline: '\u0085' })] }, 'needs a headline'],
    ['six primary texts', { ...META, variants: many(6) }, 'at most 5 different primary texts, and these ads have 6'],
    [
      'six descriptions',
      { ...META, variants: many(6, (n) => ({ primaryText: 'P', headline: 'H', description: `D${n}` })) },
      'at most 5 different descriptions',
    ],
    ['a long primary text', { ...META, variants: [variant(1, { primaryText: 'x'.repeat(1025) })] }, 'a primary text can be at most 1024 characters'],
    ['a long headline', { ...META, variants: [variant(1, { headline: 'x'.repeat(256) })] }, 'a headline can be at most 255 characters'],
    ['a long description', { ...META, variants: [variant(1, { description: 'x'.repeat(256) })] }, 'a description can be at most 255 characters'],
  ])('refuses %s', (_name, meta, message) => {
    const refusal = metaDynamicCreativeRefusal(meta);
    expect(refusal?.field).toBe('metaConfig.dynamicCreative');
    expect(refusal?.message).toContain(message);
  });
});
