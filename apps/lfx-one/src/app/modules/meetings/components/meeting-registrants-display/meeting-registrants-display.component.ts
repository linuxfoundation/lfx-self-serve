// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  InputSignal,
  linkedSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { AvatarComponent } from '@components/avatar/avatar.component';
import { BadgeComponent } from '@components/badge/badge.component';
import { ButtonComponent } from '@components/button/button.component';
import { MenuComponent } from '@components/menu/menu.component';
import { RadioButtonComponent } from '@components/radio-button/radio-button.component';
import { SelectComponent } from '@components/select/select.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import {
  CommitteeMember,
  EnrichedPastMeetingParticipant,
  GuestInviteScope,
  Meeting,
  MeetingGuestRole,
  MeetingHostCandidate,
  MeetingOccurrence,
  MeetingRegistrant,
  MeetingRegistrantWithState,
  MeetingSelfGuest,
  MeetingSelfRegistrationRemovalEvent,
  MeetingUnlistedGuestChanges,
  PastMeeting,
  PastMeetingParticipant,
  PastParticipantAttendanceFilter,
  PastParticipantInvitationFilter,
  RegistrantStatusLabel,
} from '@lfx-one/shared/interfaces';
import {
  avatarInitials,
  buildMeetingOrganizerKeys,
  canMessageMeetingGuests,
  compareMeetingPeopleByHostThenName,
  filterPastMeetingParticipants,
  filterUnindexedMeetingRegistrants,
  getPersonCompanyName,
  getRegistrantAttendanceStatus,
  getPreviousRsvpHint,
  getRegistrantStatusLabel,
  registrantDisplayName,
  getPastMeetingResourceId,
  isMeetingInviteResponsesEnabled,
  isMeetingGuestViewer,
  isMeetingMessageGuestOfOccurrence,
  isMeetingSelfGuestListed,
  markFormControlsAsTouched,
  resolveMeetingBaseCount,
  resolveMeetingGuestRole,
  resolveGuestListOccurrenceId,
  occurrenceIdToSeconds,
  toMeetingSelfGuestRegistrant,
} from '@lfx-one/shared/utils';
import type { RegistrantAttendanceStatus } from '@lfx-one/shared/utils';
import { CommitteeService } from '@services/committee.service';
import { MeetingTimePipe } from '@pipes/meeting-time.pipe';
import { MeetingInviteResendService } from '@services/meeting-invite-resend.service';
import { MeetingSelfInviteService } from '@services/meeting-self-invite.service';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MenuItem, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { TooltipModule } from 'primeng/tooltip';
import { BehaviorSubject, catchError, combineLatest, debounceTime, defer, filter, finalize, map, of, pairwise, startWith, switchMap, take, tap } from 'rxjs';

import { MeetingMessageDrawerComponent } from '../meeting-message-drawer/meeting-message-drawer.component';
import { MeetingResendInvitesDialogComponent } from '../meeting-resend-invites-dialog/meeting-resend-invites-dialog.component';
import { RegistrantFormComponent } from '../registrant-form/registrant-form.component';

type RegistrantWithAttendance = MeetingRegistrant & {
  attendanceStatus: RegistrantAttendanceStatus;
  statusLabel: RegistrantStatusLabel;
  statusClass: string;
  previousHint: string;
  displayName: string;
  companyName: string | null;
  canResend: boolean;
  canToggleHost: boolean;
  canRemove: boolean;
  hasActions: boolean;
};

@Component({
  selector: 'lfx-meeting-registrants-display',
  imports: [
    AvatarComponent,
    BadgeComponent,
    ButtonComponent,
    ConfirmDialogModule,
    MenuComponent,
    TooltipModule,
    ReactiveFormsModule,
    RadioButtonComponent,
    RegistrantFormComponent,
    SelectComponent,
    NgTemplateOutlet,
    MeetingTimePipe,
    MeetingMessageDrawerComponent,
    MeetingResendInvitesDialogComponent,
    UiCheckboxComponent,
  ],
  providers: [ConfirmationService],
  templateUrl: './meeting-registrants-display.component.html',
})
export class MeetingRegistrantsDisplayComponent {
  private readonly meetingService = inject(MeetingService);
  private readonly committeeService = inject(CommitteeService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userService = inject(UserService);
  private readonly selfInvite = inject(MeetingSelfInviteService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  protected readonly inviteResend = inject(MeetingInviteResendService);

  public readonly meeting: InputSignal<Meeting | PastMeeting> = input.required<Meeting | PastMeeting>();
  public readonly pastMeeting: InputSignal<boolean> = input<boolean>(false);
  public readonly visible: InputSignal<boolean> = input<boolean>(false);
  public readonly showAddRegistrant: InputSignal<boolean> = input<boolean>(false);
  /** Opens with the Add Guest form expanded, for entry points whose intent is inviting someone. */
  public readonly openAddFormOnShow: InputSignal<boolean> = input<boolean>(false);
  public readonly myMeetingRegistrants: InputSignal<boolean> = input<boolean>(false);
  public readonly initialRegistrants: InputSignal<MeetingRegistrant[] | null> = input<MeetingRegistrant[] | null>(null);
  public readonly initialRegistrantsLoading: InputSignal<boolean> = input<boolean>(false);
  /** The parent could not confirm a complete roster; suppress duplicate-sensitive self-adds. */
  public readonly initialRegistrantsFailed: InputSignal<boolean> = input<boolean>(false);
  /** The host already shows the viewer as a guest, for example right after adding them; hides "Add myself" while the roster catches up. */
  public readonly selfInvited: InputSignal<boolean> = input<boolean>(false);
  /** A card-level self-invite is still pending; prevent a second write from this drawer. */
  public readonly selfInvitePending = input(false);
  /** Confirmed parent writes, retained independently of the drawer's own mutations and lagging reads. */
  public readonly confirmedRegistrants = input<MeetingRegistrant[]>([]);
  public readonly confirmedRemovedRegistrantIds = input<string[]>([]);
  public readonly confirmedCountAdjustment = input(0);
  /** The occurrence the host is showing; lets a guest be invited to that date only. */
  public readonly occurrence: InputSignal<MeetingOccurrence | null> = input<MeetingOccurrence | null>(null);

  public readonly registrantsCountChange: OutputEmitterRef<number> = output<number>();
  /** The complete reconciled roster, so the card overview can reuse the same saved rows and deletions. For a recurring meeting, the shown date's. */
  public readonly registrantsChange = output<MeetingRegistrant[]>();
  /** Guests were added or removed on a recurring meeting, but its list could not be loaded to share them (#7903). */
  public readonly unlistedGuestChanges = output<MeetingUnlistedGuestChanges>();
  public readonly refreshRequested: OutputEmitterRef<number> = output<number>();
  /** A successful self-invite, so parents can expose RSVP and self-registration controls immediately. */
  public readonly selfAdded: OutputEmitterRef<MeetingRegistrant> = output<MeetingRegistrant>();
  public readonly selfRemoved: OutputEmitterRef<MeetingSelfRegistrationRemovalEvent> = output<MeetingSelfRegistrationRemovalEvent>();
  public readonly totalCountChange: OutputEmitterRef<number> = output<number>();
  /** How many guests are listed for the shown date; `null` while that date's own list is not loaded (#7844). */
  public readonly listedGuestCountChange: OutputEmitterRef<number | null> = output<number | null>();
  // Emits the host-flagged people (the organizer set) whenever the list resolves, so a parent
  // can feed the same set to the shared "Organized by" chip — keeping chip and modal in agreement.
  public readonly resolvedHostsChange: OutputEmitterRef<MeetingHostCandidate[]> = output<MeetingHostCandidate[]>();

  private readonly internalLoading: WritableSignal<boolean> = signal(true);
  // The last registrants fetch this component made failed, so the empty list shown may be incomplete.
  private readonly internalLoadFailed: WritableSignal<boolean> = signal(false);
  // The meeting and date the fetched list belongs to (a `selfFocusContextKey`), or null when none is loaded.
  private readonly loadedListKey = signal<string | null>(null);
  // Whether the fetched list is the shown date's. Unlike `loadedListKey` it survives a close, for a save that finishes afterwards.
  private readonly shownDateLoaded = linkedSignal<string, boolean>({ source: () => this.selfFocusContextKey(), computation: () => false });
  // A guest was added or removed after the panel closed, so the card still needs the new list (#7903). Reopening starts over.
  private readonly savedWhileClosed = linkedSignal<string, boolean>({
    source: () => JSON.stringify([this.registrantContextKey(), this.visible()]),
    computation: () => false,
  });
  // A save made while there was no list to share, until a reload delivers it or fails.
  private unsharedSave = false;
  private readonly refresh$: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
  private readonly optimisticRegistrants: WritableSignal<MeetingRegistrant[]> = signal<MeetingRegistrant[]>([]);
  private readonly acknowledgedConfirmedRegistrants = signal<MeetingRegistrant[]>([]);
  private readonly pendingSelfFocusContext = signal<string | null>(null);
  // UIDs removed by the organizer — filtered immediately from the displayed list so the guest
  // disappears without waiting for the async refetch to complete.
  private readonly deletedRegistrantUids = signal<Set<string>>(new Set());
  // Host flags the organizer just changed — applied over the displayed list so the badge and sort order
  // update at once. A refetch is also requested, but the list can lag the write, so the override is kept
  // until the drawer closes rather than dropped when a fetch lands (a lagging fetch would flip the badge back).
  private readonly hostOverrides = signal<Map<string, boolean>>(new Map());
  private rowActionMenuUid: string | null = null;
  protected readonly hostUpdatingUids = signal<Set<string>>(new Set());
  private readonly externallyManaged: Signal<boolean> = computed(() => this.initialRegistrants() !== null);
  private readonly registrantContextKey: Signal<string> = computed(() => JSON.stringify([this.meeting().id, this.pastMeeting()]));
  /** The date whose guests an upcoming meeting lists: the host's occurrence, or the date its card shows without one. */
  private readonly listedOccurrenceId: Signal<string | undefined> = computed(() =>
    this.pastMeeting() ? this.occurrence()?.occurrence_id : resolveGuestListOccurrenceId(this.meeting() as Meeting, this.occurrence())
  );
  private readonly selfFocusContextKey: Signal<string> = computed(() =>
    JSON.stringify([this.registrantContextKey(), occurrenceIdToSeconds(this.listedOccurrenceId())])
  );
  private readonly internalRegistrants: Signal<MeetingRegistrant[]> = this.initRegistrantsList();
  public readonly pastMeetingParticipants: Signal<EnrichedPastMeetingParticipant[]> = this.initPastMeetingParticipantsList();
  /** The loaded list and the saved adds it does not show yet, whichever dates those are for. */
  private readonly roster: Signal<{ list: MeetingRegistrant[]; pending: MeetingRegistrant[] }> = this.initRoster();
  public readonly registrants: Signal<MeetingRegistrant[]> = this.initRegistrants();
  private readonly listedGuestCount: Signal<number | null> = this.initListedGuestCount();
  /** Whether the loaded list is the shown date's, so the card can use it. */
  private readonly listShareable: Signal<boolean> = computed(() => this.listedGuestCount() !== null || (this.savedWhileClosed() && this.shownDateLoaded()));
  // Each guest's host-toggle accessible name, by uid, so the template reads a lookup instead of building a string per render.
  protected readonly hostToggleLabels: Signal<Map<string, string>> = this.initHostToggleLabels();
  protected readonly statusLabelClasses: Record<RegistrantAttendanceStatus, string> = {
    accepted: 'text-emerald-600',
    maybe: 'text-amber-600',
    declined: 'text-red-600',
    pending: 'text-gray-500',
  };
  protected rowActionMenuItems: MenuItem[] = [];
  // Whether each guest is a listed organizer or just a Meeting Host, by uid. An organizer is a host already, so
  // the two never overlap: the badge, the toggle and the role filter all read this instead of the raw host flag.
  protected readonly guestRoles: Signal<Map<string, MeetingGuestRole>> = this.initGuestRoles();
  // Rows the server hasn't confirmed yet — their uid is a placeholder, so there is nothing to update.
  protected readonly unconfirmedGuestUids: Signal<Set<string>> = computed(
    () =>
      new Set(
        this.optimisticRegistrants()
          .filter((r) => r.uid?.startsWith('optimistic-'))
          .map((r) => r.uid)
      )
  );
  public readonly inviteResponsesEnabled: Signal<boolean> = computed(() => !this.pastMeeting() && isMeetingInviteResponsesEnabled(this.meeting()));
  public readonly registrantsLoading: Signal<boolean> = computed(() => {
    if (this.externallyManaged() && !this.pastMeeting()) {
      return this.initialRegistrantsLoading();
    }
    return this.internalLoading();
  });
  public readonly additionalRegistrantsCount: WritableSignal<number> = signal(0);
  public readonly showAddForm = signal(false);
  public readonly submitting = signal(false);
  // Collapsed state of the group members / guests sections in the two-section layout
  public readonly membersCollapsed = signal(false);
  public readonly guestsCollapsed = signal(false);
  public readonly deleting = signal(false);

  // Staged guests — accumulate picked users; each can be independently added without clearing others.
  protected readonly stagedGuests = signal<{ id: string; data: Record<string, unknown> }[]>([]);
  private readonly submittingGuestIds = signal<Set<string>>(new Set());
  // "Add myself" is tracked in `submittingGuestIds` under its own id, so it never resets the add form.
  private readonly selfSubmitId = 'add-self';

  // Add registrant form
  public addRegistrantForm: FormGroup;
  public readonly inviteScopeForm: FormGroup = new FormGroup({
    scope: new FormControl<GuestInviteScope>('all', { nonNullable: true }),
  });
  // The dashboard renders one of these per card, so the radio group's ids and name must be unique per meeting.
  public readonly inviteScopeId: Signal<string> = computed(() => `guest-invite-scope-${this.meeting().id}`);
  // Only a recurring series has dates to choose between, and only a known occurrence can be targeted.
  public readonly scopeOccurrence: Signal<MeetingOccurrence | null> = computed(() =>
    !this.pastMeeting() && (this.meeting() as Meeting).recurrence ? this.occurrence() : null
  );

  /** The signed-in user as a guest, for "Add myself"; looked up the first time the drawer opens with adding allowed. */
  protected readonly selfGuest: Signal<MeetingSelfGuest | null> = this.initSelfGuest();
  /** Offered once the list has loaded, while the user is not on it under a known email or their LFID. */
  protected readonly canAddSelf: Signal<boolean> = this.initCanAddSelf();
  protected readonly selfSubmitting: Signal<boolean> = computed(() => this.submittingGuestIds().has(this.selfSubmitId));

  // Search and filter controls
  public readonly searchControl: FormControl<string> = new FormControl<string>('', { nonNullable: true });
  public readonly rsvpFilterControl: FormControl<string> = new FormControl<string>('all', { nonNullable: true });
  public readonly groupFilterControl: FormControl<string> = new FormControl<string>('all', { nonNullable: true });
  public readonly organizerFilterControl: FormControl<string> = new FormControl<string>('all', { nonNullable: true });
  // Past-meeting-only controls — past participants carry attendance/invitation, not RSVP responses.
  public readonly attendanceFilterControl: FormControl<PastParticipantAttendanceFilter> = new FormControl<PastParticipantAttendanceFilter>('all', {
    nonNullable: true,
  });
  public readonly invitationFilterControl: FormControl<PastParticipantInvitationFilter> = new FormControl<PastParticipantInvitationFilter>('all', {
    nonNullable: true,
  });
  public readonly filterForm: FormGroup = new FormGroup({
    rsvpFilter: this.rsvpFilterControl,
    groupFilter: this.groupFilterControl,
    organizerFilter: this.organizerFilterControl,
    attendanceFilter: this.attendanceFilterControl,
    invitationFilter: this.invitationFilterControl,
  });

  // Filter options
  public readonly rsvpFilterOptions = [
    { label: 'All RSVPs', value: 'all' },
    { label: 'Accepted', value: 'yes' },
    { label: 'Declined', value: 'no' },
    { label: 'Pending', value: 'pending' },
  ];

  public readonly organizerFilterOptions = [
    { label: 'All Roles', value: 'all' },
    { label: 'Organizers', value: 'organizer' },
    { label: 'Hosts', value: 'host' },
  ];

  // Past-meeting attendance / invitation options (mirror the past-meeting-details filters)
  public readonly attendanceFilterOptions = [
    { label: 'All Attendees', value: 'all' },
    { label: 'Attended', value: 'attended' },
    { label: 'Did Not Attend', value: 'absent' },
  ];
  public readonly invitationFilterOptions = [
    { label: 'All Invites', value: 'all' },
    { label: 'Invited', value: 'invited' },
    { label: 'Not Invited', value: 'uninvited' },
  ];

  // Group (Committee) filter options computed from meeting committees
  public readonly groupFilterOptions = this.initGroupFilterOptions();

  // Check if meeting has committees
  public readonly hasCommittees = this.initHasCommittees();

  // Search query signal from form control
  public readonly searchQuery: Signal<string> = toSignal(this.searchControl.valueChanges.pipe(startWith(''), debounceTime(300)), { initialValue: '' });

  // Filter signals from form controls
  public readonly rsvpFilter: Signal<string> = toSignal(this.rsvpFilterControl.valueChanges.pipe(startWith('all')), { initialValue: 'all' });
  public readonly groupFilter: Signal<string> = toSignal(this.groupFilterControl.valueChanges.pipe(startWith('all')), { initialValue: 'all' });
  public readonly organizerFilter: Signal<string> = toSignal(this.organizerFilterControl.valueChanges.pipe(startWith('all')), { initialValue: 'all' });
  public readonly attendanceFilter: Signal<PastParticipantAttendanceFilter> = toSignal(
    this.attendanceFilterControl.valueChanges.pipe(startWith('all' as const)),
    {
      initialValue: 'all',
    }
  );
  public readonly invitationFilter: Signal<PastParticipantInvitationFilter> = toSignal(
    this.invitationFilterControl.valueChanges.pipe(startWith('all' as const)),
    {
      initialValue: 'all',
    }
  );

  // Filtered registrants based on search and filters
  public readonly filteredRegistrants = this.initFilteredRegistrants();

  // Committee (board) and direct registrant sections for the two-section layout
  public readonly committeeFilteredRegistrants = computed(() => this.filteredRegistrants().filter((r) => r.type === 'committee'));
  public readonly directFilteredRegistrants = computed(() => this.filteredRegistrants().filter((r) => r.type !== 'committee'));

  // Filtered past meeting participants based on search
  public readonly filteredPastParticipants = this.initFilteredPastParticipants();

  // Guest messages and bulk invite resend (#6840): organizers of an upcoming, non-cancelled date only. `showAddRegistrant`
  // is this list's guest-management permission, the same gate the per-row Resend uses (`canResendInvite`).
  protected readonly canMessageGuests: Signal<boolean> = computed(
    () => this.showAddRegistrant() && canMessageMeetingGuests(this.meeting() as Meeting, this.occurrence(), !this.pastMeeting())
  );
  /**
   * Guests picked with the row checkboxes. A selection belongs to the rows on screen: new filters, another date or a closed drawer
   * start over. Meeting, past flag and date come as one string, so a refreshed but identical meeting object keeps the selection.
   */
  protected readonly selectedGuestUids: WritableSignal<ReadonlySet<string>> = linkedSignal<string, ReadonlySet<string>>({
    source: () =>
      JSON.stringify([this.searchQuery(), this.rsvpFilter(), this.groupFilter(), this.organizerFilter(), this.selfFocusContextKey(), this.visible()]),
    computation: () => new Set(),
  });
  /** Saved rows the current filters show — what "Select all" selects, whether or not a section is collapsed. */
  private readonly selectableGuestUids: Signal<string[]> = computed(() =>
    this.filteredRegistrants()
      .filter((registrant) => !!registrant.uid && !this.unconfirmedGuestUids().has(registrant.uid))
      .map((registrant) => registrant.uid)
  );
  protected readonly allGuestsSelected: Signal<boolean> = computed(() => {
    const selectable = this.selectableGuestUids();
    return selectable.length > 0 && selectable.every((uid) => this.selectedGuestUids().has(uid));
  });
  protected readonly someGuestsSelected: Signal<boolean> = computed(() => this.selectedGuestUids().size > 0 && !this.allGuestsSelected());
  /** The meeting as the message drawers take it; they only open for upcoming meetings. */
  protected readonly upcomingMeeting: Signal<Meeting> = computed(() => this.meeting() as Meeting);
  public readonly messageDrawerVisible = signal(false);
  public readonly resendDialogVisible = signal(false);
  /** The ⋯ menu right of the filters: message or resend to everyone. */
  protected readonly guestActionMenuItems: MenuItem[] = [
    { label: 'Message guests', icon: 'fa-light fa-envelope', command: () => this.openMessageGuests(false) },
    { label: 'Resend invites', icon: 'fa-light fa-paper-plane', command: () => this.openResendInvites(false) },
  ];
  /** The guests the message drawer or resend dialog was opened for; empty when opened for everyone. */
  protected readonly drawerGuestUids = signal<string[]>([]);
  /** Where the bulk bar sits: over this list, pinned to the bottom of the viewport. Null until measured in the browser. */
  protected readonly bulkBarFrame = signal<{ left: number; width: number } | null>(null);

  // Host-flagged people (the organizer set) derived from whichever list is active.
  private readonly resolvedHosts: Signal<MeetingHostCandidate[]> = computed(() =>
    (this.pastMeeting() ? this.pastMeetingParticipants() : this.registrants()).filter((person) => person.host)
  );

  public constructor() {
    this.addRegistrantForm = this.meetingService.createRegistrantFormGroup(false);
    this.watchBulkBarFrame();

    // Surface the host-flagged people to the parent so the "Organized by" chip and this modal
    // resolve organizers from the same source.
    toObservable(this.resolvedHosts)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((hosts) => this.resolvedHostsChange.emit(hosts));

    toObservable(this.listedGuestCount)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((count) => this.listedGuestCountChange.emit(count));

    toObservable(
      computed(() => {
        if (this.pastMeeting() || this.externallyManaged() || this.registrantsLoading() || this.internalLoadFailed()) return null;
        const resolvedBase = resolveMeetingBaseCount(this.meeting());
        const base = (resolvedBase ?? this.internalRegistrants().length) + this.confirmedCountAdjustment();
        // The merged roster acknowledges saved UIDs and excludes confirmed deletions before counting.
        const registrants = this.registrants();
        const rosterDelta = registrants.length - base;
        // With no backend count, each fetched roster is the new baseline, not an additional delta.
        const additional = resolvedBase === undefined ? rosterDelta : Math.max(rosterDelta, this.additionalRegistrantsCount());
        return { additional, total: Math.max(0, base + additional), registrants };
      })
    )
      .pipe(
        filter((counts) => counts !== null),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ additional, total, registrants }) => {
        this.additionalRegistrantsCount.set(additional);
        this.registrantsCountChange.emit(additional);
        this.totalCountChange.emit(total);
        if (!this.meeting().recurrence) this.registrantsChange.emit(registrants);
      });

    // A recurring meeting has a list per date, so it is shared only while it belongs to the shown one (#7903).
    toObservable(
      computed(() => {
        if (!this.meeting().recurrence || this.pastMeeting() || this.externallyManaged()) return null;
        return this.listShareable() ? this.registrants() : null;
      })
    )
      .pipe(
        filter((registrants) => registrants !== null),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((registrants) => this.registrantsChange.emit(registrants));

    toObservable(this.inviteResponsesEnabled)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((enabled) => {
        if (!enabled && this.rsvpFilterControl.value !== 'all') {
          this.rsvpFilterControl.setValue('all');
        }
      });

    // A series-wide invite survives date switches as well as drawer closes; another meeting must not inherit it.
    toObservable(this.registrantContextKey)
      .pipe(pairwise(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.optimisticRegistrants.set([]);
        this.deletedRegistrantUids.set(new Set());
        this.acknowledgedConfirmedRegistrants.set([]);
        this.unsharedSave = false;
      });

    toObservable(
      computed(() => {
        const self = this.selfGuest();
        const removed = new Set([...this.deletedRegistrantUids(), ...this.confirmedRemovedRegistrantIds()]);
        const fetched = this.externallyManaged() ? (this.initialRegistrants() ?? []) : this.internalRegistrants();
        return {
          fetched: fetched.filter((row) => !removed.has(row.uid)),
          confirmed: this.confirmedRegistrants(),
          self,
          selfRemoved: !!self && this.meetingService.removedRegistrationMeetingIds().has(this.meeting().id),
        };
      })
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ fetched, confirmed, self, selfRemoved }) => {
        const known = this.acknowledgedConfirmedRegistrants();
        const candidates = this.unacknowledgedConfirmedRegistrants(confirmed);
        const pending = filterUnindexedMeetingRegistrants(candidates, fetched);
        const acknowledged = candidates.filter((row) => !pending.includes(row));
        if (acknowledged.length) this.acknowledgedConfirmedRegistrants.set([...known, ...acknowledged]);
        this.optimisticRegistrants.update((rows) => {
          if (selfRemoved && self) {
            const removedUids = [...fetched, ...rows].filter((row) => isMeetingSelfGuestListed(self, [row])).map((row) => row.uid);
            this.deletedRegistrantUids.update((known) => {
              const added = removedUids.filter((uid) => !known.has(uid));
              return added.length ? new Set([...known, ...added]) : known;
            });
          }
          const retained = rows.filter((row) => !(selfRemoved && self && isMeetingSelfGuestListed(self, [row])));
          const indexed = fetched.filter((row) => !this.deletedRegistrantUids().has(row.uid));
          return filterUnindexedMeetingRegistrants(retained, indexed);
        });
      });

    effect(() => {
      if (!this.visible()) {
        // Reopening loads the list again, so the last count must not show in the meantime.
        this.loadedListKey.set(null);
        return;
      }
      // Past-meeting participants always self-fetch.
      if (this.pastMeeting()) {
        this.internalLoading.set(true);
        this.refresh$.next(true);
        return;
      }
      // Externally-managed: parent owns the registrants list, no internal fetch needed.
      if (this.externallyManaged()) return;
      // Another date has its own guests, so a date change while the list is open loads it again (#7450).
      // `loadedListKey` stays: another date no longer matches it, and a refreshed copy of the same meeting must keep its count.
      this.occurrence();
      // Without an occurrence the date comes from the meeting, and can change with it.
      this.selfFocusContextKey();
      this.internalLoading.set(true);
      this.refresh$.next(true);
    });

    toObservable(computed(() => this.visible() && this.openAddFormOnShow() && this.showAddRegistrant() && !this.pastMeeting()))
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.showAddForm.set(true));

    // Reset inline add form when drawer closes (open → closed transition)
    toObservable(this.visible)
      .pipe(
        pairwise(),
        filter(([prev, curr]) => prev && !curr),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.showAddForm.set(false);
        this.addRegistrantForm.reset();
        this.inviteScopeForm.reset();
        this.stagedGuests.set([]);
        this.hostOverrides.set(new Map());
      });

    afterRenderEffect(() => {
      const pending = this.pendingSelfFocusContext();
      if (!pending) return;
      if (!this.visible() || this.selfFocusContextKey() !== pending) {
        this.pendingSelfFocusContext.set(null);
        return;
      }
      if (this.registrantsLoading()) return;
      this.host.nativeElement.querySelector<HTMLButtonElement>('[data-testid="add-registrant-toggle"]')?.focus();
      this.pendingSelfFocusContext.set(null);
    });
  }

  // === Public Methods ===
  public refresh(): void {
    this.refresh$.next(true);
  }

  public toggleMembersCollapsed(): void {
    this.membersCollapsed.update((collapsed) => !collapsed);
  }

  public toggleGuestsCollapsed(): void {
    this.guestsCollapsed.update((collapsed) => !collapsed);
  }

  public toggleAddForm(): void {
    const isShowing = this.showAddForm();
    this.showAddForm.set(!isShowing);
    if (isShowing) {
      this.addRegistrantForm.reset();
      this.inviteScopeForm.reset();
      this.stagedGuests.set([]);
    }
  }

  public onAddRegistrant(): void {
    if (this.submitting()) return;
    if (this.addRegistrantForm.valid) {
      const formValue = this.addRegistrantForm.value;
      const occurrenceId = this.inviteScopeForm.value.scope === 'occurrence' ? occurrenceIdToSeconds(this.scopeOccurrence()?.occurrence_id) : null;
      this.submitGuest(formValue, occurrenceId);
    } else {
      markFormControlsAsTouched(this.addRegistrantForm);
    }
  }

  public onUserSelectedFromSearch(): void {
    if (this.addRegistrantForm.valid) {
      const id = crypto.randomUUID();
      this.stagedGuests.update((list) => [...list, { id, data: this.addRegistrantForm.value as Record<string, unknown> }]);
      this.addRegistrantForm.reset();
    }
  }

  public onConfirmStagedGuest(id: string): void {
    const entry = this.stagedGuests().find((g) => g.id === id);
    if (!entry || this.submittingGuestIds().has(id)) return;
    const occurrenceId = this.inviteScopeForm.value.scope === 'occurrence' ? occurrenceIdToSeconds(this.scopeOccurrence()?.occurrence_id) : null;
    this.submitGuest(entry.data, occurrenceId, id);
  }

  public onDismissStagedGuest(id: string): void {
    this.stagedGuests.update((list) => list.filter((g) => g.id !== id));
  }

  /**
   * Saves the signed-in user to the meeting as a regular guest, with their profile details.
   * @description Saved straight away like every add from this drawer, to the dates the "Invite to"
   * choice names (every occurrence unless the open add form says otherwise). The row joins the list
   * at once even when the parent owns it, so the button cannot offer a second invite while that list
   * reloads; once the button is gone, focus moves to the Add Guest toggle beside it.
   */
  public onAddSelf(): void {
    const self = this.selfGuest();
    if (!self || !this.canAddSelf() || this.selfSubmitting()) return;

    const occurrenceId = this.inviteScopeForm.value.scope === 'occurrence' ? occurrenceIdToSeconds(this.scopeOccurrence()?.occurrence_id) : null;
    const focusContext = this.selfFocusContextKey();
    this.submitGuest(toMeetingSelfGuestRegistrant(self), occurrenceId, this.selfSubmitId, () => {
      if (!this.destroyRef.destroyed) this.pendingSelfFocusContext.set(focusContext);
    });
  }

  public onRequestRemoveGuest(registrant: MeetingRegistrant): void {
    if (!this.canRemoveGuest(registrant)) return;
    const label = [registrant.first_name, registrant.last_name].filter(Boolean).join(' ') || registrant.email || 'this guest';
    this.confirmationService.confirm({
      header: 'Remove guest',
      message: `Are you sure you want to remove ${label} from this meeting?`,
      icon: 'fa-light fa-triangle-exclamation',
      acceptLabel: 'Remove',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.deleteGuest(registrant),
    });
  }

  public onRequestResendInvite(registrant: MeetingRegistrant): void {
    this.inviteResend.confirmAndResend(this.confirmationService, this.meeting().id, registrant);
  }

  /** Saves a Meeting Host change for one guest straight away; there is no wider form to submit. */
  public onToggleHost(registrant: MeetingRegistrant): void {
    const uid = registrant.uid;
    if (!uid || uid.startsWith('optimistic-') || this.hostUpdatingUids().has(uid)) return;

    const host = !registrant.host;
    const label = [registrant.first_name, registrant.last_name].filter(Boolean).join(' ') || registrant.email || 'The guest';
    const setUpdating = (updating: boolean): void =>
      this.hostUpdatingUids.update((uids) => {
        const next = new Set(uids);
        if (updating) {
          next.add(uid);
        } else {
          next.delete(uid);
        }
        return next;
      });

    setUpdating(true);
    this.meetingService
      .updateMeetingRegistrants(this.meeting().id, [{ uid, changes: this.meetingService.getChangedFields({ ...registrant, host, state: 'modified' }) }])
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          setUpdating(false);
          if (response.summary.successful > 0) {
            this.hostOverrides.update((map) => new Map(map).set(uid, host));
            this.messageService.add({ severity: 'success', summary: 'Success', detail: `${label} is ${host ? 'now' : 'no longer'} a meeting host` });
            // Ask whoever owns the list to reload it, so views built from it (the join page's "Organized by" chip) catch up.
            if (this.externallyManaged()) {
              this.refreshRequested.emit(0);
            } else {
              this.refresh$.next(true);
            }
          } else {
            this.messageService.add({ severity: 'error', summary: 'Error', detail: response.failures[0]?.error?.message || 'Failed to update host' });
          }
        },
        error: () => {
          setUpdating(false);
          this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to update host. Please try again.' });
        },
      });
  }

  // === Protected Methods (template helpers) ===
  protected toggleGuestSelection(uid: string, selected: boolean): void {
    this.selectedGuestUids.update((uids) => {
      const next = new Set(uids);
      if (selected) {
        next.add(uid);
      } else {
        next.delete(uid);
      }
      return next;
    });
  }

  protected toggleAllGuests(selected: boolean): void {
    this.selectedGuestUids.set(selected ? new Set(this.selectableGuestUids()) : new Set());
  }

  protected clearGuestSelection(): void {
    if (this.selectedGuestUids().size) this.selectedGuestUids.set(new Set());
  }

  /** Opens the composer for the picked guests, or for everyone when `selectedOnly` is false. */
  protected openMessageGuests(selectedOnly: boolean): void {
    this.drawerGuestUids.set(selectedOnly ? [...this.selectedGuestUids()] : []);
    this.messageDrawerVisible.set(true);
  }

  /** Opens the bulk resend for the picked guests, or for all guests when `selectedOnly` is false. */
  protected openResendInvites(selectedOnly: boolean): void {
    this.drawerGuestUids.set(selectedOnly ? [...this.selectedGuestUids()] : []);
    this.resendDialogVisible.set(true);
  }

  protected statusLabelClass(status: RegistrantAttendanceStatus): string {
    return this.statusLabelClasses[status];
  }
  // Per-row action availability; shared by the desktop buttons and the mobile overflow menu so the two never drift.
  protected canResendInvite(registrant: MeetingRegistrant): boolean {
    return !this.pastMeeting() && this.showAddRegistrant() && this.inviteResend.canResend(registrant);
  }
  protected canToggleHost(registrant: MeetingRegistrant): boolean {
    return (
      !this.pastMeeting() &&
      this.showAddRegistrant() &&
      !this.unconfirmedGuestUids().has(registrant.uid) &&
      this.guestRoles().get(registrant.uid) !== 'organizer'
    );
  }
  protected canRemoveGuest(registrant: MeetingRegistrant): boolean {
    return (
      !this.pastMeeting() &&
      this.showAddRegistrant() &&
      registrant.type !== 'committee' &&
      !!registrant.uid?.trim() &&
      !registrant.uid.startsWith('optimistic-')
    );
  }
  protected hasRowActions(registrant: MeetingRegistrant): boolean {
    return this.canResendInvite(registrant) || this.canToggleHost(registrant) || this.canRemoveGuest(registrant);
  }

  // Mobile overflow menu: same actions, handlers and disabled rules as the desktop buttons.
  protected toggleRowActionMenu(event: Event, registrant: MeetingRegistrant, menu: MenuComponent): void {
    event.stopPropagation();
    const sameRow = this.rowActionMenuUid === registrant.uid;
    this.rowActionMenuUid = registrant.uid;
    if (sameRow) {
      this.rowActionMenuItems = this.buildRowActionMenuItems(registrant);
      menu.toggle(event);
      return;
    }
    // Another row's trigger: close the open menu first so the new row's items never swap in under it.
    menu.hide();
    this.rowActionMenuItems = this.buildRowActionMenuItems(registrant);
    menu.show(event);
  }
  protected buildRowActionMenuItems(registrant: MeetingRegistrant): MenuItem[] {
    const items: MenuItem[] = [];
    if (this.canResendInvite(registrant)) {
      items.push({
        label: 'Resend invite',
        icon: 'fa-light fa-paper-plane',
        disabled: this.inviteResend.isResending(registrant.uid),
        command: () => this.onRequestResendInvite(registrant),
      });
    }
    if (this.canToggleHost(registrant)) {
      items.push({
        label: registrant.host ? 'Remove host' : 'Make host',
        icon: 'fa-light fa-user-shield',
        disabled: this.hostUpdatingUids().has(registrant.uid),
        command: () => this.onToggleHost(registrant),
      });
    }
    if (this.canRemoveGuest(registrant)) {
      items.push({
        label: 'Remove',
        icon: 'fa-light fa-trash-can',
        disabled: this.deleting(),
        styleClass: 'text-red-600',
        command: () => this.onRequestRemoveGuest(registrant),
      });
    }
    return items;
  }

  protected isGuestSubmitting(id: string): boolean {
    return this.submittingGuestIds().has(id);
  }
  protected stagedGuestDisplayName(data: Record<string, unknown>): string {
    return [data['first_name'], data['last_name']].filter(Boolean).join(' ') || String(data['email'] ?? '');
  }
  protected stagedGuestInitials(data: Record<string, unknown>): string {
    return avatarInitials(data['first_name'] as string, data['last_name'] as string, data['email'] as string);
  }
  protected stagedGuestSecondaryLine(data: Record<string, unknown>): string {
    return [data['email'], data['org_name']].filter(Boolean).join(' · ');
  }

  private submitGuest(
    formValue: Record<string, unknown>,
    occurrenceId: string | null,
    stagedGuestId?: string,
    onAdded?: (added: MeetingRegistrant) => void
  ): void {
    const addsSelf = this.isSelfRegistrant(formValue as unknown as MeetingRegistrant);
    if (addsSelf && this.selfInvite.isPending(this.meeting().id)) return;
    if (stagedGuestId) {
      this.submittingGuestIds.update((ids) => new Set([...ids, stagedGuestId]));
    } else {
      if (this.submitting()) return;
      this.submitting.set(true);
    }
    const meetingId = this.meeting().id;
    const contextKey = this.registrantContextKey();
    const createData = {
      ...this.meetingService.stripMetadata(meetingId, formValue as unknown as MeetingRegistrantWithState),
      ...(occurrenceId ? { occurrence_id: occurrenceId } : {}),
    };

    const request = () => this.meetingService.addMeetingRegistrants(meetingId, [createData]);
    defer(() => (addsSelf ? this.selfInvite.withPendingInvite$(meetingId, request) : request()))
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          if (stagedGuestId) {
            this.submittingGuestIds.update((ids) => {
              const next = new Set(ids);
              next.delete(stagedGuestId);
              return next;
            });
          } else {
            this.submitting.set(false);
          }
          // Keep the write alive, but do not update a destroyed or repurposed drawer.
          if (this.destroyRef.destroyed || this.registrantContextKey() !== contextKey) return;
          if (response.summary.successful > 0) {
            this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Guest added successfully' });
            if (stagedGuestId) {
              this.stagedGuests.update((list) => list.filter((g) => g.id !== stagedGuestId));
            } else {
              this.addRegistrantForm.reset();
            }
            // Use the real UID from the API response so immediate removal calls the backend correctly.
            // Retain submitted identity when the write response omits fields; returned fields win.
            const returned: Partial<MeetingRegistrant> = response.successes[0] ?? {};
            const optimistic: MeetingRegistrant = {
              meeting_id: meetingId,
              email: (formValue['email'] as string) ?? '',
              first_name: (formValue['first_name'] as string) ?? '',
              last_name: (formValue['last_name'] as string) ?? '',
              host: (formValue['host'] as boolean) ?? false,
              job_title: (formValue['job_title'] as string) || null,
              org_name: (formValue['org_name'] as string) || null,
              linkedin_profile: (formValue['linkedin_profile'] as string) || null,
              occurrence_id: occurrenceId,
              org_is_member: false,
              org_is_project_member: false,
              avatar_url: (formValue['avatar_url'] as string) || null,
              username: (formValue['username'] as string) || null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              type: 'direct',
              invite_accepted: null,
              attended: null,
              ...returned,
              uid: returned.uid?.trim() || `optimistic-${crypto.randomUUID()}`,
            };
            const addsSelf = this.isSelfRegistrant(optimistic);
            // A confirmed self-invite supersedes a prior removal, including normal Add Guest submissions.
            if (addsSelf) this.meetingService.clearRemovedRegistration(meetingId);
            if (this.externallyManaged()) {
              if (addsSelf) this.optimisticRegistrants.update((list) => [...list, optimistic]);
              this.refreshRequested.emit(response.summary.successful);
            } else {
              const meeting = this.meeting();
              const baseCount = (resolveMeetingBaseCount(meeting) ?? this.internalRegistrants().length) + this.confirmedCountAdjustment();
              const nextAdditionalCount = this.additionalRegistrantsCount() + response.summary.successful;
              this.optimisticRegistrants.update((list) => [...list, optimistic]);
              this.additionalRegistrantsCount.set(nextAdditionalCount);
              this.registrantsCountChange.emit(nextAdditionalCount);
              this.totalCountChange.emit(baseCount + nextAdditionalCount);
              this.reloadAfterSave();
            }
            if (addsSelf) this.selfAdded.emit(optimistic);
            onAdded?.(optimistic);
          } else {
            this.messageService.add({
              severity: 'error',
              summary: 'Error',
              detail: response.failures[0]?.error?.message || 'Failed to add guest',
            });
          }
        },
        error: () => {
          if (stagedGuestId) {
            this.submittingGuestIds.update((ids) => {
              const next = new Set(ids);
              next.delete(stagedGuestId);
              return next;
            });
          } else {
            this.submitting.set(false);
          }
          this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to add guest. Please try again.' });
        },
      });
  }

  private deleteGuest(registrant: MeetingRegistrant): void {
    if (this.deleting()) return;
    const uid = registrant.uid;
    if (!uid || uid.startsWith('optimistic-')) {
      this.optimisticRegistrants.update((list) => list.filter((r) => r.uid !== uid));
      return;
    }
    const meetingId = this.meeting().id;
    const contextKey = this.registrantContextKey();
    const removesSelf = this.isSelfRegistrant(registrant);
    // The loaded list holds one date's guests, so the viewer's registrations for other dates come from the complete roster. It is
    // read first: a failed read removes nothing, rather than reporting the viewer as removed from the whole meeting (#7450).
    const completeRoster$ =
      removesSelf && (this.meeting() as Meeting).recurrence
        ? this.meetingService.getMeetingRegistrants(meetingId, false, undefined, true).pipe(take(1))
        : of<MeetingRegistrant[]>([]);
    this.deleting.set(true);
    completeRoster$
      .pipe(
        switchMap((completeRoster) => this.meetingService.deleteMeetingRegistrants(meetingId, [uid]).pipe(map((response) => ({ response, completeRoster })))),
        take(1)
      )
      .subscribe({
        next: ({ response, completeRoster }) => {
          this.deleting.set(false);
          if (this.destroyRef.destroyed || this.registrantContextKey() !== contextKey) return;
          if (response.summary.successful > 0) {
            this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Guest removed successfully' });
            // Remove the guest from both signals immediately so the UI updates without
            // waiting for the async refetch (works for both managed and self-managed modes).
            this.deletedRegistrantUids.update((uids) => new Set([...uids, uid]));
            this.optimisticRegistrants.update((list) => list.filter((r) => r.uid !== uid));
            if (removesSelf) {
              // The complete roster can still list rows removed a moment ago, and miss adds that are not indexed yet.
              const removed = new Set([...this.deletedRegistrantUids(), ...this.confirmedRemovedRegistrantIds()]);
              const { list, pending } = this.roster();
              const remaining = [...list, ...pending, ...completeRoster]
                .filter((row) => !removed.has(row.uid) && this.isSelfRegistrant(row))
                .map((row) => row.uid);
              this.selfRemoved.emit({ meeting_id: meetingId, removed_registrant_ids: [uid], remaining_registrant_ids: [...new Set(remaining)] });
            }
            if (this.externallyManaged()) {
              this.refreshRequested.emit(-response.summary.successful);
            } else {
              const meeting = this.meeting();
              const baseCount = (resolveMeetingBaseCount(meeting) ?? this.internalRegistrants().length) + this.confirmedCountAdjustment();
              // Capture the current total before decrementing additionalRegistrantsCount so we subtract
              // response.summary.successful exactly once from the emitted total, not twice.
              const currentTotal = baseCount + this.additionalRegistrantsCount();
              const nextAdditionalCount = this.additionalRegistrantsCount() - response.summary.successful;
              this.additionalRegistrantsCount.set(nextAdditionalCount);
              this.registrantsCountChange.emit(nextAdditionalCount);
              this.totalCountChange.emit(Math.max(0, currentTotal - response.summary.successful));
              this.reloadAfterSave();
            }
          } else {
            this.messageService.add({ severity: 'error', summary: 'Error', detail: response.failures[0]?.error?.message || 'Failed to remove guest' });
          }
        },
        error: () => {
          this.deleting.set(false);
          this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to remove guest. Please try again.' });
        },
      });
  }

  /** Loads the list again after a guest was added or removed, and notes when the card cannot see the change yet. */
  private reloadAfterSave(): void {
    if (!this.visible()) this.savedWhileClosed.set(true);
    if (this.meeting().recurrence && !this.listShareable()) this.unsharedSave = true;
    this.refresh$.next(true);
  }

  private emitUnlistedGuestChanges(): void {
    if (!this.unsharedSave) return;
    this.unsharedSave = false;
    const removed = this.deletedRegistrantUids();
    this.unlistedGuestChanges.emit({
      added: this.optimisticRegistrants().filter((row) => !removed.has(row.uid)),
      removed_registrant_ids: [...removed],
    });
  }

  private initRegistrantsList(): Signal<MeetingRegistrant[]> {
    return toSignal(
      toObservable(this.myMeetingRegistrants).pipe(
        takeUntilDestroyed(),
        switchMap((useMyEndpoint) =>
          this.refresh$.pipe(
            // Skip when externally-managed (parent supplies the list) or when the meeting is past
            // (handled by initPastMeetingParticipantsList).
            filter((refresh) => refresh && !this.pastMeeting() && !this.externallyManaged()),
            switchMap(() => {
              this.internalLoading.set(true);
              this.internalLoadFailed.set(false);
              // List the guests of the occurrence the host shows (#7450), and resolve RSVPs against it, so a
              // per-occurrence `single` RSVP doesn't shadow the series-wide `all` RSVP on
              // unrelated occurrences. Falls back to the current or next occurrence when the host shows none,
              // and to the newest RSVP for non-recurring meetings. See LFXV2-2864.
              const meeting = this.meeting() as Meeting;
              const listKey = this.selfFocusContextKey();
              const occurrenceId = this.listedOccurrenceId();
              // Use access-controlled endpoint for meeting join page, regular endpoint for organizer views.
              // The organizer branch asks for committee enrichment because the group filter compares
              // `registrant.committee_uid` against `meeting.committees[].uid` (v2) — unenriched, the field
              // still holds the upstream v1 SFID and no option would ever match. The `/my` endpoint
              // enriches unconditionally, so it needs no flag.
              const includeRsvp = this.inviteResponsesEnabled();
              const allDatesOnly = includeRsvp && !!meeting.recurrence && !occurrenceId;
              const registrantsObservable = useMyEndpoint
                ? this.meetingService.getMyMeetingRegistrants(meeting.id, includeRsvp, occurrenceId, false, allDatesOnly)
                : this.meetingService.getMeetingRegistrants(meeting.id, includeRsvp, occurrenceId, this.showAddRegistrant(), undefined, true, allDatesOnly);

              return registrantsObservable.pipe(
                tap(() => {
                  this.loadedListKey.set(this.visible() ? listKey : null);
                  const forShownDate = listKey === this.selfFocusContextKey();
                  this.shownDateLoaded.set(forShownDate);
                  // The closed panel's card moved to another date, so this list cannot be shared: pass the save on by itself.
                  if (!forShownDate) this.emitUnlistedGuestChanges();
                  // The panel closed after the save, so the card still needs this list.
                  else if (this.unsharedSave && !this.visible()) this.savedWhileClosed.set(true);
                  this.unsharedSave = false;
                }),
                catchError(() => {
                  this.internalLoadFailed.set(true);
                  this.shownDateLoaded.set(false);
                  this.loadedListKey.set(null);
                  this.emitUnlistedGuestChanges();
                  return of([]);
                }),
                map((registrants) => registrants.sort((a, b) => compareMeetingPeopleByHostThenName(a, b)) as MeetingRegistrant[]),
                finalize(() => this.internalLoading.set(false))
              );
            })
          )
        )
      ),
      { initialValue: [] }
    );
  }

  private initPastMeetingParticipantsList(): Signal<EnrichedPastMeetingParticipant[]> {
    return toSignal(
      this.refresh$.pipe(
        takeUntilDestroyed(),
        filter((refresh) => refresh && this.pastMeeting()),
        switchMap(() => {
          this.internalLoading.set(true);
          const meeting = this.meeting();
          // Past participants carry no committee association — enrich them by joining the
          // meeting's committee members on email so the group filter has something to match.
          const committeeUids = ((meeting as Meeting).committees || []).map((committee) => committee.uid).filter(Boolean);
          const committeeMembers$ = committeeUids.length
            ? combineLatest(
                committeeUids.map((uid) => this.committeeService.getCommitteeMembers(uid).pipe(catchError(() => of([] as CommitteeMember[]))))
              ).pipe(map((memberLists) => memberLists.flat()))
            : of([] as CommitteeMember[]);

          return combineLatest([
            // Use the canonical occurrence resource id — project/foundation past cards can carry a
            // distinct meeting.id, which would otherwise fail-soft to [] (empty organizer set).
            this.meetingService.getPastMeetingParticipants(getPastMeetingResourceId(meeting)).pipe(
              tap((rawParticipants) => {
                this.totalCountChange.emit(rawParticipants.length);
              }),
              catchError(() => of([] as PastMeetingParticipant[]))
            ),
            committeeMembers$,
          ]).pipe(
            map(([participants, committeeMembers]) => {
              // A participant can sit on multiple committees, so group all member records by
              // email rather than keeping a single last-wins entry. committeeMembers is already
              // ordered by the meeting's committee order, so the first record is the primary one.
              const membersByEmail = new Map<string, CommitteeMember[]>();
              for (const member of committeeMembers) {
                const key = member.email?.trim().toLowerCase();
                if (!key) continue;
                const existing = membersByEmail.get(key);
                if (existing) {
                  existing.push(member);
                } else {
                  membersByEmail.set(key, [member]);
                }
              }
              return participants
                .map((participant) => {
                  const members = membersByEmail.get(participant.email?.trim().toLowerCase()) ?? [];
                  const primary = members[0];
                  const enriched: EnrichedPastMeetingParticipant = {
                    ...participant,
                    committee_uids: members.map((member) => member.committee_uid).filter(Boolean),
                    committee_name: primary?.committee_name ?? null,
                    committee_role: primary?.role?.name ?? null,
                    committee_voting_status: primary?.voting?.status ?? null,
                    committee_category: primary?.committee_category ?? null,
                  };
                  return enriched;
                })
                .sort((a, b) => compareMeetingPeopleByHostThenName(a, b));
            }),
            finalize(() => this.internalLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  /** Falls back to the email, then `guest`, for a registrant with no name. */
  private initHostToggleLabels(): Signal<Map<string, string>> {
    return computed(
      () =>
        new Map(
          this.registrants().map((registrant) => {
            const name = [registrant.first_name, registrant.last_name].filter(Boolean).join(' ') || registrant.email || 'guest';
            return [registrant.uid, registrant.host ? `Remove ${name} as meeting host` : `Make ${name} a meeting host`] as const;
          })
        )
    );
  }

  private initRoster(): Signal<{ list: MeetingRegistrant[]; pending: MeetingRegistrant[] }> {
    return computed(() => {
      const deletedUids = new Set([...this.deletedRegistrantUids(), ...this.confirmedRemovedRegistrantIds()]);
      let list: MeetingRegistrant[];
      if (this.externallyManaged()) {
        const seed = this.initialRegistrants() ?? [];
        list = [...seed].filter((r) => !deletedUids.has(r.uid)).sort((a, b) => compareMeetingPeopleByHostThenName(a, b)) as MeetingRegistrant[];
      } else {
        list = this.internalRegistrants().filter((r) => !deletedUids.has(r.uid));
      }
      const self = this.selfGuest();
      if (self && this.meetingService.removedRegistrationMeetingIds().has(this.meeting().id)) {
        list = list.filter((row) => !isMeetingSelfGuestListed(self, [row]));
      }
      // Real UIDs match exactly; UID-less hints reconcile only to the same email and invitation scope.
      const optimistic = this.optimisticRegistrants().filter((row) => !deletedUids.has(row.uid));
      const confirmed = this.unacknowledgedConfirmedRegistrants().filter((row) => !deletedUids.has(row.uid));
      return { list, pending: filterUnindexedMeetingRegistrants([...optimistic, ...filterUnindexedMeetingRegistrants(confirmed, optimistic)], list) };
    });
  }

  private initRegistrants(): Signal<MeetingRegistrant[]> {
    return computed(() => {
      const { list, pending: allPending } = this.roster();
      // An add to another date waits for that date (#7450).
      const occurrenceId = this.listedOccurrenceId();
      const pending = allPending.filter((row) => isMeetingMessageGuestOfOccurrence(row, occurrenceId));
      const merged = pending.length ? ([...pending, ...list].sort((a, b) => compareMeetingPeopleByHostThenName(a, b)) as MeetingRegistrant[]) : list;

      const overrides = this.hostOverrides();
      if (!overrides.size) {
        return merged;
      }

      return merged
        .map((r) => (overrides.has(r.uid) ? { ...r, host: overrides.get(r.uid) as boolean } : r))
        .sort((a, b) => compareMeetingPeopleByHostThenName(a, b)) as MeetingRegistrant[];
    });
  }

  /** Counts the merged roster, so saved adds and removals show at once. Null for a closed, past or parent-supplied list. */
  private initListedGuestCount(): Signal<number | null> {
    return computed(() => {
      if (!this.visible() || this.pastMeeting() || this.externallyManaged()) return null;
      return this.loadedListKey() === this.selfFocusContextKey() ? this.registrants().length : null;
    });
  }

  private initGroupFilterOptions() {
    return computed(() => {
      const meeting = this.meeting();
      const committees = (meeting as Meeting).committees || [];

      const options = [{ label: 'All Groups', value: 'all' }];

      committees.forEach((committee) => {
        if (committee.name) {
          options.push({ label: committee.name, value: committee.uid });
        }
      });

      return options;
    });
  }

  private initHasCommittees() {
    return computed(() => {
      const meeting = this.meeting();
      return ((meeting as Meeting).committees?.length || 0) > 0;
    });
  }

  private initFilteredRegistrants(): Signal<RegistrantWithAttendance[]> {
    return computed(() => {
      const registrants = this.registrants();
      const query = this.searchQuery().toLowerCase().trim();
      const rsvp = this.rsvpFilter();
      const group = this.groupFilter();
      const roleFilter = this.organizerFilter();
      const roles = this.guestRoles();

      return registrants
        .map((registrant) => {
          const options = { inviteResponsesEnabled: this.inviteResponsesEnabled() };
          const attendanceStatus = getRegistrantAttendanceStatus(registrant, options);
          const statusLabel = getRegistrantStatusLabel(registrant, options);
          const needsReconfirmation = statusLabel === 'Needs reconfirmation';
          return {
            ...registrant,
            attendanceStatus,
            statusLabel,
            statusClass: needsReconfirmation ? 'text-amber-600' : this.statusLabelClass(attendanceStatus),
            previousHint: needsReconfirmation ? getPreviousRsvpHint(registrant.previous_rsvp) : '',
            displayName: registrantDisplayName(registrant),
            companyName: getPersonCompanyName(registrant.org_name),
            canResend: this.canResendInvite(registrant),
            canToggleHost: this.canToggleHost(registrant),
            canRemove: this.canRemoveGuest(registrant),
            hasActions: this.hasRowActions(registrant),
          };
        })
        .filter((registrant) => {
          // Search filter
          const matchesSearch =
            !query ||
            registrant.first_name?.toLowerCase().includes(query) ||
            registrant.last_name?.toLowerCase().includes(query) ||
            registrant.email?.toLowerCase().includes(query) ||
            registrant.companyName?.toLowerCase().includes(query);

          // RSVP filter — must match chip rendering via attendanceStatus.
          // Skip when tracking is off: the selector is hidden, but a reused join-page
          // instance can still hold "Accepted" from the previous meeting (GH-1951).
          let matchesRsvp = true;
          if (this.inviteResponsesEnabled() && rsvp !== 'all') {
            const status = registrant.attendanceStatus;
            if (rsvp === 'yes') {
              matchesRsvp = status === 'accepted';
            } else if (rsvp === 'no') {
              matchesRsvp = status === 'declined';
            } else if (rsvp === 'pending') {
              matchesRsvp = status === 'pending' || status === 'maybe';
            }
          }

          // Group (Committee) filter
          const matchesGroup = group === 'all' || registrant.committee_uid === group;

          // Role filter: `host` is hosts who are not organizers, as an organizer is a host already.
          const matchesRole = roleFilter === 'all' || roles.get(registrant.uid) === roleFilter;

          return matchesSearch && matchesRsvp && matchesGroup && matchesRole;
        });
    });
  }

  private initFilteredPastParticipants() {
    return computed(() => {
      const filtered = filterPastMeetingParticipants(this.pastMeetingParticipants(), {
        search: this.searchQuery(),
        attendance: this.attendanceFilter(),
        invitation: this.invitationFilter(),
        group: this.groupFilter(),
      });
      const roleFilter = this.organizerFilter();
      const roles = this.guestRoles();
      return roleFilter === 'all' ? filtered : filtered.filter((participant) => roles.get(participant.uid) === roleFilter);
    });
  }

  /** One quiet lookup per drawer, made only once it is open and can add guests, so closed drawers on a list of cards make none. */
  private initSelfGuest(): Signal<MeetingSelfGuest | null> {
    return toSignal(
      toObservable(computed(() => this.visible() && this.showAddRegistrant() && !this.pastMeeting())).pipe(
        filter(Boolean),
        take(1),
        switchMap(() => this.userService.getMeetingSelfGuest())
      ),
      { initialValue: null }
    );
  }

  /**
   * Whether to offer "Add myself".
   * @description Hidden while the list loads or after its fetch failed, since it may be incomplete, and
   * once the user is on it under a known email or their LFID. Also hidden while the host shows the user
   * as a guest ({@link selfInvited}), since the list can lag a save made outside this drawer. A profile
   * without both names is never offered: the add payload requires them.
   */
  private initCanAddSelf(): Signal<boolean> {
    return computed(() => {
      const self = this.selfGuest();
      if (
        this.selfInvited() ||
        this.selfInvitePending() ||
        (this.selfInvite.isPending(this.meeting().id) && !this.selfSubmitting()) ||
        !self?.first_name ||
        !self.last_name ||
        this.pastMeeting() ||
        !this.showAddRegistrant() ||
        this.registrantsLoading() ||
        (this.externallyManaged() ? this.initialRegistrantsFailed() : this.internalLoadFailed())
      ) {
        return false;
      }

      // Eligibility is meeting-wide, so an add to another date counts too (#7450).
      return !isMeetingSelfGuestListed(self, [...this.registrants(), ...this.roster().pending]);
    });
  }

  private initGuestRoles(): Signal<Map<string, MeetingGuestRole>> {
    return computed(() => {
      const organizerKeys = buildMeetingOrganizerKeys((this.meeting() as Meeting).organizers);
      const people: (MeetingHostCandidate & { uid: string })[] = this.pastMeeting() ? this.pastMeetingParticipants() : this.registrants();

      return new Map(people.map((person) => [person.uid, resolveMeetingGuestRole(person, organizerKeys)] as const));
    });
  }

  /** Identity matching does not choose an invitation address, so known session identity stays usable after a preference lookup fails. */
  private isSelfRegistrant(registrant: Pick<MeetingHostCandidate, 'email' | 'username'>): boolean {
    const self = this.selfGuest();
    if (self && isMeetingSelfGuestListed(self, [registrant])) return true;
    return isMeetingGuestViewer(registrant, {
      email: this.userService.user()?.email ?? null,
      username: this.userService.viewerUsername(),
    });
  }

  /** Real UIDs persist across row copies; a UID-less acknowledgement belongs only to that saved write. */
  private unacknowledgedConfirmedRegistrants(rows = this.confirmedRegistrants()): MeetingRegistrant[] {
    const known = this.acknowledgedConfirmedRegistrants();
    return rows.filter((row) => !known.includes(row) && (!row.uid || row.uid.startsWith('optimistic-') || !known.some((saved) => saved.uid === row.uid)));
  }

  /**
   * Keeps the bulk bar lined up with this list while guests are selected. The bar is fixed to the bottom of the
   * viewport, so it stays in reach and overlays the rows however far the list scrolls.
   */
  private watchBulkBarFrame(): void {
    afterRenderEffect((onCleanup) => {
      if (!this.selectedGuestUids().size || typeof ResizeObserver === 'undefined') return;
      const host = this.host.nativeElement;
      const measure = (): void => {
        const rect = host.getBoundingClientRect();
        this.bulkBarFrame.set({ left: rect.left - this.fixedOriginLeft(host), width: rect.width });
      };
      const observer = new ResizeObserver(measure);
      observer.observe(host);
      window.addEventListener('resize', measure);
      measure();
      onCleanup(() => {
        observer.disconnect();
        window.removeEventListener('resize', measure);
      });
    });
  }

  /**
   * The left edge `position: fixed` is measured from. A transformed ancestor (PrimeNG's drawer) becomes the containing
   * block instead of the viewport, so the bar's offset is taken from it.
   */
  private fixedOriginLeft(host: HTMLElement): number {
    for (let el = host.parentElement; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.transform !== 'none' || style.filter !== 'none' || style.perspective !== 'none' || style.contain.includes('paint')) {
        return el.getBoundingClientRect().left;
      }
    }
    return 0;
  }
}
