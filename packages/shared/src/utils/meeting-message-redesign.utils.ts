// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MEETING_MESSAGE_FAILED_NAMES_SHOWN,
  MEETING_MESSAGE_RATE_LIMITED_DESCRIPTION,
  MEETING_MESSAGE_RESPONSE_LABELS,
} from '../constants/meeting-message-redesign.constants';
import type { Meeting, MeetingOccurrence, MeetingRegistrant } from '../interfaces/meeting.interface';
import type { MeetingHomeRow } from '../interfaces/meeting-list.interface';
import type {
  MeetingMessageAudience,
  MeetingMessageEmailMeetingDetails,
  MeetingMessageFailedRecipient,
  MeetingMessageResponseFilter,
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
import { getMeetingShareUrl } from './meeting-details.utils';
import {
  countMeetingMessageRecipients,
  groupMeetingMessageRecipientsByEmail,
  sanitizeMeetingMessageHtml,
  selectMeetingMessageRecipients,
} from './meeting-message.utils';
import { getActiveOccurrences, isMeetingInviteResponsesEnabled, isMeetingOccurrenceCancelled } from './meeting.utils';
import { isPastMeetingCalendarRow } from './past-meeting.utils';
import { isSameOccurrenceId } from './rsvp-calculator.util';

/** An audience that selects nobody. */
export function emptyMeetingMessageAudience(): MeetingMessageAudience {
  return { all: false, responses: [], committee_uids: [], registrant_uids: [] };
}

/**
 * Whether the organizer may message or bulk-resend to a meeting's guests from the redesign (#6840): an organizer, on an upcoming
 * (not ended) date, never a past meeting record, and not a cancelled occurrence.
 */
export function canMessageMeetingGuests(meeting: Meeting, occurrence: MeetingOccurrence | null, upcoming: boolean): boolean {
  if (!upcoming || meeting.organizer !== true || isPastMeetingCalendarRow(meeting)) return false;
  return !occurrence || !isMeetingOccurrenceCancelled(occurrence, meeting.cancelled_occurrences);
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
  if (Number.isNaN(date.getTime())) return title;
  return `${title} · ${new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(date)}`;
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
 * The date a dialog or the selection bar addresses for the row it was opened from: that row's date while the meeting lists it, else
 * the next one. A series without an occurrence list addresses the row's own resolved date and id, never the series' first start.
 */
export function getMeetingMessageRowOccurrence(
  meeting: Meeting,
  row: Pick<MeetingHomeRow, 'occurrenceId' | 'startTime' | 'durationMinutes' | 'title'>,
  now: Date = new Date(),
  timeZone?: string
): MeetingMessageOccurrenceOption | null {
  if (meeting.recurrence && !meeting.occurrences?.length && row.startTime) {
    return {
      id: row.occurrenceId ?? '',
      startTime: row.startTime,
      durationMinutes: row.durationMinutes,
      title: row.title,
      label: formatMeetingMessageOccurrenceLabel(row.startTime, timeZone),
    };
  }
  return getMeetingMessageDefaultOccurrence(getMeetingMessageOccurrences(meeting, now, timeZone, row.occurrenceId), row.occurrenceId);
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
  const count = (audience: Partial<MeetingMessageAudience>): number =>
    countMeetingMessageRecipients(registrants, { ...emptyMeetingMessageAudience(), ...audience }, occurrenceId);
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
  occurrenceId: string | null
): number {
  return groupMeetingMessageRecipientsByEmail(selectMeetingMessageRecipients(registrants, audience, occurrenceId), occurrenceId).missingEmail.length;
}

/**
 * The meeting card of the preview, built as the server builds it (`MeetingMessageService.buildMeetingDetails`): the chosen date's
 * title, start and duration in the meeting's time zone, and a Join link to the LFX meeting page (`?occurrence=` for a series date).
 */
export function getMeetingMessagePreviewDetails(
  meeting: Pick<Meeting, 'id' | 'timezone'>,
  occurrence: MeetingMessageOccurrenceOption,
  baseUrl: string
): MeetingMessageEmailMeetingDetails {
  let joinUrl = getMeetingShareUrl(baseUrl, meeting.id);
  const startMs = Date.parse(occurrence.startTime);
  if (joinUrl && occurrence.id && !Number.isNaN(startMs)) {
    const url = new URL(joinUrl);
    url.searchParams.set('occurrence', String(startMs));
    joinUrl = url.toString();
  }
  return { title: occurrence.title, start_time: occurrence.startTime, duration: occurrence.durationMinutes, timezone: meeting.timezone, join_url: joinUrl };
}

/** Whether a message body has visible text once sanitized as the server does. */
export function hasMeetingMessageBodyText(html: string | null | undefined): boolean {
  return htmlClipboardToText(sanitizeMeetingMessageHtml(html)).trim().length > 0;
}

/** "1 guest", "3 guests". */
export function formatMeetingMessageGuests(count: number): string {
  return `${count} ${count === 1 ? 'guest' : 'guests'}`;
}

/** "Ada Lovelace, Alan Turing, Grace Hopper +2 more". */
function formatFailedNames(failed: readonly MeetingMessageFailedRecipient[]): string {
  const names = failed.slice(0, MEETING_MESSAGE_FAILED_NAMES_SHOWN).map((recipient) => recipient.name);
  const more = failed.length - names.length;
  return more > 0 ? `${names.join(', ')} +${more} more` : names.join(', ');
}

/** Result toast of a message send that did not throw, styled like the other meeting actions: dark when every email went out, else a warning with what did not. */
export function getMeetingMessageSendToast(response: SendMeetingMessageResponse): UiToastConfig {
  const attempted = response.sent + response.failed + response.uncertain;
  if (response.failed === 0 && response.uncertain === 0) return { variant: 'dark', message: `Message sent to ${formatMeetingMessageGuests(response.sent)}` };
  const lines: string[] = [];
  if (response.failed > 0) {
    const names = formatFailedNames(response.failed_recipients);
    lines.push(`${response.failed} couldn't be sent${names ? `: ${names}` : ''}.`);
  }
  if (response.uncertain > 0) lines.push(`${response.uncertain} may not have been delivered.`);
  return {
    variant: 'warning',
    position: 'bottom-center',
    message: `Sent to ${response.sent} of ${formatMeetingMessageGuests(attempted)}`,
    description: lines.join(' '),
  };
}

/** Result toast of a bulk resend that did not throw. */
export function getMeetingInviteResendToast(response: ResendMeetingInvitesResponse): UiToastConfig {
  if (response.failed === 0) return { variant: 'dark', message: `Meeting invitation resent to ${formatMeetingMessageGuests(response.sent)}` };
  const names = formatFailedNames(response.failed_recipients);
  return {
    variant: 'warning',
    position: 'bottom-center',
    message: `Resent to ${response.sent} of ${formatMeetingMessageGuests(response.total)}`,
    description: `${response.failed} couldn't be resent${names ? `: ${names}` : ''}.`,
  };
}

/**
 * Error toast description for a failed send or resend: rate limit, permission and cancelled-date answers get their own copy; anything
 * else keeps the server's message (`serverMessage`, already extracted), which carries validation reasons and "nothing was sent".
 */
export function getMeetingMessageErrorDescription(status: number, serverMessage: string, mode: 'message' | 'resend'): string {
  if (status === 429) return MEETING_MESSAGE_RATE_LIMITED_DESCRIPTION;
  if (status === 403)
    return mode === 'message' ? 'Only organizers of this meeting can message its guests.' : 'Only organizers of this meeting can resend its invitations.';
  if (status === 409) return 'This date was cancelled. Pick another date and try again.';
  return serverMessage;
}
