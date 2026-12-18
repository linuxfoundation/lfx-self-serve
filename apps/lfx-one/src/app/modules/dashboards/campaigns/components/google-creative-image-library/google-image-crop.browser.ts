// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { InjectionToken } from '@angular/core';
import type { GoogleCreativeCropRect } from '@lfx-one/shared/interfaces';

/**
 * The browser half of the Google image crop (#7459): decode a chosen file, draw a rectangle of it
 * onto a canvas, and encode that canvas. Kept apart from the component so its spec can stand these
 * in for jsdom, which has neither `createImageBitmap` nor a drawing canvas, through
 * {@link GOOGLE_IMAGE_CROP_CANVAS}. Only ever called from a file pick, so never on the server.
 */

/**
 * Decode `file`, or `null` when this browser cannot. `none` gives the ENCODED frame, the size
 * campaign-service's header check reads; `from-image` applies a JPEG's EXIF rotation, so what is
 * drawn from it is what the operator sees (the encoded crop carries no EXIF).
 */
export async function decodeImage(file: Blob, orientation: 'none' | 'from-image'): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    return await createImageBitmap(file, { imageOrientation: orientation });
  } catch {
    return null;
  }
}

/** A canvas holding `rect` of `bitmap`, scaled down so its longer side is at most `maxEdge` (no scaling when omitted). */
export function drawCrop(doc: Document, bitmap: ImageBitmap, rect: GoogleCreativeCropRect, maxEdge?: number): HTMLCanvasElement {
  const scale = maxEdge ? Math.min(1, maxEdge / Math.max(rect.width, rect.height)) : 1;
  const canvas = doc.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rect.width * scale));
  canvas.height = Math.max(1, Math.round(rect.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The canvas encoded as `type`, or `null` when the browser could not encode it. */
export function encodeCanvas(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg'): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, 0.92));
}

/** The three functions above, as the component reads them; a spec provides its own. */
export const GOOGLE_IMAGE_CROP_CANVAS = new InjectionToken<{ decodeImage: typeof decodeImage; drawCrop: typeof drawCrop; encodeCanvas: typeof encodeCanvas }>(
  'GOOGLE_IMAGE_CROP_CANVAS',
  { providedIn: 'root', factory: () => ({ decodeImage, drawCrop, encodeCanvas }) }
);
