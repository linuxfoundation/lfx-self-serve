// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_META_OBJECTIVE, META_MORE_PLACEMENTS, META_PLACEMENTS_WITHOUT_OWN_IMAGE } from '../constants/campaign.constants';
import type { MetaConfigRefusal } from '../interfaces/campaign.interface';
import { foldKey } from './campaign-linkedin-config.utils';
import { metaConfigRecord } from './campaign-meta-ad-options.utils';
import { metaMainPlacements, metaMorePlacementsToSend } from './campaign-meta-more-placements.utils';
import { isHttpsUrl } from './url.utils';

/**
 * A second image a Meta campaign shows in Stories (#7991), one for every image ad, as campaign-service's `CheckStoryImages` has it
 * (lfx-v2-campaign-service#1167). Messages never echo the address.
 */

/** campaign-service's own names for it, on a variant. */
const VARIANT_KEYS = ['storyImageUrl', 'storyImageAssetId'] as const;

/** The objectives Meta lists for ads with an image per placement, as campaign-service's `storyImageObjectives` has them. */
const OBJECTIVES = ['traffic', 'awareness', 'conversions', 'leads'];

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function variantRecords(variants: unknown): (Record<string, unknown> | undefined)[] {
  return Array.isArray(variants) ? (variants as unknown[]).map((variant) => metaConfigRecord(variant)) : [];
}

function isVideo(variant: Record<string, unknown> | undefined): boolean {
  return text(variant?.['videoAssetId']) !== '';
}

/** `variants` with the Stories image on each image ad: a video ad takes none. */
export function metaVariantsWithStoryImage<T>(variants: T, storyImageUrl: string | undefined): T {
  if (storyImageUrl === undefined || !Array.isArray(variants)) return variants;
  return (variants as unknown[]).map((entry) => {
    const variant = metaConfigRecord(entry);
    return variant && !isVideo(variant) ? { ...variant, storyImageUrl } : entry;
  }) as T;
}

/**
 * Why `variants` cannot carry a Stories image themselves, or `null`: it goes in `metaConfig.storyImageUrl`, which the flag and the
 * rules read. In any spelling Go's `encoding/json` reads as one of its keys.
 */
export function metaStoryImageVariantRefusal(variants: unknown): MetaConfigRefusal | null {
  const keys = VARIANT_KEYS.map(foldKey);
  const holds = (variant: Record<string, unknown> | undefined): boolean =>
    Object.entries(variant ?? {}).some(([key, value]) => keys.includes(foldKey(key)) && value !== undefined && value !== null);
  const at = variantRecords(variants).findIndex(holds);
  return at === -1 ? null : { field: `metaConfig.variants[${at}]`, message: 'Send the Stories image as metaConfig.storyImageUrl.' };
}

/**
 * Whether `url` is an address campaign-service hands to Meta: https with a host, and no user name or password in it, not even an empty
 * one. Read from the text too, because Go's `url.Parse` refuses what a browser repairs: a backslash or control character, an
 * escape in the host, and outside the query a `%` that starts no escape.
 */
function isImageAddress(url: string): boolean {
  // eslint-disable-next-line no-control-regex -- matching control characters is the point.
  if (/[\\\u0000-\u001f\u007f]/.test(url) || !/^https:\/\/[^\s/?#@%]+([/?#]\S*)?$/i.test(url) || !isHttpsUrl(url)) return false;
  const [address, ...fragment] = url.split('#');
  return !/%(?![0-9a-f]{2})/i.test([address.split('?')[0], ...fragment].join('#'));
}

/** The first setting that a campaign with a separate Stories image can't have, as what to change, or `null`. */
function settingProblem(meta: Record<string, unknown>): string | null {
  const objective = text(meta['objective']).toLowerCase() || DEFAULT_META_OBJECTIVE;
  const format = text(meta['format']).toLowerCase();
  const rules: readonly [boolean, string][] = [
    [text(meta['boostPost']) !== '' || text(meta['boostInstagramMedia']) !== '', "can't be used when the campaign promotes an existing post"],
    [format !== '' && format !== 'single', 'works on single image ads only, not on a carousel'],
    [text(meta['callPhoneNumber']) !== '', "can't be used on ads that call a phone number"],
    [text(meta['messageApp']) !== '', "can't be used on ads that open a chat"],
    [text(meta['leadFormId']) !== '', "can't be used with a lead form"],
    [meta['dynamicCreative'] === true, "can't be used with dynamic creative"],
    [meta['advantageCreative'] === true, "can't be used with Advantage+ creative"],
    [!OBJECTIVES.includes(objective), "can't be used with this objective"],
    [meta['advantagePlacements'] === true, "can't be used with Advantage+ placements, because the placements must be chosen"],
  ];
  return rules.find(([broken]) => broken)?.[1] ?? null;
}

/** What is wrong with the placements for two images, as a sentence, or `null`: Stories on, one that has no image of its own, then one besides Stories. */
function placementProblem(meta: Record<string, unknown>): string | null {
  const main = metaMainPlacements(meta['placements']);
  if (!main.stories) return 'A Stories image needs the Stories placement. Turn it on, or clear the Stories image.';
  const more = metaMorePlacementsToSend(meta['morePlacements']);
  const without = more.find((placement) => META_PLACEMENTS_WITHOUT_OWN_IMAGE.includes(placement));
  let label = META_MORE_PLACEMENTS.find(({ value }) => value === without)?.label;
  if (main.messengerInbox) label = 'Messenger Inbox';
  if (main.reels) label = 'Reels';
  if (main.audienceNetwork) label = 'Audience Network';
  if (label !== undefined) return `A Stories image can't be used with the ${label} placement. Turn that off, or clear the Stories image.`;
  if (!main.facebookFeed && !main.instagramFeed && more.length === 0) {
    return "A Stories image needs a placement besides Stories. Turn one on, or use this image as the ads' own.";
  }
  return null;
}

/** What is wrong with the ads for a second image, as a sentence, or `null`: one with an image must be there, and each needs its own, another one. */
function variantProblem(url: string, meta: Record<string, unknown>): string | null {
  const images = variantRecords(meta['variants']).filter((variant) => !isVideo(variant));
  if (images.length === 0) return 'A Stories image works on image ads only. Clear it, or add an image ad.';
  if (images.some((variant) => text(variant?.['imageUrl']) === '' && text(variant?.['imageAssetId']) === '')) {
    return 'The ads need an image of their own for the placements besides Stories. Add one, or clear the Stories image.';
  }
  if (images.some((variant) => text(variant?.['imageUrl']) === url)) return "The Stories image is the ads' own image. Use another one, or clear it.";
  return null;
}

/** Why `value` cannot be sent as `metaConfig.storyImageUrl` beside the rest of `meta`, or `null`: the address, a setting, the placements, then the ads. */
export function metaStoryImageRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.storyImageUrl', message });
  if (typeof value !== 'string') return refuse('The Stories image must be text.');
  const url = value.trim();
  if (url === '') return null;
  if (!isImageAddress(url))
    return refuse('The Stories image must be a full https address, with no user name, password or backslash in it, and any % sign written as %25.');
  const setting = settingProblem(meta);
  if (setting !== null) return refuse(`A Stories image ${setting}. Change that, or clear the Stories image.`);
  const problem = placementProblem(meta) ?? variantProblem(url, meta);
  return problem === null ? null : refuse(problem);
}
