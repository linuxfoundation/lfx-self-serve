// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { BreakpointObserver } from '@angular/cdk/layout';
import { OverlayContainer } from '@angular/cdk/overlay';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RecurrenceType } from '@lfx-one/shared/enums';
import { Meeting, MeetingHomeRow, MeetingOccurrence, PastMeeting, PublicMeetingResponse, PublicPastMeetingResponse } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { EMPTY, Observable, of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MeetingsHomeDeleteService } from '../../../services/meetings-home-delete.service';
import { MeetingsHomeEditService } from '../../../services/meetings-home-edit.service';
import { MeetingDetailsAgendaComponent } from '../agenda/meeting-details-agenda.component';
import { MeetingDetailsGuestsComponent } from '../guests/meeting-details-guests.component';
import { MeetingDetailsContext } from '../meeting-details.context';
import { MeetingDetailsSource } from '../meeting-details.source';
import { MeetingDetailsOccurrenceNavComponent } from '../occurrence-nav/meeting-details-occurrence-nav.component';
import { MeetingDetailsScheduleComponent } from '../schedule/meeting-details-schedule.component';
import { MeetingDetailsArtifactsService } from '../tools/meeting-details-artifacts.service';
import { MeetingDetailsOwnActionsComponent } from '../tools/own-actions/meeting-details-own-actions.component';
import { MeetingDetailsToolsComponent } from '../tools/meeting-details-tools.component';
import { MeetingDetailsBodyComponent } from './meeting-details-body.component';

@Component({ selector: 'lfx-meeting-details-own-actions', template: '' })
class OwnActionsStubComponent {}

@Component({
  selector:
    'lfx-meeting-details-occurrence-nav, lfx-meeting-details-schedule, lfx-meeting-details-tools, lfx-meeting-details-agenda, lfx-meeting-details-guests',
  template: '',
})
class SectionStubComponent {}

const MEETING = {
  id: 'mtg-1',
  title: 'Synthetic sync',
  duration: 30,
  organizer: true,
  project_name: 'Synthetic Project',
  project_slug: 'synthetic',
} as Meeting;
const ROW: MeetingHomeRow = {
  key: MEETING.id,
  meeting: MEETING,
  occurrence: null,
  title: MEETING.title,
  occurrenceId: null,
  startTime: '2050-01-01T09:00:00.000Z',
  durationMinutes: 30,
};

const configure = (
  row: MeetingHomeRow,
  extra: Partial<MeetingDetailsSource> = {},
  cancelOccurrence = vi.fn(),
  publicDetail$: Observable<PublicMeetingResponse> = EMPTY,
  pastDetail$: Observable<PublicPastMeetingResponse> = EMPTY
): void => {
  const source: MeetingDetailsSource = {
    row,
    tab: 'agenda',
    now: signal(new Date('2049-12-31T09:00:00.000Z')),
    upcomingRows: signal([]),
    hostRef: null,
    open: vi.fn(),
    applySummaryChange: vi.fn(),
    ...extra,
  };
  TestBed.configureTestingModule({
    providers: [
      MeetingDetailsContext,
      { provide: MeetingDetailsSource, useValue: source },
      { provide: MeetingDetailsArtifactsService, useValue: { flags: signal(null) } },
      {
        provide: MeetingService,
        useValue: {
          getMeetingDetail: () => of(row.meeting),
          getPublicMeeting: () => publicDetail$,
          getPublicPastMeeting: () => pastDetail$,
          removedRegistrationMeetingIds: signal(new Set<string>()),
          changedPastMeetingIds: signal(new Set<string>()),
        },
      },
      { provide: UserService, useValue: { authenticated: signal(true), viewerUsername: signal('synthetic-viewer'), confirmedMeetingRsvps: () => [] } },
      { provide: UiToastService, useValue: { show: vi.fn() } },
      { provide: MeetingsHomeEditService, useValue: { edit: vi.fn() } },
      { provide: MeetingsHomeDeleteService, useValue: { cancelOccurrence } },
      { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }) } },
      provideRouter([]),
    ],
  });
  TestBed.overrideComponent(MeetingDetailsBodyComponent, {
    remove: {
      imports: [
        MeetingDetailsAgendaComponent,
        MeetingDetailsGuestsComponent,
        MeetingDetailsOccurrenceNavComponent,
        MeetingDetailsOwnActionsComponent,
        MeetingDetailsScheduleComponent,
        MeetingDetailsToolsComponent,
      ],
    },
    add: { imports: [OwnActionsStubComponent, SectionStubComponent] },
  });
};

describe('MeetingDetailsBodyComponent', () => {
  it('renders as a page from a source alone, outside a drawer: an h1, and the project leading the header row', async () => {
    configure(ROW);

    const fixture = TestBed.createComponent(MeetingDetailsBodyComponent);
    await fixture.whenStable();
    const find = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

    expect(find('meeting-details-title')?.textContent?.trim()).toBe('Synthetic sync');
    expect(find('meeting-details-title')?.tagName).toBe('H1');
    // In two columns the side card sticks 24px under the page's top bar.
    expect(find('meeting-details-side')?.classList).toContain('@[720px]:sticky');
    expect(find('meeting-details-side')?.classList).toContain('@[720px]:top-[calc(var(--md-head)+var(--md-side-gap,20px))]');
    expect(find('meeting-details-body')?.parentElement?.classList).toContain('[--md-side-gap:24px]');
    // The stuck tabs keep 12px off the top bar's line.
    expect(find('meeting-details-body')?.parentElement?.classList).toContain('[--md-tabs-pad:12px]');
    expect(find('meeting-details-tabs')?.parentElement?.classList).toContain('pt-[var(--md-tabs-pad,0px)]');
    // Above the columns, so the side card starts level with the badges.
    expect(find('meeting-details-title-block')?.contains(find('meeting-details-title'))).toBe(false);
    expect(fixture.debugElement.query(By.css('[data-testid="meeting-details-copy-link"]')).componentInstance.variant()).toBe('tertiary');
    expect(find('meeting-details-header-compact')).toBeNull();
    expect(find('meeting-details-tabs')).not.toBeNull();
    expect(find('meeting-details-agenda')?.classList.contains('hidden')).toBe(false);
    expect(find('meeting-details-header')).not.toBeNull();
    expect(find('meeting-details-close')).toBeNull();

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const link = fixture.nativeElement.querySelector('[data-testid="meeting-details-header"] [data-testid="meeting-details-project"]') as HTMLElement;
    link.click();
    expect(navigate).toHaveBeenCalled();
  });

  it('shows the invited total and Meeting Hosts of a list row before Guests is visited, from the public detail (#6978)', async () => {
    const host = { host: true, first_name: 'Synthetic', last_name: 'Host', username: 'synthetic-host' };
    const detail = { ...MEETING, registrant_count: 7, roster_hosts: [host], can_view_guests: true } as Meeting;
    configure(ROW, {}, vi.fn(), of({ meeting: detail, project: {} as PublicMeetingResponse['project'], full_access: true, can_join: false }));
    const fixture = TestBed.createComponent(MeetingDetailsBodyComponent);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('lfx-meeting-details-guests')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="ui-tab-count-guests"]')?.textContent.trim()).toBe('7');
    expect(fixture.nativeElement.textContent).toContain('Synthetic Host');
  });

  it('mounts guests only on first visit, keeps them across tabs, and resets for another date', async () => {
    configure({
      ...ROW,
      meeting: { ...MEETING, registrant_count: 7, roster_hosts: [{ host: true, first_name: 'Synthetic', last_name: 'Host', username: 'synthetic-host' }] },
    });
    const fixture = TestBed.createComponent(MeetingDetailsBodyComponent);
    await fixture.whenStable();
    const context = TestBed.inject(MeetingDetailsContext);
    const guests = (): Element | null => fixture.nativeElement.querySelector('lfx-meeting-details-guests');
    expect(guests()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="ui-tab-count-guests"]')?.textContent.trim()).toBe('7');
    expect(fixture.nativeElement.textContent).toContain('Synthetic Host');
    context.tab.set('guests');
    await fixture.whenStable();
    const mounted = guests();
    expect(mounted).not.toBeNull();
    context.tab.set('agenda');
    await fixture.whenStable();
    expect(guests()).toBe(mounted);
    context.occurrence.set({ occurrence_id: 'next-date', start_time: '2050-01-08T09:00:00.000Z', duration: 30 } as MeetingOccurrence);
    await fixture.whenStable();
    expect(guests()).toBeNull();
    context.tab.set('guests');
    await fixture.whenStable();
    expect(guests()).not.toBeNull();
  });

  describe('an ended date before Participants is visited (#6978)', () => {
    const ENDED = { now: signal(new Date('2050-01-02T09:00:00.000Z')) };
    const host = { host: true, first_name: 'Synthetic', last_name: 'Host', username: 'synthetic-host' };

    it('shows the Meeting Hosts and count of its participants from the past detail', async () => {
      const past = { roster_hosts: [host], participant_count: 9 } as PastMeeting;
      configure(ROW, ENDED, vi.fn(), EMPTY, of({ meeting: past, project: {} as PublicPastMeetingResponse['project'], full_access: true }));
      const fixture = TestBed.createComponent(MeetingDetailsBodyComponent);
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelector('lfx-meeting-details-guests')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="ui-tab-count-guests"]')?.textContent.trim()).toBe('9');
      expect(fixture.nativeElement.textContent).toContain('Synthetic Host');
    });

    it('shows the Meeting Hosts the row carries for its own date while its past detail is unavailable', async () => {
      configure({ ...ROW, meeting: { ...MEETING, meeting_id: MEETING.id, scheduled_start_time: ROW.startTime, roster_hosts: [host] } as Meeting }, ENDED);
      const fixture = TestBed.createComponent(MeetingDetailsBodyComponent);
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).toContain('Synthetic Host');

      TestBed.inject(MeetingDetailsContext).occurrence.set({
        occurrence_id: 'earlier',
        start_time: '2049-12-25T09:00:00.000Z',
        duration: 30,
      } as MeetingOccurrence);
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).not.toContain('Synthetic Host');
    });

    it.each(['pending', 'failed', 'withheld'] as const)('does not reuse live hosts when the past detail is %s', async (result) => {
      const response$ = new Subject<PublicPastMeetingResponse>();
      configure(
        { ...ROW, meeting: { ...MEETING, roster_hosts: [host], participant_count: 7, attended_count: 3 } as Meeting },
        ENDED,
        vi.fn(),
        EMPTY,
        response$
      );
      const fixture = TestBed.createComponent(MeetingDetailsBodyComponent);
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).not.toContain('Synthetic Host');
      if (result === 'failed') response$.error(new Error('unavailable'));
      if (result === 'withheld') {
        response$.next({
          meeting: { participant_count: 7, attended_count: 3 } as PastMeeting,
          project: {} as PublicPastMeetingResponse['project'],
          full_access: true,
        });
      }
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).not.toContain('Synthetic Host');
    });

    it('counts a past row from its feed summary for its own date only', async () => {
      const pastRow = {
        ...MEETING,
        meeting_id: MEETING.id,
        scheduled_start_time: ROW.startTime,
        attendance_summary: { invited: 5, attended: 3 },
      } as unknown as Meeting;
      configure({ ...ROW, meeting: pastRow }, ENDED);
      const fixture = TestBed.createComponent(MeetingDetailsBodyComponent);
      await fixture.whenStable();
      const count = (): string | undefined => fixture.nativeElement.querySelector('[data-testid="ui-tab-count-guests"]')?.textContent.trim();
      expect(count()).toBe('5');

      TestBed.inject(MeetingDetailsContext).occurrence.set({
        occurrence_id: 'earlier',
        start_time: '2049-12-25T09:00:00.000Z',
        duration: 30,
      } as MeetingOccurrence);
      await fixture.whenStable();
      expect(count()).toBeUndefined();
    });
  });

  it('does not invent a count or hosts when enrichment is unavailable', async () => {
    configure(ROW);
    const fixture = TestBed.createComponent(MeetingDetailsBodyComponent);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-testid="ui-tab-count-guests"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('lfx-meeting-details-guests')).toBeNull();
  });

  it('marks a private, restricted meeting with solid icons, and fills Private like the badge in the list', async () => {
    configure({ ...ROW, meeting: { ...MEETING, visibility: 'private', restricted: true } as Meeting });

    const fixture = TestBed.createComponent(MeetingDetailsBodyComponent);
    await fixture.whenStable();
    const badge = (kind: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="meeting-details-visibility-${kind}"]`);

    expect(Array.from(badge('restricted')?.querySelector('i')?.classList ?? [])).toEqual(expect.arrayContaining(['fa-solid', 'fa-shield-halved']));
    expect(Array.from(badge('private')?.querySelector('i')?.classList ?? [])).toEqual(expect.arrayContaining(['fa-solid', 'fa-lock']));
    expect(badge('private')?.classList).toContain('!bg-gray-900');
    expect(badge('restricted')?.classList).not.toContain('!bg-gray-900');
  });

  describe('the ⋯ menu', () => {
    const settle = async (fixture: { whenStable: () => Promise<unknown> }): Promise<void> => {
      await fixture.whenStable();
      await new Promise<void>((resolve) => setTimeout(resolve, 30));
    };
    const openMenu = async (): Promise<HTMLElement> => {
      const fixture = TestBed.createComponent(MeetingDetailsBodyComponent);
      await settle(fixture);
      (fixture.nativeElement.querySelector('[data-testid="meeting-details-more"] button') as HTMLButtonElement).click();
      await settle(fixture);
      return TestBed.inject(OverlayContainer).getContainerElement();
    };

    it('offers the project calendar of a public meeting where the host provides it', async () => {
      const subscribeToCalendar = vi.fn();
      const meeting = { ...MEETING, organizer: false, visibility: 'public', project_uid: 'project-uid' } as Meeting;
      configure({ ...ROW, meeting }, { subscribeToCalendar });

      const overlay = await openMenu();
      (overlay.querySelector('[data-testid="meeting-details-subscribe-calendar"]') as HTMLElement).click();

      expect(subscribeToCalendar).toHaveBeenCalledWith(expect.objectContaining({ id: MEETING.id, project_uid: 'project-uid' }));
    });

    it.each([
      ['a private meeting', { visibility: 'private', project_uid: 'project-uid' }],
      ['a public meeting with no project', { visibility: 'public' }],
    ])('offers no project calendar for %s, even where the host provides it', async (_, fields) => {
      configure({ ...ROW, meeting: { ...MEETING, ...fields } as Meeting }, { subscribeToCalendar: vi.fn() });

      const overlay = await openMenu();

      expect(overlay.querySelector('[data-testid="meeting-details-edit"]')).not.toBeNull();
      expect(overlay.querySelector('[data-testid="meeting-details-subscribe-calendar"]')).toBeNull();
    });

    it('hands a cancelled date to the host', async () => {
      const occurrence = { occurrence_id: '2524640400', start_time: ROW.startTime, duration: 30 } as MeetingOccurrence;
      const meeting = { ...MEETING, recurrence: { type: RecurrenceType.WEEKLY, repeat_interval: 1 }, occurrences: [occurrence] } as unknown as Meeting;
      const occurrenceCancelled = vi.fn();
      configure(
        { ...ROW, meeting, occurrence, occurrenceId: occurrence.occurrence_id },
        { occurrenceCancelled },
        vi.fn(() => of(true))
      );

      const overlay = await openMenu();
      expect(overlay.querySelector('[data-testid="meeting-details-subscribe-calendar"]')).toBeNull();
      (overlay.querySelector('[data-testid="meeting-details-cancel-occurrence"]') as HTMLElement).click();

      expect(occurrenceCancelled).toHaveBeenCalledWith(expect.objectContaining({ id: MEETING.id }), occurrence);
    });
  });
});
