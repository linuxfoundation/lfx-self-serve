// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard, ClipboardModule } from '@angular/cdk/clipboard';
import { NgClass, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  input,
  linkedSignal,
  OnInit,
  output,
  runInInjectionContext,
  signal,
  Signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import {
  MeetingDeleteConfirmationComponent,
  MeetingDeleteResult,
} from '@app/modules/meetings/components/meeting-delete-confirmation/meeting-delete-confirmation.component';
import { MeetingDeleteTypeSelectionComponent } from '@app/modules/meetings/components/meeting-delete-type-selection/meeting-delete-type-selection.component';
import { MeetingArtifactActionsComponent } from '@app/modules/meetings/components/meeting-artifact-actions/meeting-artifact-actions.component';
import { MeetingOrganizerComponent } from '@app/modules/meetings/components/meeting-organizer/meeting-organizer.component';
import { HostKeyPopoverComponent } from '@app/modules/meetings/components/host-key-popover/host-key-popover.component';
import { MeetingComposerService } from '@app/modules/meetings/meeting-composer/meeting-composer.service';
import { MeetingInviteeAttendeesComponent } from '@app/modules/meetings/components/meeting-invitee-attendees/meeting-invitee-attendees.component';
import { MeetingRegistrantsDisplayComponent } from '@app/modules/meetings/components/meeting-registrants-display/meeting-registrants-display.component';
import { RsvpButtonGroupComponent } from '@app/modules/meetings/components/rsvp-button-group/rsvp-button-group.component';
import { ButtonComponent } from '@components/button/button.component';
import { ExpandableTextComponent } from '@components/expandable-text/expandable-text.component';
import { MenuComponent } from '@components/menu/menu.component';
import { TagComponent } from '@components/tag/tag.component';
import { environment } from '@environments/environment';
import {
  buildJoinUrlWithParams,
  canJoinMeeting,
  canMessageMeetingGuests,
  COMMITTEE_LABEL,
  resolveMeetingBaseCount,
  DEFAULT_MEETING_TYPE_CONFIG,
  getActiveOccurrences,
  getCurrentOrNextOccurrence,
  getLargestSessionShareUrl,
  getEntityCommands,
  getPastMeetingResourceId,
  getPastMeetingTranscriptUrl,
  getUpcomingMeetingStartTime,
  isPastMeetingSummaryAwaitingApproval,
  GroupLinkState,
  isPastMeetingSummaryVisible,
  Meeting,
  MeetingAttachment,
  MeetingCancelOccurrenceResult,
  MeetingDeleteTypeResult,
  MeetingGroupLink,
  MeetingOccurrence,
  MeetingRegistrant,
  MeetingRsvp,
  MeetingSelfRegistrationRemovalEvent,
  MeetingUnlistedGuestChanges,
  MeetingRecurrence,
  RecurringMeetingEditScopeResult,
  MEETING_TYPE_CONFIGS,
  MeetingHostCandidate,
  PastMeeting,
  PastMeetingArtifactDeletedResult,
  PastMeetingArtifactKind,
  PastMeetingAttachment,
  PastMeetingRecording,
  PastMeetingSummary,
  PastMeetingTranscript,
  resolveOccurrenceRecurrence,
  TagSeverity,
} from '@lfx-one/shared';
import {
  applyAttachmentScopeOverrides,
  applyMeetingAttachmentChanges,
  canScopeAttachmentToOccurrence,
  escapeHtml,
  filterAttachmentsForOccurrence,
  getAttachmentScope,
  getMeetingSelfRemovalMessage,
  isMeetingAttendeeListShared,
  isMeetingInviteResponsesEnabled,
  isMeetingMessageGuestOfOccurrence,
  canReviewPastMeetingSummary,
  isPastMeetingArtifactDeleted,
  isPastMeetingSummaryReadOnly,
  isSameOccurrenceId,
  occurrenceIdToSeconds,
  resolveGuestListOccurrenceId,
  retainConfirmedRsvp,
} from '@lfx-one/shared/utils';
import { TranscriptModalComponent } from '@app/modules/meetings/components/transcript-modal/transcript-modal.component';
import { RecordingModalComponent } from '@components/recording-modal/recording-modal.component';
import { SummaryModalComponent } from '@components/summary-modal/summary-modal.component';
import { LinkifyPipe } from '@pipes/linkify.pipe';
import { MeetingTimePipe } from '@pipes/meeting-time.pipe';
import { RecurrenceSummaryPipe } from '@pipes/recurrence-summary.pipe';
import { MeetingInviteResendService } from '@services/meeting-invite-resend.service';
import { MeetingSelfInviteService } from '@services/meeting-self-invite.service';
import { MeetingSelfRemovalService } from '@services/meeting-self-removal.service';
import { MeetingService } from '@services/meeting.service';
import { PastMeetingArtifactDeleteService } from '@services/past-meeting-artifact-delete.service';
import { PastMeetingArtifactRestoreService } from '@services/past-meeting-artifact-restore.service';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { PastMeetingTranscriptStateService } from '@services/past-meeting-transcript-state.service';
import { AnimateOnScrollModule } from 'primeng/animateonscroll';
import { ConfirmationService, MenuItem, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  Observable,
  of,
  pairwise,
  skip,
  switchMap,
  take,
  tap,
  timer,
} from 'rxjs';

import { CancelOccurrenceConfirmationComponent } from '../../components/cancel-occurrence-confirmation/cancel-occurrence-confirmation.component';
import { AttachmentScopeBadgeComponent } from '../attachment-scope-badge/attachment-scope-badge.component';
import { MeetingMaterialsDrawerComponent } from '../meeting-materials-drawer/meeting-materials-drawer.component';
import { MeetingMessageDrawerComponent } from '../meeting-message-drawer/meeting-message-drawer.component';
import { MeetingResendInvitesDialogComponent } from '../meeting-resend-invites-dialog/meeting-resend-invites-dialog.component';
import { MeetingRsvpDetailsComponent } from '../../components/meeting-rsvp-details/meeting-rsvp-details.component';
import { PublicRegistrationModalComponent } from '../../components/public-registration-modal/public-registration-modal.component';
import { RecurringMeetingEditOptionsComponent } from '../../components/recurring-meeting-edit-options/recurring-meeting-edit-options.component';

@Component({
  selector: 'lfx-meeting-card',
  imports: [
    NgClass,
    NgTemplateOutlet,
    RouterLink,
    ButtonComponent,
    TagComponent,
    MeetingTimePipe,
    RecurrenceSummaryPipe,
    TooltipModule,
    AnimateOnScrollModule,
    ConfirmDialogModule,
    DrawerModule,
    DrawerOverlayDirective,
    ExpandableTextComponent,
    LinkifyPipe,
    ClipboardModule,
    RsvpButtonGroupComponent,
    MeetingRsvpDetailsComponent,
    MeetingRegistrantsDisplayComponent,
    MeetingInviteeAttendeesComponent,
    MeetingMaterialsDrawerComponent,
    MeetingMessageDrawerComponent,
    MeetingResendInvitesDialogComponent,
    MenuComponent,
    AttachmentScopeBadgeComponent,
    MeetingOrganizerComponent,
    HostKeyPopoverComponent,
    MeetingArtifactActionsComponent,
  ],
  providers: [ConfirmationService],
  templateUrl: './meeting-card.component.html',
})
export class MeetingCardComponent implements OnInit {
  private readonly projectService = inject(ProjectService);
  private readonly meetingService = inject(MeetingService);
  private readonly inviteResend = inject(MeetingInviteResendService);
  private readonly selfRemoval = inject(MeetingSelfRemovalService);
  private readonly selfInvite = inject(MeetingSelfInviteService);
  private readonly dialogService = inject(DialogService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly injector = inject(Injector);
  private readonly clipboard = inject(Clipboard);
  private readonly userService = inject(UserService);
  private readonly composer = inject(MeetingComposerService);
  private readonly artifactDelete = inject(PastMeetingArtifactDeleteService);
  private readonly transcriptState = inject(PastMeetingTranscriptStateService);
  private readonly artifactRestore = inject(PastMeetingArtifactRestoreService);

  private readonly destroyRef = inject(DestroyRef);
  private readonly refreshAttachments$ = new BehaviorSubject<void>(undefined);

  public readonly meetingInput = input.required<Meeting | PastMeeting>();
  public readonly occurrenceInput = input<MeetingOccurrence | null>(null);
  public readonly pastMeeting = input<boolean>(false);
  public readonly loading = input<boolean>(false);
  public readonly showBorder = input<boolean>(false);
  // Navigation state for the group links, so the group page returns to the list the card is on. Without it the page defaults to Groups.
  public readonly groupLinkState = input<GroupLinkState | null>(null);
  // The group whose page the card is already on (its own Meetings tab); that group shows as plain text instead of a link to itself.
  public readonly currentGroupUid = input<string>('');
  // The project whose meetings list the card is on. A meeting from another project (a sub-project rolled
  // up into a foundation's list) is labelled with its own project name; empty means no label.
  public readonly contextProjectUid = input<string>('');

  public showRegistrants: WritableSignal<boolean> = signal(false);
  /** Set when the drawer is opened from "Invite people", so it opens on the Add Guest form. */
  public openRegistrantsOnAddForm: WritableSignal<boolean> = signal(false);
  public meeting: WritableSignal<Meeting | PastMeeting> = signal({} as Meeting | PastMeeting);
  public occurrence: WritableSignal<MeetingOccurrence | null> = signal(null);
  public recording: WritableSignal<PastMeetingRecording | null> = signal(null);
  public summary: WritableSignal<PastMeetingSummary | null> = signal(null);
  public transcript: WritableSignal<PastMeetingTranscript | null> = signal(null);
  /** Artifacts the organizer deleted from this card, keyed `kind:pastMeetingResourceId` so a reused card never inherits one. */
  private readonly deletedArtifactKeys: WritableSignal<ReadonlySet<string>> = signal(new Set());
  public additionalRegistrantsCount: WritableSignal<number> = signal(0);
  /** Confirmed card writes are separate from the drawer's own count delta. */
  public readonly confirmedSelfCountDelta = signal(0);
  public readonly confirmedSelfRegistrants = signal<MeetingRegistrant[]>([]);
  public readonly confirmedRemovedRegistrantIds = signal<string[]>([]);
  public readonly selfIdentityPending = signal(false);
  /** The date whose guests a recurring card shows. Its own computed, so a refreshed copy of the same meeting does not count as a change. */
  private readonly drawerRosterKey: Signal<string> = computed(() =>
    !this.pastMeeting() && this.meeting().recurrence
      ? JSON.stringify([this.meeting().id, occurrenceIdToSeconds(resolveGuestListOccurrenceId(this.meeting(), this.occurrence()))])
      : ''
  );
  /**
   * Reuse the drawer's reconciled roster after it has loaded, rather than counting its writes twice.
   * An upcoming recurring meeting has a list per date, so moving the card to another date drops it (#7903).
   */
  public readonly drawerRegistrants: WritableSignal<MeetingRegistrant[] | null> = linkedSignal<string, MeetingRegistrant[] | null>({
    source: this.drawerRosterKey,
    computation: () => null,
  });
  /** Guests the drawer saved but could not list. The summary loads its own list and applies these until that list has them (#7903). */
  private readonly unlistedGuestChanges = signal<MeetingUnlistedGuestChanges | null>(null);
  public readonly summaryReloadRequest = signal(0);
  public readonly overviewConfirmedRegistrants: Signal<MeetingRegistrant[]> = computed(() => {
    const own = this.confirmedSelfRegistrants();
    const ownIds = new Set(own.map((row) => row.uid));
    return [...own, ...(this.unlistedGuestChanges()?.added ?? []).filter((row) => !ownIds.has(row.uid))];
  });
  public readonly overviewRemovedRegistrantIds: Signal<string[]> = computed(() => [
    ...new Set([...this.confirmedRemovedRegistrantIds(), ...(this.unlistedGuestChanges()?.removed_registrant_ids ?? [])]),
  ]);
  public readonly confirmedRsvps = signal<MeetingRsvp[]>([]);
  /**
   * What the registrants drawer counted, or `null` while it has not counted yet.
   * @description `null` and `0` are different answers here, which is why this is not a plain `signal(0)`.
   * `0` is the drawer reporting an empty list; `null` is the drawer not having reported at all, and the
   * header reads it as "use the meeting's own number" ({@link MeetingCardComponent} template) rather
   * than printing a zero over a list it has not seen. The distinction is what a past meeting depends on:
   * its participant list is fetched by the drawer, so between opening the drawer and that fetch landing
   * there is a window where a `0` would be a claim nobody made. It is set back to `null` on
   * {@link refreshMeeting} for the same reason — a reloaded meeting has no drawer answer any more.
   * An upcoming recurring meeting's header ignores this and reads {@link listedGuestCount} instead.
   */
  public drawerGuestCount: WritableSignal<number | null> = signal(null);
  /** Guests listed for the card's date, or `null` while that list is not loaded. Only the registrants drawer writes it (#7844). */
  public readonly listedGuestCount = signal<number | null>(null);
  private readonly optimisticInvited: WritableSignal<boolean> = signal(false);
  // True once the user has removed themselves, so the card does not offer "Remove" again while a refetched
  // `invited` flag is stale (query-service indexing lag). Read from the service so it outlasts this card.
  private readonly optimisticLeft: Signal<boolean> = computed(() => this.meetingService.removedRegistrationMeetingIds().has(this.meeting().id));
  // Host-flagged people surfaced by the registrants drawer, fed to the organizer chip so it
  // resolves the same organizer set the drawer badges (see resolvedHostsChange).
  public drawerHosts: WritableSignal<MeetingHostCandidate[]> = signal<MeetingHostCandidate[]>([]);
  public attachments: Signal<(MeetingAttachment | PastMeetingAttachment)[]> = signal([]);
  public materialsDrawerVisible = signal(false);
  /** Set while the pre-open write-access probe is in flight, so the edit button cannot be double-fired. */
  public checkingEditAccess: WritableSignal<boolean> = signal(false);
  public readonly leavingMeeting: WritableSignal<boolean> = signal(false);
  public readonly addingMyself: WritableSignal<boolean> = signal(false);
  public readonly selfInvitePending = computed(() => this.addingMyself() || this.selfInvite.isPending(this.meeting().id));
  public readonly resendingInvite: Signal<boolean> = computed(() => this.inviteResend.isResendingOwn(this.meeting().id));

  // Computed values for template
  public readonly summaryContent: Signal<string | null> = this.initSummaryContent();
  /**
   * Whether the viewer may review, edit and approve the past meeting's AI summary. Maps to the FGA relation
   * `v1_past_meeting#summary_approver` (organizer or host), so Meeting Hosts qualify without being organizers.
   */
  public readonly canReviewSummary: Signal<boolean> = computed(() => canReviewPastMeetingSummary(this.meeting()));
  public readonly summaryApproved: Signal<boolean> = this.initSummaryApproved();
  public readonly summaryVisible: Signal<boolean> = this.initSummaryVisible();
  public readonly summaryAwaitingApproval: Signal<boolean> = this.initSummaryAwaitingApproval();
  /** The organizer deleted the AI summary: this session, as a fetched tombstone, or per the past meetings feed. */
  public readonly summaryDeleted: Signal<boolean> = computed(
    () =>
      this.deletedArtifactKeys().has(`summary:${this.pastMeetingResourceId()}`) ||
      this.artifactDelete.isDeleted('summary', this.pastMeetingResourceId()) ||
      isPastMeetingArtifactDeleted(this.summary()) ||
      !!(this.meeting() as PastMeeting).ai_summary_deleted
  );
  /** The organizer deleted the recording: this session, as a fetched tombstone, or per the past meetings feed. */
  public readonly recordingDeleted: Signal<boolean> = computed(
    () =>
      !this.artifactDelete.isRestored('recording', this.pastMeetingResourceId()) &&
      (this.deletedArtifactKeys().has(`recording:${this.pastMeetingResourceId()}`) ||
        this.artifactDelete.isDeleted('recording', this.pastMeetingResourceId()) ||
        isPastMeetingArtifactDeleted(this.recording()) ||
        !!(this.meeting() as PastMeeting).recording_deleted)
  );
  /** An organizer's delete of the recording is in flight. */
  public readonly recordingDeleting: Signal<boolean> = computed(() => this.artifactDelete.isDeleting('recording', this.pastMeetingResourceId()));
  /** The recording was restored this session but the search index has not returned its link yet. */
  public readonly recordingLinkPending: Signal<boolean> = computed(
    () => this.artifactDelete.isRestored('recording', this.pastMeetingResourceId()) && this.recordingShareUrl() === null
  );
  /** An organizer's restore of the recording is in flight. */
  public readonly recordingRestoring: Signal<boolean> = computed(() => this.artifactRestore.isRestoring('recording', this.pastMeetingResourceId()));
  /** An organizer's delete of the AI summary is in flight. */
  public readonly summaryDeleting: Signal<boolean> = computed(() => this.artifactDelete.isDeleting('summary', this.pastMeetingResourceId()));
  public readonly hasSummary: Signal<boolean> = this.initHasSummary();
  public readonly recordingShareUrl: Signal<string | null> = this.initRecordingShareUrl();
  public readonly hasRecording: Signal<boolean> = this.initHasRecording();
  public readonly totalResourcesCount: Signal<number> = this.initTotalResourcesCount();
  /** True when materials carry a scope worth showing: an upcoming recurring meeting, where each one is for one date or the whole series. */
  public readonly showAttachmentScopes: Signal<boolean> = computed(() => !this.pastMeeting() && !!this.meeting().recurrence);
  public readonly occurrenceAttachments: Signal<(MeetingAttachment | PastMeetingAttachment)[]> = computed(() =>
    this.attachments().filter((attachment) => getAttachmentScope(attachment as MeetingAttachment) === 'occurrence')
  );
  public readonly seriesAttachments: Signal<(MeetingAttachment | PastMeetingAttachment)[]> = computed(() =>
    this.attachments().filter((attachment) => getAttachmentScope(attachment as MeetingAttachment) === 'series')
  );
  /** The occurrence the materials drawer manages: the one this card shows, for an upcoming recurring meeting. */
  public readonly attachmentOccurrence: Signal<MeetingOccurrence | null> = computed(() => (this.showAttachmentScopes() ? this.occurrence() : null));
  /** False once the shown occurrence is cancelled or already past, where the service would reject a scope. */
  public readonly canScopeToOccurrence: Signal<boolean> = computed(
    () => this.showAttachmentScopes() && canScopeAttachmentToOccurrence(this.meeting() as Meeting, this.occurrence())
  );
  /** Organizers can message the guests of an upcoming meeting whose shown date is not cancelled (#6840). */
  public readonly canMessageGuests: Signal<boolean> = computed(() =>
    canMessageMeetingGuests(this.meeting() as Meeting, this.occurrence(), !this.pastMeeting())
  );
  public readonly messageDrawerVisible: WritableSignal<boolean> = signal(false);
  public readonly resendDialogVisible: WritableSignal<boolean> = signal(false);
  private readonly resendMenu = viewChild<MenuComponent>('resendMenu');
  private resendMenuAnchor: HTMLElement | null = null;
  /** Shown when the viewer can both resend to guests and resend their own invitation. */
  protected readonly resendMenuItems: Signal<MenuItem[]> = computed(() => [
    { label: 'Resend invites', icon: 'fa-light fa-users', command: () => this.resendDialogVisible.set(true) },
    { label: 'Resend your invitation', icon: 'fa-light fa-paper-plane', command: () => this.confirmResendInvite() },
  ]);
  protected readonly upcomingMeeting: Signal<Meeting> = computed(() => this.meeting() as Meeting);
  public readonly enabledFeaturesCount: Signal<number> = this.initEnabledFeaturesCount();
  public readonly meetingTypeBadge: Signal<{
    severity: TagSeverity;
    styleClass: string;
    icon?: string;
    text: string;
  } | null> = this.initMeetingTypeBadge();
  public readonly containerClass: Signal<string> = this.initContainerClass();
  public readonly currentOccurrence: Signal<MeetingOccurrence | null> = this.initCurrentOccurrence();
  public readonly rsvpMeeting: Signal<Meeting> = this.initRsvpMeeting();
  public readonly overviewConfirmedRsvps: Signal<MeetingRsvp[]> = this.initOverviewConfirmedRsvps();
  // Recurrence rule that drives the cadence badge: the displayed occurrence's own override
  // when present (cadence changed at/after it — LFXV2-2112), otherwise the series rule.
  public readonly displayRecurrence: Signal<MeetingRecurrence | null> = computed(() => resolveOccurrenceRecurrence(this.meeting(), this.currentOccurrence()));
  public readonly meetingStartTime: Signal<string | null> = this.initMeetingStartTime();
  public readonly subProjectName: Signal<string | null> = computed(() => {
    const contextUid = this.contextProjectUid();
    const meeting = this.meeting();
    if (!contextUid || !meeting.project_uid || meeting.project_uid === contextUid) return null;
    return meeting.project_name?.trim() || null;
  });
  public readonly meetingDuration: Signal<number> = computed(() => this.occurrence()?.duration || this.meeting().duration);
  public readonly canJoinMeeting: Signal<boolean> = this.initCanJoinMeeting();
  public readonly joinUrl: Signal<string | null>;
  public readonly authenticated: Signal<boolean> = this.userService.authenticated;

  public readonly meetingDetailUrl: Signal<string> = this.initMeetingDetailUrl();
  // The tier-prefixed admin details route (and its flat fallback) both run projectQueryParamGuard,
  // which seeds active project/foundation context from `?project=<slug>` and fails open otherwise
  // (project-query-param.guard.ts:36-37) — without it, Manage-role viewers opening a past meeting
  // from a non-project lens get the right meeting but stale/default surrounding nav context. Only the
  // admin (organizer) branch of meetingDetailUrl needs it.
  public readonly meetingDetailQueryParams: Signal<Record<string, string>> = computed(() => {
    const meeting = this.meetingInput();
    const params: Record<string, string> = {};
    if (this.pastMeeting() && meeting.organizer && meeting.project_slug) {
      params['project'] = meeting.project_slug;
    }
    return params;
  });

  // Computed signals for invited/registration status to ensure reactivity after registration
  public readonly isInvited: Signal<boolean> = computed(() => this.meeting().invited ?? false);
  // True when the user is invited OR has just registered in this session (optimistic, before the
  // meeting refetch settles invited:true). Used to show RSVP options immediately after registration.
  public readonly effectivelyInvited: Signal<boolean> = computed(() => (this.isInvited() && !this.optimisticLeft()) || this.optimisticInvited());
  public readonly inviteResponsesEnabled: Signal<boolean> = computed(() => isMeetingInviteResponsesEnabled(this.meeting()));
  public readonly attendeeListShared: Signal<boolean> = computed(() => isMeetingAttendeeListShared(this.meeting()));
  public readonly isRegisteredAttendee: Signal<boolean> = computed(
    () => this.authenticated() && this.effectivelyInvited() && !this.pastMeeting() && (!this.meeting().organizer || this.hasOwnRegistration())
  );
  public readonly userAttended: Signal<boolean> = computed(() => {
    // Read the input, not the local `meeting` signal: that one is only seeded while it has no id, so a
    // refreshed input for the same card would leave this stale. `user_attended` has no optimistic updates.
    const meeting = this.meetingInput();
    return this.pastMeeting() && 'user_attended' in meeting && meeting.user_attended === true;
  });
  // An organizer's invitation is a registrant row like anyone else's, but organizer access does not depend on it, so
  // an organizer may have none. `my_registrant_ids` is the authoritative list where the feed provides it; otherwise
  // `invited` comes from the registrant lookup. It is read from the input, not the local snapshot, which is only
  // seeded once, so a feed refresh that adds or drops the viewer's registration is picked up.
  private readonly hasOwnRegistration: Signal<boolean> = computed(() => {
    // An acknowledged registration is authoritative while indexed registration IDs are still stale.
    if (this.optimisticInvited()) return true;
    const registrantIds = this.meetingInput().my_registrant_ids;
    return registrantIds ? registrantIds.length > 0 : this.effectivelyInvited();
  });
  // Whoever is shown as registered can remove that registration, so the badge and the action share one rule.
  public readonly canLeaveMeeting: Signal<boolean> = computed(() => this.isRegisteredAttendee());
  // The other half of that toggle, for the organizers who can manage guests. The feed's `invited` flag also reads "not
  // invited" when its registrant lookup failed, so this only decides whether to offer the add; the service confirms the
  // complete roster before posting.
  public readonly canAddMyself: Signal<boolean> = computed(
    () => this.authenticated() && !!this.meeting().organizer && !this.pastMeeting() && !this.isRegisteredAttendee() && !this.leavingMeeting()
  );
  // Resending goes to the viewer's own registrant row, so it needs one that really exists. `isRegisteredAttendee` is not
  // enough for a non-organizer: `invited` is derived from access grants and can be true while the feed's
  // `my_registrant_ids` is `[]` (no active registration), which would offer a resend that 404s. So a supplied list is
  // honored for every viewer, except right after registering here, when the feed has not caught up yet.
  public readonly canResendInvite: Signal<boolean> = computed(() => this.isRegisteredAttendee() && (this.optimisticInvited() || this.hasOwnRegistration()));
  public readonly canRegisterForMeeting: Signal<boolean> = computed(
    () => this.authenticated() && !this.effectivelyInvited() && !this.meeting().restricted && this.meeting().visibility === 'public'
  );
  // Invited organizers see their response controls alongside the guest overview.
  public readonly canRespondAsOrganizer: Signal<boolean> = computed(
    () => !!this.meeting().organizer && this.effectivelyInvited() && !this.pastMeeting() && this.inviteResponsesEnabled()
  );
  public readonly guestCount: Signal<number | null> = this.initGuestCount();

  public readonly meetingTitle: Signal<string> = this.initMeetingTitle();
  public readonly groupLinks: Signal<MeetingGroupLink[]> = this.initGroupLinks();
  public readonly groupQueryParams: Signal<{ project: string } | null> = computed(() => {
    const slug = this.meeting().project_slug;
    return slug ? { project: slug } : null;
  });
  public readonly meetingDescription: Signal<string> = this.initMeetingDescription();
  public readonly hasAiCompanion: Signal<boolean> = this.initHasAiCompanion();
  public readonly hasTranscript: Signal<boolean> = this.initHasTranscript();
  // For past meetings the recording / transcript / AI-summary badges should reflect
  // real availability (content exists), not just that the feature was enabled —
  // otherwise a badge shows while no corresponding content/button does. Upcoming
  // meetings keep the feature-flag meaning ("this meeting will record/transcribe/summarize").
  public readonly showRecordingBadge: Signal<boolean> = computed(() => (this.pastMeeting() ? this.hasRecording() : !!this.meeting().recording_enabled));
  public readonly showTranscriptBadge: Signal<boolean> = computed(() => (this.pastMeeting() ? this.hasTranscript() : !!this.meeting().transcript_enabled));
  public readonly showAiSummaryBadge: Signal<boolean> = computed(() => (this.pastMeeting() ? this.hasSummary() : this.hasAiCompanion()));
  public readonly joinQueryParams: Signal<Record<string, string>> = this.initJoinQueryParams();
  protected readonly pastMeetingResourceId: Signal<string> = computed(() => getPastMeetingResourceId(this.meeting()));

  public readonly meetingDeleted = output<void>();
  public readonly project = this.projectService.project;
  public readonly committeeLabel = COMMITTEE_LABEL;

  public constructor() {
    effect(() => {
      if (!this.meeting()?.id) {
        this.meeting.set(this.meetingInput());
      }
      // Priority: explicit occurrenceInput > current occurrence for upcoming > null for past without input
      if (this.occurrenceInput()) {
        // If explicitly passed an occurrence, always use it
        this.occurrence.set(this.occurrenceInput()!);
      } else if (!this.pastMeeting()) {
        // For upcoming meetings without explicit occurrence, use current occurrence
        this.occurrence.set(this.currentOccurrence());
      } else {
        // For past meetings without occurrence input, set to null
        this.occurrence.set(null);
      }
    });

    // Initialize join URL stream
    const meeting$ = toObservable(this.meetingInput);
    const occurrence$ = toObservable(this.occurrence);
    // The join link is built for the real viewer, never the impersonation target.
    const user$ = toObservable(this.userService.meetingJoinIdentity);
    const authenticated$ = toObservable(this.userService.authenticated);
    const pastMeeting$ = toObservable(this.pastMeeting);

    const joinUrl$ = combineLatest([meeting$, occurrence$, user$, authenticated$, pastMeeting$]).pipe(
      switchMap(([meeting, occurrence, user, authenticated, isPastMeeting]) => {
        if (!meeting.id || isPastMeeting || !canJoinMeeting(meeting, occurrence) || (meeting.restricted && !meeting.invited)) {
          return of(null);
        }

        if (authenticated && user?.email) {
          return this.meetingService.getPublicMeetingJoinUrl(meeting.id, meeting.password, { email: user.email }).pipe(
            map((res) => buildJoinUrlWithParams(res.link, user)),
            catchError(() => of(null))
          );
        }
        return of(null);
      })
    );

    this.joinUrl = toSignal(joinUrl$, { initialValue: null });

    // Reload attachments when materials drawer closes (true → false transition)
    toObservable(this.materialsDrawerVisible)
      .pipe(
        pairwise(),
        filter(([prev, curr]) => prev && !curr),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.refreshAttachments$.next());

    // Local confirmations and post-registration state belong to this meeting and viewer identity.
    combineLatest([meeting$, toObservable(this.userService.meetingFeedIdentity)])
      .pipe(
        distinctUntilChanged(
          ([previousMeeting, previousIdentity], [meeting, identity]) => previousMeeting?.id === meeting?.id && previousIdentity === identity
        ),
        skip(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.optimisticInvited.set(false);
        this.confirmedRsvps.set([]);
        this.confirmedSelfCountDelta.set(0);
        this.confirmedSelfRegistrants.set([]);
        this.confirmedRemovedRegistrantIds.set([]);
        this.selfIdentityPending.set(false);
        this.drawerRegistrants.set(null);
        this.unlistedGuestChanges.set(null);
        this.additionalRegistrantsCount.set(0);
        this.drawerGuestCount.set(null);
      });
  }

  /** The drawer's own list already holds its saved guests, so it replaces any changes it could not list before. */
  public onDrawerRegistrantsChange(registrants: MeetingRegistrant[]): void {
    this.drawerRegistrants.set(registrants);
    this.unlistedGuestChanges.set(null);
  }

  public onUnlistedGuestChanges(changes: MeetingUnlistedGuestChanges): void {
    this.drawerRegistrants.set(null);
    this.unlistedGuestChanges.set(changes);
    this.summaryReloadRequest.update((request) => request + 1);
  }

  public onRsvpChanged(rsvp: MeetingRsvp): void {
    if (!this.userService.isMeetingRsvpCurrent(rsvp, this.meetingInput())) return;
    this.confirmedRsvps.update((responses) => retainConfirmedRsvp(responses, rsvp));
  }

  /**
   * Re-checks edit permission on the meeting itself before opening the edit surface.
   * @description `meeting().organizer` is whatever the list payload said when the card first rendered,
   * so an organizer whose access was revoked since then keeps an edit button until the page reloads.
   * The re-check asks the meeting detail for a fresh `organizer` rather than re-deriving the answer
   * from the parent project: the permission model inherits `organizer` from Project Writer, Project
   * Meeting Coordinator *and* Committee Writer, so a committee writer legitimately holds it while
   * holding nothing at project level, and the API's own guard is evaluated against the meeting
   * (`docs/architecture/frontend/permission-persona-navigation-model-preread.md:128-143`). Rebuilding
   * that inheritance out of project permissions is the documented anti-pattern, and it would deny an
   * edit upstream allows.
   *
   * `skipCache: true` is what makes this a re-check at all — the detail cache would otherwise replay
   * whatever a previous read left behind. It also primes the entry the composer reads next, so the
   * probe costs the edit flow no extra round trip.
   */
  public onEditMeeting(): void {
    if (this.checkingEditAccess()) {
      return;
    }

    const meeting = this.meeting();

    this.checkingEditAccess.set(true);
    this.meetingService
      .getMeetingDetail(meeting.id, { skipCache: true })
      .pipe(
        finalize(() => this.checkingEditAccess.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (fresh) => {
          if (fresh.organizer !== true) {
            this.denyEdit();
            return;
          }

          if (fresh.recurrence && this.isShownOccurrenceGone(fresh)) {
            this.messageService.add({
              severity: 'warn',
              summary: 'Occurrence changed',
              detail: 'This occurrence was moved or cancelled. The list has been refreshed.',
            });
            this.meetingDeleted.emit();
            return;
          }

          const occurrence = fresh.recurrence ? this.resolveEditOccurrence(fresh) : null;
          if (occurrence) {
            this.showEditScopeModal(fresh, occurrence);
            return;
          }

          this.openSeriesEditor(meeting);
        },
        error: (error: unknown) => this.reportEditProbeFailure(error),
      });
  }

  public ngOnInit(): void {
    this.attachments = this.initAttachments();
    if (this.pastMeeting()) {
      this.initRecording();
      this.initSummary();
      this.initTranscript();
    }
  }

  public onRegistrantsToggle(): void {
    this.showRegistrants.set(!this.showRegistrants());
  }

  public onInvitePeople(): void {
    this.openRegistrantsOnAddForm.set(true);
    this.showRegistrants.set(true);
  }

  public onRegistrantsDrawerHide(): void {
    this.drawerGuestCount.set(null);
    this.openRegistrantsOnAddForm.set(false);
  }

  public openMaterialsDrawer(): void {
    this.materialsDrawerVisible.set(true);
  }

  public onMaterialsChanged(): void {
    this.refreshAttachments$.next();
    timer(1000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshAttachments$.next());
  }

  public copyMeetingLink(): void {
    const meeting = this.meeting();

    let meetingUrl: URL;
    try {
      meetingUrl = new URL(environment.urls.home + '/meetings/' + meeting.id);
    } catch {
      this.messageService.add({
        severity: 'error',
        summary: 'Copy Failed',
        detail: 'Unable to build the meeting link. Please try again.',
      });
      return;
    }

    if (meeting.password) {
      meetingUrl.searchParams.set('password', meeting.password);
    }

    this.clipboard.copy(meetingUrl.toString());
    this.messageService.add({
      severity: 'success',
      summary: 'Meeting Link Copied',
      detail: 'The meeting link has been copied to your clipboard',
    });
  }

  public registerForMeeting(): void {
    const meeting = this.meeting();
    const user = this.userService.user();

    const dialogRef = this.dialogService.open(PublicRegistrationModalComponent, {
      header: 'Register for Meeting',
      width: '500px',
      modal: true,
      closable: true,
      dismissableMask: true,
      data: {
        meetingId: meeting.id,
        meetingTitle: this.meetingTitle(),
        user: user,
      },
    }) as DynamicDialogRef;

    dialogRef.onClose.pipe(take(1)).subscribe((result: { registered: boolean } | undefined) => {
      if (result?.registered) {
        this.optimisticInvited.set(true);
        this.meetingService.clearRemovedRegistration(meeting.id);
        this.additionalRegistrantsCount.set(this.additionalRegistrantsCount() + 1);
        this.refreshMeeting();
      }
    });
  }

  /** The guest drawer already updates counts; synchronize only the viewer's invitation state here. */
  public onSelfAdded(meetingId: string, registrant?: MeetingRegistrant): void {
    if (this.meeting().id !== meetingId) return;
    this.optimisticInvited.set(true);
    this.meetingService.clearRemovedRegistration(meetingId);
    this.userService.refreshUserMeetings(false);
    this.rememberSelfRegistrant(registrant);
    this.meeting.update((meeting) => ({ ...meeting, invited: true }));
  }

  public onSelfRemoved(result: MeetingSelfRegistrationRemovalEvent): void {
    const meetingId = result.meeting_id;
    if (this.meeting().id !== meetingId) return;
    const subject = this.userService.user()?.sub || this.userService.viewerUsername() || this.userService.user()?.email || '';
    this.userService.clearConfirmedMeetingRsvps(meetingId, subject, result);
    this.confirmedRsvps.update((responses) => responses.filter((rsvp) => !result.removed_registrant_ids.includes(rsvp.registrant_id)));
    const stillInvited = result.remaining_registrant_ids.length > 0;
    this.optimisticInvited.set(stillInvited);
    if (stillInvited) this.meetingService.rememberRemovedRegistrants(meetingId, result.removed_registrant_ids);
    else this.meetingService.markRegistrationRemoved(meetingId, result.removed_registrant_ids);
    this.userService.refreshUserMeetings(false);
    this.recordConfirmedRemoval(result.removed_registrant_ids, false);
    if (!stillInvited) {
      this.confirmedSelfRegistrants.set([]);
      this.selfIdentityPending.set(false);
    }
    this.meeting.update((meeting) => ({ ...meeting, invited: stillInvited, my_rsvp: stillInvited ? meeting.my_rsvp : null }));
  }

  public confirmLeaveMeeting(): void {
    this.confirmationService.confirm({
      header: 'Remove Yourself',
      // PrimeNG renders a confirmation message as HTML, so the title is escaped.
      message: getMeetingSelfRemovalMessage(escapeHtml(this.meetingTitle()), {
        viaCommittee: this.meeting().invited_via_committee,
        organizer: this.meeting().organizer,
      }),
      acceptLabel: 'Remove Me',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept: () => this.leaveMeeting(),
    });
  }

  /**
   * Adds the viewer to this meeting's guests, for every occurrence, from the card's own-actions row.
   * @description A saved invite updates the card locally so a stale detail refetch cannot undo the guest count. When
   * the roster already lists the viewer the card refetches to catch up, unless confirmed removals require retaining
   * the original count baseline and incorporating the newly discovered re-invitation instead. When the service cannot resolve the viewer as a guest
   * (no email, no first and last name, or a failed meeting-invite email lookup), the Guests drawer opens on its Add
   * Guest form instead.
   */
  public addMyself(): void {
    if (this.selfInvitePending() || !this.canAddMyself()) return;
    const meetingId = this.meeting().id;
    this.addingMyself.set(true);

    this.selfInvite
      .add$(meetingId)
      .pipe(
        take(1),
        finalize(() => this.addingMyself.set(false))
      )
      .subscribe({
        next: (result) => {
          if (this.meeting().id !== meetingId) return;
          if (result.status === 'unavailable') {
            this.messageService.add({
              severity: 'info',
              summary: 'Add Yourself',
              detail: "We couldn't add you automatically. Use Add Guest to invite yourself.",
            });
            this.onInvitePeople();
            return;
          }
          this.optimisticInvited.set(true);
          if (result.status === 'added') {
            this.confirmedSelfCountDelta.update((count) => count + 1);
            this.rememberSelfRegistrant(result.registrant);
            this.drawerGuestCount.set(null);
            // Keep the confirmed count instead of replacing it with cached, pre-add details.
            this.meeting.update((meeting) => ({ ...meeting, invited: true }));
            this.messageService.add({ severity: 'success', summary: 'Added', detail: "You've been added to this meeting." });
          } else {
            this.messageService.add({ severity: 'info', summary: 'Already Invited', detail: "You're already a guest of this meeting." });
            if (this.confirmedRemovedRegistrantIds().length > 0 && result.registrants) {
              // Retain the original baseline: a new snapshot may already include our earlier deletion.
              const known = new Set([...this.confirmedRemovedRegistrantIds(), ...this.confirmedSelfRegistrants().map((row) => row.uid)]);
              const reinvited = result.registrants.filter((row) => {
                if (known.has(row.uid)) return false;
                known.add(row.uid);
                return true;
              });
              this.confirmedSelfCountDelta.update((count) => count + reinvited.length);
              for (const registrant of reinvited) this.rememberSelfRegistrant(registrant);
              this.drawerGuestCount.set(null);
              this.meeting.update((meeting) => ({ ...meeting, invited: true }));
            } else {
              this.refreshMeeting();
            }
          }
          this.userService.refreshUserMeetings(false);
        },
        error: (error: unknown) => {
          this.messageService.add({ severity: 'error', summary: 'Error', detail: this.selfInvite.describeFailure(error) });
        },
      });
  }

  /**
   * Resend Invite: an organizer who is also a guest picks guests or their own invitation; otherwise the one option opens
   * straight away (the Resend invites dialog, or the confirmation for the viewer's own invitation).
   */
  public onResendInviteClick(event: Event): void {
    const own = this.canResendInvite();
    const guests = this.canMessageGuests();
    if (own && guests) {
      this.resendMenuAnchor = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
      this.resendMenu()?.toggle(event);
    } else if (guests) {
      this.resendDialogVisible.set(true);
    } else {
      this.confirmResendInvite();
    }
  }

  /** Lines the Resend options menu up with the Resend Invite button: same width, just below it with a small gap. */
  public alignResendMenu(): void {
    // PrimeNG places the panel as it shows, so this runs on the next frame, after that.
    requestAnimationFrame(() => {
      const panel = this.resendMenu()?.overlayElement();
      const anchor = this.resendMenuAnchor;
      if (!panel || !anchor) return;
      const button = anchor.getBoundingClientRect();
      const panelBox = panel.getBoundingClientRect();
      panel.style.minWidth = '0';
      panel.style.width = `${button.width}px`;
      panel.style.left = `${button.left + window.scrollX}px`;
      // Below the button, or above it when PrimeNG flipped the panel for lack of room.
      const below = panelBox.top >= button.top;
      panel.style.top = below ? `${button.bottom + 4 + window.scrollY}px` : `${button.top - 4 - panel.offsetHeight + window.scrollY}px`;
    });
  }

  /** Asks before resending, the same way Remove Myself asks before removing; nothing is sent unless the user confirms. */
  public confirmResendInvite(): void {
    // The occurrence being shown, not the series' current one: an explicit `occurrenceInput` (the meeting modal pins one) wins
    // over the next occurrence, and the registration to resend has to fit what the card displays.
    this.inviteResend.confirmAndResendOwn(
      this.confirmationService,
      this.meeting().id,
      (this.occurrence() ?? this.currentOccurrence())?.occurrence_id,
      this.meetingTitle()
    );
  }

  public downloadAttachment(attachment: MeetingAttachment | PastMeetingAttachment): void {
    const meetingId = this.pastMeeting() ? getPastMeetingResourceId(this.meeting()) : this.meeting().id;
    const download$ = this.pastMeeting()
      ? this.meetingService.getPastMeetingAttachmentDownloadUrl(meetingId, attachment.uid)
      : this.meetingService.getMeetingAttachmentDownloadUrl(meetingId, attachment.uid);

    download$.pipe(take(1)).subscribe({
      next: (res) => {
        const newWindow = window.open(res.download_url, '_blank', 'noopener');
        if (newWindow) {
          newWindow.opener = null;
        }
      },
      error: () =>
        this.messageService.add({
          severity: 'error',
          summary: 'Download Failed',
          detail: 'Unable to download the attachment. Please try again.',
        }),
    });
  }

  public openTranscriptModal(): void {
    if (!this.hasTranscript()) return;
    this.dialogService.open(TranscriptModalComponent, {
      header: 'Transcript',
      width: '700px',
      modal: true,
      closable: true,
      dismissableMask: true,
      // View only: deleting stays on the meeting's own pages.
      data: { pastMeetingUid: this.pastMeetingResourceId(), meetingTitle: this.meetingTitle(), canDelete: false },
    });
  }

  public openRecordingModal(): void {
    if (!this.recordingShareUrl()) {
      return;
    }

    // The meeting the dialog deletes from, even if this card shows another one by the time it closes.
    const pastMeetingUid = this.pastMeetingResourceId();
    this.dialogService
      .open(RecordingModalComponent, {
        header: 'Meeting Recording',
        width: '650px',
        // Keep the dialog inside the viewport on phones (e.g. iPhone 16) and scroll its content if needed
        style: { maxWidth: 'calc(100vw - 2rem)', maxHeight: 'calc(100dvh - 2rem)' },
        contentStyle: { overflow: 'auto' },
        modal: true,
        closable: true,
        dismissableMask: true,
        data: {
          shareUrl: this.recordingShareUrl(),
          meetingTitle: this.meeting().title,
          pastMeetingUid,
          canDelete: !!this.meeting().organizer,
        },
      })
      ?.onClose.pipe(take(1))
      .subscribe((result?: PastMeetingArtifactDeletedResult) => this.markArtifactDeleted(result?.deleted, pastMeetingUid));
  }

  public openSummaryModal(): void {
    // Keep the action guard identical to the banner's render condition
    // (hasSummary() === !!summaryContent()) so the "Review Summary" button is
    // never visible-but-inert. The modal only needs content to open; the summary
    // uid is required solely for the edit/approve write path, and whether that
    // path is offered at all is decided by `readOnly` below.
    if (!this.summaryContent()) {
      return;
    }

    const summaryUid = this.summary()?.uid ?? '';
    const pastMeetingUid = this.pastMeetingResourceId();

    this.dialogService
      .open(SummaryModalComponent, {
        header: 'Meeting Summary',
        width: '800px',
        modal: true,
        closable: true,
        dismissableMask: true,
        data: {
          summaryContent: this.summaryContent(),
          summaryUid,
          pastMeetingUid,
          meetingTitle: this.meetingTitle(),
          approved: this.summaryApproved(),
          // Read-only unless the viewer can review the summary (summary_approver: organizer
          // or host) and it has a uid to write to: Edit/Approve are only offered to the viewer
          // the upstream write accepts, so a viewer who can only read never sees inert actions.
          readOnly: isPastMeetingSummaryReadOnly(this.meeting(), this.summary()),
          // Sync the card the moment an edit/approve succeeds — not on dialog close.
          // The dialog's onClose payload is only built by the "Close" button, so an
          // X or backdrop dismiss left the card stale (e.g. approved summary kept
          // showing the "Review Summary" banner).
          onSummaryUpdated: (update: { content: string; approved: boolean }) => this.applySummaryUpdate(update),
          canDelete: !!this.meeting().organizer && !!summaryUid,
        },
      })
      ?.onClose.pipe(take(1))
      .subscribe((result?: Partial<PastMeetingArtifactDeletedResult>) => this.markArtifactDeleted(result?.deleted, pastMeetingUid));
  }

  /** Confirms with the organizer, then deletes the recording or AI summary; the card keeps a disabled button for it. */
  public confirmDeleteArtifact(kind: PastMeetingArtifactKind): void {
    if (!this.meeting().organizer) return;
    const summaryUid = this.summary()?.uid;
    if (kind === 'summary' && !summaryUid) return;
    const pastMeetingUid = this.pastMeetingResourceId();
    this.artifactDelete.confirmDelete(this.confirmationService, { kind, pastMeetingUid, summaryUid }, (deleted) =>
      this.markArtifactDeleted(deleted, pastMeetingUid)
    );
  }

  /** Restores the organizer's deleted recording from Zoom's trash, then reloads it so the card shows its link again. */
  public restoreArtifact(kind: PastMeetingArtifactKind): void {
    if (!this.meeting().organizer || kind !== 'recording') return;
    const pastMeetingUid = this.pastMeetingResourceId();
    this.artifactRestore.restore({ kind, pastMeetingUid }, () =>
      this.meetingService
        .getPastMeetingRecording(pastMeetingUid, { waitForRestoredLink: true })
        .pipe(
          take(1),
          catchError(() => of(null))
        )
        .subscribe((recording) => recording && this.recording.set(recording))
    );
  }

  public deleteMeeting(): void {
    const meeting = this.meeting();
    if (!meeting) return;

    // Check if meeting is recurring
    const isRecurring = !!meeting.recurrence;

    if (isRecurring) {
      // For recurring meetings, first show the delete type selection modal. Its occurrence picker opens on
      // the occurrence this card shows, falling back to the next active one like the cancel step below.
      const dialogRef = this.dialogService.open(MeetingDeleteTypeSelectionComponent, {
        header: 'Delete Recurring Meeting',
        width: '500px',
        modal: true,
        closable: true,
        dismissableMask: true,
        data: {
          meeting: meeting,
          occurrence: this.occurrence() ?? getCurrentOrNextOccurrence(meeting),
        },
      }) as DynamicDialogRef;

      dialogRef.onClose.pipe(take(1)).subscribe((typeResult: MeetingDeleteTypeResult | undefined) => {
        if (typeResult) {
          if (typeResult.deleteType === 'occurrence') {
            // User wants to cancel the occurrence they picked
            this.showCancelOccurrenceModal(meeting, typeResult.occurrenceId);
          } else {
            // User wants to delete the entire series
            this.showDeleteMeetingModal(meeting);
          }
        }
      });
    } else {
      // For non-recurring meetings, show delete confirmation directly
      this.showDeleteMeetingModal(meeting);
    }
  }

  /**
   * Opens the composer to duplicate this meeting (#6847).
   * @description An upcoming meeting is its own source (`meetingUid`); a past meeting has no live
   * meeting record to edit, so it is seeded via `sourcePastMeetingUid` instead — the form service
   * still fetches guests from the source's live `meeting_id`, not from past-meeting attendance.
   */
  public onDuplicateMeeting(): void {
    const meeting = this.meeting();

    this.composer.open(
      this.pastMeeting()
        ? { mode: 'duplicate', sourcePastMeetingUid: this.pastMeetingResourceId(), projectUid: meeting.project_uid }
        : { mode: 'duplicate', meetingUid: meeting.id, projectUid: meeting.project_uid }
    );
  }

  private markArtifactDeleted(kind: PastMeetingArtifactKind | undefined, pastMeetingUid: string): void {
    if (!kind) return;
    this.deletedArtifactKeys.update((keys) => new Set(keys).add(`${kind}:${pastMeetingUid}`));
  }

  private applySummaryUpdate(update: { content: string; approved: boolean }): void {
    const currentSummary = this.summary();
    if (!currentSummary) {
      return;
    }

    this.summary.set({
      ...currentSummary,
      approved: update.approved,
      summary_data: {
        ...currentSummary.summary_data,
        edited_content: update.content,
      },
    });
  }

  private showCancelOccurrenceModal(meeting: Meeting, occurrenceId?: string): void {
    // Prefer the occurrence picked in the delete dialog, then the one this card shows; fallback to next active
    const occurrenceToCancel = (occurrenceId ? this.findOccurrence(meeting, occurrenceId) : null) ?? this.occurrence() ?? getCurrentOrNextOccurrence(meeting);

    if (!occurrenceToCancel) {
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'No upcoming occurrence found to cancel.',
      });
      return;
    }

    const dialogRef = this.dialogService.open(CancelOccurrenceConfirmationComponent, {
      header: 'Cancel Occurrence',
      width: '450px',
      modal: true,
      closable: true,
      dismissableMask: false,
      data: {
        meeting: meeting,
        occurrence: occurrenceToCancel,
      },
    }) as DynamicDialogRef;

    dialogRef.onClose.pipe(take(1)).subscribe((result: MeetingCancelOccurrenceResult) => {
      if (result?.confirmed) {
        this.messageService.add({
          severity: 'success',
          summary: 'Success',
          detail: 'Meeting occurrence canceled successfully',
        });
        this.meetingDeleted.emit();
      } else if (result?.error) {
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: result.error,
        });
      }
    });
  }

  private openSeriesEditor(meeting: Meeting): void {
    this.composer.open({
      mode: 'edit',
      meetingUid: meeting.id,
      projectUid: meeting.project_uid,
    });
  }

  /**
   * The occurrence a recurring-meeting edit targets, read off the just-fetched meeting.
   * @description `occurrence()` is derived from the payload the card rendered with, which another
   * organizer may have moved or cancelled since. It still decides which slot is meant — the one the
   * user is looking at — and its current values come from `fresh`. Falling back to the fresh next
   * occurrence would silently retarget the edit onto a later slot once the shown one is cancelled, so
   * callers rule that case out via `isShownOccurrenceGone` first.
   */
  private resolveEditOccurrence(fresh: Meeting): MeetingOccurrence | null {
    const shown = this.occurrence();
    if (shown) {
      return this.findOccurrence(fresh, shown.occurrence_id);
    }
    return getCurrentOrNextOccurrence(fresh);
  }

  /** True when the occurrence this card shows is no longer active in the fresh read. */
  private isShownOccurrenceGone(fresh: Meeting): boolean {
    const shown = this.occurrence();
    return !!shown && !this.findOccurrence(fresh, shown.occurrence_id);
  }

  private findOccurrence(meeting: Meeting, occurrenceId: string): MeetingOccurrence | null {
    return (
      getActiveOccurrences(meeting.occurrences ?? [], meeting.cancelled_occurrences).find((candidate) =>
        isSameOccurrenceId(candidate.occurrence_id, occurrenceId)
      ) ?? null
    );
  }

  private showEditScopeModal(meeting: Meeting, occurrence: MeetingOccurrence): void {
    const dialogRef = this.dialogService.open(RecurringMeetingEditOptionsComponent, {
      header: 'Edit Recurring Meeting',
      width: '500px',
      modal: true,
      closable: true,
      dismissableMask: true,
      data: { meeting, occurrence },
    }) as DynamicDialogRef;

    dialogRef.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((result: RecurringMeetingEditScopeResult | undefined) => {
      if (!result?.proceed) {
        return;
      }

      if (result.scope === 'series') {
        this.openSeriesEditor(meeting);
        return;
      }

      // The dialog lists only occurrences read off `meeting`, so the lookup can only miss when it returned no id.
      const picked = (result.occurrenceId ? this.findOccurrence(meeting, result.occurrenceId) : null) ?? occurrence;
      this.openOccurrenceEditor(meeting, picked);
    });
  }

  /** Opens the composer drawer narrowed to one occurrence of a recurring meeting. */
  private openOccurrenceEditor(meeting: Meeting, occurrence: MeetingOccurrence): void {
    this.composer.open({
      mode: 'edit',
      meetingUid: meeting.id,
      projectUid: meeting.project_uid,
      occurrenceId: occurrence.occurrence_id,
    });
  }

  private showDeleteMeetingModal(meeting: Meeting): void {
    const dialogRef = this.dialogService.open(MeetingDeleteConfirmationComponent, {
      header: 'Delete Meeting',
      width: '450px',
      modal: true,
      closable: true,
      dismissableMask: true,
      data: {
        meeting: meeting,
      },
    }) as DynamicDialogRef;

    dialogRef.onClose.pipe(take(1)).subscribe((result: MeetingDeleteResult) => {
      if (result?.confirmed) {
        this.meetingDeleted.emit();
      }
    });
  }

  private leaveMeeting(): void {
    const meetingId = this.meeting().id;
    const savedUid = this.confirmedSelfRegistrants()
      .map((registrant) => registrant.uid?.trim())
      .filter((uid) => uid && !uid.startsWith('optimistic-'))
      .at(-1);
    this.leavingMeeting.set(true);

    this.selfRemoval
      .remove$(meetingId, 'meeting-card', savedUid)
      .pipe(
        take(1),
        finalize(() => this.leavingMeeting.set(false))
      )
      .subscribe({
        next: (result) => {
          if (this.meeting().id !== meetingId) return;
          this.recordConfirmedRemoval(result.removed_registrant_ids);
          if (result.remaining_registrant_ids.length > 0) {
            this.confirmedRsvps.update((responses) => responses.filter((rsvp) => !result.removed_registrant_ids.includes(rsvp.registrant_id)));
            this.optimisticInvited.set(true);
            this.messageService.add({
              severity: 'warn',
              summary: 'Removal incomplete',
              detail: 'Some of your registrations could not be removed. You are still invited to this meeting. Please try again.',
            });
            return;
          }
          this.confirmedRsvps.set([]);
          this.optimisticInvited.set(false);
          // Keep the confirmed deletion across stale detail reads and drawer opens.
          this.meeting.update((meeting) => ({ ...meeting, invited: false, my_rsvp: null }));
          this.messageService.add({
            severity: 'success',
            summary: 'Removed',
            detail: 'You have been removed from this meeting.',
          });
          this.confirmedSelfRegistrants.set([]);
          this.selfIdentityPending.set(false);
          // The dashboard already hides removed invitees reactively; a deletion event would destroy this confirmed count.
          this.userService.refreshUserMeetings(false);
        },
        error: (error: unknown) => {
          if (this.selfIdentityPending() && error instanceof HttpErrorResponse && error.status === 404) {
            this.messageService.add({
              severity: 'info',
              summary: 'Invitation syncing',
              detail: 'Your invitation is saved but is still syncing. Try Remove Myself again shortly.',
            });
            return;
          }
          this.messageService.add({ severity: 'error', summary: 'Error', detail: this.selfRemoval.describeFailure(error) });
        },
      });
  }

  private rememberSelfRegistrant(registrant?: MeetingRegistrant): void {
    if (registrant) this.confirmedSelfRegistrants.update((rows) => [...rows.filter((row) => row.uid !== registrant.uid), registrant]);
    const uid = registrant?.uid?.trim();
    this.selfIdentityPending.set(!uid || uid.startsWith('optimistic-'));
  }

  private recordConfirmedRemoval(ids: string[], adjustCount = true): void {
    const known = new Set(this.confirmedRemovedRegistrantIds());
    const newIds = [...new Set(ids)].filter((id) => !known.has(id));
    if (adjustCount) this.confirmedSelfCountDelta.update((count) => count - newIds.length);
    this.confirmedRemovedRegistrantIds.set([...known, ...newIds]);
    this.confirmedSelfRegistrants.update((rows) => rows.filter((row) => !ids.includes(row.uid)));
    this.drawerGuestCount.set(null);
  }

  private refreshMeeting(): void {
    this.meetingService
      .getMeeting(this.meeting().id)
      .pipe(
        take(1),
        tap((meeting) => {
          this.additionalRegistrantsCount.set(0);
          this.drawerGuestCount.set(null);
          this.drawerRegistrants.set(null);
          this.meeting.set(meeting);
        })
      )
      .subscribe();
  }

  private initAttachments(): Signal<(MeetingAttachment | PastMeetingAttachment)[]> {
    return runInInjectionContext(this.injector, () => {
      const id = this.pastMeeting() ? getPastMeetingResourceId(this.meetingInput()) : this.meetingInput().id;
      const attachments$: Observable<(MeetingAttachment | PastMeetingAttachment)[]> = this.pastMeeting()
        ? this.meetingService.getPastMeetingAttachments(id)
        : this.meetingService.getMeetingAttachments(id);

      const fetched = toSignal(
        this.refreshAttachments$.pipe(switchMap(() => attachments$.pipe(catchError(() => of([] as (MeetingAttachment | PastMeetingAttachment)[]))))),
        { initialValue: [] as (MeetingAttachment | PastMeetingAttachment)[] }
      );

      // The meeting's materials span every date; this card shows one, so another date's materials are dropped.
      // Scope changes saved in this session are overlaid because a refetch can still return the old scope while the query service
      // catches up, and this card must not wait for it.
      return computed(() =>
        this.pastMeeting()
          ? fetched()
          : filterAttachmentsForOccurrence(
              applyAttachmentScopeOverrides(
                applyMeetingAttachmentChanges(fetched() as MeetingAttachment[], this.meetingService.attachmentChanges().get(id)),
                this.meetingService.attachmentScopeOverrides()
              ),
              this.occurrence()?.occurrence_id
            )
      );
    });
  }

  private initRecording(): void {
    runInInjectionContext(this.injector, () => {
      const pastMeetingId = getPastMeetingResourceId(this.meetingInput());
      toSignal(
        this.meetingService.getPastMeetingRecording(pastMeetingId, { waitForRestoredLink: true }).pipe(
          catchError(() => of(null)),
          tap((recording) => this.recording.set(recording))
        ),
        { initialValue: null }
      );
    });
  }

  private initSummary(): void {
    runInInjectionContext(this.injector, () => {
      const pastMeetingId = getPastMeetingResourceId(this.meetingInput());
      toSignal(
        this.meetingService.getPastMeetingSummary(pastMeetingId).pipe(
          catchError(() => of(null)),
          tap((summary) => this.summary.set(summary))
        ),
        { initialValue: null }
      );
    });
  }

  private initTranscript(): void {
    runInInjectionContext(this.injector, () => {
      const pastMeetingId = getPastMeetingResourceId(this.meetingInput());
      toSignal(
        this.meetingService.getPastMeetingTranscript(pastMeetingId).pipe(
          catchError(() => of(null)),
          tap((transcript) => this.transcript.set(transcript))
        ),
        { initialValue: null }
      );
    });
  }

  private initTotalResourcesCount(): Signal<number> {
    return computed(() => {
      return this.attachments().length;
    });
  }

  private initEnabledFeaturesCount(): Signal<number> {
    return computed(() => {
      const meeting = this.meeting();
      return (
        (meeting.recording_enabled ? 1 : 0) +
        (meeting.transcript_enabled ? 1 : 0) +
        (meeting.youtube_upload_enabled ? 1 : 0) +
        (meeting.visibility === 'public' ? 1 : 0)
      );
    });
  }

  private initMeetingTypeBadge(): Signal<{
    severity: TagSeverity;
    styleClass: string;
    icon?: string;
    text: string;
  } | null> {
    return computed(() => {
      const meetingType = this.meeting().meeting_type;
      if (!meetingType) return null;

      const type = meetingType.toLowerCase();
      const config = MEETING_TYPE_CONFIGS[type] ?? DEFAULT_MEETING_TYPE_CONFIG;

      return {
        severity: 'secondary' as TagSeverity,
        styleClass: config.tagStyleClass,
        icon: config.icon,
        text: meetingType,
      };
    });
  }

  private initContainerClass(): Signal<string> {
    return computed(() => {
      if (!this.showBorder()) {
        return '';
      }

      return 'bg-white rounded-xl border-0 shadow-md';
    });
  }

  private initRsvpMeeting(): Signal<Meeting> {
    return computed(() => {
      const meeting = this.meeting();
      const input = this.meetingInput();
      const supplied = input.my_rsvp;
      const myRsvp = supplied && !this.userService.isMeetingRsvpCurrent(supplied, input) ? null : supplied;
      return meeting.my_rsvp === myRsvp && meeting.my_registrant_ids === input.my_registrant_ids
        ? meeting
        : { ...meeting, my_rsvp: myRsvp, my_registrant_ids: input.my_registrant_ids };
    });
  }

  private initOverviewConfirmedRsvps(): Signal<MeetingRsvp[]> {
    return computed(() => {
      const meeting = this.rsvpMeeting();
      const supplied = meeting.my_rsvp;
      // Retained answers outlive this card instance, so a recreated card keeps a successful write too.
      const confirmed = [...this.confirmedRsvps(), ...this.userService.confirmedMeetingRsvps(meeting.id)].filter((rsvp) =>
        this.userService.isMeetingRsvpCurrent(rsvp, meeting)
      );
      const responses = supplied ? [...confirmed, supplied] : confirmed;
      const listed = !this.pastMeeting() && meeting.recurrence ? this.drawerRegistrants() : null;
      if (!listed) return responses;
      // An all-dates answer from someone invited to another date must not add them to this date's list (#7903).
      const occurrenceId = resolveGuestListOccurrenceId(meeting, this.occurrence());
      const saved = this.confirmedSelfRegistrants().filter((row) => isMeetingMessageGuestOfOccurrence(row, occurrenceId));
      const guestIds = new Set([...listed, ...saved].map((row) => row.uid));
      return responses.filter((rsvp) => guestIds.has(rsvp.registrant_id));
    });
  }

  private initCurrentOccurrence(): Signal<MeetingOccurrence | null> {
    return computed(() => {
      const meeting = this.meeting();
      return getCurrentOrNextOccurrence(meeting);
    });
  }

  private initMeetingStartTime(): Signal<string | null> {
    return computed(() => {
      const meeting = this.meeting();

      if (!this.pastMeeting()) {
        // For upcoming meetings prefer the resolved current/next occurrence, then the
        // upstream-computed next-occurrence start, and only then the series origin. Falling
        // straight to meeting.start_time made recurring cards show the first/created date when
        // the list payload's occurrences array wasn't usable (LFXV2-2054).
        return getUpcomingMeetingStartTime(meeting, this.occurrence());
      }

      // For past meetings, use occurrence input or fallback to scheduled_start_time/start_time
      const occurrence = this.occurrence();
      if (occurrence?.start_time) {
        return occurrence.start_time;
      }
      if (meeting?.start_time) {
        return meeting.start_time;
      }
      // Handle past meetings that use scheduled_start_time (type-safe check)
      if ('scheduled_start_time' in meeting && meeting.scheduled_start_time) {
        return meeting.scheduled_start_time;
      }

      return null;
    });
  }

  private initCanJoinMeeting(): Signal<boolean> {
    return computed(() => {
      if (this.pastMeeting()) {
        return false;
      }

      const meeting = this.meeting();

      // Restricted meetings require the user to be invited
      if (meeting.restricted && !meeting.invited) {
        return false;
      }

      return canJoinMeeting(meeting, this.occurrence());
    });
  }

  private initRecordingShareUrl(): Signal<string | null> {
    return computed(() => {
      const recording = this.recording();
      return recording ? getLargestSessionShareUrl(recording) : null;
    });
  }

  private initHasRecording(): Signal<boolean> {
    return computed(() => this.recordingShareUrl() !== null && !this.recordingDeleted());
  }

  private initHasTranscript(): Signal<boolean> {
    return computed(() => {
      const change = this.transcriptState.changeOf(this.pastMeetingResourceId());
      // A change made this session outranks a fetched tombstone the index has not replaced yet.
      if (change === 'deleted' || (change !== 'restored' && isPastMeetingArtifactDeleted(this.transcript()))) return false;
      return getPastMeetingTranscriptUrl(this.transcript()) !== null;
    });
  }

  private initSummaryContent(): Signal<string | null> {
    return computed(() => {
      const summary = this.summary();
      if (!summary?.summary_data) return null;
      return summary.summary_data.edited_content || summary.summary_data.content;
    });
  }

  private initSummaryApproved(): Signal<boolean> {
    return computed(() => this.summary()?.approved || false);
  }

  // Visible to all viewers once approved, or whenever the meeting never required
  // approval — only a requires-approval summary that isn't approved stays hidden.
  private initSummaryVisible(): Signal<boolean> {
    return computed(() => isPastMeetingSummaryVisible(this.summary()));
  }

  // Drives the review banner shown to summary reviewers (organizers and hosts): requires approval and not yet approved.
  private initSummaryAwaitingApproval(): Signal<boolean> {
    return computed(() => isPastMeetingSummaryAwaitingApproval(this.summary()));
  }

  private initHasSummary(): Signal<boolean> {
    // Require real content: a summary record can exist with empty content (no AI
    // result yet), which is not actionable — the review banner and "See AI Summary"
    // button must not render for it (otherwise the modal opens to "No summary
    // content available"). Empty string and null both mean "nothing to review".
    return computed(() => !!this.summaryContent() && !this.summaryDeleted());
  }

  private initMeetingDetailUrl(): Signal<string> {
    return computed(() => {
      const meeting = this.meetingInput();

      if (this.pastMeeting()) {
        const resourceId = getPastMeetingResourceId(meeting);

        // View-role viewers land on the public join/summary page; Manage-role viewers
        // (organizer, project writer, or project ED — meeting.organizer already reflects
        // this broadened check, see #2234) go to the admin details page with Reconcile
        // Attendance and other admin actions.
        if (meeting.organizer) {
          const commands = getEntityCommands('meetings', resourceId, meeting.is_foundation, 'details') ?? ['/meetings', resourceId, 'details'];
          // Commands come in two shapes: the tiered form starts with a literal '/' segment
          // (['/', 'project'|'foundation', ...]), the flat fallback doesn't (['/meetings', ...]).
          // Stripping any leading/trailing slashes per segment before rejoining normalizes both
          // without doubling the leading slash.
          return (
            '/' +
            commands
              .map((segment) => segment.replace(/^\/+|\/+$/g, ''))
              .filter(Boolean)
              .join('/')
          );
        }

        return `/meetings/${resourceId}`;
      }

      const params = new URLSearchParams();

      if (meeting.password) {
        params.set('password', meeting.password);
      }

      const queryString = params.toString();
      return queryString ? `/meetings/${meeting.id}?${queryString}` : `/meetings/${meeting.id}`;
    });
  }

  private initMeetingTitle(): Signal<string> {
    return computed(() => {
      const occurrence = this.occurrence();
      const meeting = this.meeting();
      return occurrence?.title || meeting.title || '';
    });
  }

  /**
   * The groups (committees) the meeting belongs to, each with its group-details link; a group with no resolved name is
   * left out rather than shown blank, and the group the card is already on gets no link.
   */
  private initGroupLinks(): Signal<MeetingGroupLink[]> {
    return computed(() => {
      const meeting = this.meeting();
      const currentGroupUid = this.currentGroupUid();
      return (meeting.committees ?? []).flatMap((committee) => {
        const name = committee.name?.trim();
        if (!name) return [];
        const uid = committee.uid?.trim();
        const commands = uid && uid !== currentGroupUid ? (getEntityCommands('groups', uid, meeting.is_foundation) ?? ['/groups', uid]) : null;
        return [{ uid: committee.uid, name, commands }];
      });
    });
  }

  private denyEdit(): void {
    this.messageService.add({
      severity: 'warn',
      summary: 'Editing unavailable',
      detail: 'You no longer have permission to edit this meeting.',
    });
  }

  /**
   * Says which of the three things went wrong, rather than always offering a retry.
   * @description The probe's own failure modes are not interchangeable. A 403 is the access loss
   * this re-check exists to catch, and a 404 means the card is showing a meeting somebody already
   * deleted — both are permanent, so inviting another attempt just fails again. Everything else — a
   * 5xx, a dropped connection — really is a probe that could not run, and calling that a revoked
   * permission sends the organizer looking for an access problem they do not have. Mirrors the split
   * the composer's own load path makes on the same two statuses.
   */
  private reportEditProbeFailure(error: unknown): void {
    const status = error instanceof HttpErrorResponse ? error.status : null;

    if (status === 403) {
      this.denyEdit();
      return;
    }

    if (status === 404) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Editing unavailable',
        detail: 'This meeting no longer exists.',
      });
      return;
    }

    this.warnEditCheckUnavailable();
  }

  private warnEditCheckUnavailable(): void {
    this.messageService.add({
      severity: 'warn',
      summary: 'Could not open the editor',
      detail: 'We could not check your access to this meeting. Please try again.',
    });
  }

  private initMeetingDescription(): Signal<string> {
    return computed(() => {
      const occurrence = this.occurrence();
      const meeting = this.meeting();
      return occurrence?.description || meeting.description || '';
    });
  }

  private initHasAiCompanion(): Signal<boolean> {
    return computed(() => {
      return this.meeting().ai_summary_enabled || false;
    });
  }

  private initGuestCount(): Signal<number | null> {
    return computed(() => {
      const meeting = this.meeting();
      // A series total also counts guests of other dates, so a recurring meeting only reports its date's loaded list (#7844).
      if (!this.pastMeeting() && meeting.recurrence) return this.listedGuestCount();
      const meetingBaseCount = resolveMeetingBaseCount(meeting) ?? 0;
      const meetingTotalCount = meetingBaseCount + this.additionalRegistrantsCount() + this.confirmedSelfCountDelta();
      return Math.max(meetingTotalCount, this.drawerGuestCount() ?? 0);
    });
  }

  private initJoinQueryParams(): Signal<Record<string, string>> {
    return computed(() => {
      const meeting = this.meetingInput();
      const params: Record<string, string> = {};

      if (meeting.password) {
        params['password'] = meeting.password;
      }

      return params;
    });
  }
}
