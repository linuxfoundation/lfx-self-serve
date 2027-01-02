// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_INSTAGRAM_PICKER_OTHER, META_INSTAGRAM_PICKER_REASONS, META_NUMERIC_ID_PATTERN } from '../constants/campaign.constants';
import type {
  MetaInstagramAccountOption,
  MetaInstagramAccountsResult,
  MetaInstagramPickerState,
  MetaInstagramPickerView,
} from '../interfaces/campaign.interface';

/**
 * The Meta Instagram account read (#8104): campaign-service's `GET /projects/{project_id}/meta-ads/instagram-accounts`
 * (lfx-v2-campaign-service#1130), for the picker that fills `metaConfig.instagramUserId`.
 */

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * campaign-service's Instagram account read, camel-cased, or `null` when it is unreadable (no `instagram_accounts` array):
 * reading that as an empty list would say the ad account has none. A row whose id `metaConfig.instagramUserId` would not
 * take (not numeric) is dropped, and a repeated id is offered once. Upstream order (by username) is kept.
 */
export function metaInstagramAccountsFromPayload(payload: unknown): MetaInstagramAccountsResult | null {
  const body = plainRecord(payload);
  if (!body || !Array.isArray(body['instagram_accounts'])) return null;
  const accounts = new Map<string, MetaInstagramAccountOption>();
  for (const row of body['instagram_accounts'] as unknown[]) {
    const account = plainRecord(row);
    const id = account?.['id'];
    if (!account || typeof id !== 'string' || !META_NUMERIC_ID_PATTERN.test(id) || accounts.has(id)) continue;
    accounts.set(id, { id, username: typeof account['username'] === 'string' ? account['username'].trim() : '' });
  }
  return { accountId: typeof body['account_id'] === 'string' ? body['account_id'] : '', instagramAccounts: [...accounts.values()] };
}

/** Why the list cannot be offered for a failed read with this HTTP status (0 when there was none). */
export function metaInstagramPickerReason(status: number): string {
  return status === 403 ? META_INSTAGRAM_PICKER_REASONS.restricted : META_INSTAGRAM_PICKER_REASONS.failed;
}

/**
 * What the picker shows for a read, the held id and whether the operator asked to type one: a select over the listed
 * accounts once there are any, with a held id the list lacks as its own option and a way to type another; otherwise the
 * typed box, with why.
 */
export function metaInstagramPickerView(state: MetaInstagramPickerState, heldId: string, typing: boolean): MetaInstagramPickerView {
  if (state.status === 'loading') return { mode: 'loading', choices: [], note: null, canList: false };
  if (state.status !== 'loaded' || state.accounts.length === 0) {
    return { mode: 'text', choices: [], note: state.status === 'loaded' ? META_INSTAGRAM_PICKER_REASONS.empty : state.reason, canList: false };
  }
  if (typing) return { mode: 'text', choices: [], note: META_INSTAGRAM_PICKER_REASONS.typing, canList: true };
  const held = heldId.trim();
  const unlisted = held !== '' && !state.accounts.some((account) => account.id === held);
  return {
    mode: 'select',
    choices: [
      { value: '', label: 'Choose an account' },
      ...(unlisted ? [{ value: held, label: `Account ${held} (not listed)` }] : []),
      ...state.accounts.map(({ id, username }) => ({ value: id, label: username === '' ? id : `@${username} (${id})` })),
      { value: META_INSTAGRAM_PICKER_OTHER, label: 'Enter another account ID' },
    ],
    note: null,
    canList: true,
  };
}
