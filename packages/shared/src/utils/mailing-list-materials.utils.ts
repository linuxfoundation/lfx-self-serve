// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { formatInTimeZone } from 'date-fns-tz';

import { MAILING_LIST_ARTIFACT_IMPORT_END, MAILING_LIST_ARTIFACT_IMPORT_START } from '../constants/mailing-list-materials.constants';
import type {
  GroupsIOArtifactQueryResult,
  GroupsIOMessageQueryResult,
  MailingListArtifactMatch,
  MailingListMaterialsWindow,
} from '../interfaces/my-document.interface';

/** How far before an occurrence the window reaches when the series has no earlier occurrence on record (60 days). */
export const MAILING_LIST_MATERIALS_LOOKBACK_MS = 60 * 24 * 60 * 60 * 1000;

/** How long after the date in its name a file can first be emailed and still be taken to belong to that date's meeting (180 days). */
const NAMED_DATE_MAX_DELAY_MS = 180 * 24 * 60 * 60 * 1000;

const MONTH_NAME =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MINUTES_PATTERN = /(?<![a-z])minutes(?![a-z])/i;
const WORKING_COPY_PATTERN = /(?<![a-z])(?:drafts?|redlined?|redlines)(?![a-z])/i;
const YEAR_FIRST_PATTERN = /(?<!\d)(20\d\d)([-. ]?)(0[1-9]|1[0-2])\2([0-2]\d|3[01])(?!\d)/g;
const YEAR_LAST_PATTERN = /(?<!\d)(\d{1,2})([-./ ])(\d{1,2})\2(20\d\d)(?!\d)/g;
const MONTH_DAY_YEAR_PATTERN = new RegExp(`(?<![a-z])${MONTH_NAME}\\.?[- ]*(\\d{1,2})(?:st|nd|rd|th)?,?[- ]+(20\\d\\d)(?!\\d)`, 'gi');
const DAY_MONTH_YEAR_PATTERN = new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?[- ]*${MONTH_NAME}\\.?,?[- ]*(20\\d\\d)(?!\\d)`, 'gi');
const YEAR_MONTH_DAY_PATTERN = new RegExp(`(?<!\\d)(20\\d\\d)[- ]+${MONTH_NAME}\\.?[- ]*(\\d{1,2})(?:st|nd|rd|th)?(?![a-z\\d])`, 'gi');
const MONTH_WORD = MONTH_NAME.replace('(', '(?:');
const DAY = '\\d{1,2}(?:st|nd|rd|th)?';
const RANGE_JOIN = '\\s*(?:[-–—/&]|\\band\\b|\\bto\\b)\\s*';
/** Ways a name writes several days together, which gives no single date. */
const DAY_RANGE_PATTERNS = [
  // "15-16 September", "30 September - 1 October"
  new RegExp(`(?<![a-z\\d]|\\d[-./])${DAY}(?:[- ]*${MONTH_WORD}\\.?)?${RANGE_JOIN}${DAY}[- ]*${MONTH_WORD}(?![a-z])`, 'i'),
  // "September 15-16", "September 30 - October 1"
  new RegExp(`(?<![a-z])${MONTH_WORD}\\.?[- ]*${DAY}${RANGE_JOIN}(?:${MONTH_WORD}\\.?[- ]*)?${DAY}(?![a-z\\d])`, 'i'),
  // "2026-09-15–16"; after a plain hyphen only two digits that end the run, as one digit is usually a copy number
  /(?<!\d)20\d\d([-. ]?)(?:0[1-9]|1[0-2])\1(?:[0-2]\d|3[01])(?:\s*[–—]\s*\d{1,2}(?!\d)|-(?:[0-2]\d|3[01])(?![-\d]))/,
];
const HOSTNAME_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;
const GROUP_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

/**
 * The window of an occurrence: after the previous occurrence started, up to when this one starts.
 *
 * `occurrenceStarts` is every start that can end the previous window, in any order; the occurrence itself may be among
 * them. These are the series' own, past and scheduled, and for a series with nothing earlier also those of the board's
 * other meetings. With nothing earlier at all, the occurrence gets a window reaching {@link MAILING_LIST_MATERIALS_LOOKBACK_MS} back, so a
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
  return !isImported(artifact) && isInMailingListMaterialsWindow(createdAt, window) ? { received_at: createdAt, latest_send: false } : null;
}

/** The most recent email of an artifact whose send date is known, for one placed by something other than that date. */
export function latestMailingListSend(artifact: Pick<GroupsIOArtifactQueryResult, 'created_at' | 'last_posted_at'>): MailingListArtifactMatch | null {
  if (artifact.last_posted_at) {
    return { received_at: artifact.last_posted_at, latest_send: true };
  }
  return artifact.created_at && !isImported(artifact) ? { received_at: artifact.created_at, latest_send: false } : null;
}

/**
 * The meeting date (`YYYY-MM-DD`) a minutes file or link says it records, or null when the name is not of minutes, holds
 * no full date, or holds different ones, as a revision stamp beside the meeting date gives no way to tell which is which.
 * A link is read by its file name when that names minutes and holds a date, and otherwise by its whole address. A numeric
 * date with the year last is read month first unless only day first makes sense.
 */
export function parseMinutesDate(name: string): string | null {
  const text = toReadableName(name);
  if (!MINUTES_PATTERN.test(text)) {
    return null;
  }
  // A link's folder is often dated for the meeting that approved the minutes, so the file's own date comes first.
  const fileName = /^https?:/i.test(name) ? toReadableName(name.split(/[?#]/, 1)[0].replace(/^.*\//, '')) : '';
  const isDated = hasDayRange(fileName) || findDates(fileName).length > 0;
  return findOnlyDate(MINUTES_PATTERN.test(fileName) && isDated ? fileName : text);
}

/**
 * The meeting date (`YYYY-MM-DD`) an artifact's name places it on, or null when only its emails can place it.
 *
 * Minutes go by {@link parseMinutesDate}, whenever they were emailed. Any other file, such as a deck or an agenda, goes by
 * the one full date in its name, with two exceptions: on a draft or redline the date is usually that of the version, and
 * a file first emailed long after its date is an old one shared again for a later meeting. A link that is not of minutes
 * never goes by its name, as its address is not written for the meeting it is sent for.
 */
export function getNamedMeetingDate(name: string, artifact: Pick<GroupsIOArtifactQueryResult, 'type' | 'created_at' | 'last_posted_at'>): string | null {
  const text = toReadableName(name);
  if (MINUTES_PATTERN.test(text)) {
    return parseMinutesDate(name);
  }
  if (artifact.type === 'link' || WORKING_COPY_PATTERN.test(text)) {
    return null;
  }
  const date = findOnlyDate(text);
  const firstSend = Date.parse((isImported(artifact) ? artifact.last_posted_at : artifact.created_at) ?? '');
  return date && firstSend - Date.parse(date) <= NAMED_DATE_MAX_DELAY_MS ? date : null;
}

/** The calendar date (`YYYY-MM-DD`) of an instant where the meeting is held, in UTC when its zone is missing or unknown. */
export function toMeetingDate(iso: string, timezone?: string): string | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    return null;
  }
  try {
    const date = formatInTimeZone(ms, timezone || 'UTC', 'yyyy-MM-dd');
    if (date) {
      return date;
    }
  } catch {
    // An unknown zone name throws; the UTC date below stands in for it.
  }
  return new Date(ms).toISOString().slice(0, 10);
}

function isImported({ created_at: createdAt, last_posted_at: lastPosted }: Pick<GroupsIOArtifactQueryResult, 'created_at' | 'last_posted_at'>): boolean {
  const created = Date.parse(createdAt);
  return (
    (created >= Date.parse(MAILING_LIST_ARTIFACT_IMPORT_START) && created < Date.parse(MAILING_LIST_ARTIFACT_IMPORT_END)) ||
    (!!lastPosted && created > Date.parse(lastPosted))
  );
}

/**
 * The name with URL escapes decoded, and underscores and every kind of space as plain spaces, so none runs into the digits
 * of a date. Each run of escapes is decoded on its own, so a malformed one becomes a space without affecting the rest.
 */
function toReadableName(name: string): string {
  const decoded = name.replace(/(?:%[0-9a-f]{2})+/gi, (escapes) => {
    try {
      return decodeURIComponent(escapes);
    } catch {
      return ' ';
    }
  });
  return decoded.replace(/[_\s]/g, ' ');
}

/** The full date (`YYYY-MM-DD`) written in the text, or null when it holds none, different ones or a range of days. */
function findOnlyDate(text: string): string | null {
  if (hasDayRange(text)) {
    return null;
  }
  const dates = new Set(findDates(text));
  return dates.size === 1 ? [...dates][0] : null;
}

function hasDayRange(text: string): boolean {
  return DAY_RANGE_PATTERNS.some((pattern) => pattern.test(text));
}

/** Every full date (`YYYY-MM-DD`) written in the text. */
function findDates(text: string): string[] {
  const found = [
    ...[...text.matchAll(YEAR_FIRST_PATTERN)].map((m) => toDateString(Number(m[1]), Number(m[3]), Number(m[4]))),
    ...[...text.matchAll(MONTH_DAY_YEAR_PATTERN)].map((m) => toDateString(Number(m[3]), toMonth(m[1]), Number(m[2]))),
    ...[...text.matchAll(DAY_MONTH_YEAR_PATTERN)].map((m) => toDateString(Number(m[3]), toMonth(m[2]), Number(m[1]))),
    ...[...text.matchAll(YEAR_MONTH_DAY_PATTERN)].map((m) => toDateString(Number(m[1]), toMonth(m[2]), Number(m[3]))),
    ...[...text.matchAll(YEAR_LAST_PATTERN)].map((m) => {
      const [first, second, year] = [Number(m[1]), Number(m[3]), Number(m[4])];
      return first > 12 ? toDateString(year, second, first) : toDateString(year, first, second);
    }),
  ];
  return found.filter((date): date is string => !!date);
}

function toMonth(name: string): number {
  return MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
}

function toDateString(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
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
