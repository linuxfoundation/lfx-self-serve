// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// meeting.utils transitively imports @angular/common/http, whose declarations need the compiler first.
import '@angular/compiler';
import { describe, expect, it } from 'vitest';

import { CancelOnCommitteeRemoval, MeetingVisibility, RecurrenceType } from '../enums';
import type { Meeting, MeetingOccurrence } from '../interfaces';
import { buildEndSeriesBeforeOccurrenceRequest, getFollowingOccurrenceIds, isFirstMeetingOccurrence } from './meeting-cancel-scope.utils';

const occurrence = (id: string, start: string): MeetingOccurrence => ({ occurrence_id: id, start_time: start, duration: 30 });
const DAY_ONE = occurrence('1767225600', '2026-01-01T00:00:00.000Z');
const DAY_TWO = occurrence('1767312000', '2026-01-02T00:00:00.000Z');
const DAY_THREE = occurrence('1767398400', '2026-01-03T00:00:00.000Z');

const meeting = (overrides: Partial<Meeting> = {}): Meeting =>
  ({
    id: 'synthetic-meeting',
    project_uid: 'synthetic-project',
    title: 'Synthetic daily',
    description: 'Synthetic agenda',
    start_time: DAY_ONE.start_time,
    duration: 30,
    timezone: 'UTC',
    meeting_type: 'Technical',
    visibility: MeetingVisibility.PUBLIC,
    restricted: true,
    recurrence: { type: RecurrenceType.DAILY, repeat_interval: 1, end_times: 10 },
    committees: [],
    occurrences: [DAY_ONE, DAY_TWO, DAY_THREE],
    ...overrides,
  }) as unknown as Meeting;

describe('isFirstMeetingOccurrence', () => {
  it('is true for the series start and anything before it', () => {
    expect(isFirstMeetingOccurrence(meeting(), DAY_ONE)).toBe(true);
    expect(isFirstMeetingOccurrence(meeting({ start_time: DAY_TWO.start_time }), DAY_ONE)).toBe(true);
  });

  it('is false for a later date', () => {
    expect(isFirstMeetingOccurrence(meeting(), DAY_TWO)).toBe(false);
  });

  it('is false when a time cannot be read, so the delete never replaces an end date by accident', () => {
    expect(isFirstMeetingOccurrence(meeting({ start_time: '' }), DAY_ONE)).toBe(false);
    expect(isFirstMeetingOccurrence(meeting(), { start_time: 'not a date' })).toBe(false);
  });
});

describe('getFollowingOccurrenceIds', () => {
  it('lists the chosen date and every later one', () => {
    expect(getFollowingOccurrenceIds(meeting(), DAY_TWO)).toEqual([DAY_TWO.occurrence_id, DAY_THREE.occurrence_id]);
  });

  it('includes the chosen date even when the list left it out', () => {
    expect(getFollowingOccurrenceIds(meeting({ occurrences: [DAY_THREE] }), DAY_TWO)).toEqual([DAY_TWO.occurrence_id, DAY_THREE.occurrence_id]);
    expect(getFollowingOccurrenceIds(meeting({ occurrences: undefined as unknown as MeetingOccurrence[] }), DAY_TWO)).toEqual([DAY_TWO.occurrence_id]);
  });
});

describe('buildEndSeriesBeforeOccurrenceRequest', () => {
  it('ends the series one second before the date and drops the repeat count', () => {
    const request = buildEndSeriesBeforeOccurrenceRequest(meeting(), DAY_TWO.start_time);

    expect(request.recurrence).toEqual({ type: RecurrenceType.DAILY, repeat_interval: 1, end_date_time: '2026-01-01T23:59:59.000Z' });
  });

  it('replaces an earlier end date', () => {
    const request = buildEndSeriesBeforeOccurrenceRequest(
      meeting({ recurrence: { type: RecurrenceType.DAILY, repeat_interval: 1, end_date_time: '2027-01-01T00:00:00.000Z' } }),
      DAY_THREE.start_time
    );

    expect(request.recurrence?.end_date_time).toBe('2026-01-02T23:59:59.000Z');
  });

  it('resends the stored meeting, so an omitted field is not reset upstream', () => {
    const request = buildEndSeriesBeforeOccurrenceRequest(meeting(), DAY_TWO.start_time);

    expect(request).toMatchObject({
      project_uid: 'synthetic-project',
      title: 'Synthetic daily',
      description: 'Synthetic agenda',
      start_time: DAY_ONE.start_time,
      duration: 30,
      timezone: 'UTC',
      meeting_type: 'Technical',
      visibility: MeetingVisibility.PUBLIC,
      restricted: true,
      platform: 'Zoom',
      committees: [],
    });
    // The owner is left out so upstream keeps the stored one.
    expect(request).not.toHaveProperty('owner');
  });

  it('keeps recording, transcript, AI summary and reminder settings as stored', () => {
    const request = buildEndSeriesBeforeOccurrenceRequest(
      meeting({
        recording_enabled: true,
        transcript_enabled: true,
        youtube_upload_enabled: true,
        ai_summary_enabled: true,
        require_ai_summary_approval: true,
        artifact_visibility: 'public' as never,
        auto_email_reminder_enabled: true,
        auto_email_reminder_time: 180,
        early_join_time_minutes: 5,
      }),
      DAY_TWO.start_time
    );

    expect(request).toMatchObject({
      recording_enabled: true,
      transcript_enabled: true,
      youtube_upload_enabled: true,
      ai_summary_enabled: true,
      require_ai_summary_approval: true,
      artifact_visibility: 'public',
      auto_email_reminder_enabled: true,
      auto_email_reminder_time: 180,
      early_join_time_minutes: 5,
    });
  });

  it('turns transcript and upload off without recording, and omits the reminder time while reminders are off', () => {
    const request = buildEndSeriesBeforeOccurrenceRequest(
      meeting({
        recording_enabled: false,
        transcript_enabled: true,
        youtube_upload_enabled: true,
        auto_email_reminder_enabled: false,
        auto_email_reminder_time: 0,
      }),
      DAY_TWO.start_time
    );

    expect(request).toMatchObject({ recording_enabled: false, transcript_enabled: false, youtube_upload_enabled: false, artifact_visibility: null });
    expect(request.auto_email_reminder_time).toBeUndefined();
  });

  it('clamps a stored reminder time into the range upstream accepts', () => {
    const base = { auto_email_reminder_enabled: true };

    expect(buildEndSeriesBeforeOccurrenceRequest(meeting({ ...base, auto_email_reminder_time: 30 }), DAY_TWO.start_time).auto_email_reminder_time).toBe(120);
    expect(buildEndSeriesBeforeOccurrenceRequest(meeting({ ...base, auto_email_reminder_time: 5000 }), DAY_TWO.start_time).auto_email_reminder_time).toBe(1440);
    expect(buildEndSeriesBeforeOccurrenceRequest(meeting(base), DAY_TWO.start_time).auto_email_reminder_time).toBe(1440);
  });

  it('keeps the committee override only for a public meeting with groups', () => {
    const committees = [{ uid: 'synthetic-committee', allowed_voting_statuses: [] }];
    const cancel = { cancel_on_committee_removal: CancelOnCommitteeRemoval.CANCEL };

    expect(buildEndSeriesBeforeOccurrenceRequest(meeting({ ...cancel, committees }), DAY_TWO.start_time).cancel_on_committee_removal).toBe(
      CancelOnCommitteeRemoval.CANCEL
    );
    expect(buildEndSeriesBeforeOccurrenceRequest(meeting({ ...cancel, committees: [] }), DAY_TWO.start_time).cancel_on_committee_removal).toBe(
      CancelOnCommitteeRemoval.INHERIT
    );
    expect(
      buildEndSeriesBeforeOccurrenceRequest(meeting({ ...cancel, committees, visibility: MeetingVisibility.PRIVATE }), DAY_TWO.start_time)
        .cancel_on_committee_removal
    ).toBe(CancelOnCommitteeRemoval.INHERIT);
  });

  it('refuses a meeting with no recurrence and a date it cannot read', () => {
    expect(() => buildEndSeriesBeforeOccurrenceRequest(meeting({ recurrence: null }), DAY_TWO.start_time)).toThrow('recurring');
    expect(() => buildEndSeriesBeforeOccurrenceRequest(meeting(), 'not a date')).toThrow('valid date');
  });
});
