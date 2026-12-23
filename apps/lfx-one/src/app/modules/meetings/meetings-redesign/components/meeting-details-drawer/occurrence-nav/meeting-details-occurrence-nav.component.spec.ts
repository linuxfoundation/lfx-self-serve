// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MeetingVisibility, RecurrenceType } from '@lfx-one/shared/enums';
import { Meeting, MeetingHomeRow, MeetingOccurrence, PastMeeting, PastOccurrenceSummary, PublicMeetingOccurrencesResponse } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerContext } from '@shared/uikit/drawer/drawer.context';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingDetailsContext } from '../meeting-details.context';
import { MeetingDetailsOccurrenceNavComponent } from './meeting-details-occurrence-nav.component';

const date = (day: number): MeetingOccurrence => ({
  occurrence_id: String(Date.UTC(2026, 10, day, 17) / 1000),
  start_time: new Date(Date.UTC(2026, 10, day, 17)).toISOString(),
  duration: 30,
});
const WEEKLY = { type: RecurrenceType.WEEKLY, repeat_interval: 1 };
const pastDate = (day: number): PastOccurrenceSummary => ({
  meeting_and_occurrence_id: `synthetic-meeting-${Date.UTC(2026, 10, day, 17)}`,
  scheduled_start_time: new Date(Date.UTC(2026, 10, day, 17)).toISOString(),
});

function buildMeeting(overrides: Partial<Meeting> = {}): Meeting {
  return {
    id: 'synthetic-meeting',
    created_at: '',
    modified_at: '',
    project_uid: 'p-1',
    project_name: 'Synthetic Project',
    project_slug: 'synthetic-project',
    start_time: date(12).start_time,
    duration: 30,
    timezone: 'UTC',
    title: 'Synthetic sync',
    description: '',
    recurrence: WEEKLY,
    committees: [],
    meeting_type: 'Technical',
    visibility: MeetingVisibility.PUBLIC,
    restricted: false,
    recording_enabled: null,
    transcript_enabled: null,
    youtube_upload_enabled: null,
    artifact_visibility: null,
    cancel_on_committee_removal: null,
    organizers: [],
    password: 'pw',
    invited: true,
    occurrences: [date(12), { ...date(19), status: 'cancel' }, date(26)],
    ...overrides,
  };
}

function buildRow(meeting: Meeting, start: string): MeetingHomeRow {
  return { key: meeting.id, meeting, occurrence: null, title: meeting.title, occurrenceId: null, startTime: start, durationMinutes: 30 };
}

describe('MeetingDetailsOccurrenceNavComponent', () => {
  let meeting: WritableSignal<Meeting>;
  let row: WritableSignal<MeetingHomeRow>;
  let occurrence: WritableSignal<MeetingOccurrence | null>;
  let series: PublicMeetingOccurrencesResponse;
  let getPublicMeetingOccurrences: ReturnType<typeof vi.fn>;
  let showUpcoming: ReturnType<typeof vi.fn>;

  const render = async (): Promise<ComponentFixture<MeetingDetailsOccurrenceNavComponent>> => {
    const fixture = TestBed.createComponent(MeetingDetailsOccurrenceNavComponent);
    await fixture.whenStable();
    return fixture;
  };
  const query = (fixture: ComponentFixture<unknown>, testId: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);
  const click = async (fixture: ComponentFixture<unknown>, testId: string): Promise<void> => {
    (query(fixture, testId)?.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
  };

  beforeEach(() => {
    meeting = signal(buildMeeting());
    occurrence = signal<MeetingOccurrence | null>(date(12));
    series = { past: [pastDate(5)], future: [] };
    getPublicMeetingOccurrences = vi.fn(() => of(series));
    showUpcoming = vi.fn();
    row = signal({ ...buildRow(meeting(), date(12).start_time), occurrenceId: date(12).occurrence_id });
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MeetingDetailsContext,
          useValue: {
            row,
            meeting,
            occurrence,
            shownRow: computed(() => ({ ...row(), startTime: occurrence()?.start_time ?? row().startTime })),
            state: signal('far'),
            now: signal(new Date('2026-11-10T12:00:00Z')),
            showUpcoming,
          },
        },
        { provide: MeetingService, useValue: { getPublicMeetingOccurrences } },
      ],
    });
  });

  it('counts the shown date among the past and upcoming dates that run, skipping the cancelled one', async () => {
    const fixture = await render();

    expect(getPublicMeetingOccurrences).toHaveBeenCalledWith('synthetic-meeting', 'pw');
    expect(query(fixture, 'meeting-details-occurrence-menu-button')?.textContent?.trim()).toBe('Occurrence 2 of 3');
  });

  it('uses the supplied series timeline without fetching it again', async () => {
    meeting.update((current) => ({ ...current, series_timeline: series }));
    const fixture = await render();
    expect(getPublicMeetingOccurrences).not.toHaveBeenCalled();
    expect(query(fixture, 'meeting-details-occurrence-menu-button')?.textContent?.trim()).toBe('Occurrence 2 of 3');
    await click(fixture, 'meeting-details-occurrence-next');
    expect(occurrence()?.start_time).toBe(date(26).start_time);
  });

  it('steps to the next and previous dates, and stops at the ends', async () => {
    const fixture = await render();

    await click(fixture, 'meeting-details-occurrence-next');
    expect(occurrence()?.start_time).toBe(date(26).start_time);
    expect(query(fixture, 'meeting-details-occurrence-next')?.querySelector('button')?.disabled).toBe(true);

    await click(fixture, 'meeting-details-occurrence-prev');
    await click(fixture, 'meeting-details-occurrence-prev');
    expect(occurrence()?.start_time).toBe(new Date(Date.UTC(2026, 10, 5, 17)).toISOString());
    expect(query(fixture, 'meeting-details-occurrence-prev')?.querySelector('button')?.disabled).toBe(true);
  });

  it('lists upcoming dates with the next and the cancelled one marked, and past dates on the other tab', async () => {
    const fixture = await render();
    await click(fixture, 'meeting-details-occurrence-menu-button');

    const options = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('[data-testid="meeting-details-occurrence-option"]'));
    expect(options().map((option) => option.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      expect.stringMatching(/Thu, November 12, 2026.*Next$/),
      expect.stringMatching(/Thu, November 19, 2026.*Cancelled$/),
      expect.stringMatching(/Thu, November 26, 2026/),
    ]);
    options()[1].click();
    expect(occurrence()?.start_time).toBe(date(12).start_time);

    (document.querySelector('[data-testid="meeting-details-occurrence-menu"] input[value="past"]') as HTMLInputElement).click();
    await fixture.whenStable();
    expect(options().map((option) => option.textContent)).toEqual([expect.stringContaining('November 5, 2026')]);
    options()[0].click();
    expect(occurrence()?.start_time).toBe(new Date(Date.UTC(2026, 10, 5, 17)).toISOString());
  });

  it('fades the dates under the tabs once scrolled, and at the bottom while more follow', async () => {
    const fixture = await render();
    await click(fixture, 'meeting-details-occurrence-menu-button');
    const list = document.querySelector('[data-testid="meeting-details-occurrence-list"]') as HTMLElement;
    Object.defineProperties(list, { clientHeight: { value: 300 }, scrollHeight: { value: 600 } });
    const fadesAt = async (scrollTop: number): Promise<boolean[]> => {
      list.scrollTop = scrollTop;
      list.dispatchEvent(new Event('scroll'));
      await fixture.whenStable();
      return ['top', 'bottom'].map(
        (edge) => !document.querySelector(`[data-testid="meeting-details-occurrence-fade-${edge}"]`)?.classList.contains('opacity-0')
      );
    };

    expect(await fadesAt(0)).toEqual([false, true]);
    expect(await fadesAt(100)).toEqual([true, true]);
    expect(await fadesAt(300)).toEqual([true, false]);
  });

  it.each([
    ['the drawer', true, 380],
    ['the meeting page', false, 340],
  ])('centres the menu under its trigger in %s, %ipx wide', async (_, inDrawer, width) => {
    if (inDrawer) TestBed.configureTestingModule({ providers: [{ provide: UiDrawerContext, useValue: new UiDrawerContext() }] });
    const fixture = await render();
    const trigger = fixture.debugElement
      .queryAll(By.directive(UiButtonComponent))
      .find((button) => button.attributes['data-testid'] === 'meeting-details-occurrence-menu-button')?.componentInstance as UiButtonComponent;

    expect(trigger.popoverAlign()).toBe('center');
    expect(trigger.popoverWidth()).toBe(width);
  });

  it('stays hidden for a one-time meeting with a single date', async () => {
    meeting.set(buildMeeting({ recurrence: null, occurrences: [] }));
    series = { past: [], future: [] };
    const fixture = await render();

    expect(query(fixture, 'meeting-details-occurrence-nav')).toBeNull();
  });

  it('lists the series upcoming dates on a past row, and opens one on the live meeting', async () => {
    const pastId = `synthetic-meeting-${Date.UTC(2026, 10, 5, 17)}`;
    const past: PastMeeting = {
      ...buildMeeting({ id: pastId, recurrence: null, occurrences: [] }),
      scheduled_start_time: pastDate(5).scheduled_start_time,
      scheduled_end_time: pastDate(5).scheduled_start_time,
      meeting_id: 'synthetic-meeting',
      occurrence_id: String(Date.UTC(2026, 10, 5, 17) / 1000),
      meeting_and_occurrence_id: pastId,
      platform_meeting_id: '',
      sessions: [],
    };
    meeting.set(past);
    row.set(buildRow(past, pastDate(5).scheduled_start_time));
    occurrence.set(null);
    series = { past: [pastDate(5)], future: [date(26)] };
    const fixture = await render();

    expect(query(fixture, 'meeting-details-occurrence-menu-button')?.textContent?.trim()).toBe('Occurrence 1 of 2');
    await click(fixture, 'meeting-details-occurrence-menu-button');
    const options = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="meeting-details-occurrence-option"]'));
    expect(options.map((option) => option.textContent)).toEqual([expect.stringContaining('November 26, 2026')]);

    options[0].click();
    expect(showUpcoming).toHaveBeenCalledWith(expect.objectContaining({ start_time: date(26).start_time }));
    expect(occurrence()).toBeNull();

    await click(fixture, 'meeting-details-occurrence-next');
    expect(showUpcoming).toHaveBeenCalledTimes(2);
  });
});
