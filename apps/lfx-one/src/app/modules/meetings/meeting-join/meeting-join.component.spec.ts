// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { HttpClient, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, makeStateKey, PLATFORM_ID, signal, TransferState, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { environment } from '@environments/environment';
import { MeetingVisibility } from '@lfx-one/shared/enums';
import {
  Meeting,
  MeetingJoinPageState,
  MeetingOccurrence,
  MeetingRegistrant,
  MeetingRegistrationRemovalResult,
  MeetingRsvp,
  PublicMeetingProject,
  PublicPastMeetingResponse,
  User,
} from '@lfx-one/shared/interfaces';
import { MeetingSummaryModalComponent } from '@app/modules/meetings/components/meeting-summary-modal/meeting-summary-modal.component';
import { MeetingRsvpDetailsComponent } from '@app/modules/meetings/components/meeting-rsvp-details/meeting-rsvp-details.component';
import { SummaryModalComponent } from '@components/summary-modal/summary-modal.component';
import { RsvpButtonGroupComponent } from '@app/modules/meetings/components/rsvp-button-group/rsvp-button-group.component';
import { LensService } from '@services/lens.service';
import { MeetingService } from '@services/meeting.service';
import { IcalSubscribeDialogComponent } from '@app/modules/committees/components/ical-subscribe-dialog/ical-subscribe-dialog.component';
import { OverlayStateService } from '@services/overlay-state.service';
import { PastMeetingArtifactDeleteService } from '@services/past-meeting-artifact-delete.service';
import { PlausibleService } from '@services/plausible.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { MAX_MEETING_DURATION, MEETING_CLOCK_TICK_MS } from '@lfx-one/shared/constants';
import { getTimezoneAbbreviation, getUserTimezone } from '@lfx-one/shared/utils';
import { installMatchMediaShim } from '@shared/testing/header-test-providers';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { BehaviorSubject, NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConfirmDialog } from 'primeng/confirmdialog';
import { MeetingJoinComponent } from './meeting-join.component';

// Regression coverage for GH-1731's guest-add orchestration: the join page maintains an optimistic
// pad of guest-add counts (onRegistrantsRefreshRequested) that reconcileOptimisticPad reconciles
// against the roster refetch, and a `registrantsRosterKey` guard that prevents a failed refetch
// from leaking a previous meeting's roster into a newly-navigated meeting. Both were fixed during
// PR #1748 review: a null baseline no longer gets treated as "absorbed" (dealako's ask).
describe('MeetingJoinComponent', () => {
  const MEETING_ID = 'meeting-1';
  const FUTURE_START_TIME = '2099-01-01T00:00:00.000Z';
  const MEETING_JOIN_STATE_KEY = makeStateKey<MeetingJoinPageState>('meetingJoinState');

  let getPublicMeeting: ReturnType<typeof vi.fn>;
  let getMeetingDetail: ReturnType<typeof vi.fn>;
  let getPublicPastMeeting: ReturnType<typeof vi.fn>;
  let getMyMeetingRegistrants: ReturnType<typeof vi.fn>;
  let getPastMeetingSummary: ReturnType<typeof vi.fn>;
  let getPastMeetingRecording: ReturnType<typeof vi.fn>;
  let isRestoredRecordingLinkPending: ReturnType<typeof vi.fn>;
  let getPastMeetingAttachments: ReturnType<typeof vi.fn>;
  let getPastMeetingParticipants: ReturnType<typeof vi.fn>;
  let getPastMeetingTranscript: ReturnType<typeof vi.fn>;
  let getPublicMeetingOccurrences: ReturnType<typeof vi.fn>;
  let removeMyMeetingRegistration: ReturnType<typeof vi.fn>;
  let resendMyMeetingInvitation: ReturnType<typeof vi.fn>;
  let getPublicMeetingJoinUrl: ReturnType<typeof vi.fn>;
  let getMeetingRsvpForCurrentUser: ReturnType<typeof vi.fn>;
  let removedIds: ReturnType<typeof signal<ReadonlySet<string>>>;
  let toastAdd: ReturnType<typeof vi.fn>;
  let paramMap$: BehaviorSubject<ParamMap>;
  let queryParamMap$: BehaviorSubject<ParamMap>;
  let authenticated: ReturnType<typeof signal<boolean>>;

  let registrantUidCounter = 0;

  const buildMeeting = (overrides: Partial<Meeting> = {}) =>
    ({
      id: MEETING_ID,
      uid: MEETING_ID,
      project_uid: 'project-1',
      organizer: true,
      invited: false,
      start_time: FUTURE_START_TIME,
      duration: 60,
      early_join_time_minutes: 10,
      recurrence: null,
      occurrences: [],
      cancelled_occurrences: [],
      meeting_type: 'Board',
      visibility: 'public',
      restricted: false,
      password: null,
      ai_summary_enabled: false,
      recording_enabled: false,
      host_key: null,
      can_view_host_key: false,
      registrants_accepted_count: 0,
      registrants_declined_count: 0,
      registrants_pending_count: 0,
      ...overrides,
    }) as unknown as Meeting;

  const buildProject = () => ({ uid: 'project-1', name: 'Test Project', slug: 'test-project' }) as unknown as PublicMeetingProject;

  const buildRegistrants = (count: number) =>
    Array.from(
      { length: count },
      () =>
        ({
          uid: `reg-${++registrantUidCounter}`,
          meeting_id: MEETING_ID,
          email: 'attendee@example.com',
          first_name: 'Test',
          last_name: 'Attendee',
          type: 'direct',
        }) as unknown as MeetingRegistrant
    );

  const createComponent = async () => {
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(MeetingJoinComponent);
    await TestBed.inject(ApplicationRef).whenStable();
    return fixture.componentInstance;
  };

  // The guest list loads only once someone opens it (#6978); roster tests request it first. They set the latch
  // `openRegistrants()` sets rather than opening the drawer, whose PrimeNG template needs animation providers.
  const openGuestList = async (component: MeetingJoinComponent) => {
    (component as unknown as { rosterRequested: WritableSignal<boolean> }).rosterRequested.set(true);
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(() => {
    installMatchMediaShim();
    registrantUidCounter = 0;
    authenticated = signal(true);
    paramMap$ = new BehaviorSubject<ParamMap>(convertToParamMap({ id: MEETING_ID }));
    queryParamMap$ = new BehaviorSubject<ParamMap>(convertToParamMap({}));

    getPublicMeeting = vi.fn().mockReturnValue(of({ meeting: buildMeeting(), project: buildProject() }));
    // The edit-start read behind the Edit Occurrence dialog; per-test arrangements override its default.
    getMeetingDetail = vi.fn();
    getPublicPastMeeting = vi.fn().mockReturnValue(throwError(() => ({ status: 404 })));
    getMyMeetingRegistrants = vi.fn().mockReturnValue(of([]));
    getPastMeetingSummary = vi.fn().mockReturnValue(of(null));
    getPastMeetingRecording = vi.fn().mockReturnValue(of(null));
    isRestoredRecordingLinkPending = vi.fn().mockReturnValue(false);
    getPastMeetingAttachments = vi.fn().mockReturnValue(of([]));
    getPastMeetingParticipants = vi.fn().mockReturnValue(of([]));
    getPastMeetingTranscript = vi.fn().mockReturnValue(of(null));
    getPublicMeetingOccurrences = vi.fn().mockReturnValue(of({ past: [], future: [] }));
    getPublicMeetingJoinUrl = vi.fn().mockReturnValue(of({ link: undefined }));
    removeMyMeetingRegistration = vi.fn().mockReturnValue(of({ removed_registrant_ids: [], remaining_registrant_ids: [] }));
    resendMyMeetingInvitation = vi.fn().mockReturnValue(of({ message: 'Invitation resent successfully' }));
    getMeetingRsvpForCurrentUser = vi.fn().mockReturnValue(of(null));
    removedIds = signal<ReadonlySet<string>>(new Set());
    toastAdd = vi.fn();

    TestBed.configureTestingModule({
      imports: [MeetingJoinComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
            queryParamMap: queryParamMap$.asObservable(),
            snapshot: {
              get paramMap() {
                return paramMap$.value;
              },
              get queryParamMap() {
                return queryParamMap$.value;
              },
            },
          },
        },
        // `navigated`/`events` keep the real WriterGrantsService (header -> LensService) waiting, as it does on this
        // deferred route in production (#6418), instead of throwing on a partial Router.
        { provide: Router, useValue: { navigate: vi.fn(), getCurrentNavigation: vi.fn(() => null), navigated: false, events: NEVER } },
        {
          provide: MeetingService,
          useValue: {
            getPublicMeeting,
            getMeetingDetail,
            getPublicPastMeeting,
            getPublicMeetingOccurrences,
            getPublicMeetingJoinUrl,
            getMyMeetingRegistrants,
            removeMyMeetingRegistration,
            resendMyMeetingInvitation,
            removedRegistrationMeetingIds: removedIds,
            attachmentScopeOverrides: signal<ReadonlyMap<string, string>>(new Map()),
            attachmentChanges: signal(new Map()),
            markRegistrationRemoved: (id: string) => removedIds.update((ids) => new Set(ids).add(id)),
            clearRemovedRegistration: vi.fn((id: string) => removedIds.update((ids) => new Set([...ids].filter((saved) => saved !== id)))),
            rememberRemovedRegistrants: vi.fn(),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRsvpForCurrentUser,
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
            getPastMeetingSummary,
            getPastMeetingRecording,
            isRestoredRecordingLinkPending,
            getPastMeetingAttachments,
            getPastMeetingParticipants,
            getPastMeetingTranscript,
            stripMetadata: vi.fn(),
            createRegistrantFormGroup: vi.fn(
              () =>
                new FormGroup({
                  first_name: new FormControl(''),
                  last_name: new FormControl(''),
                  email: new FormControl(''),
                  job_title: new FormControl(''),
                  org_name: new FormControl(''),
                  host: new FormControl(false),
                  linkedin_profile: new FormControl(''),
                })
            ),
          },
        },
        {
          provide: UserService,
          useValue: {
            authenticated,
            user: signal<User | null>({ email: 'me@example.com' } as unknown as User),
            // The real service derives the join identity from `user` when not impersonating.
            get meetingJoinIdentity() {
              return this.user;
            },
            impersonating: signal(false),
            impersonator: signal(null),
            viewerUsername: signal<string | null>('me'),
            meetingFeedIdentity: signal('synthetic-subject\0me'),
            effectiveAvatarUrl: signal(''),
            getCurrentUserProfile: vi.fn().mockReturnValue(of(null)),
            meetingRegistrationGeneration: vi.fn(() => 0),
            recordConfirmedMeetingRsvp: vi.fn(),
            clearConfirmedMeetingRsvps: vi.fn(),
            confirmedMeetingRsvps: vi.fn(() => []),
            refreshUserMeetings: vi.fn(),
            isMeetingRsvpCurrent: vi.fn(() => true),
            // Read by the guest drawer's organizer view once it opens (#6978 tests open it).
            getMeetingSelfGuest: vi.fn(() => of(null)),
          },
        },
        { provide: ProjectContextService, useValue: { setFoundation: vi.fn() } },
        { provide: PlausibleService, useValue: { ready: signal(true), trackPage: vi.fn() } },
        { provide: Clipboard, useValue: { copy: vi.fn() } },
        { provide: MessageService, useValue: { add: toastAdd } },
      ],
    });
  });

  it.each([false, true])('restores invitation controls after drawer self-add, previously removed: %s', async (previouslyRemoved) => {
    if (previouslyRemoved) removedIds.set(new Set([MEETING_ID]));
    const component = await createComponent();
    expect(component.effectivelyInvited()).toBe(false);
    const fetchesBefore = getPublicMeeting.mock.calls.length;

    component.onSelfAdded(MEETING_ID);
    // The page-data refresh uses the same real debounce timer as route changes.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await TestBed.inject(ApplicationRef).whenStable();

    expect(component.effectivelyInvited()).toBe(true);
    expect(component.canLeaveMeeting()).toBe(true);
    expect(component.canResendInvite()).toBe(true);
    expect(removedIds().has(MEETING_ID)).toBe(false);
    expect(TestBed.inject(MeetingService).clearRemovedRegistration).toHaveBeenCalledWith(MEETING_ID);
    expect(TestBed.inject(UserService).refreshUserMeetings).toHaveBeenCalledExactlyOnceWith(false);
    expect(getPublicMeeting.mock.calls.length).toBeGreaterThan(fetchesBefore);
    expect(component.additionalRegistrantsCount()).toBe(0);
  });

  it('ignores a self-add event from a previously viewed meeting', async () => {
    const component = await createComponent();
    const fetchesBefore = getPublicMeeting.mock.calls.length;
    component.onSelfAdded('another-meeting');
    await TestBed.inject(ApplicationRef).whenStable();
    expect(component.effectivelyInvited()).toBe(false);
    expect(TestBed.inject(MeetingService).clearRemovedRegistration).not.toHaveBeenCalled();
    expect(TestBed.inject(UserService).refreshUserMeetings).not.toHaveBeenCalled();
    expect(getPublicMeeting).toHaveBeenCalledTimes(fetchesBefore);
  });

  it.each([false, true])('reconciles drawer self-row deletion, another registration remains: %s', async (remaining) => {
    const component = await createComponent();
    component.onSelfAdded(MEETING_ID);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await TestBed.inject(ApplicationRef).whenStable();
    const result = { meeting_id: MEETING_ID, removed_registrant_ids: ['self-deleted'], remaining_registrant_ids: remaining ? ['self-survivor'] : [] };
    component.onSelfRemoved(result);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await TestBed.inject(ApplicationRef).whenStable();
    expect(component.effectivelyInvited()).toBe(remaining);
    expect(component.canLeaveMeeting()).toBe(remaining);
    expect(component.canResendInvite()).toBe(remaining);
    expect(removedIds().has(MEETING_ID)).toBe(!remaining);
    expect(TestBed.inject(UserService).clearConfirmedMeetingRsvps).toHaveBeenCalledWith(MEETING_ID, expect.any(String), result);
    expect(removeMyMeetingRegistration).not.toHaveBeenCalled();
  });

  it('ignores a self-row deletion belonging to another meeting', async () => {
    const component = await createComponent();
    component.onSelfRemoved({ meeting_id: 'another-meeting', removed_registrant_ids: ['self-deleted'], remaining_registrant_ids: [] });
    expect(TestBed.inject(UserService).clearConfirmedMeetingRsvps).not.toHaveBeenCalled();
  });

  it('does not restore a surviving date-scoped RSVP when a recurring date is unresolved after drawer deletion', async () => {
    getPublicMeeting.mockReturnValue(of({ meeting: buildMeeting({ recurrence: { type: 2, repeat_interval: 1 } }), project: buildProject() }));
    const component = await createComponent();
    const scoped = {
      id: 'synthetic-survivor-rsvp',
      meeting_id: MEETING_ID,
      registrant_id: 'self-survivor',
      response_type: 'accepted',
      scope: 'single',
      occurrence_id: '2525245200',
      created_at: '2026-01-01T00:00:00Z',
    } as MeetingRsvp;
    vi.mocked(TestBed.inject(UserService).confirmedMeetingRsvps).mockReturnValue([scoped]);
    component.onSelfRemoved({ meeting_id: MEETING_ID, removed_registrant_ids: ['self-deleted'], remaining_registrant_ids: ['self-survivor'] });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(component.currentUserRsvp()).toBeNull();
    expect(component.effectivelyInvited()).toBe(true);
  });

  it.each([
    ['composite route', '1-1700000000000'],
    ['upcoming lookup fallback', MEETING_ID],
  ])('accepts projected anonymous past-meeting detail via %s', async (_path, id) => {
    authenticated.set(false);
    paramMap$.next(convertToParamMap({ id }));
    getPublicMeeting.mockReturnValue(throwError(() => ({ status: 404 })));
    const response: PublicPastMeetingResponse = {
      meeting: {
        id,
        meeting_id: MEETING_ID,
        project_uid: 'project-1',
        title: 'Public sync',
        start_time: '2026-01-01T10:00:00Z',
        duration: 60,
      },
      project: buildProject(),
      full_access: true,
    };
    getPublicPastMeeting.mockReturnValue(of(response));

    const component = await createComponent();

    expect(component.meeting()).toEqual({ ...response.meeting, project: response.project });
    expect(component.meetingTitle()).toBe('Public sync');
    expect(component.meeting()).not.toHaveProperty('sessions');
    expect(component.meeting()).not.toHaveProperty('platform_meeting_id');
    expect(component.meeting()).not.toHaveProperty('organizers');
  });

  it('clears registrantsLoading and yields no registrants when the viewer is unauthenticated', async () => {
    authenticated.set(false);
    const component = await createComponent();

    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toEqual([]);
    expect((component as unknown as { registrantsLoading: () => boolean }).registrantsLoading()).toBe(false);
    expect(getMyMeetingRegistrants).not.toHaveBeenCalled();
  });

  it('marks a failed roster as unconfirmed until a later fetch succeeds', async () => {
    getMyMeetingRegistrants.mockReturnValue(throwError(() => new Error('roster fetch failed')));
    const component = await createComponent();
    await openGuestList(component);
    const failed = () => (component as unknown as { registrantsLoadFailed: () => boolean }).registrantsLoadFailed();

    expect(failed()).toBe(true);
    expect((component as unknown as { registrantsLoading: () => boolean }).registrantsLoading()).toBe(false);

    getMyMeetingRegistrants.mockReturnValue(of([]));
    component.onRegistrantsRefreshRequested(0);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(failed()).toBe(false);
  });

  // The BFF returns no roster to an invitee when the organizer hides attendees, so the page must not
  // offer a guest list it cannot fill.
  describe('guest list visibility for invitees', () => {
    const renderInvitee = async (showMeetingAttendees: boolean, overrides: Partial<Meeting> = {}): Promise<HTMLElement> => {
      getPublicMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({ organizer: false, invited: true, meeting_type: 'Technical', show_meeting_attendees: showMeetingAttendees, ...overrides }),
          project: buildProject(),
        })
      );
      getMyMeetingRegistrants.mockReturnValue(of(buildRegistrants(3)));
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      return fixture.nativeElement as HTMLElement;
    };

    it('neither fetches nor offers the guest list when the meeting hides its attendees', async () => {
      const page = await renderInvitee(false);

      expect(getMyMeetingRegistrants).not.toHaveBeenCalled();
      expect(page.querySelector('[data-testid="view-members-button"]')).toBeNull();
    });

    it('still shows how many are invited, from the server count, when the meeting hides its attendees', async () => {
      getPublicMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({ organizer: false, invited: true, show_meeting_attendees: false, registrant_count: 7 }),
          project: buildProject(),
        })
      );
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();

      const page = fixture.nativeElement as HTMLElement;
      expect(page.querySelector('[data-testid="total-invitees"]')?.textContent).toContain('7 invited');
    });

    it('makes the invited count a button that opens the guest drawer when the viewer can see the guests (#4864)', async () => {
      getPublicMeeting.mockReturnValue(
        of({ meeting: buildMeeting({ organizer: false, invited: true, meeting_type: 'Technical', show_meeting_attendees: true }), project: buildProject() })
      );
      getMyMeetingRegistrants.mockReturnValue(of(buildRegistrants(3)));
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();

      const count = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="total-invitees"]') as HTMLElement;
      expect(count.tagName).toBe('BUTTON');
      count.click();

      expect(fixture.componentInstance.showRegistrants()).toBe(true);
    });

    it('leaves the invited count as plain text when the guest list is hidden from the viewer (#4864)', async () => {
      getPublicMeeting.mockReturnValue(
        of({ meeting: buildMeeting({ organizer: false, invited: true, show_meeting_attendees: false, registrant_count: 7 }), project: buildProject() })
      );
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();

      const count = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="total-invitees"]') as HTMLElement;
      expect(count.tagName).not.toBe('BUTTON');
    });

    it('shows a verified-alias-only invitee the count as plain text, as the server withholds the guest list (#6978)', async () => {
      const page = await renderInvitee(true, { registrant_count: 5, can_view_guests: false });

      const count = page.querySelector('[data-testid="total-invitees"]') as HTMLElement;
      expect(count.textContent).toContain('5 invited');
      expect(count.tagName).not.toBe('BUTTON');
      expect(page.querySelector('[data-testid="view-members-button"]')).toBeNull();
      expect(getMyMeetingRegistrants).not.toHaveBeenCalled();
    });

    it('offers the guest list when the meeting shares its attendees, and fetches it only once opened (#6978)', async () => {
      TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
      const page = await renderInvitee(true);

      expect(getMyMeetingRegistrants).not.toHaveBeenCalled();
      const button = page.querySelector('[data-testid="view-members-button"] button') as HTMLElement;
      expect(button).not.toBeNull();
      button.click();
      await TestBed.inject(ApplicationRef).whenStable();
      expect(getMyMeetingRegistrants).toHaveBeenCalledTimes(1);
    });

    it('neither fetches nor offers the guest list on a Board meeting that still carries a legacy opt-in', async () => {
      const page = await renderInvitee(true, { meeting_type: 'Board' });

      expect(getMyMeetingRegistrants).not.toHaveBeenCalled();
      expect(page.querySelector('[data-testid="view-members-button"]')).toBeNull();
    });
  });

  describe('support launcher overlay state (#4865)', () => {
    // These tests open the real PrimeNG drawer, whose template needs the animation providers.
    beforeEach(() => TestBed.configureTestingModule({ providers: [provideNoopAnimations()] }));

    const renderWithRoster = async (): Promise<ComponentFixture<MeetingJoinComponent>> => {
      getPublicMeeting.mockReturnValue(
        of({ meeting: buildMeeting({ organizer: false, invited: true, meeting_type: 'Technical', show_meeting_attendees: true }), project: buildProject() })
      );
      getMyMeetingRegistrants.mockReturnValue(of(buildRegistrants(3)));
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      return fixture;
    };
    const drawer = (fixture: ComponentFixture<MeetingJoinComponent>) => fixture.debugElement.query(By.css('[data-testid="meeting-registrants-drawer"]'));

    const settle = (): Promise<void> => TestBed.inject(ApplicationRef).whenStable();

    it('registers the guests drawer as open when it opens', async () => {
      const overlayState = TestBed.inject(OverlayStateService);
      const fixture = await renderWithRoster();

      fixture.componentInstance.showRegistrants.set(true);
      await settle();

      expect(overlayState.anyOpen()).toBe(true);
    });

    it.each([
      ['the header close button', (fixture: ComponentFixture<MeetingJoinComponent>) => fixture.componentInstance.onDrawerHide()],
      [
        'PrimeNG closing it (Esc or mask click)',
        (fixture: ComponentFixture<MeetingJoinComponent>) => drawer(fixture).triggerEventHandler('visibleChange', false),
      ],
      ['a programmatic close', (fixture: ComponentFixture<MeetingJoinComponent>) => fixture.componentInstance.showRegistrants.set(false)],
    ])('clears the registration when closed via %s, without relying on onHide', async (_label, close) => {
      const overlayState = TestBed.inject(OverlayStateService);
      const fixture = await renderWithRoster();
      fixture.componentInstance.showRegistrants.set(true);
      await settle();

      close(fixture);
      await settle();

      expect(overlayState.anyOpen()).toBe(false);
    });

    it('clears the registration when the page is destroyed with the drawer still open, so navigation never strands the launcher hidden', async () => {
      const overlayState = TestBed.inject(OverlayStateService);
      const fixture = await renderWithRoster();

      fixture.componentInstance.showRegistrants.set(true);
      await settle();
      fixture.destroy();

      expect(overlayState.anyOpen()).toBe(false);
    });

    it('closes the guests drawer and releases the launcher when the route moves in place to another meeting (#4857)', async () => {
      const overlayState = TestBed.inject(OverlayStateService);
      const fixture = await renderWithRoster();
      fixture.componentInstance.showRegistrants.set(true);
      await settle();
      expect(overlayState.anyOpen()).toBe(true);

      paramMap$.next(convertToParamMap({ id: 'another-meeting-id' }));
      await settle();

      expect(fixture.componentInstance.showRegistrants()).toBe(false);
      expect(overlayState.anyOpen()).toBe(false);
    });

    it('also closes the message drawer and resend dialog on an in-place move to another meeting (#6840)', async () => {
      const fixture = await renderWithRoster();
      fixture.componentInstance.messageDrawerVisible.set(true);
      fixture.componentInstance.resendDialogVisible.set(true);

      paramMap$.next(convertToParamMap({ id: 'another-meeting-id' }));
      await settle();

      expect(fixture.componentInstance.messageDrawerVisible()).toBe(false);
      expect(fixture.componentInstance.resendDialogVisible()).toBe(false);
    });

    it('gives the guests drawer a full-height class on mobile only, leaving the desktop width chain untouched (#4857)', async () => {
      const fixture = await renderWithRoster();

      fixture.componentInstance.showRegistrants.set(true);
      await settle();

      const panel = document.querySelector('.p-drawer') as HTMLElement | null;
      expect(panel).not.toBeNull();
      expect(panel?.classList.contains('max-sm:!h-[100dvh]')).toBe(true);
      expect(panel?.classList.contains('xl:w-[45%]')).toBe(true);
      expect(panel?.classList.contains('h-[100dvh]')).toBe(false);
    });
  });

  it('establishes a fresh baseline instead of treating growth as absorption when a guest is added before the roster has ever loaded', async () => {
    const pendingFirstFetch = new Subject<MeetingRegistrant[]>();
    getMyMeetingRegistrants.mockReturnValueOnce(pendingFirstFetch.asObservable()).mockReturnValueOnce(of(buildRegistrants(10)));

    const component = await createComponent();
    await openGuestList(component);

    component.onRegistrantsRefreshRequested(2);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(component.additionalRegistrantsCount()).toBe(2);
    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toHaveLength(10);
  });

  it('zeroes the pad once the refetch reflects the confirmed baseline plus every added guest', async () => {
    getMyMeetingRegistrants.mockReturnValueOnce(of(buildRegistrants(10))).mockReturnValueOnce(of(buildRegistrants(12)));

    const component = await createComponent();
    await openGuestList(component);
    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toHaveLength(10);

    component.onRegistrantsRefreshRequested(2);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(component.additionalRegistrantsCount()).toBe(0);
    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toHaveLength(12);
  });

  it('partially absorbs the pad and rebases the snapshot before fully converging on a later refetch', async () => {
    getMyMeetingRegistrants
      .mockReturnValueOnce(of(buildRegistrants(10)))
      .mockReturnValueOnce(of(buildRegistrants(11)))
      .mockReturnValueOnce(of(buildRegistrants(12)));

    const component = await createComponent();
    await openGuestList(component);

    component.onRegistrantsRefreshRequested(2);
    await TestBed.inject(ApplicationRef).whenStable();
    expect(component.additionalRegistrantsCount()).toBe(1);

    // No new guest added — just re-triggers the refresh to observe the pad finish converging.
    component.onRegistrantsRefreshRequested(0);
    await TestBed.inject(ApplicationRef).whenStable();
    expect(component.additionalRegistrantsCount()).toBe(0);
  });

  it("falls back to an empty roster instead of leaking a previous meeting's roster when the refetch for a newly-navigated meeting fails", async () => {
    const MEETING_ID_2 = 'meeting-2';
    getPublicMeeting.mockImplementation((id: string) =>
      id === MEETING_ID_2
        ? of({ meeting: buildMeeting({ id: MEETING_ID_2 }), project: buildProject() })
        : of({ meeting: buildMeeting(), project: buildProject() })
    );
    getMyMeetingRegistrants.mockReturnValueOnce(of(buildRegistrants(3))).mockReturnValueOnce(throwError(() => new Error('roster fetch failed')));

    const component = await createComponent();
    await openGuestList(component);
    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toHaveLength(3);

    // The meeting-fetch pipeline debounces route-param changes via a real (non-zone-tracked) RxJS
    // timer, so `whenStable()` alone can resolve before it fires. Fake timers hang here because they
    // also intercept Angular's own zoneless scheduling internals — a real macrotask tick is required
    // to flush the debounce deterministically.
    paramMap$.next(convertToParamMap({ id: MEETING_ID_2 }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await TestBed.inject(ApplicationRef).whenStable();
    // Navigating closes the drawer and forgets the request; reopening fetches the new meeting's list, which fails.
    await openGuestList(component);

    expect(getMyMeetingRegistrants).toHaveBeenCalledTimes(2);
    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toEqual([]);
  });

  it('preserves the roster and the optimistic pad when a refetch for the SAME meeting+occurrence fails', async () => {
    getMyMeetingRegistrants
      .mockReturnValueOnce(of(buildRegistrants(10)))
      .mockReturnValueOnce(throwError(() => new Error('roster fetch failed')))
      .mockReturnValueOnce(of(buildRegistrants(11)));

    const component = await createComponent();
    await openGuestList(component);
    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toHaveLength(10);

    component.onRegistrantsRefreshRequested(2);
    await TestBed.inject(ApplicationRef).whenStable();

    // The failed refetch belongs to the same meeting+occurrence as the last confirmed roster, so
    // it must fall back to the existing `registrants()` snapshot rather than an empty list, and
    // must not treat that fallback as a roster of length 0 that would zero out the pending pad.
    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toHaveLength(10);
    expect(component.additionalRegistrantsCount()).toBe(2);
    expect((component as unknown as { registrantsLoading: () => boolean }).registrantsLoading()).toBe(false);
    expect((component as unknown as { registrantsLoadFailed: () => boolean }).registrantsLoadFailed()).toBe(true);

    // A follow-up refetch that actually observes growth is the only way to prove the pad above
    // isn't just a leftover value the failure path left untouched — it must still be able to
    // converge once the query-service index catches up.
    component.onRegistrantsRefreshRequested(0);
    await TestBed.inject(ApplicationRef).whenStable();

    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toHaveLength(11);
    expect(component.additionalRegistrantsCount()).toBe(1);
    expect((component as unknown as { registrantsLoadFailed: () => boolean }).registrantsLoadFailed()).toBe(false);
  });

  it("falls back to an empty roster instead of leaking a previous occurrence's roster when the refetch for a newly-selected occurrence fails", async () => {
    const buildOccurrence = (occurrenceId: string, startTime: string) =>
      ({ occurrence_id: occurrenceId, start_time: startTime, duration: 60 }) as unknown as MeetingOccurrence;
    const OCCURRENCE_A = buildOccurrence('occurrence-a', FUTURE_START_TIME);
    const OCCURRENCE_B = buildOccurrence('occurrence-b', '2099-01-02T00:00:00.000Z');
    getPublicMeeting.mockReturnValue(
      of({
        meeting: buildMeeting({ recurrence: { type: 2, repeat_interval: 1 }, occurrences: [OCCURRENCE_A, OCCURRENCE_B] }),
        project: buildProject(),
      })
    );
    // The recurring meeting's `currentOccurrence` computed settles from `null` to occurrence A in a
    // separate reactive tick from `meeting` itself resolving, so setup can issue more than one
    // registrant fetch before things settle. Keep every setup-phase fetch successful and queue the
    // failure only for the deliberate occurrence switch below, so the failure lands exactly where
    // the test means it to (a fixed once/once pairing here previously let setup silently consume
    // both mocks, leaving the switch to fall through to the default `of([])` mock instead).
    getMyMeetingRegistrants.mockReturnValue(of(buildRegistrants(10)));
    // The guest list stays open across the switch, so the new date loads its own list (#7197); the open drawer's
    // PrimeNG template needs the animation providers.
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });

    const component = await createComponent();
    component.openRegistrants();
    await TestBed.inject(ApplicationRef).whenStable();
    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toHaveLength(10);

    getMyMeetingRegistrants.mockReturnValueOnce(throwError(() => new Error('roster fetch failed')));

    // Select the second occurrence in the series — same meeting, different `occurrence_id` —
    // so a regression that dropped the occurrence segment from `buildRegistrantsRosterKey` would
    // wrongly treat this as the same confirmed roster and fall back to it instead of `[]`.
    // The meeting-fetch pipeline debounces route-param changes via a real (non-zone-tracked) RxJS
    // timer (see the meeting-switch test above), so a real macrotask tick is required to flush it.
    queryParamMap$.next(convertToParamMap({ occurrence: String(new Date(OCCURRENCE_B.start_time).getTime()) }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await TestBed.inject(ApplicationRef).whenStable();

    expect((component as unknown as { registrants: () => MeetingRegistrant[] }).registrants()).toEqual([]);
  });

  /**
   * Covers what the Previous/Next occurrence links are allowed to carry.
   * @description The composer's post-create toast hands the meeting password over in router
   * navigation state precisely so it stays out of the URL. These links are plain `href`s, so
   * anything written into one lands in the address bar, the history entry, and the `Referer` of
   * whatever the next page loads. A password that is already a query param here is a different
   * case: forwarding it exposes nothing that is not exposed already.
   */
  describe('occurrence navigation links and the meeting password', () => {
    const OCCURRENCE_A = { occurrence_id: 'occurrence-a', start_time: FUTURE_START_TIME, duration: 60 } as unknown as MeetingOccurrence;
    const OCCURRENCE_B = { occurrence_id: 'occurrence-b', start_time: '2099-01-02T00:00:00.000Z', duration: 60 } as unknown as MeetingOccurrence;

    const nextUrl = (component: MeetingJoinComponent): string | null =>
      (component as unknown as { nextOccurrenceUrl: () => string | null }).nextOccurrenceUrl();

    beforeEach(() => {
      getPublicMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({ recurrence: { type: 2, repeat_interval: 1 }, occurrences: [OCCURRENCE_A, OCCURRENCE_B] }),
          project: buildProject(),
        })
      );
    });

    afterEach(() => {
      history.replaceState({}, '');
    });

    it('keeps a password that arrived in navigation state out of the generated hrefs', async () => {
      history.replaceState({ password: 'secret' }, '');

      const component = await createComponent();

      // Still authenticates the page's own fetches — the password is used, just never re-published.
      expect(component.password()).toBe('secret');
      expect(getPublicMeetingOccurrences).toHaveBeenCalledWith(MEETING_ID, 'secret');
      expect(nextUrl(component)).not.toBeNull();
      expect(nextUrl(component)).not.toContain('password');
    });

    it('still forwards a password that is already in this page url', async () => {
      queryParamMap$.next(convertToParamMap({ password: 'secret' }));

      const component = await createComponent();

      expect(nextUrl(component)).toContain('password=secret');
    });

    // Session Replay serializes link hrefs; a masked element's attributes stay out of the recording.
    it('masks the passcode-bearing occurrence links and Sign In button from Session Replay', async () => {
      authenticated.set(false);
      getPublicMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({ password: 'secret', recurrence: { type: 2, repeat_interval: 1 }, occurrences: [OCCURRENCE_A, OCCURRENCE_B] }),
          project: buildProject(),
        })
      );
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      const page = fixture.nativeElement as HTMLElement;

      const next = page.querySelector('[data-testid="occurrence-nav-next"]');
      const signIn = page.querySelector('[data-testid="meeting-join-sign-in"]');
      expect(next?.getAttribute('data-dd-privacy')).toBe('mask');
      expect(signIn?.getAttribute('data-dd-privacy')).toBe('mask');
      expect(signIn?.querySelector('a')?.getAttribute('href')).toContain('secret');
    });
  });

  /**
   * Covers the organizer's per-occurrence Reschedule / Cancel actions on the join page.
   * @description The page is addressed by `?occurrence=<start ms>`, and a reschedule gives the
   * occurrence a new start (and so a new id upstream), so the page has to move its query param to
   * the new instant and re-read both the meeting and the series timeline — otherwise it keeps
   * showing the slot that no longer exists.
   */
  describe('per-occurrence reschedule and cancel', () => {
    const OCCURRENCE_A = { occurrence_id: 'occurrence-a', start_time: FUTURE_START_TIME, duration: 60 } as unknown as MeetingOccurrence;
    const OCCURRENCE_B = { occurrence_id: 'occurrence-b', start_time: '2099-01-02T00:00:00.000Z', duration: 60 } as unknown as MeetingOccurrence;

    interface OccurrenceActions {
      canManageOccurrence: () => boolean;
      canMessageGuests: () => boolean;
      rescheduleCurrentOccurrence: () => void;
      cancelCurrentOccurrence: () => void;
    }

    const mountWithDialog = async () => {
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      const onClose = new Subject<unknown>();
      const open = vi.spyOn(fixture.debugElement.injector.get(DialogService), 'open').mockReturnValue({ onClose } as unknown as DynamicDialogRef);
      await TestBed.inject(ApplicationRef).whenStable();
      return { component: fixture.componentInstance as unknown as OccurrenceActions, open, onClose };
    };

    const useRecurring = (overrides: Partial<Meeting> = {}) => {
      const meeting = buildMeeting({ recurrence: { type: 2, repeat_interval: 1 }, occurrences: [OCCURRENCE_A, OCCURRENCE_B], ...overrides });
      getPublicMeeting.mockReturnValue(of({ meeting, project: buildProject() }));
      // The detail read the dialog opens from: same meeting, but it is the read that carries the ETag.
      getMeetingDetail.mockReturnValue(of(meeting));
    };

    it('offers the actions to a signed-in organizer of a recurring meeting', async () => {
      useRecurring();
      const { component } = await mountWithDialog();

      expect(component.canManageOccurrence()).toBe(true);
    });

    it.each([
      ['a non-organizer', () => useRecurring({ organizer: false })],
      ['a one-time meeting', () => undefined],
      [
        'an anonymous viewer',
        () => {
          useRecurring();
          authenticated.set(false);
        },
      ],
    ])('hides the actions for %s', async (_label, arrange) => {
      arrange();
      const { component } = await mountWithDialog();

      expect(component.canManageOccurrence()).toBe(false);
    });

    it.each([
      ['a recurring meeting', () => useRecurring(), true],
      ['a one-time meeting', () => undefined, true],
      ['a non-organizer', () => useRecurring({ organizer: false }), false],
      [
        'an anonymous viewer',
        () => {
          useRecurring();
          authenticated.set(false);
        },
        false,
      ],
    ])('offers Message Guests and Resend Invites (#6840) for %s: %s', async (_label, arrange, expected) => {
      arrange();
      const { component } = await mountWithDialog();

      expect(component.canMessageGuests()).toBe(expected);
    });

    it('caps the occurrence dialog at the composer maximum duration', async () => {
      useRecurring();
      const { component, open } = await mountWithDialog();

      component.rescheduleCurrentOccurrence();

      expect(open.mock.calls[0][1]?.data).toEqual(expect.objectContaining({ maxDuration: MAX_MEETING_DURATION }));
    });

    it('seeds the Edit Occurrence dialog from a fresh detail read, not from the public page data', async () => {
      useRecurring();
      const detail = buildMeeting({
        title: 'Title from the detail read',
        recurrence: { type: 2, repeat_interval: 1 },
        occurrences: [{ ...OCCURRENCE_A, duration: 45 } as MeetingOccurrence, OCCURRENCE_B],
      });
      getMeetingDetail.mockReturnValue(of(detail));
      const { component, open } = await mountWithDialog();

      component.rescheduleCurrentOccurrence();

      // `skipCache` makes the read store the ETag the occurrence PUT will send as `If-Match`.
      expect(getMeetingDetail).toHaveBeenCalledWith(MEETING_ID, { skipCache: true });
      const data = open.mock.calls[0][1]?.data as { meeting: Meeting; occurrence: MeetingOccurrence };
      expect(data.meeting).toBe(detail);
      expect(data.occurrence).toEqual(expect.objectContaining({ occurrence_id: 'occurrence-a', duration: 45 }));
    });

    it('does not open the dialog, and says why, when the occurrence is gone from the detail read', async () => {
      useRecurring();
      getMeetingDetail.mockReturnValue(of(buildMeeting({ recurrence: { type: 2, repeat_interval: 1 }, occurrences: [OCCURRENCE_B] })));
      const { component, open } = await mountWithDialog();

      component.rescheduleCurrentOccurrence();

      expect(open).not.toHaveBeenCalled();
      expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Occurrence changed' }));
    });

    it('does not open the dialog when the detail read fails', async () => {
      useRecurring();
      getMeetingDetail.mockReturnValue(throwError(() => ({ status: 500 })));
      const { component, open } = await mountWithDialog();

      component.rescheduleCurrentOccurrence();

      expect(open).not.toHaveBeenCalled();
      expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    });

    it('ignores a second click while the detail read is still in flight', async () => {
      useRecurring();
      const read = new Subject<Meeting>();
      getMeetingDetail.mockReturnValue(read);
      const { component, open } = await mountWithDialog();

      component.rescheduleCurrentOccurrence();
      component.rescheduleCurrentOccurrence();
      expect(getMeetingDetail).toHaveBeenCalledTimes(1);

      read.next(buildMeeting({ recurrence: { type: 2, repeat_interval: 1 }, occurrences: [OCCURRENCE_A, OCCURRENCE_B] }));
      read.complete();

      expect(open).toHaveBeenCalledTimes(1);
    });

    // The meeting-fetch pipeline debounces route changes through a real RxJS timer, so a macrotask tick has to pass.
    const flushNavigation = async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await TestBed.inject(ApplicationRef).whenStable();
    };

    it('drops a late detail read when the page has moved to another occurrence', async () => {
      useRecurring();
      const read = new Subject<Meeting>();
      getMeetingDetail.mockReturnValue(read);
      const { component, open } = await mountWithDialog();

      component.rescheduleCurrentOccurrence();
      queryParamMap$.next(convertToParamMap({ occurrence: String(new Date(OCCURRENCE_B.start_time).getTime()) }));
      await flushNavigation();
      read.next(buildMeeting({ recurrence: { type: 2, repeat_interval: 1 }, occurrences: [OCCURRENCE_A, OCCURRENCE_B] }));
      read.complete();

      expect(open).not.toHaveBeenCalled();
      expect(toastAdd).not.toHaveBeenCalled();
    });

    it('drops a late detail read when the page has moved to another meeting', async () => {
      const recurring = (id: string) => buildMeeting({ id, recurrence: { type: 2, repeat_interval: 1 }, occurrences: [OCCURRENCE_A, OCCURRENCE_B] });
      getPublicMeeting.mockImplementation((id: string) => of({ meeting: recurring(id), project: buildProject() }));
      const read = new Subject<Meeting>();
      getMeetingDetail.mockReturnValue(read);
      const { component, open } = await mountWithDialog();

      component.rescheduleCurrentOccurrence();
      paramMap$.next(convertToParamMap({ id: 'meeting-2' }));
      await flushNavigation();
      read.next(recurring(MEETING_ID));
      read.complete();

      expect(open).not.toHaveBeenCalled();
      expect(toastAdd).not.toHaveBeenCalled();
    });

    it('does not report a failed detail read once the page has moved to another occurrence', async () => {
      useRecurring();
      const read = new Subject<Meeting>();
      getMeetingDetail.mockReturnValue(read);
      const { component, open } = await mountWithDialog();

      component.rescheduleCurrentOccurrence();
      queryParamMap$.next(convertToParamMap({ occurrence: String(new Date(OCCURRENCE_B.start_time).getTime()) }));
      await flushNavigation();
      read.error({ status: 500 });

      expect(open).not.toHaveBeenCalled();
      expect(toastAdd).not.toHaveBeenCalled();
    });

    it('moves the page to the new start and re-reads the series after a reschedule', async () => {
      useRecurring();
      const { component, open, onClose } = await mountWithDialog();
      const meetingFetches = getPublicMeeting.mock.calls.length;
      const timelineFetches = getPublicMeetingOccurrences.mock.calls.length;

      component.rescheduleCurrentOccurrence();
      expect(open.mock.calls[0][1]?.data).toEqual(expect.objectContaining({ occurrence: expect.objectContaining({ occurrence_id: 'occurrence-a' }) }));

      onClose.next({ confirmed: true, start_time: '2099-01-01T05:00:00.000Z' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      await TestBed.inject(ApplicationRef).whenStable();

      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: { occurrence: String(new Date('2099-01-01T05:00:00.000Z').getTime()) }, queryParamsHandling: 'merge' })
      );
      expect(getPublicMeeting.mock.calls.length).toBeGreaterThan(meetingFetches);
      expect(getPublicMeetingOccurrences.mock.calls.length).toBeGreaterThan(timelineFetches);
    });

    it("moves to the cancelled occurrence's successor, not back to the series' first occurrence", async () => {
      useRecurring();
      const OCCURRENCE_C = { occurrence_id: 'occurrence-c', start_time: '2099-01-03T00:00:00.000Z', duration: 60 } as unknown as MeetingOccurrence;
      getPublicMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({ recurrence: { type: 2, repeat_interval: 1 }, occurrences: [OCCURRENCE_A, OCCURRENCE_B, OCCURRENCE_C] }),
          project: buildProject(),
        })
      );
      queryParamMap$.next(convertToParamMap({ occurrence: String(new Date(OCCURRENCE_B.start_time).getTime()) }));
      const { component, onClose } = await mountWithDialog();

      component.cancelCurrentOccurrence();
      onClose.next({ confirmed: true });

      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: { occurrence: String(new Date(OCCURRENCE_C.start_time).getTime()) } })
      );
    });

    it('drops the occurrence param when the cancelled occurrence was the last one', async () => {
      useRecurring();
      queryParamMap$.next(convertToParamMap({ occurrence: String(new Date(OCCURRENCE_B.start_time).getTime()) }));
      const { component, onClose } = await mountWithDialog();

      component.cancelCurrentOccurrence();
      onClose.next({ confirmed: true });

      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { occurrence: null } }));
    });

    it('leaves the page alone when either dialog is dismissed', async () => {
      useRecurring();
      const { component, onClose } = await mountWithDialog();

      component.rescheduleCurrentOccurrence();
      onClose.next(undefined);

      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    });
  });

  // GH-2041: `meeting()` must resolve from `TransferState` at construction time (via `toSignal`'s
  // `initialValue`), not on a later emission — `debounceTime(0)` in the pipeline defers every
  // pipeline-driven emission, including a `startWith` seed, past Angular's first render pass.
  describe('TransferState seeding (GH-2041)', () => {
    it('paints synchronously from a browser TransferState seed with no blank flash', async () => {
      const transferState = TestBed.inject(TransferState);
      transferState.set(MEETING_JOIN_STATE_KEY, {
        meeting: { ...buildMeeting(), project: buildProject() },
        loadedViaPastMeetingId: false,
        pastMeetingFullAccess: false,
        liveMeetingFullAccess: false,
        liveMeetingCanJoin: false,
        meetingLoadFailed: false,
      });

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      const component = fixture.componentInstance;

      // Assert before any stabilization — the regression this guards against only reproduces if
      // the seed lands after the first CD pass.
      expect(component.meeting()?.id).toBe(MEETING_ID);
      expect(transferState.get(MEETING_JOIN_STATE_KEY, null)).toBeNull();

      // Drive an actual CD pass and assert the DOM itself, not just the signal — a swapped
      // `@if`/`@else` branch in the template would still leave the signal assertion above green.
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-skeleton"]')).toBeNull();

      await TestBed.inject(ApplicationRef).whenStable();
    });

    it('restores the past-meeting branch synchronously from a seeded transfer state', async () => {
      const transferState = TestBed.inject(TransferState);
      transferState.set(MEETING_JOIN_STATE_KEY, {
        meeting: { ...buildMeeting(), project: buildProject() },
        loadedViaPastMeetingId: true,
        pastMeetingFullAccess: true,
        liveMeetingFullAccess: false,
        liveMeetingCanJoin: false,
        meetingLoadFailed: false,
      });

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      const component = fixture.componentInstance as unknown as {
        loadedViaPastMeetingId: () => boolean;
        pastMeetingFullAccess: () => boolean;
      };

      expect(component.loadedViaPastMeetingId()).toBe(true);
      expect(component.pastMeetingFullAccess()).toBe(true);

      await TestBed.inject(ApplicationRef).whenStable();
    });

    // Bot review follow-up on PR #2046 (copilot-pull-request-reviewer, cursor): seeding `meeting()`
    // makes `initializeSeriesOccurrences()` subscribe immediately, before the debounced meeting
    // pipeline (which used to set `password`) ever runs. A password-gated recurring meeting's first
    // occurrences fetch went out with no password, and `distinctUntilChanged()` on the series uid
    // then blocked any retry once the password eventually arrived — fixed by setting `password`
    // synchronously from the route snapshot in the constructor, before `meeting` is exposed.
    it('sends the correct password on the very first series-occurrences fetch for a seeded recurring meeting', async () => {
      queryParamMap$.next(convertToParamMap({ password: 'secret' }));

      // The live refetch behind the seed must also resolve to a recurring meeting — `toObservable`
      // effects are glitch-free, so if the debounced refetch settled on a non-recurring default
      // before the effect's first flush, it would only ever see that later value and the series-uid
      // filter would never pass, masking the very race this test exists to catch.
      const recurringMeeting = buildMeeting({ recurrence: { type: 2, repeat_interval: 1 } });
      getPublicMeeting.mockReturnValue(of({ meeting: recurringMeeting, project: buildProject() }));

      const transferState = TestBed.inject(TransferState);
      transferState.set(MEETING_JOIN_STATE_KEY, {
        meeting: { ...recurringMeeting, project: buildProject() },
        loadedViaPastMeetingId: false,
        pastMeetingFullAccess: false,
        liveMeetingFullAccess: false,
        liveMeetingCanJoin: false,
        meetingLoadFailed: false,
      });

      // Assert before `whenStable()` settles the debounced `meeting$` pipeline (which also sets
      // `password` at meeting-join.component.ts:770) — otherwise this passes regardless of whether
      // the constructor's synchronous `password.set()` from the route snapshot exists, since the
      // debounced pipeline would set it in time anyway. Asserting on the very first CD pass pins
      // the actual race: the constructor snapshot vs. `initializeSeriesOccurrences()`'s first
      // subscription (dealako review on #2046).
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      const component = fixture.componentInstance;
      fixture.detectChanges();

      // The password must be present on THIS call — `distinctUntilChanged()` on the series uid
      // means a follow-up call for the same series never happens, so a missing password here
      // would never be retried.
      expect(getPublicMeetingOccurrences).toHaveBeenCalledTimes(1);
      expect(getPublicMeetingOccurrences).toHaveBeenCalledWith(MEETING_ID, 'secret');
      expect(component.meeting()?.id).toBe(MEETING_ID);

      await TestBed.inject(ApplicationRef).whenStable();
    });

    it('shows the skeleton on the initial render when there is no seed and the fetch has not resolved yet', async () => {
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      fixture.detectChanges();

      // `debounceTime(0)` defers even a synchronous mocked response past this first CD pass, so
      // `meeting()` is still undefined here and the `@else` skeleton branch must be what renders.
      expect(fixture.componentInstance.meeting()).toBeUndefined();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-skeleton"]')).not.toBeNull();

      await TestBed.inject(ApplicationRef).whenStable();
    });

    it('falls back to the fetched meeting when the server has not seeded anything', async () => {
      const component = await createComponent();

      // The mocked fetch resolves synchronously in this suite, so by the time `createComponent`
      // returns the real (post-fetch) meeting is already in place. The undefined-on-first-render
      // case (no seed, fetch not yet resolved) is covered separately above — this test's job is to
      // prove the value came from the fetch itself, not a stray seed leaking across tests.
      expect(getPublicMeeting).toHaveBeenCalled();
      expect(component.meeting()?.id).toBe(MEETING_ID);
    });

    it('dedupes the four past-meeting fan-out fetches on a same-resource re-emission, but still lets a materials refresh force the attachments fetch', async () => {
      const PAST_COMPOSITE_ID = '1-1700000000000';
      paramMap$.next(convertToParamMap({ id: PAST_COMPOSITE_ID }));
      getPublicPastMeeting.mockReturnValue(of({ meeting: buildMeeting(), project: buildProject(), full_access: true }));

      const component = await createComponent();

      expect(getPastMeetingSummary).toHaveBeenCalledTimes(1);
      expect(getPastMeetingSummary).toHaveBeenCalledWith(MEETING_ID);
      expect(getPastMeetingRecording).toHaveBeenCalledTimes(1);
      expect(getPastMeetingAttachments).toHaveBeenCalledTimes(1);
      expect(getPastMeetingTranscript).toHaveBeenCalledTimes(1);
      // The attendance stats read the response's counts, never the participant list (#6979).
      expect(getPastMeetingParticipants).not.toHaveBeenCalled();

      // Re-trigger `meeting$` for the SAME resource — `map` in `initializeMeeting()` builds a new
      // object on every emission, so this reproduces the "meeting re-emits a new object for the
      // same resource on hydration refetch" case `pastMeetingResourceKey$` dedupes against.
      paramMap$.next(convertToParamMap({ id: PAST_COMPOSITE_ID }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await TestBed.inject(ApplicationRef).whenStable();

      expect(getPastMeetingSummary).toHaveBeenCalledTimes(1);
      expect(getPastMeetingRecording).toHaveBeenCalledTimes(1);
      expect(getPastMeetingAttachments).toHaveBeenCalledTimes(1);
      expect(getPastMeetingTranscript).toHaveBeenCalledTimes(1);

      // A materials change still forces a refetch of attachments specifically, via the dedicated
      // `pastMeetingAttachmentsRefresh$` trigger — the dedup only suppresses re-fetches that aren't
      // asking for one, it must not swallow an explicit refresh request.
      component.onMaterialsChanged();
      await TestBed.inject(ApplicationRef).whenStable();

      expect(getPastMeetingAttachments).toHaveBeenCalledTimes(2);
      // The other three fan-out streams are gated on a one-shot `of(null)` trigger, so they must be
      // unaffected by the attachments-specific refresh subject.
      expect(getPastMeetingSummary).toHaveBeenCalledTimes(1);
      expect(getPastMeetingRecording).toHaveBeenCalledTimes(1);
      expect(getPastMeetingTranscript).toHaveBeenCalledTimes(1);
      expect(getPastMeetingParticipants).not.toHaveBeenCalled();
    });

    it("does not keep the previous occurrence's recording while the next one's lookup is still waiting", async () => {
      paramMap$.next(convertToParamMap({ id: '1-1700000000000' }));
      getPublicPastMeeting.mockReturnValue(of({ meeting: buildMeeting(), project: buildProject(), full_access: true }));
      getPastMeetingRecording.mockReturnValue(of({ sessions: [{ total_size: 1, share_url: 'https://zoom.example/old' }] }));
      const component = await createComponent();
      const recordingUrl = (component as unknown as { primaryRecordingUrl: () => string | null }).primaryRecordingUrl;
      expect(recordingUrl()).toBe('https://zoom.example/old');

      getPastMeetingRecording.mockReturnValue(NEVER);
      getPublicPastMeeting.mockReturnValue(of({ meeting: buildMeeting({ id: 'other-meeting' }), project: buildProject(), full_access: true }));
      paramMap$.next(convertToParamMap({ id: '2-1700000000000' }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await TestBed.inject(ApplicationRef).whenStable();

      expect(getPastMeetingRecording).toHaveBeenLastCalledWith('other-meeting', { waitForRestoredLink: true });
      expect(recordingUrl()).toBeNull();
    });

    describe('after a restore', () => {
      const setup = async (linkPending: boolean) => {
        paramMap$.next(convertToParamMap({ id: '1-1700000000000' }));
        getPublicPastMeeting.mockReturnValue(of({ meeting: buildMeeting(), project: buildProject(), full_access: true }));
        getPastMeetingRecording.mockReturnValue(of({ sessions: [] }));
        isRestoredRecordingLinkPending.mockReturnValue(linkPending);
        const component = await createComponent();
        const internals = component as unknown as { recordingPending: () => boolean; artifactResourceId: () => string };
        TestBed.inject(PastMeetingArtifactDeleteService).markRestored('recording', internals.artifactResourceId());
        await TestBed.inject(ApplicationRef).whenStable();
        return internals;
      };

      it('keeps a pending Recording state while the service still waits for the restored link', async () => {
        expect((await setup(true)).recordingPending()).toBe(true);
      });

      it('shows no pending state when the link already came back, such as on a reopened page', async () => {
        expect((await setup(false)).recordingPending()).toBe(false);
      });
    });

    it('shows the server attendance counts without loading the participant list', async () => {
      paramMap$.next(convertToParamMap({ id: '1-1700000000000' }));
      getPublicPastMeeting.mockReturnValue(
        of({ meeting: buildMeeting({ participant_count: 8, attended_count: 6, individual_registrants_count: 7 }), project: buildProject(), full_access: true })
      );

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();

      // The counts stand in for the list, which loads only when someone opens it (#6978).
      expect(getPastMeetingParticipants).not.toHaveBeenCalled();
      const summary = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="attendance-summary"]');
      expect(summary?.textContent).toContain('6');
      expect(summary?.textContent).toContain('2');
      expect(summary?.textContent).toContain('75%');
      expect((fixture.componentInstance as unknown as { pastHeaderCountsKnown: () => boolean }).pastHeaderCountsKnown()).toBe(true);
    });

    // The server leaves the counts out only when it could not count; the page shows no stats rather than load the list (#6979).
    it('shows no attendance block and loads no participants when the response has no counts', async () => {
      paramMap$.next(convertToParamMap({ id: '1-1700000000000' }));
      getPublicPastMeeting.mockReturnValue(of({ meeting: buildMeeting(), project: buildProject(), full_access: true }));

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      expect(getPastMeetingParticipants).not.toHaveBeenCalled();
      expect((fixture.componentInstance as unknown as { hasAttendanceData: () => boolean }).hasAttendanceData()).toBe(false);
      // The Participants drawer header shows no "0 attended / 0 invited" either.
      expect((fixture.componentInstance as unknown as { pastHeaderCountsKnown: () => boolean }).pastHeaderCountsKnown()).toBe(false);
      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="attendance-summary"]')).toBeNull();
    });

    it('names the hosts from the past meeting response before the participant list loads', async () => {
      const pastHost = { first_name: 'Host', last_name: 'One', username: 'host-one', email: 'host@acme.example', host: true };
      paramMap$.next(convertToParamMap({ id: '1-1700000000000' }));
      getPublicPastMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({ participant_count: 8, attended_count: 6, roster_hosts: [pastHost] } as Partial<Meeting>),
          project: buildProject(),
          full_access: true,
        })
      );

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();

      expect(getPastMeetingParticipants).not.toHaveBeenCalled();
      expect((fixture.componentInstance as unknown as { organizerChipHosts: () => unknown[] }).organizerChipHosts()).toEqual([pastHost]);
    });

    it('persists the resolved meeting to TransferState on the server once the fetch settles', async () => {
      TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });

      await createComponent();
      await TestBed.inject(ApplicationRef).whenStable();

      const transferState = TestBed.inject(TransferState);
      const seeded = transferState.get(MEETING_JOIN_STATE_KEY, null);
      expect(seeded?.meeting?.id).toBe(MEETING_ID);
      expect(seeded?.loadedViaPastMeetingId).toBe(false);
      expect(seeded?.pastMeetingFullAccess).toBe(false);
      expect(seeded?.meetingLoadFailed).toBe(false);
    });

    // #5907: the server no longer renders a terminal error. It still seeds the failure to
    // `TransferState` (so the browser knows the server could not load it), but renders the
    // skeleton, and the browser's own fetch decides between the meeting and the error. Both sides
    // paint the skeleton first, so hydration still never tears down the server DOM (GH-2041).
    it('persists the failure seed on the server on a non-navigating fetch failure, but renders the skeleton instead of the error', async () => {
      TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
      getPublicMeeting.mockReturnValue(throwError(() => ({ status: 500 })));

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      const transferState = TestBed.inject(TransferState);
      const seeded = transferState.get(MEETING_JOIN_STATE_KEY, null);
      expect(seeded?.meeting).toBeNull();
      expect(seeded?.meetingLoadFailed).toBe(true);
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalledWith(['/meetings/not-found']);
      expect((fixture.componentInstance as unknown as { meetingLoadFailed: () => boolean }).meetingLoadFailed()).toBe(false);
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-skeleton"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).toBeNull();
    });

    it('paints the skeleton from a seeded server failure, holds it through the hydration refetch, then shows the error when the refetch fails too', async () => {
      // Held open (not `throwError`, which settles synchronously on subscribe) so there is an
      // observable in-flight window between the first paint and the refetch settling (dealako
      // review on #2046).
      const refetch$ = new Subject<{ meeting: Meeting; project: PublicMeetingProject }>();
      getPublicMeeting.mockReturnValue(refetch$);

      const transferState = TestBed.inject(TransferState);
      transferState.set(MEETING_JOIN_STATE_KEY, {
        meeting: null,
        loadedViaPastMeetingId: false,
        pastMeetingFullAccess: false,
        liveMeetingFullAccess: false,
        liveMeetingCanJoin: false,
        meetingLoadFailed: true,
      });

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      const component = fixture.componentInstance;

      // The first paint matches the server's skeleton, so a load that may still succeed never flashes the error (#5907).
      expect((component as unknown as { meetingLoadFailed: () => boolean }).meetingLoadFailed()).toBe(false);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-skeleton"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).toBeNull();

      // The refetch is still in flight after the debounced pipeline runs — the skeleton holds.
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      expect((component as unknown as { meetingLoadFailed: () => boolean }).meetingLoadFailed()).toBe(false);
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-skeleton"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).toBeNull();

      // Only the browser's own (non-transient) failure shows the error.
      refetch$.error({ status: 500 });
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      expect((component as unknown as { meetingLoadFailed: () => boolean }).meetingLoadFailed()).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-skeleton"]')).toBeNull();
    });

    // #5907: the reported flash — the server could not load the meeting, but the browser's refetch
    // succeeds. The page must go straight from the skeleton to the meeting, with no error in between.
    it('goes from the skeleton straight to the meeting when the hydration refetch after a seeded server failure succeeds', async () => {
      const refetch$ = new Subject<{ meeting: Meeting; project: PublicMeetingProject }>();
      getPublicMeeting.mockReturnValue(refetch$);

      const transferState = TestBed.inject(TransferState);
      transferState.set(MEETING_JOIN_STATE_KEY, {
        meeting: null,
        loadedViaPastMeetingId: false,
        pastMeetingFullAccess: false,
        liveMeetingFullAccess: false,
        liveMeetingCanJoin: false,
        meetingLoadFailed: true,
      });

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      const component = fixture.componentInstance;

      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-skeleton"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).toBeNull();

      refetch$.next({ meeting: buildMeeting(), project: buildProject() });
      refetch$.complete();
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      expect((component as unknown as { meetingLoadFailed: () => boolean }).meetingLoadFailed()).toBe(false);
      expect(component.meeting()?.id).toBe(MEETING_ID);
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-skeleton"]')).toBeNull();
    });

    // Bot review follow-up on PR #2046 (copilot-pull-request-reviewer): the template's success
    // branch only checked `meeting()`, not `meetingMatchesRoute()`. `toSignal` retains `meeting()`'s
    // last emission, so navigating to a different `/meetings/:id` kept rendering the PREVIOUS
    // meeting's full content (incl. its `host_key`/join links) under the new URL for the entire
    // window the new route's fetch was pending, since no failure had settled yet to trip the error
    // branch.
    it("shows the skeleton, not the previous meeting's content, while a newly-navigated meeting's fetch is still pending", async () => {
      const MEETING_ID_2 = 'meeting-2';
      const pending$ = new Subject<{ meeting: Meeting; project: PublicMeetingProject }>();
      getPublicMeeting.mockImplementation((id: string) => (id === MEETING_ID_2 ? pending$ : of({ meeting: buildMeeting(), project: buildProject() })));

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      const component = fixture.componentInstance;
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      expect((component as unknown as { meeting: () => Meeting | undefined }).meeting()?.id).toBe(MEETING_ID);
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).toBeNull();

      paramMap$.next(convertToParamMap({ id: MEETING_ID_2 }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // `meeting()` still retains meeting-1 (no new emission yet) — the skeleton must gate on
      // `meetingMatchesRoute()`, not just `meeting()`, so meeting-1's content doesn't leak under
      // the meeting-2 URL.
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-skeleton"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).toBeNull();

      pending$.next({ meeting: buildMeeting({ id: MEETING_ID_2 }), project: buildProject() });
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      expect((component as unknown as { meeting: () => Meeting | undefined }).meeting()?.id).toBe(MEETING_ID_2);
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-skeleton"]')).toBeNull();
    });

    // Bot review follow-up on PR #2046 (cursor, copilot-pull-request-reviewer): the `!meeting()`
    // scoping fix above only distinguishes "no settled meeting yet" from "have one" — it doesn't
    // tell whether that settled meeting belongs to the CURRENT route. `toSignal` retains `meeting()`
    // across a failing `catchError`'s `EMPTY`, so a client-side navigation to a different
    // `/meetings/:id` whose fetch then fails left the PREVIOUS meeting (incl. its `host_key`/join
    // links) rendered under the new URL instead of the error view.
    it("shows the error branch instead of leaking the previous meeting's content when a refetch for a newly-navigated meeting fails", async () => {
      const MEETING_ID_2 = 'meeting-2';
      const refetch$ = new Subject<{ meeting: Meeting; project: PublicMeetingProject }>();
      getPublicMeeting.mockImplementation((id: string) => (id === MEETING_ID_2 ? refetch$ : of({ meeting: buildMeeting(), project: buildProject() })));

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      const component = fixture.componentInstance;
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      expect((component as unknown as { meeting: () => Meeting | undefined }).meeting()?.id).toBe(MEETING_ID);
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).toBeNull();

      // Same debounced-pipeline caveat as the roster-leak tests above: a real macrotask tick is
      // required to flush `debounceTime(0)` before the new route's fetch is even dispatched.
      paramMap$.next(convertToParamMap({ id: MEETING_ID_2 }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      refetch$.error({ status: 500 });
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      expect((component as unknown as { meetingLoadFailed: () => boolean }).meetingLoadFailed()).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).not.toBeNull();
    });

    // Bot review follow-up on PR #2046 (cursor): the leak-prevention fix above only cleared
    // `meetingLoadFailed` on a settled success, not synchronously when a new route attempt starts.
    // So a same-route background failure that left `meetingLoadFailed` set would still be flagged
    // after navigating to a genuinely different meeting, and the new route's `!meetingMatchesRoute()`
    // mismatch tripped the error branch immediately — before the new route's fetch even started.
    it('shows the skeleton, not a stale error, while a newly-navigated meeting is still fetching after a same-route failure', async () => {
      const MEETING_ID_2 = 'meeting-2';
      const initialRefresh$ = new Subject<{ meeting: Meeting; project: PublicMeetingProject }>();
      const refetch$ = new Subject<{ meeting: Meeting; project: PublicMeetingProject }>();
      getPublicMeeting.mockImplementation((id: string) => {
        if (id === MEETING_ID_2) {
          return refetch$;
        }
        return initialRefresh$;
      });

      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      const component = fixture.componentInstance;
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      initialRefresh$.next({ meeting: buildMeeting(), project: buildProject() });
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      // Same-route background failure (dealako's original scenario): flags `meetingLoadFailed`
      // but the error branch stays suppressed because the route still matches.
      component.onMaterialsChanged();
      await new Promise((resolve) => setTimeout(resolve, 0));
      initialRefresh$.error({ status: 500 });
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();
      expect((component as unknown as { meetingLoadFailed: () => boolean }).meetingLoadFailed()).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).toBeNull();

      // Navigate to a different meeting. Its fetch is still pending — must not show the error
      // branch just because the previous route's failure flag was never cleared.
      paramMap$.next(convertToParamMap({ id: MEETING_ID_2 }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect((component as unknown as { meetingLoadFailed: () => boolean }).meetingLoadFailed()).toBe(false);
      expect(fixture.nativeElement.querySelector('[data-testid="meeting-join-error"]')).toBeNull();
    });

    it('sets meetingLoadFailed (not a not-found redirect) when the nested past-meeting fallback fails with a non-terminal status', async () => {
      getPublicMeeting.mockReturnValue(throwError(() => ({ status: 404 })));
      getPublicPastMeeting.mockReturnValue(throwError(() => ({ status: 500 })));

      const component = await createComponent();

      expect((component as unknown as { meetingLoadFailed: () => boolean }).meetingLoadFailed()).toBe(true);
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalledWith(['/meetings/not-found']);
    });
  });

  describe('host controls callout', () => {
    const HOST_KEY = '123456';

    const createFixture = async () => {
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();
      return fixture;
    };

    it('renders the callout with the panel when the payload carries a viewable host key', async () => {
      getPublicMeeting.mockReturnValue(of({ meeting: buildMeeting({ host_key: HOST_KEY, can_view_host_key: true }), project: buildProject() }));

      const fixture = await createFixture();

      const callout = fixture.nativeElement.querySelector('[data-testid="host-controls-callout"]');
      expect(callout).not.toBeNull();
      expect(callout.querySelector('[data-testid="meeting-host-key"]')).not.toBeNull();
      // D8 instruction copy ships with the panel.
      expect(callout.querySelector('[data-testid="host-key-instructions"]')?.textContent).toContain('Claim Host');
    });

    it('renders no callout when the payload has no viewable host key (default fixture)', async () => {
      const fixture = await createFixture();

      expect(fixture.nativeElement.querySelector('[data-testid="host-controls-callout"]')).toBeNull();
    });

    it('masks the key until toggled, then reveals it with the copy button', async () => {
      getPublicMeeting.mockReturnValue(of({ meeting: buildMeeting({ host_key: HOST_KEY, can_view_host_key: true }), project: buildProject() }));
      const fixture = await createFixture();

      const toggle = fixture.nativeElement.querySelector('[data-testid="host-key-toggle"]') as HTMLElement;
      expect(toggle.textContent).toContain('Host Key');
      expect(toggle.textContent).not.toContain(HOST_KEY);
      expect(fixture.nativeElement.querySelector('[data-testid="host-key-copy"]')).toBeNull();

      toggle.click();
      fixture.detectChanges();

      expect(toggle.textContent).toContain(`Host Key: ${HOST_KEY}`);
      expect(fixture.nativeElement.querySelector('[data-testid="host-key-copy"]')).not.toBeNull();
    });
  });

  describe('removing yourself from the meeting', () => {
    const REMOVE_BUTTON = '[data-testid="leave-meeting-button"]';
    const REGISTER_BUTTON = '[data-testid="register-meeting-button"]';

    const createFixture = async (meeting: Meeting) => {
      // This describe block is scoped to signed-in invitee/organizer viewers, who always get full_access per
      // the controller — without it, the new liveMeetingCanJoin gate would (incorrectly) treat them as anonymous.
      getPublicMeeting.mockReturnValue(of({ meeting, project: buildProject(), full_access: true }));
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();
      await vi.waitFor(() => expect(fixture.componentInstance.meeting()?.id).toBe(meeting.id));
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();
      return fixture;
    };

    /** Takes over the dialog the component's own `ConfirmationService` would open, and accepts it. */
    const confirmAndAccept = async (fixture: Awaited<ReturnType<typeof createFixture>>) => {
      const confirmation = fixture.debugElement.injector.get(ConfirmationService);
      const confirm = vi.spyOn(confirmation, 'confirm').mockImplementation((options) => {
        options.accept?.();
        return confirmation;
      });
      fixture.componentInstance.confirmLeaveMeeting();
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();
      return confirm;
    };

    it('offers the action to a signed-in invitee who is not an organizer', async () => {
      const fixture = await createFixture(buildMeeting({ organizer: false, invited: true }));

      expect(fixture.nativeElement.querySelector(REMOVE_BUTTON)).not.toBeNull();
      expect(fixture.nativeElement.querySelector(REGISTER_BUTTON)).toBeNull();
    });

    it('does not offer it to someone who is not invited, who can register instead', async () => {
      const fixture = await createFixture(buildMeeting({ organizer: false, invited: false }));

      expect(fixture.nativeElement.querySelector(REMOVE_BUTTON)).toBeNull();
      expect(fixture.nativeElement.querySelector(REGISTER_BUTTON)).not.toBeNull();
    });

    it('does not carry a removal from another meeting over to this one', async () => {
      removedIds.set(new Set(['some-other-meeting']));

      const fixture = await createFixture(buildMeeting({ organizer: false, invited: true }));

      expect(fixture.nativeElement.querySelector(REMOVE_BUTTON)).not.toBeNull();
    });

    it('offers it to someone invited through a committee, and does not offer registering', async () => {
      const fixture = await createFixture(buildMeeting({ organizer: false, invited: true, invited_via_committee: true }));

      expect(fixture.nativeElement.querySelector(REMOVE_BUTTON)).not.toBeNull();
      expect(fixture.nativeElement.querySelector(REGISTER_BUTTON)).toBeNull();
    });

    it('tells a committee invitee the committee will not invite them again', async () => {
      const fixture = await createFixture(buildMeeting({ organizer: false, invited: true, invited_via_committee: true }));

      const confirmation = fixture.debugElement.injector.get(ConfirmationService);
      const confirm = vi.spyOn(confirmation, 'confirm').mockReturnValue(confirmation);

      fixture.componentInstance.confirmLeaveMeeting();

      expect(confirm.mock.calls[0][0].message).toContain("it won't invite you to this meeting again");
    });

    it('escapes the title, since PrimeNG renders the message as HTML', async () => {
      const fixture = await createFixture(buildMeeting({ organizer: false, invited: true, title: 'TSC <EU/APAC> & sync' }));
      const confirmation = fixture.debugElement.injector.get(ConfirmationService);
      const confirm = vi.spyOn(confirmation, 'confirm').mockReturnValue(confirmation);

      fixture.componentInstance.confirmLeaveMeeting();

      expect(confirm.mock.calls[0][0].message).toContain('"TSC &lt;EU/APAC&gt; &amp; sync"');
    });

    it('offers it to an organizer who is also registered, and says they stay an organizer', async () => {
      const fixture = await createFixture(buildMeeting({ organizer: true, invited: true }));
      const confirmation = fixture.debugElement.injector.get(ConfirmationService);
      const confirm = vi.spyOn(confirmation, 'confirm').mockReturnValue(confirmation);

      expect(fixture.nativeElement.querySelector(REMOVE_BUTTON)).not.toBeNull();

      fixture.componentInstance.confirmLeaveMeeting();

      expect(confirm.mock.calls[0][0].message).toContain('You will still be an organizer of this meeting.');
    });

    it('does not offer it to an organizer who is not registered', async () => {
      const fixture = await createFixture(buildMeeting({ organizer: true, invited: false }));

      expect(fixture.nativeElement.querySelector(REMOVE_BUTTON)).toBeNull();
    });

    it('shows an invited organizer their response controls alongside the guest overview, without a toggle', async () => {
      const fixture = await createFixture(buildMeeting({ organizer: true, invited: true, is_invite_responses_enabled: true }));

      expect(fixture.debugElement.query(By.directive(RsvpButtonGroupComponent))).not.toBeNull();
      expect(fixture.debugElement.query(By.directive(MeetingRsvpDetailsComponent))).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="toggle-rsvp-view-button"]')).toBeNull();
    });

    const organizerAnswer = (overrides: Partial<MeetingRsvp> = {}) =>
      ({
        id: 'synthetic-organizer-response',
        meeting_id: MEETING_ID,
        registrant_id: 'synthetic-organizer-registration',
        response_type: 'accepted',
        scope: 'all',
        created_at: '2026-10-12T10:00:00Z',
        ...overrides,
      }) as MeetingRsvp;

    it('keeps a retained organizer answer in the guest overview while the date lookup is stale', async () => {
      const retained = organizerAnswer();
      vi.mocked(TestBed.inject(UserService).confirmedMeetingRsvps).mockReturnValue([retained]);
      const fixture = await createFixture(buildMeeting({ organizer: true, invited: true, is_invite_responses_enabled: true }));

      expect(fixture.componentInstance.currentUserRsvp()).toBeNull();
      expect(fixture.componentInstance.overviewConfirmedRsvps()).toEqual([retained]);
      const overview = fixture.debugElement.query(By.directive(MeetingRsvpDetailsComponent)).componentInstance as MeetingRsvpDetailsComponent;
      expect(overview.confirmedRsvps()).toEqual([retained]);
    });

    it('refetches the organizer answer when the viewer identity changes in place', async () => {
      const fixture = await createFixture(buildMeeting({ organizer: true, invited: true, is_invite_responses_enabled: true }));
      const callsBefore = getMeetingRsvpForCurrentUser.mock.calls.length;
      const swapped = organizerAnswer({ id: 'synthetic-other-viewer-response', response_type: 'maybe' });
      getMeetingRsvpForCurrentUser.mockReturnValue(of(swapped));

      (TestBed.inject(UserService).meetingFeedIdentity as ReturnType<typeof signal<string>>).set('synthetic-other\0me');
      await TestBed.inject(ApplicationRef).whenStable();

      expect(getMeetingRsvpForCurrentUser.mock.calls.length).toBe(callsBefore + 1);
      expect(fixture.componentInstance.currentUserRsvp()).toEqual(swapped);
    });

    it('removes the viewer once confirmed and swaps the action for registering, even while the refetched flag is stale', async () => {
      const fixture = await createFixture(buildMeeting({ organizer: false, invited: true }));

      await confirmAndAccept(fixture);

      expect(removeMyMeetingRegistration).toHaveBeenCalledWith(MEETING_ID, 'meeting-join');
      expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
      // `getPublicMeeting` keeps answering `invited: true`, which is the indexing lag the page must outlast.
      expect(fixture.nativeElement.querySelector(REMOVE_BUTTON)).toBeNull();
      expect(fixture.nativeElement.querySelector(REGISTER_BUTTON)).not.toBeNull();
    });

    describe('resend invite', () => {
      const RESEND_BUTTON = '[data-testid="resend-invite-button"]';
      const RESEND_ORGANIZER_BUTTON = '[data-testid="resend-invite-organizer-button"]';

      /** Takes over the dialog the component's own `ConfirmationService` would open; accepts it only when asked to. */
      const answerResendConfirmation = (fixture: Awaited<ReturnType<typeof createFixture>>, accept: boolean) => {
        const confirmation = fixture.debugElement.injector.get(ConfirmationService);
        return vi.spyOn(confirmation, 'confirm').mockImplementation((options) => {
          if (accept) options.accept?.();
          return confirmation;
        });
      };

      it('offers the action to a signed-in invitee and resends to their own registration once confirmed', async () => {
        const fixture = await createFixture(buildMeeting({ organizer: false, invited: true }));
        const button = fixture.nativeElement.querySelector(RESEND_BUTTON);
        const confirm = answerResendConfirmation(fixture, true);

        expect(button).not.toBeNull();
        fixture.componentInstance.confirmResendInvite();

        expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ header: 'Resend Your Invitation', acceptLabel: 'Resend', rejectLabel: 'Cancel' }));
        expect(resendMyMeetingInvitation).toHaveBeenCalledTimes(1);
        expect(resendMyMeetingInvitation).toHaveBeenCalledWith(MEETING_ID, undefined);
        expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Invitation Sent' }));
      });

      it('sends nothing when the viewer cancels the confirmation from the page button', async () => {
        const fixture = await createFixture(buildMeeting({ organizer: false, invited: true }));
        const confirm = answerResendConfirmation(fixture, false);

        fixture.debugElement.query(By.css(RESEND_BUTTON)).triggerEventHandler('onClick', new MouseEvent('click'));
        await TestBed.inject(ApplicationRef).whenStable();

        expect(confirm).toHaveBeenCalledTimes(1);
        expect(resendMyMeetingInvitation).not.toHaveBeenCalled();
        expect(toastAdd).not.toHaveBeenCalled();
      });

      it('resends for the occurrence the page is showing, so the matching registration is chosen', async () => {
        const nextStart = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        const fixture = await createFixture(
          buildMeeting({
            organizer: false,
            invited: true,
            occurrences: [{ occurrence_id: 'occ-next', start_time: nextStart, duration: 60 }] as Meeting['occurrences'],
          })
        );

        expect(fixture.componentInstance.currentOccurrence()?.occurrence_id).toBe('occ-next');
        answerResendConfirmation(fixture, true);
        fixture.componentInstance.confirmResendInvite();

        expect(resendMyMeetingInvitation).toHaveBeenCalledWith(MEETING_ID, 'occ-next');
      });

      it('offers the action to an invited organizer in their own slot', async () => {
        const fixture = await createFixture(buildMeeting({ organizer: true, invited: true }));

        expect(fixture.nativeElement.querySelector(RESEND_ORGANIZER_BUTTON)).not.toBeNull();
        expect(fixture.nativeElement.querySelector(RESEND_BUTTON)).toBeNull();
      });

      it('does not offer the action to a viewer who is not registered', async () => {
        const fixture = await createFixture(buildMeeting({ organizer: false, invited: false }));

        expect(fixture.nativeElement.querySelector(RESEND_BUTTON)).toBeNull();
        expect(fixture.componentInstance.canResendInvite()).toBe(false);
      });

      it('stops offering the action once the viewer has removed themselves', async () => {
        const fixture = await createFixture(buildMeeting({ organizer: false, invited: true }));

        await confirmAndAccept(fixture);

        expect(fixture.nativeElement.querySelector(RESEND_BUTTON)).toBeNull();
      });

      it('ignores a second click while a resend is in flight', async () => {
        const pending$ = new Subject<{ message: string }>();
        resendMyMeetingInvitation.mockReturnValue(pending$);
        const fixture = await createFixture(buildMeeting({ organizer: false, invited: true }));
        const confirm = answerResendConfirmation(fixture, true);

        fixture.componentInstance.confirmResendInvite();
        fixture.componentInstance.confirmResendInvite();

        // The second click opens no second dialog while the first send is in flight.
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(resendMyMeetingInvitation).toHaveBeenCalledTimes(1);
        expect(fixture.componentInstance.resendingInvite()).toBe(true);
        pending$.next({ message: 'ok' });
        pending$.complete();
        expect(fixture.componentInstance.resendingInvite()).toBe(false);
      });

      it('shows the BFF message for a validation failure and generic copy for anything else', async () => {
        resendMyMeetingInvitation
          .mockReturnValueOnce(
            throwError(() => new HttpErrorResponse({ status: 400, error: { code: 'VALIDATION_ERROR', error: 'Unable to determine your identity' } }))
          )
          .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403, error: { code: 'FORBIDDEN', error: 'upstream detail' } })));
        const fixture = await createFixture(buildMeeting({ organizer: false, invited: true }));
        answerResendConfirmation(fixture, true);

        fixture.componentInstance.confirmResendInvite();
        fixture.componentInstance.confirmResendInvite();

        expect(toastAdd).toHaveBeenNthCalledWith(
          1,
          expect.objectContaining({ severity: 'error', detail: expect.stringContaining('Unable to determine your identity') })
        );
        expect(toastAdd).toHaveBeenNthCalledWith(
          2,
          expect.objectContaining({ severity: 'error', detail: 'Unable to resend the invitation. Please try again.' })
        );
        expect(fixture.componentInstance.resendingInvite()).toBe(false);
      });
    });

    describe('opened from the remove-yourself link in an email or calendar event', () => {
      // The link opens the page with `?action=leave`; the confirmation is handled before the fixture settles,
      // so the dialog is taken over at the prototype instead of on the component's own service.
      const confirmSpy = () =>
        vi.spyOn(ConfirmationService.prototype, 'confirm').mockImplementation(function (this: ConfirmationService, options) {
          options.accept?.();
          return this;
        });

      afterEach(() => vi.restoreAllMocks());

      it('asks the signed-in invitee to confirm, then removes them with the email-link source and drops the param', async () => {
        queryParamMap$.next(convertToParamMap({ action: 'leave' }));
        const confirm = confirmSpy();

        await createFixture(buildMeeting({ organizer: false, invited: true }));

        expect(confirm).toHaveBeenCalledTimes(1);
        expect(removeMyMeetingRegistration).toHaveBeenCalledWith(MEETING_ID, 'email-link');
        expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { action: null }, replaceUrl: true }));
      });

      it('does not remove anyone before the confirmation is accepted', async () => {
        queryParamMap$.next(convertToParamMap({ action: 'leave' }));
        const confirm = vi.spyOn(ConfirmationService.prototype, 'confirm').mockImplementation(function (this: ConfirmationService) {
          return this;
        });

        await createFixture(buildMeeting({ organizer: false, invited: true }));

        expect(confirm).toHaveBeenCalledTimes(1);
        expect(removeMyMeetingRegistration).not.toHaveBeenCalled();
      });

      it('tells a viewer who is not registered, without offering to remove them', async () => {
        queryParamMap$.next(convertToParamMap({ action: 'leave' }));
        const confirm = confirmSpy();

        await createFixture(buildMeeting({ organizer: false, invited: false }));

        expect(confirm).not.toHaveBeenCalled();
        expect(removeMyMeetingRegistration).not.toHaveBeenCalled();
        expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'info', summary: 'Not registered' }));
      });

      describe('while the meeting is joinable', () => {
        const JOIN_LINK = 'https://zoom.us/j/1234567890';
        const joinableMeeting = () => buildMeeting({ organizer: false, invited: true, start_time: new Date().toISOString() });

        afterEach(() => vi.restoreAllMocks());

        it('opens Zoom without the link (control for the tests below)', async () => {
          const open = vi.spyOn(window, 'open').mockReturnValue(null);
          getPublicMeetingJoinUrl.mockReturnValue(of({ link: JOIN_LINK }));

          await createFixture(joinableMeeting());

          expect(open).toHaveBeenCalledTimes(1);
        });

        it("joins as the impersonator — their email and display name, never the impersonation target's", async () => {
          const open = vi.spyOn(window, 'open').mockReturnValue(null);
          getPublicMeetingJoinUrl.mockReturnValue(of({ link: JOIN_LINK }));
          const userService = TestBed.inject(UserService);
          (userService.user as WritableSignal<User | null>).set({ name: 'Rashad Mohammed', email: 'rashad@acme-motors.example' } as User);
          Object.defineProperty(userService, 'meetingJoinIdentity', {
            value: signal({ name: 'Andres Tobon', email: 'andres@acme-motors.example' }),
          });

          await createFixture(joinableMeeting());

          expect(getPublicMeetingJoinUrl).toHaveBeenCalledWith(expect.any(String), null, { email: 'andres@acme-motors.example' });
          expect(open).toHaveBeenCalledTimes(1);
          const openedUrl = String(open.mock.calls[0][0]);
          expect(openedUrl).toContain('uname=Andres%20Tobon');
          expect(openedUrl).not.toContain('Rashad');
        });

        it('does not open Zoom behind the prompt, even when the join URL arrives after the param is dropped', async () => {
          queryParamMap$.next(convertToParamMap({ action: 'leave' }));
          const open = vi.spyOn(window, 'open').mockReturnValue(null);
          const confirm = confirmSpy();
          const joinUrl$ = new Subject<{ link: string }>();
          getPublicMeetingJoinUrl.mockReturnValue(joinUrl$);

          await createFixture(joinableMeeting());
          expect(confirm).toHaveBeenCalledTimes(1);
          expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { action: null } }));

          joinUrl$.next({ link: JOIN_LINK });
          await TestBed.inject(ApplicationRef).whenStable();

          expect(open).not.toHaveBeenCalled();
        });
      });

      it('shows the real confirmation on an emailed page load and removes the viewer once they confirm', async () => {
        // The real dialog is rendered, and PrimeNG's dialog template needs an animation renderer.
        TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
        queryParamMap$.next(convertToParamMap({ action: 'leave' }));
        const invitedMeeting = buildMeeting({ organizer: false, invited: true });
        // The live refetch behind the seed must agree with it, or the page would see an un-invited viewer.
        getPublicMeeting.mockReturnValue(of({ meeting: invitedMeeting, project: buildProject() }));
        TestBed.inject(TransferState).set(MEETING_JOIN_STATE_KEY, {
          meeting: { ...invitedMeeting, project: buildProject() },
          loadedViaPastMeetingId: false,
          pastMeetingFullAccess: false,
          liveMeetingFullAccess: false,
          liveMeetingCanJoin: false,
          meetingLoadFailed: false,
        });

        await TestBed.compileComponents();
        const fixture = TestBed.createComponent(MeetingJoinComponent);
        await TestBed.inject(ApplicationRef).whenStable();
        fixture.detectChanges();
        // PrimeNG renders the dialog body behind an open animation that never completes here, so its buttons can't be
        // clicked; the real service and dialog component are still in play, which is what a lost prompt would break.
        const dialog = () => fixture.debugElement.query(By.directive(ConfirmDialog)).componentInstance as ConfirmDialog;
        await vi.waitFor(() => expect(dialog().visible).toBe(true));

        expect(dialog().confirmation?.header).toBe('Remove Yourself');
        expect(removeMyMeetingRegistration).not.toHaveBeenCalled();

        dialog().onAccept();
        await TestBed.inject(ApplicationRef).whenStable();

        expect(removeMyMeetingRegistration).toHaveBeenCalledWith(MEETING_ID, 'email-link');
      });

      describe('when the viewer is signed out', () => {
        const stubLocation = () => {
          const location = { href: '' } as Location;
          vi.spyOn(window, 'location', 'get').mockReturnValue(location);
          return location;
        };

        it('sends them to login with a return link built from the route, keeping the password', async () => {
          authenticated.set(false);
          paramMap$.next(convertToParamMap({ id: MEETING_ID }));
          queryParamMap$.next(convertToParamMap({ action: 'leave', password: 'synthetic-pass' }));
          const location = stubLocation();

          await createFixture(buildMeeting({ organizer: false, invited: false }));

          expect(location.href).toBe(`/login?returnTo=${encodeURIComponent(`/meetings/${MEETING_ID}?action=leave&password=synthetic-pass`)}`);
        });

        it('does not fetch the meeting during server rendering, so a private meeting is not bounced to not-found', async () => {
          authenticated.set(false);
          queryParamMap$.next(convertToParamMap({ action: 'leave' }));
          TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });

          await TestBed.compileComponents();
          TestBed.createComponent(MeetingJoinComponent);
          await TestBed.inject(ApplicationRef).whenStable();

          expect(getPublicMeeting).not.toHaveBeenCalled();
          expect(TestBed.inject(Router).navigate).not.toHaveBeenCalledWith(['/meetings/not-found']);
        });
      });

      it('does not prompt for another meeting when the route changes before the linked one loads', async () => {
        queryParamMap$.next(convertToParamMap({ action: 'leave' }));
        const confirm = confirmSpy();
        const first$ = new Subject<{ meeting: Meeting; project: PublicMeetingProject }>();
        getPublicMeeting.mockReturnValue(first$);

        await TestBed.compileComponents();
        const fixture = TestBed.createComponent(MeetingJoinComponent);
        await TestBed.inject(ApplicationRef).whenStable();

        getPublicMeeting.mockReturnValue(of({ meeting: buildMeeting({ id: 'meeting-2', organizer: false, invited: true }), project: buildProject() }));
        paramMap$.next(convertToParamMap({ id: 'meeting-2' }));
        await vi.waitFor(() => expect(fixture.componentInstance.meeting()?.id).toBe('meeting-2'));
        await TestBed.inject(ApplicationRef).whenStable();

        expect(confirm).not.toHaveBeenCalled();
        expect(removeMyMeetingRegistration).not.toHaveBeenCalled();
      });

      it('does nothing without the action param', async () => {
        const confirm = confirmSpy();

        await createFixture(buildMeeting({ organizer: false, invited: true }));

        expect(confirm).not.toHaveBeenCalled();
        expect(removeMyMeetingRegistration).not.toHaveBeenCalled();
      });
    });

    it('keeps the action and shows the BFF message when it rejected the request itself', async () => {
      removeMyMeetingRegistration.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 400, error: { code: 'VALIDATION_ERROR', error: 'The registration could not be removed.' } }))
      );
      const fixture = await createFixture(buildMeeting({ organizer: false, invited: true }));

      await confirmAndAccept(fixture);

      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'error', detail: expect.stringContaining('The registration could not be removed.') })
      );
      expect(fixture.nativeElement.querySelector(REMOVE_BUTTON)).not.toBeNull();
    });

    const useRealUserService = (indexedMeeting: Meeting) => {
      TestBed.overrideProvider(HttpClient, {
        useValue: { get: vi.fn((url: string) => of(url === '/api/user/meetings' ? [indexedMeeting] : { profile: {} })) },
      });
      TestBed.overrideProvider(LensService, { useValue: { activeLens: signal('me') } });
      TestBed.overrideProvider(UserService, {
        useFactory: () => {
          const service = new UserService();
          service.user.set({ sub: 'synthetic-subject', username: 'synthetic-viewer', email: 'synthetic@example.com' } as User);
          service.authenticated.set(true);
          return service;
        },
      });
    };

    it.each([true, false])('keeps only live-registration page and personal-feed history after leaving (success=%s)', async (success) => {
      const rsvp = {
        id: 'synthetic-response',
        meeting_id: MEETING_ID,
        registrant_id: 'synthetic-old-registration',
        response_type: 'accepted',
        scope: 'all',
        created_at: '2026-10-12T10:00:00Z',
      } as MeetingRsvp;
      const meeting = buildMeeting({ organizer: false, invited: true, my_rsvp: rsvp, my_registrant_ids: [rsvp.registrant_id] });
      useRealUserService(meeting);
      if (success) removeMyMeetingRegistration.mockReturnValue(of({ removed_registrant_ids: [rsvp.registrant_id], remaining_registrant_ids: [] }));
      if (!success) removeMyMeetingRegistration.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      const fixture = await createFixture(meeting);
      const component = fixture.componentInstance;
      const userService = TestBed.inject(UserService);
      userService.recordConfirmedMeetingRsvp(rsvp);
      component.onRsvpChanged(rsvp);
      let rows: Meeting[] = [];
      const subscription = userService.getUserMeetings().subscribe((meetings) => (rows = meetings));
      expect(component.currentUserRsvp()).toEqual(rsvp);

      await confirmAndAccept(fixture);

      if (success) {
        expect(component.currentUserRsvp()).toBeNull();
        expect(rows[0].my_rsvp).toBeNull();
        const registrationClose$ = new Subject<{ registered: boolean }>();
        const dialogs = fixture.debugElement.injector.get(DialogService);
        vi.spyOn(dialogs, 'open').mockReturnValue({ onClose: registrationClose$ } as unknown as DynamicDialogRef);
        component.registerForMeeting();
        registrationClose$.next({ registered: true });
        await TestBed.inject(ApplicationRef).whenStable();
        fixture.detectChanges();
        expect(component.effectivelyInvited()).toBe(true);
        component.onRsvpChanged({ ...rsvp, id: 'synthetic-late-old-acknowledgement' });
        userService.recordConfirmedMeetingRsvp(rsvp);
        expect(component.currentUserRsvp()).toBeNull();
        expect(rows[0].my_rsvp).toBeNull();
      } else {
        expect(component.currentUserRsvp()).toEqual(rsvp);
        expect(rows[0].my_rsvp).toEqual(rsvp);
        expect(component.canLeaveMeeting()).toBe(true);
      }
      subscription.unsubscribe();
    });

    it('keeps the survivor invited and retains its answer when only another registration was removed', async () => {
      const removed = organizerAnswer({ registrant_id: 'synthetic-removed-registration', scope: 'single', occurrence_id: '4099766400' });
      const survivor = organizerAnswer({
        id: 'synthetic-surviving-answer',
        registrant_id: 'synthetic-surviving-registration',
        scope: 'single',
        occurrence_id: '4099766400',
        response_type: 'maybe',
      });
      const meeting = buildMeeting({ organizer: false, invited: true, my_rsvp: removed, my_registrant_ids: [removed.registrant_id, survivor.registrant_id] });
      useRealUserService(meeting);
      removeMyMeetingRegistration.mockReturnValue(of({ removed_registrant_ids: [removed.registrant_id], remaining_registrant_ids: [survivor.registrant_id] }));
      const fixture = await createFixture(meeting);
      const users = TestBed.inject(UserService);
      users.recordConfirmedMeetingRsvp(removed);
      const savedSurvivor = users.recordConfirmedMeetingRsvp(survivor)!;
      fixture.componentInstance.onRsvpChanged(savedSurvivor);

      await confirmAndAccept(fixture);

      expect(fixture.componentInstance.effectivelyInvited()).toBe(true);
      expect(fixture.nativeElement.querySelector(REMOVE_BUTTON)).not.toBeNull();
      expect(fixture.nativeElement.querySelector(REGISTER_BUTTON)).toBeNull();
      expect(removedIds()).toEqual(new Set());
      expect(users.confirmedMeetingRsvps(MEETING_ID)).toEqual([savedSurvivor]);
      expect(fixture.componentInstance.currentUserRsvp()).toEqual(savedSurvivor);
      expect(fixture.componentInstance.overviewConfirmedRsvps()).toContainEqual(savedSurvivor);
      expect(fixture.componentInstance.overviewConfirmedRsvps()).not.toContainEqual(removed);
      expect(users.isMeetingRsvpCurrent(removed, meeting)).toBe(false);
      expect(users.isMeetingRsvpCurrent(savedSurvivor, meeting)).toBe(true);
      expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }));
      expect(toastAdd).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    });

    it('recovers a fresh-load survivor answer in join controls, page status, and the active personal feed', async () => {
      const removed = organizerAnswer({ registrant_id: 'synthetic-removed-registration', created_at: '2026-10-12T12:00:00Z' });
      const survivor = organizerAnswer({ id: 'synthetic-survivor-answer', registrant_id: 'synthetic-survivor-registration', response_type: 'maybe' });
      const meeting = buildMeeting({
        organizer: false,
        invited: true,
        is_invite_responses_enabled: true,
        my_rsvp: removed,
        my_registrant_ids: [removed.registrant_id, survivor.registrant_id],
      });
      useRealUserService(meeting);
      getMeetingRsvpForCurrentUser.mockReturnValue(of(removed));
      removeMyMeetingRegistration.mockReturnValue(
        of({ removed_registrant_ids: [removed.registrant_id], remaining_registrant_ids: [survivor.registrant_id], remaining_rsvps: [survivor] })
      );
      TestBed.overrideComponent(MeetingJoinComponent, {
        set: { template: '@if (meeting(); as currentMeeting) { <lfx-rsvp-button-group [meeting]="currentMeeting" /> }', imports: [RsvpButtonGroupComponent] },
      });
      const fixture = await createFixture(meeting);
      const buttons = fixture.debugElement.query(By.directive(RsvpButtonGroupComponent)).componentInstance as RsvpButtonGroupComponent;
      const users = TestBed.inject(UserService);
      let rows: Meeting[] = [];
      const subscription = users.getUserMeetings().subscribe((meetings) => (rows = meetings));
      expect(buttons.selectedResponse()).toBe('accepted');
      expect(users.confirmedMeetingRsvps(MEETING_ID)).toEqual([]);

      await confirmAndAccept(fixture);

      expect(fixture.componentInstance.currentUserRsvp()).toEqual(survivor);
      expect(fixture.componentInstance.overviewConfirmedRsvps()).toContainEqual(survivor);
      expect(buttons.selectedResponse()).toBe('maybe');
      expect(rows[0].my_rsvp).toEqual(survivor);
      expect(fixture.componentInstance.effectivelyInvited()).toBe(true);
      subscription.unsubscribe();
    });

    it('keeps a late removal attached to its dispatch subject rather than clearing the new viewer', async () => {
      const meeting = buildMeeting({ organizer: false, invited: true });
      useRealUserService(meeting);
      const removal$ = new Subject<MeetingRegistrationRemovalResult>();
      removeMyMeetingRegistration.mockReturnValue(removal$);
      const fixture = await createFixture(meeting);
      const userService = TestBed.inject(UserService);
      const rsvp = {
        id: 'synthetic-response',
        meeting_id: MEETING_ID,
        registrant_id: 'synthetic-registration',
        response_type: 'accepted',
        scope: 'all',
        created_at: '2026-10-12T10:00:00Z',
      } as MeetingRsvp;
      userService.recordConfirmedMeetingRsvp(rsvp);
      await confirmAndAccept(fixture);
      userService.user.set({ sub: 'synthetic-other', username: 'synthetic-viewer' } as User);
      userService.recordConfirmedMeetingRsvp({ ...rsvp, id: 'synthetic-other-response', response_type: 'maybe' });
      let rows: Meeting[] = [];
      const subscription = userService.getUserMeetings().subscribe((meetings) => (rows = meetings));

      removal$.next({ removed_registrant_ids: [rsvp.registrant_id], remaining_registrant_ids: [] });

      expect(rows[0].my_rsvp?.response_type).toBe('maybe');
      expect(fixture.componentInstance.canLeaveMeeting()).toBe(true);
      expect(removedIds()).toEqual(new Set());
      subscription.unsubscribe();
    });

    it('clears a fetched-only invitee answer through leave/rejoin while the RSVP control stays mounted', async () => {
      const rsvp = {
        id: 'synthetic-fetched-response',
        meeting_id: MEETING_ID,
        registrant_id: 'synthetic-fetched-registration',
        response_type: 'accepted',
        scope: 'all',
        created_at: '2026-10-12T10:00:00Z',
      } as MeetingRsvp;
      const meeting = buildMeeting({ organizer: false, invited: true, is_invite_responses_enabled: true });
      removeMyMeetingRegistration.mockReturnValue(of({ removed_registrant_ids: [rsvp.registrant_id], remaining_registrant_ids: [] }));
      useRealUserService(meeting);
      getMeetingRsvpForCurrentUser.mockReturnValue(of(rsvp));
      TestBed.overrideComponent(MeetingJoinComponent, {
        set: {
          template: '@if (meeting(); as currentMeeting) { <lfx-rsvp-button-group [meeting]="currentMeeting" /> }',
          imports: [RsvpButtonGroupComponent],
        },
      });
      const fixture = await createFixture(meeting);
      const buttons = fixture.debugElement.query(By.directive(RsvpButtonGroupComponent)).componentInstance as RsvpButtonGroupComponent;
      expect(buttons.selectedResponse()).toBe('accepted');

      await confirmAndAccept(fixture);
      expect(buttons.selectedResponse()).toBeNull();
      const registrationClose$ = new Subject<{ registered: boolean }>();
      const dialogs = fixture.debugElement.injector.get(DialogService);
      vi.spyOn(dialogs, 'open').mockReturnValue({ onClose: registrationClose$ } as unknown as DynamicDialogRef);
      fixture.componentInstance.registerForMeeting();
      registrationClose$.next({ registered: true });
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();
      expect(fixture.componentInstance.effectivelyInvited()).toBe(true);
      expect(buttons.selectedResponse()).toBeNull();
      expect(fixture.componentInstance.currentUserRsvp()).toBeNull();
    });
  });

  // GH bug: a private meeting reached without full access (no session at all, or a guest who only
  // has the shared password) must show title + "Join as Guest" only — no agenda, docs, or date/time.
  describe('private live meeting access gating', () => {
    const renderLiveMeeting = async (overrides: Partial<Meeting> = {}, fullAccess: boolean): Promise<HTMLElement> => {
      getPublicMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({ visibility: MeetingVisibility.PRIVATE, restricted: true, description: 'Secret agenda details', ...overrides }),
          project: buildProject(),
          full_access: fullAccess,
        })
      );
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      return fixture.nativeElement as HTMLElement;
    };

    it('hides the agenda from an unauthenticated viewer but still offers the guest join form', async () => {
      authenticated.set(false);
      const page = await renderLiveMeeting({}, false);

      expect(page.querySelector('[data-testid="meeting-description"]')).toBeNull();
      expect(page.querySelector('[data-testid="meeting-join-sign-in"]')).not.toBeNull();
      expect(page.querySelector('lfx-guest-form')).not.toBeNull();
    });

    it('hides the agenda from an authenticated guest-only viewer (password access, no real membership)', async () => {
      authenticated.set(true);
      const page = await renderLiveMeeting({ organizer: false, invited: false }, false);

      expect(page.querySelector('[data-testid="meeting-description"]')).toBeNull();
      expect(page.textContent).toContain('This is a private meeting');
    });

    it('shows full meeting details to an authenticated viewer with real access', async () => {
      authenticated.set(true);
      const page = await renderLiveMeeting({ organizer: true }, true);

      expect(page.querySelector('[data-testid="meeting-description"]')).not.toBeNull();
      expect(page.textContent).not.toContain('This is a private meeting');
    });

    // Per @copilot-pull-request-reviewer on PR #4000: the guest-form-renders assertions above don't
    // exercise can_join itself — a guest form can render while its Join button stays permanently
    // disabled. These drive the actual gate the server's can_join (via liveMeetingCanJoin) controls.
    it('fetches a join URL for a password-only guest when the server reports can_join: true (#3999 follow-up)', async () => {
      const joinLink = 'https://zoom.us/j/1234567890';
      authenticated.set(false);
      getPublicMeetingJoinUrl.mockReturnValue(of({ link: joinLink }));
      getPublicMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({ visibility: MeetingVisibility.PRIVATE, restricted: true, description: 'Secret agenda details' }),
          project: buildProject(),
          full_access: false,
          can_join: true,
        })
      );
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.componentInstance.joinForm.patchValue({ name: 'Guest Visitor', email: 'guest@acme-motors.example' });
      fixture.componentInstance.joinForm.updateValueAndValidity();
      // The join-URL stream debounces joinForm.statusChanges by 300ms before fetching.
      await new Promise((resolve) => setTimeout(resolve, 350));
      await TestBed.inject(ApplicationRef).whenStable();

      expect(fixture.componentInstance.canJoinMeeting()).toBe(true);
      expect(getPublicMeetingJoinUrl).toHaveBeenCalled();
      expect(fixture.componentInstance.fetchedJoinUrl()).toContain(joinLink);
    });

    it('never requests a join URL for a password-only guest when the server reports can_join: false (#3999 follow-up)', async () => {
      authenticated.set(false);
      getPublicMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({ visibility: MeetingVisibility.PRIVATE, restricted: true, description: 'Secret agenda details' }),
          project: buildProject(),
          full_access: false,
          can_join: false,
        })
      );
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.componentInstance.joinForm.patchValue({ email: 'guest@acme-motors.example' });
      fixture.componentInstance.joinForm.updateValueAndValidity();
      await TestBed.inject(ApplicationRef).whenStable();

      expect(fixture.componentInstance.canJoinMeeting()).toBe(false);
      expect(getPublicMeetingJoinUrl).not.toHaveBeenCalled();
      expect(fixture.componentInstance.fetchedJoinUrl()).toBeUndefined();
    });
  });

  // #4859 Session B: mobile polish on the meeting detail page.
  // can_review_summary maps to FGA v1_past_meeting#summary_approver (organizer or Meeting Host). A host is not an
  // organizer, so the join page they land on must still offer the editable modal for them.
  describe('AI summary modal for summary reviewers', () => {
    const PAST_COMPOSITE_ID = '1-1700000000000';
    const PENDING_SUMMARY = { uid: 'sum-1', approved: false, requires_approval: true, summary_data: { content: 'Notes', edited_content: '' } };

    const openSummary = async (overrides: Partial<Meeting>): Promise<{ open: ReturnType<typeof vi.spyOn>; component: MeetingJoinComponent }> => {
      paramMap$.next(convertToParamMap({ id: PAST_COMPOSITE_ID }));
      getPublicPastMeeting.mockReturnValue(of({ meeting: buildMeeting(overrides), project: buildProject(), full_access: true }));
      getPastMeetingSummary.mockReturnValue(of(PENDING_SUMMARY));
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      const open = vi
        .spyOn(fixture.debugElement.injector.get(DialogService), 'open')
        .mockReturnValue({ onClose: new Subject() } as unknown as DynamicDialogRef);
      fixture.componentInstance.openSummaryModal();
      return { open, component: fixture.componentInstance };
    };

    it('opens the editable modal for a host who is not an organizer', async () => {
      const { open } = await openSummary({ organizer: false, can_review_summary: true });

      expect(open).toHaveBeenCalledTimes(1);
      expect(open.mock.calls[0][0]).toBe(SummaryModalComponent);
      expect(open.mock.calls[0][1]?.data).toMatchObject({ summaryUid: 'sum-1', pastMeetingUid: MEETING_ID, readOnly: false, approved: false });
    });

    it('opens the editable modal for an organizer without the flag', async () => {
      const { open } = await openSummary({ organizer: true, can_review_summary: undefined });

      expect(open.mock.calls[0][0]).toBe(SummaryModalComponent);
    });

    it('opens the read-only view for a viewer who cannot review the summary', async () => {
      const { open } = await openSummary({ organizer: false, can_review_summary: false });

      expect(open).toHaveBeenCalledTimes(1);
      expect(open.mock.calls[0][0]).toBe(MeetingSummaryModalComponent);
    });

    it('shows the approval on the page right away when the reviewer approves', async () => {
      const { open, component } = await openSummary({ organizer: false, can_review_summary: true });

      const { onSummaryUpdated } = open.mock.calls[0][1]?.data as { onSummaryUpdated: (update: { content: string; approved: boolean }) => void };
      onSummaryUpdated({ content: 'Edited notes', approved: true });

      const summary = (
        component as unknown as { pastMeetingSummary: () => { approved: boolean; summary_data: { edited_content: string } } }
      ).pastMeetingSummary();
      expect(summary.approved).toBe(true);
      expect(summary.summary_data.edited_content).toBe('Edited notes');
    });

    it("drops the reviewer's local edit when the page moves to another meeting", async () => {
      const { open, component } = await openSummary({ organizer: false, can_review_summary: true });
      const { onSummaryUpdated } = open.mock.calls[0][1]?.data as { onSummaryUpdated: (update: { content: string; approved: boolean }) => void };
      onSummaryUpdated({ content: 'Edited notes for the first meeting', approved: true });

      // Same component instance, different past meeting with its own pending summary.
      getPublicPastMeeting.mockReturnValue(
        of({ meeting: buildMeeting({ id: 'meeting-2', organizer: false, can_review_summary: true }), project: buildProject(), full_access: true })
      );
      getPastMeetingSummary.mockReturnValue(of({ ...PENDING_SUMMARY, uid: 'sum-2' }));
      paramMap$.next(convertToParamMap({ id: '2-1700000000000' }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await TestBed.inject(ApplicationRef).whenStable();

      const summary = (component as unknown as { pastMeetingSummary: () => { uid: string; approved: boolean } }).pastMeetingSummary();
      expect(summary.uid).toBe('sum-2');
      expect(summary.approved).toBe(false);
    });

    it("ignores a late save from the first meeting once the second meeting's summary has loaded", async () => {
      const { open, component } = await openSummary({ organizer: false, can_review_summary: true });
      const { onSummaryUpdated } = open.mock.calls[0][1]?.data as { onSummaryUpdated: (update: { content: string; approved: boolean }) => void };

      getPublicPastMeeting.mockReturnValue(
        of({ meeting: buildMeeting({ id: 'meeting-2', organizer: false, can_review_summary: true }), project: buildProject(), full_access: true })
      );
      getPastMeetingSummary.mockReturnValue(of({ ...PENDING_SUMMARY, uid: 'sum-2' }));
      paramMap$.next(convertToParamMap({ id: '2-1700000000000' }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await TestBed.inject(ApplicationRef).whenStable();

      // Meeting 1's save resolves only now.
      onSummaryUpdated({ content: 'Late notes for the first meeting', approved: true });

      const summary = (
        component as unknown as { pastMeetingSummary: () => { uid: string; approved: boolean; summary_data: { edited_content: string } } }
      ).pastMeetingSummary();
      expect(summary.uid).toBe('sum-2');
      expect(summary.approved).toBe(false);
      expect(summary.summary_data.edited_content).toBe('');
    });
  });

  describe('deleting past meeting artifacts (#6750)', () => {
    const PAST_COMPOSITE_ID = '1-1700000000000';
    const SUMMARY = { uid: 'sum-1', approved: true, requires_approval: false, summary_data: { content: 'Notes', edited_content: '' } };

    const mountPast = async (overrides: Partial<Meeting>): Promise<ComponentFixture<MeetingJoinComponent>> => {
      paramMap$.next(convertToParamMap({ id: PAST_COMPOSITE_ID }));
      getPublicPastMeeting.mockReturnValue(of({ meeting: buildMeeting(overrides), project: buildProject(), full_access: true }));
      getPastMeetingSummary.mockReturnValue(of(SUMMARY));
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();
      return fixture;
    };

    it('gives the organizer a split AI summary button with a delete menu', async () => {
      const fixture = await mountPast({ organizer: true });
      const host = fixture.nativeElement as HTMLElement;

      expect(host.querySelector('[data-testid="meeting-artifact-actions-more-summary"]')).not.toBeNull();
    });

    it('keeps the plain AI summary button for a viewer who is not the organizer', async () => {
      const fixture = await mountPast({ organizer: false, can_review_summary: false });
      const host = fixture.nativeElement as HTMLElement;

      expect(host.querySelector('[data-testid="past-meeting-summary"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="meeting-artifact-actions-more-summary"]')).toBeNull();
    });

    it('shows a tombstoned transcript as a disabled button with the deleted tooltip', async () => {
      getPastMeetingTranscript.mockReturnValue(of({ id: PAST_COMPOSITE_ID, deleted_at: '2026-12-01T00:00:00Z' }));
      const fixture = await mountPast({ organizer: false });
      const host = fixture.nativeElement as HTMLElement;

      const wrapper = host.querySelector<HTMLElement>('[data-testid="transcript-deleted"]');
      expect(wrapper?.getAttribute('tabindex')).toBe('0');
      expect(wrapper?.querySelector('button')?.disabled).toBe(true);
      expect(host.querySelector('[data-testid="transcript-unavailable"]')).toBeNull();
    });

    it('lets the organizer delete from the summary dialog and disables the button once it closes deleted', async () => {
      const fixture = await mountPast({ organizer: true });
      const closed = new Subject<unknown>();
      const open = vi.spyOn(fixture.debugElement.injector.get(DialogService), 'open').mockReturnValue({ onClose: closed } as unknown as DynamicDialogRef);

      fixture.componentInstance.openSummaryModal();
      expect(open.mock.calls[0][1]?.data).toMatchObject({ canDelete: true, summaryUid: 'sum-1' });
      closed.next({ deleted: 'summary' });
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="summary-deleted"]')).not.toBeNull();
    });
  });

  describe('mobile polish (#4860, #4861, #4863)', () => {
    const PAST_START_TIME = '2020-01-01T00:00:00.000Z';

    const renderPage = async (overrides: Partial<Meeting> = {}): Promise<HTMLElement> => {
      getPublicMeeting.mockReturnValue(of({ meeting: buildMeeting(overrides), project: buildProject() }));
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await TestBed.inject(ApplicationRef).whenStable();
      return fixture.nativeElement as HTMLElement;
    };

    it('hides the hero logo below md and keeps it on desktop (#4860)', async () => {
      const page = await renderPage();

      const hero = page.querySelector('[data-testid="meeting-hero-logo"]');
      expect(hero).not.toBeNull();
      expect(hero?.classList.contains('hidden')).toBe(true);
      expect(hero?.classList.contains('md:flex')).toBe(true);
    });

    it('renders no AI Summary chip for a future meeting even when summaries are enabled (#4863)', async () => {
      const page = await renderPage({ ai_summary_enabled: true, start_time: FUTURE_START_TIME });

      expect(page.querySelector('[data-testid="meeting-badge-ai-summary"]')).toBeNull();
    });

    it('still renders the AI Summary chip for a past meeting with summaries enabled (#4863)', async () => {
      const page = await renderPage({ ai_summary_enabled: true, start_time: PAST_START_TIME });

      expect(page.querySelector('[data-testid="meeting-badge-ai-summary"]')).not.toBeNull();
    });

    it('renders no AI Summary chip for a past meeting without summaries enabled (#4863)', async () => {
      const page = await renderPage({ ai_summary_enabled: false, start_time: PAST_START_TIME });

      expect(page.querySelector('[data-testid="meeting-badge-ai-summary"]')).toBeNull();
    });

    describe('compact meta summary (#4861)', () => {
      const LONG_NAME = 'Maximilian Alexander Featherstonehaugh-Montgomery';

      it('keeps the desktop pills and hides them below md', async () => {
        const page = await renderPage({ owner: { name: LONG_NAME, username: 'mfm', email: 'mfm@acme-motors.example' } });

        const desktopRow = page.querySelector('[data-testid="meeting-meta-desktop"]');
        const mobile = page.querySelector('[data-testid="meeting-meta-mobile"]');
        expect(desktopRow?.classList.contains('hidden')).toBe(true);
        expect(desktopRow?.classList.contains('md:flex')).toBe(true);
        expect(mobile?.classList.contains('md:hidden')).toBe(true);
      });

      it('shows the viewer timezone abbreviation next to the time', async () => {
        const page = await renderPage();

        const abbreviation = page.querySelector('[data-testid="meeting-meta-mobile-timezone"]');
        expect(abbreviation?.textContent?.trim()).toBe(getTimezoneAbbreviation(FUTURE_START_TIME, getUserTimezone()));
      });

      it('names the scheduled zone as visible text when it differs from the viewer zone', async () => {
        const scheduledZone = getUserTimezone() === 'Asia/Tokyo' ? 'America/New_York' : 'Asia/Tokyo';
        const page = await renderPage({ timezone: scheduledZone });

        expect(page.querySelector('[data-testid="meeting-meta-mobile-scheduled-zone"]')?.textContent).toContain(`Scheduled in ${scheduledZone}`);
      });

      it('omits the scheduled zone line when it matches the viewer zone', async () => {
        const page = await renderPage({ timezone: getUserTimezone() });

        expect(page.querySelector('[data-testid="meeting-meta-mobile-scheduled-zone"]')).toBeNull();
      });

      it('still shows foundation and project when the guest projection has no start_time', async () => {
        const page = await renderPage({ start_time: undefined as unknown as string });

        expect(page.querySelector('[data-testid="meeting-meta-mobile-context"]')?.textContent).toContain('Test Project');
      });

      it('shows foundation and project on one line', async () => {
        const page = await renderPage();

        expect(page.querySelector('[data-testid="meeting-meta-mobile-context"]')?.textContent).toContain('Test Project');
      });

      it('shows the full organizer name without truncating it', async () => {
        const page = await renderPage({ owner: { name: LONG_NAME, username: 'mfm', email: 'mfm@acme-motors.example' } });

        const organizer = page.querySelector('[data-testid="meeting-meta-mobile-organizer"]');
        expect(organizer?.textContent).toContain(`Organized by ${LONG_NAME}`);
        expect(organizer?.querySelector('.truncate')).toBeNull();
        expect(organizer?.classList.contains('truncate')).toBe(false);
      });

      it('falls back to Linux Foundation when the meeting was created by a service account', async () => {
        const page = await renderPage({ owner: { username: 'zoom.webhooks', email: 'zoom.webhooks@example.com' } });

        expect(page.querySelector('[data-testid="meeting-meta-mobile-organizer"]')?.textContent).toContain('Organized by Linux Foundation');
      });

      it('does not show the organizer to unauthenticated viewers', async () => {
        authenticated.set(false);
        const page = await renderPage({ owner: { name: LONG_NAME, username: 'mfm', email: 'mfm@acme-motors.example' } });

        expect(page.querySelector('[data-testid="meeting-meta-mobile-organizer"]')).toBeNull();
      });
    });
  });
  describe('sticky actions bar (#4862)', () => {
    // The guests-drawer test opens the real PrimeNG drawer, whose template needs the animation providers.
    beforeEach(() => TestBed.configureTestingModule({ providers: [provideNoopAnimations()] }));

    const settle = (): Promise<void> => TestBed.inject(ApplicationRef).whenStable();
    const bar = (fixture: ComponentFixture<MeetingJoinComponent>) =>
      fixture.nativeElement.querySelector('[data-testid="meeting-join-sticky-bar"]') as HTMLElement | null;
    const part = (fixture: ComponentFixture<MeetingJoinComponent>, id: string) =>
      fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

    const render = async (
      overrides: Partial<Meeting> = {},
      access: { full_access: boolean } = { full_access: true }
    ): Promise<ComponentFixture<MeetingJoinComponent>> => {
      getPublicMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({ organizer: false, invited: true, title: 'Board Sync', ...overrides }),
          project: buildProject(),
          ...access,
          can_join: false,
        })
      );
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await settle();
      return fixture;
    };

    it('shows Resend Invite first and a disabled Join with the unlock time to an invitee of a future meeting', async () => {
      const fixture = await render();

      expect(bar(fixture)).not.toBeNull();
      const resend = part(fixture, 'sticky-resend-invite') as HTMLElement;
      const join = part(fixture, 'sticky-join') as HTMLElement;
      expect(resend).not.toBeNull();
      expect(resend.textContent).toContain('Resend Invite');
      expect(resend.compareDocumentPosition(join) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(join.textContent).toContain('Join opens');
      expect(join.querySelector('button')?.disabled ?? join.hasAttribute('disabled')).toBe(true);
      expect(part(fixture, 'sticky-subscribe-calendar')).toBeNull();
    });

    it('is phone chrome: hidden from sm up', async () => {
      const fixture = await render();

      expect(bar(fixture)?.classList.contains('sm:hidden')).toBe(true);
    });

    describe('primary action', () => {
      /** Takes over the dialog the page's own `ConfirmationService` would open; accepts it only when asked to. */
      const answerResendConfirmation = (fixture: ComponentFixture<MeetingJoinComponent>, accept: boolean) => {
        const confirmation = fixture.debugElement.injector.get(ConfirmationService);
        return vi.spyOn(confirmation, 'confirm').mockImplementation((options) => {
          if (accept) options.accept?.();
          return confirmation;
        });
      };

      it("reuses the page's own confirmed self-resend (same dialog, same toast), for the occurrence shown", async () => {
        const fixture = await render();
        const confirm = answerResendConfirmation(fixture, true);

        fixture.debugElement.query(By.css('[data-testid="sticky-resend-invite"]')).triggerEventHandler('onClick', new MouseEvent('click'));
        await settle();

        expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ header: 'Resend Your Invitation' }));
        expect(resendMyMeetingInvitation).toHaveBeenCalledTimes(1);
        expect(resendMyMeetingInvitation).toHaveBeenCalledWith(MEETING_ID, undefined);
        expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Invitation Sent' }));
      });

      it('sends nothing when the viewer cancels the confirmation from the bar', async () => {
        const fixture = await render();
        const confirm = answerResendConfirmation(fixture, false);

        fixture.debugElement.query(By.css('[data-testid="sticky-resend-invite"]')).triggerEventHandler('onClick', new MouseEvent('click'));
        await settle();

        expect(confirm).toHaveBeenCalledTimes(1);
        expect(resendMyMeetingInvitation).not.toHaveBeenCalled();
        expect(toastAdd).not.toHaveBeenCalled();
      });

      it.each([
        ['an invitee', { organizer: false, invited: true }, 'resend-invite-button'],
        ['an invited organizer', { organizer: true, invited: true }, 'resend-invite-organizer-button'],
      ])("hides the page's own Resend Invite below sm for %s, since the bar carries it", async (_label, overrides, testId) => {
        const fixture = await render(overrides);

        const inline = part(fixture, testId);
        expect(inline).not.toBeNull();
        expect(inline?.classList.contains('max-sm:hidden')).toBe(true);
        expect(part(fixture, 'sticky-resend-invite')).not.toBeNull();
      });

      it("keeps the page's own Resend Invite visible when there is no bar (a password-only guest)", async () => {
        const fixture = await render({ organizer: false, invited: true }, { full_access: false });

        expect(part(fixture, 'sticky-resend-invite')).toBeNull();
        const inline = part(fixture, 'resend-invite-button');
        expect(inline?.classList.contains('max-sm:hidden') ?? false).toBe(false);
      });

      it('shows the same in-flight state as the page button while the resend is pending', async () => {
        resendMyMeetingInvitation.mockReturnValue(new Subject());
        const fixture = await render();
        answerResendConfirmation(fixture, true);

        fixture.debugElement.query(By.css('[data-testid="sticky-resend-invite"]')).triggerEventHandler('onClick', new MouseEvent('click'));
        await settle();

        expect(fixture.componentInstance.resendingInvite()).toBe(true);
        expect(part(fixture, 'sticky-resend-invite')?.querySelector('button')?.disabled).toBe(true);
      });

      it('offers a non-registrant Subscribe, which opens the iCal subscribe dialog for the project feed (no link, no new tab)', async () => {
        const fixture = await render({ invited: false, organizer: false });
        const open = vi
          .spyOn(fixture.debugElement.injector.get(DialogService), 'open')
          .mockReturnValue({ onClose: new Subject() } as unknown as DynamicDialogRef);

        const subscribe = part(fixture, 'sticky-subscribe-calendar') as HTMLElement;
        expect(part(fixture, 'sticky-resend-invite')).toBeNull();
        expect(subscribe.textContent).toContain('Subscribe to calendar');
        expect(subscribe.querySelector('a')).toBeNull();
        expect(subscribe.getAttribute('target')).toBeNull();

        fixture.debugElement.query(By.css('[data-testid="sticky-subscribe-calendar"]')).triggerEventHandler('onClick', new MouseEvent('click'));

        expect(open).toHaveBeenCalledTimes(1);
        expect(open).toHaveBeenCalledWith(
          IcalSubscribeDialogComponent,
          expect.objectContaining({ data: { feedUrl: `${environment.urls.home}/public/api/projects/project-1/calendar.ics`, name: 'Test Project' } })
        );
      });

      it('offers Subscribe for a restricted public meeting too, since the project feed lists it', async () => {
        const fixture = await render({ invited: false, organizer: false, restricted: true });

        expect(part(fixture, 'sticky-subscribe-calendar')).not.toBeNull();
      });

      it('offers no calendar action when the meeting is not in the project feed (private) and the viewer is not invited', async () => {
        const fixture = await render({ invited: false, organizer: false, visibility: MeetingVisibility.PRIVATE });

        expect(bar(fixture)).not.toBeNull();
        expect(part(fixture, 'sticky-resend-invite')).toBeNull();
        expect(part(fixture, 'sticky-subscribe-calendar')).toBeNull();
        expect(part(fixture, 'sticky-join')).not.toBeNull();
      });

      it('never offers a calendar file or a Google Calendar link', async () => {
        const fixture = await render();

        expect(bar(fixture)?.innerHTML).not.toMatch(/calendar\.google\.com|\.ics|download/i);
      });
    });

    it.each([
      ['an anonymous viewer', () => authenticated.set(false), { full_access: true }],
      ['a password-only guest without full access', () => undefined, { full_access: false }],
    ])('renders no bar for %s', async (_label, arrange, access) => {
      arrange();

      const fixture = await render({}, access);

      expect(bar(fixture)).toBeNull();
    });

    it('renders no bar once the meeting has ended', async () => {
      const fixture = await render({ start_time: '2020-01-01T00:00:00.000Z' });

      expect(bar(fixture)).toBeNull();
    });

    it('keeps the bar, with Join no longer waiting for an unlock time, while the meeting is in progress', async () => {
      const fixture = await render({ start_time: new Date(Date.now() - 5 * 60_000).toISOString() });

      expect(bar(fixture)).not.toBeNull();
      expect(part(fixture, 'sticky-resend-invite')).not.toBeNull();
      expect(fixture.componentInstance.canJoinMeeting()).toBe(true);
      expect(part(fixture, 'sticky-join')?.textContent).not.toContain('Join opens');
    });

    it('does not leave the bar spinning when the join URL cannot be resolved (the inline error explains why)', async () => {
      getPublicMeetingJoinUrl.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403, error: { message: 'Not on the guest list' } })));
      const fixture = await render({ start_time: new Date(Date.now() - 5 * 60_000).toISOString() });

      const join = part(fixture, 'sticky-join');
      expect(join?.querySelector('button')?.disabled).toBe(true);
      expect(join?.querySelector('[class*="spin"]')).toBeNull();
    });

    it('hides the inline Join button on phones while the bar offers it, so there is one Join', async () => {
      const fixture = await render({ start_time: new Date(Date.now() - 5 * 60_000).toISOString() });

      const inline = fixture.nativeElement.querySelector(
        '[data-testid="join-meeting-button-loading"], [data-testid="join-meeting-button-immediate"]'
      ) as HTMLElement;
      expect(inline.closest('div')?.classList.contains('max-sm:hidden')).toBe(true);
    });

    it('keeps the support launcher hidden while the materials drawer is open, and releases it on close', async () => {
      const overlayState = TestBed.inject(OverlayStateService);
      const fixture = await render();

      fixture.componentInstance.materialsDrawerVisible.set(true);
      await settle();
      expect(overlayState.anyOpen()).toBe(true);
      expect(bar(fixture)).toBeNull();

      fixture.componentInstance.materialsDrawerVisible.set(false);
      await settle();
      expect(overlayState.anyOpen()).toBe(false);
    });

    it('keeps a header Support entry that does not depend on the launcher while the bar is showing (#4922)', async () => {
      const fixture = await render();

      expect(bar(fixture)).not.toBeNull();
      expect(part(fixture, 'header-support-button')).not.toBeNull();
      expect(part(fixture, 'mobile-menu-toggle')).toBeNull();
    });

    it('yields to the guests drawer and returns when it closes', async () => {
      const fixture = await render();

      fixture.componentInstance.showRegistrants.set(true);
      await settle();
      expect(bar(fixture)).toBeNull();

      fixture.componentInstance.showRegistrants.set(false);
      await settle();
      expect(bar(fixture)).not.toBeNull();
    });

    describe('Join at T-10 without a reload', () => {
      // Only the clock is faked: the page's data pipeline uses RxJS schedulers, which would stall under a faked setInterval.
      beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
      afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
      });

      const T0 = new Date('2030-06-01T10:00:00Z');
      const renderEleven = () => {
        vi.setSystemTime(T0);
        return render({ start_time: '2030-06-01T10:11:00Z', early_join_time_minutes: 10 });
      };
      const advance = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

      it('enables Join once the early-join window opens, driven by the interval tick alone', async () => {
        const intervals: { callback: () => void; delay: number | undefined }[] = [];
        const realSetInterval = globalThis.setInterval;
        vi.spyOn(globalThis, 'setInterval').mockImplementation(((callback: () => void, delay?: number) => {
          intervals.push({ callback, delay });
          return realSetInterval(callback, delay);
        }) as typeof setInterval);
        const fixture = await renderEleven();
        const tick = intervals.find((i) => i.delay === MEETING_CLOCK_TICK_MS)?.callback;
        expect(tick).toBeDefined();
        expect(fixture.componentInstance.canJoinMeeting()).toBe(false);
        expect(part(fixture, 'sticky-join')?.textContent).toContain('Join opens');

        advance(30_000);
        tick?.();
        await settle();
        expect(fixture.componentInstance.canJoinMeeting()).toBe(false);

        advance(40_000);
        tick?.();
        await settle();
        expect(fixture.componentInstance.canJoinMeeting()).toBe(true);
        expect(part(fixture, 'sticky-join')?.textContent).not.toContain('Join opens');
      });

      it('only enables Join at T-10 and never opens Zoom on its own for a page that loaded before the window', async () => {
        getPublicMeetingJoinUrl.mockReturnValue(of({ link: 'https://zoom.us/j/1234567890' }));
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        const fixture = await renderEleven();
        expect(fixture.componentInstance.canJoinMeeting()).toBe(false);

        advance(2 * 60_000);
        window.dispatchEvent(new Event('focus'));
        await settle();
        // Let the effects that feed the auto-join stream run, so a regression would have had its chance to open Zoom.
        await new Promise((resolve) => setTimeout(resolve, 50));
        await settle();

        expect(fixture.componentInstance.canJoinMeeting()).toBe(true);
        expect(fixture.componentInstance.fetchedJoinUrl()).toContain('https://zoom.us/j/1234567890');
        expect(part(fixture, 'sticky-join')?.querySelector('a')?.getAttribute('href')).toContain('https://zoom.us/j/1234567890');
        expect(open).not.toHaveBeenCalled();
      });

      it('still opens Zoom on its own when the window was already open at load', async () => {
        getPublicMeetingJoinUrl.mockReturnValue(of({ link: 'https://zoom.us/j/1234567890' }));
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        vi.setSystemTime(T0);

        await render({ start_time: '2030-06-01T10:05:00Z', early_join_time_minutes: 10 });

        expect(open).toHaveBeenCalledTimes(1);
      });

      it('catches up when the tab regains focus (mobile browsers freeze background timers)', async () => {
        const fixture = await renderEleven();
        expect(fixture.componentInstance.canJoinMeeting()).toBe(false);

        advance(2 * 60_000);
        window.dispatchEvent(new Event('focus'));
        await settle();

        expect(fixture.componentInstance.canJoinMeeting()).toBe(true);
      });

      it('flips the page to ended without moving to the next occurrence or refetching the RSVP and roster', async () => {
        vi.setSystemTime(new Date('2030-06-01T10:00:00Z'));
        const fixture = await render({
          start_time: '2030-06-01T10:00:00Z',
          duration: 30,
          occurrences: [
            { occurrence_id: 'a', start_time: '2030-06-01T10:00:00Z', duration: 30 },
            { occurrence_id: 'b', start_time: '2030-06-08T10:00:00Z', duration: 30 },
          ] as Meeting['occurrences'],
        });
        const component = fixture.componentInstance;
        expect(component.currentOccurrence()?.occurrence_id).toBe('a');
        const rsvpFetches = getMeetingRsvpForCurrentUser.mock.calls.length;
        const rosterFetches = getMyMeetingRegistrants.mock.calls.length;

        advance(2 * 60 * 60_000);
        window.dispatchEvent(new Event('focus'));
        await settle();

        expect(component.currentOccurrence()?.occurrence_id).toBe('a');
        expect(bar(fixture)).toBeNull();
        expect(getMeetingRsvpForCurrentUser.mock.calls.length).toBe(rsvpFetches);
        expect(getMyMeetingRegistrants.mock.calls.length).toBe(rosterFetches);
      });

      it('stops ticking and listening when the page is destroyed', async () => {
        const clearSpy = vi.spyOn(globalThis, 'clearInterval');
        const fixture = await renderEleven();

        fixture.destroy();

        expect(clearSpy).toHaveBeenCalled();
        advance(2 * 60_000);
        window.dispatchEvent(new Event('focus'));
        expect(fixture.componentInstance.canJoinMeeting()).toBe(false);
      });
    });
  });
  // The join page loads the guest list only when someone opens it; until then the meeting response
  // carries the count, the organizer chip's hosts, the viewer's own RSVPs and the series timeline (#6978).
  describe('guest list on demand (#6978)', () => {
    const host = { first_name: 'Ada', last_name: 'Host', username: 'ada', email: 'ada@example.com', avatar_url: null, host: true };
    const ownAnswer = {
      id: 'synthetic-own-answer',
      meeting_id: MEETING_ID,
      registrant_id: 'synthetic-own-registration',
      response_type: 'maybe',
      scope: 'all',
      created_at: '2026-10-12T10:00:00Z',
    } as MeetingRsvp;
    const timeline = { past: [{ meeting_and_occurrence_id: `${MEETING_ID}-1700000000000`, scheduled_start_time: '2023-11-14T22:13:20Z' }], future: [] };
    const settle = () => TestBed.inject(ApplicationRef).whenStable();

    // These tests open the real PrimeNG drawer, whose template needs the animation providers.
    beforeEach(() => TestBed.configureTestingModule({ providers: [provideNoopAnimations()] }));

    const renderOrganizer = async (overrides: Partial<Meeting> = {}) => {
      getPublicMeeting.mockReturnValue(
        of({
          meeting: buildMeeting({
            organizer: true,
            invited: true,
            is_invite_responses_enabled: true,
            meeting_type: 'Technical',
            recurrence: { type: 2, repeat_interval: 1 },
            registrant_count: 5,
            roster_hosts: [host],
            my_rsvps: [ownAnswer],
            series_timeline: timeline,
            ...overrides,
          } as Partial<Meeting>),
          project: buildProject(),
        })
      );
      getMyMeetingRegistrants.mockReturnValue(of(buildRegistrants(3)));
      await TestBed.compileComponents();
      const fixture = TestBed.createComponent(MeetingJoinComponent);
      await settle();
      return fixture;
    };
    const card = (fixture: ComponentFixture<MeetingJoinComponent>) =>
      fixture.debugElement.query(By.directive(MeetingRsvpDetailsComponent)).componentInstance as MeetingRsvpDetailsComponent;

    it('loads no guest list, RSVP or timeline on open, and reads them from the meeting response', async () => {
      const fixture = await renderOrganizer();
      const component = fixture.componentInstance as unknown as {
        totalInvitees: () => number | null;
        organizerChipHosts: () => unknown[];
        seriesOccurrences: () => unknown;
      };

      expect(getMyMeetingRegistrants).not.toHaveBeenCalled();
      expect(getMeetingRsvpForCurrentUser).not.toHaveBeenCalled();
      expect(getPublicMeetingOccurrences).not.toHaveBeenCalled();
      expect(component.totalInvitees()).toBe(5);
      expect(component.organizerChipHosts()).toEqual([host]);
      expect(fixture.componentInstance.currentUserRsvp()).toEqual(ownAnswer);
      expect(component.seriesOccurrences()).toEqual(timeline);
      expect(card(fixture).breakdownDeferred()).toBe(true);
      expect(card(fixture).deferredRegistrantCount()).toBe(5);
    });

    it("loads the guest list once from the RSVP card's Add, then counts and attributes from it", async () => {
      const fixture = await renderOrganizer();
      const component = fixture.componentInstance as unknown as { totalInvitees: () => number | null; organizerChipHosts: () => unknown[] };

      card(fixture).addClicked.emit();
      await settle();

      expect(getMyMeetingRegistrants).toHaveBeenCalledTimes(1);
      expect(fixture.componentInstance.showRegistrants()).toBe(true);
      expect(component.totalInvitees()).toBe(3);
      expect(component.organizerChipHosts()).toHaveLength(3);
      expect(card(fixture).breakdownDeferred()).toBe(false);

      fixture.componentInstance.onDrawerHide();
      fixture.componentInstance.onRegistrantsToggle();
      await settle();
      expect(getMyMeetingRegistrants).toHaveBeenCalledTimes(1);
    });

    it('shows the response snapshot again after returning to a meeting whose guest list was opened earlier', async () => {
      const fixture = await renderOrganizer();
      const component = fixture.componentInstance as unknown as { totalInvitees: () => number | null; organizerChipHosts: () => unknown[] };
      const organizerMeeting = (id: string) => ({
        meeting: buildMeeting({
          id,
          organizer: true,
          invited: true,
          is_invite_responses_enabled: true,
          meeting_type: 'Technical',
          recurrence: { type: 2, repeat_interval: 1 },
          registrant_count: 5,
          roster_hosts: [host],
          my_rsvps: [ownAnswer],
          series_timeline: timeline,
        } as Partial<Meeting>),
        project: buildProject(),
      });
      getPublicMeeting.mockImplementation((id: string) => of(organizerMeeting(id)));
      // The meeting-fetch pipeline debounces route-param changes on a real timer (see the navigation tests above).
      const navigateTo = async (id: string) => {
        paramMap$.next(convertToParamMap({ id }));
        await new Promise((resolve) => setTimeout(resolve, 0));
        await settle();
      };

      card(fixture).addClicked.emit();
      await settle();
      expect(component.totalInvitees()).toBe(3);

      await navigateTo('meeting-2');
      await navigateTo(MEETING_ID);

      // Back on the first meeting with the list closed: nothing loaded, so the response snapshot stands in again.
      expect(fixture.componentInstance.meeting().id).toBe(MEETING_ID);
      expect(getMyMeetingRegistrants).toHaveBeenCalledTimes(1);
      expect(component.totalInvitees()).toBe(5);
      expect(component.organizerChipHosts()).toEqual([host]);
      expect(card(fixture).breakdownDeferred()).toBe(true);
    });

    // #7197: a closed guest list stays closed on another date; only opening it there loads that date's list.
    describe('switching dates after the guest list was opened', () => {
      const OCCURRENCE_A = { occurrence_id: 'occurrence-a', start_time: FUTURE_START_TIME, duration: 60 } as unknown as MeetingOccurrence;
      const OCCURRENCE_B = { occurrence_id: 'occurrence-b', start_time: '2099-01-02T00:00:00.000Z', duration: 60 } as unknown as MeetingOccurrence;
      const renderSeries = () => renderOrganizer({ occurrences: [OCCURRENCE_A, OCCURRENCE_B] });
      // The meeting-fetch pipeline debounces route changes on a real timer (see the navigation tests above).
      const showDate = async (occurrence: MeetingOccurrence) => {
        queryParamMap$.next(convertToParamMap({ occurrence: String(new Date(occurrence.start_time).getTime()) }));
        await new Promise((resolve) => setTimeout(resolve, 0));
        await settle();
      };
      const fetchedOccurrences = () => getMyMeetingRegistrants.mock.calls.map((call) => call[2]);
      const total = (fixture: ComponentFixture<MeetingJoinComponent>) =>
        (fixture.componentInstance as unknown as { totalInvitees: () => number | null }).totalInvitees();

      it('loads no guest list on another date after it was opened and closed', async () => {
        const fixture = await renderSeries();
        fixture.componentInstance.openRegistrants();
        await settle();
        expect(fetchedOccurrences()).toEqual(['occurrence-a']);
        expect(total(fixture)).toBe(3);

        fixture.componentInstance.onDrawerHide();
        await settle();
        await showDate(OCCURRENCE_B);

        expect(fixture.componentInstance.currentOccurrence()?.occurrence_id).toBe('occurrence-b');
        expect(fetchedOccurrences()).toEqual(['occurrence-a']);
        expect(total(fixture)).toBe(5);
        expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="total-invitees"]')?.textContent).toContain('5 invited');
      });

      it("loads the new date's guest list once it is opened there", async () => {
        const fixture = await renderSeries();
        fixture.componentInstance.openRegistrants();
        await settle();
        fixture.componentInstance.onDrawerHide();
        await showDate(OCCURRENCE_B);

        fixture.componentInstance.onRegistrantsToggle();
        await settle();

        expect(fetchedOccurrences()).toEqual(['occurrence-a', 'occurrence-b']);
        expect(total(fixture)).toBe(3);
      });

      it('loads nothing again when the guest list is closed and reopened on the same date', async () => {
        const fixture = await renderSeries();
        fixture.componentInstance.openRegistrants();
        await settle();
        fixture.componentInstance.onDrawerHide();
        await settle();
        fixture.componentInstance.onRegistrantsToggle();
        await settle();

        expect(fixture.componentInstance.showRegistrants()).toBe(true);
        expect(fetchedOccurrences()).toEqual(['occurrence-a']);
      });

      it("shows the new date's own total, without a count pending on the date left behind (#7450)", async () => {
        const fixture = await renderSeries();
        fixture.componentInstance.onRegistrantsRefreshRequested(1);
        await settle();
        expect(fixture.componentInstance.additionalRegistrantsCount()).toBe(1);
        getPublicMeeting.mockReturnValue(of({ meeting: { ...fixture.componentInstance.meeting(), registrant_count: 4 }, project: buildProject() }));

        await showDate(OCCURRENCE_B);

        expect(fixture.componentInstance.additionalRegistrantsCount()).toBe(0);
        expect(total(fixture)).toBe(4);
        expect(fetchedOccurrences()).toEqual([]);
      });

      it('drops a pending count before the new date loads its list, so the two sizes are never compared (#7450)', async () => {
        const fixture = await renderSeries();
        fixture.componentInstance.openRegistrants();
        await settle();
        fixture.componentInstance.onRegistrantsRefreshRequested(1);
        await settle();
        expect(fixture.componentInstance.additionalRegistrantsCount()).toBe(1);

        getMyMeetingRegistrants.mockReturnValue(of(buildRegistrants(2)));
        await showDate(OCCURRENCE_B);

        expect(fixture.componentInstance.additionalRegistrantsCount()).toBe(0);
        expect(total(fixture)).toBe(2);
      });

      it.each([true, false])(
        'offers Add myself on a date whose list omits the viewer only when they have no invitation, invited: %s (#7450)',
        async (invited) => {
          vi.mocked(TestBed.inject(UserService).getMeetingSelfGuest).mockReturnValue(
            of({
              email: 'me@example.com',
              first_name: 'Pat',
              last_name: 'Doe',
              job_title: null,
              org_name: null,
              username: 'me',
              avatar_url: null,
              matchEmails: ['me@example.com'],
            })
          );
          const fixture = await renderOrganizer({ invited, occurrences: [OCCURRENCE_A, OCCURRENCE_B] });
          fixture.componentInstance.openRegistrants();
          await settle();

          expect(fetchedOccurrences()).toEqual(['occurrence-a']);
          expect(document.querySelector('[data-testid="add-registrant-toggle"]')).not.toBeNull();
          expect(document.querySelector('[data-testid="registrant-display-add-self"]') !== null).toBe(!invited);
        }
      );

      it('still loads the new date while the guest list is open', async () => {
        const fixture = await renderSeries();
        fixture.componentInstance.openRegistrants();
        await settle();

        await showDate(OCCURRENCE_B);

        expect(fixture.componentInstance.showRegistrants()).toBe(true);
        expect(fetchedOccurrences()).toEqual(['occurrence-a', 'occurrence-b']);
        expect(total(fixture)).toBe(3);
      });
    });

    it('falls back to its own requests when the meeting response lacks the fields', async () => {
      const fixture = await renderOrganizer({ registrant_count: undefined, roster_hosts: undefined, my_rsvps: undefined, series_timeline: undefined });
      const component = fixture.componentInstance as unknown as { totalInvitees: () => number | null; inviteeSummaryLabel: () => string };

      expect(getMeetingRsvpForCurrentUser).toHaveBeenCalled();
      expect(getPublicMeetingOccurrences).toHaveBeenCalledTimes(1);
      expect(getMyMeetingRegistrants).not.toHaveBeenCalled();
      // An unknown count is never shown as "0 invited"; the guest list stays one click away.
      expect(component.totalInvitees()).toBeNull();
      expect(component.inviteeSummaryLabel()).toBe('Show guests');
      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="total-invitees"]')?.textContent).toContain('Show guests');
    });

    it("prefers this session's saved answer over the response snapshot", async () => {
      const saved = { ...ownAnswer, id: 'synthetic-saved-answer', response_type: 'declined', created_at: '2026-10-13T10:00:00Z' } as MeetingRsvp;
      vi.mocked(TestBed.inject(UserService).confirmedMeetingRsvps).mockReturnValue([saved]);
      const fixture = await renderOrganizer();

      expect(fixture.componentInstance.currentUserRsvp()).toEqual(saved);
      expect(getMeetingRsvpForCurrentUser).not.toHaveBeenCalled();
    });

    it('fetches the answer instead of reusing the snapshot after an in-place subject swap', async () => {
      await renderOrganizer();
      const userService = TestBed.inject(UserService);
      (userService.user as WritableSignal<User | null>).set({ email: 'me@example.com', sub: 'synthetic-other' } as unknown as User);
      (userService.meetingFeedIdentity as WritableSignal<string>).set('synthetic-other\0me');
      await settle();

      expect(getMeetingRsvpForCurrentUser).toHaveBeenCalled();
    });

    it('hands the snapshot to the button group so it makes no request either', async () => {
      const fixture = await renderOrganizer();
      const group = fixture.debugElement.query(By.directive(RsvpButtonGroupComponent)).componentInstance as RsvpButtonGroupComponent;

      expect(group.knownRsvps()).toEqual([ownAnswer]);
      expect(getMeetingRsvpForCurrentUser).not.toHaveBeenCalled();
    });
  });
});
