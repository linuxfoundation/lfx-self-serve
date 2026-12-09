// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// meeting.utils (imported by the code under test) pulls in @angular/common/http, which needs the JIT compiler under Vitest.
import '@angular/compiler';

import { describe, expect, it } from 'vitest';

import { MEETING_MESSAGE_EMPTY_AUDIENCE, MEETING_MESSAGE_RATE_LIMITED_TEXT } from '../constants/meeting-message-drawer.constants';
import type { Meeting, MeetingOccurrence, MeetingRegistrant, MeetingRsvp, RsvpResponse } from '../interfaces/meeting.interface';
import {
  buildMeetingMessageSubject,
  canMessageMeetingGuests,
  countMeetingMessageMissingEmail,
  describeMeetingMessageAudience,
  formatMeetingMessageOccurrenceLabel,
  getMeetingInviteResendToast,
  getMeetingMessageCommitteeGroups,
  getMeetingMessageErrorText,
  getMeetingMessageOccurrenceOptions,
  getMeetingMessageResponseGroups,
  getMeetingMessageSendToast,
  isMeetingMessageOutcomeUnknown,
  resolveMeetingMessageOccurrence,
} from './meeting-message-drawer.utils';

const TZ = 'UTC';

function rsvp(response: RsvpResponse): MeetingRsvp {
  return {
    id: `rsvp-${response}`,
    meeting_id: 'm-1',
    registrant_id: 'r',
    username: 'u',
    email: 'x@example.com',
    response_type: response,
    scope: 'all',
    occurrence_id: '',
    created_at: '2026-01-01T00:00:00Z',
  };
}

function registrant(uid: string, overrides: Partial<MeetingRegistrant> = {}): MeetingRegistrant {
  return {
    uid,
    meeting_id: 'm-1',
    email: `${uid}@example.com`,
    first_name: uid,
    last_name: 'Last',
    host: false,
    job_title: null,
    org_name: null,
    occurrence_id: null,
    org_is_member: false,
    org_is_project_member: false,
    avatar_url: null,
    username: null,
    linkedin_profile: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    type: 'direct',
    invite_accepted: null,
    attended: null,
    rsvp: null,
    ...overrides,
  };
}

function occurrence(id: string, start: string, overrides: Partial<MeetingOccurrence> = {}): MeetingOccurrence {
  return { occurrence_id: id, start_time: start, duration: 60, ...overrides };
}

const ROSTER: MeetingRegistrant[] = [
  registrant('a', { rsvp: rsvp('accepted') }),
  registrant('b', { rsvp: rsvp('declined') }),
  registrant('c', { rsvp: rsvp('accepted'), committee_uid: 'tsc', committee_name: 'TSC', type: 'committee' }),
  registrant('d', { email: '' }),
];

describe('canMessageMeetingGuests', () => {
  const cancelled = occurrence('1', '2030-01-01T00:00:00Z', { status: 'cancel' });
  it.each([
    [{ organizer: true }, null, true, true],
    [{ organizer: false }, null, true, false],
    [{ organizer: true }, null, false, false],
    [{ organizer: true }, cancelled, true, false],
    [{ organizer: true, cancelled_occurrences: ['2'] }, occurrence('2', '2030-01-01T00:00:00Z'), true, false],
  ])('%o, %o, upcoming %s -> %s', (meeting, occ, upcoming, expected) => {
    expect(canMessageMeetingGuests(meeting as Meeting, occ, upcoming)).toBe(expected);
  });

  it('checks the resolved shown date of a series whose payload omits its occurrences', () => {
    const series = { organizer: true, recurrence: { type: 2 }, start_time: '2020-01-01T00:00:00Z', next_occurrence_start_time: '2030-01-01T00:00:00Z' };
    const shownId = String(Date.parse('2030-01-01T00:00:00Z') / 1000);
    expect(canMessageMeetingGuests(series as unknown as Meeting, null, true)).toBe(true);
    expect(canMessageMeetingGuests({ ...series, cancelled_occurrences: [shownId] } as unknown as Meeting, null, true)).toBe(false);
  });
});

describe('occurrence options', () => {
  const now = new Date('2030-01-08T12:00:00Z');
  const meeting = {
    id: 'm-1',
    title: 'Weekly sync',
    start_time: '2030-01-01T13:00:00Z',
    duration: 60,
    recurrence: { type: 2 },
    cancelled_occurrences: ['1894201200'],
    occurrences: [
      occurrence('1894028400', '2030-01-08T11:30:00Z'), // in progress until 12:30: still listed
      occurrence('1893510000', '2030-01-01T13:00:00Z'), // ended
      occurrence('1894633200', '2030-01-15T13:00:00Z'),
      occurrence('1894201200', '2030-01-10T13:00:00Z'), // cancelled
    ],
  } as unknown as Meeting;

  it('lists upcoming, non-cancelled dates in start order', () => {
    const options = getMeetingMessageOccurrenceOptions(meeting, now, TZ);
    expect(options.map((option) => option.value)).toEqual(['1894028400', '1894633200']);
    expect(options[1].label).toBe('Tue, Jan 15 · 1:00 PM');
  });

  it('lists the meeting itself when it does not recur', () => {
    const single = { ...meeting, recurrence: null, occurrences: [] } as unknown as Meeting;
    expect(getMeetingMessageOccurrenceOptions(single, now, TZ)).toEqual([{ value: null, label: 'Tue, Jan 1 · 1:00 PM', start_time: '2030-01-01T13:00:00Z' }]);
  });

  it('offers the date on screen when the list only holds past dates', () => {
    const pastOnly = {
      ...meeting,
      occurrences: [occurrence('1893510000', '2030-01-01T13:00:00Z')],
      next_occurrence_start_time: '2030-01-22T13:00:00Z',
    } as unknown as Meeting;
    const options = getMeetingMessageOccurrenceOptions(pastOnly, now, TZ);
    expect(options.map((option) => [option.value, option.start_time])).toEqual([[String(Date.parse('2030-01-22T13:00:00Z') / 1000), '2030-01-22T13:00:00Z']]);
  });

  it('keeps the date the organizer came from listed after it ends', () => {
    const ended = occurrence('1893510000', '2030-01-01T13:00:00Z');
    const options = getMeetingMessageOccurrenceOptions(meeting, now, TZ, ended);
    expect(options.map((option) => option.value)).toEqual(['1893510000', '1894028400', '1894633200']);
    expect(resolveMeetingMessageOccurrence(options, ended.occurrence_id)?.value).toBe('1893510000');
  });

  it('resolves the shown date of a series whose payload has no occurrence list', () => {
    const series = { ...meeting, occurrences: [], next_occurrence_start_time: '2030-01-15T13:00:00Z' } as unknown as Meeting;
    expect(getMeetingMessageOccurrenceOptions(series, now, TZ)).toEqual([
      { value: '1894712400', label: 'Tue, Jan 15 · 1:00 PM', start_time: '2030-01-15T13:00:00Z' },
    ]);
  });

  it('resolves the preferred date (seconds or ms), else the next', () => {
    const options = getMeetingMessageOccurrenceOptions(meeting, now, TZ);
    expect(resolveMeetingMessageOccurrence(options, '1894633200000')?.value).toBe('1894633200');
    expect(resolveMeetingMessageOccurrence(options, '1894201200')?.value).toBe('1894028400');
    expect(resolveMeetingMessageOccurrence([], null)).toBeNull();
  });

  it('formats labels and subjects, tolerating invalid dates', () => {
    expect(formatMeetingMessageOccurrenceLabel('nope', TZ)).toBe('');
    expect(buildMeetingMessageSubject('Weekly sync', '2030-01-15T13:00:00Z', TZ)).toBe('Weekly sync · Tue, Jan 15');
    const long = buildMeetingMessageSubject('A'.repeat(250), '2030-01-15T13:00:00Z', TZ);
    expect(long).toHaveLength(200);
    expect(long.endsWith('… · Tue, Jan 15')).toBe(true);
    expect(buildMeetingMessageSubject('Weekly sync', 'nope', TZ)).toBe('Weekly sync');
  });
});

describe('audience groups', () => {
  it('counts each response by distinct email address', () => {
    expect(getMeetingMessageResponseGroups(ROSTER, null).map((group) => [group.value, group.label, group.count])).toEqual([
      ['accepted', 'Accepted', 2],
      ['maybe', 'Maybe', 0],
      ['pending', 'Awaiting', 0], // d has no email
      ['declined', 'Declined', 1],
    ]);
  });

  it('offers only meeting committees that have guests', () => {
    const groups = getMeetingMessageCommitteeGroups(ROSTER, [{ uid: 'tsc' }, { uid: 'board', name: 'Board' }], null);
    expect(groups).toEqual([{ value: 'tsc', label: 'TSC', count: 1 }]);
  });

  it('counts selected guests without an email address', () => {
    expect(countMeetingMessageMissingEmail(ROSTER, { ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true }, null)).toBe(1);
    expect(countMeetingMessageMissingEmail(ROSTER, { ...MEETING_MESSAGE_EMPTY_AUDIENCE, responses: ['accepted'] }, null)).toBe(0);
  });

  it('describes the audience', () => {
    const committees = [{ value: 'tsc', label: 'TSC', count: 1 }];
    expect(describeMeetingMessageAudience({ ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true }, committees)).toBe('All guests');
    expect(
      describeMeetingMessageAudience({ all: false, responses: ['pending', 'accepted'], committee_uids: ['tsc'], registrant_uids: ['a'] }, committees)
    ).toBe('Accepted, Awaiting · TSC · 1 selected guest');
    expect(describeMeetingMessageAudience(MEETING_MESSAGE_EMPTY_AUDIENCE, committees)).toBe('No guests');
  });
});

describe('result toasts', () => {
  it('reports a full send', () => {
    expect(getMeetingMessageSendToast({ total: 3, sent: 3, failed: 0, uncertain: 0, skipped: 0, filtered: 0, failed_recipients: [] })).toEqual({
      severity: 'success',
      summary: 'Message sent',
      detail: 'Message sent to 3 guests.',
    });
  });

  it('reports a partial send with failed names and uncertain emails', () => {
    const failed = ['Ana', 'Bo', 'Cy', 'Di'].map((name) => ({ registrant_uid: name, name }));
    const toast = getMeetingMessageSendToast({ total: 11, sent: 5, failed: 4, uncertain: 1, skipped: 1, filtered: 0, failed_recipients: failed });
    expect(toast.severity).toBe('warn');
    expect(toast.summary).toBe('Sent to 5 of 10 guests');
    expect(toast.detail).toBe("4 couldn't be sent: Ana, Bo, Cy +1 more. 1 may not have been delivered. 1 guest without an email address was skipped.");
  });

  it('reports resends', () => {
    expect(getMeetingInviteResendToast({ total: 1, sent: 1, failed: 0, uncertain: 0, failed_recipients: [] }).detail).toBe('Invite resent to 1 guest.');
    const partial = getMeetingInviteResendToast({ total: 2, sent: 1, failed: 1, uncertain: 0, failed_recipients: [{ registrant_uid: 'b', name: 'Bo' }] });
    expect([partial.severity, partial.summary, partial.detail]).toEqual(['warn', 'Resent to 1 of 2 guests', "1 couldn't be resent: Bo."]);
    const unsure = getMeetingInviteResendToast({ total: 2, sent: 0, failed: 0, uncertain: 2, failed_recipients: [] });
    expect([unsure.severity, unsure.detail]).toEqual(['warn', '2 may not have been resent. Check with those guests before resending.']);
  });

  it('never reports emails the email service held back as sent', () => {
    const toast = getMeetingMessageSendToast({ total: 2, sent: 0, failed: 0, uncertain: 0, skipped: 0, filtered: 2, failed_recipients: [] });
    expect([toast.severity, toast.summary, toast.detail]).toEqual([
      'warn',
      'Sent to 0 of 2 guests',
      '2 were held back by the email service and not delivered.',
    ]);
  });

  it.each([
    ['message', 429, undefined, MEETING_MESSAGE_RATE_LIMITED_TEXT],
    ['message', 403, undefined, 'Only organizers of this meeting can message its guests.'],
    ['resend', 403, 'IMPERSONATION_READ_ONLY', "You can't resend invitations while impersonating another user. Stop impersonating to resend them."],
    ['resend', 409, undefined, 'This meeting date was cancelled. Choose another date.'],
    ['message', 502, 'MEETING_MESSAGE_SEND_FAILED', "Your message couldn't be sent to any guest. Your draft is still here, so you can try again."],
    ['resend', 502, 'MEETING_INVITE_RESEND_FAILED', 'None of the invitations could be resent. Try again later.'],
    ['message', 500, undefined, "We couldn't confirm whether your message was sent. Check with a guest before sending it again."],
    ['resend', 0, undefined, "We couldn't confirm whether the invitations were resent. Check with a guest before resending."],
    ['message', 404, undefined, 'Nothing was sent. Try again in a moment.'],
  ] as const)('%s %s %s', (kind, status, code, expected) => {
    expect(getMeetingMessageErrorText(kind, status, code)).toBe(expected);
  });

  it('treats a dropped connection or server error as an unknown outcome, but not the "none went out" codes', () => {
    expect(isMeetingMessageOutcomeUnknown(0)).toBe(true);
    expect(isMeetingMessageOutcomeUnknown(504)).toBe(true);
    expect(isMeetingMessageOutcomeUnknown(502, 'MEETING_MESSAGE_SEND_FAILED')).toBe(false);
    // Failed before any email went out, so a retry is safe.
    expect(isMeetingMessageOutcomeUnknown(503, 'MEETING_MESSAGE_PRECHECK_FAILED')).toBe(false);
    expect(getMeetingMessageErrorText('message', 503, 'MEETING_MESSAGE_PRECHECK_FAILED')).toBe('Nothing was sent. Try again in a moment.');
    expect(isMeetingMessageOutcomeUnknown(400)).toBe(false);
  });

  it('shows the server message for a 400', () => {
    expect(getMeetingMessageErrorText('message', 400, 'VALIDATION', 'Subject is too long')).toBe('Subject is too long');
  });
});
