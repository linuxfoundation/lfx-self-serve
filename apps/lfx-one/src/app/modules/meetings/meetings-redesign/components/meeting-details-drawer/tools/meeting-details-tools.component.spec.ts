// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { OverlayContainer } from '@angular/cdk/overlay';
import { computed, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PAST_MEETING_PARTICIPANT_PREVIEW_SIZE } from '@lfx-one/shared/constants';
import {
  Meeting,
  MeetingDetailsState,
  MeetingHomeRow,
  MeetingRegistrant,
  MeetingRsvp,
  PastMeetingArtifactKind,
  PastMeetingSummary,
} from '@lfx-one/shared/interfaces';
import { canViewMeetingGuests, hasMeetingFullAccess } from '@lfx-one/shared/utils';
import { MeetingType } from '@lfx-one/shared/enums';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { UiDrawerContext } from '@shared/uikit/drawer/drawer.context';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingArtifactRestoreService } from '../../../services/meeting-artifact-restore.service';
import { MeetingsHomeDialogsService } from '../../../services/meetings-home-dialogs.service';
import { MeetingAttendeeGridComponent } from '../../meeting-attendee-grid/meeting-attendee-grid.component';
import { MeetingsHomeEditService } from '../../../services/meetings-home-edit.service';
import { MeetingDetailsContext } from '../meeting-details.context';
import { MeetingDetailsSource } from '../meeting-details.source';
import { MeetingDetailsReconcileDialogComponent } from '../reconcile/meeting-details-reconcile-dialog.component';
import { MeetingDetailsArtifactsService } from './meeting-details-artifacts.service';
import { MeetingDetailsToolsComponent } from './meeting-details-tools.component';

const MEETING = {
  id: 'synthetic-meeting',
  title: 'Synthetic sync',
  visibility: 'private',
  restricted: false,
  invited: true,
  organizer: false,
  project_slug: 'synthetic-project',
  is_invite_responses_enabled: true,
  recurrence: null,
  occurrences: [],
} as unknown as Meeting;

const SUMMARY = {
  uid: 's-1',
  approved: false,
  requires_approval: true,
  summary_data: { content: 'Notes', edited_content: '' },
} as PastMeetingSummary;

const registrant = (uid: string, response: string | null, email = `${uid}@acme.example`): MeetingRegistrant =>
  ({ uid, email, rsvp: response ? { registrant_id: uid, response_type: response } : null }) as unknown as MeetingRegistrant;

describe('MeetingDetailsToolsComponent', () => {
  let fixture: ComponentFixture<MeetingDetailsToolsComponent>;
  let meeting: WritableSignal<Meeting>;
  let state: WritableSignal<MeetingDetailsState>;
  let signedIn: WritableSignal<boolean>;
  let pastMeetingId: WritableSignal<string | null>;
  let tab: WritableSignal<string>;
  let canViewGuests: WritableSignal<boolean>;
  let guestCount: WritableSignal<number | null>;
  let guestTotalLoading: WritableSignal<boolean>;
  let confirmed: WritableSignal<MeetingRsvp[]>;
  let meetingService: Record<string, ReturnType<typeof vi.fn>>;
  let removedIds: WritableSignal<Set<string>>;
  let removedUids: WritableSignal<ReadonlySet<string>>;
  let toastShow: ReturnType<typeof vi.fn>;
  let copy: ReturnType<typeof vi.fn>;
  let edit: ReturnType<typeof vi.fn>;
  let closed: Subject<void>;
  let closeDialog: ReturnType<typeof vi.fn>;
  let restoredKinds: ReadonlySet<PastMeetingArtifactKind> | undefined;
  let openSummary: ReturnType<typeof vi.fn>;
  let openTranscript: ReturnType<typeof vi.fn>;
  let openRecording: ReturnType<typeof vi.fn>;
  let copyRecordingLink: ReturnType<typeof vi.fn>;
  let applySummaryChange: ReturnType<typeof vi.fn>;
  let modalOpen: ReturnType<typeof vi.fn>;
  let participantsVersion: WritableSignal<number>;
  let changedIds: WritableSignal<ReadonlySet<string>>;
  let refreshParticipants: ReturnType<typeof vi.fn>;
  let refreshList: ReturnType<typeof vi.fn>;
  let startTime: WritableSignal<string>;
  let now: WritableSignal<Date>;
  const pastGuestFacts = signal<Partial<Meeting> | null | undefined>({ participant_count: 0, attended_count: 0 });

  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();
  };
  const render = async (overrides: Partial<Meeting> = {}, dateState: MeetingDetailsState = 'far'): Promise<void> => {
    meeting.set({ ...MEETING, ...overrides });
    state.set(dateState);
    pastMeetingId.set(dateState === 'ended' ? 'synthetic-meeting-1762362000000' : null);
    fixture = TestBed.createComponent(MeetingDetailsToolsComponent);
    await settle();
  };
  const find = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const text = (testId: string): string => find(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const click = async (testId: string): Promise<void> => {
    ((find(testId)?.querySelector('button') ?? find(testId)) as HTMLElement).click();
    await settle();
  };

  beforeEach(() => {
    restoredKinds = undefined;
    pastGuestFacts.set({ participant_count: 0, attended_count: 0 });
    meeting = signal(MEETING);
    state = signal<MeetingDetailsState>('far');
    signedIn = signal(true);
    pastMeetingId = signal<string | null>(null);
    canViewGuests = signal(true);
    guestCount = signal<number | null>(null);
    guestTotalLoading = signal(false);
    tab = signal('agenda');
    confirmed = signal<MeetingRsvp[]>([]);
    removedIds = signal(new Set<string>());
    removedUids = signal(new Set<string>());
    meetingService = {
      getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
      getMyMeetingRegistrants: vi.fn().mockReturnValue(of([])),
      getPastMeetingById: vi.fn().mockReturnValue(of({ participant_count: 0, attended_count: 0 })),
      getPastMeetingParticipants: vi.fn().mockReturnValue(of([])),
      getPastMeetingRecording: vi.fn().mockReturnValue(of({ sessions: [{ total_size: 1, share_url: 'https://zoom.example/rec' }] })),
      getPastMeetingTranscript: vi.fn().mockReturnValue(of({ recording_files: [{ file_type: 'TRANSCRIPT', download_url: 'https://zoom.example/vtt' }] })),
      getPastMeetingSummary: vi.fn().mockReturnValue(of(SUMMARY)),
      markPastMeetingParticipantsChanged: vi.fn(),
    };
    toastShow = vi.fn();
    copy = vi.fn().mockReturnValue(true);
    edit = vi.fn();
    closed = new Subject<void>();
    closeDialog = vi.fn(() => closed.next());
    openSummary = vi.fn();
    openTranscript = vi.fn();
    openRecording = vi.fn();
    copyRecordingLink = vi.fn();
    applySummaryChange = vi.fn();
    modalOpen = vi.fn(() => ({ closed: new Subject<void>(), close: vi.fn() }));
    participantsVersion = signal(0);
    changedIds = signal<ReadonlySet<string>>(new Set());
    refreshParticipants = vi.fn();
    refreshList = vi.fn();
    startTime = signal('2026-11-05T18:00:00Z');
    now = signal(new Date());
    const row = computed<MeetingHomeRow>(() => ({
      key: meeting().id,
      meeting: meeting(),
      occurrence: null,
      title: meeting().title,
      occurrenceId: null,
      startTime: startTime(),
      durationMinutes: 60,
    }));
    const context = {
      row,
      meeting,
      shownRow: row,
      state,
      now,
      organizer: computed(() => meeting().organizer === true),
      fullAccess: computed(() => hasMeetingFullAccess(meeting(), { organizer: meeting().organizer === true, member: !!meeting().invited })),
      signedIn,
      invited: computed(() => !!meeting().invited),
      signIn: vi.fn(),
      signedInAccess: computed(() => signedIn() && hasMeetingFullAccess(meeting(), { organizer: meeting().organizer === true, member: !!meeting().invited })),
      pastMeetingId,
      pastGuestFacts,
      rowPastMeetingId: 'synthetic-meeting-1762362000000',
      tab,
      guestsRequested: signal(true),
      guestCount,
      guestTotalLoading,
      canViewGuests,
      participantsVersion,
      refreshParticipants,
      refreshList,
      removedRegistrantUids: removedUids,
      savedRsvps: confirmed,
      guestRoster: (id: string, rsvp: boolean, occurrenceId: string | undefined, allDatesOnly: boolean) =>
        (meetingService['getMyMeetingRegistrants'] as (...args: unknown[]) => unknown)(id, rsvp, occurrenceId, false, allDatesOnly),
    };

    TestBed.configureTestingModule({
      providers: [
        MeetingDetailsArtifactsService,
        { provide: MeetingDetailsContext, useValue: context },
        { provide: MeetingService, useValue: { ...meetingService, removedRegistrationMeetingIds: removedIds, changedPastMeetingIds: changedIds } },
        {
          provide: UserService,
          useValue: {
            authenticated: signal(true),
            viewerUsername: signal('synthetic-viewer'),
            user: signal({ email: 'viewer@acme.example' }),
            confirmedMeetingRsvps: () => confirmed(),
            refreshUserPastMeetings: vi.fn(),
          },
        },
        { provide: Clipboard, useValue: { copy } },
        { provide: UiToastService, useValue: { show: toastShow } },
        { provide: MeetingsHomeEditService, useValue: { edit } },
        { provide: MeetingDetailsSource, useValue: { applySummaryChange, restoredArtifactsOf: () => restoredKinds, hostRef: { closed, close: closeDialog } } },
        { provide: MeetingsHomeDialogsService, useValue: { openSummary, openTranscript, openRecording, copyRecordingLink } },
        { provide: UiModalService, useValue: { open: modalOpen } },
        { provide: UiDrawerContext, useValue: {} },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    fixture?.destroy();
    TestBed.inject(OverlayContainer).ngOnDestroy();
  });

  describe('host key', () => {
    const KEY = { organizer: true, can_view_host_key: true, host_key: '482193' };
    const minutesFromNow = (minutes: number): string => new Date(Date.now() + minutes * 60_000).toISOString();

    it('defers roster reads and shows a known count until the guest list is opened', async () => {
      const context = TestBed.inject(MeetingDetailsContext);
      (context.guestsRequested as WritableSignal<boolean>).set(false);
      await render({ organizer: true, registrant_count: 7 });
      expect(meetingService['getMeetingRegistrants']).not.toHaveBeenCalled();
      expect(meetingService['getMyMeetingRegistrants']).not.toHaveBeenCalled();
      expect(text('meeting-details-guests-summary')).toContain('7 invited');
      expect(find('meeting-details-guests-summary')?.querySelector('button')?.disabled).toBe(false);
      expect(find('meeting-details-rsvp-loading')).toBeNull();
      await click('meeting-details-guests-summary');
      expect(tab()).toBe('guests');
      (context.guestsRequested as WritableSignal<boolean>).set(true);
      await settle();
      expect(meetingService['getMyMeetingRegistrants']).toHaveBeenCalled();
    });

    beforeEach(() => startTime.set(minutesFromNow(-10)));

    it('shows the key the BFF sends while Join shows, to organizers and meeting hosts', async () => {
      await render(KEY, 'soon');
      expect(find('meeting-details-host-key')).not.toBeNull();
      await render({ ...KEY, organizer: false }, 'soon');
      expect(find('meeting-details-host-key')).not.toBeNull();
      await render(KEY, 'live');
      expect(find('meeting-details-host-key')).not.toBeNull();
    });

    it('stays hidden outside the join window and without a key from the BFF', async () => {
      await render(KEY, 'far');
      expect(find('meeting-details-host-key')).toBeNull();
      await render(KEY, 'ended');
      expect(find('meeting-details-host-key')).toBeNull();
      await render({ ...KEY, can_view_host_key: false }, 'soon');
      expect(find('meeting-details-host-key')).toBeNull();
    });

    it('hides once the scheduled end passes, while Join stays open in its buffer', async () => {
      startTime.set(minutesFromNow(-70));
      await render(KEY, 'live');
      expect(find('meeting-details-host-key')).toBeNull();

      startTime.set(minutesFromNow(-10));
      await settle();
      expect(find('meeting-details-host-key')).not.toBeNull();

      now.set(new Date(Date.now() + 60 * 60_000));
      await settle();
      expect(find('meeting-details-host-key')).toBeNull();
    });
  });

  // #7451: a placeholder while the total loads, never "View guests" first.
  describe('invited total before Guests opens', () => {
    beforeEach(() => (TestBed.inject(MeetingDetailsContext).guestsRequested as WritableSignal<boolean>).set(false));

    it('announces a placeholder while the total loads, then shows the total', async () => {
      guestTotalLoading.set(true);
      await render({ organizer: true });

      const loading = find('meeting-details-guests-summary-loading');
      expect(loading?.getAttribute('aria-busy')).toBe('true');
      expect(loading?.querySelector('[data-testid="ui-skeleton"]')).not.toBeNull();
      expect(loading?.querySelector('button')).toBeNull();
      expect(find('meeting-details-guests-summary')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('View guests');

      meeting.update((current) => ({ ...current, registrant_count: 7 }));
      guestTotalLoading.set(false);
      await settle();
      expect(text('meeting-details-guests-summary')).toBe('7 invited');
      expect(find('meeting-details-guests-summary-loading')).toBeNull();
    });

    it('announces the loading total in a status region that is there before its text', async () => {
      // RxJS timers run on setInterval; `settle` keeps the real setTimeout.
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      guestTotalLoading.set(true);
      await render({ organizer: true });

      const status = find('meeting-details-guests-summary-status');
      expect(status?.getAttribute('role')).toBe('status');
      expect(text('meeting-details-guests-summary-status')).toBe('');

      vi.advanceTimersByTime(100);
      await settle();
      expect(text('meeting-details-guests-summary-status')).toBe('Loading invited total');
      expect(find('meeting-details-guests-summary-status')).toBe(status);

      meeting.update((current) => ({ ...current, registrant_count: 7 }));
      guestTotalLoading.set(false);
      await settle();
      expect(find('meeting-details-guests-summary-status')).toBe(status);
      expect(text('meeting-details-guests-summary-status')).toBe('');
    });

    it('announces nothing when the total is known or the viewer cannot see the guest list', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      await render({ organizer: true, registrant_count: 7 });
      vi.advanceTimersByTime(100);
      await settle();
      expect(text('meeting-details-guests-summary-status')).toBe('');
      fixture.destroy();

      guestTotalLoading.set(true);
      canViewGuests.set(false);
      await render();
      vi.advanceTimersByTime(100);
      await settle();
      expect(text('meeting-details-guests-summary-status')).toBe('');
    });

    it('falls back to View guests, which opens the tab, when no total could be loaded', async () => {
      await render({ organizer: true });

      expect(find('meeting-details-guests-summary-loading')).toBeNull();
      expect(text('meeting-details-guests-summary')).toBe('View guests');
      expect(find('meeting-details-guests-summary')?.querySelector('button')?.disabled).toBe(false);

      await click('meeting-details-guests-summary');
      expect(tab()).toBe('guests');
    });
  });

  describe('organizer, upcoming', () => {
    it('loads the date roster, counts its answers with the organizer’s own, and invites people', async () => {
      meetingService['getMyMeetingRegistrants'].mockReturnValue(NEVER);
      await render({ organizer: true });
      expect(find('meeting-details-rsvp-loading')).not.toBeNull();
      fixture.destroy();

      meetingService['getMyMeetingRegistrants'].mockReturnValue(
        of([registrant('reg-a', 'accepted'), registrant('reg-me', null), registrant('reg-c', 'declined')])
      );
      confirmed.set([{ registrant_id: 'reg-me', response_type: 'accepted', scope: 'all', updated_at: '2026-11-05T10:00:00Z' } as MeetingRsvp]);
      await render({ organizer: true });

      expect(meetingService['getMyMeetingRegistrants']).toHaveBeenLastCalledWith('synthetic-meeting', true, undefined, false, false);
      expect(text('meetings-home-attendance-label')).toBe('2 of 3 attending · 67%');
      expect(find('meeting-details-rsvp-grid')?.querySelectorAll('lfx-ui-avatar').length).toBe(3);

      await click('meeting-details-invite');
      expect(edit).toHaveBeenCalledWith(expect.objectContaining({ key: 'synthetic-meeting' }), 'guests', expect.anything());
    });

    it('shows no counts when the roster fails, and logs it', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      meetingService['getMyMeetingRegistrants'].mockReturnValue(throwError(() => new Error('down')));
      await render({ organizer: true });

      expect(find('meeting-details-rsvp')).toBeNull();
      expect(find('meeting-details-rsvp-loading')).toBeNull();
      expect(consoleError).toHaveBeenCalledWith('Failed to load the meeting registrants:', expect.any(Error));
      consoleError.mockRestore();
    });

    it('drops the viewer from the counts and avatars after Remove Myself, without a refetch', async () => {
      meetingService['getMyMeetingRegistrants'].mockReturnValue(of([registrant('reg-a', 'accepted'), registrant('reg-me', 'declined', 'Viewer@acme.example')]));
      await render({ organizer: true });
      expect(text('meetings-home-attendance-label')).toBe('1 of 2 attending · 50%');

      removedIds.set(new Set(['synthetic-meeting']));
      await settle();
      expect(text('meetings-home-attendance-label')).toBe('1 of 1 attending · 100%');
      expect(find('meeting-details-rsvp-grid')?.querySelectorAll('lfx-ui-avatar').length).toBe(1);
      expect(meetingService['getMyMeetingRegistrants']).toHaveBeenCalledTimes(1);
    });

    it('drops a guest removed from the Guests tab', async () => {
      meetingService['getMyMeetingRegistrants'].mockReturnValue(of([registrant('reg-a', 'accepted'), registrant('reg-b', null), registrant('reg-c', null)]));
      await render({ organizer: true });
      expect(text('meetings-home-attendance-label')).toBe('1 of 3 attending · 33%');

      removedUids.set(new Set(['reg-b']));
      await settle();
      expect(text('meetings-home-attendance-label')).toBe('1 of 2 attending · 50%');
      expect(find('meeting-details-rsvp-grid')?.querySelectorAll('lfx-ui-avatar').length).toBe(2);
    });

    it('keeps the counts and Invite people when the meeting keeps its guests private', async () => {
      canViewGuests.set(true);
      meetingService['getMyMeetingRegistrants'].mockReturnValue(of([registrant('reg-a', 'accepted')]));
      await render({ organizer: true, show_meeting_attendees: false });

      expect(text('meetings-home-attendance-label')).toBe('1 of 1 attending · 100%');
      expect(find('meeting-details-invite')).not.toBeNull();
      expect(meetingService['getMeetingRegistrants']).not.toHaveBeenCalled();
    });

    it('offers no Invite people without a project, as Edit Meeting', async () => {
      meetingService['getMyMeetingRegistrants'].mockReturnValue(of([registrant('reg-a', 'accepted')]));
      await render({ organizer: true, project_slug: undefined });

      expect(find('meeting-details-invite')).toBeNull();
    });

    // #7473: the Guests tab's count, not a second roster read, and never a lone divider.
    it('shows the invited total and Invite people without RSVPs, reading no roster', async () => {
      guestCount.set(2);
      await render({ organizer: true, is_invite_responses_enabled: false, registrant_count: 5 });

      const summary = find('meeting-details-guests-summary');
      expect(summary?.textContent).toContain('2 invited');
      expect(summary?.previousElementSibling?.classList).toContain('h-px');
      expect(find('meeting-details-rsvp')).toBeNull();
      expect(find('meeting-details-invite')).not.toBeNull();
      expect(meetingService['getMeetingRegistrants']).not.toHaveBeenCalled();
      expect(meetingService['getMyMeetingRegistrants']).not.toHaveBeenCalled();

      await click('meeting-details-guests-summary');
      expect(tab()).toBe('guests');
    });
  });

  describe('guest, upcoming', () => {
    // The drawer's guest-list rule, as the context computes it.
    const renderGuest = async (overrides: Partial<Meeting>): Promise<void> => {
      const shown = { ...MEETING, ...overrides };
      canViewGuests.set(canViewMeetingGuests(shown, { organizer: false, invited: !!shown.invited }));
      await render(overrides);
    };

    it('shows the counts read-only when the meeting shares its guests', async () => {
      meetingService['getMyMeetingRegistrants'].mockReturnValue(
        of([registrant('reg-a', 'accepted'), registrant('reg-b', 'tentative'), registrant('reg-c', null)])
      );
      await renderGuest({ show_meeting_attendees: true });

      expect(meetingService['getMyMeetingRegistrants']).toHaveBeenLastCalledWith('synthetic-meeting', true, undefined, false, false);
      expect(meetingService['getMeetingRegistrants']).not.toHaveBeenCalled();
      expect(text('meetings-home-attendance-label')).toBe('1 of 3 attending · 33%');
      expect(find('meeting-details-rsvp-grid')?.querySelectorAll('lfx-ui-avatar').length).toBe(3);
      expect(find('meeting-details-invite')).toBeNull();
    });

    it('hides the counts when the meeting keeps its guests private', async () => {
      await renderGuest({ show_meeting_attendees: false });

      expect(find('meeting-details-rsvp')).toBeNull();
      expect(find('meeting-details-rsvp-loading')).toBeNull();
      expect(meetingService['getMyMeetingRegistrants']).not.toHaveBeenCalled();
    });

    it('hides the counts on a board meeting, where sharing is locked off', async () => {
      await renderGuest({ show_meeting_attendees: true, meeting_type: MeetingType.BOARD });

      expect(find('meeting-details-rsvp')).toBeNull();
      expect(meetingService['getMyMeetingRegistrants']).not.toHaveBeenCalled();
    });

    // #5438: an invite-only meeting can opt in from the composer, so its guests see the counts.
    it('shows the counts on a restricted meeting that shares its guests', async () => {
      meetingService['getMyMeetingRegistrants'].mockReturnValue(of([registrant('reg-a', 'accepted')]));
      await renderGuest({ show_meeting_attendees: true, restricted: true });

      expect(meetingService['getMyMeetingRegistrants']).toHaveBeenCalled();
      expect(find('meeting-details-rsvp')).not.toBeNull();
    });

    it('hides the counts once the date has ended', async () => {
      canViewGuests.set(true);
      await render({ show_meeting_attendees: true }, 'ended');

      expect(find('meeting-details-rsvp')).toBeNull();
      expect(meetingService['getMyMeetingRegistrants']).not.toHaveBeenCalled();
    });

    it('keeps the divider above the invited summary before the guest list is opened (#6978)', async () => {
      (TestBed.inject(MeetingDetailsContext).guestsRequested as WritableSignal<boolean>).set(false);
      await renderGuest({ show_meeting_attendees: true, registrant_count: 4 });

      const summary = find('meeting-details-guests-summary');
      expect(summary?.textContent).toContain('4 invited');
      expect(summary?.previousElementSibling?.classList).toContain('h-px');
      expect(meetingService['getMyMeetingRegistrants']).not.toHaveBeenCalled();
    });

    // #7197: the total the meeting page shows, without the guest list behind it.
    describe('without access to the guest list', () => {
      // As the context computes it: nothing is requested without guest-list access.
      beforeEach(() => (TestBed.inject(MeetingDetailsContext).guestsRequested as WritableSignal<boolean>).set(false));

      it('shows the invited total as plain text, not a control, and reads no guests', async () => {
        await renderGuest({ show_meeting_attendees: false, registrant_count: 5 });

        const summary = find('meeting-details-guests-summary');
        expect(summary?.textContent).toContain('5 invited');
        // As on the meeting page: nothing to select or tab to.
        expect(summary?.tagName).toBe('P');
        expect(summary?.querySelector('button, a, [tabindex]')).toBeNull();
        (summary as HTMLElement).click();
        fixture.detectChanges();
        expect(tab()).toBe('agenda');
        expect(find('meeting-details-invite')).toBeNull();
        expect(meetingService['getMyMeetingRegistrants']).not.toHaveBeenCalled();
        expect(meetingService['getMeetingRegistrants']).not.toHaveBeenCalled();
      });

      it('shows the total whether or not the meeting takes RSVPs', async () => {
        await renderGuest({ show_meeting_attendees: false, is_invite_responses_enabled: false, registrant_count: 3 });

        expect(text('meeting-details-guests-summary')).toContain('3 invited');
      });

      it('shows nothing while the total is unknown or 0', async () => {
        await renderGuest({ show_meeting_attendees: false });
        expect(find('meeting-details-guests-summary')).toBeNull();
        expect(fixture.nativeElement.querySelector('[aria-hidden="true"].h-px')).toBeNull();

        fixture.destroy();
        await renderGuest({ show_meeting_attendees: false, registrant_count: 0 });
        expect(find('meeting-details-guests-summary')).toBeNull();
      });

      it.each([
        ['the new total', 3],
        ['nothing after a failed read', undefined],
      ])("keeps its place with a placeholder while another date's total loads, then shows %s (#7450)", async (_outcome, total) => {
        guestTotalLoading.set(true);
        await renderGuest({ show_meeting_attendees: false });
        // The first total has nothing to stand in for yet.
        expect(find('meeting-details-guests-summary-loading')).toBeNull();

        meeting.update((current) => ({ ...current, registrant_count: 5 }));
        guestTotalLoading.set(false);
        await settle();
        expect(text('meeting-details-guests-summary')).toBe('5 invited');

        meeting.update((current) => ({ ...current, registrant_count: undefined }));
        guestTotalLoading.set(true);
        await settle();
        expect(find('meeting-details-guests-summary-loading')).not.toBeNull();
        expect(find('meeting-details-guests-summary')).toBeNull();

        meeting.update((current) => ({ ...current, registrant_count: total }));
        guestTotalLoading.set(false);
        await settle();
        expect(find('meeting-details-guests-summary-loading')).toBeNull();
        expect(text('meeting-details-guests-summary')).toBe(total === undefined ? '' : `${total} invited`);
      });

      it('shows nothing to a viewer who is not invited', async () => {
        await renderGuest({ show_meeting_attendees: false, invited: false, registrant_count: 5 });

        expect(find('meeting-details-guests-summary')).toBeNull();
      });
    });

    it('keeps the invited summary clickable for guests who may see the list (#7197)', async () => {
      (TestBed.inject(MeetingDetailsContext).guestsRequested as WritableSignal<boolean>).set(false);
      await renderGuest({ show_meeting_attendees: true, registrant_count: 4 });

      expect(find('meeting-details-guests-summary')?.querySelector('button')?.disabled).toBe(false);
      await click('meeting-details-guests-summary');
      expect(tab()).toBe('guests');
    });

    it('shows no lone divider when the shared roster is empty', async () => {
      await renderGuest({ show_meeting_attendees: true });

      expect(find('meeting-details-rsvp')).toBeNull();
      expect(fixture.nativeElement.querySelector('[aria-hidden="true"].h-px')).toBeNull();
    });

    it('hides the counts from a viewer who is not invited', async () => {
      await renderGuest({ show_meeting_attendees: true, invited: false });

      expect(find('meeting-details-rsvp')).toBeNull();
      expect(meetingService['getMyMeetingRegistrants']).not.toHaveBeenCalled();
    });

    // #7473: guest-list viewers of a meeting without RSVPs keep the invited total, which opens Guests.
    describe('when the meeting takes no RSVPs', () => {
      const NO_RSVPS: Partial<Meeting> = { show_meeting_attendees: true, is_invite_responses_enabled: false };

      it('shows the total as a control before the guest list is opened, and reads no guests', async () => {
        (TestBed.inject(MeetingDetailsContext).guestsRequested as WritableSignal<boolean>).set(false);
        await renderGuest({ ...NO_RSVPS, registrant_count: 5 });

        const summary = find('meeting-details-guests-summary');
        expect(summary?.textContent).toContain('5 invited');
        expect(summary?.querySelector('button')?.disabled).toBe(false);
        await click('meeting-details-guests-summary');
        expect(tab()).toBe('guests');
        expect(meetingService['getMyMeetingRegistrants']).not.toHaveBeenCalled();
      });

      it('keeps the Guests tab’s count after the list opens, and opens Guests', async () => {
        guestCount.set(6);
        await renderGuest({ ...NO_RSVPS, registrant_count: 5 });

        const summary = find('meeting-details-guests-summary');
        expect(summary?.textContent).toContain('6 invited');
        expect(summary?.previousElementSibling?.classList).toContain('h-px');
        expect(find('meeting-details-rsvp')).toBeNull();
        expect(find('meeting-details-rsvp-loading')).toBeNull();
        expect(find('meeting-details-invite')).toBeNull();
        expect(meetingService['getMyMeetingRegistrants']).not.toHaveBeenCalled();

        await click('meeting-details-guests-summary');
        expect(tab()).toBe('guests');
      });

      it('falls back to the server total while the Guests tab has no count', async () => {
        await renderGuest({ ...NO_RSVPS, registrant_count: 5 });
        expect(text('meeting-details-guests-summary')).toContain('5 invited');

        guestCount.set(7);
        await settle();
        expect(text('meeting-details-guests-summary')).toContain('7 invited');
      });

      it('shows no total and no lone divider while the total is unknown or 0', async () => {
        await renderGuest(NO_RSVPS);
        expect(find('meeting-details-guests-summary')).toBeNull();
        expect(fixture.nativeElement.querySelector('[aria-hidden="true"].h-px')).toBeNull();

        fixture.destroy();
        guestCount.set(0);
        await renderGuest({ ...NO_RSVPS, registrant_count: 5 });
        expect(find('meeting-details-guests-summary')).toBeNull();
        expect(fixture.nativeElement.querySelector('[aria-hidden="true"].h-px')).toBeNull();
      });
    });
  });

  it('shows no invited count to a non-organizer', async () => {
    await render();
    expect(fixture.nativeElement.textContent).not.toMatch(/\d+ invited/);
  });

  it('shows no artifacts before the date ends', async () => {
    await render();
    expect(find('meeting-details-tools-card')).toBeNull();
    expect(meetingService['getPastMeetingSummary']).not.toHaveBeenCalled();
  });

  describe('ended', () => {
    it('shares one real context detail read across hosts, attendance, date changes and reconciliation', async () => {
      const past = {
        ...MEETING,
        meeting_id: MEETING.id,
        scheduled_start_time: '2026-11-05T18:00:00Z',
        show_meeting_attendees: true,
      } as Meeting;
      const row = {
        key: past.id,
        meeting: past,
        occurrence: null,
        title: past.title,
        occurrenceId: null,
        startTime: '2026-11-05T18:00:00Z',
        durationMinutes: 60,
      } as MeetingHomeRow;
      const publicDetail = vi.fn().mockReturnValue(
        of({
          meeting: { roster_hosts: [], participant_count: 8, attended_count: 2 },
          full_access: true,
        })
      );
      TestBed.overrideProvider(MeetingDetailsContext, { useFactory: () => new MeetingDetailsContext() });
      TestBed.overrideProvider(MeetingDetailsSource, { useValue: { row, tab: 'agenda', now: signal(new Date('2026-12-01T00:00:00Z')), hostRef: null } });
      TestBed.overrideProvider(MeetingService, {
        useValue: {
          ...meetingService,
          getPublicPastMeeting: publicDetail,
          removedRegistrationMeetingIds: removedIds,
          changedPastMeetingIds: signal(new Set<string>()),
        },
      });
      fixture = TestBed.createComponent(MeetingDetailsToolsComponent);
      await settle();
      const context = TestBed.inject(MeetingDetailsContext);
      expect(context.pastGuestFacts()?.participant_count).toBe(8);
      expect(text('meetings-home-attendance-label')).toBe('2 of 8 attended · 25%');
      expect(publicDetail).toHaveBeenCalledTimes(1);
      context.occurrence.set({ occurrence_id: 'next', start_time: '2026-11-12T18:00:00Z', duration: 60 });
      await settle();
      expect(publicDetail).toHaveBeenCalledTimes(2);
      context.refreshParticipants();
      await settle();
      expect(publicDetail).toHaveBeenCalledTimes(3);
      context.tab.set('guests');
      await settle();
      expect(publicDetail).toHaveBeenCalledTimes(3);
      expect(meetingService['getPastMeetingById']).not.toHaveBeenCalled();
    });

    // The server counts the participants and the avatar row reads one page, so the drawer never loads the whole list (#6978).
    it('reads attendance from the server counts and one page of avatars, with no legend under the bar', async () => {
      pastGuestFacts.set({ participant_count: 30, attended_count: 10 });
      meetingService['getPastMeetingParticipants'].mockReturnValue(of([{ is_attended: true }, { is_attended: false }, { is_attended: false }]));
      await render({}, 'ended');

      expect(meetingService['getPastMeetingById']).not.toHaveBeenCalled();
      expect(meetingService['getPastMeetingParticipants']).toHaveBeenCalledWith('synthetic-meeting-1762362000000', PAST_MEETING_PARTICIPANT_PREVIEW_SIZE);
      expect(text('meetings-home-attendance-label')).toBe('10 of 30 attended · 33%');
      expect(find('meetings-home-attendance-legend')).toBeNull();
      expect(find('meetings-home-attendance-poor')).not.toBeNull();
      expect(find('meeting-details-attendance-grid')).not.toBeNull();
      expect(text('meeting-attendee-grid-view-all')).toBe('View all 30');
      // One page cannot prove anyone absent.
      expect(fixture.debugElement.query(By.directive(MeetingAttendeeGridComponent)).componentInstance.partial()).toBe(true);

      fixture.debugElement.query(By.directive(MeetingAttendeeGridComponent)).componentInstance.viewAll.emit();
      expect(tab()).toBe('guests');
    });

    it('shows the counts without loading any participants when the attendee list is not shared', async () => {
      meetingService['getPastMeetingById'].mockReturnValue(of({ participant_count: 2, attended_count: 1 }));
      canViewGuests.set(false);
      await render({}, 'ended');

      expect(text('meetings-home-attendance-label')).toBe('1 of 2 attended · 50%');
      expect(meetingService['getPastMeetingParticipants']).not.toHaveBeenCalled();
      expect(find('meeting-details-attendance-grid')).toBeNull();
    });

    it('shows no attendance when the counts fail to load', async () => {
      canViewGuests.set(false);
      meetingService['getPastMeetingById'].mockReturnValue(throwError(() => new Error('down')));
      await render({}, 'ended');

      expect(find('meeting-details-attendance')).toBeNull();
      expect(find('meeting-details-attendance-loading')).toBeNull();
    });

    it.each([{}, { participant_count: 5 }, { attended_count: 2 }])('hides attendance for unavailable or incomplete counts %o', async (counts) => {
      pastGuestFacts.set(counts);
      await render({}, 'ended');

      expect(find('meeting-details-attendance')).toBeNull();
      expect(find('meeting-details-attendance-loading')).toBeNull();
    });

    // A reopened row may still carry the counts from before a reconcile, so a failed recount shows nothing rather than them (#6979).
    it.each([
      { changed: false, label: '2 of 8 attended · 25%' },
      { changed: true, label: null },
    ])('lets the row counts stand in for a failed read only while unchanged this session: %o', async ({ changed, label }) => {
      pastGuestFacts.set(null);
      if (changed) changedIds.set(new Set(['synthetic-meeting-1762362000000']));
      await render({ participant_count: 8, attended_count: 2 }, 'ended');

      if (label) expect(text('meetings-home-attendance-label')).toBe(label);
      else expect(find('meeting-details-attendance')).toBeNull();
    });

    // A page's row is the past detail it just read, so a change earlier in the session does not make its counts stale (#6979).
    it('keeps a page-supplied row’s counts for a failed read after a change earlier this session', async () => {
      pastGuestFacts.set(null);
      changedIds.set(new Set(['synthetic-meeting-1762362000000']));
      TestBed.overrideProvider(MeetingDetailsSource, {
        useValue: { applySummaryChange, restoredArtifactsOf: () => restoredKinds, hostRef: { closed, close: closeDialog }, pastDetailSupplied: true },
      });
      await render({ participant_count: 8, attended_count: 2 }, 'ended');

      expect(text('meetings-home-attendance-label')).toBe('2 of 8 attended · 25%');
      expect(meetingService['getPastMeetingById']).not.toHaveBeenCalled();
    });

    it('reloads the counts and avatars in place when the participants change', async () => {
      pastGuestFacts.set({ participant_count: 2, attended_count: 0 });
      await render({}, 'ended');
      expect(text('meetings-home-attendance-label')).toBe('0 of 2 attended · 0%');

      pastGuestFacts.set({ participant_count: 2, attended_count: 1 });
      participantsVersion.update((version) => version + 1);
      await settle();
      expect(meetingService['getPastMeetingById']).not.toHaveBeenCalled();
      expect(meetingService['getPastMeetingParticipants']).toHaveBeenCalledTimes(2);
      expect(text('meetings-home-attendance-label')).toBe('1 of 2 attended · 50%');
    });

    describe('Reconcile Attendance', () => {
      let dialogClosed: Subject<void>;

      /** Opens the dialog as an organizer; its `close` emits `closed`, as the modal service's does. */
      const openReconcile = async (): Promise<() => void> => {
        dialogClosed = new Subject<void>();
        modalOpen.mockReturnValueOnce({ closed: dialogClosed, close: vi.fn(() => dialogClosed.next()) });
        await render({ organizer: true }, 'ended');
        await click('meeting-details-reconcile');
        return modalOpen.mock.calls[0][1].data.onChange;
      };

      it('is offered to an organizer only', async () => {
        await render({}, 'ended');
        expect(find('meeting-details-reconcile')).toBeNull();
        fixture.destroy();

        await openReconcile();
        expect(modalOpen).toHaveBeenCalledWith(MeetingDetailsReconcileDialogComponent, {
          data: {
            row: expect.objectContaining({ key: 'synthetic-meeting' }),
            pastMeetingId: 'synthetic-meeting-1762362000000',
            onChange: expect.any(Function),
          },
          describedBy: true,
        });
      });

      // Each refresh re-reads the detail, the avatar page, the list and the home feed twice, so one per session, not per action (#6979).
      it('refreshes the participants once when the dialog closes after changes, and at once for a change after close', async () => {
        const onChange = await openReconcile();

        onChange();
        onChange();
        expect(refreshParticipants).not.toHaveBeenCalled();
        // Recorded at once, so a drawer reopened on this date counts again rather than trusting its row (#6979).
        expect(meetingService['markPastMeetingParticipantsChanged']).toHaveBeenCalledWith('synthetic-meeting-1762362000000');

        dialogClosed.next();
        expect(refreshParticipants).toHaveBeenCalledTimes(1);

        // The run is not cut on close, so a late change still refreshes, without waiting for another close.
        onChange();
        expect(refreshParticipants).toHaveBeenCalledTimes(2);
        expect(refreshList).not.toHaveBeenCalled();
      });

      it('does not refresh when the dialog closes without changes', async () => {
        await openReconcile();

        dialogClosed.next();

        expect(refreshParticipants).not.toHaveBeenCalled();
        expect(refreshList).not.toHaveBeenCalled();
      });

      it('reloads only the list behind the drawer when the drawer closes the dialog after changes', async () => {
        const onChange = await openReconcile();
        onChange();

        fixture.destroy();

        expect(refreshParticipants).not.toHaveBeenCalled();
        expect(refreshList).toHaveBeenCalledTimes(1);
        meetingService['markPastMeetingParticipantsChanged'].mockClear();
        onChange();
        expect(refreshList).toHaveBeenCalledTimes(2);
        // A late change after the drawer is gone is still recorded for the next open.
        expect(meetingService['markPastMeetingParticipantsChanged']).toHaveBeenCalledWith('synthetic-meeting-1762362000000');
      });
    });

    it('falls back to the past feed’s counts on a past row', async () => {
      canViewGuests.set(false);
      await render({ scheduled_start_time: '2026-11-01T18:00:00Z', attendance_summary: { invited: 5, attended: 4 } } as Partial<Meeting>, 'ended');
      expect(text('meetings-home-attendance-label')).toBe('4 of 5 attended · 80%');
      expect(meetingService['getPastMeetingById']).not.toHaveBeenCalled();
    });

    it.each([
      { name: 'while the shared detail loads', facts: undefined },
      { name: 'after the shared detail fails or is withheld', facts: null },
      { name: 'when the shared detail omits the counts', facts: { roster_hosts: [] } },
    ])('keeps the row’s own counts for a guest viewer $name, until a change makes them stale', async ({ facts }) => {
      pastGuestFacts.set(facts);
      await render({ scheduled_start_time: '2026-11-01T18:00:00Z', attendance_summary: { invited: 5, attended: 4 } } as Partial<Meeting>, 'ended');
      expect(text('meetings-home-attendance-label')).toBe('4 of 5 attended · 80%');
      expect(meetingService['getPastMeetingById']).not.toHaveBeenCalled();

      participantsVersion.update((version) => version + 1);
      await settle();
      expect(find('meeting-details-attendance')).toBeNull();
    });

    it('reads the counts of another date picked after opening, not the row’s', async () => {
      canViewGuests.set(false);
      await render({ scheduled_start_time: '2026-11-01T18:00:00Z', attendance_summary: { invited: 5, attended: 4 } } as Partial<Meeting>, 'ended');
      meetingService['getPastMeetingById'].mockReturnValue(of({ participant_count: 8, attended_count: 2 }));
      pastMeetingId.set('synthetic-meeting-1762966800000');
      await settle();

      expect(meetingService['getPastMeetingById']).toHaveBeenCalledWith('synthetic-meeting-1762966800000');
      expect(text('meetings-home-attendance-label')).toBe('2 of 8 attended · 25%');
    });

    it('uses the meeting’s own counts without a server read', async () => {
      canViewGuests.set(false);
      await render({ participant_count: 4, attended_count: 3 }, 'ended');
      expect(text('meetings-home-attendance-label')).toBe('3 of 4 attended · 75%');
      expect(meetingService['getPastMeetingById']).not.toHaveBeenCalled();
      expect(find('meeting-details-attendance-grid')).toBeNull();
    });

    it('offers the recording, the summary without an approval badge, and the transcript dialog', async () => {
      await render({}, 'ended');

      expect(find('meeting-details-recording')).not.toBeNull();
      expect(find('meeting-details-summary')?.querySelector('lfx-ui-badge')).toBeNull();
      await click('meeting-details-summary');
      expect(openSummary).toHaveBeenCalledWith(expect.objectContaining({ key: 'synthetic-meeting-1762362000000' }), SUMMARY, expect.any(Function), {
        origin: 'drawer',
        showPending: true,
        onDeleted: expect.any(Function),
      });

      await click('meeting-details-transcript');
      expect(openTranscript).toHaveBeenCalledWith('synthetic-meeting-1762362000000', expect.objectContaining({ meeting: expect.anything() }), {
        origin: 'drawer',
        onDeleted: expect.any(Function),
      });
    });

    it('opens and copies the recording link', async () => {
      await render({}, 'ended');

      (find('meeting-details-recording')?.querySelector('[data-testid="ui-split-button-main"] button') as HTMLButtonElement).click();
      // The ellipsis half opens a menu holding Copy recording link.
      (find('meeting-details-recording')?.querySelector('[data-testid="ui-split-button-chevron"]') as HTMLButtonElement).click();
      await settle();
      (document.querySelector('[data-testid="meeting-details-recording-copy"]') as HTMLElement).click();
      expect(openRecording).toHaveBeenCalledWith('https://zoom.example/rec');
      expect(copyRecordingLink).toHaveBeenCalledWith('https://zoom.example/rec');
    });

    it('shows the approval made in the summary dialog here and on the list', async () => {
      await render({}, 'ended');
      await click('meeting-details-summary');
      const onChange = openSummary.mock.calls[0][2] as (summary: PastMeetingSummary) => void;
      onChange({ ...SUMMARY, approved: true });
      await settle();

      expect(applySummaryChange).toHaveBeenCalledWith('synthetic-meeting-1762362000000', { ...SUMMARY, approved: true });
      expect(find('meeting-details-summary')?.querySelector('lfx-ui-badge')).toBeNull();
    });

    describe.each([
      { kind: 'recording', getter: 'getPastMeetingRecording' },
      { kind: 'transcript', getter: 'getPastMeetingTranscript' },
    ])('with a deleted $kind', ({ kind, getter }) => {
      const tooltip = `${kind === 'recording' ? 'Recording' : 'Transcript'} deleted by meeting organizer`;

      beforeEach(() => meetingService[getter].mockReturnValue(of({ deleted_at: '2026-12-07T12:00:00Z', sessions: [], recording_files: [] })));

      it('lets the organizer restore it from the menu of its disabled button', async () => {
        const restore = vi.spyOn(TestBed.inject(MeetingArtifactRestoreService), 'restore').mockImplementation(() => undefined);
        await render({ organizer: true }, 'ended');

        const button = find(`meeting-details-${kind}-deleted`);
        expect((button?.querySelector('[data-testid="ui-split-button-main"] button') as HTMLButtonElement).disabled).toBe(true);
        expect(button?.querySelector('[data-testid="ui-split-button-main-reason"]')?.getAttribute('aria-label')).toBe(tooltip);
        expect(button?.querySelector('.line-through')?.textContent).toBe(tooltip.split(' ')[0]);
        expect(find(`meeting-details-${kind}-restore`)).toBeNull();
        (button?.querySelector('[data-testid="ui-split-button-chevron"]') as HTMLButtonElement).click();
        await settle();
        (document.querySelector(`[data-testid="meeting-details-${kind}-restore"]`) as HTMLElement).click();

        expect(restore).toHaveBeenCalledWith('synthetic-meeting-1762362000000', kind, expect.any(Function));
      });

      it('shows an invitee the disabled button without a menu', async () => {
        await render({ organizer: false }, 'ended');

        const button = find(`meeting-details-${kind}-deleted`);
        expect(button?.getAttribute('aria-label')).toBe(tooltip);
        expect(button?.querySelector('.line-through')?.textContent).toBe(tooltip.split(' ')[0]);
        expect(button?.querySelector('[data-testid="ui-split-button-chevron"]')).toBeNull();
      });
    });

    it('strikes a deleted AI summary through, with no menu since it cannot be restored', async () => {
      meetingService['getPastMeetingSummary'].mockReturnValue(of({ ...SUMMARY, deleted_at: '2026-12-07T12:00:00Z' }));
      await render({ organizer: true }, 'ended');

      const button = find('meeting-details-summary-deleted');
      expect(button?.getAttribute('aria-label')).toBe('AI summary deleted by meeting organizer');
      expect(button?.querySelector('.line-through')?.textContent).toBe('AI Summary');
      expect(button?.querySelector('[data-testid="ui-split-button-chevron"]')).toBeNull();
    });

    it('keeps a disabled Recording button while a restored recording waits for its link', async () => {
      restoredKinds = new Set<PastMeetingArtifactKind>(['recording']);
      meetingService['getPastMeetingRecording'].mockImplementation((_id: string, options?: { waitForRestoredLink?: boolean }) =>
        options?.waitForRestoredLink ? NEVER : of({ deleted_at: '2026-12-07T12:00:00Z', sessions: [] })
      );
      await render({}, 'ended');

      const pending = find('meeting-details-recording-pending');
      expect(pending?.getAttribute('aria-label')).toContain('Restored');
      expect((pending?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
      expect(find('meeting-details-recording')).toBeNull();
      expect(find('meeting-details-recording-unavailable')).toBeNull();
    });

    it('disables what does not exist and says why in a tooltip', async () => {
      meetingService['getPastMeetingRecording'].mockReturnValue(of({ sessions: [] }));
      meetingService['getPastMeetingTranscript'].mockReturnValue(of({ recording_files: [] }));
      meetingService['getPastMeetingSummary'].mockReturnValue(of({ ...SUMMARY, summary_data: { content: ' ', edited_content: '' } }));
      await render({}, 'ended');

      const cases = [
        ['meeting-details-recording-unavailable', 'Recording', 'Recording unavailable'],
        ['meeting-details-summary-unavailable', 'AI Summary', 'AI Summary unavailable'],
        ['meeting-details-transcript-unavailable', 'Transcript', 'Transcript unavailable'],
      ];
      for (const [testId, label, reason] of cases) {
        expect((find(testId)?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
        expect(text(testId)).toBe(label);
        expect(document.getElementById(find(testId)?.getAttribute('aria-describedby') ?? '')?.textContent).toBe(reason);
      }
    });

    it('shows the private notice instead of tools without access', async () => {
      await render({ invited: false }, 'ended');

      expect(find('meeting-details-tools-card')).toBeNull();
      expect(text('meeting-details-private')).toContain('This is a private meeting');
      expect(meetingService['getPastMeetingSummary']).not.toHaveBeenCalled();
    });

    it('asks a signed-out visitor to sign in instead of loading tools', async () => {
      signedIn.set(false);
      await render({}, 'ended');

      expect(find('meeting-details-tools-card')).toBeNull();
      expect(text('meeting-details-sign-in-past')).toContain('Sign in to view meeting details');
      expect(meetingService['getPastMeetingSummary']).not.toHaveBeenCalled();
    });

    it('leaves the private notice to the agenda on a page', async () => {
      TestBed.overrideProvider(UiDrawerContext, { useValue: null });
      await render({ invited: false }, 'ended');

      expect(find('meeting-details-private')).toBeNull();
    });
  });
});
