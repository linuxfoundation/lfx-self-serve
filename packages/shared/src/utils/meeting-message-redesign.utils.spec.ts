// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The utils import meeting.utils, which transitively loads @angular/common/http and needs the JIT compiler facade under Vitest.
import '@angular/compiler';

import { describe, expect, it } from 'vitest';

import { MeetingVisibility } from '../enums';
import type { Meeting, MeetingOccurrence, MeetingRegistrant } from '../interfaces/meeting.interface';
import type { MeetingMessageAudience } from '../interfaces/meeting-message.interface';
import {
  buildMeetingMessageAudienceOptions,
  canMessageMeetingGuests,
  countMeetingMessageMissingEmail,
  emptyMeetingMessageAudience,
  formatMeetingMessageOccurrenceLabel,
  getMeetingInviteResendToast,
  getMeetingMessageAudienceLabel,
  getMeetingMessageDefaultAudience,
  getMeetingMessageDefaultOccurrence,
  getMeetingMessageDefaultSubject,
  getMeetingMessageErrorDescription,
  getMeetingMessageOccurrences,
  getMeetingMessageRowOccurrence,
  getMeetingMessageSendToast,
  hasMeetingMessageBodyText,
  toggleMeetingMessageAudience,
} from './meeting-message-redesign.utils';

const occurrence = (id: string, start: string, extra: Partial<MeetingOccurrence> = {}): MeetingOccurrence =>
  ({ occurrence_id: id, start_time: start, duration: 30, title: '', ...extra }) as MeetingOccurrence;

/** A complete `Meeting` with defaults for every required field, so interface drift breaks the fixture instead of hiding behind a cast. */
function meeting(extra: Partial<Meeting> = {}): Meeting {
  return {
    id: 'm-1',
    created_at: '',
    modified_at: '',
    project_uid: 'p-1',
    project_name: 'Project One',
    title: 'Weekly sync',
    description: '',
    organizer: true,
    start_time: '2026-12-07T18:00:00Z',
    duration: 60,
    timezone: 'America/New_York',
    recurrence: null,
    occurrences: [],
    cancelled_occurrences: [],
    committees: [{ uid: 'c-tsc', name: 'TSC', allowed_voting_statuses: [] }],
    meeting_type: 'Technical',
    visibility: MeetingVisibility.PUBLIC,
    restricted: false,
    recording_enabled: null,
    transcript_enabled: null,
    youtube_upload_enabled: null,
    artifact_visibility: null,
    cancel_on_committee_removal: null,
    organizers: [],
    password: null,
    invited: true,
    is_invite_responses_enabled: true,
    ...extra,
  };
}

const registrant = (uid: string, extra: Partial<MeetingRegistrant> = {}): MeetingRegistrant =>
  ({ uid, email: `${uid}@example.com`, first_name: uid, last_name: 'Guest', type: 'direct', ...extra }) as MeetingRegistrant;

const audience = (extra: Partial<MeetingMessageAudience>): MeetingMessageAudience => ({ ...emptyMeetingMessageAudience(), ...extra });

describe('meeting-message-redesign utils', () => {
  describe('canMessageMeetingGuests', () => {
    const cancelled = occurrence('o-1', '2026-12-07T18:00:00Z', { status: 'cancel' } as Partial<MeetingOccurrence>);
    it.each([
      ['organizer, upcoming', meeting(), null, true, true],
      ['not an organizer', meeting({ organizer: false }), null, true, false],
      ['ended', meeting(), null, false, false],
      ['cancelled occurrence', meeting(), cancelled, true, false],
      ['active occurrence', meeting(), occurrence('o-2', '2026-12-14T18:00:00Z'), true, true],
      [
        'series whose every listed date is cancelled',
        meeting({
          recurrence: { type: 2 } as Meeting['recurrence'],
          occurrences: [occurrence('o-1', '2026-12-07T18:00:00Z', { status: 'cancel' } as Partial<MeetingOccurrence>)],
        }),
        null,
        true,
        false,
      ],
      [
        'series whose resolved shown date is cancelled',
        meeting({
          recurrence: { type: 2 } as Meeting['recurrence'],
          next_occurrence_start_time: '2030-01-01T00:00:00Z',
          cancelled_occurrences: [String(Date.parse('2030-01-01T00:00:00Z') / 1000)],
        }),
        null,
        true,
        false,
      ],
    ])('%s', (_name, value, date, upcoming, expected) => {
      expect(canMessageMeetingGuests(value, date, upcoming)).toBe(expected);
    });
  });

  it('formats the occurrence chip and the default subject in the given zone', () => {
    expect(formatMeetingMessageOccurrenceLabel('2026-12-07T18:00:00Z', 'UTC')).toBe('Mon, Dec 7 · 6:00 PM');
    expect(formatMeetingMessageOccurrenceLabel('nope', 'UTC')).toBe('');
    expect(getMeetingMessageDefaultSubject('Weekly sync', '2026-12-07T18:00:00Z', 'UTC')).toBe('Weekly sync · Mon, Dec 7');
    expect(getMeetingMessageDefaultSubject('Weekly sync', 'nope')).toBe('Weekly sync');
    // A long title is shortened, so the prefilled subject stays within the limit and keeps its date.
    const long = getMeetingMessageDefaultSubject('x'.repeat(300), '2026-12-07T18:00:00Z', 'UTC');
    expect(long).toHaveLength(200);
    expect(long.endsWith('… · Mon, Dec 7')).toBe(true);
  });

  it('lists upcoming, non-cancelled occurrences in order, or the one-time meeting itself', () => {
    const now = new Date('2026-12-08T00:00:00Z');
    const series = meeting({
      recurrence: { type: 2 } as Meeting['recurrence'],
      cancelled_occurrences: ['o-3'],
      occurrences: [
        occurrence('o-4', '2026-12-28T18:00:00Z', { title: 'Year end' }),
        occurrence('o-1', '2026-12-07T18:00:00Z'),
        occurrence('o-2', '2026-12-14T18:00:00Z'),
        occurrence('o-3', '2026-12-21T18:00:00Z'),
      ],
    });
    const options = getMeetingMessageOccurrences(series, now, 'UTC');
    expect(options.map((option) => option.id)).toEqual(['o-2', 'o-4']);
    expect(options[1].title).toBe('Year end');
    expect(getMeetingMessageDefaultOccurrence(options, 'o-4')?.id).toBe('o-4');
    expect(getMeetingMessageDefaultOccurrence(options, 'o-1')?.id).toBe('o-2');
    expect(getMeetingMessageOccurrences(meeting(), now, 'UTC')).toEqual([
      { id: '', startTime: '2026-12-07T18:00:00Z', durationMinutes: 60, title: 'Weekly sync', label: 'Mon, Dec 7 · 6:00 PM' },
    ]);
  });

  it('keeps the opened date listed after it ends, so the post-end live window addresses it', () => {
    const series = meeting({
      recurrence: { type: 2 } as Meeting['recurrence'],
      occurrences: [occurrence('o-1', '2026-12-07T18:00:00Z'), occurrence('o-2', '2026-12-14T18:00:00Z')],
    });
    const afterEnd = new Date('2026-12-07T19:20:00Z');
    expect(getMeetingMessageOccurrences(series, afterEnd, 'UTC').map((option) => option.id)).toEqual(['o-2']);
    expect(getMeetingMessageOccurrences(series, afterEnd, 'UTC', 'o-1').map((option) => option.id)).toEqual(['o-1', 'o-2']);
    const row = { occurrenceId: 'o-1', startTime: '2026-12-07T18:00:00Z', durationMinutes: 60, title: 'Weekly sync' };
    expect(getMeetingMessageRowOccurrence(series, row, afterEnd, 'UTC')?.id).toBe('o-1');
  });

  it("addresses a series without an occurrence list at the row's resolved date, not its first start", () => {
    const series = meeting({ recurrence: { type: 2 } as Meeting['recurrence'], occurrences: [] });
    const row = { occurrenceId: '1797339600', startTime: '2026-12-14T18:00:00Z', durationMinutes: 45, title: 'Weekly sync' };
    expect(getMeetingMessageRowOccurrence(series, row, new Date('2026-12-08T00:00:00Z'), 'UTC')).toEqual({
      id: '1797339600',
      startTime: '2026-12-14T18:00:00Z',
      durationMinutes: 45,
      title: 'Weekly sync',
      label: 'Mon, Dec 14 · 6:00 PM',
    });
    expect(getMeetingMessageRowOccurrence(meeting(), { ...row, occurrenceId: null }, new Date('2026-12-08T00:00:00Z'), 'UTC')?.id).toBe('');
  });

  it("keeps the row's resolved date when a non-empty occurrence list does not hold it", () => {
    const series = meeting({
      recurrence: { type: 2 } as Meeting['recurrence'],
      occurrences: [occurrence('o-old', '2026-11-30T18:00:00Z', { status: 'cancel' } as Partial<MeetingOccurrence>)],
    });
    const row = { occurrenceId: '1797339600', startTime: '2026-12-14T18:00:00Z', durationMinutes: 45, title: 'Weekly sync' };
    expect(getMeetingMessageRowOccurrence(series, row, new Date('2026-12-08T00:00:00Z'), 'UTC')?.id).toBe('1797339600');
  });

  it('defaults to the selection, else everyone to message and awaiting to resend', () => {
    expect(getMeetingMessageDefaultAudience(['r-1'])).toEqual(audience({ registrant_uids: ['r-1'] }));
    expect(getMeetingMessageDefaultAudience([])).toEqual(audience({ all: true }));
  });

  it('toggles groups as a union and keeps All guests exclusive', () => {
    const all = toggleMeetingMessageAudience(audience({ responses: ['maybe'] }), 'all', true);
    expect(all).toEqual(audience({ all: true }));
    const accepted = toggleMeetingMessageAudience(all, 'responses', true, 'accepted');
    expect(accepted).toEqual(audience({ responses: ['accepted'] }));
    const withCommittee = toggleMeetingMessageAudience(accepted, 'committees', true, 'c-tsc');
    expect(withCommittee).toEqual(audience({ responses: ['accepted'], committee_uids: ['c-tsc'] }));
    expect(toggleMeetingMessageAudience(withCommittee, 'responses', false, 'accepted')).toEqual(audience({ committee_uids: ['c-tsc'] }));
    expect(toggleMeetingMessageAudience(withCommittee, 'selected', true, '', ['r-1'])).toEqual(
      audience({ responses: ['accepted'], committee_uids: ['c-tsc'], registrant_uids: ['r-1'] })
    );
  });

  describe('audience options, label and missing emails', () => {
    const roster = [
      registrant('r-1', { rsvp: { response_type: 'accepted', scope: 'all' } as MeetingRegistrant['rsvp'] }),
      registrant('r-2', { committee_uid: 'c-tsc', committee_name: 'Technical Steering Committee', type: 'committee' }),
      registrant('r-3', { email: '' }),
    ];

    it('counts every group on the roster', () => {
      const options = buildMeetingMessageAudienceOptions(roster, meeting(), null, ['r-1', 'r-3']);
      expect(options.total).toBe(2);
      expect(options.selected).toBe(1);
      expect(options.responses.map((option) => [option.label, option.count])).toEqual([
        ['Accepted', 1],
        ['Maybe', 0],
        ['Awaiting', 1],
        ['Declined', 0],
      ]);
      expect(options.committees).toEqual([{ value: 'c-tsc', label: 'Technical Steering Committee', count: 1 }]);
      expect(buildMeetingMessageAudienceOptions(roster, meeting({ is_invite_responses_enabled: false }), null, []).responses).toEqual([]);
    });

    it('labels the audience', () => {
      const options = buildMeetingMessageAudienceOptions(roster, meeting(), null, []);
      expect(getMeetingMessageAudienceLabel(audience({ all: true }), options)).toBe('All guests');
      expect(getMeetingMessageAudienceLabel(audience({}), options)).toBe('No guests');
      expect(getMeetingMessageAudienceLabel(audience({ responses: ['accepted', 'pending'] }), options)).toBe('Accepted, Awaiting');
      expect(getMeetingMessageAudienceLabel(audience({ responses: ['accepted'], committee_uids: ['c-tsc'], registrant_uids: ['r-1'] }), options)).toBe(
        'Selected guests +2 more'
      );
    });

    it('counts selected guests without an email address', () => {
      expect(countMeetingMessageMissingEmail(roster, audience({ all: true }), null)).toBe(1);
      expect(countMeetingMessageMissingEmail(roster, audience({ responses: ['accepted'] }), null)).toBe(0);
    });
  });

  it('needs visible text in the body after sanitizing', () => {
    expect(hasMeetingMessageBodyText('<p><strong>Hi</strong></p>')).toBe(true);
    expect(hasMeetingMessageBodyText('<p> </p><script>alert(1)</script>')).toBe(false);
    expect(hasMeetingMessageBodyText('')).toBe(false);
  });

  describe('result toasts', () => {
    const failed = ['Ada', 'Alan', 'Grace', 'Linus'].map((name, index) => ({ registrant_uid: `r-${index}`, name }));

    it('reports a full send in the dark toast the other meeting actions use', () => {
      expect(getMeetingMessageSendToast({ total: 4, sent: 3, failed: 0, uncertain: 0, skipped: 1, filtered: 0, failed_recipients: [] })).toEqual({
        variant: 'dark',
        message: 'Message sent to 3 guests',
      });
    });

    it('reports failed and uncertain emails as a warning', () => {
      expect(getMeetingMessageSendToast({ total: 10, sent: 4, failed: 4, uncertain: 2, skipped: 0, filtered: 0, failed_recipients: failed })).toEqual({
        variant: 'warning',
        position: 'bottom-center',
        message: 'Sent to 4 of 10 guests',
        description: "4 couldn't be sent: Ada, Alan, Grace +1 more. 2 may not have been delivered.",
        mask: true,
      });
    });

    it('reports resends', () => {
      expect(getMeetingInviteResendToast({ total: 1, sent: 1, failed: 0, uncertain: 0, failed_recipients: [] })).toEqual({
        variant: 'dark',
        message: 'Meeting invitation resent to 1 guest',
      });
      expect(getMeetingInviteResendToast({ total: 3, sent: 2, failed: 1, uncertain: 0, failed_recipients: failed.slice(0, 1) })).toEqual({
        variant: 'warning',
        position: 'bottom-center',
        message: 'Resent to 2 of 3 guests',
        description: "1 couldn't be resent: Ada.",
        mask: true,
      });
      expect(getMeetingInviteResendToast({ total: 2, sent: 0, failed: 0, uncertain: 2, failed_recipients: [] }).description).toBe(
        '2 may not have been resent. Check with those guests before resending.'
      );
    });

    it('never reports emails the email service held back as sent', () => {
      const toast = getMeetingMessageSendToast({ total: 2, sent: 0, failed: 0, uncertain: 0, skipped: 0, filtered: 2, failed_recipients: [] });
      expect([toast.variant, toast.message, toast.description]).toEqual([
        'warning',
        'Sent to 0 of 2 guests',
        '2 were held back by the email service and not delivered.',
      ]);
    });

    it('keeps email addresses out of the toast, counting them in "+N more"', () => {
      const withEmail = [{ registrant_uid: 'r-1', name: 'ada@example.com' }, ...failed.slice(1, 2)];
      expect(getMeetingInviteResendToast({ total: 2, sent: 0, failed: 2, uncertain: 0, failed_recipients: withEmail }).description).toBe(
        "2 couldn't be resent: Alan +1 more."
      );
    });

    it('maps errors to clear copy', () => {
      expect(getMeetingMessageErrorDescription(429, 'x', 'message')).toBe("You've sent several messages recently. Try again later.");
      expect(getMeetingMessageErrorDescription(403, '', 'resend')).toBe('Only organizers of this meeting can resend its invitations.');
      expect(getMeetingMessageErrorDescription(403, 'This action is not available while impersonating a user', 'message')).toBe(
        'This action is not available while impersonating a user'
      );
      expect(getMeetingMessageErrorDescription(409, 'x', 'message')).toContain('cancelled');
      expect(getMeetingMessageErrorDescription(502, 'No messages were sent. Please try again.', 'message', 'MEETING_MESSAGE_SEND_FAILED')).toBe(
        'No messages were sent. Please try again.'
      );
      expect(
        getMeetingMessageErrorDescription(
          503,
          'Nothing was sent because the pre-send checks failed. Please try again.',
          'resend',
          'MEETING_MESSAGE_PRECHECK_FAILED'
        )
      ).toBe('Nothing was sent because the pre-send checks failed. Please try again.');
      expect(getMeetingMessageErrorDescription(0, '', 'message')).toBe(
        "We couldn't confirm whether your message was sent. Check with a guest before sending it again."
      );
      expect(getMeetingMessageErrorDescription(504, 'Gateway timeout', 'resend')).toBe(
        "We couldn't confirm whether the invitations were resent. Check with a guest before resending."
      );
    });
  });
});
