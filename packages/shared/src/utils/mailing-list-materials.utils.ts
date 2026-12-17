// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { GroupsIOMessageQueryResult } from '../interfaces/my-document.interface';

/** How far before an occurrence the window reaches when the series has no earlier occurrence on record (60 days). */
export const MAILING_LIST_MATERIALS_LOOKBACK_MS = 60 * 24 * 60 * 60 * 1000;

const HOSTNAME_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;
const GROUP_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

/** The span of time, `from` exclusive and `to` inclusive, whose emailed files belong to one occurrence. */
export interface MailingListMaterialsWindow {
  from: number;
  to: number;
}

/**
 * The window of an occurrence: after the previous occurrence started, up to when this one starts.
 *
 * `occurrenceStarts` is every known start of the series, past and scheduled, in any order; the occurrence itself may be
 * among them. A series with nothing earlier gets a window reaching {@link MAILING_LIST_MATERIALS_LOOKBACK_MS} back, so a
 * first meeting does not claim everything the list has ever received. Returns null for an unreadable `startIso`.
 */
export function getMailingListMaterialsWindow(startIso: string, occurrenceStarts: readonly string[]): MailingListMaterialsWindow | null {
  const to = Date.parse(startIso);
  if (Number.isNaN(to)) {
    return null;
  }
  let previous = Number.NEGATIVE_INFINITY;
  for (const iso of occurrenceStarts) {
    const ms = Date.parse(iso);
    if (!Number.isNaN(ms) && ms < to && ms > previous) {
      previous = ms;
    }
  }
  return { from: Number.isFinite(previous) ? previous : to - MAILING_LIST_MATERIALS_LOOKBACK_MS, to };
}

/** Whether an arrival time (RFC3339) falls inside the window. An unreadable or empty time is never inside. */
export function isInMailingListMaterialsWindow(arrivalIso: string | undefined, window: MailingListMaterialsWindow): boolean {
  if (!arrivalIso) {
    return false;
  }
  const ms = Date.parse(arrivalIso);
  return !Number.isNaN(ms) && ms > window.from && ms <= window.to;
}

/**
 * The Groups.io URL of a message: `https://{group_domain}/g/{group_name}/message/{msg_num}`.
 *
 * Returns undefined unless the domain, group name and message number are all well formed, so a malformed record never
 * yields a link to an unexpected host or path.
 */
export function buildGroupsIoMessageUrl(message: Pick<GroupsIOMessageQueryResult, 'group_domain' | 'group_name' | 'msg_num'>): string | undefined {
  const { group_domain: domain, group_name: name, msg_num: num } = message;
  if (!domain || !HOSTNAME_PATTERN.test(domain) || !name || !GROUP_NAME_PATTERN.test(name)) {
    return undefined;
  }
  if (typeof num !== 'number' || !Number.isInteger(num) || num <= 0) {
    return undefined;
  }
  return `https://${domain}/g/${encodeURIComponent(name).replace(/%2B/gi, '+')}/message/${num}`;
}
