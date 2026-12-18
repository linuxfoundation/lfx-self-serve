// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { GoogleCreativeCropTarget } from '../interfaces/campaign.interface';
import { googleCreativeImageRatioLabel } from './campaign-google-creative.utils';
import {
  googleCreativeCenteredCrop,
  googleCreativeCropPlan,
  googleCreativeCropTargets,
  googleCreativeShapeCroppable,
} from './campaign-google-image-crop.utils';

const LANDSCAPE = { ratioW: 191, ratioH: 100, minWidth: 600, minHeight: 314 };
const SQUARE = { ratioW: 1, ratioH: 1, minWidth: 300, minHeight: 300 };
const PORTRAIT = { ratioW: 4, ratioH: 5, minWidth: 480, minHeight: 600 };
const VERTICAL = { ratioW: 9, ratioH: 16, minWidth: 600, minHeight: 1067 };
const SQUARE_LOGO = { ratioW: 1, ratioH: 1, minWidth: 128, minHeight: 128 };
const WIDE_LOGO = { ratioW: 4, ratioH: 1, minWidth: 512, minHeight: 128 };

const T = (key: string, shape: GoogleCreativeCropTarget['shape']): GoogleCreativeCropTarget => ({ key, label: key, shape });
const DG_TARGETS = [T('dg.marketingImages', LANDSCAPE), T('dg.squareMarketingImages', SQUARE), T('dg.portraitImages', PORTRAIT)];

describe('googleCreativeCenteredCrop', () => {
  it.each([
    ['16:9 to 1.91:1 keeps the width, trims top and bottom', { width: 1920, height: 1080 }, LANDSCAPE, { x: 0, y: 37, width: 1920, height: 1005 }],
    ['16:9 to 1:1 keeps the height, trims the sides', { width: 1920, height: 1080 }, SQUARE, { x: 420, y: 0, width: 1080, height: 1080 }],
    ['16:9 to 4:5 keeps the height', { width: 1920, height: 1080 }, PORTRAIT, { x: 528, y: 0, width: 864, height: 1080 }],
    ['portrait 3:4 to 1.91:1 keeps the width', { width: 1200, height: 1600 }, LANDSCAPE, { x: 0, y: 486, width: 1200, height: 628 }],
    ['an exact fit is the whole image', { width: 1200, height: 1200 }, SQUARE, { x: 0, y: 0, width: 1200, height: 1200 }],
    ['exactly the minimum, rounded rather than floored', { width: 800, height: 314 }, LANDSCAPE, { x: 100, y: 0, width: 600, height: 314 }],
    ['odd pixel at the far edge', { width: 800, height: 315 }, LANDSCAPE, { x: 99, y: 0, width: 602, height: 315 }],
  ])('%s', (_name, source, shape, rect) => {
    expect(googleCreativeCenteredCrop(source, shape)).toEqual(rect);
  });

  it.each([
    ['too short for 1.91:1', { width: 2000, height: 300 }, LANDSCAPE],
    ['a pixel under 1.91:1', { width: 800, height: 313 }, LANDSCAPE],
    ['too small for 1:1', { width: 500, height: 280 }, SQUARE],
    ['too narrow for 4:5', { width: 470, height: 2000 }, PORTRAIT],
    ['a zero side', { width: 0, height: 1000 }, SQUARE],
  ])('refuses a source %s', (_name, source, shape) => {
    expect(googleCreativeCenteredCrop(source, shape)).toBeNull();
  });

  it('keeps every crop of a range of sources inside the source and within Google’s 1% ratio tolerance', () => {
    for (const shape of [LANDSCAPE, SQUARE, PORTRAIT]) {
      for (const [width, height] of [
        [1920, 1080],
        [1081, 1919],
        [3001, 2003],
        [640, 640],
      ]) {
        const rect = googleCreativeCenteredCrop({ width, height }, shape);
        if (!rect) continue;
        expect(rect.x + rect.width).toBeLessThanOrEqual(width);
        expect(rect.y + rect.height).toBeLessThanOrEqual(height);
        const want = shape.ratioW / shape.ratioH;
        expect(Math.abs(rect.width / rect.height - want) / want).toBeLessThanOrEqual(0.01);
      }
    }
  });
});

describe('googleCreativeShapeCroppable', () => {
  it.each([
    [LANDSCAPE, true],
    [SQUARE, true],
    [PORTRAIT, true],
    [SQUARE_LOGO, true],
    [VERTICAL, false],
    [WIDE_LOGO, false],
  ])('%o → %s', (shape, croppable) => {
    expect(googleCreativeShapeCroppable(shape)).toBe(croppable);
  });

  it('labels 191:100 as 1.91:1', () => {
    expect(googleCreativeImageRatioLabel(LANDSCAPE)).toBe('1.91:1');
    expect(googleCreativeImageRatioLabel(PORTRAIT)).toBe('4:5');
  });
});

describe('googleCreativeCropTargets', () => {
  const slots = [
    { ...T('dg.marketingImages', LANDSCAPE), canAdd: true },
    { ...T('dg.squareMarketingImages', SQUARE), canAdd: true },
    { ...T('dg.portraitImages', PORTRAIT), canAdd: false },
    { ...T('dg.tallPortraitImages', VERTICAL), canAdd: true },
    { ...T('dg.logoImages', SQUARE_LOGO), canAdd: true },
  ];

  it('offers the chosen slot first, then the channel’s other open ad image slots on a croppable ratio', () => {
    expect(googleCreativeCropTargets('dg.squareMarketingImages', slots).map((t) => t.key)).toEqual(['dg.squareMarketingImages', 'dg.marketingImages']);
  });

  it('crops a logo only into a logo slot', () => {
    expect(googleCreativeCropTargets('dg.logoImages', slots).map((t) => t.key)).toEqual(['dg.logoImages']);
  });

  it('offers nothing from a slot of another ratio when every croppable slot is full', () => {
    const full = slots.map((slot) => ({ ...slot, canAdd: slot.key === 'dg.tallPortraitImages' }));
    expect(googleCreativeCropTargets('dg.tallPortraitImages', full)).toEqual([]);
  });
});

describe('googleCreativeCropPlan', () => {
  it('uploads a file that already fits as it is', () => {
    expect(googleCreativeCropPlan({ width: 1200, height: 628 }, LANDSCAPE, DG_TARGETS)).toEqual({ kind: 'fits' });
  });

  it('offers a centred crop into each target a 1920x1080 image is large enough for', () => {
    const plan = googleCreativeCropPlan({ width: 1920, height: 1080 }, LANDSCAPE, DG_TARGETS);
    expect(plan.kind).toBe('crop');
    if (plan.kind !== 'crop') return;
    expect(plan.options.map((o) => [o.target.key, o.ratio, `${o.rect.width}x${o.rect.height}`])).toEqual([
      ['dg.marketingImages', '1.91:1', '1920x1005'],
      ['dg.squareMarketingImages', '1:1', '1080x1080'],
      ['dg.portraitImages', '4:5', '864x1080'],
    ]);
  });

  it('leaves out a target the source is too small for', () => {
    const plan = googleCreativeCropPlan({ width: 640, height: 400 }, LANDSCAPE, DG_TARGETS);
    expect(plan.kind === 'crop' && plan.options.map((o) => o.ratio)).toEqual(['1.91:1', '1:1']);
  });

  it('refuses a source too small for every target, naming each minimum', () => {
    expect(googleCreativeCropPlan({ width: 400, height: 250 }, LANDSCAPE, DG_TARGETS)).toEqual({
      kind: 'tooSmall',
      message:
        'This image is 400x250 px, too small to crop for Google: 1.91:1 needs at least 600x314 px, 1:1 needs at least 300x300 px, 4:5 needs at least 480x600 px. Choose a larger image.',
    });
  });

  it('refuses a misfit plainly where no crop is offered', () => {
    expect(googleCreativeCropPlan({ width: 1920, height: 1080 }, VERTICAL, [])).toEqual({
      kind: 'tooSmall',
      message: 'This image is 1920x1080 px, which is not the 9:16 shape this field takes. Choose an image of that shape, at least 600x1067 px.',
    });
  });
});
