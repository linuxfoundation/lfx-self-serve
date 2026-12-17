// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import sanitizeHtml from 'sanitize-html';

import { MEETING_MESSAGE_ALLOWED_SCHEMES, MEETING_MESSAGE_ALLOWED_TAGS } from '../constants/meeting-message.constants';
import type { MeetingRegistrant } from '../interfaces/meeting.interface';
import type { MeetingMessageAudience, MeetingMessageResponseFilter, MeetingMessageResponseOptions } from '../interfaces/meeting-message.interface';
import { getRegistrantAttendanceStatus, isSameOccurrenceId, selectApplicableRsvp } from './rsvp-calculator.util';

/**
 * Whether an audience selects nobody: not `all`, and every list empty.
 */
export function isMeetingMessageAudienceEmpty(audience: MeetingMessageAudience | null | undefined): boolean {
  if (!audience) return true;
  return !audience.all && audience.responses.length === 0 && audience.committee_uids.length === 0 && audience.registrant_uids.length === 0;
}

/**
 * A guest's response to the date a message is about, as the guest lists show it.
 * @description Reads the registrant's attached `rsvp` (the roster's `include_rsvp` read) and keeps it
 * only when it applies to `occurrenceId` (via {@link selectApplicableRsvp}), so a row fetched for
 * another date never counts. Without one, {@link getRegistrantAttendanceStatus} falls back to the
 * calendar invite state when the meeting collects responses, so the audience matches the guest list.
 */
export function getMeetingMessageResponse(
  registrant: MeetingRegistrant,
  occurrenceId?: string | null,
  options?: MeetingMessageResponseOptions
): MeetingMessageResponseFilter {
  const rsvp = registrant.rsvp ? selectApplicableRsvp(occurrenceId, [registrant.rsvp]) : null;
  return getRegistrantAttendanceStatus({ rsvp, invite_accepted: registrant.invite_accepted }, options);
}

/**
 * The occurrence a registrant row is scoped to, if any. The query-index roster names it `occurrence`
 * rather than `occurrence_id`, so both are read.
 */
export function getMeetingMessageRegistrantOccurrence(registrant: MeetingRegistrant): string | undefined {
  return registrant.occurrence_id || (registrant as MeetingRegistrant & { occurrence?: string }).occurrence || undefined;
}

/**
 * Whether a registrant is a guest of the given occurrence: series-wide rows always are, rows
 * scoped to one occurrence only for that occurrence. Without an occurrence every row is.
 */
export function isMeetingMessageGuestOfOccurrence(registrant: MeetingRegistrant, occurrenceId?: string | null): boolean {
  const scope = getMeetingMessageRegistrantOccurrence(registrant);
  if (!occurrenceId || !scope) return true;
  return isSameOccurrenceId(scope, occurrenceId);
}

/**
 * The guests a meeting message or bulk invite resend is addressed to (#6840).
 * @description Keeps the guests of `occurrenceId` (when given), then the union of the selected
 * groups: guests whose applicable response is in `responses`, guests added from one of
 * `committee_uids`, and the explicitly selected `registrant_uids`. `all` selects every guest of the
 * occurrence. Deduped by registrant UID, in roster order. Shared by the client's live count and the
 * BFF, so both resolve the same people.
 */
export function selectMeetingMessageRecipients(
  registrants: readonly MeetingRegistrant[],
  audience: MeetingMessageAudience,
  occurrenceId?: string | null,
  options?: MeetingMessageResponseOptions
): MeetingRegistrant[] {
  if (isMeetingMessageAudienceEmpty(audience)) return [];

  const responses = new Set<MeetingMessageResponseFilter>(audience.responses);
  const committeeUids = new Set(audience.committee_uids);
  const registrantUids = new Set(audience.registrant_uids);
  const seen = new Set<string>();
  const selected: MeetingRegistrant[] = [];

  for (const registrant of registrants) {
    if (!registrant?.uid || seen.has(registrant.uid) || !isMeetingMessageGuestOfOccurrence(registrant, occurrenceId)) continue;

    const matches =
      audience.all ||
      registrantUids.has(registrant.uid) ||
      (!!registrant.committee_uid && committeeUids.has(registrant.committee_uid)) ||
      (responses.size > 0 && responses.has(getMeetingMessageResponse(registrant, occurrenceId, options)));

    if (matches) {
      seen.add(registrant.uid);
      selected.push(registrant);
    }
  }

  return selected;
}

/** A registrant's email as the send dedupes it: trimmed and lowercased, `''` when absent. */
export function getMeetingMessageEmailKey(registrant: Pick<MeetingRegistrant, 'email'>): string {
  return (registrant.email ?? '').trim().toLowerCase();
}

/**
 * Groups selected guests by email address for sending, so a person with several rows (a direct
 * row plus committee rows) gets one email.
 * @description `byEmail` keys are {@link getMeetingMessageEmailKey}; each value lists every guest
 * sharing that address, the first being the row to act on — a row scoped to `occurrenceId` when
 * there is one, else the first in roster order. `missingEmail` lists guests with no address.
 */
export function groupMeetingMessageRecipientsByEmail(
  recipients: readonly MeetingRegistrant[],
  occurrenceId?: string | null
): { byEmail: Map<string, MeetingRegistrant[]>; missingEmail: MeetingRegistrant[] } {
  const byEmail = new Map<string, MeetingRegistrant[]>();
  const missingEmail: MeetingRegistrant[] = [];

  for (const recipient of recipients) {
    const key = getMeetingMessageEmailKey(recipient);
    if (!key) {
      missingEmail.push(recipient);
      continue;
    }
    const group = byEmail.get(key);
    if (!group) {
      byEmail.set(key, [recipient]);
    } else if (isScopedTo(recipient, occurrenceId) && !getMeetingMessageRegistrantOccurrence(group[0])) {
      group.unshift(recipient);
    } else {
      group.push(recipient);
    }
  }

  return { byEmail, missingEmail };
}

function isScopedTo(registrant: MeetingRegistrant, occurrenceId?: string | null): boolean {
  const scope = getMeetingMessageRegistrantOccurrence(registrant);
  return !!occurrenceId && !!scope && isSameOccurrenceId(scope, occurrenceId);
}

/**
 * How many emails a meeting message would send: the distinct email addresses of the selected
 * guests. Guests without an address are not counted.
 */
export function countMeetingMessageRecipients(
  registrants: readonly MeetingRegistrant[],
  audience: MeetingMessageAudience,
  occurrenceId?: string | null,
  options?: MeetingMessageResponseOptions
): number {
  return groupMeetingMessageRecipientsByEmail(selectMeetingMessageRecipients(registrants, audience, occurrenceId, options), occurrenceId).byEmail.size;
}

/** A guest's display name: first and last name, else the email address, else `Guest`. */
export function getMeetingMessageRecipientName(registrant: Pick<MeetingRegistrant, 'first_name' | 'last_name' | 'email'>): string {
  const name = [registrant.first_name, registrant.last_name]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return name || (registrant.email ?? '').trim() || 'Guest';
}

/**
 * Sanitizes a meeting message body to the editor's formatting allowlist
 * ({@link MEETING_MESSAGE_ALLOWED_TAGS}): no attributes but a link's `href` (http, https or mailto),
 * and every link opens in a new tab with `rel="noopener noreferrer"`. Disallowed tags are removed
 * and keep their text; `script`/`style` content is dropped.
 */
export function sanitizeMeetingMessageHtml(html: string | null | undefined): string {
  if (!html) return '';

  return sanitizeHtml(html, {
    allowedTags: [...MEETING_MESSAGE_ALLOWED_TAGS],
    allowedAttributes: { a: ['href', 'target', 'rel'] },
    allowedSchemes: [...MEETING_MESSAGE_ALLOWED_SCHEMES],
    allowedSchemesAppliedToAttributes: ['href'],
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs): sanitizeHtml.Tag => {
        const href = attribs['href'];
        return { tagName, attribs: href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {} };
      },
    },
  }).trim();
}

/**
 * Text bound for an email header (subject, sender name): every control character and Unicode line
 * or paragraph separator becomes a space, runs collapse, and the ends are trimmed (#6840).
 */
export function cleanMeetingMessageHeaderText(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}
