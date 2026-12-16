// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, DefaultUrlSerializer, provideRouter, Router } from '@angular/router';
import { MeetingCardComponent } from '@app/modules/meetings/components/meeting-card/meeting-card.component';
import { MeetingComposerService } from '@app/modules/meetings/meeting-composer/meeting-composer.service';
import { MeetingCreateMenuComponent } from '@app/modules/meetings/meeting-composer/meeting-create-menu.component';
import { ButtonComponent } from '@components/button/button.component';
import type {
  Lens,
  Meeting,
  MeetingDashboardView,
  MeetingResponseFilter,
  MeetingRollupFilterOptions,
  PaginatedResponse,
  PastMeeting,
  ProjectContext,
  User,
} from '@lfx-one/shared/interfaces';
import { LensService } from '@services/lens.service';
import { MeetingService } from '@services/meeting.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { EMPTY, of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingsDashboardComponent } from './meetings-dashboard.component';

/** Direct instances avoid FullCalendar rendering while exercising real shared HTTP caches. */
describe('MeetingsDashboardComponent — cached consumers', () => {
  let composer: MeetingComposerService;
  let users: UserService;
  let meetings: MeetingService;
  let http: HttpTestingController;
  let lens: WritableSignal<Lens>;
  let context: WritableSignal<ProjectContext | null>;
  const route = { snapshot: { queryParamMap: convertToParamMap({}) } };
  const serializer = new DefaultUrlSerializer();
  // The live address the dashboard rewrites; `ProjectContextService` may have moved `?project=` past the Router.
  const location = { path: vi.fn(() => '/project/meetings?project=scope'), replaceState: vi.fn() };
  const flush = (): void => TestBed.tick();
  const ids = (component: MeetingsDashboardComponent): string[] => component.filteredMeetings().map((m) => m.id);
  const row = (id: string, extra: Partial<Meeting> = {}): Meeting =>
    ({
      id,
      title: id,
      start_time: '2099-01-01T10:00:00Z',
      duration: 30,
      timezone: 'UTC',
      project_uid: 'child',
      parent_project_uid: 'foundation',
      meeting_type: 'Technical',
      is_invite_responses_enabled: true,
      my_rsvp: null,
      my_registrant_ids: ['synthetic-registrant'],
      ...extra,
    }) as Meeting;
  const response = (responseType: 'accepted' | 'declined' | 'maybe', scope: 'all' | 'single' = 'all'): NonNullable<Meeting['my_rsvp']> => ({
    id: `r-${responseType}`,
    meeting_id: 'synthetic-series',
    registrant_id: 'synthetic-registrant',
    username: 'viewer',
    email: 'synthetic@example.com',
    created_at: '2098-12-31T00:00:00Z',
    response_type: responseType,
    scope,
  });
  const owned = row('owned', { owner: { username: 'viewer' }, my_rsvp: response('accepted') });
  const pending = row('pending');
  const legacy = row('legacy', { is_invite_responses_enabled: false, organizer: true });
  const past = row('past-other', { start_time: '2098-01-01T10:00:00Z' }) as PastMeeting;
  const select = (component: MeetingsDashboardComponent, view: MeetingDashboardView): void => {
    component.onMeetingViewChange(view);
    flush();
  };
  const respond = (component: MeetingsDashboardComponent, filter: MeetingResponseFilter): void => {
    component.responseFilter.set(filter);
    flush();
  };
  const organize = (component: MeetingsDashboardComponent): void => {
    component.organizedByMe.set(true);
    flush();
  };
  const mount = (rows: Meeting[] = [owned, pending, legacy]): MeetingsDashboardComponent => {
    const component = TestBed.runInInjectionContext(() => new MeetingsDashboardComponent());
    flush();
    const request = http.expectOne('/api/user/meetings');
    expect(request.request.method).toBe('GET');
    request.flush(rows);
    flush();
    return component;
  };

  beforeEach(async () => {
    lens = signal<Lens>('me');
    context = signal<ProjectContext | null>(null);
    route.snapshot.queryParamMap = convertToParamMap({});
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        MeetingComposerService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: LensService, useValue: { activeLens: lens } },
        { provide: ProjectContextService, useValue: { activeContext: context, canWrite: signal(true), canWriteMeetings: signal(true) } },
        { provide: PersonaService, useValue: { personaLoaded: signal(true), hasBoardRole: signal(true), hasProjectRole: signal(true) } },
        {
          provide: Router,
          useValue: {
            navigate: vi.fn(),
            getCurrentNavigation: () => null,
            parseUrl: (url: string) => serializer.parse(url),
            serializeUrl: (tree: ReturnType<DefaultUrlSerializer['parse']>) => serializer.serialize(tree),
          },
        },
        { provide: ActivatedRoute, useValue: route },
        { provide: Location, useValue: location },
        { provide: DialogService, useValue: { open: vi.fn() } },
      ],
    });
    TestBed.overrideComponent(MeetingCardComponent, { set: { template: '', imports: [] } });
    await TestBed.compileComponents();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2098-12-31T10:00:00Z'));
    location.replaceState.mockClear();
    location.path.mockReturnValue('/project/meetings?project=scope');
    users = TestBed.inject(UserService);
    users.user.set({ username: 'alias', 'https://sso.linuxfoundation.org/claims/username': 'viewer' } as User);
    users.authenticated.set(true);
    meetings = TestBed.inject(MeetingService);
    vi.spyOn(meetings, 'clearPastMeetingRecordingCache');
    vi.spyOn(meetings, 'getPastMeetingRecording').mockReturnValue(EMPTY);
    vi.spyOn(meetings, 'getMeetingsByProjectPaginated').mockReturnValue(of({ data: [], page_token: undefined }));
    vi.spyOn(meetings, 'getPastMeetingsByProjectPaginated').mockReturnValue(of({ data: [], page_token: undefined }));
    vi.spyOn(meetings, 'getMeetingsCountByProject').mockReturnValue(of(0));
    vi.spyOn(meetings, 'getPastMeetingsCountByProject').mockReturnValue(of(0));
    vi.spyOn(meetings, 'getRollupProjectsPreference').mockReturnValue(of(null));
    vi.spyOn(meetings, 'saveRollupProjectsPreference').mockReturnValue(of(true));
    vi.spyOn(meetings, 'getRollupFilterOptions').mockReturnValue(
      of({
        projects: [
          { uid: 'scope', name: 'Synthetic scope', slug: 'scope' },
          { uid: 'child', name: 'Child project', slug: 'child' },
        ],
        groups: [
          { uid: 'board', name: 'Board', category: 'Board', project_uid: 'scope' },
          { uid: 'wg', name: 'Working group', category: 'Working Group', project_uid: 'child' },
        ],
        complete: true,
      })
    );
    composer = TestBed.inject(MeetingComposerService);
    http = TestBed.inject(HttpTestingController);
    flush();
  });
  afterEach(() => {
    for (const request of http.match('/api/profile')) request.flush({ profile: {} });
    http.verify();
    vi.useRealTimers();
  });

  it.each(['upcoming', 'past'] as const)('recovers a failed %s read when a successful save explicitly refreshes the list', (view) => {
    route.snapshot.queryParamMap = convertToParamMap(view === 'past' ? { time: 'past' } : {});
    const component = TestBed.runInInjectionContext(() => new MeetingsDashboardComponent());
    const endpoint = view === 'past' ? '/api/user/past-meetings' : '/api/user/meetings';
    flush();
    http.expectOne(endpoint).flush({}, { status: 500, statusText: 'Internal Server Error' });
    flush();
    expect(ids(component)).toEqual([]);

    composer.notifySaved();
    flush();
    const fresh = view === 'past' ? { ...past, id: 'recovered-past' } : row('recovered-upcoming', { owner: { username: 'viewer' } });
    http.expectOne(endpoint).flush([fresh]);
    flush();
    expect(ids(component)).toEqual([fresh.id]);
    expect(view === 'past' ? component.pastMeetingsLoading() : component.meetingsLoading()).toBe(false);
    if (view === 'upcoming') {
      expect(component['pendingRsvpCount']()).toBe(1);
      expect(component['organizerCount']()).toBe(1);
    }
  });

  it('combines response and organizer criteria without changing the time period or fetching again', () => {
    const component = mount([owned, pending, legacy, row('owned-pending', { owner: { username: 'viewer' } }), row('maybe', { my_rsvp: response('maybe') })]);
    organize(component);
    expect(ids(component)).toEqual(['owned', 'owned-pending']);
    respond(component, 'pending');
    expect(ids(component)).toEqual(['owned-pending']);
    expect(component.meetingView()).toBe('upcoming');
    respond(component, 'accepted');
    expect(ids(component)).toEqual(['owned']);
    component.organizedByMe.set(false);
    respond(component, 'maybe');
    expect(ids(component)).toEqual(['maybe']);
    respond(component, 'all');
    expect(ids(component)).toEqual(['owned', 'pending', 'legacy', 'owned-pending', 'maybe']);
    http.expectNone('/api/user/meetings');
    organize(component);
    component.onPendingRsvpStatClick();
    flush();
    expect(component.organizedByMe()).toBe(false);
    expect(ids(component)).toEqual(['pending', 'owned-pending']);
  });

  it('opens the response queue from Past using upcoming data, not historical responses', () => {
    route.snapshot.queryParamMap = convertToParamMap({ time: 'past', keep: 'yes' });
    const component = TestBed.runInInjectionContext(() => new MeetingsDashboardComponent());
    flush();
    http.expectNone('/api/user/meetings');
    http.expectOne('/api/user/past-meetings').flush([past]);
    flush();
    component.onPendingRsvpStatClick();
    flush();
    http.expectOne('/api/user/meetings').flush([owned, pending]);
    flush();
    expect(component.meetingView()).toBe('upcoming');
    expect(ids(component)).toEqual(['pending']);
  });

  it('keeps counts before secondary criteria and clears upcoming-only filters when switching to history', () => {
    const component = mount([owned, pending, row('other', { project_uid: 'elsewhere', parent_project_uid: 'elsewhere' }), legacy]);
    component.searchQuery.set('pending');
    component.onMeetingTypeChange('Technical');
    component.onFoundationFilterChange('foundation');
    component.onProjectFilterChange('child');
    component.hideDeclined.set(true);
    flush();
    vi.advanceTimersByTime(300);
    respond(component, 'pending');
    expect(ids(component)).toEqual(['pending']);
    expect(component['pendingRsvpCount']()).toBe(2);
    expect(component['organizerCount']()).toBe(1);
    organize(component);
    expect(ids(component)).toEqual([]);
    expect(component['isFiltered']()).toBe(true);
    select(component, 'past');
    http.expectOne('/api/user/past-meetings').flush([past]);
    flush();
    expect([component.searchQuery(), component.meetingTypeFilter()]).toEqual(['pending', 'Technical']);
    expect([component.foundationFilter(), component.projectFilter(), component.hideDeclined(), component.responseFilter(), component.organizedByMe()]).toEqual([
      null,
      null,
      false,
      'all',
      false,
    ]);
    component.resetFilters();
    flush();
    vi.advanceTimersByTime(300);
    flush();
    expect(component.meetingView()).toBe('past');
    expect(ids(component)).toEqual(['past-other']);
    select(component, 'upcoming');
    organize(component);
    respond(component, 'pending');
    component.resetFilters();
    flush();
    expect(ids(component)).toEqual(['owned', 'pending', 'other', 'legacy']);
    expect(component.responseFilter()).toBe('all');
    expect(component.organizedByMe()).toBe(false);
  });

  it('resolves late canonical identity, not a conflicting alias or inherited management, and follows ownership transfer', () => {
    users.user.set({ username: 'alias' } as User);
    flush();
    const component = mount([
      owned,
      row('alias-owned', { owner: { username: 'alias' } }),
      legacy,
      row('creator', { created_by: { username: 'auth0|VIEWER', email: 'synthetic@example.com' } }),
    ]);
    organize(component);
    expect(ids(component)).toEqual(['alias-owned']);
    users.user.set({ username: 'alias', 'https://sso.linuxfoundation.org/claims/username': ' Viewer ' } as User);
    flush();
    expect(ids(component)).toEqual([]);
    http
      .expectOne('/api/user/meetings')
      .flush([
        owned,
        row('alias-owned', { owner: { username: 'alias' } }),
        legacy,
        row('creator', { created_by: { username: 'auth0|VIEWER', email: 'synthetic@example.com' } }),
      ]);
    flush();
    expect(ids(component)).toEqual(['owned', 'creator']);
    expect(component['organizerCount']()).toBe(2);
    http.expectNone('/api/user/meetings');
    users.refreshUserMeetings();
    http
      .expectOne('/api/user/meetings')
      .flush([
        { ...owned, owner: { username: 'new-owner' }, created_by: { username: 'viewer', email: 'synthetic@example.com' } },
        row('transferred-in', { owner: { username: 'viewer' }, created_by: { username: 'other', email: 'other@example.com' } }),
      ]);
    flush();
    expect(ids(component)).toEqual(['transferred-in']);
    expect(component['organizerCount']()).toBe(1);
  });

  it('settles unresolved organizer membership when a canonical LFID arrives after cached rows', () => {
    users.user.set(null);
    flush();
    const component = mount();
    organize(component);
    expect(ids(component)).toEqual([]);
    expect(component['organizerCount']()).toBe(0);
    users.user.set({ 'https://sso.linuxfoundation.org/claims/username': 'viewer' } as User);
    flush();
    expect(ids(component)).toEqual([]);
    http.expectOne('/api/user/meetings').flush([owned, pending, legacy]);
    flush();
    expect(ids(component)).toEqual(['owned']);
    expect(component['organizerCount']()).toBe(1);
    http.expectNone('/api/user/meetings');
  });

  it.each(['upcoming', 'past'] as const)('isolates %s rows when the canonical LFID changes but the alias does not', (view) => {
    route.snapshot.queryParamMap = convertToParamMap(view === 'past' ? { time: 'past' } : {});
    const endpoint = view === 'past' ? '/api/user/past-meetings' : '/api/user/meetings';
    const initialRow = view === 'past' ? past : pending;
    const component = TestBed.runInInjectionContext(() => new MeetingsDashboardComponent());
    flush();
    http.expectOne(endpoint).flush([initialRow]);
    flush();
    expect(ids(component)).toEqual([initialRow.id]);

    users.user.set({ username: 'alias', 'https://sso.linuxfoundation.org/claims/username': 'next-viewer' } as User);
    flush();
    const replacement = http.expectOne(endpoint);
    expect(ids(component)).toEqual([]);
    expect(view === 'past' ? component.pastMeetingsLoading() : component.meetingsLoading()).toBe(true);
    const nextRow = { ...initialRow, id: 'next-viewer-row' };
    replacement.flush([nextRow]);
    flush();
    expect(ids(component)).toEqual(['next-viewer-row']);
    expect(view === 'past' ? component.pastMeetingsLoading() : component.meetingsLoading()).toBe(false);

    users.user.set({ username: 'changed-alias', 'https://sso.linuxfoundation.org/claims/username': 'next-viewer' } as User);
    flush();
    http.expectNone(endpoint);
    expect(ids(component)).toEqual(['next-viewer-row']);
  });

  it('matches the foundation and its children, but not sub-foundations or unrelated projects', () => {
    const component = mount([
      pending,
      row('foundation', { project_uid: 'foundation', is_foundation: true }),
      row('subfoundation', { project_uid: 'subfoundation', is_foundation: true }),
      row('other', { project_uid: 'other', parent_project_uid: 'unrelated' }),
    ]);
    component.onFoundationFilterChange('foundation');
    flush();
    respond(component, 'pending');
    expect(ids(component)).toEqual(['pending', 'foundation']);
    component.onProjectFilterChange('other');
    flush();
    expect(ids(component)).toEqual(['other']);
  });

  it('shows only accepted meetings when the Accepted filter is on, and clears it on reset', () => {
    const component = mount([owned, pending, row('single-declined', { my_rsvp: response('declined', 'single') })]);

    respond(component, 'accepted');
    expect(ids(component)).toEqual(['owned']);
    expect(component['acceptedCount']()).toBe(1);

    component.resetFilters();
    flush();
    expect(component.responseFilter()).toBe('all');
    expect(ids(component)).toEqual(['owned', 'pending', 'single-declined']);
  });

  it('keeps unavailable and RSVP-disabled rows in All meetings without classifying them as responses', () => {
    const component = mount([
      row('unknown', { my_rsvp: undefined }),
      pending,
      owned,
      row('maybe', { my_rsvp: response('maybe') }),
      row('declined', { my_rsvp: response('declined') }),
      legacy,
      row('disabled-unknown', { is_invite_responses_enabled: false, my_rsvp: undefined }),
    ]);

    expect(ids(component)).toEqual(['unknown', 'pending', 'owned', 'maybe', 'declined', 'legacy', 'disabled-unknown']);
    expect(component['allMeetingsCount']()).toBe(7);
    expect(component['pendingRsvpCount']()).toBe(1);
    expect(component['acceptedCount']()).toBe(1);
    expect(component['maybeCount']()).toBe(1);
    expect(component['declinedCount']()).toBe(1);

    respond(component, 'pending');
    expect(ids(component)).toEqual(['pending']);
    respond(component, 'accepted');
    expect(ids(component)).toEqual(['owned']);
    respond(component, 'maybe');
    expect(ids(component)).toEqual(['maybe']);
    respond(component, 'declined');
    expect(ids(component)).toEqual(['declined']);
    respond(component, 'all');
    expect(ids(component)).toEqual(['unknown', 'pending', 'owned', 'maybe', 'declined', 'legacy', 'disabled-unknown']);
    http.expectNone('/api/user/meetings');
  });

  it('keeps an organizer card mounted after self-removal and hides removed invitees without reloading the list', () => {
    const organizer = row('organizer', { organizer: true, invited: true, registrant_count: 3 });
    const invitee = row('invitee', { organizer: false, invited: true });
    const dashboard = mount([organizer, invitee]);
    vi.spyOn(meetings, 'getMeetingAttachments').mockReturnValue(of([]));
    const fixture = TestBed.createComponent(MeetingCardComponent);
    fixture.componentRef.setInput('meetingInput', organizer);
    fixture.detectChanges();
    flush();
    const card = fixture.componentInstance;
    const refresh = vi.spyOn(dashboard, 'refreshMeetings');
    card.meetingDeleted.subscribe(() => dashboard.refreshMeetings());
    const confirmation = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
    card.confirmLeaveMeeting();
    confirmation.mock.calls[0][0].accept?.();
    http.expectOne('/api/meetings/organizer/registrants/self').flush({ removed_registrant_ids: ['synthetic-registrant'], remaining_registrant_ids: [] });
    flush();
    expect(card.guestCount()).toBe(2);
    expect(fixture.componentInstance).toBe(card);
    expect(refresh).not.toHaveBeenCalled();
    expect(dashboard.meetingsLoading()).toBe(false);
    expect(ids(dashboard)).toEqual(['organizer', 'invitee']);
    http.expectNone('/api/user/meetings');

    meetings.markRegistrationRemoved('invitee', ['synthetic-registrant']);
    flush();
    expect(ids(dashboard)).toEqual(['organizer']);
    expect(dashboard.meetingsLoading()).toBe(false);
    expect(card.guestCount()).toBe(2);
    fixture.destroy();
  });

  it('keeps meetings without an active registration in All meetings but out of Needs response', () => {
    const component = mount([pending, row('organizer-only', { organizer: true, my_registrant_ids: [] })]);

    expect(ids(component)).toEqual(['pending', 'organizer-only']);
    expect(component['pendingRsvpCount']()).toBe(1);
    respond(component, 'pending');
    expect(ids(component)).toEqual(['pending']);
  });

  it('keeps a retained answer for another date in Needs response while registration IDs are unavailable', () => {
    const nextId = String(Date.parse('2099-01-01T12:00:00Z') / 1000);
    const component = mount([
      row('series', {
        recurrence: { type: 1, repeat_interval: 1 },
        occurrences: [{ occurrence_id: nextId, start_time: '2099-01-01T12:00:00Z', duration: 30 }],
        my_rsvp: undefined,
        my_registrant_ids: undefined,
      }),
    ]);
    expect(component['pendingRsvpCount']()).toBe(0);

    users.recordConfirmedMeetingRsvp({ ...response('declined', 'single'), meeting_id: 'series', occurrence_id: String(Number(nextId) - 86400) });
    flush();
    expect(component['pendingRsvpCount']()).toBe(1);
    respond(component, 'pending');
    expect(ids(component)).toEqual(['series']);
  });

  it.each(['pending', 'accepted', 'maybe', 'declined'] as const)('reclassifies an unavailable RSVP as %s when a refresh recovers enrichment', (answer) => {
    const unknown = row('unknown', { my_rsvp: undefined });
    const component = mount([unknown]);

    expect(ids(component)).toEqual(['unknown']);
    expect(component['allMeetingsCount']()).toBe(1);
    expect(component['pendingRsvpCount']()).toBe(0);
    expect(component['acceptedCount']()).toBe(0);
    expect(component['maybeCount']()).toBe(0);
    expect(component['declinedCount']()).toBe(0);
    respond(component, answer);
    expect(ids(component)).toEqual([]);

    users.refreshUserMeetings();
    http.expectOne('/api/user/meetings').flush([{ ...unknown, my_rsvp: answer === 'pending' ? null : response(answer) }]);
    flush();

    expect(component.responseFilter()).toBe(answer);
    expect(ids(component)).toEqual(['unknown']);
    expect(component['allMeetingsCount']()).toBe(1);
    expect(component['pendingRsvpCount']()).toBe(answer === 'pending' ? 1 : 0);
    expect(component['acceptedCount']()).toBe(answer === 'accepted' ? 1 : 0);
    expect(component['maybeCount']()).toBe(answer === 'maybe' ? 1 : 0);
    expect(component['declinedCount']()).toBe(answer === 'declined' ? 1 : 0);
    respond(component, 'all');
    expect(ids(component)).toEqual(['unknown']);
  });

  it('counts and filters Accepted only when the RSVP applies to the current recurring date', () => {
    const nextId = String(Date.parse('2099-01-01T12:00:00Z') / 1000);
    const recurring = {
      recurrence: { type: 1, repeat_interval: 1 },
      occurrences: [{ occurrence_id: nextId, start_time: '2099-01-01T12:00:00Z', duration: 30 }],
    };
    const component = mount([
      owned,
      row('accepted-other-date', {
        ...recurring,
        my_rsvp: { ...response('accepted', 'single'), occurrence_id: String(Number(nextId) - 86400) },
      }),
      row('accepted-next-date', { ...recurring, my_rsvp: { ...response('accepted', 'single'), occurrence_id: nextId } }),
      row('accepted-series', { ...recurring, my_rsvp: response('accepted') }),
      row('maybe-next-date', { ...recurring, my_rsvp: { ...response('maybe', 'single'), occurrence_id: nextId } }),
    ]);

    expect(component['acceptedCount']()).toBe(3);
    respond(component, 'accepted');
    expect(ids(component)).toEqual(['owned', 'accepted-next-date', 'accepted-series']);
    respond(component, 'pending');
    expect(ids(component)).toEqual(['accepted-other-date']);
    expect(component['acceptedCount']()).toBe(3);
    http.expectNone('/api/user/meetings');
  });

  it.each(['accepted', 'maybe', 'declined'] as const)('only applies all-date %s responses when a recurring date is unresolved', (answer) => {
    const recurring = { recurrence: { type: 1, repeat_interval: 1 }, occurrences: [] };
    const component = mount([
      row('single-date', { ...recurring, my_rsvp: { ...response(answer, 'single'), occurrence_id: '4070952000' } }),
      row('following-dates', { ...recurring, my_rsvp: { ...response(answer), scope: 'this_and_following', occurrence_id: '4070952000' } }),
      row('all-dates', { ...recurring, my_rsvp: response(answer) }),
    ]);

    expect(component['pendingRsvpCount']()).toBe(2);
    expect(component['acceptedCount']()).toBe(answer === 'accepted' ? 1 : 0);
    expect(component['allMeetingsCount']()).toBe(3);
    expect(component['maybeCount']()).toBe(answer === 'maybe' ? 1 : 0);
    expect(component['declinedCount']()).toBe(answer === 'declined' ? 1 : 0);
    respond(component, answer);
    expect(ids(component)).toEqual(['all-dates']);
    respond(component, 'pending');
    expect(ids(component)).toEqual(['single-date', 'following-dates']);
  });

  it.each(['single', 'this_and_following'] as const)('retains a confirmed all-date answer when a newer %s answer loses its date context', (scope) => {
    const series = row('series', {
      recurrence: { type: 1, repeat_interval: 1 },
      occurrences: [{ occurrence_id: '4071031200', start_time: '2099-01-02T10:00:00Z', duration: 30 }],
    });
    const component = mount([series]);
    users.recordConfirmedMeetingRsvp({ ...response('accepted'), meeting_id: series.id, updated_at: '2098-12-31T10:00:00Z' });
    users.recordConfirmedMeetingRsvp({
      ...response('declined'),
      meeting_id: series.id,
      scope,
      occurrence_id: '4071031200',
      updated_at: '2098-12-31T11:00:00Z',
    });
    respond(component, 'declined');
    expect(ids(component)).toEqual(['series']);

    users.refreshUserMeetings();
    http.expectOne('/api/user/meetings').flush([{ ...series, occurrences: [] }]);
    flush();

    respond(component, 'accepted');
    expect(ids(component)).toEqual(['series']);
    expect(component['acceptedCount']()).toBe(1);
    expect(component['pendingRsvpCount']()).toBe(0);
    respond(component, 'declined');
    expect(ids(component)).toEqual([]);
  });

  it('clears the Accepted filter when switching time tabs', () => {
    const component = mount();
    respond(component, 'accepted');
    expect(ids(component)).toEqual(['owned']);

    select(component, 'past');
    http.expectOne('/api/user/past-meetings').flush([past]);
    flush();
    expect(component.responseFilter()).toBe('all');
    expect(ids(component)).toEqual(['past-other']);
  });

  it('drops a removed meeting and its counts even when a stale refetch returns it', () => {
    const rows = [owned, pending, row('later', { start_time: '2099-03-01T10:00:00Z', my_rsvp: response('accepted') })];
    const component = mount(rows);
    expect(ids(component)).toEqual(['owned', 'pending', 'later']);
    expect(component['pendingRsvpCount']()).toBe(1);
    expect(component['nextWindowCount']()).toBe(2);

    meetings.markRegistrationRemoved('pending');
    flush();
    expect(ids(component)).toEqual(['owned', 'later']);
    expect(component['pendingRsvpCount']()).toBe(0);
    expect(component['nextWindowCount']()).toBe(1);
    expect(component['organizerCount']()).toBe(1);

    users.refreshUserMeetings();
    http.expectOne('/api/user/meetings').flush(rows);
    flush();
    expect(ids(component)).toEqual(['owned', 'later']);
    expect(component['pendingRsvpCount']()).toBe(0);

    respond(component, 'pending');
    expect(ids(component)).toEqual([]);
  });

  it('keeps a removed meeting the viewer organizes', () => {
    const organized = row('organized', { owner: { username: 'viewer' }, organizer: true });
    meetings.markRegistrationRemoved('organized');
    const component = mount([organized, pending]);

    expect(ids(component)).toEqual(['organized', 'pending']);
    expect(component['pendingRsvpCount']()).toBe(2);
    expect(component['organizerCount']()).toBe(1);
    organize(component);
    expect(ids(component)).toEqual(['organized']);
  });

  it('keeps declines findable, excludes only all-date declines on request, and preserves single-date series', () => {
    const occurrence = (id: string, status?: string) => ({ occurrence_id: id, start_time: '2099-01-01T12:00:00Z', duration: 30, status });
    const component = mount([
      row('declined', { my_rsvp: response('declined') }),
      row('single', { my_rsvp: response('declined', 'single') }),
      row('organized-declined', { owner: { username: 'viewer' }, my_rsvp: response('declined') }),
      row('cancelled', { occurrences: [occurrence('cancelled', 'cancel')] }),
      row('series-pending', { occurrences: [occurrence('cancelled', 'cancel'), occurrence('active')] }),
    ]);
    expect(ids(component)).toEqual(['declined', 'single', 'organized-declined', 'series-pending']);
    component.hideDeclined.set(true);
    flush();
    expect(ids(component)).toEqual(['single', 'organized-declined', 'series-pending']);
    respond(component, 'declined');
    expect(ids(component)).toEqual(['declined', 'single', 'organized-declined']);
    component.resetFilters();
    flush();
    expect(ids(component)).toContain('declined');
  });

  it('does not treat a response for a different recurring date as the next date response', () => {
    const nextId = String(Date.parse('2099-01-01T12:00:00Z') / 1000);
    const component = mount([
      row('series', {
        recurrence: { type: 1, repeat_interval: 1 },
        occurrences: [{ occurrence_id: nextId, start_time: '2099-01-01T12:00:00Z', duration: 30 }],
        my_rsvp: { ...response('declined', 'single'), occurrence_id: String(Number(nextId) - 86400) },
      }),
    ]);
    respond(component, 'pending');
    expect(ids(component)).toEqual(['series']);
    respond(component, 'declined');
    expect(ids(component)).toEqual([]);
    users.recordConfirmedMeetingRsvp({ ...response('declined', 'single'), meeting_id: 'series', occurrence_id: nextId });
    flush();
    expect(ids(component)).toEqual(['series']);
    respond(component, 'pending');
    expect(ids(component)).toEqual([]);
  });

  it('retains a confirmed answer across late canonical LFID arrival without sharing it with another subject', () => {
    users.user.set({ sub: 'synthetic-a', username: 'alias' } as User);
    flush();
    const component = mount([pending]);
    users.recordConfirmedMeetingRsvp({ ...response('accepted'), meeting_id: pending.id });
    respond(component, 'accepted');
    expect(ids(component)).toEqual([pending.id]);

    users.user.update((user) => ({ ...user!, 'https://sso.linuxfoundation.org/claims/username': 'viewer' }));
    flush();
    http.expectOne('/api/user/meetings').flush([pending]);
    flush();
    expect(ids(component)).toEqual([pending.id]);
    respond(component, 'pending');
    expect(ids(component)).toEqual([]);

    users.user.set({ sub: 'synthetic-b', 'https://sso.linuxfoundation.org/claims/username': 'other-viewer' } as User);
    flush();
    http.expectOne('/api/user/meetings').flush([pending]);
    flush();
    expect(ids(component)).toEqual([pending.id]);
    respond(component, 'accepted');
    expect(ids(component)).toEqual([]);
  });

  it('clears and refetches personal rows when the subject changes without LFID claims', () => {
    users.user.set({ sub: 'synthetic-a' } as User);
    flush();
    const component = mount([pending]);
    expect(ids(component)).toEqual([pending.id]);

    users.user.set({ sub: 'synthetic-b' } as User);
    flush();
    expect(ids(component)).toEqual([]);
    http.expectOne('/api/user/meetings').flush([legacy]);
    flush();
    expect(ids(component)).toEqual([legacy.id]);
  });

  it('keeps a successful No response out of the response queue while a stale index is refreshing', () => {
    const component = mount([pending]);
    respond(component, 'pending');
    users.recordConfirmedMeetingRsvp({ ...response('declined'), meeting_id: pending.id });
    flush();
    expect(ids(component)).toEqual([]);
    users.refreshUserMeetings();
    http.expectOne('/api/user/meetings').flush([pending]);
    flush();
    expect(ids(component)).toEqual([]);
    respond(component, 'all');
    expect(ids(component)).toEqual(['pending']);
    respond(component, 'declined');
    expect(ids(component)).toEqual(['pending']);
    const newer = { ...response('accepted'), meeting_id: pending.id, modified_at: '2099-01-01T00:00:00Z' };
    users.refreshUserMeetings();
    http.expectOne('/api/user/meetings').flush([{ ...pending, my_rsvp: newer }]);
    flush();
    expect(ids(component)).toEqual([]);
    respond(component, 'accepted');
    expect(ids(component)).toEqual(['pending']);
  });

  it.each(['collection', 'cancellation', 'failure'] as const)('refreshes shared HTTP consumers only after a successful composer %s', (change) => {
    const initial = row('editable', {
      owner: { username: 'viewer' },
      occurrences: [{ occurrence_id: 'date', start_time: '2099-01-01T10:00:00Z', duration: 30 }],
    });
    const component = mount([initial]);
    let cached: Meeting[] = [];
    const upcoming = users.getUserMeetings().subscribe((rows) => (cached = rows));
    const history = users.getUserPastMeetings().subscribe();
    const latest = users.getUserLatestPastMeetings().subscribe();
    http.expectOne('/api/user/past-meetings').flush([past]);
    http.expectOne('/api/user/latest-past-meetings').flush([past]);
    respond(component, 'pending');
    expect(ids(component)).toEqual(['editable']);
    const failed = vi.fn();
    meetings
      .updateMeeting('editable', {
        title: 'Edited',
        project_uid: initial.project_uid,
        start_time: initial.start_time,
        duration: initial.duration,
        timezone: initial.timezone,
      })
      .subscribe({ next: () => composer.notifySaved(), error: failed });
    const write = http.expectOne('/api/meetings/editable');
    if (change === 'failure') {
      write.flush({}, { status: 403, statusText: 'Forbidden' });
      flush();
      expect(failed).toHaveBeenCalledOnce();
      expect(composer.saveCount()).toBe(0);
      http.expectNone('/api/user/meetings');
      http.expectNone('/api/user/past-meetings');
      http.expectNone('/api/user/latest-past-meetings');
      expect(ids(component)).toEqual(['editable']);
      expect(component['pendingRsvpCount']()).toBe(1);
      expect(component['organizerCount']()).toBe(1);
      expect(cached).toEqual([initial]);
    } else {
      write.flush(null);
      flush();
      expect(composer.saveCount()).toBe(1);
      const fresh =
        change === 'collection'
          ? { ...initial, is_invite_responses_enabled: false }
          : { ...initial, occurrences: [{ ...initial.occurrences![0], status: 'cancel' }] };
      http.expectOne('/api/user/meetings').flush([fresh]);
      http.expectOne('/api/user/past-meetings').flush([past]);
      http.expectOne('/api/user/latest-past-meetings').flush([past]);
      flush();
      expect(cached).toEqual([fresh]);
      expect(ids(component)).toEqual([]);
      expect(component['pendingRsvpCount']()).toBe(0);
      expect(component['organizerCount']()).toBe(change === 'collection' ? 1 : 0);
      component.responseFilter.set('all');
      organize(component);
      expect(ids(component)).toEqual(change === 'collection' ? ['editable'] : []);
      http.expectNone('/api/user/meetings');
    }
    expect(meetings.clearPastMeetingRecordingCache).not.toHaveBeenCalled();
    upcoming.unsubscribe();
    history.unsubscribe();
    latest.unsubscribe();
  });

  it('ignores pre-mount saves and coalesces a signal flush, while card mutations clear recordings and fetch each cache once', () => {
    composer.notifySaved();
    const component = mount();
    http.expectNone('/api/user/meetings');
    composer.notifySaved();
    composer.notifySaved();
    flush();
    http.expectOne('/api/user/meetings').flush([pending]);
    flush();
    expect(ids(component)).toEqual(['pending']);
    expect(meetings.clearPastMeetingRecordingCache).not.toHaveBeenCalled();
    component.refreshMeetings();
    http.expectOne('/api/user/meetings').flush([owned]);
    flush();
    expect(ids(component)).toEqual(['owned']);
    expect(meetings.clearPastMeetingRecordingCache).toHaveBeenCalledOnce();
  });

  it.each(['foundation', 'project'] as const)('refreshes the %s list without refetching retained personal caches', (nextLens) => {
    const component = mount();
    const history = users.getUserPastMeetings().subscribe();
    const latest = users.getUserLatestPastMeetings().subscribe();
    http.expectOne('/api/user/past-meetings').flush([past]);
    http.expectOne('/api/user/latest-past-meetings').flush([past]);
    context.set({ uid: 'scope', name: 'Synthetic scope' } as ProjectContext);
    lens.set(nextLens);
    flush();
    vi.mocked(meetings.getMeetingsByProjectPaginated).mockReturnValue(of({ data: [row('updated-scoped')] }));
    component.refreshMeetings();
    flush();
    expect(ids(component)).toEqual(['updated-scoped']);
    http.expectNone('/api/user/meetings');
    http.expectNone('/api/user/past-meetings');
    http.expectNone('/api/user/latest-past-meetings');
    history.unsubscribe();
    latest.unsubscribe();
  });

  it.each([
    ['upcoming', 'foundation'],
    ['upcoming', 'project'],
    ['past', 'foundation'],
    ['past', 'project'],
  ] as const)('clears personal %s rows while %s loads without letting inactive emissions erase scoped pages', (view, nextLens) => {
    vi.mocked(meetings.getMeetingsByProjectPaginated).mockRestore();
    vi.mocked(meetings.getPastMeetingsByProjectPaginated).mockRestore();
    route.snapshot.queryParamMap = convertToParamMap(view === 'past' ? { time: 'past' } : {});
    const personalEndpoint = view === 'past' ? '/api/user/past-meetings' : '/api/user/meetings';
    const scopedEndpoint = view === 'past' ? '/api/past-meetings' : '/api/meetings';
    const personalRow = view === 'past' ? past : pending;
    const scopedRows = ['scoped-first', 'scoped-second'].map((id) => row(id, { start_time: personalRow.start_time }));
    const component = TestBed.runInInjectionContext(() => new MeetingsDashboardComponent());
    flush();
    http.expectOne(personalEndpoint).flush([personalRow]);
    flush();
    expect(ids(component)).toEqual([personalRow.id]);

    // Keep a real personal-cache consumer alive so it can refresh after this dashboard leaves Me.
    const personalRows: (Meeting | PastMeeting)[][] = [];
    const personalSubscription = (view === 'past' ? users.getUserPastMeetings() : users.getUserMeetings()).subscribe((rows) => personalRows.push(rows));
    context.set({ uid: 'scope', name: 'Synthetic scope' } as ProjectContext);
    lens.set(nextLens);
    flush();
    const firstPages = http.match((request) => request.url === scopedEndpoint && !request.params.has('page_token'));
    expect(firstPages).toHaveLength(2); // List and full calendar/stat source.
    expect(view === 'past' ? component.pastMeetingsLoading() : component.meetingsLoading()).toBe(true);
    expect(ids(component)).toEqual([]);
    expect(component.hasMore()).toBe(false);
    for (const request of firstPages) request.flush({ data: [scopedRows[0]], page_token: 'next' });
    // Upcoming's list source now loads all pages up front (#7179); Past's list source still needs an
    // explicit loadMore() for its next page. Either way, the calendar/stat source is eager for both
    // views, so a page_token on page 1 always triggers one follow-up fetch from it.
    const nextPages = http.match((request) => request.url === scopedEndpoint && request.params.get('page_token') === 'next');
    expect(nextPages).toHaveLength(view === 'past' ? 1 : 2);
    for (const request of nextPages) request.flush({ data: [scopedRows[1]] });
    flush();
    if (view === 'past') {
      // Only the calendar/stat source has its second page; the list's second page still needs Load More.
      expect(ids(component)).toEqual(['scoped-first']);
      expect(component.hasMore()).toBe(true);
      component.loadMore();
      http.expectOne((request) => request.url === scopedEndpoint && request.params.get('page_token') === 'next').flush({ data: [scopedRows[1]] });
      flush();
    }
    expect(ids(component)).toEqual(['scoped-first', 'scoped-second']);
    expect(view === 'past' ? component.pastMeetingsLoading() : component.meetingsLoading()).toBe(false);
    expect(component.hasMore()).toBe(false);

    // Later personal-cache replies and personal-only filter changes cannot reset scoped rows/cursors.
    if (view === 'past') users.refreshUserPastMeetings();
    else users.refreshUserMeetings();
    const refreshedPersonal = { ...personalRow, id: 'refreshed-personal' };
    http.expectOne(personalEndpoint).flush([refreshedPersonal]);
    flush();
    expect(personalRows.at(-1)?.map((meeting) => meeting.id)).toEqual(['refreshed-personal']);
    expect(ids(component)).toEqual(['scoped-first', 'scoped-second']);
    meetings.markRegistrationRemoved(personalRow.id);
    flush();
    expect(ids(component)).toEqual(['scoped-first', 'scoped-second']);
    component.onFoundationFilterChange('unrelated-foundation');
    flush();
    expect(ids(component)).toEqual(['scoped-first', 'scoped-second']);
    component.onProjectFilterChange('unrelated-project');
    flush();
    expect(ids(component)).toEqual(['scoped-first', 'scoped-second']);
    respond(component, 'accepted');
    organize(component);
    component.hideDeclined.set(true);
    flush();
    expect(ids(component)).toEqual(['scoped-first', 'scoped-second']);
    users.user.set({ 'https://sso.linuxfoundation.org/claims/username': 'next-viewer' } as User);
    flush();
    expect(ids(component)).toEqual(['scoped-first', 'scoped-second']);
    expect(component.hasMore()).toBe(false);
    http.expectNone((request) => request.url === scopedEndpoint);

    component.viewMode.set('calendar');
    flush();
    expect(component.isCalendarView()).toBe(true);
    expect(component.calendarLoading()).toBe(false);
    expect(component.calendarEvents().map((event) => event.title)).toEqual(['scoped-first', 'scoped-second']);

    component.resetFilters();
    lens.set('me');
    flush();
    expect(ids(component)).toEqual([]);
    http.expectOne(personalEndpoint).flush([refreshedPersonal]);
    flush();
    expect(ids(component)).toEqual(['refreshed-personal']);
    expect(component.meetingView()).toBe(view);
    expect(component.isCalendarView()).toBe(false);
    personalSubscription.unsubscribe();
  });

  describe('roll-up filters', () => {
    const openScope = (component: MeetingsDashboardComponent): void => {
      context.set({ uid: 'scope', name: 'Synthetic scope' } as ProjectContext);
      lens.set('foundation');
      flush();
      expect(component).toBeTruthy();
    };

    it('seeds the filters and view from the URL and sends them with every roll-up fetch', () => {
      route.snapshot.queryParamMap = convertToParamMap({ projects: 'child', group: 'wg', group_type: 'Working Group', type: 'Technical', view: 'calendar' });
      const component = mount();
      openScope(component);

      const expected = { includeSubProjects: true, projectUids: ['child'], committeeUid: 'wg', groupType: 'Working Group' };
      expect(component.meetingTypeFilter()).toBe('Technical');
      expect(component.isCalendarView()).toBe(true);
      expect(meetings.getMeetingsByProjectPaginated).toHaveBeenCalledWith('scope', undefined, undefined, undefined, ['meeting_type:Technical'], {
        ...expected,
        pageSize: 1000,
      });
      expect(meetings.getPastMeetingsCountByProject).toHaveBeenCalledWith('scope', expected);
      expect(meetings.getMeetingsByProjectPaginated).toHaveBeenCalledWith('scope', undefined, undefined, undefined, undefined, { ...expected, pageSize: 1000 });
    });

    it('counts upcoming meetings from the loaded meetings, including a series that started in the past', () => {
      const series = {
        uid: 'series',
        id: 'series',
        start_time: '2020-01-01T12:00:00Z',
        duration: 30,
        recurrence: { type: 1, repeat_interval: 1 },
        occurrences: [{ occurrence_id: '1', start_time: '2099-01-01T12:00:00Z', duration: 30 }],
      } as unknown as Meeting;
      const ended = { uid: 'ended', id: 'ended', start_time: '2020-01-01T12:00:00Z', duration: 30, recurrence: null } as unknown as Meeting;
      vi.mocked(meetings.getMeetingsByProjectPaginated).mockReturnValue(of({ data: [series, ended], page_token: undefined }));
      const component = mount();
      openScope(component);

      expect(component['fpUpcomingCount']()).toBe(1);
      expect(component['fpRecurringCount']()).toBe(1);
    });

    it('excludes a meeting whose only occurrence is cancelled via cancelled_occurrences, not just occurrence.status (LFXV2-2057)', () => {
      const nextId = String(Date.parse('2099-01-01T12:00:00Z') / 1000);
      const cancelledViaIdArray = {
        uid: 'cancelled-via-array',
        id: 'cancelled-via-array',
        start_time: '2020-01-01T12:00:00Z',
        duration: 30,
        recurrence: { type: 1, repeat_interval: 1 },
        // The list endpoint signals this cancellation only through cancelled_occurrences, leaving
        // occurrence.status unset — the single-meeting endpoint would instead set status: 'cancel'.
        occurrences: [{ occurrence_id: nextId, start_time: '2099-01-01T12:00:00Z', duration: 30 }],
        cancelled_occurrences: [nextId],
      } as unknown as Meeting;
      vi.mocked(meetings.getMeetingsByProjectPaginated).mockReturnValue(of({ data: [cancelledViaIdArray], page_token: undefined }));
      const component = mount();
      openScope(component);

      expect(ids(component)).toEqual([]);
    });

    it('sorts a series with a narrow/empty occurrences array by next_occurrence_start_time, not its stale series start_time (GH-2907)', () => {
      const misorderedSeries = {
        uid: 'misordered-series',
        id: 'misordered-series',
        start_time: '2099-01-01T10:00:00Z',
        duration: 30,
        recurrence: { type: 1, repeat_interval: 1 },
        occurrences: [],
        next_occurrence_start_time: '2099-01-10T10:00:00Z',
      } as unknown as Meeting;
      const trueEarlierMeeting = row('true-earlier', { start_time: '2099-01-05T10:00:00Z' });
      vi.mocked(meetings.getMeetingsByProjectPaginated).mockReturnValue(of({ data: [misorderedSeries, trueEarlierMeeting], page_token: undefined }));
      const component = mount();
      openScope(component);

      expect(ids(component)).toEqual(['true-earlier', 'misordered-series']);
    });

    it('keeps a series with a past start_time and an empty occurrences array when next_occurrence_start_time is still upcoming (PR #7158 review)', () => {
      const staleOriginSeries = {
        uid: 'stale-origin-series',
        id: 'stale-origin-series',
        start_time: '2020-01-01T10:00:00Z',
        duration: 30,
        recurrence: { type: 1, repeat_interval: 1 },
        occurrences: [],
        next_occurrence_start_time: '2099-01-10T10:00:00Z',
      } as unknown as Meeting;
      vi.mocked(meetings.getMeetingsByProjectPaginated).mockReturnValue(of({ data: [staleOriginSeries], page_token: undefined }));
      const component = mount();
      openScope(component);

      expect(ids(component)).toEqual(['stale-origin-series']);
    });

    it('keeps a series whose only cached occurrence is cancelled when next_occurrence_start_time is still upcoming (PR #7158 review)', () => {
      const cancelledId = String(Date.parse('2099-01-01T12:00:00Z') / 1000);
      const allCachedCancelled = {
        uid: 'all-cached-cancelled',
        id: 'all-cached-cancelled',
        start_time: '2020-01-01T12:00:00Z',
        duration: 30,
        recurrence: { type: 1, repeat_interval: 1 },
        occurrences: [{ occurrence_id: cancelledId, start_time: '2099-01-01T12:00:00Z', duration: 30 }],
        cancelled_occurrences: [cancelledId],
        next_occurrence_start_time: '2099-02-01T12:00:00Z',
      } as unknown as Meeting;
      vi.mocked(meetings.getMeetingsByProjectPaginated).mockReturnValue(of({ data: [allCachedCancelled], page_token: undefined }));
      const component = mount();
      openScope(component);

      expect(ids(component)).toEqual(['all-cached-cancelled']);
    });

    it('drops a meeting type the URL names that does not exist', () => {
      route.snapshot.queryParamMap = convertToParamMap({ type: 'Nonsense' });
      const component = mount();

      expect(component.meetingTypeFilter()).toBeNull();
    });

    it('writes filter changes to the live URL, keeping the project it already carries', () => {
      const component = mount();
      openScope(component);
      location.path.mockReturnValue('/project/meetings?project=current&group=stale#top');

      component.onRollupProjectsFilterChange(['child']);
      component.onGroupTypeFilterChange('Working Group');
      flush();

      expect(location.replaceState).toHaveBeenLastCalledWith('/project/meetings?project=current&projects=child&group_type=Working%20Group#top');
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    });

    it('keeps every listed project as a subset when the options do not list the whole tree', () => {
      vi.mocked(meetings.getRollupFilterOptions).mockReturnValue(
        of({
          projects: [
            { uid: 'scope', name: 'Synthetic scope', slug: 'scope' },
            { uid: 'child', name: 'Child project', slug: 'child' },
          ],
          groups: [],
          complete: false,
        })
      );
      const component = mount();
      openScope(component);

      component.onRollupProjectsFilterChange(['scope', 'child']);
      flush();

      expect(meetings.getMeetingsByProjectPaginated).toHaveBeenLastCalledWith('scope', undefined, undefined, undefined, undefined, {
        includeSubProjects: true,
        projectUids: ['scope', 'child'],
        pageSize: 1000,
      });
    });

    it('treats every project selected as the whole roll-up, while keeping the selection shown', () => {
      const component = mount();
      openScope(component);

      component.onRollupProjectsFilterChange(['scope', 'child']);
      flush();

      expect(component.rollupProjectsFilter()).toEqual(['scope', 'child']);
      expect(meetings.getMeetingsByProjectPaginated).toHaveBeenLastCalledWith('scope', undefined, undefined, undefined, undefined, {
        includeSubProjects: true,
        pageSize: 1000,
      });
    });

    it("cancels an in-flight page fetch when the query changes, applying only the new query's own pages (#7179)", () => {
      // All pages now load up front (#7179), inside a single switchMap chain keyed on the query
      // inputs — so a filter change mid-fetch cancels the stale chain via switchMap itself, rather
      // than needing the old manual upcomingQueryVersion check used by the retired Load More path.
      // Unlike the retired manual Load More flow, a page that resolves after the filter change is
      // legitimately part of the NEW query's own fetch (switchMap already tore down the old one).
      const component = mount();
      openScope(component);
      const late = new Subject<PaginatedResponse<Meeting>>();
      vi.mocked(meetings.getMeetingsByProjectPaginated).mockImplementation((_uid, _sort, token) =>
        token ? late : of({ data: [row('fresh')], page_token: 'next' })
      );
      component.refreshMeetings(false);
      flush();

      component.onGroupTypeFilterChange('Board');
      flush();
      late.next({ data: [row('stale')], page_token: undefined });
      late.complete();
      flush();

      expect(ids(component)).toEqual(['fresh', 'stale']);
      expect(component.hasMore()).toBe(false);
    });

    it('keeps pages already fetched and preserves the cursor when a later page errors mid-pagination, without crashing (#7179)', () => {
      // catchError is per-page (not after toArray()), so a failing page no longer wipes out pages
      // already fetched, and its own page_token is echoed back so the cursor survives for retry.
      const component = mount();
      openScope(component);
      const late = new Subject<PaginatedResponse<Meeting>>();
      vi.mocked(meetings.getMeetingsByProjectPaginated).mockImplementation((_uid, _sort, token) =>
        token ? late : of({ data: [row('fresh')], page_token: 'next' })
      );
      component.refreshMeetings(false);
      flush();
      late.error(new Error('page fetch failed'));
      flush();

      expect(ids(component)).toEqual(['fresh']);
      expect(component.hasMore()).toBe(true);
    });

    it('offers only the groups and group types of the selected projects and type, and clears a group they no longer offer', () => {
      const component = mount();
      openScope(component);
      // The default rolls up the whole tree, so every project's groups are offered.
      expect(component.groupOptions().map((o) => o.label)).toEqual(['Board', 'Working group (Child project)']);
      expect(component.groupTypeOptions().map((o) => o.value)).toEqual(['Board', 'Working Group']);

      component.onRollupProjectsFilterChange(['scope', 'child']);
      flush();
      expect(component.groupOptions().map((o) => o.label)).toEqual(['Board', 'Working group (Child project)']);
      expect(component.groupTypeOptions().map((o) => o.value)).toEqual(['Board', 'Working Group']);

      component.groupFilter.set('board');
      component.onRollupProjectsFilterChange(['child']);
      flush();

      expect(component.groupOptions().map((o) => o.value)).toEqual(['wg']);
      expect(component.groupTypeOptions().map((o) => o.value)).toEqual(['Working Group']);
      expect(component.groupFilter()).toBeNull();

      component.groupFilter.set('wg');
      component.onRollupProjectsFilterChange([]);
      component.onGroupTypeFilterChange('Board');
      flush();
      expect(component.groupOptions().map((o) => o.value)).toEqual(['board']);
      expect(component.groupFilter()).toBeNull();
    });

    describe('default and saved project selection', () => {
      const lastOptions = (): unknown => vi.mocked(meetings.getMeetingsByProjectPaginated).mock.calls.at(-1)?.[5];

      it('rolls up the whole tree by default, with no projects param', () => {
        const component = mount();
        openScope(component);

        expect(component.rollupProjectsFilter()).toEqual([]);
        expect(lastOptions()).toEqual({ includeSubProjects: true, pageSize: 1000 });
        expect(location.replaceState).not.toHaveBeenCalledWith(expect.stringContaining('projects='));
      });

      it('applies the saved selection once the options load', () => {
        vi.mocked(meetings.getRollupProjectsPreference).mockReturnValue(of(['child', 'gone']));
        const component = mount();
        openScope(component);

        expect(meetings.getRollupProjectsPreference).toHaveBeenCalledWith('scope');
        expect(component.rollupProjectsFilter()).toEqual(['child']);
        expect(lastOptions()).toEqual({ includeSubProjects: true, projectUids: ['child'], pageSize: 1000 });
      });

      it('checks every project for a saved choice of all projects', () => {
        vi.mocked(meetings.getRollupProjectsPreference).mockReturnValue(of([]));
        const component = mount();
        openScope(component);

        expect(component.rollupProjectsFilter()).toEqual(['scope', 'child']);
        expect(lastOptions()).toEqual({ includeSubProjects: true, pageSize: 1000 });
      });

      it('keeps a choice made earlier this session when returning to its root before the save lands', () => {
        vi.mocked(meetings.getRollupProjectsPreference).mockReturnValue(of(null));
        const component = mount();
        openScope(component);
        component.onRollupProjectsFilterChange(['child']);

        context.set({ uid: 'other', name: 'Other scope' } as ProjectContext);
        flush();
        context.set({ uid: 'scope', name: 'Synthetic scope' } as ProjectContext);
        flush();

        expect(component.rollupProjectsFilter()).toEqual(['child']);
        expect(meetings.getRollupProjectsPreference).not.toHaveBeenLastCalledWith('scope');
      });

      it("seeds a child root only from its own options, not the parent's that contain it", () => {
        const childOptions = new Subject<MeetingRollupFilterOptions>();
        vi.mocked(meetings.getRollupFilterOptions).mockImplementation((root) =>
          root === 'child'
            ? childOptions
            : of({
                projects: [
                  { uid: 'scope', name: 'Synthetic scope', slug: 'scope' },
                  { uid: 'child', name: 'Child project', slug: 'child' },
                  { uid: 'sibling', name: 'Sibling', slug: 'sibling' },
                ],
                groups: [],
                complete: true,
              })
        );
        vi.mocked(meetings.getRollupProjectsPreference).mockImplementation((root) => of(root === 'child' ? ['child', 'sibling'] : null));
        const component = mount();
        openScope(component);

        context.set({ uid: 'child', name: 'Child project' } as ProjectContext);
        flush();
        expect(component.rollupProjectsFilter()).toEqual([]);

        childOptions.next({
          projects: [
            { uid: 'child', name: 'Child project', slug: 'child' },
            { uid: 'grandchild', name: 'Grandchild', slug: 'grandchild' },
          ],
          groups: [],
          complete: true,
        });
        flush();
        // 'sibling' isn't in the child's own tree, so the saved choice narrows to the root alone — a genuine
        // root-only subset pick, kept as such rather than collapsed to the default empty picker.
        expect(component.rollupProjectsFilter()).toEqual(['child']);
      });

      it('keeps a saved project the options do not list when the list is incomplete', () => {
        vi.mocked(meetings.getRollupProjectsPreference).mockReturnValue(of(['child', 'missing-branch']));
        vi.mocked(meetings.getRollupFilterOptions).mockReturnValue(
          of({
            projects: [
              { uid: 'scope', name: 'Synthetic scope', slug: 'scope' },
              { uid: 'child', name: 'Child project', slug: 'child' },
            ],
            groups: [],
            complete: false,
          })
        );
        const component = mount();
        openScope(component);

        expect(component.rollupProjectsFilter()).toEqual(['child', 'missing-branch']);
      });

      it('applies a saved choice from an incomplete list that lacks the root itself', () => {
        vi.mocked(meetings.getRollupProjectsPreference).mockReturnValue(of(['child']));
        vi.mocked(meetings.getRollupFilterOptions).mockReturnValue(
          of({ projects: [{ uid: 'child', name: 'Child project', slug: 'child' }], groups: [], complete: false })
        );
        const component = mount();
        openScope(component);

        expect(component.rollupProjectsFilter()).toEqual(['child']);
      });

      it('saves Show all projects as all projects even from an incomplete list', () => {
        vi.mocked(meetings.getRollupFilterOptions).mockReturnValue(
          of({
            projects: [
              { uid: 'scope', name: 'Synthetic scope', slug: 'scope' },
              { uid: 'child', name: 'Child project', slug: 'child' },
            ],
            groups: [],
            complete: false,
          })
        );
        const component = mount();
        openScope(component);

        component.showAllRollupProjects();
        vi.advanceTimersByTime(600);
        flush();

        expect(meetings.saveRollupProjectsPreference).toHaveBeenLastCalledWith('scope', []);
        expect(lastOptions()).toEqual({ includeSubProjects: true, pageSize: 1000 });
      });

      it('rolls up a selection of up to the roll-up project limit', () => {
        const many = Array.from({ length: 123 }, (_, i) => `p${i}`);
        route.snapshot.queryParamMap = convertToParamMap({ projects: many.join(',') });
        vi.mocked(meetings.getRollupFilterOptions).mockReturnValue(
          of({
            projects: [{ uid: 'scope', name: 'Synthetic scope', slug: 'scope' }, ...many.map((uid) => ({ uid, name: uid, slug: uid }))],
            groups: [],
            complete: true,
          })
        );
        const component = mount();
        openScope(component);

        expect(lastOptions()).toEqual({ includeSubProjects: true, projectUids: many, pageSize: 1000 });
      });

      it('shows the root only for a selection larger than the roll-up project limit', () => {
        const many = Array.from({ length: 151 }, (_, i) => `p${i}`);
        route.snapshot.queryParamMap = convertToParamMap({ projects: many.join(',') });
        vi.mocked(meetings.getRollupFilterOptions).mockReturnValue(
          of({
            projects: [{ uid: 'scope', name: 'Synthetic scope', slug: 'scope' }, ...many.map((uid) => ({ uid, name: uid, slug: uid }))],
            groups: [
              { uid: 'board', name: 'Board', category: 'Board', project_uid: 'scope' },
              { uid: 'wg', name: 'Working group', category: 'Working Group', project_uid: 'p1' },
            ],
            complete: true,
          })
        );
        const component = mount();
        openScope(component);

        expect(component.rollupProjectsFilter()).toHaveLength(151);
        expect(lastOptions()).toEqual({ includeSubProjects: true, rootOnly: true, pageSize: 1000 });
        // The groups follow the root-only fallback, so every offered group can match.
        expect(component['groupOptions']().map((option: { value: string }) => option.value)).toEqual(['board']);
        expect(component['groupTypeOptions']().map((option: { value: string }) => option.value)).toEqual(['Board']);
      });

      it('offers only the root project groups for a default view over the roll-up project limit', () => {
        const many = Array.from({ length: 151 }, (_, i) => `p${i}`);
        vi.mocked(meetings.getRollupFilterOptions).mockReturnValue(
          of({
            projects: [{ uid: 'scope', name: 'Synthetic scope', slug: 'scope' }, ...many.map((uid) => ({ uid, name: uid, slug: uid }))],
            groups: [
              { uid: 'board', name: 'Board', category: 'Board', project_uid: 'scope' },
              { uid: 'wg', name: 'Working group', category: 'Working Group', project_uid: 'p1' },
            ],
            complete: true,
          })
        );
        const component = mount();
        openScope(component);

        expect(component.rollupProjectsFilter()).toEqual([]);
        expect(lastOptions()).toEqual({ includeSubProjects: true, pageSize: 1000 });
        // The server falls back to the root's own meetings for an oversized tree, so the groups and
        // group types offered must match the root alone, the same as the equivalent "all" case.
        expect(component['groupOptions']().map((option: { value: string }) => option.value)).toEqual(['board']);
        expect(component['groupTypeOptions']().map((option: { value: string }) => option.value)).toEqual(['Board']);
      });

      it('lets a link with projects win over the saved choice', () => {
        route.snapshot.queryParamMap = convertToParamMap({ projects: 'child' });
        vi.mocked(meetings.getRollupProjectsPreference).mockReturnValue(of([]));
        const component = mount();
        openScope(component);

        expect(meetings.getRollupProjectsPreference).not.toHaveBeenCalled();
        expect(component.rollupProjectsFilter()).toEqual(['child']);
      });

      it('keeps a change the user made before a late saved choice arrives', () => {
        const saved = new Subject<string[] | null>();
        vi.mocked(meetings.getRollupProjectsPreference).mockReturnValue(saved);
        const component = mount();
        openScope(component);

        component.onRollupProjectsFilterChange(['child']);
        saved.next([]);
        saved.complete();
        flush();

        expect(component.rollupProjectsFilter()).toEqual(['child']);
      });

      it('re-seeds from the new root when the foundation or project changes', () => {
        vi.mocked(meetings.getRollupProjectsPreference).mockImplementation((root) => of(root === 'scope' ? ['child'] : null));
        const component = mount();
        openScope(component);
        expect(component.rollupProjectsFilter()).toEqual(['child']);

        context.set({ uid: 'other', name: 'Other scope' } as ProjectContext);
        flush();

        expect(meetings.getRollupProjectsPreference).toHaveBeenLastCalledWith('other');
        expect(component.rollupProjectsFilter()).toEqual([]);
      });

      it('checks every project for a link to all projects, without reading the saved choice', () => {
        route.snapshot.queryParamMap = convertToParamMap({ projects: 'all' });
        const component = mount();
        openScope(component);

        expect(meetings.getRollupProjectsPreference).not.toHaveBeenCalled();
        expect(component.rollupProjectsFilter()).toEqual(['scope', 'child']);
        expect(lastOptions()).toEqual({ includeSubProjects: true, pageSize: 1000 });
      });

      it('covers every project for a link to all projects even when the options fail to load', () => {
        route.snapshot.queryParamMap = convertToParamMap({ projects: 'all' });
        vi.mocked(meetings.getRollupFilterOptions).mockReturnValue(of({ projects: [], groups: [], complete: false }));
        const component = mount();
        openScope(component);

        expect(component.rollupProjectsFilter()).toEqual([]);
        expect(lastOptions()).toEqual({ includeSubProjects: true, pageSize: 1000 });
      });

      it('keeps a linked group from anywhere in the tree under the whole-tree default', () => {
        route.snapshot.queryParamMap = convertToParamMap({ group: 'wg', group_type: 'Working Group' });
        const component = mount();
        openScope(component);

        expect(component.groupFilter()).toBe('wg');
        expect(component.groupTypeFilter()).toBe('Working Group');
      });

      it('drops a linked group the whole tree does not offer, instead of matching nothing', () => {
        route.snapshot.queryParamMap = convertToParamMap({ group: 'nonexistent', group_type: 'Nonexistent Type' });
        const component = mount();
        openScope(component);

        expect(component.groupFilter()).toBeNull();
        expect(component.groupTypeFilter()).toBeNull();
      });

      it('shows no root-only hint by default, but does once only the root is explicitly chosen, and Show all projects checks them all', () => {
        const component = mount();
        openScope(component);
        const hint = (): boolean => (component as unknown as { showRootOnlyHint: () => boolean }).showRootOnlyHint();
        expect(hint()).toBe(false);

        component.onRollupProjectsFilterChange(['scope']);
        flush();
        expect(hint()).toBe(true);

        component.showAllRollupProjects();
        flush();

        expect(component.rollupProjectsFilter()).toEqual(['scope', 'child']);
        expect(hint()).toBe(false);
      });

      it('saves a change for the root after a pause, and Reset filters saves the default', () => {
        const component = mount();
        openScope(component);

        component.onRollupProjectsFilterChange(['child']);
        vi.advanceTimersByTime(600);
        expect(meetings.saveRollupProjectsPreference).toHaveBeenLastCalledWith('scope', ['child']);

        component.onRollupProjectsFilterChange(['scope', 'child']);
        vi.advanceTimersByTime(600);
        expect(meetings.saveRollupProjectsPreference).toHaveBeenLastCalledWith('scope', []);

        component.resetFilters();
        vi.advanceTimersByTime(600);
        expect(meetings.saveRollupProjectsPreference).toHaveBeenLastCalledWith('scope', []);
        expect(component.rollupProjectsFilter()).toEqual([]);
      });
    });

    it('drops a linked group or group type the loaded options do not offer', () => {
      // 'child' is a genuine subset that excludes the root's own 'board' group/'Board' type.
      route.snapshot.queryParamMap = convertToParamMap({ projects: 'child', group: 'board', group_type: 'Board' });
      const component = mount();
      openScope(component);

      expect(component.groupFilter()).toBeNull();
      expect(component.groupTypeFilter()).toBeNull();
    });

    it('keeps a linked group the options do not list when the list is incomplete', () => {
      route.snapshot.queryParamMap = convertToParamMap({ group: 'missing-branch-group' });
      vi.mocked(meetings.getRollupFilterOptions).mockReturnValue(
        of({ projects: [{ uid: 'scope', name: 'Synthetic scope', slug: 'scope' }], groups: [], complete: false })
      );
      const component = mount();
      openScope(component);

      expect(component.groupFilter()).toBe('missing-branch-group');
    });

    it('keeps a linked group the loaded options offer', () => {
      route.snapshot.queryParamMap = convertToParamMap({ projects: 'all', group: 'wg', group_type: 'Working Group' });
      const component = mount();
      openScope(component);

      expect(component.groupFilter()).toBe('wg');
      expect(component.groupTypeFilter()).toBe('Working Group');
    });

    it('clears the roll-up filters on the Me lens, which has no controls for them', () => {
      const component = mount();
      openScope(component);
      component.onRollupProjectsFilterChange(['child']);
      component.groupFilter.set('wg');

      lens.set('me');
      flush();
      for (const request of http.match('/api/user/meetings')) request.flush([]);
      flush();

      expect(component.rollupProjectsFilter()).toEqual([]);
      expect(component.groupFilter()).toBeNull();
    });

    it('clears the roll-up filters when the foundation or project changes', () => {
      const component = mount();
      openScope(component);
      component.onRollupProjectsFilterChange(['child']);
      component.onGroupTypeFilterChange('Working Group');

      context.set({ uid: 'other', name: 'Other scope' } as ProjectContext);
      flush();

      expect(component.rollupProjectsFilter()).toEqual([]);
      expect(component.groupTypeFilter()).toBeNull();
    });
  });

  it.each([
    ['pending', 'foundation'],
    ['organizer', 'foundation'],
    ['pending', 'project'],
    ['organizer', 'project'],
  ] as const)('normalizes %s into %s without losing scoped paging, calendar or Subscribe', (view, nextLens) => {
    const component = mount();
    if (view === 'pending') respond(component, 'pending');
    else organize(component);
    const scoped = [row('scoped-first'), row('scoped-second')];
    vi.mocked(meetings.getMeetingsByProjectPaginated).mockImplementation((_uid, _sort, token) =>
      of(token ? { data: [scoped[1]] } : { data: [scoped[0]], page_token: 'next' })
    );
    context.set({ uid: 'scope', name: 'Synthetic scope' } as ProjectContext);
    lens.set(nextLens);
    flush();
    expect(component.meetingView()).toBe('upcoming');
    // All pages load up front (#7179), so both pages are already present after the initial flush.
    expect(ids(component)).toEqual(['scoped-first', 'scoped-second']);
    expect(component.meetingsLoading()).toBe(false);
    expect(component.hasMore()).toBe(false);
    expect(meetings.getMeetingsByProjectPaginated).toHaveBeenCalledWith('scope', undefined, 'next', undefined, undefined, {
      includeSubProjects: true,
      pageSize: 1000,
    });
    component.viewMode.set('calendar');
    flush();
    expect(component.isCalendarView()).toBe(true);
    expect(component.calendarLoading()).toBe(false);
    expect(component.calendarEvents().map((event) => event.title)).toEqual(['scoped-first', 'scoped-second']);
    component.onSubscribe();
    expect(TestBed.inject(DialogService).open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ data: { feedUrl: expect.stringContaining('/public/api/projects/scope/calendar.ics'), name: 'Synthetic scope' } })
    );
    vi.mocked(meetings.getPastMeetingsByProjectPaginated).mockReturnValue(of({ data: [past] }));
    select(component, 'past');
    expect(ids(component)).toEqual(['past-other']);
    expect(meetings.getPastMeetingsByProjectPaginated).toHaveBeenCalledWith('scope', undefined, undefined, undefined, true, {
      includeSubProjects: true,
    });
    lens.set('me');
    flush();
    http.expectOne('/api/user/past-meetings').flush([past]);
    flush();
    expect(component.meetingView()).toBe('past');
    expect(component.isCalendarView()).toBe(false);
  });
});

/**
 * Covers the Create Meeting button in the dashboard header.
 *
 * This is the busiest of the create entry points, so the button is asserted on a real render: it
 * has to announce and open the type picker rather than navigate, and mount exactly one dropdown
 * beside it.
 */
describe('MeetingsDashboardComponent — create button', () => {
  async function mount(): Promise<import('@angular/core/testing').ComponentFixture<MeetingsDashboardComponent>> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        MeetingComposerService,
        {
          provide: MeetingService,
          useValue: {
            clearPastMeetingRecordingCache: vi.fn(),
            removedRegistrationMeetingIds: signal<ReadonlySet<string>>(new Set()),
            getPastMeetingRecording: vi.fn(() => of(null)),
            getMeetingsByProjectPaginated: vi.fn(() => of({ meetings: [], pagination: {} })),
            getPastMeetingsByProjectPaginated: vi.fn(() => of({ meetings: [], pagination: {} })),
            getMeetingsCountByProject: vi.fn(() => of(0)),
            getPastMeetingsCountByProject: vi.fn(() => of(0)),
          },
        },
        {
          provide: UserService,
          useValue: {
            viewerUsername: signal<string | null>('viewer'),
            meetingFeedIdentity: signal('\0viewer'),
            getUserMeetings: vi.fn(() => of([] as Meeting[])),
            getUserPastMeetings: vi.fn(() => of([] as PastMeeting[])),
            refreshUserMeetings: vi.fn(),
            refreshUserPastMeetings: vi.fn(),
          },
        },
        { provide: LensService, useValue: { activeLens: signal('project') } },
        {
          provide: ProjectContextService,
          useValue: { activeContext: signal(null), canWrite: signal(true), canWriteMeetings: signal(true) },
        },
        {
          provide: PersonaService,
          useValue: { personaLoaded: signal(true), hasBoardRole: signal(false), hasProjectRole: signal(false) },
        },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
        { provide: DialogService, useValue: { open: vi.fn() } },
      ],
    });
    // A no-op override on the dashboard itself, and it is load-bearing. Its template defers the
    // meeting card, so the build attaches async metadata to the component — and `compileComponents`
    // only awaits that for components sitting in the override queue. Without this line
    // `createComponent` throws "has unresolved metadata. Please call await TestBed.compileComponents()"
    // having just been given exactly that.
    TestBed.overrideComponent(MeetingsDashboardComponent, { add: { providers: [] } });
    // Only the children are blanked — this suite is about what the dashboard's own header renders.
    TestBed.overrideComponent(ButtonComponent, { set: { template: '', imports: [] } });
    TestBed.overrideComponent(MeetingCreateMenuComponent, { set: { template: '', imports: [] } });
    await TestBed.compileComponents();

    const fixture = TestBed.createComponent(MeetingsDashboardComponent);
    await fixture.whenStable();
    return fixture;
  }

  it('renders the Create Meeting button as a dropdown trigger', async () => {
    const fixture = await mount();

    const button = fixture.debugElement.query(By.css('[data-testid="meeting-create-button"]')).componentInstance as ButtonComponent;

    // `menu`, and no `routerLink`: the button opens the type picker over the list, and a router
    // link here would put a destination in the status bar that the click never goes to.
    expect(button.ariaHaspopup()).toBe('menu');
    expect(button.routerLink()).toBeUndefined();
    expect(fixture.debugElement.query(By.directive(MeetingCreateMenuComponent))).not.toBeNull();
  });

  it('renders a single trigger under the create-button test id', async () => {
    const fixture = await mount();

    expect(fixture.nativeElement.querySelectorAll('[data-testid="meeting-create-button"]')).toHaveLength(1);
  });
});
