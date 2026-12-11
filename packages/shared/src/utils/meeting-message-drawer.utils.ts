// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MEETING_INVITE_RESEND_FAILED,
  MEETING_MESSAGE_OCCURRENCE_CANCELLED,
  MEETING_MESSAGE_PRECHECK_FAILED,
  MEETING_MESSAGE_SEND_FAILED,
  MEETING_MESSAGE_SUBJECT_MAX_LENGTH,
} from '../constants/meeting-message.constants';
import {
  MEETING_MESSAGE_EMPTY_AUDIENCE,
  MEETING_MESSAGE_FAILED_NAMES_SHOWN,
  MEETING_MESSAGE_RATE_LIMITED_TEXT,
  MEETING_MESSAGE_RESPONSE_GROUPS,
} from '../constants/meeting-message-drawer.constants';
import { IMPERSONATION_READ_ONLY_ERROR_CODE } from '../constants/newsletter-member-benefit.constants';
import type { Meeting, MeetingOccurrence, MeetingRegistrant } from '../interfaces/meeting.interface';
import type {
  MeetingMessageAudience,
  MeetingMessageFailedRecipient,
  MeetingMessageResponseOptions,
  ResendMeetingInvitesResponse,
  SendMeetingMessageResponse,
} from '../interfaces/meeting-message.interface';
import type {
  MeetingMessageAudienceGroup,
  MeetingMessageOccurrenceOption,
  MeetingMessageResponseGroup,
  MeetingMessageResultToast,
} from '../interfaces/meeting-message-drawer.interface';
import { countMeetingMessageRecipients, groupMeetingMessageRecipientsByEmail, selectMeetingMessageRecipients } from './meeting-message.utils';
import { getActiveOccurrences, getUpcomingMeetingStartTime, isMeetingOccurrenceCancelled, resolveShownOccurrenceId } from './meeting.utils';
import { isSameOccurrenceId } from './rsvp-calculator.util';

/** "1 guest", "3 guests". */
export function formatMeetingGuestCount(count: number, noun = 'guest'): string {
  return `${count} ${count === 1 ? noun : `${noun}s`}`;
}

/**
 * Whether the viewer may message or bulk-resend to a meeting's guests (#6840): organizers of an
 * `upcoming` meeting whose shown date is not cancelled. Without an occurrence (a list payload that
 * omits them), the date the card resolves from `next_occurrence_start_time` is checked instead.
 */
export function canMessageMeetingGuests(meeting: Meeting, occurrence: MeetingOccurrence | null, upcoming: boolean): boolean {
  if (meeting.organizer !== true || !upcoming) return false;
  if (occurrence) return !isMeetingOccurrenceCancelled(occurrence, meeting.cancelled_occurrences);
  if (!meeting.recurrence) return true;
  const shownId = resolveShownOccurrenceId(meeting, null);
  return !shownId || !(meeting.cancelled_occurrences ?? []).some((id) => isSameOccurrenceId(id, shownId));
}

/** "Mon, Dec 7 · 1:00 PM" in `timeZone`, the viewer's own zone when omitted. Empty for an invalid start. */
export function formatMeetingMessageOccurrenceLabel(startTime: string, timeZone?: string): string {
  const start = new Date(startTime);
  if (Number.isNaN(start.getTime())) return '';
  const date = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(start);
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(start);
  return `${date} · ${time}`;
}

/**
 * The dates a guest message or resend can be about: a recurring meeting's upcoming, non-cancelled
 * occurrences in start order, or the meeting itself when it does not recur. A date stays listed
 * until it ends; `opened`, the date the organizer came from, stays listed after that, since the card
 * and join page keep offering these actions through the end buffer. When the list does not hold the
 * date on screen (no list, only past or unusable dates, or not the opened one), that date is resolved
 * from `opened` or `next_occurrence_start_time`, as the card does, and offered first.
 */
export function getMeetingMessageOccurrenceOptions(
  meeting: Meeting,
  now: Date = new Date(),
  timeZone?: string,
  opened?: MeetingOccurrence | null
): MeetingMessageOccurrenceOption[] {
  const isUpcoming = (start: string, duration: number): boolean => {
    const startMs = new Date(start).getTime();
    return !Number.isNaN(startMs) && startMs + (duration || 0) * 60_000 > now.getTime();
  };

  if (!meeting.recurrence) {
    return [{ value: null, label: formatMeetingMessageOccurrenceLabel(meeting.start_time, timeZone), start_time: meeting.start_time }];
  }
  const listed = getActiveOccurrences(meeting.occurrences ?? [], meeting.cancelled_occurrences)
    .filter(
      (occurrence) =>
        isUpcoming(occurrence.start_time, occurrence.duration ?? meeting.duration) ||
        (!!opened?.occurrence_id && isSameOccurrenceId(occurrence.occurrence_id, opened.occurrence_id))
    )
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
    .map((occurrence) => ({
      value: occurrence.occurrence_id,
      label: formatMeetingMessageOccurrenceLabel(occurrence.start_time, timeZone),
      start_time: occurrence.start_time,
    }));

  const shownId = resolveShownOccurrenceId(meeting, opened);
  const holdsShown = listed.some((option) => !!shownId && isSameOccurrenceId(option.value, shownId));
  if (holdsShown || (listed.length && !opened)) return listed;
  const start = opened?.start_time || getUpcomingMeetingStartTime(meeting) || meeting.start_time;
  return [{ value: shownId, label: formatMeetingMessageOccurrenceLabel(start, timeZone), start_time: start }, ...listed];
}

/** The option for `preferredId` when it is listed, else the first (next) date, else null. */
export function resolveMeetingMessageOccurrence(
  options: readonly MeetingMessageOccurrenceOption[],
  preferredId: string | null | undefined
): MeetingMessageOccurrenceOption | null {
  if (preferredId) {
    const preferred = options.find((option) => isSameOccurrenceId(option.value, preferredId));
    if (preferred) return preferred;
  }
  return options[0] ?? null;
}

/**
 * "<Meeting title> · Mon, Dec 7", the subject a new message starts with. A long title is shortened
 * with an ellipsis so the subject stays within the server's limit.
 */
export function buildMeetingMessageSubject(title: string, startTime: string, timeZone?: string): string {
  const start = new Date(startTime);
  const suffix = Number.isNaN(start.getTime())
    ? ''
    : ` · ${new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(start)}`;
  const room = MEETING_MESSAGE_SUBJECT_MAX_LENGTH - suffix.length;
  const shortTitle = title.length > room ? `${title.slice(0, room - 1).trimEnd()}…` : title;
  return `${shortTitle}${suffix}`;
}

/** Each response group with the number of email addresses it reaches on the date, responses read as the server reads them. */
export function getMeetingMessageResponseGroups(
  registrants: readonly MeetingRegistrant[],
  occurrenceId: string | null,
  options?: MeetingMessageResponseOptions
): MeetingMessageResponseGroup[] {
  return MEETING_MESSAGE_RESPONSE_GROUPS.map((group) => ({
    ...group,
    count: countMeetingMessageRecipients(registrants, { ...MEETING_MESSAGE_EMPTY_AUDIENCE, responses: [group.value] }, occurrenceId, options),
  }));
}

/**
 * The meeting's committees that have guests on the date, with the email addresses each reaches.
 * @description Only v2 committee UIDs listed on the meeting are offered; a roster row still carrying
 * an upstream SFID matches none of them, so it is never sent as a committee UID.
 */
export function getMeetingMessageCommitteeGroups(
  registrants: readonly MeetingRegistrant[],
  committees: Meeting['committees'] | undefined,
  occurrenceId: string | null
): MeetingMessageAudienceGroup[] {
  return (committees ?? []).flatMap((committee) => {
    if (!committee.uid) return [];
    const audience = { ...MEETING_MESSAGE_EMPTY_AUDIENCE, committee_uids: [committee.uid] };
    const members = selectMeetingMessageRecipients(registrants, audience, occurrenceId);
    if (!members.length) return [];
    return [
      {
        value: committee.uid,
        label: committee.name || members.find((member) => member.committee_name)?.committee_name || 'Group',
        count: countMeetingMessageRecipients(registrants, audience, occurrenceId),
      },
    ];
  });
}

/** Guests the audience selects who have no email address and are skipped. */
export function countMeetingMessageMissingEmail(
  registrants: readonly MeetingRegistrant[],
  audience: MeetingMessageAudience,
  occurrenceId: string | null,
  options?: MeetingMessageResponseOptions
): number {
  return groupMeetingMessageRecipientsByEmail(selectMeetingMessageRecipients(registrants, audience, occurrenceId, options), occurrenceId).missingEmail.length;
}

/** "All guests", or the chosen groups, e.g. "Accepted, Maybe · TSC · 3 selected guests". */
export function describeMeetingMessageAudience(audience: MeetingMessageAudience, committeeGroups: readonly MeetingMessageAudienceGroup[]): string {
  if (audience.all) return 'All guests';
  const parts: string[] = [];
  const responses = MEETING_MESSAGE_RESPONSE_GROUPS.filter((group) => audience.responses.includes(group.value)).map((group) => group.label);
  if (responses.length) parts.push(responses.join(', '));
  const committees = committeeGroups.filter((group) => audience.committee_uids.includes(group.value)).map((group) => group.label);
  if (committees.length) parts.push(committees.join(', '));
  if (audience.registrant_uids.length) parts.push(`${formatMeetingGuestCount(audience.registrant_uids.length, 'selected guest')}`);
  return parts.length ? parts.join(' · ') : 'No guests';
}

/** "Ana Lima, Bo Chen, Cy Diaz +2 more". */
function formatFailedNames(failed: readonly MeetingMessageFailedRecipient[], total: number): string {
  const names = failed.slice(0, MEETING_MESSAGE_FAILED_NAMES_SHOWN).map((recipient) => recipient.name);
  if (!names.length) return '';
  const more = Math.max(total, failed.length) - names.length;
  const suffix = more > 0 ? ` +${more} more` : '';
  return `${names.join(', ')}${suffix}`;
}

/** " 1 guest without an email address was skipped.", or '' when none was. */
function formatSkipped(skipped: number): string {
  if (skipped === 0) return '';
  const verb = skipped === 1 ? 'was' : 'were';
  return ` ${formatMeetingGuestCount(skipped)} without an email address ${verb} skipped.`;
}

/** "3 couldn't be sent: Ana Lima, Bo Chen." */
function formatFailed(count: number, failed: readonly MeetingMessageFailedRecipient[], verb: string): string {
  const names = formatFailedNames(failed, count);
  const list = names ? `: ${names}` : '';
  return `${count} couldn't be ${verb}${list}.`;
}

/** The toast for a guest message the server answered with counts (at least one email may have gone out). */
export function getMeetingMessageSendToast(response: SendMeetingMessageResponse): MeetingMessageResultToast {
  const attempted = response.total - response.skipped;
  const filtered = response.filtered;
  const skipped = formatSkipped(response.skipped);

  if (response.failed === 0 && response.uncertain === 0 && filtered === 0) {
    return { severity: 'success', summary: 'Message sent', detail: `Message sent to ${formatMeetingGuestCount(response.sent)}.${skipped}` };
  }

  const details: string[] = [];
  if (response.failed > 0) details.push(formatFailed(response.failed, response.failed_recipients, 'sent'));
  if (response.uncertain > 0) details.push(`${response.uncertain} may not have been delivered.`);
  if (filtered > 0) details.push(`${filtered} ${filtered === 1 ? 'was' : 'were'} held back by the email service and not delivered.`);
  return { severity: 'warn', summary: `Sent to ${response.sent} of ${formatMeetingGuestCount(attempted)}`, detail: `${details.join(' ')}${skipped}` };
}

/** The toast for a bulk invite resend the server answered with counts. */
export function getMeetingInviteResendToast(response: ResendMeetingInvitesResponse): MeetingMessageResultToast {
  const uncertain = response.uncertain;
  if (response.failed === 0 && uncertain === 0) {
    return { severity: 'success', summary: 'Invites resent', detail: `Invite resent to ${formatMeetingGuestCount(response.sent)}.` };
  }
  const details: string[] = [];
  if (response.failed > 0) details.push(formatFailed(response.failed, response.failed_recipients, 'resent'));
  if (uncertain > 0) details.push(`${uncertain} may not have been resent. Check with those guests before resending.`);
  return {
    severity: 'warn',
    summary: `Resent to ${response.sent} of ${formatMeetingGuestCount(response.total)}`,
    detail: details.join(' '),
  };
}

/**
 * Whether a failed request may still have sent some emails: a dropped connection or a server error
 * other than the BFF's own "none went out" codes. Retrying then risks a second copy.
 */
export function isMeetingMessageOutcomeUnknown(status: number, code?: string | null): boolean {
  // The BFF's own codes for a request that failed before any email went out: retrying is safe.
  if (code === MEETING_MESSAGE_SEND_FAILED || code === MEETING_INVITE_RESEND_FAILED || code === MEETING_MESSAGE_PRECHECK_FAILED) return false;
  return status === 0 || status >= 500;
}

/**
 * The error text for a refused or failed guest message (`kind: 'message'`) or bulk resend
 * (`kind: 'resend'`), from the response status and error code. An unknown outcome never says
 * nothing was sent, so the organizer does not send a second copy.
 */
export function getMeetingMessageErrorText(kind: 'message' | 'resend', status: number, code?: string | null, serverMessage?: string | null): string {
  if (status === 429) return MEETING_MESSAGE_RATE_LIMITED_TEXT;
  if (code === IMPERSONATION_READ_ONLY_ERROR_CODE) {
    return kind === 'message'
      ? "You can't message guests while impersonating another user. Stop impersonating to send it."
      : "You can't resend invitations while impersonating another user. Stop impersonating to resend them.";
  }
  if (status === 403) {
    return kind === 'message' ? 'Only organizers of this meeting can message its guests.' : 'Only organizers of this meeting can resend its invitations.';
  }
  if (status === 409 || code === MEETING_MESSAGE_OCCURRENCE_CANCELLED) return 'This meeting date was cancelled. Choose another date.';
  if (code === MEETING_MESSAGE_SEND_FAILED) return "Your message couldn't be sent to any guest. Your draft is still here, so you can try again.";
  if (code === MEETING_INVITE_RESEND_FAILED) return 'None of the invitations could be resent. Try again later.';
  if (status === 400 && serverMessage) return serverMessage;
  if (isMeetingMessageOutcomeUnknown(status, code)) {
    return kind === 'message'
      ? "We couldn't confirm whether your message was sent. Check with a guest before sending it again."
      : "We couldn't confirm whether the invitations were resent. Check with a guest before resending.";
  }
  return kind === 'message' ? 'Nothing was sent. Try again in a moment.' : 'No invitations were resent. Try again in a moment.';
}
