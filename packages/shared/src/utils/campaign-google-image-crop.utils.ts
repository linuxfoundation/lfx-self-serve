// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  GoogleCreativeCropOption,
  GoogleCreativeCropPlan,
  GoogleCreativeCropRect,
  GoogleCreativeCropTarget,
  GoogleCreativeImageShape,
} from '../interfaces/campaign.interface';
import { googleUploadRoleForSlot } from './campaign-creative-asset-role.utils';
import { googleCreativeImageFit, googleCreativeImageRatioLabel } from './campaign-google-creative.utils';

/**
 * The ratios an upload may be cropped to (#7459): Google's three photo shapes, 1.91:1, 1:1 and 4:5,
 * as campaign-service states them (`demandGenImageSlots`, `performanceMaxImageSlots`,
 * `displayImageSlots`). The 9:16 portrait and 4:1 logo slots take only an image made for them, so
 * no crop is offered into those.
 */
const GOOGLE_CROPPABLE_RATIOS: readonly (readonly [number, number])[] = [
  [191, 100],
  [1, 1],
  [4, 5],
];

/** Whether a Google slot's shape is one an upload may be cropped to. */
export function googleCreativeShapeCroppable(shape: GoogleCreativeImageShape): boolean {
  return GOOGLE_CROPPABLE_RATIOS.some(([w, h]) => shape.ratioW === w && shape.ratioH === h);
}

/**
 * The largest rectangle of the slot's ratio that fits the source, centred, in whole pixels — or
 * `null` when that rectangle is below the slot's minimum size, so no crop of this source fits it.
 *
 * Floors each side, so the rectangle never leaves the source, and centres it with the odd pixel
 * left at the far edge. A floored side moves the ratio by under one pixel, which at Google's
 * smallest slot (314 px) is well inside `GOOGLE_CREATIVE_IMAGE_RATIO_TOLERANCE`.
 */
export function googleCreativeCenteredCrop(source: { width: number; height: number }, shape: GoogleCreativeImageShape): GoogleCreativeCropRect | null {
  if (!(source.width > 0) || !(source.height > 0)) return null;
  const ratio = shape.ratioW / shape.ratioH;
  const width = source.width / source.height > ratio ? Math.floor(source.height * ratio) : source.width;
  const height = source.width / source.height > ratio ? source.height : Math.floor(source.width / ratio);
  if (width < shape.minWidth || height < shape.minHeight) return null;
  return { x: Math.floor((source.width - width) / 2), y: Math.floor((source.height - height) / 2), width, height };
}

/**
 * The slots a file chosen for `slotKey` may be cropped into: the channel's slots on a croppable
 * ratio that store the same kind of image (a logo field crops only into a logo field, an ad image
 * field only into an ad image field, `googleUploadRoleForSlot`) and that still have room. The slot
 * the file was chosen for comes first, then the rest in the order given.
 *
 * `slots` is one channel's image slots, as the Implement tab renders them, each with `canAdd`.
 */
export function googleCreativeCropTargets(slotKey: string, slots: readonly (GoogleCreativeCropTarget & { canAdd: boolean })[]): GoogleCreativeCropTarget[] {
  const role = googleUploadRoleForSlot(slotKey);
  return slots
    .filter((slot) => slot.canAdd && googleCreativeShapeCroppable(slot.shape) && googleUploadRoleForSlot(slot.key) === role)
    .sort((a, b) => Number(b.key === slotKey) - Number(a.key === slotKey))
    .map(({ key, label, shape }) => ({ key, label, shape }));
}

/**
 * What to do with a file of `source` pixels chosen for a slot of `slotShape` (#7459).
 *
 * `fits` when it already meets the slot's shape and size, so it goes up as it is. Otherwise `crop`,
 * with one centred crop per target the source is large enough for, or `tooSmall` with a message
 * naming each target's minimum when it is large enough for none. A slot with no croppable target
 * (a 9:16 or 4:1 slot, or a full channel) gets `tooSmall` too, worded as a plain misfit.
 */
export function googleCreativeCropPlan(
  source: { width: number; height: number },
  slotShape: GoogleCreativeImageShape,
  targets: readonly GoogleCreativeCropTarget[]
): GoogleCreativeCropPlan {
  if (googleCreativeImageFit(source, slotShape) === 'fits') return { kind: 'fits' };
  const options: GoogleCreativeCropOption[] = [];
  for (const target of targets) {
    const rect = googleCreativeCenteredCrop(source, target.shape);
    if (rect) options.push({ target, rect, ratio: googleCreativeImageRatioLabel(target.shape) });
  }
  if (options.length > 0) return { kind: 'crop', options };
  const size = `${source.width}x${source.height} px`;
  if (targets.length === 0) {
    return {
      kind: 'tooSmall',
      message: `This image is ${size}, which is not the ${googleCreativeImageRatioLabel(slotShape)} shape this field takes. Choose an image of that shape, at least ${slotShape.minWidth}x${slotShape.minHeight} px.`,
    };
  }
  const needs = targets.map((target) => `${googleCreativeImageRatioLabel(target.shape)} needs at least ${target.shape.minWidth}x${target.shape.minHeight} px`);
  return {
    kind: 'tooSmall',
    message: `This image is ${size}, too small to crop for Google: ${[...new Set(needs)].join(', ')}. Choose a larger image.`,
  };
}
