// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Meeting, PastMeeting } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormationMeetingsCardComponent } from './formation-meetings-card.component';

const HOUR_MS = 60 * 60 * 1000;
const inHours = (hours: number): string => new Date(Date.now() + hours * HOUR_MS).toISOString();

const upcomingMeeting = (id: string, hoursAhead: number, overrides: Partial<Meeting> = {}): Meeting =>
  ({ id, title: `Upcoming ${id}`, start_time: inHours(hoursAhead), duration: 60, timezone: 'UTC', occurrences: [], ...overrides }) as unknown as Meeting;

const pastMeeting = (id: string, hoursAgo: number, overrides: Partial<PastMeeting> = {}): PastMeeting =>
  ({
    id,
    duration: 15,
    meeting_and_occurrence_id: id,
    title: `Past ${id}`,
    scheduled_start_time: inHours(-hoursAgo),
    start_time: inHours(-hoursAgo),
    ...overrides,
  }) as unknown as PastMeeting;

describe('FormationMeetingsCardComponent', () => {
  let fixture: ComponentFixture<FormationMeetingsCardComponent>;
  const getUpcomingMeetingsForProject = vi.fn();
  const getProjectPastMeetingsForHome = vi.fn();

  const render = async (): Promise<void> => {
    await TestBed.configureTestingModule({
      imports: [FormationMeetingsCardComponent],
      providers: [provideRouter([]), { provide: MeetingService, useValue: { getUpcomingMeetingsForProject, getProjectPastMeetingsForHome } }],
    }).compileComponents();
    fixture = TestBed.createComponent(FormationMeetingsCardComponent);
    fixture.componentRef.setInput('projectUid', 'project-uid');
    fixture.componentRef.setInput('projectSlug', 'acme-project');
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  };
  const q = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const ids = (prefix: string): string[] =>
    Array.from(fixture.nativeElement.querySelectorAll(`[data-testid^="${prefix}"]`)).map((el) => (el as HTMLElement).getAttribute('data-testid') ?? '');
  const pastPage = (meetings: PastMeeting[]): Observable<{ meetings: PastMeeting[]; pageToken?: string }> => of({ meetings });

  beforeEach(() => {
    TestBed.resetTestingModule();
    getUpcomingMeetingsForProject.mockReset();
    getProjectPastMeetingsForHome.mockReset();
  });

  it('lists upcoming meetings soonest first with details, and past meetings most recent first, from one read each', async () => {
    getUpcomingMeetingsForProject.mockReturnValue(of([upcomingMeeting('b', 48), upcomingMeeting('a', 24)]));
    getProjectPastMeetingsForHome.mockReturnValue(pastPage([pastMeeting('old', 100), pastMeeting('new', 10)]));

    await render();

    expect(getUpcomingMeetingsForProject).toHaveBeenCalledTimes(1);
    expect(getProjectPastMeetingsForHome).toHaveBeenCalledTimes(1);
    expect(getUpcomingMeetingsForProject).toHaveBeenCalledWith('project-uid');
    expect(ids('formation-meeting-details-')).toEqual(['formation-meeting-details-a', 'formation-meeting-details-b']);
    expect(ids('formation-past-meeting-').filter((id) => !id.includes('recording'))).toEqual(['formation-past-meeting-new', 'formation-past-meeting-old']);
    expect(q('formation-meeting-a')?.textContent).toContain('Upcoming a');
    expect(q('formation-meetings-view-all')?.getAttribute('href')).toBe('/project/meetings?project=acme-project');
  });

  it('orders a past record that carries only start_time (no scheduled_start_time) by that time', async () => {
    getUpcomingMeetingsForProject.mockReturnValue(of([]));
    const startOnly = pastMeeting('start-only', 1, { scheduled_start_time: undefined as unknown as string });
    getProjectPastMeetingsForHome.mockReturnValue(pastPage([pastMeeting('older', 50), startOnly, pastMeeting('oldest', 90)]));

    await render();

    expect(ids('formation-past-meeting-')).toEqual(['formation-past-meeting-start-only', 'formation-past-meeting-older', 'formation-past-meeting-oldest']);
  });

  it('offers Join only inside the join window, as a link to the meeting page, and never an .ics or calendar link', async () => {
    getUpcomingMeetingsForProject.mockReturnValue(of([upcomingMeeting('live', 0.05), upcomingMeeting('later', 72)]));
    getProjectPastMeetingsForHome.mockReturnValue(pastPage([]));

    await render();

    expect(q('formation-meeting-join-live')?.getAttribute('href')).toBe('/meetings/live');
    expect(q('formation-meeting-join-later')).toBeNull();
    expect(q('formation-meeting-details-later')?.getAttribute('href')).toBe('/meetings/later?zoom_redirect=false');
    const html = fixture.nativeElement.innerHTML as string;
    expect(html).not.toMatch(/\.ics|calendar\.google|google\.com\/calendar|webcal:/i);
  });

  it('keeps Details from opening Zoom on arrival, and leaves Join to the meeting page flow', async () => {
    getUpcomingMeetingsForProject.mockReturnValue(of([upcomingMeeting('live', 0.05)]));
    getProjectPastMeetingsForHome.mockReturnValue(pastPage([]));

    await render();

    expect(q('formation-meeting-details-live')?.getAttribute('href')).toContain('zoom_redirect=false');
    expect(q('formation-meeting-join-live')?.getAttribute('href')).not.toContain('zoom_redirect');
  });

  it('never puts a meeting password in a link address', async () => {
    getUpcomingMeetingsForProject.mockReturnValue(of([upcomingMeeting('locked', 0.05, { password: 'shared-secret' })]));
    getProjectPastMeetingsForHome.mockReturnValue(pastPage([]));

    await render();

    expect(q('formation-meeting-join-locked')?.getAttribute('href')).toBe('/meetings/locked');
    expect(q('formation-meeting-details-locked')?.getAttribute('href')).toBe('/meetings/locked?zoom_redirect=false');
    expect(fixture.nativeElement.innerHTML).not.toContain('shared-secret');
  });

  it('shows a recording link only for a viewable recording, and no transcript link', async () => {
    getUpcomingMeetingsForProject.mockReturnValue(of([]));
    getProjectPastMeetingsForHome.mockReturnValue(
      pastPage([
        pastMeeting('with', 1, { has_recording: true, recording_share_url: 'https://recordings.example.test/with' }),
        pastMeeting('deleted', 2, { has_recording: true, recording_deleted: true, recording_share_url: 'https://recordings.example.test/deleted' }),
        pastMeeting('flag-only', 3, { has_recording: true }),
        pastMeeting('none', 4),
      ])
    );

    await render();

    expect(q('formation-past-meeting-recording-with')?.getAttribute('href')).toBe('https://recordings.example.test/with');
    expect(q('formation-past-meeting-recording-deleted')).toBeNull();
    expect(q('formation-past-meeting-recording-flag-only')).toBeNull();
    expect(q('formation-past-meeting-recording-none')).toBeNull();
    expect((fixture.nativeElement.textContent as string).toLowerCase()).not.toContain('transcript');
  });

  it('shows the empty states with no call to action and no "View all meetings"', async () => {
    getUpcomingMeetingsForProject.mockReturnValue(of([]));
    getProjectPastMeetingsForHome.mockReturnValue(pastPage([]));

    await render();

    expect(q('formation-meetings-upcoming-empty')?.textContent).toContain('No upcoming meetings');
    expect(q('formation-meetings-past-empty')?.textContent).toContain('No meetings yet');
    expect(q('formation-meetings-view-all')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('button')).toHaveLength(0);
  });

  it('caps each list at five', async () => {
    getUpcomingMeetingsForProject.mockReturnValue(of(Array.from({ length: 8 }, (_, i) => upcomingMeeting(`u${i}`, 24 + i))));
    getProjectPastMeetingsForHome.mockReturnValue(pastPage(Array.from({ length: 8 }, (_, i) => pastMeeting(`p${i}`, 10 + i))));

    await render();

    expect(ids('formation-meeting-details-')).toHaveLength(5);
    expect(ids('formation-past-meeting-')).toHaveLength(5);
  });

  it('shows an error with Retry for a failed read, keeps the other list, and Retry re-reads both', async () => {
    getUpcomingMeetingsForProject.mockReturnValueOnce(throwError(() => new Error('boom'))).mockReturnValue(of([upcomingMeeting('a', 24)]));
    getProjectPastMeetingsForHome.mockReturnValue(pastPage([pastMeeting('p', 5)]));

    await render();

    expect(q('formation-meetings-upcoming-error')).not.toBeNull();
    expect(q('formation-meetings-upcoming-empty')).toBeNull();
    expect(q('formation-past-meeting-p')).not.toBeNull();

    q('formation-meetings-retry')?.click();
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }

    expect(q('formation-meetings-upcoming-error')).toBeNull();
    expect(q('formation-meeting-a')).not.toBeNull();
    expect(getUpcomingMeetingsForProject).toHaveBeenCalledTimes(2);
  });

  it('shows Join when its window opens and drops a meeting once it ends, without reading again', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      getUpcomingMeetingsForProject.mockReturnValue(of([upcomingMeeting('soon', 0.25, { duration: 15 })]));
      getProjectPastMeetingsForHome.mockReturnValue(pastPage([]));

      await render();

      expect(q('formation-meeting-details-soon')).not.toBeNull();
      expect(q('formation-meeting-join-soon')).toBeNull();

      vi.advanceTimersByTime(10 * 60 * 1000);
      fixture.detectChanges();
      expect(q('formation-meeting-join-soon')).not.toBeNull();

      vi.advanceTimersByTime(2 * HOUR_MS);
      fixture.detectChanges();
      expect(q('formation-meeting-details-soon')).toBeNull();
      expect(getUpcomingMeetingsForProject).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows no "checklist", "x of y" or progress wording', async () => {
    getUpcomingMeetingsForProject.mockReturnValue(of([upcomingMeeting('a', 24)]));
    getProjectPastMeetingsForHome.mockReturnValue(pastPage([pastMeeting('p', 5)]));

    await render();

    expect(fixture.nativeElement.textContent).not.toMatch(/checklist|progress|\d+ of \d+/i);
  });
});
