// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MEETING_MESSAGE_FAILED_NAMES_SHOWN,
  MEETING_MESSAGE_NONE_SENT_CODES,
  MEETING_MESSAGE_RATE_LIMITED_DESCRIPTION,
  MEETING_MESSAGE_RESPONSE_LABELS,
} from '../constants/meeting-message-redesign.constants';
import { MEETING_MESSAGE_SUBJECT_MAX_LENGTH } from '../constants/meeting-message.constants';
import type { Meeting, MeetingOccurrence, MeetingRegistrant } from '../interfaces/meeting.interface';
import type { MeetingHomeRow } from '../interfaces/meeting-list.interface';
import type {
  MeetingMessageAudience,
  MeetingMessageFailedRecipient,
  MeetingMessageResponseFilter,
  MeetingMessageResponseOptions,
  ResendMeetingInvitesResponse,
  SendMeetingMessageResponse,
} from '../interfaces/meeting-message.interface';
import type {
  MeetingMessageAudienceGroup,
  MeetingMessageAudienceOption,
  MeetingMessageAudienceOptions,
  MeetingMessageOccurrenceOption,
} from '../interfaces/meeting-message-redesign.interface';
import type { UiToastConfig } from '../interfaces/uikit.interface';
import { htmlClipboardToText } from './html-utils';
import {
  countMeetingMessageRecipients,
  groupMeetingMessageRecipientsByEmail,
  sanitizeMeetingMessageHtml,
  selectMeetingMessageRecipients,
} from './meeting-message.utils';
import { getActiveOccurrences, isMeetingInviteResponsesEnabled, isMeetingOccurrenceCancelled, resolveShownOccurrenceId } from './meeting.utils';
import { isPastMeetingCalendarRow } from './past-meeting.utils';
import { isSameOccurrenceId } from './rsvp-calculator.util';

/** An audience that selects nobody. */
export function emptyMeetingMessageAudience(): MeetingMessageAudience {
  return { all: false, responses: [], committee_uids: [], registrant_uids: [] };
}

/**
 * Whether the organizer may message or bulk-resend to a meeting's guests from the redesign (#6840): an organizer, on an upcoming
 * (not ended) date, never a past meeting record, and not a cancelled occurrence. Without an occurrence, a series is refused when every
 * listed date is cancelled or when the date the row resolves from `next_occurrence_start_time` is, so no request goes out without a date.
 */
export function canMessageMeetingGuests(meeting: Meeting, occurrence: MeetingOccurrence | null, upcoming: boolean): boolean {
  if (!upcoming || meeting.organizer !== true || isPastMeetingCalendarRow(meeting)) return false;
  if (occurrence) return !isMeetingOccurrenceCancelled(occurrence, meeting.cancelled_occurrences);
  if (!meeting.recurrence) return true;
  if (meeting.occurrences?.length && !getActiveOccurrences(meeting.occurrences, meeting.cancelled_occurrences).length) return false;
  const shownId = resolveShownOccurrenceId(meeting, null);
  return !shownId || !(meeting.cancelled_occurrences ?? []).some((id) => isSameOccurrenceId(id, shownId));
}

/** "Mon, Dec 7 · 1:00 PM" in `timeZone` (the viewer's by default); empty for an invalid start. */
export function formatMeetingMessageOccurrenceLabel(start: string, timeZone?: string): string {
  const date = new Date(start);
  if (Number.isNaN(date.getTime())) return '';
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(date);
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(date);
  return `${day} · ${time}`;
}

/** The prefilled subject: "<title> · Mon, Dec 7" in `timeZone` (the viewer's by default); the title alone for an invalid start. */
export function getMeetingMessageDefaultSubject(title: string, start: string, timeZone?: string): string {
  const date = new Date(start);
  const suffix = Number.isNaN(date.getTime())
    ? ''
    : ` · ${new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(date)}`;
  // Within the subject limit, so a long title never prefills a subject Send refuses: the title is shortened and the date kept.
  const room = MEETING_MESSAGE_SUBJECT_MAX_LENGTH - suffix.length;
  const shortTitle = title.length > room ? `${title.slice(0, room - 1).trimEnd()}…` : title;
  return `${shortTitle}${suffix}`;
}

/**
 * The dates a message can be about: the meeting itself when one-time, else its upcoming, non-cancelled occurrences in order.
 * `keepId`, the date the dialog was opened from, stays listed after it ends, so the drawer's post-end live window still addresses it.
 */
export function getMeetingMessageOccurrences(
  meeting: Meeting,
  now: Date = new Date(),
  timeZone?: string,
  keepId?: string | null
): MeetingMessageOccurrenceOption[] {
  if (!meeting.recurrence || !meeting.occurrences?.length) {
    return meeting.start_time
      ? [
          {
            id: '',
            startTime: meeting.start_time,
            durationMinutes: meeting.duration,
            title: meeting.title,
            label: formatMeetingMessageOccurrenceLabel(meeting.start_time, timeZone),
          },
        ]
      : [];
  }
  return getActiveOccurrences(meeting.occurrences, meeting.cancelled_occurrences)
    .map((occurrence) => ({ occurrence, start: Date.parse(occurrence.start_time) }))
    .filter(
      ({ occurrence, start }) =>
        start + (occurrence.duration || meeting.duration || 0) * 60000 > now.getTime() || isOpenedOccurrence(occurrence.occurrence_id, keepId)
    )
    .sort((a, b) => a.start - b.start)
    .map(({ occurrence }) => ({
      id: occurrence.occurrence_id,
      startTime: occurrence.start_time,
      durationMinutes: occurrence.duration || meeting.duration,
      title: occurrence.title || meeting.title,
      label: formatMeetingMessageOccurrenceLabel(occurrence.start_time, timeZone),
    }));
}

/** The date the dialog starts on: the one it was opened from when it is listed, else the next one. */
export function getMeetingMessageDefaultOccurrence(
  options: readonly MeetingMessageOccurrenceOption[],
  fromId: string | null | undefined
): MeetingMessageOccurrenceOption | null {
  return options.find((option) => isOpenedOccurrence(option.id, fromId)) ?? options[0] ?? null;
}

function isOpenedOccurrence(id: string, openedId: string | null | undefined): boolean {
  return !!openedId && (id === openedId || isSameOccurrenceId(id, openedId));
}

/**
 * The date a dialog or the selection bar addresses for the row it was opened from: that row's date while the meeting lists it. A
 * series row whose date the list does not hold (no occurrence list, or the row resolved from `next_occurrence_start_time`) addresses
 * the row's own resolved date and id, never the series' first start or another date.
 */
export function getMeetingMessageRowOccurrence(
  meeting: Meeting,
  row: Pick<MeetingHomeRow, 'occurrenceId' | 'startTime' | 'durationMinutes' | 'title'>,
  now: Date = new Date(),
  timeZone?: string
): MeetingMessageOccurrenceOption | null {
  const options = getMeetingMessageOccurrences(meeting, now, timeZone, row.occurrenceId);
  const listed = options.find((option) => isOpenedOccurrence(option.id, row.occurrenceId));
  if (listed) return listed;
  if (meeting.recurrence && row.startTime && row.occurrenceId) {
    return {
      id: row.occurrenceId,
      startTime: row.startTime,
      durationMinutes: row.durationMinutes,
      title: row.title,
      label: formatMeetingMessageOccurrenceLabel(row.startTime, timeZone),
    };
  }
  return options[0] ?? null;
}

/** Who a dialog addresses when it opens: the guests picked on the list, else everyone. */
export function getMeetingMessageDefaultAudience(selectedUids: readonly string[]): MeetingMessageAudience {
  const audience = emptyMeetingMessageAudience();
  if (selectedUids.length) return { ...audience, registrant_uids: [...selectedUids] };
  return { ...audience, all: true };
}

/**
 * A To popover checkbox change. "All guests" replaces every group, and any group turns "All guests" off, so the audience is always
 * either everyone or a union of groups.
 */
export function toggleMeetingMessageAudience(
  audience: MeetingMessageAudience,
  group: MeetingMessageAudienceGroup,
  checked: boolean,
  value = '',
  selectedUids: readonly string[] = []
): MeetingMessageAudience {
  if (group === 'all') return checked ? { ...emptyMeetingMessageAudience(), all: true } : emptyMeetingMessageAudience();
  const next: MeetingMessageAudience = { ...audience, all: false };
  if (group === 'selected') return { ...next, registrant_uids: checked ? [...selectedUids] : [] };
  const key = group === 'responses' ? 'responses' : 'committee_uids';
  const current = (audience[key] as string[]).filter((item) => item !== value);
  return { ...next, [key]: checked ? [...current, value] : current };
}

/**
 * The To popover's groups with their counts on the chosen date's roster: every response (when the meeting collects RSVPs) and every
 * committee present on the roster, named by the roster's `committee_name` or the meeting's committee list.
 */
export function buildMeetingMessageAudienceOptions(
  registrants: readonly MeetingRegistrant[],
  meeting: Pick<Meeting, 'is_invite_responses_enabled' | 'committees'>,
  occurrenceId: string | null,
  selectedUids: readonly string[]
): MeetingMessageAudienceOptions {
  // Responses are read as the guest list and the server read them: the calendar invite state counts when responses are collected.
  const responseOptions = { inviteResponsesEnabled: isMeetingInviteResponsesEnabled(meeting) };
  const count = (audience: Partial<MeetingMessageAudience>): number =>
    countMeetingMessageRecipients(registrants, { ...emptyMeetingMessageAudience(), ...audience }, occurrenceId, responseOptions);
  const responses: MeetingMessageAudienceOption[] = isMeetingInviteResponsesEnabled(meeting)
    ? (Object.keys(MEETING_MESSAGE_RESPONSE_LABELS) as MeetingMessageResponseFilter[]).map((value) => ({
        value,
        label: MEETING_MESSAGE_RESPONSE_LABELS[value],
        count: count({ responses: [value] }),
      }))
    : [];
  const names = new Map<string, string>();
  for (const registrant of registrants) {
    const uid = registrant.committee_uid;
    if (!uid || names.has(uid)) continue;
    names.set(uid, registrant.committee_name || meeting.committees?.find((committee) => committee.uid === uid)?.name || 'Group');
  }
  const committees = [...names]
    .map(([value, label]) => ({ value, label, count: count({ committee_uids: [value] }) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return {
    total: count({ all: true }),
    responses,
    committees,
    selected: selectedUids.length ? count({ registrant_uids: [...selectedUids] }) : 0,
  };
}

/** The To chip's label: "All guests", one or two group names, or the first group and "+N more". */
export function getMeetingMessageAudienceLabel(audience: MeetingMessageAudience, options: MeetingMessageAudienceOptions): string {
  if (audience.all) return 'All guests';
  const parts = [
    ...(audience.registrant_uids.length ? ['Selected guests'] : []),
    ...audience.responses.map((response) => MEETING_MESSAGE_RESPONSE_LABELS[response]),
    ...audience.committee_uids.map((uid) => options.committees.find((committee) => committee.value === uid)?.label ?? 'Group'),
  ];
  if (!parts.length) return 'No guests';
  return parts.length <= 2 ? parts.join(', ') : `${parts[0]} +${parts.length - 1} more`;
}

/** Selected guests with no email address, whom a send skips. */
export function countMeetingMessageMissingEmail(
  registrants: readonly MeetingRegistrant[],
  audience: MeetingMessageAudience,
  occurrenceId: string | null,
  options?: MeetingMessageResponseOptions
): number {
  return groupMeetingMessageRecipientsByEmail(selectMeetingMessageRecipients(registrants, audience, occurrenceId, options), occurrenceId).missingEmail.length;
}

/** Whether a message body has visible text once sanitized as the server does. */
export function hasMeetingMessageBodyText(html: string | null | undefined): boolean {
  return htmlClipboardToText(sanitizeMeetingMessageHtml(html)).trim().length > 0;
}

/** "1 guest", "3 guests". */
export function formatMeetingMessageGuests(count: number): string {
  return `${count} ${count === 1 ? 'guest' : 'guests'}`;
}

/**
 * "Ada Lovelace, Alan Turing, Grace Hopper +2 more". A name that falls back to an email address is counted in "+N more" rather than
 * shown. The toast sits outside the masked dialog, so the toasts that list names also set `mask` to keep them out of Session Replay.
 */
function formatFailedNames(failed: readonly MeetingMessageFailedRecipient[], total: number): string {
  const names = failed
    .map((recipient) => recipient.name)
    .filter((name) => !name.includes('@'))
    .slice(0, MEETING_MESSAGE_FAILED_NAMES_SHOWN);
  const more = Math.max(total, failed.length) - names.length;
  if (!names.length) return '';
  const suffix = more > 0 ? ` +${more} more` : '';
  return `${names.join(', ')}${suffix}`;
}

/** "3 couldn't be sent: Ada Lovelace." */
function formatFailed(count: number, failed: readonly MeetingMessageFailedRecipient[], verb: string): string {
  const names = formatFailedNames(failed, count);
  const list = names ? `: ${names}` : '';
  return `${count} couldn't be ${verb}${list}.`;
}

/** Result toast of a message send that did not throw, styled like the other meeting actions: dark when every email went out, else a warning with what did not. */
export function getMeetingMessageSendToast(response: SendMeetingMessageResponse): UiToastConfig {
  const attempted = response.sent + response.failed + response.uncertain + response.filtered;
  if (response.failed === 0 && response.uncertain === 0 && response.filtered === 0) {
    return { variant: 'dark', message: `Message sent to ${formatMeetingMessageGuests(response.sent)}` };
  }
  const lines: string[] = [];
  if (response.failed > 0) lines.push(formatFailed(response.failed, response.failed_recipients, 'sent'));
  if (response.uncertain > 0) lines.push(`${response.uncertain} may not have been delivered.`);
  if (response.filtered > 0) lines.push(`${response.filtered} ${response.filtered === 1 ? 'was' : 'were'} held back by the email service and not delivered.`);
  return {
    variant: 'warning',
    position: 'bottom-center',
    message: `Sent to ${response.sent} of ${formatMeetingMessageGuests(attempted)}`,
    description: lines.join(' '),
    // Names the guests an email failed for, and the toast renders outside the dialog's masked overlay.
    mask: true,
  };
}

/** Result toast of a bulk resend that did not throw. */
export function getMeetingInviteResendToast(response: ResendMeetingInvitesResponse): UiToastConfig {
  if (response.failed === 0 && response.uncertain === 0) {
    return { variant: 'dark', message: `Meeting invitation resent to ${formatMeetingMessageGuests(response.sent)}` };
  }
  const lines: string[] = [];
  if (response.failed > 0) lines.push(formatFailed(response.failed, response.failed_recipients, 'resent'));
  if (response.uncertain > 0) lines.push(`${response.uncertain} may not have been resent. Check with those guests before resending.`);
  return {
    variant: 'warning',
    position: 'bottom-center',
    message: `Resent to ${response.sent} of ${formatMeetingMessageGuests(response.total)}`,
    description: lines.join(' '),
    mask: true,
  };
}

/**
 * Error toast description for a failed send or resend. A rate limit and a cancelled date get their own copy. A 403 keeps the server's
 * reason (an impersonation block explains itself), falling back to the organizer copy. A dropped connection or a server error never
 * says nothing went out, since some emails may have been sent. Anything else keeps the server's message (`serverMessage`, already
 * extracted), which carries validation reasons and "nothing was sent".
 */
export function getMeetingMessageErrorDescription(status: number, serverMessage: string, mode: 'message' | 'resend', code?: string | null): string {
  if (status === 429) return MEETING_MESSAGE_RATE_LIMITED_DESCRIPTION;
  if (status === 403) {
    if (serverMessage) return serverMessage;
    return mode === 'message' ? 'Only organizers of this meeting can message its guests.' : 'Only organizers of this meeting can resend its invitations.';
  }
  if (status === 409) return 'This date was cancelled. Pick another date and try again.';
  if (isMeetingMessageOutcomeUnknown(status, code)) {
    return mode === 'message'
      ? "We couldn't confirm whether your message was sent. Check with a guest before sending it again."
      : "We couldn't confirm whether the invitations were resent. Check with a guest before resending.";
  }
  if (serverMessage) return serverMessage;
  return mode === 'message' ? 'The message could not be sent. Please try again.' : 'The invitations could not be resent. Please try again.';
}

/** Whether a failed request may still have sent some emails: a dropped connection or a server error other than the "none went out" codes. */
function isMeetingMessageOutcomeUnknown(status: number, code?: string | null): boolean {
  if (code && MEETING_MESSAGE_NONE_SENT_CODES.includes(code)) return false;
  return status === 0 || status >= 500;
}
