// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MAILING_LIST_ARTIFACT_IMPORT_END, MAILING_LIST_ARTIFACT_IMPORT_START } from '../constants/mailing-list-materials.constants';
import type {
  GroupsIOArtifactQueryResult,
  GroupsIOMessageQueryResult,
  MailingListArtifactMatch,
  MailingListMaterialsWindow,
} from '../interfaces/my-document.interface';

/** How far before an occurrence the window reaches when the series has no earlier occurrence on record (60 days). */
export const MAILING_LIST_MATERIALS_LOOKBACK_MS = 60 * 24 * 60 * 60 * 1000;

const HOSTNAME_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;
const GROUP_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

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
 * The email that puts an artifact in a window, or null when none does.
 *
 * An artifact records the first time it was emailed (`created_at`) and the latest (`last_posted_at`), and counts for a
 * window holding either, so something sent again shows with the meeting it was first sent for and the one it was most
 * recently sent for. When the window holds both, the latest is the one reported. Sends in between are not recorded on
 * the artifact.
 *
 * An imported artifact's `created_at` is when it was imported, not when it was sent, so only `last_posted_at` counts,
 * and without one its date is unknown. It is recognized by a `created_at` in the first import, or later than the latest
 * send.
 */
export function matchMailingListArtifact(
  artifact: Pick<GroupsIOArtifactQueryResult, 'created_at' | 'last_posted_at'>,
  window: MailingListMaterialsWindow
): MailingListArtifactMatch | null {
  const { created_at: createdAt, last_posted_at: lastPosted } = artifact;
  if (lastPosted && isInMailingListMaterialsWindow(lastPosted, window)) {
    return { received_at: lastPosted, latest_send: true };
  }
  const created = Date.parse(createdAt);
  const imported =
    (created >= Date.parse(MAILING_LIST_ARTIFACT_IMPORT_START) && created < Date.parse(MAILING_LIST_ARTIFACT_IMPORT_END)) ||
    (!!lastPosted && created > Date.parse(lastPosted));
  return !imported && isInMailingListMaterialsWindow(createdAt, window) ? { received_at: createdAt, latest_send: false } : null;
}

/**
 * At most `limit` of the entries: files before links, so links repeated in signatures cannot crowd out documents, and
 * within each the most recent first. The result is in the order received.
 */
export function capMailingListMaterials<T extends { type?: string; received_at: string }>(entries: readonly T[], limit: number): T[] {
  const rank = (entry: T): number => (entry.type === 'link' ? 1 : 0);
  return [...entries]
    .sort((a, b) => rank(a) - rank(b) || Date.parse(b.received_at) - Date.parse(a.received_at))
    .slice(0, limit)
    .sort((a, b) => Date.parse(a.received_at) - Date.parse(b.received_at));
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

/**
 * The URL itself if it is an http(s) URL, otherwise undefined.
 *
 * A link artifact's address comes from the body of an email, so it is user-controlled: anything that is not plain web
 * navigation (`javascript:`, `data:`, a malformed value) must never reach a click handler or `window.open`.
 */
export function toHttpUrl(url: string | undefined | null): string | undefined {
  if (!url) {
    return undefined;
  }
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? url : undefined;
  } catch {
    return undefined;
  }
}
