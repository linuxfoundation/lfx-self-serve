// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { GroupsIOMailingList, Meeting, PastMeeting } from '@lfx-one/shared/interfaces';
import { buildFormationMailingLists, buildFormationPastMeetings, buildFormationUpcomingMeetings } from '@lfx-one/shared/utils';

const HOUR_MS = 60 * 60 * 1000;
const at = (hours: number): string => new Date(Date.now() + hours * HOUR_MS).toISOString();

describe('buildFormationUpcomingMeetings', () => {
  const meeting = (id: string, hours: number, extra: Record<string, unknown> = {}): Meeting =>
    ({ id, title: id, start_time: at(hours), duration: 60, occurrences: [], ...extra }) as unknown as Meeting;

  it('sorts by the date shown, drops ended meetings and caps the list', () => {
    const rows = buildFormationUpcomingMeetings([meeting('c', 30), meeting('gone', -10), meeting('a', 2), meeting('b', 5)], 2);

    expect(rows.map((row) => row.id)).toEqual(['a', 'b']);
  });

  it('shows a series by its next occurrence, not its origin', () => {
    const [row] = buildFormationUpcomingMeetings([meeting('series', -2000, { next_occurrence_start_time: at(24) })], 5);

    expect(new Date(row.startTime).getTime()).toBeGreaterThan(Date.now());
  });

  it('keeps a meeting that is already under way and a series with a past origin', () => {
    const rows = buildFormationUpcomingMeetings([meeting('running', -0.25), meeting('origin-past', -5000, { next_occurrence_start_time: at(6) })], 5);

    expect(rows.map((row) => row.id)).toEqual(['running', 'origin-past']);
  });

  it('does not offer Join on a restricted meeting the viewer is not invited to', () => {
    const [blocked] = buildFormationUpcomingMeetings([meeting('r', 0.05, { restricted: true, invited: false })], 5);
    const [open] = buildFormationUpcomingMeetings([meeting('o', 0.05)], 5);

    expect(blocked.joinable).toBe(false);
    expect(open.joinable).toBe(true);
  });

  it('carries a meeting password so the meeting page can open', () => {
    const [row] = buildFormationUpcomingMeetings([meeting('p', 24, { password: 'pw' })], 5);

    expect(row.password).toBe('pw');
  });
});

describe('buildFormationPastMeetings', () => {
  const past = (id: string, hoursAgo: number, extra: Record<string, unknown> = {}): PastMeeting =>
    ({ id, title: id, duration: 15, scheduled_start_time: at(-hoursAgo), start_time: at(-hoursAgo), ...extra }) as unknown as PastMeeting;

  it('orders newest first, using start_time when scheduled_start_time is missing', () => {
    const rows = buildFormationPastMeetings([past('old', 50), past('start-only', 1, { scheduled_start_time: undefined }), past('mid', 20)], 5);

    expect(rows.map((row) => row.id)).toEqual(['start-only', 'mid', 'old']);
  });

  it('prefers the composite occurrence id and skips rows with no usable time', () => {
    const rows = buildFormationPastMeetings(
      [past('x', 1, { meeting_and_occurrence_id: 'x-123' }), past('no-time', 1, { scheduled_start_time: undefined, start_time: undefined })],
      5
    );

    expect(rows.map((row) => row.id)).toEqual(['x-123']);
  });

  it('leaves out a meeting that has not ended yet, and keeps one with no duration once its start is past', () => {
    const rows = buildFormationPastMeetings([past('running', 0.2), past('done', 3), past('no-duration', 4, { duration: undefined })], 5);

    expect(rows.map((row) => row.id)).toEqual(['done', 'no-duration']);
  });

  it('links a recording only when it is viewable, not deleted and has a share URL', () => {
    const rows = buildFormationPastMeetings(
      [
        past('ok', 1, { has_recording: true, recording_share_url: 'https://r.example.test/1' }),
        past('deleted', 2, { has_recording: true, recording_deleted: true, recording_share_url: 'https://r.example.test/2' }),
        past('no-url', 3, { has_recording: true }),
      ],
      5
    );

    expect(rows.map((row) => row.recordingUrl)).toEqual(['https://r.example.test/1', null, null]);
  });
});

describe('buildFormationMailingLists', () => {
  const list = (extra: Partial<GroupsIOMailingList>): GroupsIOMailingList =>
    ({ uid: 'l1', group_name: 'grp', title: 'Grp list', subscriber_count: 4, ...extra }) as GroupsIOMailingList;

  it('builds group@domain from the list or its service, and never invents a domain', () => {
    expect(buildFormationMailingLists([list({ domain: 'lists.example.test' })])[0].address).toBe('grp@lists.example.test');
    expect(buildFormationMailingLists([list({ service: { domain: 'svc.example.test' } as GroupsIOMailingList['service'] })])[0].address).toBe(
      'grp@svc.example.test'
    );
    expect(buildFormationMailingLists([list({})])[0].address).toBe('grp');
  });

  it('defaults a missing subscriber count to zero and a missing title to the group name', () => {
    const [row] = buildFormationMailingLists([list({ subscriber_count: undefined as unknown as number, title: '' })]);

    expect(row.subscriberCount).toBe(0);
    expect(row.title).toBe('grp');
  });
});
