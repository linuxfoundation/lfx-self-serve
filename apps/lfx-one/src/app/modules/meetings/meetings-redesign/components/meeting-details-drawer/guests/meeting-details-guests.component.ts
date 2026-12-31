// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  PLATFORM_ID,
  Signal,
  signal,
  TemplateRef,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MEETING_GUEST_EMPTY_FILTERS, MEETING_GUEST_ROLE_LABELS } from '@lfx-one/shared/constants';
import {
  CommitteeMember,
  GuestInviteScope,
  MeetingGuestConfirm,
  MeetingGuestFilterChip,
  MeetingGuestFilterField,
  MeetingGuestFilters,
  MeetingGuestRoleKey,
  MeetingGuestRow,
  MeetingGuestRowActions,
  MeetingGuestsLoad,
  MeetingHostCandidate,
  MeetingOccurrenceOption,
  MeetingRegistrant,
  MeetingRegistrantWithState,
  MeetingRsvp,
  MeetingSelfGuest,
  PastMeetingParticipant,
} from '@lfx-one/shared/interfaces';
import { MeetingMessageDialogData } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import {
  buildMeetingOccurrenceOptions,
  buildParticipantGuestRows,
  buildRegistrantGuestRows,
  filterMeetingGuestRows,
  filterUnindexedMeetingRegistrants,
  getMeetingGuestFilterChips,
  getMeetingGuestFilterFields,
  getMeetingGuestRowActions,
  getOfferedMeetingGuestFilters,
  isBatchRegistrantOperationResponse,
  isMeetingInviteResponsesEnabled,
  isMeetingSelfGuestListed,
  getMeetingMessageEmailKey,
  isSameOccurrenceId,
  isMeetingMessageGuestOfOccurrence,
  occurrenceIdToSeconds,
  resolveMeetingOrganizer,
  resortMeetingGuestRows,
  selectApplicableRsvp,
} from '@lfx-one/shared/utils';
import {
  canMessageMeetingGuests,
  getMeetingInviteResendToast,
  getMeetingMessageDefaultAudience,
  getMeetingMessageErrorDescription,
  getMeetingMessageRowOccurrence,
} from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { CommitteeService } from '@services/committee.service';
import { MeetingSelfInviteService } from '@services/meeting-self-invite.service';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiChipGroupComponent } from '@shared/uikit/chip/chip-group.component';
import { UiChipComponent } from '@shared/uikit/chip/chip.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiRadioGroupComponent } from '@shared/uikit/radio/radio-group.component';
import { UiRadioComponent } from '@shared/uikit/radio/radio.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { extractErrorMessage, extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';
import { catchError, combineLatest, debounceTime, filter, finalize, map, Observable, of, startWith, switchMap, take, tap, throwError } from 'rxjs';

import { MeetingsHomeEditService } from '../../../services/meetings-home-edit.service';
import { MeetingMessageDialogsService } from '../../../services/meeting-message-dialogs.service';
import { MeetingDetailsContext } from '../meeting-details.context';
import { MeetingDetailsSource } from '../meeting-details.source';

/**
 * Guests tab of the meeting details drawer, Participants once the meeting has ended.
 * @description Loads its own list from the drawer context: registrants upcoming, through the viewer-scoped endpoint the meeting
 * page uses for everyone, and past participants when ended. Search and the Filters popover narrow one flat list client-side.
 * Organizers get Resend Invite, Make / Remove Host and Remove on each upcoming registrant row, and on an upcoming, not cancelled date
 * Message Guests and Resend Invites for everyone or for the rows they select (#6840).
 */
@Component({
  selector: 'lfx-meeting-details-guests',
  imports: [
    UiAvatarComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiCheckboxComponent,
    UiChipComponent,
    UiChipGroupComponent,
    UiEmptyStateComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiMenuSeparatorComponent,
    UiModalComponent,
    UiOptionComponent,
    UiRadioGroupComponent,
    UiRadioComponent,
    UiSearchInputComponent,
    UiSelectComponent,
    UiSkeletonComponent,
    UiTooltipDirective,
  ],
  templateUrl: './meeting-details-guests.component.html',
  host: { class: 'flex flex-col gap-1' },
})
export class MeetingDetailsGuestsComponent {
  protected readonly context = inject(MeetingDetailsContext);
  private readonly meetingService = inject(MeetingService);
  private readonly selfInvite = inject(MeetingSelfInviteService);
  private readonly committeeService = inject(CommitteeService);
  private readonly userService = inject(UserService);
  private readonly editService = inject(MeetingsHomeEditService);
  private readonly messageDialogs = inject(MeetingMessageDialogsService);
  private readonly source = inject(MeetingDetailsSource);
  private readonly hostRef = this.source.hostRef;
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly stickSentinel = viewChild<ElementRef<HTMLElement>>('stickSentinel');
  private readonly actionsButton = viewChild<UiButtonComponent>('actionsButton');
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmDialog = viewChild.required<TemplateRef<unknown>>('confirmDialog');
  private readonly selfScopeDialog = viewChild.required<TemplateRef<unknown>>('selfScopeDialog');
  private readonly injector = inject(Injector);

  protected readonly query = signal('');
  protected readonly filters = signal<MeetingGuestFilters>(MEETING_GUEST_EMPTY_FILTERS);
  protected readonly draft = signal<MeetingGuestFilters>(MEETING_GUEST_EMPTY_FILTERS);
  private readonly reload = signal(0);
  /** The toolbar is stuck under the drawer header, so the rows scroll under its fade. */
  protected readonly stuck = signal(false);
  protected readonly resending = signal<ReadonlySet<string>>(new Set());
  /** The meeting a selection bar Resend Invites is running for. */
  private readonly bulkResendingFor = signal<string | null>(null);
  /** Left edge and width of the guest list on screen, so the fixed selection bar centres over the list. */
  protected readonly barFrame = signal<{ left: number; width: number } | null>(null);
  protected readonly hostUpdating = signal<ReadonlySet<string>>(new Set());
  protected readonly deleting = signal(false);
  /** Host changes made here, applied without a refetch until the drawer closes. */
  private readonly hostOverrides = signal<ReadonlyMap<string, boolean>>(new Map());
  private confirmRef: DialogRef<boolean> | null = null;
  private selfScopeRef: DialogRef<GuestInviteScope> | null = null;
  protected readonly selfSubmitting = signal(false);
  protected readonly selfInviteScope = signal<string | null>('occurrence');
  protected readonly selfOccurrenceId = signal<string | null>(null);
  /** Keep successful adds visible while the indexed roster catches up. */
  private readonly addedRegistrants = signal<MeetingRegistrant[]>([]);

  protected readonly ended: Signal<boolean> = computed(() => this.context.state() === 'ended');
  protected readonly canAddGuests: Signal<boolean> = computed(() => this.context.organizer() && !this.ended());
  protected readonly searchLabel: Signal<string> = computed(() => (this.ended() ? 'Search participants' : 'Search guests'));
  /** RSVPs the viewer saved in the drawer, which can be newer than the registrants endpoint. */
  private readonly confirmedRsvps$: Observable<MeetingRsvp[]> = toObservable(this.context.savedRsvps);
  /** The viewer removed themselves here, which the registrants endpoint can still miss while it indexes. */
  private readonly removedSelf$: Observable<boolean> = toObservable(
    computed(() => this.meetingService.removedRegistrationMeetingIds().has(this.context.meeting().id))
  );
  protected readonly load: Signal<MeetingGuestsLoad> = this.initLoad();
  /** The search box, applied 300ms after typing stops as on the meeting page. */
  private readonly searchTerm: Signal<string> = toSignal(toObservable(this.query).pipe(debounceTime(300)), { initialValue: '' });
  protected readonly fields: Signal<MeetingGuestFilterField[]> = computed(() =>
    getMeetingGuestFilterFields(this.ended(), isMeetingInviteResponsesEnabled(this.context.meeting()), this.context.meeting().committees)
  );
  /** Applied filters the popover still offers; a status picked upcoming no longer applies once the meeting ends. */
  private readonly applied: Signal<MeetingGuestFilters> = computed(() => getOfferedMeetingGuestFilters(this.filters(), this.fields()));
  protected readonly chips: Signal<MeetingGuestFilterChip[]> = computed(() => getMeetingGuestFilterChips(this.applied(), this.fields()));
  protected readonly rows: Signal<MeetingGuestRow[]> = computed(() => this.applyChanges(this.load().rows));
  protected readonly rowActions: Signal<ReadonlyMap<string, MeetingGuestRowActions>> = this.initRowActions();
  protected readonly shown: Signal<MeetingGuestRow[]> = computed(() => filterMeetingGuestRows(this.rows(), this.searchTerm(), this.applied()));
  protected readonly filtersLabel: Signal<string> = computed(() => (this.chips().length ? `Filters, ${this.chips().length} applied` : ''));
  protected readonly draftChanged: Signal<boolean> = computed(() => !this.sameFilters(this.draft(), this.applied()));
  protected readonly showReset: Signal<boolean> = computed(() => this.chips().length > 0 || !this.sameFilters(this.draft(), MEETING_GUEST_EMPTY_FILTERS));
  protected readonly selfGuest: Signal<MeetingSelfGuest | null> = this.initSelfGuest();
  protected readonly canAddSelf: Signal<boolean> = this.initCanAddSelf();
  protected readonly selfOccurrenceOptions: Signal<MeetingOccurrenceOption[]> = computed(() =>
    buildMeetingOccurrenceOptions(this.context.meeting(), this.context.shownRow().occurrenceId)
  );
  /** Message Guests, Resend Invites and row selection: an organizer on an upcoming, not cancelled date (#6840). */
  protected readonly canMessage: Signal<boolean> = computed(
    () => this.context.canViewGuests() && canMessageMeetingGuests(this.context.meeting(), this.context.shownRow().occurrence, !this.ended())
  );
  /** Whether the ⋯ guest actions menu has anything in it. */
  protected readonly hasActions: Signal<boolean> = computed(() => this.canAddGuests() || this.canAddSelf() || this.canMessage());
  /**
   * Whether that resend is for the meeting on screen: the drawer reuses this view for another meeting, which must not inherit its
   * spinner and locked bar.
   */
  protected readonly bulkResending: Signal<boolean> = computed(() => this.bulkResendingFor() === this.context.meeting().id);
  /** Picked registrant uids; cleared when the search, the filters, the date or the meeting change (one-time meetings share no date id). */
  protected readonly selected: WritableSignal<ReadonlySet<string>> = linkedSignal<string, ReadonlySet<string>>({
    source: () => `${this.context.meeting().id}|${this.searchTerm()}|${JSON.stringify(this.applied())}|${this.context.shownRow().occurrenceId ?? ''}`,
    computation: () => new Set(),
  });
  /** The date the selection bar's resend addresses, resolved the same way as the dialogs. */
  private readonly messageOccurrenceId: Signal<string | null> = computed(
    () => getMeetingMessageRowOccurrence(this.context.meeting(), this.context.shownRow())?.id || null
  );
  /**
   * Shown rows a checkbox can pick: registrant rows with a uid on that date's roster, the same rule the send applies, so a guest of
   * another date is never picked. Select-all covers all of them, not only the rows on screen.
   */
  protected readonly selectable: Signal<MeetingGuestRow[]> = computed(() => {
    if (!this.canMessage()) return [];
    const occurrenceId = this.messageOccurrenceId();
    return this.shown().filter((row) => !!row.registrant && !!row.uid && isMeetingMessageGuestOfOccurrence(row.registrant, occurrenceId));
  });
  /** The uids a row checkbox is shown for: the same rule as `selectable`, so a guest of another date gets no checkbox. */
  protected readonly selectableUids: Signal<ReadonlySet<string>> = computed(() => new Set(this.selectable().map((row) => row.uid)));
  /** Picked rows still listed. */
  protected readonly selectedUids: Signal<string[]> = computed(() => this.selectable().flatMap((row) => (this.selected().has(row.uid) ? [row.uid] : [])));
  /** Whether a picked guest has an email address: a resend skips guests without one, so with none it would reach nobody. */
  protected readonly selectionReachable: Signal<boolean> = computed(() =>
    this.selectable().some((row) => this.selected().has(row.uid) && !!row.registrant && !!getMeetingMessageEmailKey(row.registrant))
  );
  protected readonly allSelected: Signal<boolean> = computed(() => this.selectable().length > 0 && this.selectedUids().length === this.selectable().length);
  protected readonly someSelected: Signal<boolean> = computed(() => this.selectedUids().length > 0 && !this.allSelected());
  protected readonly canConfirmSelfScope: Signal<boolean> = computed(
    () => this.selfInviteScope() === 'all' || this.selfOccurrenceOptions().some((option) => option.value === this.selfOccurrenceId())
  );

  public constructor() {
    this.watchToolbarStick();
    this.watchBarFrame();
    this.destroyRef.onDestroy(() => {
      this.confirmRef?.close();
      this.selfScopeRef?.close();
    });
  }

  /** Every open of the popover starts from the applied filters, so a closed draft is discarded. */
  protected resetDraft(): void {
    this.draft.set(this.applied());
  }

  protected setDraft(key: keyof MeetingGuestFilters, value: string | null): void {
    this.draft.update((draft) => ({ ...draft, [key]: value || null }));
  }

  protected apply(close: () => void): void {
    this.filters.set(this.draft());
    close();
  }

  protected resetFilters(close?: () => void): void {
    this.filters.set(MEETING_GUEST_EMPTY_FILTERS);
    close?.();
  }

  /** The no-match state's reset clears the search too. */
  protected resetAll(): void {
    this.query.set('');
    this.resetFilters();
  }

  protected clearFilter(key: keyof MeetingGuestFilters): void {
    this.filters.set({ ...this.applied(), [key]: null });
  }

  protected retry(): void {
    this.reload.update((count) => count + 1);
  }

  /** Runs Edit Meeting's checks and scope question over the drawer and opens the editor at its Guests step. */
  protected addGuests(): void {
    this.editService.edit(this.context.shownRow(), 'guests', this.hostRef);
  }

  protected toggleRow(uid: string, checked: boolean): void {
    this.selected.update((uids) => this.withUid(uids, uid, checked));
  }

  protected toggleAll(checked: boolean): void {
    this.selected.set(new Set(checked ? this.selectable().map((row) => row.uid) : []));
  }

  protected clearSelection(): void {
    this.selected.set(new Set());
  }

  /** Opens Message Guests over the drawer, for the picked rows when `fromSelection`, else for everyone. */
  protected messageGuests(fromSelection = false): void {
    this.focusActions();
    this.messageDialogs.openMessage(this.messageDialogData(fromSelection));
  }

  /** Resends the original invitation to the picked rows straight away: picking them was the choice, so no dialog asks again. */
  protected resendSelected(): void {
    const uids = this.selectedUids();
    if (!uids.length || this.bulkResending() || !this.selectionReachable()) return;
    const meetingId = this.context.meeting().id;
    const meetingTitle = this.context.meeting().title;
    const picked = this.selected();
    this.bulkResendingFor.set(meetingId);
    // take(1), not takeUntilDestroyed: the server keeps sending after the drawer closes, so the organizer still gets the outcome.
    this.meetingService
      .resendMeetingInvites(meetingId, { occurrence_id: this.messageOccurrenceId(), audience: getMeetingMessageDefaultAudience(uids) })
      .pipe(
        take(1),
        finalize(() => {
          if (this.bulkResendingFor() === meetingId) this.bulkResendingFor.set(null);
        })
      )
      .subscribe({
        next: (response) => {
          const toast = getMeetingInviteResendToast(response);
          // Once the drawer shows another meeting or has closed, the toast names the meeting it is about.
          const elsewhere = this.destroyRef.destroyed || this.context.meeting().id !== meetingId;
          this.toast.show(elsewhere && meetingTitle ? { ...toast, message: `${meetingTitle}: ${toast.message}` } : toast);
          // Cleared once an invitation went out or may have: a second click on the same picks could invite them twice.
          if (response.sent > 0 || response.uncertain > 0) this.clearSelectionIfUnchanged(meetingId, picked);
        },
        error: (error: unknown) => {
          const http = error instanceof HttpErrorResponse ? error : null;
          this.showError(getMeetingMessageErrorDescription(http?.status ?? 0, extractFieldOrEnvelopeMessage(error, ''), 'resend', http?.error?.code));
        },
      });
  }

  /** Opens Resend Invites over the drawer for everyone; picked rows resend straight from the selection bar. */
  protected resendInvites(): void {
    this.focusActions();
    this.messageDialogs.openResend(this.messageDialogData(false));
  }

  /** Saves immediately for a one-time meeting; recurring meetings ask which dates to invite to. */
  protected addSelf(): void {
    if (!this.canAddSelf() || this.selfSubmitting() || this.selfScopeRef) return;
    if (!this.context.meeting().recurrence) {
      this.saveSelf(null);
      return;
    }

    const shownId = this.context.shownRow().occurrenceId;
    const options = this.selfOccurrenceOptions();
    const selected = options.find((option) => isSameOccurrenceId(option.value, shownId)) ?? options[0];
    this.selfOccurrenceId.set(selected?.value ?? null);
    this.selfInviteScope.set(selected ? 'occurrence' : 'all');
    this.selfScopeRef = this.modal.open<GuestInviteScope>(this.selfScopeDialog());
    this.selfScopeRef.closed.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((scope) => {
      this.selfScopeRef = null;
      if (scope === 'all') this.saveSelf(null);
      else if (scope === 'occurrence' && this.canConfirmSelfScope()) this.saveSelf(this.selfOccurrenceId());
    });
  }

  protected confirmResend(registrant: MeetingRegistrant): void {
    if (this.resending().has(registrant.uid)) return;
    const label = this.registrantLabel(registrant, 'this guest');
    this.confirm(
      { heading: 'Resend invitation', message: `Resend the meeting invitation to ${label}?`, confirmLabel: 'Resend', icon: 'fa-light fa-paper-plane' },
      () => this.resend(registrant, label)
    );
  }

  /** Saves the host flag straight away, no confirmation; the update echoes the stored scope and identity fields. */
  protected toggleHost(registrant: MeetingRegistrant): void {
    const uid = registrant.uid;
    if (this.hostUpdating().has(uid)) return;
    const host = !registrant.host;
    const label = this.registrantLabel(registrant, 'The guest');
    this.hostUpdating.update((uids) => this.withUid(uids, uid, true));
    this.meetingService
      .updateMeetingRegistrants(this.context.meeting().id, [{ uid, changes: this.meetingService.getChangedFields({ ...registrant, host, state: 'modified' }) }])
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          this.hostUpdating.update((uids) => this.withUid(uids, uid, false));
          if (response.summary.successful > 0) {
            this.hostOverrides.update((overrides) => new Map(overrides).set(uid, host));
            this.shareChanges();
            this.showSuccess(`${label} is ${host ? 'now' : 'no longer'} a meeting host`);
            this.context.refreshList();
          } else {
            this.showError(response.failures[0]?.error?.message || 'Failed to update host');
          }
        },
        error: (error: unknown) => {
          this.hostUpdating.update((uids) => this.withUid(uids, uid, false));
          this.showError(this.failureReason(error, 'Failed to update host. Please try again.'));
        },
      });
  }

  protected confirmRemove(registrant: MeetingRegistrant): void {
    if (this.deleting()) return;
    const label = this.registrantLabel(registrant, 'this guest');
    this.confirm(
      {
        heading: 'Remove guest',
        message: `Are you sure you want to remove ${label} from this meeting?`,
        confirmLabel: 'Remove',
        icon: 'fa-light fa-triangle-exclamation',
        danger: true,
      },
      () => this.remove(registrant)
    );
  }

  private initSelfGuest(): Signal<MeetingSelfGuest | null> {
    return toSignal(
      toObservable(this.canAddGuests).pipe(
        filter(Boolean),
        take(1),
        switchMap(() => this.userService.getMeetingSelfGuest())
      ),
      { initialValue: null }
    );
  }

  private initCanAddSelf(): Signal<boolean> {
    return computed(() => {
      const self = this.selfGuest();
      if (!this.canAddGuests() || !this.context.canViewGuests() || this.load().status !== 'ready' || !self?.first_name || !self.last_name) return false;
      // Keep our own loading button visible, but block another entry point's pending self-invite.
      if (!this.selfSubmitting() && this.selfInvite.isPending(this.context.meeting().id)) return false;
      const meetingId = this.context.meeting().id;
      if (!this.selfSubmitting() && !this.meetingService.removedRegistrationMeetingIds().has(meetingId)) {
        // Eligibility is meeting-wide, so an add to one date counts on the others too, where its row is not listed (#7450).
        const removed = this.context.removedRegistrantUids();
        if (this.addedRegistrants().some((registrant) => !removed.has(registrant.uid))) return false;
        if (this.source.selfInviteOf?.(meetingId) !== undefined) return false;
        // The host feed can confirm the invite before this drawer's older roster catches up.
        const hosted = this.source.upcomingRows?.().find((row) => row.meeting.id === meetingId)?.meeting;
        if (hosted?.invited && (hosted.my_registrant_ids ? hosted.my_registrant_ids.length > 0 : true)) return false;
      }
      // A row already marked as the viewer ("You") is the user too, whatever address it lists.
      const rows = this.rows();
      return (
        !rows.some((row) => row.you) &&
        !isMeetingSelfGuestListed(
          self,
          rows.flatMap((row) => (row.registrant ? [row.registrant] : []))
        )
      );
    });
  }

  private initRowActions(): Signal<ReadonlyMap<string, MeetingGuestRowActions>> {
    return computed(() => {
      const organizer = this.context.organizer();
      const ended = this.ended();
      const actions = new Map<string, MeetingGuestRowActions>();
      for (const row of this.rows()) {
        // A successful batch without a returned UID waits for the indexed row before offering writes.
        if (!row.uid) continue;
        const rowActions = getMeetingGuestRowActions(row, organizer, ended);
        if (rowActions) actions.set(row.uid, rowActions);
      }
      return actions;
    });
  }

  private initLoad(): Signal<MeetingGuestsLoad> {
    const loading: MeetingGuestsLoad = { status: 'loading', rows: [] };
    // Keyed on what the load reads, so the fresh detail replacing the row's meeting does not refetch an unchanged list.
    const request = computed(
      () => {
        const meeting = this.context.meeting();
        const parts = {
          meeting,
          canView: this.context.canViewGuests(),
          ended: this.ended(),
          pastId: this.context.pastMeetingId(),
          occurrenceId: this.context.shownRow().occurrenceId,
        };
        const primary = resolveMeetingOrganizer(meeting);
        const key = [
          meeting.id,
          (meeting.organizers ?? []).join(','),
          // The owner or creator is badged as organizer too.
          `${primary?.username ?? ''}:${primary?.email ?? ''}`,
          (meeting.committees ?? []).map((committee) => `${committee.uid}:${committee.name ?? ''}`).join(','),
          isMeetingInviteResponsesEnabled(meeting),
          !!meeting.recurrence,
          parts.canView,
          parts.ended,
          parts.pastId,
          parts.occurrenceId,
          this.reload(),
        ].join('|');
        return { ...parts, key, version: this.context.participantsVersion() };
      },
      { equal: (a, b) => a.key === b.key && a.version === b.version }
    );
    // A participants change reloads the same list in place, keeping the rows, count and hosts until it lands.
    let shownKey: string | null = null;

    return toSignal(
      toObservable(request).pipe(
        switchMap(({ meeting, canView, ended, pastId, occurrenceId: shownOccurrenceId, key }) => {
          const inPlace = key === shownKey;
          shownKey = key;
          if (!inPlace) {
            // The previous date's count and hosts must not linger while this load runs, after it fails, or once hidden.
            this.context.guestCount.set(null);
            this.context.hosts.set([]);
            this.context.listedSelfRegistrantUids.set([]);
          }
          if (!canView) {
            this.context.listedSelfRegistrantUids.set([]);
            return of<MeetingGuestsLoad>({ status: 'ready', rows: [] });
          }
          const viewer = { username: this.userService.viewerUsername(), email: this.userService.user()?.email ?? null };
          let rows$: Observable<MeetingGuestRow[]>;
          if (ended) {
            rows$ = pastId
              ? combineLatest([this.pastParticipants(pastId), this.committeeMembers(meeting.committees)]).pipe(
                  tap(([participants]) => this.shareHosts(participants)),
                  map(([participants, members]) => buildParticipantGuestRows(participants, meeting, viewer, members))
                )
              : of([]);
          } else {
            const rsvpEnabled = isMeetingInviteResponsesEnabled(meeting);
            // The shown date, as the drawer's RSVP section reads it; a series row without one shows answers for all dates.
            const occurrenceId = shownOccurrenceId ?? undefined;
            const allDatesOnly = rsvpEnabled && !!meeting.recurrence && !occurrenceId;
            const registrants$ = this.context.guestRoster(meeting.id, rsvpEnabled, occurrenceId, allDatesOnly);
            rows$ = combineLatest([registrants$, this.confirmedRsvps$, this.removedSelf$]).pipe(
              map(([registrants, confirmed, removedSelf]) => {
                // Acknowledged additions must not return if a later authoritative roster omits them.
                this.addedRegistrants.update((pending) =>
                  filterUnindexedMeetingRegistrants(
                    pending,
                    registrants.filter((registrant) => !this.context.removedRegistrantUids().has(registrant.uid))
                  )
                );
                const rows = buildRegistrantGuestRows(
                  this.withConfirmedRsvps(registrants, confirmed, occurrenceId, allDatesOnly),
                  meeting,
                  viewer,
                  rsvpEnabled
                );
                const selfUids = rows.filter((row) => row.you).map((row) => row.uid);
                this.context.listedSelfRegistrantUids.set(removedSelf ? [] : selfUids);
                if (!removedSelf) return rows;
                // A new registrant uid for the viewer is a re-invite, which lifts the removal and re-emits without it.
                this.meetingService.clearRemovalIfReinvited(meeting.id, selfUids);
                if (this.meetingService.removedRegistrationMeetingIds().has(meeting.id)) {
                  // Remove Myself retires all of our registrations, including successful adds not indexed yet.
                  // Keep their UIDs suppressed after the next self-add clears the meeting-level removal marker.
                  const retired = [...selfUids, ...this.addedRegistrants().map((registrant) => registrant.uid)].filter(Boolean);
                  this.context.removedRegistrantUids.update((uids) => new Set([...uids, ...retired]));
                  this.addedRegistrants.set([]);
                }
                return rows.filter((row) => !row.you);
              })
            );
          }
          return rows$.pipe(
            // The shell shows the total as the tab count, and upcoming hosts join Organized by, both after local changes.
            tap((rows) => this.shareAggregates(this.applyChanges(rows), !ended)),
            map((rows): MeetingGuestsLoad => ({ status: 'ready', rows })),
            catchError((error: unknown) => {
              console.error(`Failed to load guests of meeting ${meeting.id}:`, error);
              return of<MeetingGuestsLoad>({ status: 'error', rows: [] });
            }),
            inPlace ? (source: Observable<MeetingGuestsLoad>) => source : startWith(loading)
          );
        })
      ),
      { initialValue: loading }
    );
  }

  /** Registrants with the viewer's newer saved answers applied, as the drawer's RSVP section does. */
  private withConfirmedRsvps(
    registrants: MeetingRegistrant[],
    confirmed: MeetingRsvp[],
    occurrenceId: string | undefined,
    allDatesOnly: boolean
  ): MeetingRegistrant[] {
    const applicable = confirmed.filter((rsvp) => !allDatesOnly || rsvp.scope === 'all');
    if (!applicable.length) return registrants;
    return registrants.map((registrant) => {
      const own = applicable.filter((rsvp) => rsvp.registrant_id === registrant.uid);
      return own.length ? { ...registrant, rsvp: selectApplicableRsvp(occurrenceId, registrant.rsvp ? [...own, registrant.rsvp] : own) } : registrant;
    });
  }

  /** Participants of an ended date; a past meeting record that doesn't exist yet counts as nobody, as on the meeting page. */
  private pastParticipants(pastId: string): Observable<PastMeetingParticipant[]> {
    return this.meetingService
      .getPastMeetingParticipants(pastId)
      .pipe(catchError((error: unknown) => (error instanceof HttpErrorResponse && error.status === 404 ? of([]) : throwError(() => error))));
  }

  /** Members of the meeting's committees, to group past participants; a failed committee counts as empty. */
  private committeeMembers(committees: { uid: string }[] | undefined): Observable<CommitteeMember[]> {
    const uids = (committees ?? []).map((committee) => committee.uid).filter(Boolean);
    if (!uids.length) return of([]);
    return combineLatest(
      uids.map((uid) =>
        this.committeeService.getCommitteeMembers(uid).pipe(
          catchError((error: unknown) => {
            console.error(`Failed to load members of committee ${uid}:`, error);
            return of<CommitteeMember[]>([]);
          })
        )
      )
    ).pipe(map((lists) => lists.flat()));
  }

  /** The selection bar is fixed to the bottom of the viewport; this keeps it over the list as the drawer or window resizes. */
  private watchBarFrame(): void {
    afterRenderEffect((onCleanup) => {
      if (!this.selectedUids().length || !this.isBrowser || typeof ResizeObserver === 'undefined') return;
      const host = this.host.nativeElement;
      const measure = (): void => {
        const rect = host.getBoundingClientRect();
        this.barFrame.set({ left: rect.left, width: rect.width });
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

  /** Watches a sentinel above the toolbar: once it scrolls above the toolbar's stuck position, the toolbar is stuck. */
  private watchToolbarStick(): void {
    afterRenderEffect((onCleanup) => {
      const sentinel = this.stickSentinel()?.nativeElement;
      if (!sentinel || !this.isBrowser || typeof IntersectionObserver === 'undefined') return;
      // The toolbar sticks 50px under the header (8px gap plus the 42px tabs bar), plus the tabs' top padding on a page.
      const styles = getComputedStyle(this.host.nativeElement);
      const px = (name: string): number => parseFloat(styles.getPropertyValue(name)) || 0;
      const offset = px('--md-head') + px('--md-tabs-pad') + 50;
      const observer = new IntersectionObserver(
        // A hidden tab reports an empty rect, which must not count as stuck.
        ([entry]) =>
          this.stuck.set(!entry.isIntersecting && entry.boundingClientRect.width > 0 && entry.boundingClientRect.top < (entry.rootBounds?.top ?? offset)),
        { rootMargin: `-${offset}px 0px 0px 0px`, threshold: 0 }
      );
      observer.observe(sentinel);
      onCleanup(() => observer.disconnect());
    });
  }

  /** After a local change, the tab count and "Organized by" follow the rows the tab shows. */
  private shareChanges(): void {
    // A response that lands after the date ended must not swap the participants' hosts for registrant ones.
    this.shareAggregates(this.rows(), !this.ended());
  }

  private shareAggregates(rows: MeetingGuestRow[], withHosts: boolean): void {
    this.context.guestCount.set(rows.length);
    if (withHosts) this.context.hosts.set(rows.flatMap((row) => (row.registrant?.host ? [row.registrant] : [])));
    if (withHosts) this.context.listedSelfRegistrantUids.set(rows.filter((row) => row.you && row.uid).map((row) => row.uid));
  }

  /** Host-flagged people join the drawer's "Organized by" line. */
  private shareHosts(people: MeetingHostCandidate[]): void {
    this.context.hosts.set(people.filter((person) => person.host));
  }

  private saveSelf(occurrenceId: string | null): void {
    const self = this.selfGuest();
    if (!self || !this.canAddSelf() || this.selfSubmitting()) return;
    const meetingId = this.context.meeting().id;
    const now = new Date().toISOString();
    const registrant: MeetingRegistrantWithState = {
      uid: '',
      meeting_id: meetingId,
      email: self.email,
      first_name: self.first_name,
      last_name: self.last_name,
      job_title: self.job_title,
      org_name: self.org_name,
      username: self.username,
      avatar_url: self.avatar_url,
      occurrence_id: occurrenceIdToSeconds(occurrenceId),
      host: false,
      type: 'direct',
      state: 'new',
      selfAdded: true,
      org_is_member: false,
      org_is_project_member: false,
      linkedin_profile: null,
      invite_accepted: null,
      attended: null,
      created_at: now,
      updated_at: now,
    };
    const payload = {
      ...this.meetingService.stripMetadata(meetingId, registrant),
      ...(registrant.occurrence_id ? { occurrence_id: registrant.occurrence_id } : {}),
    };
    this.selfSubmitting.set(true);
    this.selfInvite
      .withPendingInvite$(meetingId, () => this.meetingService.addMeetingRegistrants(meetingId, [payload]))
      .pipe(
        take(1),
        finalize(() => this.selfSubmitting.set(false))
      )
      .subscribe({
        next: (response) => {
          if (response.summary.successful > 0) {
            this.meetingService.clearRemovedRegistration(meetingId);
            const uid = response.successes[0]?.uid;
            this.source.markSelfInvited?.(meetingId, uid ? [uid] : []);
          }
          // A confirmed invite outlives its view, but a late reply must not touch a destroyed/new meeting view.
          if (this.destroyRef.destroyed || this.context.meeting().id !== meetingId) return;
          if (response.summary.successful < 1) {
            this.showError(response.failures[0]?.error?.message || 'Failed to add yourself. Please try again.');
            return;
          }
          this.addedRegistrants.update((list) => [...list, { ...registrant, ...response.successes[0] }]);
          this.shareChanges();
          this.showSuccess('You were added to the meeting.');
          this.context.refreshParticipants();
          afterNextRender(() => this.actionsButton()?.focus(), {
            injector: this.injector,
          });
        },
        error: (error: unknown) => {
          if (!this.destroyRef.destroyed && this.context.meeting().id === meetingId) {
            this.showError(this.failureReason(error, 'Failed to add yourself. Please try again.'));
          }
        },
      });
  }

  /** Merge successful adds into the shown date's roster, preferring indexed rows once they arrive; an add to another date waits for it (#7450). */
  private withAddedRegistrants(rows: MeetingGuestRow[]): MeetingGuestRow[] {
    if (this.ended() || this.meetingService.removedRegistrationMeetingIds().has(this.context.meeting().id)) return rows;
    const occurrenceId = this.context.shownRow().occurrenceId;
    const missing = filterUnindexedMeetingRegistrants(
      this.addedRegistrants().filter((registrant) => isMeetingMessageGuestOfOccurrence(registrant, occurrenceId)),
      rows.flatMap((row) => (row.registrant && !this.context.removedRegistrantUids().has(row.uid) ? [row.registrant] : []))
    );
    if (!missing.length) return rows;
    const viewer = { username: this.userService.viewerUsername(), email: this.userService.user()?.email ?? null };
    const meeting = this.context.meeting();
    const allDatesOnly = !!meeting.recurrence && !occurrenceId;
    const confirmed = this.withConfirmedRsvps(missing, this.context.savedRsvps(), occurrenceId ?? undefined, allDatesOnly);
    return resortMeetingGuestRows([...rows, ...buildRegistrantGuestRows(confirmed, meeting, viewer, isMeetingInviteResponsesEnabled(meeting))]);
  }

  /**
   * Focus moves to ⋯ first and the dialog hands it back there when it closes: a menu item goes away with its menu, and the selection
   * bar's Message button goes away with the selection a send clears.
   */
  private focusActions(): void {
    this.actionsButton()?.focus();
  }

  /**
   * Clears the selection a send was made from, only if it is still the current one: a late reply must not clear guests picked since,
   * nor a selection a search, a filter or another date replaced, nor one of another meeting or of a destroyed view.
   */
  private clearSelectionIfUnchanged(meetingId: string, picked: ReadonlySet<string>): void {
    if (!this.destroyRef.destroyed && this.context.meeting().id === meetingId && this.selected() === picked) this.clearSelection();
  }

  private messageDialogData(fromSelection: boolean): MeetingMessageDialogData {
    const meetingId = this.context.meeting().id;
    const picked = this.selected();
    return {
      meeting: this.context.meeting(),
      occurrence: this.context.shownRow().occurrence,
      // The meeting details already show the meeting, so the dialog only draws a divider.
      row: this.context.shownRow(),
      origin: 'drawer',
      selectedRegistrantUids: fromSelection ? this.selectedUids() : [],
      // A send that reached someone ends the selection it was made from.
      onSent: fromSelection ? () => this.clearSelectionIfUnchanged(meetingId, picked) : undefined,
    };
  }

  private sameFilters(a: MeetingGuestFilters, b: MeetingGuestFilters): boolean {
    return (Object.keys(a) as (keyof MeetingGuestFilters)[]).every((key) => a[key] === b[key]);
  }

  private resend(registrant: MeetingRegistrant, label: string): void {
    const uid = registrant.uid;
    if (!this.rowActions().get(uid)?.resend) return;
    this.resending.update((uids) => this.withUid(uids, uid, true));
    this.meetingService
      .resendMeetingInvitation(this.context.meeting().id, uid)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.resending.update((uids) => this.withUid(uids, uid, false));
          this.showSuccess(`Meeting invitation resent to ${label}`);
        },
        error: (error: unknown) => {
          this.resending.update((uids) => this.withUid(uids, uid, false));
          // The BFF error envelope is `{ error: string, code }`.
          const reason: unknown = error instanceof HttpErrorResponse ? error.error?.error : null;
          this.showError(typeof reason === 'string' && reason.trim() ? reason : 'Failed to resend invitation. Please try again.');
        },
      });
  }

  private remove(registrant: MeetingRegistrant): void {
    const uid = registrant.uid;
    // The date can end, or the row go away, while the confirmation is open.
    if (this.deleting() || !this.rowActions().get(uid)?.remove) return;
    this.deleting.set(true);
    this.meetingService
      .deleteMeetingRegistrants(this.context.meeting().id, [uid])
      .pipe(take(1))
      .subscribe({
        next: (response) => {
          this.deleting.set(false);
          if (response.summary.successful > 0) {
            this.context.removedRegistrantUids.update((uids) => this.withUid(uids, uid, true));
            this.shareChanges();
            this.showSuccess(`${this.registrantLabel(registrant, 'The guest')} removed from the meeting`);
            this.context.refreshGuestTotal();
            this.context.refreshList();
          } else {
            this.showError(response.failures[0]?.error?.message || 'Failed to remove guest');
          }
        },
        error: (error: unknown) => {
          this.deleting.set(false);
          this.showError(this.failureReason(error, 'Failed to remove guest. Please try again.'));
        },
      });
  }

  private confirm(data: MeetingGuestConfirm, accept: () => void): void {
    this.confirmRef = this.modal.open<boolean, MeetingGuestConfirm>(this.confirmDialog(), { data, role: 'alertdialog', describedBy: true });
    this.confirmRef.closed.pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef)).subscribe(accept);
  }

  /** Removed rows drop out and host changes re-label and re-sort the rows, all without a refetch. */
  private applyChanges(rows: MeetingGuestRow[]): MeetingGuestRow[] {
    rows = this.withAddedRegistrants(rows);
    const removed = this.context.removedRegistrantUids();
    const overrides = this.hostOverrides();
    if (!removed.size && !overrides.size) return rows;
    let relabeled = false;
    const changed: MeetingGuestRow[] = rows
      .filter((row) => !removed.has(row.uid))
      .map((row) => {
        const host = overrides.get(row.uid);
        if (host === undefined || !row.registrant) return row;
        // Organizer rows never take a host change, so the override only switches host and guest.
        const role: MeetingGuestRoleKey = host ? 'host' : 'guest';
        relabeled = true;
        return { ...row, role, roleLabel: MEETING_GUEST_ROLE_LABELS[role], registrant: { ...row.registrant, host } };
      });
    // Only registrant rows take overrides; participant rows keep their own order.
    return relabeled ? resortMeetingGuestRows(changed) : changed;
  }

  private registrantLabel(registrant: MeetingRegistrant, fallback: string): string {
    return [registrant.first_name, registrant.last_name].filter(Boolean).join(' ') || registrant.email || fallback;
  }

  private showSuccess(message: string): void {
    this.toast.show({ variant: 'dark', message });
  }

  private withUid(uids: ReadonlySet<string>, uid: string, add: boolean): ReadonlySet<string> {
    const next = new Set(uids);
    if (add) next.add(uid);
    else next.delete(uid);
    return next;
  }

  /** A batch where every item failed comes back as a 400 carrying the batch, with the reason on its failure. */
  private failureReason(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse) || !isBatchRegistrantOperationResponse(error.error)) return extractErrorMessage(error, fallback);
    const failure = error.error.failures[0]?.error;
    const upstream = (failure?.details as { statusCode?: unknown } | undefined)?.statusCode;
    // Through the shared reader with the upstream status, so its checks on 5xx, blank, long or multi-line text still apply.
    const status = typeof upstream === 'number' ? upstream : error.status;
    return extractErrorMessage(new HttpErrorResponse({ status, error: { error: failure?.message, code: failure?.code } }), fallback);
  }

  private showError(description: string): void {
    this.toast.show({ variant: 'error', position: 'bottom-center', message: 'Error', description });
  }
}
