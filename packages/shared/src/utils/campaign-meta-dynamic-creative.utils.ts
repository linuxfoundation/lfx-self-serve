// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  META_DYNAMIC_CREATIVE_MAX_HEADLINE_CHARS,
  META_DYNAMIC_CREATIVE_MAX_IMAGES,
  META_DYNAMIC_CREATIVE_MAX_PRIMARY_TEXT_CHARS,
  META_DYNAMIC_CREATIVE_MAX_TEXTS,
} from '../constants/campaign.constants';
import type { MetaConfigRefusal, MetaDynamicCreative } from '../interfaces/campaign.interface';
import { foldKey } from './campaign-linkedin-config.utils';
import { goTrimSpace } from './campaign-linkedin.utils';
import { metaConfigRecord } from './campaign-meta-ad-options.utils';

/**
 * Meta dynamic creative (#7980): one ad that Meta mixes from the images and texts of the variants. The rules are
 * campaign-service's `NormalizeDynamicCreative` (lfx-v2-campaign-service#1154).
 */

/** The variant keys read here. The pool is built from their exact spelling, so another one would be dropped without a word. */
const VARIANT_KEYS = ['imageAssetId', 'imageUrl', 'videoAssetId', 'primaryText', 'headline', 'description'];

/** The first of {@link VARIANT_KEYS} a variant sends under another spelling, or `null`. */
function variantKeyVariant(variants: unknown): string | null {
  for (const key of variantRecords(variants).flatMap((variant) => Object.keys(variant))) {
    const known = VARIANT_KEYS.find((k) => k !== key && foldKey(k) === foldKey(key));
    if (known) return known;
  }
  return null;
}

/** Why the variants' values cannot be read into the pool, or `null`: one that is not text, or a variant that is no object, would be left out without a word. */
function variantValueProblem(variants: unknown): string | null {
  if (Array.isArray(variants) && (variants as unknown[]).some((variant) => metaConfigRecord(variant) === undefined)) return 'Send each variant as an object.';
  const key = VARIANT_KEYS.find((k) => variantRecords(variants).some((variant) => typeof (variant[k] ?? '') !== 'string'));
  return key === undefined ? null : `Send each variant's ${key} as text.`;
}

/** `value` trimmed as campaign-service trims it, when it is text, else blank. */
function trimmed(value: unknown): string {
  return typeof value === 'string' ? goTrimSpace(value) : '';
}

/** The distinct non-blank values of `key` across the variants, trimmed, in order: campaign-service refuses a blank or repeated one. */
function distinct(variants: readonly Record<string, unknown>[], key: string): string[] {
  return [...new Set(variants.map((variant) => trimmed(variant[key])).filter((text) => text !== ''))];
}

function variantRecords(variants: unknown): Record<string, unknown>[] {
  return Array.isArray(variants) ? (variants as unknown[]).map((variant) => metaConfigRecord(variant) ?? {}) : [];
}

/** campaign-service's `dynamicCreative` for these variants: each distinct image and text once, and no `descriptions` when none has one. */
export function metaDynamicCreativeFromVariants(variants: unknown): MetaDynamicCreative {
  const records = variantRecords(variants);
  const descriptions = distinct(records, 'description');
  return {
    images: [
      ...distinct(records, 'imageAssetId').map((imageAssetId) => ({ imageAssetId })),
      ...distinct(records, 'imageUrl').map((imageUrl) => ({ imageUrl })),
    ],
    primaryTexts: distinct(records, 'primaryText'),
    headlines: distinct(records, 'headline'),
    ...(descriptions.length > 0 ? { descriptions } : {}),
  };
}

/** The first setting beside dynamic creative that campaign-service refuses, as what is needed instead, or `null`. */
function dynamicCreativeNeed(meta: Record<string, unknown>): string | null {
  const objective = trimmed(meta['objective']).toLowerCase();
  const format = trimmed(meta['format']).toLowerCase();
  const goal = trimmed(meta['optimizationGoal']).toUpperCase();
  if (objective !== 'conversions' && objective !== 'leads') return 'the Conversions objective, or Leads with a conversion event or a custom conversion';
  if (trimmed(meta['leadFormId']) !== '') return 'a conversion event or a custom conversion instead of a lead form';
  if (objective === 'leads' && trimmed(meta['customConversionId']) === '' && trimmed(meta['conversionEvent']) === '') {
    return 'a conversion event or a custom conversion for Leads';
  }
  if (format !== '' && format !== 'single') return 'the single image format';
  if (meta['advantageCreative'] === true) return 'Advantage+ creative off';
  if (meta['valueBidding'] !== undefined && meta['valueBidding'] !== null) return 'the purchase value switch off';
  if (goal !== '' && goal !== 'OFFSITE_CONVERSIONS') return 'no other optimization goal';
  if (variantRecords(meta['variants']).some((variant) => trimmed(variant['videoAssetId']) !== '')) return 'ads without a video';
  return null;
}

/** What the variants lack or have too much of for one dynamic creative, as a sentence, or `null`. */
function dynamicCreativeAssetsRefusal(creative: MetaDynamicCreative): string | null {
  if (creative.images.length === 0) return 'Dynamic creative needs an image. Add one, or turn dynamic creative off.';
  if (creative.images.length > META_DYNAMIC_CREATIVE_MAX_IMAGES) return `Dynamic creative takes at most ${META_DYNAMIC_CREATIVE_MAX_IMAGES} images.`;
  const lists: readonly { name: string; texts: readonly string[]; required: boolean; max: number }[] = [
    { name: 'primary text', texts: creative.primaryTexts, required: true, max: META_DYNAMIC_CREATIVE_MAX_PRIMARY_TEXT_CHARS },
    { name: 'headline', texts: creative.headlines, required: true, max: META_DYNAMIC_CREATIVE_MAX_HEADLINE_CHARS },
    { name: 'description', texts: creative.descriptions ?? [], required: false, max: META_DYNAMIC_CREATIVE_MAX_HEADLINE_CHARS },
  ];
  for (const { name, texts, required, max } of lists) {
    if (required && texts.length === 0) return `Dynamic creative needs a ${name}.`;
    if (texts.length > META_DYNAMIC_CREATIVE_MAX_TEXTS) {
      return `Dynamic creative takes at most ${META_DYNAMIC_CREATIVE_MAX_TEXTS} different ${name}s, and these ads have ${texts.length}.`;
    }
    // Characters, as campaign-service counts them, not UTF-16 units.
    if (texts.some((text) => [...text].length > max)) return `With dynamic creative, a ${name} can be at most ${max} characters.`;
  }
  return null;
}

/** Why `meta` cannot be sent as one dynamic creative, or `null`: a setting beside it, a variant key under another spelling, a variant value that is not text, or what its variants hold. */
export function metaDynamicCreativeRefusal(meta: Record<string, unknown>): MetaConfigRefusal | null {
  const need = dynamicCreativeNeed(meta);
  if (need !== null) {
    return { field: 'metaConfig.dynamicCreative', message: `Dynamic creative needs ${need}. Change that, or turn dynamic creative off.` };
  }
  const misspelled = variantKeyVariant(meta['variants']);
  if (misspelled !== null) return { field: 'metaConfig.variants', message: `Send each variant's ${misspelled} under exactly that name.` };
  const unreadable = variantValueProblem(meta['variants']);
  if (unreadable !== null) return { field: 'metaConfig.variants', message: unreadable };
  const message = dynamicCreativeAssetsRefusal(metaDynamicCreativeFromVariants(meta['variants']));
  return message === null ? null : { field: 'metaConfig.dynamicCreative', message };
}
