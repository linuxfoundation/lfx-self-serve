// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_NUMERIC_ID_PATTERN, META_PIXEL_PICKER_REASONS } from '../constants/campaign.constants';
import type { MetaPixelOption, MetaPixelPickerState, MetaPixelPickerView, MetaPixelsResult } from '../interfaces/campaign.interface';

/**
 * The Meta pixel read (#7418, brief E6): campaign-service's `GET /projects/{project_id}/meta-ads/pixels`
 * (lfx-v2-campaign-service#846), served as `GET /api/campaigns/meta/pixels` for the picker that fills `metaConfig.pixelId`.
 */

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * campaign-service's pixel read, camel-cased for the picker, or `null` when it is unreadable (no `pixels` array): reading
 * that as an empty list would say the account has none. A row whose id `metaConfig.pixelId` would not take (not numeric)
 * is dropped rather than offered, and a repeated id is offered once. A name may be empty; a blank or absent
 * `last_fired_time` is left out. Upstream order (by name) is kept.
 */
export function metaPixelsFromPayload(payload: unknown): MetaPixelsResult | null {
  const body = plainRecord(payload);
  if (!body || !Array.isArray(body['pixels'])) return null;
  const seen = new Set<string>();
  const pixels: MetaPixelOption[] = [];
  for (const row of body['pixels'] as unknown[]) {
    const pixel = plainRecord(row);
    const id = pixel?.['id'];
    if (!pixel || typeof id !== 'string' || !META_NUMERIC_ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    const name = typeof pixel['name'] === 'string' ? pixel['name'] : '';
    const lastFired = pixel['last_fired_time'];
    pixels.push(typeof lastFired === 'string' && lastFired.trim() !== '' ? { id, name, lastFiredTime: lastFired } : { id, name });
  }
  return { accountId: typeof body['account_id'] === 'string' ? body['account_id'] : '', pixels, pixelCount: pixels.length };
}

/**
 * Why the pixel list cannot be offered for a failed read with this HTTP status (0 when there was none): the 403 a caller
 * without `global_marketing_ops` gets, or a read that failed. Either way the typed-id box stays the way in.
 */
export function metaPixelPickerReason(status: number): string {
  return status === 403 ? META_PIXEL_PICKER_REASONS.restricted : META_PIXEL_PICKER_REASONS.failed;
}

/** A pixel as the select names it: `name (id)`, or the id alone when unnamed, marked when Meta reports it never fired. */
function metaPixelLabel(pixel: MetaPixelOption): string {
  const name = pixel.name.trim();
  const base = name === '' || name === pixel.id ? pixel.id : `${name} (${pixel.id})`;
  return pixel.lastFiredTime === undefined ? `${base}, never fired` : base;
}

/**
 * What the pixel picker shows for a read and the held pixel id: a select over the listed pixels once there are any,
 * keeping a held id the list does not hold as its own option; otherwise the typed-id box, with why.
 */
export function metaPixelPickerView(state: MetaPixelPickerState, heldId: string): MetaPixelPickerView {
  if (state.status === 'loading') return { mode: 'loading', choices: [], heldIdUnlisted: false, note: null };
  if (state.status !== 'loaded' || state.pixels.length === 0) {
    const note = state.status === 'loaded' ? META_PIXEL_PICKER_REASONS.empty : state.reason;
    return { mode: 'text', choices: [], heldIdUnlisted: false, note };
  }
  const held = heldId.trim();
  return {
    mode: 'select',
    choices: state.pixels.map((pixel) => ({ value: pixel.id, label: metaPixelLabel(pixel) })),
    heldIdUnlisted: held !== '' && !state.pixels.some((pixel) => pixel.id === held),
    note: null,
  };
}
