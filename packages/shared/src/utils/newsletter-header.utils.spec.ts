// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { NewsletterHeaderImageChoice } from '../interfaces';
import { newsletterHeaderStagingConfig } from './newsletter-header.utils';

const choice = (partial: Partial<NewsletterHeaderImageChoice>): NewsletterHeaderImageChoice => ({
  mode: 'keep',
  assetId: '',
  imageUrl: '',
  alt: '',
  link: '',
  ready: true,
  previewUrl: '',
  previewName: '',
  ...partial,
});

describe('newsletterHeaderStagingConfig', () => {
  it.each([
    ['keep sends nothing, so the previous header stays', choice({ mode: 'keep' }), {}],
    [
      'an upload names the stored asset with its link and alt text',
      choice({ mode: 'upload', assetId: 'asset-1', alt: 'Acme', link: 'https://acme.example/', ready: true }),
      { heroAssetId: 'asset-1', heroLinkUrl: 'https://acme.example/', heroImageAlt: 'Acme' },
    ],
    [
      'a link names the image URL',
      choice({ mode: 'link', imageUrl: 'https://drive.google.com/uc?export=download&id=1aB_cD-eF9gH0iJkLmNoPqRsTuVwXyZ', ready: true }),
      { heroImageUrl: 'https://drive.google.com/uc?export=download&id=1aB_cD-eF9gH0iJkLmNoPqRsTuVwXyZ' },
    ],
    [
      "an empty link or alt text is left out, so the previous issue's is kept rather than blanked",
      choice({ mode: 'upload', assetId: 'asset-1', ready: true }),
      { heroAssetId: 'asset-1' },
    ],
    ['an upload that has not answered yet sends nothing', choice({ mode: 'upload', assetId: '', alt: 'x', ready: false }), {}],
    ['a link that is not usable sends nothing', choice({ mode: 'link', imageUrl: '', link: 'https://acme.example/', ready: false }), {}],
  ])('%s', (_label, input, expected) => {
    expect(newsletterHeaderStagingConfig(input)).toEqual(expected);
  });
});
