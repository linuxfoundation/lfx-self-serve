// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard, ClipboardModule } from '@angular/cdk/clipboard';
import { DatePipe, isPlatformBrowser, isPlatformServer, NgClass } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  OnInit,
  PLATFORM_ID,
  signal,
  Signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MeetingOrganizerComponent } from '@app/modules/meetings/components/meeting-organizer/meeting-organizer.component';
import { MeetingRegistrantsDisplayComponent } from '@app/modules/meetings/components/meeting-registrants-display/meeting-registrants-display.component';
import { MeetingArtifactActionsComponent } from '@app/modules/meetings/components/meeting-artifact-actions/meeting-artifact-actions.component';
import { MeetingSummaryModalComponent } from '@app/modules/meetings/components/meeting-summary-modal/meeting-summary-modal.component';
import { SummaryModalComponent } from '@components/summary-modal/summary-modal.component';
import { TranscriptModalComponent } from '@app/modules/meetings/components/transcript-modal/transcript-modal.component';
import { MeetingJoinStickyBarComponent } from '@app/modules/meetings/components/meeting-join-sticky-bar/meeting-join-sticky-bar.component';
import { RsvpButtonGroupComponent } from '@app/modules/meetings/components/rsvp-button-group/rsvp-button-group.component';
import { ButtonComponent } from '@components/button/button.component';
import { ImpersonationBannerComponent } from '@components/impersonation-banner/impersonation-banner.component';
import { CardComponent } from '@components/card/card.component';
import { ExpandableTextComponent } from '@components/expandable-text/expandable-text.component';
import { HeaderComponent } from '@components/header/header.component';
import { TagComponent } from '@components/tag/tag.component';
import { environment } from '@environments/environment';
import {
  buildJoinUrlWithParams,
  buildOccurrenceNavTimeline,
  canJoinMeeting,
  canMessageMeetingGuests,
  DEFAULT_EARLY_JOIN_TIME,
  DEFAULT_MEETING_TYPE_CONFIG,
  getActiveOccurrences,
  resolveRsvpOccurrenceId,
  hasMeetingEnded,
  canReviewPastMeetingSummary,
  isPastMeetingSummaryAwaitingApproval,
  Meeting,
  MEETING_TYPE_CONFIGS,
  getLargestSessionShareUrl,
  getPastMeetingResourceId,
  getPastMeetingTranscriptUrl,
  getPastMeetingArtifactDeletedTooltip,
  isPastMeetingArtifactDeleted,
  isPastMeetingArtifactRestorable,
  MaterialsChangedEvent,
  MeetingAttachment,
  MeetingCancelOccurrenceResult,
  MeetingHostCandidate,
  MeetingOccurrence,
  MeetingRecurrence,
  MeetingRescheduleOccurrenceResult,
  getMeetingSeriesUid,
  MeetingRegistrant,
  MeetingRemovalSource,
  MeetingRsvp,
  MeetingSelfRegistrationRemovalEvent,
  OccurrenceNavItem,
  resolveOccurrenceRecurrence,
  PastMeeting,
  PastMeetingArtifactDeletedResult,
  PastMeetingArtifactKind,
  PastMeetingAttachment,
  PastMeetingParticipant,
  PastMeetingRecording,
  PastMeetingSummary,
  PastMeetingSummaryStatusBadge,
  PastMeetingTranscript,
  PublicMeetingOccurrencesResponse,
  PublicMeetingParentProject,
  PublicMeetingProject,
  TagSeverity,
  User,
} from '@lfx-one/shared';
import { MAX_MEETING_DURATION, RESTORED_RECORDING_PENDING_TOOLTIP } from '@lfx-one/shared/constants';
import {
  applyAttachmentScopeOverrides,
  applyMeetingAttachmentChanges,
  canScopeAttachmentToOccurrence,
  escapeHtml,
  filterAttachmentsForOccurrence,
  getAttachmentScope,
  getMeetingSelfRemovalMessage,
  getUserTimezone,
  getTimezoneAbbreviation,
  collectMeetingOrganizers,
  getMeetingOrganizerDisplayName,
  organizerDisplayName,
  isHostKeyVisible,
  isMeetingAttendeeListShared,
  isMeetingInviteResponsesEnabled,
  isSameOccurrenceId,
  reconcileOptimisticPad,
  selectApplicableRsvp,
} from '@lfx-one/shared/utils';
import { FileTypeDisplayPipe } from '@pipes/file-type-display.pipe';
import { LinkifyPipe } from '@pipes/linkify.pipe';
import { MeetingTimePipe } from '@pipes/meeting-time.pipe';
import { RecurrenceSummaryPipe } from '@pipes/recurrence-summary.pipe';
import { bindLfxDocumentTitle } from '@shared/utils/document-title.util';
import { extractErrorMessage, isBffValidationError } from '@shared/utils/http-error.utils';
import { MeetingInviteResendService } from '@services/meeting-invite-resend.service';
import { MeetingService } from '@services/meeting.service';
import { PastMeetingArtifactDeleteService } from '@services/past-meeting-artifact-delete.service';
import { PastMeetingArtifactRestoreService } from '@services/past-meeting-artifact-restore.service';
import { OverlayStateService } from '@services/overlay-state.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { openProjectIcalSubscribeDialog } from '@app/modules/committees/utils/ical-subscribe.util';
import { DialogService, DynamicDialogModule, DynamicDialogRef } from 'primeng/dynamicdialog';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  concat,
  debounceTime,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  merge,
  Observable,
  of,
  scan,
  skip,
  startWith,
  Subject,
  switchMap,
  take,
  tap,
  timer,
} from 'rxjs';

import { CancelOccurrenceConfirmationComponent } from '../components/cancel-occurrence-confirmation/cancel-occurrence-confirmation.component';
import { GuestFormComponent } from '../components/guest-form/guest-form.component';
import { AttachmentScopeBadgeComponent } from '../components/attachment-scope-badge/attachment-scope-badge.component';
import { HostKeyPanelComponent } from '../components/host-key-panel/host-key-panel.component';
import { MeetingMaterialsDrawerComponent } from '../components/meeting-materials-drawer/meeting-materials-drawer.component';
import { MeetingMessageDrawerComponent } from '../components/meeting-message-drawer/meeting-message-drawer.component';
import { MeetingResendInvitesDialogComponent } from '../components/meeting-resend-invites-dialog/meeting-resend-invites-dialog.component';
import { MeetingRsvpDetailsComponent } from '../components/meeting-rsvp-details/meeting-rsvp-details.component';
import { PublicRegistrationModalComponent } from '../components/public-registration-modal/public-registration-modal.component';
import { RescheduleOccurrenceDialogComponent } from '../components/reschedule-occurrence-dialog/reschedule-occurrence-dialog.component';
import { MeetingPageDataService } from '../services/meeting-page-data.service';

@Component({
  selector: 'lfx-meeting-join',
  imports: [
    ClipboardModule,
    DatePipe,
    NgClass,
    ReactiveFormsModule,
    ButtonComponent,
    CardComponent,
    TagComponent,
    RsvpButtonGroupComponent,
    MeetingJoinStickyBarComponent,
    MeetingRsvpDetailsComponent,
    MeetingRegistrantsDisplayComponent,
    MeetingOrganizerComponent,
    GuestFormComponent,
    HostKeyPanelComponent,
    TooltipModule,
    ConfirmDialogModule,
    DrawerModule,
    DrawerOverlayDirective,
    SkeletonModule,
    MeetingTimePipe,
    RecurrenceSummaryPipe,
    LinkifyPipe,
    ExpandableTextComponent,
    HeaderComponent,
    FileTypeDisplayPipe,
    DynamicDialogModule,
    MeetingMaterialsDrawerComponent,
    MeetingMessageDrawerComponent,
    MeetingResendInvitesDialogComponent,
    AttachmentScopeBadgeComponent,
    ImpersonationBannerComponent,
    MeetingArtifactActionsComponent,
  ],
  providers: [DialogService, ConfirmationService, MeetingPageDataService],
  templateUrl: './meeting-join.component.html',
})
export class MeetingJoinComponent implements OnInit {
  // Injected services
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly meetingService = inject(MeetingService);
  private readonly inviteResend = inject(MeetingInviteResendService);
  protected readonly userService = inject(UserService);
  private readonly clipboard = inject(Clipboard);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly overlayState = inject(OverlayStateService);
  private readonly registrantsOverlayId = 'meeting-join-registrants-drawer';
  private readonly materialsOverlayId = 'meeting-join-materials-drawer';
  private readonly platformId = inject(PLATFORM_ID);
  // Public meeting load: SSR seed, password, not-found and error routing, occurrence and clock.
  private readonly pageData = inject(MeetingPageDataService);
  private readonly artifactDelete = inject(PastMeetingArtifactDeleteService);
  private readonly artifactRestore = inject(PastMeetingArtifactRestoreService);

  // Class variables with types
  public authenticated: WritableSignal<boolean>;
  public user: Signal<User | null> = this.userService.user;
  // The identity the join link is built for — the real viewer, never the impersonation target.
  public joinIdentity: Signal<Pick<User, 'name' | 'email'> | null> = this.userService.meetingJoinIdentity;
  public joinForm: FormGroup;
  public project: Signal<PublicMeetingProject | null> = this.pageData.project;
  public meeting: Signal<Meeting & { project: PublicMeetingProject }>;
  public currentOccurrence: Signal<MeetingOccurrence | null>;
  // Recurrence rule that drives the cadence badge: the displayed occurrence's own override when
  // present (cadence changed at/after it — LFXV2-2112), otherwise the series rule. NOTE: the
  // detail/join view loads the meeting via the live ITX endpoint, which does not currently carry
  // the per-occurrence override (occurrence.recurrence is null there), so this resolves to the
  // top-level rule until that backend path stamps the effective recurrence. Forward-compatible.
  public displayRecurrence: Signal<MeetingRecurrence | null>;
  // Full series timeline (past + future) fetched from the public occurrences endpoint for recurring meetings.
  private seriesOccurrences: Signal<PublicMeetingOccurrencesResponse>;
  private occurrenceContext: Signal<{ sorted: OccurrenceNavItem[]; currentIdx: number }>;
  protected previousOccurrenceUrl: Signal<string | null>;
  protected nextOccurrenceUrl: Signal<string | null>;
  protected occurrenceLabel: Signal<string | null>;
  public meetingTypeBadge: Signal<{
    severity: TagSeverity;
    styleClass: string;
    icon?: string;
    text: string;
  } | null>;
  public returnTo: Signal<string | undefined>;
  public password: Signal<string | null> = this.pageData.password;
  /**
   * The password only when it is already in this page's own address bar.
   * @description Narrower than `password` on purpose: it answers "is this secret already
   * exposed here?", which is the only thing that makes writing it into another link harmless.
   * `buildOccurrenceUrl` reads this, never `password`.
   */
  private urlPassword: Signal<string | null> = this.pageData.urlPassword;
  public canJoinMeeting: Signal<boolean>;
  public fetchedJoinUrl: Signal<string | undefined>;
  public isLoadingJoinUrl: WritableSignal<boolean> = signal<boolean>(false);
  /** True while the edit-start read for the Edit Occurrence dialog is in flight. */
  protected readonly isOpeningReschedule: WritableSignal<boolean> = signal<boolean>(false);
  public joinUrlError: WritableSignal<string | null> = signal<string | null>(null);
  public joinUrlErrorCode: WritableSignal<string | null> = signal<string | null>(null);
  public attachments: Signal<MeetingAttachment[]>;
  public messageSeverity: Signal<'success' | 'info' | 'warn'>;
  public messageIcon: Signal<string>;
  public alertMessage: Signal<string>;
  private hasAutoJoined: WritableSignal<boolean> = signal<boolean>(false);
  /** True when `zoom_redirect=false` is on the URL — suppresses automatic Zoom open. */
  private readonly zoomRedirectDisabled: Signal<boolean>;
  public showRegistrants: WritableSignal<boolean> = signal<boolean>(false);
  // The guest list loads only once someone opens it (Show Members or the RSVP card's Add), not on page load (#6978),
  // and only for the date it was opened on: another date waits until it is opened there (#7197).
  protected rosterRequested: WritableSignal<boolean>;
  public showGuestForm: WritableSignal<boolean> = signal<boolean>(false);
  // Wall clock for the time-gated UI: the join window (canJoinMeeting) and "has ended" (isPastMeeting). Nothing else makes
  // those re-run as time passes, so a page left open across T-10 kept a disabled Join until reload. Deliberately NOT read by
  // currentOccurrence: the shown occurrence never rolls over in place, because that would refetch the RSVP and roster.
  // Browser-only, see MeetingPageDataService.startClock().
  private readonly clock: Signal<number> = this.pageData.clock;
  // Start of the occurrence the page shows (the same source as its own date and time), or null when there is none.
  private readonly shownStart: Signal<string | null> = computed(() => {
    const start = this.currentOccurrence()?.start_time || this.meeting()?.start_time;
    return start && !Number.isNaN(Date.parse(start)) ? start : null;
  });
  // Sticky bar (#4862), signed-in viewers with full access to an upcoming or in-progress meeting only: anonymous and
  // password-only guests never learn the start time (the public projection strips it), so nothing time-related may be shown.
  protected readonly showStickyBar: Signal<boolean> = this.initShowStickyBar();
  // Primary action in the bar: Resend Invite for an invitee (the page's own self-resend), else Subscribe to the project feed.
  protected readonly stickyBarAction: Signal<'resend' | 'subscribe' | null> = this.initStickyBarAction();
  // The phone bar carries Resend Invite, so the page's own copy is hidden below `sm:` (like the inline Join) to avoid two.
  protected readonly stickyBarOffersResend: Signal<boolean> = computed(() => this.showStickyBar() && this.stickyBarAction() === 'resend');
  // The project whose public calendar feed Subscribe opens.
  protected readonly calendarProjectUid: Signal<string> = computed(() => this.project()?.uid || this.meeting()?.project_uid || '');
  // The bar yields to full-screen overlays (the guests drawer covers the viewport) and the materials drawer.
  protected readonly stickyBarSuppressed: Signal<boolean> = computed(
    () => this.showRegistrants() || this.materialsDrawerVisible() || this.messageDrawerVisible() || this.resendDialogVisible()
  );
  // "Join opens 11:50 AM", in the viewer's zone; the date is added when the window opens on a different day. Waits for the zone
  // (resolved after first render) so server and client markup agree.
  protected readonly joinUnlockLabel: Signal<string> = this.initJoinUnlockLabel();
  // Bumped immediately when a guest is added so the count in the RSVP card doesn't lag the
  // async query-service indexing. Floored back to 0 once the registrants refetch absorbs the
  // newly-added rows (see additionalRegistrantsCount computed below).
  private optimisticAdditional = signal(0);
  public materialsDrawerVisible = signal(false);
  public messageDrawerVisible = signal(false);
  public resendDialogVisible = signal(false);
  protected showAllFiles = signal(false);
  // Single gate for the host-key callout: BFF authorized (can_view_host_key + key sent) and inside the
  // 70-min pre / 40-min post window applied server-side. The frontend trusts the BFF's flag directly.
  protected readonly hostKeyVisible: Signal<boolean> = computed(() => isHostKeyVisible(this.meeting()));
  protected readonly canManageOccurrence: Signal<boolean> = this.initCanManageOccurrence();
  protected readonly canMessageGuests: Signal<boolean> = this.initCanMessageGuests();
  protected visibleFiles = computed(() => (this.showAllFiles() ? this.materialFiles() : this.materialFiles().slice(0, 5)));
  protected hasMoreFiles = computed(() => this.materialFiles().length > 5);
  // Authoritative "view as past" flag derived from the hyphenated occurrence ID URL pattern —
  // when true, always show past-meeting UI regardless of clock. isPastMeeting remains as the
  // time-based fallback for non-hyphenated URLs where past-ness is only knowable from the clock.
  protected loadedViaPastMeetingId: Signal<boolean> = this.pageData.loadedViaPastMeetingId;
  protected pastMeetingFullAccess: Signal<boolean> = this.pageData.pastMeetingFullAccess;
  // Mirrors pastMeetingFullAccess for the live/upcoming meeting path — false whenever a private
  // meeting was only reached via its shared password link (anonymous or guest), gating agenda,
  // materials, and date/time from both unauthenticated and guest-only viewers.
  protected liveMeetingFullAccess: Signal<boolean> = this.pageData.liveMeetingFullAccess;
  // Server-computed join-window result for the live/upcoming meeting path when not full access —
  // the anonymous/guest response strips start_time/early_join_time_minutes, so the client can't run
  // its own canJoinMeeting() timing check; this substitutes the server's isWithinJoinWindow() result.
  protected liveMeetingCanJoin: Signal<boolean> = this.pageData.liveMeetingCanJoin;
  // Set when the meeting fetch settles with an error that doesn't navigate away (e.g. a 5xx or
  // network failure) — 404/403/400 already redirect to /meetings/not-found, so this only covers
  // the terminal, non-navigating case where the skeleton would otherwise spin forever (GH-2041).
  protected meetingLoadFailed: Signal<boolean> = this.pageData.meetingLoadFailed;
  // False right after navigating to a different `/meetings/:id` until that route's fetch settles.
  // `toSignal` retains `meeting()`'s last emission across both a failing `catchError`'s `EMPTY` and
  // an in-flight new-route fetch, so without this the template would keep rendering the PREVIOUS
  // meeting (incl. its `host_key`/join links) under the new URL — either as a stale error state, or
  // as stale *success* content while the new route is still pending (copilot review on #2046).
  // Gates both the error branch (so a same-route background refresh failure, dealako review on
  // #2046, still doesn't tear down the page) and the success branch (so cross-meeting navigation
  // shows the skeleton, not meeting A's content, until meeting B resolves).
  protected meetingMatchesRoute: Signal<boolean> = this.pageData.meetingMatchesRoute;
  // Re-reads the series timeline after an organizer moves or cancels an occurrence; the timeline is
  // otherwise fetched once per series and would keep the occurrence at its old slot.
  private seriesOccurrencesRefresh$ = new BehaviorSubject<void>(undefined);
  private pastMeetingAttachmentsRefresh$ = new BehaviorSubject<void>(undefined);
  // Fires after a restore, so the recording and transcript are fetched again with their links back.
  private pastMeetingArtifactsRefresh$ = new BehaviorSubject<void>(undefined);
  // Set immediately on self-registration success so the UI responds before the meeting refetch
  // settles the invited flag (query-service indexing lag).
  private optimisticInvited = signal(false);
  // Where a removal came from: the page itself, or the link in an invite email or calendar event.
  private leaveSource = signal<MeetingRemovalSource>('meeting-join');
  // True once the user has removed themselves from the meeting on screen, so the UI responds before the meeting
  // refetch settles the invited flag (same query-service indexing lag, in the other direction). Keyed by meeting
  // id in the service, so a page that stays mounted across meetings never carries one meeting's removal to another.
  private optimisticLeft = computed(() => this.meetingService.removedRegistrationMeetingIds().has(this.meeting()?.id ?? ''));
  public leavingMeeting = signal(false);
  public resendingInvite = computed(() => this.inviteResend.isResendingOwn(this.meeting()?.id));
  private readonly optimisticDeletedUids = signal(new Set<string>());
  private readonly optimisticAddedAttachments = signal<PastMeetingAttachment[]>([]);
  public emailError: Signal<boolean>;

  public meetingTitle: Signal<string>;
  public meetingDescription: Signal<string>;
  public hasAiCompanion: Signal<boolean>;
  public showAiSummaryBadge: Signal<boolean>;
  public mobileTimezoneAbbreviation: Signal<string>;
  public mobileScheduledTimezoneLabel: Signal<string>;
  public mobileContextLabel: Signal<string>;
  public mobileOrganizerLabel: Signal<string>;
  protected isPastMeeting: Signal<boolean>;
  // Gates agenda, materials, and date/time rendering for both the past-meeting and live-meeting
  // paths — picks whichever full-access flag matches how the current meeting() was loaded.
  protected canViewMeetingDetails = computed(() => (this.loadedViaPastMeetingId() ? this.pastMeetingFullAccess() : this.liveMeetingFullAccess()));
  protected pastMeetingSummary: WritableSignal<PastMeetingSummary | null>;
  protected hasSummaryContent: Signal<boolean>;
  protected summaryAwaitingApproval: Signal<boolean>;
  private pastMeetingRecording: Signal<PastMeetingRecording | null>;
  protected pastMeetingAttachments: Signal<PastMeetingAttachment[]>;
  protected primaryRecordingUrl: Signal<string | null>;
  private pastMeetingTranscript: Signal<PastMeetingTranscript | null>;
  protected transcriptUrl: Signal<string | null>;
  // Artifacts the organizer deleted on this page, keyed `kind:pastMeetingResourceId` so another meeting never inherits one.
  private readonly deletedArtifactKeys = signal<ReadonlySet<string>>(new Set());
  // Deleted artifacts keep a disabled button: deleted on this page, fetched as a tombstone, or flagged by the past meetings feed.
  protected recordingDeleted = computed(
    () =>
      !this.isArtifactRestoredHere('recording') &&
      (this.isArtifactDeletedHere('recording') ||
        isPastMeetingArtifactDeleted(this.pastMeetingRecording()) ||
        !!(this.meeting() as Partial<PastMeeting> | undefined)?.recording_deleted)
  );
  // A restored recording whose link the search index has not returned yet keeps a disabled button instead of vanishing.
  protected recordingPending = computed(
    () =>
      this.isArtifactRestoredHere('recording') && !this.primaryRecordingUrl() && this.meetingService.isRestoredRecordingLinkPending(this.artifactResourceId())
  );
  protected readonly recordingPendingTooltip = RESTORED_RECORDING_PENDING_TOOLTIP;
  protected summaryDeleted = computed(
    () =>
      this.isArtifactDeletedHere('summary') ||
      isPastMeetingArtifactDeleted(this.pastMeetingSummary()) ||
      !!(this.meeting() as Partial<PastMeeting> | undefined)?.ai_summary_deleted
  );
  protected transcriptDeleted = computed(
    () => !this.isArtifactRestoredHere('transcript') && (this.isArtifactDeletedHere('transcript') || isPastMeetingArtifactDeleted(this.pastMeetingTranscript()))
  );
  // An organizer's delete of the artifact is in flight.
  protected recordingDeleting = computed(() => this.artifactDelete.isDeleting('recording', this.artifactResourceId()));
  protected summaryDeleting = computed(() => this.artifactDelete.isDeleting('summary', this.artifactResourceId()));
  // An organizer's restore of the artifact is in flight.
  protected recordingRestoring = computed(() => this.artifactRestore.isRestoring('recording', this.artifactResourceId()));
  protected transcriptRestoring = computed(() => this.artifactRestore.isRestoring('transcript', this.artifactResourceId()));
  protected transcriptDeleting = computed(() => this.artifactDelete.isDeleting('transcript', this.artifactResourceId()));
  // The id the artifacts were fetched by, so a delete or a local "deleted" mark addresses the same resource.
  private artifactResourceId = computed(() => {
    const meeting = this.meeting();
    return meeting ? getPastMeetingResourceId(meeting) : '';
  });
  // Only the meeting organizer may delete a past meeting's recording, transcript or AI summary.
  protected canDeleteArtifacts = computed(() => !!this.meeting()?.organizer && !!this.artifactResourceId());
  // Review status on the organizer's split AI summary button, matching the plain button's Approved / Pending pill.
  protected summaryBadge: Signal<PastMeetingSummaryStatusBadge | null> = computed(() => {
    if (this.pastMeetingSummary()?.approved) return { label: 'Approved', severity: 'success' };
    if (this.summaryAwaitingApproval()) return { label: 'Pending', severity: 'warn' };
    return null;
  });
  protected readonly recordingDeletedTooltip = getPastMeetingArtifactDeletedTooltip('recording');
  protected readonly summaryDeletedTooltip = getPastMeetingArtifactDeletedTooltip('summary');
  protected readonly transcriptDeletedTooltip = getPastMeetingArtifactDeletedTooltip('transcript');
  // Past meetings badge on a real fetched recording; upcoming keep the recording_enabled config flag.
  protected showRecordingBadge = computed(() => (this.loadedViaPastMeetingId() ? !!this.primaryRecordingUrl() : !!this.meeting()?.recording_enabled));
  // Returns meeting_and_occurrence_id when set (occurrences use a composite key for attachment API calls).
  protected pastMeetingResourceId = computed(() => (this.loadedViaPastMeetingId() && this.meeting() ? getPastMeetingResourceId(this.meeting()!) : undefined));
  // A live meeting's materials span every date; the page shows one occurrence, so another date's materials are dropped.
  protected currentAttachments = computed(() =>
    this.pastMeetingFullAccess()
      ? this.pastMeetingAttachments()
      : filterAttachmentsForOccurrence(
          // Scope changes saved in this session are overlaid because a refetch can still return the old scope while the query service catches up.
          applyAttachmentScopeOverrides(
            applyMeetingAttachmentChanges(this.attachments(), this.meetingService.attachmentChanges().get(this.meeting()?.id ?? '')),
            this.meetingService.attachmentScopeOverrides()
          ),
          this.currentOccurrence()?.occurrence_id
        )
  );
  // Materials carry a scope worth showing only on an upcoming recurring meeting, where each is for one date or the series.
  protected showAttachmentScopes = computed(() => !this.pastMeetingFullAccess() && !!this.meeting()?.recurrence);
  // Each listed attachment's scope, keyed by uid, so the template reads a value instead of calling a method per row.
  protected attachmentScopes = computed(
    () => new Map(this.currentAttachments().map((attachment) => [attachment.uid, getAttachmentScope(attachment as MeetingAttachment)] as const))
  );
  // The occurrence the materials drawer manages: the one this page shows, for an upcoming recurring meeting.
  protected attachmentOccurrence = computed(() => (this.showAttachmentScopes() && !this.loadedViaPastMeetingId() ? this.currentOccurrence() : null));
  // False once the shown occurrence is cancelled or past, where the service would reject a scope.
  protected canScopeToOccurrence = computed(() => {
    const meeting = this.meeting();
    return !!meeting && !!this.attachmentOccurrence() && canScopeAttachmentToOccurrence(meeting, this.currentOccurrence());
  });
  protected materialFiles = computed(() => this.currentAttachments().filter((a) => a.type === 'file'));
  protected materialLinks = computed(() => this.currentAttachments().filter((a) => a.type === 'link'));
  protected hasRecentlyUpdatedMaterials = computed(() => {
    const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
    const sevenDaysAgo = new Date(Date.now() - SEVEN_DAYS_MS);
    return this.currentAttachments().some((a) => a.updated_at && new Date(a.updated_at) > sevenDaysAgo);
  });
  // RSVP summary counts from meeting object
  protected rsvpAcceptedCount = computed(() => this.meeting()?.registrants_accepted_count ?? 0);
  protected rsvpDeclinedCount = computed(() => this.meeting()?.registrants_declined_count ?? 0);
  protected rsvpPendingCount = computed(() => this.meeting()?.registrants_pending_count ?? 0);
  protected inviteResponsesEnabled = computed(() => isMeetingInviteResponsesEnabled(this.meeting()));
  protected hasRsvpData = computed(
    () => this.inviteResponsesEnabled() && (this.rsvpAcceptedCount() > 0 || this.rsvpDeclinedCount() > 0 || this.rsvpPendingCount() > 0)
  );
  protected userInitials = computed(() => {
    const name = this.user()?.name || 'User';
    return name.substring(0, 2).toUpperCase();
  });
  protected isMobileViewport = signal(false);
  // Null on the server and until hydration resolves the browser timezone — the badge shows a skeleton while null.
  protected userTimezone = signal<string | null>(null);
  protected drawerPosition = computed(() => (this.isMobileViewport() ? 'bottom' : 'right') as 'bottom' | 'right');
  // Parent project (foundation) for context display — read straight off the response (LFXV2-3266),
  // resolved server-side rather than fetched here.
  protected parentProject: Signal<PublicMeetingParentProject | null>;
  // Registrant list, fetched only when the user is the meeting organizer or invited.
  // Pre-loaded with the meeting so the Show Members drawer renders instantly from cache.
  protected registrants: Signal<MeetingRegistrant[]>;
  // Starts true so the RSVP card (which now derives its own `loading` from this signal) shows a
  // skeleton on first paint instead of a premature "0 of 0" — cleared once the initial fetch
  // resolves, including the early-return branches that never issue a request (GH-1731).
  protected registrantsLoading: WritableSignal<boolean> = signal(true);
  // A stale or empty fallback is not a confirmed roster for duplicate-sensitive guest actions.
  protected readonly registrantsLoadFailed: WritableSignal<boolean> = signal(false);
  // Re-fires the registrants fetch (e.g. after a guest is added from the drawer).
  private registrantsRefresh$ = new BehaviorSubject<void>(undefined);
  // Snapshot of the roster size immediately before a refresh was requested — lets the refetch
  // tell whether it has absorbed the newly-added rows without needing a separate counts fetch.
  private rosterCountBeforeAdd = signal<number | null>(null);
  // Meeting+occurrence key the last successful registrants fetch belongs to. A failed refetch's
  // catchError only falls back to the last-known roster when this still matches the meeting AND
  // occurrence it was fetching for. Meeting alone isn't enough: the roster carries per-occurrence
  // `rsvp` data (the fetch passes `include_rsvp=true` with the resolved occurrence id), so a
  // fallback after switching occurrences within the same series would show accepted/declined
  // chips from the wrong occurrence even though the underlying registrant rows are still valid.
  // Also guards the original case — the component is reused across in-place `meetings/:id`
  // navigations, so a stale key (different meeting entirely) must fall back to an empty list
  // instead of leaking a previous meeting's roster into the new one.
  private registrantsRosterKey = signal<string | null>(null);
  // True once the guest list for the shown meeting+occurrence has loaded (see `registrantsRosterKey`).
  protected rosterLoaded = computed(() => {
    const meeting = this.meeting();
    if (!meeting?.id) return false;
    const occurrenceId = resolveRsvpOccurrenceId(meeting, { occurrence: this.currentOccurrence() });
    return this.registrantsRosterKey() === this.buildRegistrantsRosterKey(meeting.id, occurrenceId);
  });
  // Counts from actual data: the loaded guest list, else the server's count-only total (#6978). Null when
  // neither is known, so the page never claims "0 invited" for a meeting whose count failed to load.
  protected totalInvitees = computed<number | null>(() =>
    this.canViewGuests() && this.rosterLoaded() ? this.registrants().length : (this.meeting()?.registrant_count ?? null)
  );
  // The invitee summary shows the count when known, and still offers Show Members to guest-list viewers when it is not.
  protected showInviteeSummary = computed(() => {
    const total = this.totalInvitees();
    return !this.isPastMeeting() && (total === null ? this.authenticated() && this.canViewGuests() : total > 0);
  });
  protected inviteeSummaryLabel = computed(() => {
    const total = this.totalInvitees();
    return total === null ? 'Show guests' : `${total} invited`;
  });
  // The roster the child component holds is now the base count — this pad is purely optimistic,
  // covering the window between an add and the query-service refetch catching up.
  public additionalRegistrantsCount = computed(() => this.optimisticAdditional());
  // Past meeting participants (fetched from API for attendance stats)
  protected pastMeetingParticipants: Signal<PastMeetingParticipant[]>;
  // Host source for the organizer chip: registrants for upcoming, participants for past (the
  // upcoming registrants signal is empty on past join pages), so the chip and the participants
  // drawer resolve organizers from the same people.
  // Before the guest list loads, the meeting response's host rows stand in for it (#6978), on past pages too.
  protected organizerChipHosts = computed<MeetingHostCandidate[]>(() => {
    if (this.isPastMeeting()) {
      const participants = this.pastMeetingParticipants();
      return participants.length ? participants : (this.meeting()?.roster_hosts ?? []);
    }
    return this.rosterLoaded() ? this.registrants() : (this.meeting()?.roster_hosts ?? []);
  });
  // Past meeting attendance stats: derived from the participants when the viewer gets them, else
  // the server's counts — the participants endpoint hides the rows from viewers not on them.
  protected participantCount = computed(() => this.pastMeetingParticipants().length || (this.meeting()?.participant_count ?? 0));
  protected attendedCount = computed(() => {
    const participants = this.pastMeetingParticipants();
    return participants.length ? participants.filter((p) => p.is_attended).length : (this.meeting()?.attended_count ?? 0);
  });
  protected absentCount = computed(() => this.participantCount() - this.attendedCount());
  protected invitedCount = computed(() => {
    const participants = this.pastMeetingParticipants();
    return participants.length ? participants.filter((p) => p.is_invited).length : (this.meeting()?.individual_registrants_count ?? 0);
  });
  protected attendancePercentage = computed(() => {
    const total = this.participantCount();
    const attended = this.attendedCount();
    return total > 0 ? Math.round((attended / total) * 100) : 0;
  });
  protected hasAttendanceData = computed(() => this.isPastMeeting() && this.participantCount() > 0);
  // Computed signals for invited/registration status
  public isInvited: Signal<boolean>;
  public effectivelyInvited: Signal<boolean>;
  public canLeaveMeeting: Signal<boolean>;
  public canResendInvite: Signal<boolean>;
  // Matches the BFF roster gate: an invitee sees the other guests only when the organizer shares them.
  protected attendeeListShared = computed(() => isMeetingAttendeeListShared(this.meeting()));
  // The server withholds the guest list from a verified-alias-only invitee until they register on this page (#6978).
  protected canViewGuests = computed(
    () =>
      !!this.meeting()?.organizer ||
      ((this.meeting()?.can_view_guests !== false || this.optimisticInvited()) && this.effectivelyInvited() && this.attendeeListShared())
  );
  public canRegisterForMeeting: Signal<boolean>;
  // Invited organizers respond directly alongside their guest overview.
  public canRespondAsOrganizer: Signal<boolean>;

  // Current user's RSVP for this meeting (null when not responded). Fetched at this level so a
  // confirmed organizer response reaches the guest overview and leaving can clear its registration.
  public currentUserRsvp: Signal<MeetingRsvp | null>;
  // The viewer's own RSVPs from the meeting response (#6978), or null when absent or loaded for another subject.
  protected knownViewerRsvps: Signal<MeetingRsvp[] | null>;
  protected viewerRsvpsBound: Signal<boolean>;
  public overviewConfirmedRsvps: Signal<MeetingRsvp[]>;
  // Emits the freshly-submitted RSVP from the button-group so the chip updates immediately,
  // bypassing any query-service indexing lag that would otherwise return stale data on refetch.
  private readonly rsvpUpdateTrigger$ = new Subject<MeetingRsvp | null>();
  // Monotonic counter bumped on every manual RSVP update. Captured at fetch dispatch time and
  // checked on response; if it has advanced, the server response is stale relative to a newer
  // optimistic update and is dropped so the chip doesn't revert.
  private rsvpUpdateCounter = 0;

  // Form value signals for reactivity
  public formValues: Signal<{ name: string; email: string; organization: string }>;

  public constructor() {
    // Navigating away destroys the page with the drawer possibly still open; never strand the launcher hidden.
    this.destroyRef.onDestroy(() => {
      this.overlayState.unregister(this.registrantsOverlayId);
      this.overlayState.unregister(this.materialsOverlayId);
    });
    // Initialize all class variables
    this.authenticated = this.userService.authenticated;

    // Seeds from TransferState and sets the password before `meeting` is exposed: `initializeSeriesOccurrences()`
    // subscribes to it immediately and must send a password-gated recurring meeting's password.
    // An in-place /meetings/:id -> /meetings/:other keeps this component alive but unmounts the
    // drawer, so close it or its overlay registration keeps the support launcher hidden.
    // The message drawer and resend dialog close too, so their flags do not keep the mobile action bar hidden on the next meeting.
    this.meeting = this.pageData.load(() => {
      this.showRegistrants.set(false);
      // Unset on the first call, which `load` makes before the latch exists; nothing has been requested by then.
      this.rosterRequested?.set(false);
      this.messageDrawerVisible.set(false);
      this.resendDialogVisible.set(false);
    });
    this.viewerRsvpsBound = this.initializeViewerRsvpsBound();
    this.knownViewerRsvps = this.initializeKnownViewerRsvps();
    this.currentOccurrence = this.initializeCurrentOccurrence();
    this.rosterRequested = this.initializeRosterRequested();
    this.displayRecurrence = computed(() => resolveOccurrenceRecurrence(this.meeting(), this.currentOccurrence()));
    this.seriesOccurrences = this.initializeSeriesOccurrences();
    this.occurrenceContext = this.initializeOccurrenceContext();
    this.previousOccurrenceUrl = this.initializePreviousOccurrenceUrl();
    this.nextOccurrenceUrl = this.initializeNextOccurrenceUrl();
    this.occurrenceLabel = this.initializeOccurrenceLabel();
    this.joinForm = this.initializeJoinForm();
    this.formValues = this.initializeFormValues();
    this.meetingTypeBadge = this.initializeMeetingTypeBadge();

    this.meetingTitle = this.initializeMeetingTitle();
    bindLfxDocumentTitle(this.meetingTitle);
    this.meetingDescription = this.initializeMeetingDescription();
    this.hasAiCompanion = this.initializeHasAiCompanion();
    this.showAiSummaryBadge = this.initializeShowAiSummaryBadge();
    this.mobileTimezoneAbbreviation = this.initializeMobileTimezoneAbbreviation();
    this.mobileScheduledTimezoneLabel = this.initializeMobileScheduledTimezoneLabel();
    this.mobileContextLabel = this.initializeMobileContextLabel();
    this.mobileOrganizerLabel = this.initializeMobileOrganizerLabel();
    this.isPastMeeting = this.initializeIsPastMeeting();
    this.pastMeetingSummary = this.initializePastMeetingSummary();
    this.hasSummaryContent = this.initializeHasSummaryContent();
    this.summaryAwaitingApproval = this.initializeSummaryAwaitingApproval();
    this.pastMeetingRecording = this.initializePastMeetingRecording();
    const pastMeetingAttachmentsRaw = this.initializePastMeetingAttachments();
    this.pastMeetingAttachments = computed(() => {
      const deleted = this.optimisticDeletedUids();
      const added = this.optimisticAddedAttachments();
      const raw = pastMeetingAttachmentsRaw();
      const rawUids = new Set(raw.map((a) => a.uid));
      const filtered = deleted.size > 0 ? raw.filter((a) => !deleted.has(a.uid)) : raw;
      // Prepend optimistic additions not yet confirmed by the server
      const pending = added.filter((a) => !rawUids.has(a.uid) && !deleted.has(a.uid));
      return pending.length > 0 ? [...pending, ...filtered] : filtered;
    });
    // Clear optimistic state when navigating to a different past meeting so stale
    // entries from the previous meeting don't bleed into the next one's attachment list.
    toObservable(this.pastMeetingResourceId)
      .pipe(distinctUntilChanged(), skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.optimisticDeletedUids.set(new Set());
        this.optimisticAddedAttachments.set([]);
      });

    // Reset post-registration optimistic flag when navigating to a different meeting so a
    // previous registration doesn't grant registrant-list access for an unrelated meeting.
    // Use getMeetingSeriesUid (not meeting.id) because past-occurrence composite ids differ
    // from the live-series uid — occurrence navigation must not clear the flag. Also clear the
    // guest-add pad/snapshot so a pending count from the previous meeting doesn't leak into
    // the next one's total.
    toObservable(this.meeting)
      .pipe(
        map((m) => (m ? getMeetingSeriesUid(m) : undefined)),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.optimisticInvited.set(false);
        this.optimisticAdditional.set(0);
        this.rosterCountBeforeAdd.set(null);
      });

    this.primaryRecordingUrl = this.initializePrimaryRecordingUrl();
    this.pastMeetingTranscript = this.initializePastMeetingTranscript();
    this.transcriptUrl = computed(() => getPastMeetingTranscriptUrl(this.pastMeetingTranscript()));
    this.pastMeetingParticipants = this.initializePastMeetingParticipants();

    // Initialize invited/registration signals
    this.isInvited = this.initializeIsInvited();
    this.effectivelyInvited = computed(() => (this.isInvited() && !this.optimisticLeft()) || this.optimisticInvited());
    this.canLeaveMeeting = computed(() => this.effectivelyInvited());
    // Resending goes to the viewer's own registrant row, so it is offered under the same rule as removing it.
    this.canResendInvite = computed(() => this.canLeaveMeeting());
    this.canRegisterForMeeting = this.initializeCanRegisterForMeeting();
    this.canRespondAsOrganizer = this.initializeCanRespondAsOrganizer();
    this.currentUserRsvp = this.initializeCurrentUserRsvp();
    this.overviewConfirmedRsvps = this.initializeOverviewConfirmedRsvps();

    this.returnTo = this.initializeReturnTo();
    this.canJoinMeeting = this.initializeCanJoinMeeting();
    this.fetchedJoinUrl = this.initializeFetchedJoinUrl();
    this.zoomRedirectDisabled = toSignal(this.activatedRoute.queryParamMap.pipe(map((params) => params.get('zoom_redirect')?.toLowerCase() === 'false')), {
      initialValue: this.activatedRoute.snapshot.queryParamMap.get('zoom_redirect')?.toLowerCase() === 'false',
    });
    this.attachments = this.initializeAttachments();
    this.messageSeverity = this.initializeMessageSeverity();
    this.messageIcon = this.initializeMessageIcon();
    this.alertMessage = this.initializeAlertMessage();
    this.emailError = this.initializeEmailError();
    this.registrants = this.initializeRegistrants();
    this.parentProject = this.initializeParentProject();
    this.initializeAutoJoin();
    this.initializeLeaveFromLink();
    this.pageData.trackPageview();

    // Runs after first render so the SSR skeleton hydrates before swapping to the timezone tag.
    afterNextRender(() => {
      this.userTimezone.set(getUserTimezone());
    });

    // Drive the launcher from the same signal the drawer's [(visible)] binds to, so every close path
    // (header X, Esc, mask click, programmatic set(false)) unregisters. PrimeNG's onHide is not
    // reliable here: it fires after the leave animation, which never completes when the drawer is
    // removed first, and that left the launcher hidden for good. Declared last in the constructor:
    // toObservable() schedules an effect, and creating it before the data pipeline above reorders the
    // effects the page depends on (33 existing specs fail).
    toObservable(this.showRegistrants)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((open) => {
        if (open) {
          this.overlayState.register(this.registrantsOverlayId);
        } else {
          this.overlayState.unregister(this.registrantsOverlayId);
        }
      });
    // Same for the materials drawer: it is bottom-anchored on phones, where the launcher would otherwise sit on top of it.
    toObservable(this.materialsDrawerVisible)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((open) => {
        if (open) {
          this.overlayState.register(this.materialsOverlayId);
        } else {
          this.overlayState.unregister(this.materialsOverlayId);
        }
      });
  }

  public ngOnInit(): void {
    if (typeof window !== 'undefined') {
      const mql = window.matchMedia('(max-width: 639px)'); // Matches Tailwind sm: breakpoint (640px)
      this.isMobileViewport.set(mql.matches);
      const handler = (e: MediaQueryListEvent) => this.isMobileViewport.set(e.matches);
      mql.addEventListener('change', handler);
      this.destroyRef.onDestroy(() => mql.removeEventListener('change', handler));
    }
    if (isPlatformBrowser(this.platformId)) {
      this.pageData.startClock();
    }
  }

  /** Opens the same iCal subscribe dialog the meetings dashboard uses, so the calendar stays in sync (webcal) instead of importing a snapshot. */
  public onSubscribeCalendar(): void {
    const projectUid = this.calendarProjectUid();
    if (!projectUid) {
      return;
    }
    openProjectIcalSubscribeDialog(this.dialogService, projectUid, this.project()?.name || 'Project');
  }

  public handleCopyLink(): void {
    const meeting = this.meeting();
    const meetingUrl: URL = new URL(environment.urls.home + '/meetings/' + meeting.id);

    // meeting.password is stripped from the anonymous/guest response — fall back to the password
    // this client already validated against the server (query param or composer nav state).
    const password = meeting.password || this.password();
    if (password) {
      meetingUrl.searchParams.set('password', password);
    }
    this.clipboard.copy(meetingUrl.toString());
    this.messageService.add({
      severity: 'success',
      summary: 'Meeting Link Copied',
      detail: 'The meeting link has been copied to your clipboard',
    });
  }

  /**
   * Opens the edit dialog (time, duration, title, agenda) for the occurrence this page is showing.
   * @description The page's own meeting comes from the public endpoint, which carries no ETag, so the
   * dialog is seeded from a fresh detail read instead. That read stores the meeting's ETag, and the
   * occurrence PUT sends it as `If-Match`, so the fields the organizer edits and the revision guarding
   * Save come from the same snapshot. Without it a stale draft could overwrite another organizer's change.
   */
  public rescheduleCurrentOccurrence(): void {
    const occurrenceId = this.currentOccurrence()?.occurrence_id;
    if (!occurrenceId || this.isOpeningReschedule()) {
      return;
    }

    // This page stays mounted across /meetings/:id and ?occurrence= changes, so a late read must not open
    // (or report on) an editor for a meeting or occurrence the organizer has already left.
    const meetingId = this.meeting().id;
    const isStillShown = (): boolean => {
      const shown = this.currentOccurrence()?.occurrence_id;
      return this.meeting()?.id === meetingId && !!shown && (shown === occurrenceId || isSameOccurrenceId(shown, occurrenceId));
    };

    this.isOpeningReschedule.set(true);
    this.meetingService
      .getMeetingDetail(meetingId, { skipCache: true })
      .pipe(
        take(1),
        finalize(() => this.isOpeningReschedule.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (detail) => {
          if (!isStillShown()) {
            return;
          }
          const occurrence = detail.occurrences?.find(
            (candidate) => candidate.occurrence_id === occurrenceId || isSameOccurrenceId(candidate.occurrence_id, occurrenceId)
          );
          if (!occurrence) {
            // Someone moved or cancelled it since this page loaded, so editing the old slot would fail anyway.
            this.messageService.add({
              severity: 'warn',
              summary: 'Occurrence changed',
              detail: 'This occurrence was changed or removed by someone else. Reload the page to see the latest.',
            });
            return;
          }
          this.openRescheduleDialog(detail, occurrence);
        },
        error: () => {
          if (isStillShown()) {
            this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Could not load the occurrence to edit. Please try again.' });
          }
        },
      });
  }

  /** Opens the cancel confirmation for the occurrence this page is showing. */
  public cancelCurrentOccurrence(): void {
    const meeting = this.meeting();
    const occurrence = this.currentOccurrence();
    if (!occurrence) {
      return;
    }

    const dialogRef = this.dialogService.open(CancelOccurrenceConfirmationComponent, {
      header: 'Cancel Occurrence',
      width: '450px',
      modal: true,
      closable: true,
      dismissableMask: false,
      data: { meeting, occurrence },
    }) as DynamicDialogRef;

    dialogRef.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((result: MeetingCancelOccurrenceResult | undefined) => {
      if (result?.confirmed) {
        this.messageService.add({
          severity: 'success',
          summary: 'Occurrence cancelled',
          detail: 'This occurrence was cancelled. The rest of the series is unchanged.',
        });
        this.showOccurrenceAfterChange(this.nextLiveOccurrenceStartMs());
      } else if (result?.error) {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: result.error });
      }
    });
  }

  public onRegistrantsToggle(): void {
    const meeting = this.meeting();
    if (!meeting.organizer && !meeting.invited && !this.optimisticInvited()) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Show Members is not enabled',
        detail: 'Please contact the meeting organizer to enable show members',
      });
      return;
    }

    if (this.showRegistrants()) {
      this.showRegistrants.set(false);
      return;
    }
    this.openRegistrants();
  }

  /** Opens the guest drawer, loading the guest list the first time (#6978). */
  public openRegistrants(): void {
    this.rosterRequested.set(true);
    this.showRegistrants.set(true);
  }

  public onDrawerHide(): void {
    this.showRegistrants.set(false);
  }

  public onRegistrantsRefreshRequested(addedCount: number): void {
    if (addedCount > 0) {
      // Only snapshot as a real baseline when the current roster is a confirmed, successful fetch
      // for this meeting+occurrence — otherwise `registrants()` may still hold the initial `[]`
      // (roster hasn't loaded yet) or a failure fallback, and reconcileOptimisticPad would treat
      // that unconfirmed value as "absorbed" on the next real fetch, zeroing the pad before the
      // added guests land.
      const meeting = this.meeting();
      const occurrenceId = resolveRsvpOccurrenceId(meeting, { occurrence: this.currentOccurrence() });
      const hasConfirmedRoster = this.registrantsRosterKey() === this.buildRegistrantsRosterKey(meeting.id, occurrenceId);
      this.rosterCountBeforeAdd.set(hasConfirmedRoster ? this.registrants().length : null);
      this.optimisticAdditional.update((c) => c + addedCount);
    }
    this.registrantsRefresh$.next();
  }

  public onEmailErrorClick(): void {
    this.joinUrlError.set(null);
    this.joinUrlErrorCode.set(null);
    this.showGuestForm.set(true);
  }

  public onShowMembersPlaceholder(): void {
    this.messageService.add({ severity: 'info', summary: 'Coming Soon', detail: 'Attendees list will be available soon.', life: 3000 });
  }

  public onRsvpChanged(rsvp: MeetingRsvp): void {
    // rsvp-button-group emits the confirmed RSVP after the POST succeeds. Push it directly into the
    // signal stream so the chip updates instantly, even when the backend polling window times out
    // before the query service has indexed the new RSVP (server would still return stale on refetch).
    if (!this.userService.isMeetingRsvpCurrent(rsvp, this.meeting())) return;
    this.rsvpUpdateTrigger$.next(rsvp);
  }

  public openMaterialsDrawer(): void {
    this.materialsDrawerVisible.set(true);
  }

  public onMaterialsChanged({ deletedUids = [], addedAttachments = [] }: MaterialsChangedEvent = { deletedUids: [], addedAttachments: [] }): void {
    // Immediate refresh + delayed retry: upload writes to meeting-service via ITX,
    // reads come from query-service indexed asynchronously via NATS, so a single
    // immediate fetch can return stale data before the NATS event propagates.
    // Optimistic updates apply immediately; the re-fetch corrects state once indexed.
    if (this.loadedViaPastMeetingId()) {
      if (deletedUids.length > 0) {
        this.optimisticDeletedUids.update((set) => {
          const next = new Set(set);
          deletedUids.forEach((uid) => next.add(uid));
          return next;
        });
        // Remove from optimistic additions too: a link added then deleted in the same
        // drawer session must not reappear once the deletion exclusion is cleared.
        this.optimisticAddedAttachments.update((current) => current.filter((a) => !deletedUids.includes(a.uid)));
      }
      if (addedAttachments.length > 0) {
        this.optimisticAddedAttachments.update((current) => [...addedAttachments, ...current]);
      }
      this.pastMeetingAttachmentsRefresh$.next();
      timer(1000)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.pastMeetingAttachmentsRefresh$.next());
    } else {
      this.pageData.refresh();
      timer(1000)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.pageData.refresh());
    }
  }

  public downloadAttachment(attachment: MeetingAttachment | PastMeetingAttachment): void {
    const download$ = this.loadedViaPastMeetingId()
      ? this.meetingService.getPastMeetingAttachmentDownloadUrl(getPastMeetingResourceId(this.meeting()), attachment.uid)
      : this.meetingService.getMeetingAttachmentDownloadUrl(this.meeting().id, attachment.uid);
    download$.pipe(take(1)).subscribe({
      next: (res) => {
        const newWindow = window.open(res.download_url, '_blank', 'noopener,noreferrer');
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

  public registerForMeeting(): void {
    const meeting = this.meeting();
    const user = this.user();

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
        this.registrantsRefresh$.next();
        this.pageData.refresh();
      }
    });
  }

  /** Counts/roster refresh separately through refreshRequested; self-add also restores invitation controls. */
  public onSelfAdded(meetingId: string): void {
    if (this.meeting()?.id !== meetingId) return;
    this.optimisticInvited.set(true);
    this.meetingService.clearRemovedRegistration(meetingId);
    this.userService.refreshUserMeetings(false);
    this.pageData.refresh();
  }

  public onSelfRemoved(result: MeetingSelfRegistrationRemovalEvent): void {
    const meetingId = result.meeting_id;
    if (this.meeting()?.id !== meetingId) return;
    const subject = this.userService.user()?.sub || this.userService.viewerUsername() || this.userService.user()?.email || '';
    this.userService.clearConfirmedMeetingRsvps(meetingId, subject, result);
    const stillInvited = result.remaining_registrant_ids.length > 0;
    this.optimisticInvited.set(stillInvited);
    if (stillInvited) {
      this.meetingService.rememberRemovedRegistrants(meetingId, result.removed_registrant_ids);
      const occurrenceId = resolveRsvpOccurrenceId(this.meeting(), { occurrence: this.currentOccurrence() });
      const current = this.currentUserRsvp();
      const candidates = [...this.userService.confirmedMeetingRsvps(meetingId), ...(current ? [current] : [])].filter(
        (rsvp) =>
          !result.removed_registrant_ids.includes(rsvp.registrant_id) &&
          this.userService.isMeetingRsvpCurrent(rsvp, this.meeting()) &&
          (!this.meeting().recurrence || !!occurrenceId || rsvp.scope === 'all')
      );
      this.rsvpUpdateTrigger$.next(selectApplicableRsvp(occurrenceId, candidates));
    } else {
      this.rsvpUpdateTrigger$.next(null);
      this.meetingService.markRegistrationRemoved(meetingId, result.removed_registrant_ids);
    }
    this.userService.refreshUserMeetings(false);
    this.pageData.refresh();
  }

  public confirmLeaveMeeting(): void {
    this.confirmationService.confirm({
      header: 'Remove Yourself',
      // PrimeNG renders a confirmation message as HTML, so the title is escaped.
      message: getMeetingSelfRemovalMessage(escapeHtml(this.meetingTitle()), {
        viaCommittee: this.meeting()?.invited_via_committee,
        organizer: this.meeting()?.organizer,
      }),
      acceptLabel: 'Remove Me',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept: () => this.leaveMeeting(),
      reject: () => this.leaveSource.set('meeting-join'),
    });
  }

  /** Asks before resending, the same way Remove Myself asks before removing; nothing is sent unless the user confirms. */
  public confirmResendInvite(): void {
    this.inviteResend.confirmAndResendOwn(this.confirmationService, this.meeting().id, this.currentOccurrence()?.occurrence_id, this.meetingTitle());
  }

  /** Sets foundation context via ProjectContextService and opens /foundation/overview in a new tab. */
  public navigateToFoundation(): void {
    const parent = this.parentProject();
    const project = this.project();
    const meeting = this.meeting();
    const isTopLevelProject = !project?.parent_uid;
    const uid = parent?.uid || project?.parent_uid || (isTopLevelProject ? project?.uid || meeting?.project_uid : undefined);
    const name = parent?.name || project?.name || meeting?.project_name || '';
    const slug = parent?.slug || project?.slug || '';
    if (uid) {
      this.projectContextService.setFoundation({ uid, name, slug });
      window.open('/foundation/overview', '_blank', 'noopener,noreferrer');
    }
  }

  public openSummaryModal(): void {
    const summary = this.pastMeetingSummary();
    if (!summary) return;

    // Summary reviewers (organizers and hosts: FGA v1_past_meeting#summary_approver) get the editable
    // modal with Edit and Approve; everyone else gets the read-only view below.
    const pastMeetingUid = this.pastMeetingResourceId();
    if (canReviewPastMeetingSummary(this.meeting()) && summary.uid && pastMeetingUid) {
      this.dialogService
        .open(SummaryModalComponent, {
          header: 'Meeting Summary',
          width: '800px',
          modal: true,
          closable: true,
          dismissableMask: true,
          data: {
            summaryContent: summary.summary_data?.edited_content || summary.summary_data?.content || '',
            summaryUid: summary.uid,
            pastMeetingUid,
            meetingTitle: this.meeting()?.title,
            approved: summary.approved,
            readOnly: false,
            // Reflect an edit or approval on the page's badge right away, however the dialog is dismissed.
            // A save can finish after the dialog is dismissed and the page has moved to another meeting; only apply it
            // while the page still shows the summary and past meeting the dialog was opened for.
            onSummaryUpdated: (update: { content: string; approved: boolean }) => {
              if (this.pastMeetingSummary()?.uid !== summary.uid || this.pastMeetingResourceId() !== pastMeetingUid) return;
              this.pastMeetingSummary.set({ ...summary, approved: update.approved, summary_data: { ...summary.summary_data, edited_content: update.content } });
            },
            canDelete: this.canDeleteArtifacts(),
          },
        })
        ?.onClose.pipe(take(1))
        .subscribe((result?: Partial<PastMeetingArtifactDeletedResult>) => this.markArtifactDeleted(result?.deleted, pastMeetingUid));
      return;
    }

    const resourceId = this.artifactResourceId();
    this.dialogService
      .open(MeetingSummaryModalComponent, {
        header: 'AI Summary',
        width: '700px',
        modal: true,
        closable: true,
        dismissableMask: true,
        data: { summary, pastMeetingUid: resourceId, canDelete: this.canDeleteArtifacts() },
      })
      ?.onClose.pipe(take(1))
      .subscribe((result?: PastMeetingArtifactDeletedResult) => this.markArtifactDeleted(result?.deleted, resourceId));
  }

  public openTranscriptModal(): void {
    const meeting = this.meeting();
    if (!meeting) return;

    const pastMeetingUid = getPastMeetingResourceId(meeting);
    this.dialogService
      .open(TranscriptModalComponent, {
        header: 'Transcript',
        width: '700px',
        modal: true,
        closable: true,
        dismissableMask: true,
        data: { pastMeetingUid, meetingTitle: meeting.title, canDelete: this.canDeleteArtifacts() },
      })
      ?.onClose.pipe(take(1))
      .subscribe((result?: PastMeetingArtifactDeletedResult) => this.markArtifactDeleted(result?.deleted, pastMeetingUid));
  }

  /** Confirms with the organizer, then deletes the artifact; its button stays, disabled, with a "deleted" tooltip. */
  public confirmDeleteArtifact(kind: PastMeetingArtifactKind): void {
    const pastMeetingUid = this.artifactResourceId();
    if (!this.canDeleteArtifacts() || !pastMeetingUid) return;
    const summaryUid = this.pastMeetingSummary()?.uid;
    if (kind === 'summary' && !summaryUid) return;
    this.artifactDelete.confirmDelete(this.confirmationService, { kind, pastMeetingUid, summaryUid }, (deleted) =>
      this.markArtifactDeleted(deleted, pastMeetingUid)
    );
  }

  /** Restores the organizer's deleted recording or transcript from Zoom's trash, then fetches it again so its button works. */
  public restoreArtifact(kind: PastMeetingArtifactKind): void {
    const pastMeetingUid = this.artifactResourceId();
    if (!this.canDeleteArtifacts() || !pastMeetingUid || !isPastMeetingArtifactRestorable(kind)) return;
    this.artifactRestore.restore({ kind, pastMeetingUid }, () => this.pastMeetingArtifactsRefresh$.next());
  }

  private openRescheduleDialog(meeting: Meeting, occurrence: MeetingOccurrence): void {
    const dialogRef = this.dialogService.open(RescheduleOccurrenceDialogComponent, {
      header: 'Edit Occurrence',
      width: '520px',
      modal: true,
      closable: true,
      dismissableMask: false,
      data: { meeting, occurrence, maxDuration: MAX_MEETING_DURATION },
    }) as DynamicDialogRef;

    dialogRef.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((result: MeetingRescheduleOccurrenceResult | undefined) => {
      if (!result?.confirmed || !result.start_time) {
        return;
      }

      this.messageService.add({
        severity: 'success',
        summary: 'Occurrence updated',
        detail: 'Only this occurrence was changed. The rest of the series is unchanged.',
      });
      this.showOccurrenceAfterChange(new Date(result.start_time).getTime());
    });
  }

  private initializeAutoJoin(): void {
    // Use toObservable to create an Observable from the signals, then subscribe once
    // This executes only when all conditions are met
    combineLatest([toObservable(this.fetchedJoinUrl), toObservable(this.zoomRedirectDisabled)])
      .pipe(
        // Take only the first emission where we have a valid URL and haven't auto-joined yet
        // Only auto-join for authenticated users using their own email (not guest form)
        filter(([url, zoomRedirectDisabled]) => {
          const authenticated = this.authenticated();
          const user = this.joinIdentity();
          const canJoin = this.canJoinMeeting();
          const alreadyJoined = this.hasAutoJoined();
          const usingGuestForm = this.showGuestForm();

          return (
            !!url &&
            authenticated &&
            !!user &&
            !!user.email &&
            canJoin &&
            !alreadyJoined &&
            !usingGuestForm &&
            !zoomRedirectDisabled &&
            this.pageData.joinWindowOpenAtLoad
          );
        }),
        // Take only the first valid URL
        take(1)
      )
      .subscribe(([url]) => {
        // Mark as auto-joined to prevent multiple attempts
        this.hasAutoJoined.set(true);

        // Open the meeting URL in a new tab
        if (typeof window !== 'undefined' && url) {
          const newWindow = window.open(url, '_blank', 'noopener,noreferrer');

          // With noopener, window.open() may return null even on success
          // Only check if window.closed is explicitly true to detect popup blocking
          if (newWindow !== null && newWindow.closed) {
            // Popup was blocked
            this.messageService.add({
              severity: 'warn',
              summary: 'Popup Blocked',
              detail: 'Your browser blocked the meeting window. Please click the "Join Meeting" button to open it manually.',
              life: 5000,
            });
          } else {
            // Window opened (or likely opened with noopener returning null)
            this.messageService.add({
              severity: 'success',
              summary: 'Meeting Opened',
              detail: "The meeting has been opened in a new tab. If you don't see it, check if popups are blocked.",
              life: 3000,
            });
          }
        }
      });
  }

  /**
   * Re-reads the series after an occurrence was moved or cancelled and points the page at the right one.
   * @description The `occurrence` query param is the occurrence's start instant, and a reschedule gives
   * the occurrence a new one — so it is rewritten to `startMs`. A cancel passes the successor's start,
   * or `null` when there is none so the page falls through to whatever is still active. The explicit refresh covers the case where the
   * URL does not change, which the router treats as a no-op.
   */
  private showOccurrenceAfterChange(startMs: number | null): void {
    void this.router.navigate([], {
      relativeTo: this.activatedRoute,
      queryParams: { occurrence: startMs === null ? null : String(startMs) },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.seriesOccurrencesRefresh$.next();
    this.pageData.refresh();
  }

  private initShowStickyBar(): Signal<boolean> {
    return computed(
      () => this.authenticated() && this.liveMeetingFullAccess() && !this.loadedViaPastMeetingId() && !!this.shownStart() && !this.isPastMeeting()
    );
  }

  private initStickyBarAction(): Signal<'resend' | 'subscribe' | null> {
    return computed(() => {
      if (this.canResendInvite()) {
        return 'resend';
      }
      // The project feed lists public meetings only (private ones are not in it), restricted or not, so it is offered for those alone.
      const inPublicFeed = this.meeting()?.visibility === 'public';
      return inPublicFeed && this.calendarProjectUid() ? 'subscribe' : null;
    });
  }

  // "Join opens 11:50 AM", in the viewer's zone; the date is added when the window opens on a different day. Waits for the
  // zone (resolved after first render) so server and client markup agree.
  private initJoinUnlockLabel(): Signal<string> {
    return computed(() => {
      const start = this.shownStart();
      const timezone = this.userTimezone();
      if (!start || !timezone) {
        return 'Join Meeting';
      }
      const unlockMs = Date.parse(start) - (this.meeting()?.early_join_time_minutes ?? DEFAULT_EARLY_JOIN_TIME) * 60_000;
      const day = (ms: number) => new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: 'numeric', day: 'numeric' }).format(ms);
      const time = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(unlockMs);
      if (day(unlockMs) === day(this.clock())) {
        return `Join opens ${time}`;
      }
      const date = new Intl.DateTimeFormat('en-US', { timeZone: timezone, month: 'short', day: 'numeric' }).format(unlockMs);
      return `Join opens ${date}, ${time}`;
    });
  }

  private initializeCurrentOccurrence(): Signal<MeetingOccurrence | null> {
    return computed(() => this.pageData.resolveOccurrence(this.meeting()));
  }

  /**
   * Uses the full series timeline seeded by join-page server enrichment at hydration.
   * Navigation remains browser-only; fetches only if the seed is missing or a refresh is requested.
   */
  private initializeSeriesOccurrences(): Signal<PublicMeetingOccurrencesResponse> {
    const empty: PublicMeetingOccurrencesResponse = { past: [], future: [] };
    if (isPlatformServer(this.platformId)) {
      return signal(empty).asReadonly();
    }
    return toSignal(
      toObservable(this.meeting).pipe(
        // Recurring meetings always load a timeline (seeded or fetched). Past payloads (composite id ≠ series uid) fetch even
        // without a recurrence rule — the ITX past_meetings payload omits `recurrence` entirely,
        // and the timeline itself reveals whether there is anywhere to navigate.
        filter((meeting) => !!meeting && (!!meeting.recurrence || getMeetingSeriesUid(meeting) !== meeting.id)),
        distinctUntilChanged((a, b) => getMeetingSeriesUid(a) === getMeetingSeriesUid(b)),
        switchMap((meeting) => {
          const seriesUid = getMeetingSeriesUid(meeting);
          // The meeting response carries the timeline on its full-access tiers (#6978); /occurrences is only
          // called without it, or to refresh after an organizer reschedules or cancels a date.
          const seeded = meeting.series_timeline;
          return this.seriesOccurrencesRefresh$.pipe(
            switchMap((_, index) => (index === 0 && seeded ? of(seeded) : this.meetingService.getPublicMeetingOccurrences(seriesUid, this.password())))
          );
        })
      ),
      { initialValue: empty }
    );
  }

  // Upstream enforces `organizer` on both occurrence writes; this only decides whether to offer them.
  private initCanManageOccurrence(): Signal<boolean> {
    return computed(
      () =>
        this.authenticated() &&
        !!this.meeting()?.organizer &&
        !!this.meeting()?.recurrence &&
        !this.loadedViaPastMeetingId() &&
        !this.isPastMeeting() &&
        !!this.currentOccurrence()
    );
  }

  /** Organizers message or bulk-resend to the guests of an upcoming meeting whose shown date is not cancelled (#6840). */
  private initCanMessageGuests(): Signal<boolean> {
    return computed(() => {
      const meeting = this.meeting();
      return (
        this.authenticated() && !!meeting && !this.loadedViaPastMeetingId() && canMessageMeetingGuests(meeting, this.currentOccurrence(), !this.isPastMeeting())
      );
    });
  }

  /**
   * Start instant (ms) of the live occurrence after the one this page is showing, or `null` if none.
   * @description Read before a cancel lands: once the cancelled slot drops out of the timeline, clearing
   * `?occurrence=` would fall back to the series' earliest upcoming occurrence rather than this one's
   * successor. Past records are excluded — they are never a cancel's natural next stop.
   */
  private nextLiveOccurrenceStartMs(): number | null {
    const { sorted, currentIdx } = this.occurrenceContext();
    const next = currentIdx >= 0 ? sorted[currentIdx + 1] : undefined;
    if (!next || next.meeting_and_occurrence_id) {
      return null;
    }
    return new Date(next.start_time).getTime();
  }

  private initializeOccurrenceContext(): Signal<{ sorted: OccurrenceNavItem[]; currentIdx: number }> {
    return computed(() => {
      const meeting = this.meeting();
      if (!meeting) return { sorted: [], currentIdx: -1 };
      // On past pages the payload's occurrences (if any) describe the live series, not the
      // viewed occurrence — the merged timeline below supplies both directions instead.
      const liveOccurrences = !this.loadedViaPastMeetingId() ? getActiveOccurrences(meeting.occurrences ?? [], meeting.cancelled_occurrences) : [];
      const sorted = buildOccurrenceNavTimeline(liveOccurrences, this.seriesOccurrences(), meeting.duration);
      if (sorted.length === 0) return { sorted, currentIdx: -1 };

      const routeId = this.activatedRoute.snapshot.paramMap.get('id') ?? '';
      if (this.loadedViaPastMeetingId()) {
        // The route id IS the composite past-occurrence id — match it directly first
        const idxById = sorted.findIndex((o: OccurrenceNavItem) => o.meeting_and_occurrence_id === routeId);
        if (idxById >= 0) return { sorted, currentIdx: idxById };
      }

      const current = this.currentOccurrence();
      let currentTime: number;
      if (current) {
        currentTime = new Date(current.start_time).getTime();
      } else {
        // For past meetings loaded via /meetings/{id}-{timestamp}, extract timestamp from route
        const parts = routeId.split('-');
        currentTime = parts.length === 2 && /^\d{13}$/.test(parts[1]) ? parseInt(parts[1], 10) : Date.now();
      }
      let currentIdx = sorted.findIndex((o: OccurrenceNavItem) => new Date(o.start_time).getTime() === currentTime);
      if (currentIdx < 0) {
        currentIdx = sorted.findIndex((o: OccurrenceNavItem) => new Date(o.start_time).getTime() >= currentTime);
      }
      if (currentIdx < 0) currentIdx = sorted.length - 1;
      return { sorted, currentIdx };
    });
  }

  private buildOccurrenceUrl(seriesUid: string, occurrence: OccurrenceNavItem): string {
    // `urlPassword`, not `password`: these are plain `href`s, so anything put here lands in the
    // address bar, the history entry and the `Referer` of whatever the next page loads. Forwarding a
    // param that is already visible here changes nothing; forwarding a password the composer handed
    // over in navigation state would publish a secret that was deliberately kept out of the URL.
    // A visitor who arrived that way is asked for the password on the next occurrence instead,
    // exactly as they would be reaching that occurrence from anywhere else.
    const password = this.urlPassword();
    const params = new URLSearchParams();
    if (password) params.set('password', password);
    // Past record: its composite id is the canonical past-meeting URL — never reconstruct from start_time
    if (occurrence.meeting_and_occurrence_id) {
      const base = `/meetings/${occurrence.meeting_and_occurrence_id}`;
      const qs = params.toString();
      return qs ? `${base}?${qs}` : base;
    }
    const timestamp = new Date(occurrence.start_time).getTime();
    const meeting = this.meeting();
    const isPast = hasMeetingEnded(meeting, occurrence);
    if (isPast) {
      const base = `/meetings/${seriesUid}-${timestamp}`;
      const qs = params.toString();
      return qs ? `${base}?${qs}` : base;
    }
    params.set('occurrence', timestamp.toString());
    return `/meetings/${seriesUid}?${params.toString()}`;
  }

  private initializePreviousOccurrenceUrl(): Signal<string | null> {
    return computed(() => {
      const meeting = this.meeting();
      if (!meeting) return null;
      const { sorted, currentIdx } = this.occurrenceContext();
      if (currentIdx <= 0) return null;
      return this.buildOccurrenceUrl(getMeetingSeriesUid(meeting), sorted[currentIdx - 1]);
    });
  }

  private initializeNextOccurrenceUrl(): Signal<string | null> {
    return computed(() => {
      const meeting = this.meeting();
      if (!meeting) return null;
      const { sorted, currentIdx } = this.occurrenceContext();
      if (currentIdx < 0 || currentIdx >= sorted.length - 1) return null;
      return this.buildOccurrenceUrl(getMeetingSeriesUid(meeting), sorted[currentIdx + 1]);
    });
  }

  private initializeOccurrenceLabel(): Signal<string | null> {
    return computed(() => {
      const meeting = this.meeting();
      if (!meeting) return null;
      const { sorted, currentIdx } = this.occurrenceContext();
      if (sorted.length === 0) return null;
      // Payloads without a recurrence rule (e.g. past pages) only surface the nav when the
      // series timeline actually has somewhere to go.
      if (!meeting.recurrence && sorted.length < 2) return null;
      return `${currentIdx + 1} of ${sorted.length}`;
    });
  }

  // Private initialization methods
  private initializeJoinForm(): FormGroup {
    return new FormGroup({
      name: new FormControl<string>(this.user()?.name || '', [Validators.required]),
      email: new FormControl<string>('', [Validators.required, Validators.email]),
      organization: new FormControl<string>(''),
    });
  }

  private initializeFormValues(): Signal<{ name: string; email: string; organization: string }> {
    return toSignal(
      this.joinForm.valueChanges.pipe(
        map(() => ({
          name: this.joinForm.get('name')?.value || '',
          email: this.joinForm.get('email')?.value || '',
          organization: this.joinForm.get('organization')?.value || '',
        }))
      ),
      {
        initialValue: {
          name: this.joinForm.get('name')?.value || '',
          email: this.joinForm.get('email')?.value || '',
          organization: this.joinForm.get('organization')?.value || '',
        },
      }
    );
  }

  private initializeMeetingTypeBadge(): Signal<{
    severity: TagSeverity;
    styleClass: string;
    icon?: string;
    text: string;
  } | null> {
    return computed(() => {
      const meetingType = this.meeting()?.meeting_type;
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

  private initializeReturnTo(): Signal<string | undefined> {
    return computed(() => {
      const meeting = this.meeting();
      const params = new URLSearchParams();

      // meeting.password is stripped from the anonymous/guest response — fall back to the password
      // this client already validated against the server (query param or composer nav state).
      const password = meeting.password || this.password();
      if (password) {
        params.set('password', password);
      }
      const queryString = params.toString();
      return queryString ? `${environment.urls.home}/meetings/${meeting.id}?${queryString}` : `${environment.urls.home}/meetings/${meeting.id}`;
    });
  }

  private initializeCanJoinMeeting(): Signal<boolean> {
    return computed(() => {
      this.clock(); // re-evaluate as time passes (the util reads the real clock)
      // Hyphenated occurrence-ID URL expresses "view as past" intent — never show Join UI.
      if (this.loadedViaPastMeetingId()) return false;
      // Anonymous/guest responses strip the timing fields canJoinMeeting() needs — use the
      // server-computed can_join instead of running the (always-false) client-side timing check.
      if (!this.liveMeetingFullAccess()) return this.liveMeetingCanJoin();
      return canJoinMeeting(this.meeting(), this.currentOccurrence());
    });
  }

  private initializeMessageSeverity(): Signal<'success' | 'info' | 'warn'> {
    return computed(() => {
      const canJoinMeeting = this.canJoinMeeting();

      if (canJoinMeeting) {
        return 'info';
      }
      return 'warn';
    });
  }

  private initializeMessageIcon(): Signal<string> {
    return computed(() => {
      const canJoinMeeting = this.canJoinMeeting();

      if (canJoinMeeting) {
        return 'fa-light fa-check-circle';
      }
      return 'fa-light fa-clock';
    });
  }

  private initializeFetchedJoinUrl(): Signal<string | undefined> {
    return toSignal(
      combineLatest([toObservable(this.canJoinMeeting), this.joinForm.statusChanges.pipe(debounceTime(300), startWith(this.joinForm.status))]).pipe(
        switchMap(([canJoin, formStatus]) => {
          const meeting = this.meeting();
          const authenticated = this.authenticated();
          const user = this.joinIdentity();

          // Reset error state
          this.joinUrlError.set(null);
          this.joinUrlErrorCode.set(null);

          if (isPlatformServer(this.platformId)) {
            this.isLoadingJoinUrl.set(false);
            return of(undefined);
          }

          // Only fetch when meeting is joinable and we have necessary user info
          if (!canJoin || !meeting?.id) {
            this.isLoadingJoinUrl.set(false);
            return of(undefined);
          }

          // Determine email based on authentication status
          let email: string | undefined;

          if (authenticated && !this.showGuestForm()) {
            // For authenticated users, use their email from user profile
            email = user?.email;
            if (!email) {
              this.isLoadingJoinUrl.set(false);
              return of(undefined);
            }
          } else {
            // For unauthenticated users, form must be valid
            if (formStatus !== 'VALID') {
              this.isLoadingJoinUrl.set(false);
              return of(undefined);
            }
            // Use email from form
            email = this.joinForm.get('email')?.value;
            if (!email) {
              this.isLoadingJoinUrl.set(false);
              return of(undefined);
            }
          }

          // Fetch join URL with the determined email
          return this.fetchJoinUrl(meeting, email);
        })
      ),
      { initialValue: undefined }
    );
  }

  private fetchJoinUrl(meeting: Meeting, email: string): Observable<string | undefined> {
    this.isLoadingJoinUrl.set(true);

    // meeting.password is stripped from the anonymous/guest response — fall back to the password
    // this client already validated against the server (query param or composer nav state).
    return this.meetingService.getPublicMeetingJoinUrl(meeting.id, meeting.password || this.password(), { email }).pipe(
      map((res) => {
        this.isLoadingJoinUrl.set(false);
        if (res.link) {
          // For authenticated users, use the user object
          // For guests, pass name and organization from form
          if (this.authenticated()) {
            return buildJoinUrlWithParams(res.link, this.joinIdentity());
          }

          return buildJoinUrlWithParams(res.link, null, {
            name: this.joinForm.get('name')?.value,
            organization: this.joinForm.get('organization')?.value,
          });
        }
        return undefined;
      }),
      catchError((error) => {
        this.isLoadingJoinUrl.set(false);
        this.joinUrlError.set(error?.error?.error || 'Failed to load meeting join URL. Please try again.');
        this.joinUrlErrorCode.set(error?.error?.code ?? null);
        return of(undefined);
      })
    );
  }

  private initializeAttachments(): Signal<MeetingAttachment[]> {
    return toSignal(
      combineLatest([
        toObservable(this.meeting).pipe(
          filter((meeting) => {
            if (!meeting?.id) return false;
            return this.authenticated();
          }),
          distinctUntilChanged((a, b) => a.id === b.id)
        ),
        this.pageData.refreshes$,
      ]).pipe(
        switchMap(([meeting]) => this.meetingService.getMeetingAttachments(meeting.id)),
        catchError(() => of([] as MeetingAttachment[]))
      ),
      { initialValue: [] }
    );
  }

  private initializeAlertMessage(): Signal<string> {
    return computed(() => {
      const canJoin = this.canJoinMeeting();
      const meeting = this.meeting();
      const earlyJoinMinutes = meeting?.early_join_time_minutes ?? 10;

      if (canJoin) {
        return 'The meeting is in progress.';
      }
      return `You may only join the meeting up to ${earlyJoinMinutes} minutes before the start time.`;
    });
  }

  private initializeMeetingTitle(): Signal<string> {
    return computed(() => {
      const occurrence = this.currentOccurrence();
      const meeting = this.meeting();
      return occurrence?.title || meeting?.title || '';
    });
  }

  private initializeMeetingDescription(): Signal<string> {
    return computed(() => {
      const occurrence = this.currentOccurrence();
      const meeting = this.meeting();
      return occurrence?.description || meeting?.description || '';
    });
  }

  private initializeHasAiCompanion(): Signal<boolean> {
    return computed(() => this.meeting()?.ai_summary_enabled || false);
  }

  // The chip advertises a summary that only exists after the meeting; before the end there is nothing to show (#4863).
  private initializeShowAiSummaryBadge(): Signal<boolean> {
    return computed(() => this.hasAiCompanion() && this.isPastMeeting());
  }

  // Compact mobile meta summary (#4861): viewer-local zone abbreviation next to the time.
  private initializeMobileTimezoneAbbreviation(): Signal<string> {
    return computed(() => {
      const startTime = this.currentOccurrence()?.start_time || this.meeting()?.start_time;
      const timezone = this.userTimezone();
      return startTime && timezone ? getTimezoneAbbreviation(startTime, timezone) : '';
    });
  }

  // Visible line naming the zone the meeting was scheduled in, shown only when it differs from the viewer's
  // zone (title tooltips are unreachable on touch and by keyboard).
  private initializeMobileScheduledTimezoneLabel(): Signal<string> {
    return computed(() => {
      const startTime = this.currentOccurrence()?.start_time || this.meeting()?.start_time;
      const scheduledZone = this.meeting()?.timezone;
      if (!startTime || !scheduledZone || scheduledZone === this.userTimezone()) {
        return '';
      }
      return `Scheduled in ${scheduledZone} (${getTimezoneAbbreviation(startTime, scheduledZone)})`;
    });
  }

  private initializeMobileContextLabel(): Signal<string> {
    return computed(() => {
      const foundation = this.parentProject()?.name;
      const project = this.project()?.name || this.meeting()?.project_name;
      return [foundation, project].filter(Boolean).join(' · ');
    });
  }

  // Full organizer name(s) from the same organizer set as the desktop chip (every name comma-joined, no "you"/"+N" collapsing);
  // when none resolves, organizerDisplayName supplies a never-blank fallback.
  private initializeMobileOrganizerLabel(): Signal<string> {
    return computed(() => {
      const meeting = this.meeting();
      const names = collectMeetingOrganizers(meeting, this.organizerChipHosts())
        .map((organizer) => getMeetingOrganizerDisplayName(organizer))
        .filter((name) => !!name);
      return names.length > 0 ? names.join(', ') : organizerDisplayName(meeting);
    });
  }

  private initializeIsInvited(): Signal<boolean> {
    return computed(() => this.meeting()?.invited ?? false);
  }

  private initializeCanRegisterForMeeting(): Signal<boolean> {
    return computed(() => {
      const meeting = this.meeting();
      return !this.effectivelyInvited() && !meeting?.restricted && meeting?.visibility === 'public';
    });
  }

  private initializeCanRespondAsOrganizer(): Signal<boolean> {
    return computed(() => !!this.meeting()?.organizer && this.effectivelyInvited() && this.inviteResponsesEnabled());
  }

  // The response's RSVPs belong to the subject that loaded the meeting; after an in-place subject swap
  // (impersonation) they are dropped so the page fetches the new viewer's answer instead.
  private initializeKnownViewerRsvps(): Signal<MeetingRsvp[] | null> {
    const bound = this.viewerRsvpsBound;
    return computed(() => {
      const rsvps = this.meeting()?.my_rsvps;
      return rsvps && bound() ? rsvps : null;
    });
  }

  // True while the viewer's answers on the loaded meeting still belong to the current subject.
  private initializeViewerRsvpsBound(): Signal<boolean> {
    const loadedFor = linkedSignal({ source: this.meeting, computation: () => untracked(() => this.userService.user()?.sub ?? null) });
    return computed(() => loadedFor() === (this.userService.user()?.sub ?? null));
  }

  private initializeCurrentUserRsvp(): Signal<MeetingRsvp | null> {
    const meeting$ = toObservable(this.meeting);
    const occurrence$ = toObservable(this.currentOccurrence);
    const authenticated$ = toObservable(this.authenticated);
    const canRespond$ = toObservable(this.canRespondAsOrganizer);
    const identity$ = toObservable(this.userService.meetingFeedIdentity);

    // Fetch trigger: meeting/occurrence/auth/canRespond/viewer-identity changes. Deduped on a stable key
    // so that derived signals settling in the same microtask don't cause redundant emissions. An in-place
    // subject swap (impersonation) refetches and clears the previous viewer's answer while pending.
    const fetchTrigger$ = combineLatest([meeting$, occurrence$, authenticated$, canRespond$, identity$]).pipe(
      distinctUntilChanged(([m1, o1, a1, c1, i1], [m2, o2, a2, c2, i2]) => {
        const occ1 = m1?.recurrence ? o1?.occurrence_id : undefined;
        const occ2 = m2?.recurrence ? o2?.occurrence_id : undefined;
        return m1?.id === m2?.id && occ1 === occ2 && a1 === a2 && c1 === c2 && i1 === i2;
      })
    );

    // Single pipeline routing both fetch triggers and manual updates through switchMap:
    // - fetch events cancel any in-flight fetch AND a previously-emitted manual update stays as
    //   the last emission only if no subsequent event overrides it
    // - manual update events (rsvpUpdateTrigger$) short-circuit with the confirmed RSVP, cancelling
    //   any in-flight server fetch so a late server response can't revert the chip to stale data
    const source$ = merge(
      fetchTrigger$.pipe(map((v) => ({ type: 'fetch' as const, data: v }))),
      this.rsvpUpdateTrigger$.pipe(map((rsvp) => ({ type: 'update' as const, data: rsvp })))
    );

    return toSignal(
      source$.pipe(
        switchMap((evt) => {
          if (evt.type === 'update') {
            // Button-group emits the confirmed RSVP after a successful POST — trust it, cancel
            // any in-flight server fetch so query-service indexing lag can't overwrite.
            this.rsvpUpdateCounter++;
            return of(evt.data);
          }
          const [meeting, occurrence, authenticated, canRespond] = evt.data;
          // Only fetch when the user can actually RSVP (organizer + invited).
          if (!authenticated || !canRespond || !meeting?.id) {
            return of(null);
          }
          const occurrenceId = resolveRsvpOccurrenceId(meeting, { occurrence });
          const allDatesOnly = !!meeting.recurrence && !occurrenceId;
          // The meeting response already carries the viewer's RSVPs (#6978): select locally, with the answers
          // saved in this session first, as the button group does. /rsvp/me is only the fallback without them.
          const known = this.knownViewerRsvps();
          if (known) {
            const candidates = [...this.userService.confirmedMeetingRsvps(meeting.id), ...known].filter((rsvp) =>
              this.userService.isMeetingRsvpCurrent(rsvp, meeting)
            );
            return of(selectApplicableRsvp(occurrenceId, allDatesOnly ? candidates.filter((rsvp) => rsvp.scope === 'all') : candidates));
          }
          // Capture the current update revision at fetch dispatch time. If a manual update
          // bumps the counter before the server response arrives (typically because the
          // query-service hasn't indexed the new RSVP yet), the filter drops both the
          // `startWith(null)` reset and the stale server value so the optimistic local
          // update stays visible and the chip doesn't flash back.
          const counterAtDispatch = this.rsvpUpdateCounter;
          return this.meetingService.getMeetingRsvpForCurrentUser(meeting.id, occurrenceId, allDatesOnly).pipe(
            startWith(null),
            filter(() => this.rsvpUpdateCounter === counterAtDispatch),
            map((rsvp) => (rsvp && this.userService.isMeetingRsvpCurrent(rsvp, meeting) ? rsvp : null))
          );
        })
      ),
      { initialValue: null }
    );
  }

  // Hands the confirmed organizer responses to the overview so its counts update before the roster re-indexes.
  // Retained answers outlive an occurrence switch or remount (whose lookup restarts at `null`); the overview
  // applies each one by date, matching the meeting card.
  private initializeOverviewConfirmedRsvps(): Signal<MeetingRsvp[]> {
    return computed(() => {
      const meeting = this.meeting();
      const rsvp = this.currentUserRsvp();
      const retained = meeting?.id
        ? this.userService.confirmedMeetingRsvps(meeting.id).filter((saved) => this.userService.isMeetingRsvpCurrent(saved, meeting))
        : [];
      return rsvp ? [...retained, rsvp] : retained;
    });
  }

  private initializeEmailError(): Signal<boolean> {
    return computed(() => this.joinUrlErrorCode() === 'NOT_REGISTERED_FOR_MEETING');
  }

  private initializeIsPastMeeting(): Signal<boolean> {
    return computed(() => {
      this.clock(); // re-evaluate as time passes (the util reads the real clock)
      // Hyphenated occurrence-ID URL expresses "view as past" intent — trust it over the clock.
      if (this.loadedViaPastMeetingId()) return true;
      const meeting = this.meeting();
      const occurrence = this.currentOccurrence();
      if (!meeting?.start_time) return false;
      return hasMeetingEnded(meeting, occurrence ?? undefined);
    });
  }

  // `meeting` re-emits a new object for the same resource on hydration refetch (the seeded value
  // is replaced once `meeting$` resolves) — dedupe on the pair that actually determines whether a
  // past-meeting resource fetch should (re)run, so that refetch doesn't cancel/restart every one
  // of these fan-out requests for no reason. `refreshTrigger` carries an explicit refresh signal
  // through undeduped, since its whole purpose is to force a refetch even when the key is stable.
  private pastMeetingResourceKey$<T>(refreshTrigger: Observable<T>): Observable<{ hasAccess: boolean; id: string | null }> {
    // `refreshTrigger` emissions must always force a refetch, even when `hasAccess`/`id` are
    // unchanged — tagging each emission with a monotonically increasing tick (rather than the
    // trigger's own value, which for a void `Subject` is always the same) keeps every refresh
    // distinct from the previous key so `distinctUntilChanged` below never swallows one.
    const tick$ = refreshTrigger.pipe(scan((count) => count + 1, 0));
    return combineLatest([toObservable(this.pastMeetingFullAccess), toObservable(this.meeting), tick$]).pipe(
      map(([hasAccess, meeting, tick]) => ({ hasAccess, id: meeting ? getPastMeetingResourceId(meeting) : null, tick })),
      distinctUntilChanged((a, b) => a.hasAccess === b.hasAccess && a.id === b.id && a.tick === b.tick),
      map(({ hasAccess, id }) => ({ hasAccess, id }))
    );
  }

  private initializePastMeetingSummary(): WritableSignal<PastMeetingSummary | null> {
    const fetched = toSignal(
      this.pastMeetingResourceKey$(of(null)).pipe(
        switchMap(({ hasAccess, id }) => {
          if (!hasAccess || !id || !this.authenticated()) return of(null);
          // Emit null first so the previous meeting's summary is not offered for review while this one loads.
          return concat(of(null), this.meetingService.getPastMeetingSummary(id).pipe(catchError(() => of(null))));
        })
      ),
      { initialValue: null }
    );
    // Writable so the reviewer's own edit or approval shows at once. linkedSignal drops that local value as soon
    // as the fetched summary re-emits (another occurrence or meeting), so it never outlives the meeting it was made on.
    return linkedSignal(() => fetched());
  }

  private initializePastMeetingRecording(): Signal<PastMeetingRecording | null> {
    return toSignal(
      this.pastMeetingResourceKey$(this.pastMeetingArtifactsRefresh$).pipe(
        switchMap(({ hasAccess, id }) => {
          if (!hasAccess || !id || !this.authenticated()) return of(null);
          // Emit null first so the previous occurrence's recording is not offered while a restored one waits for its link.
          return concat(of(null), this.meetingService.getPastMeetingRecording(id, { waitForRestoredLink: true }).pipe(catchError(() => of(null))));
        })
      ),
      { initialValue: null }
    );
  }

  private initializePastMeetingAttachments(): Signal<PastMeetingAttachment[]> {
    return toSignal(
      this.pastMeetingResourceKey$(this.pastMeetingAttachmentsRefresh$).pipe(
        switchMap(({ hasAccess, id }) => {
          if (!hasAccess || !id || !this.authenticated()) return of([] as PastMeetingAttachment[]);
          return this.meetingService.getPastMeetingAttachments(id).pipe(
            tap((attachments) => {
              const fetchedUids = new Set(attachments.map((a) => a.uid));
              // Only drop a deleted UID from the exclusion set when the server confirms
              // it is absent — stale fetches leave the filter intact.
              this.optimisticDeletedUids.update((deleted) => {
                if (deleted.size === 0) return deleted;
                const remaining = new Set([...deleted].filter((uid) => fetchedUids.has(uid)));
                return remaining.size === deleted.size ? deleted : remaining;
              });
              // Drop optimistic additions that the server now confirms are indexed.
              this.optimisticAddedAttachments.update((added) => added.filter((a) => !fetchedUids.has(a.uid)));
            }),
            catchError(() => of([] as PastMeetingAttachment[]))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  private initializePastMeetingParticipants(): Signal<PastMeetingParticipant[]> {
    return toSignal(
      this.pastMeetingResourceKey$(of(null)).pipe(
        switchMap(({ hasAccess, id }) => {
          if (!hasAccess || !id || !this.authenticated()) return of([] as PastMeetingParticipant[]);
          // The response's counts and host rows stand in for the list, so it loads only when they are missing (#6978).
          // The guest drawer loads its own list when opened.
          if (this.meeting()?.participant_count !== undefined) return of([] as PastMeetingParticipant[]);
          return this.meetingService.getPastMeetingParticipants(id).pipe(catchError(() => of([] as PastMeetingParticipant[])));
        })
      ),
      { initialValue: [] }
    );
  }

  private initializePrimaryRecordingUrl(): Signal<string | null> {
    return computed(() => getLargestSessionShareUrl(this.pastMeetingRecording()));
  }

  private initializeHasSummaryContent(): Signal<boolean> {
    return computed(() => {
      const data = this.pastMeetingSummary()?.summary_data;
      return !!(data?.edited_content || data?.content);
    });
  }

  // "Pending" only applies when the summary requires approval and isn't approved
  // yet — summaries that never required approval are not pending.
  private initializeSummaryAwaitingApproval(): Signal<boolean> {
    return computed(() => isPastMeetingSummaryAwaitingApproval(this.pastMeetingSummary()));
  }

  private initializePastMeetingTranscript(): Signal<PastMeetingTranscript | null> {
    // Transcripts are a separate query-service resource — NOT part of the
    // recording's recording_files — so they must be fetched independently.
    return toSignal(
      this.pastMeetingResourceKey$(this.pastMeetingArtifactsRefresh$).pipe(
        switchMap(({ hasAccess, id }) => {
          if (!hasAccess || !id || !this.authenticated()) return of(null);
          return this.meetingService.getPastMeetingTranscript(id).pipe(catchError(() => of(null)));
        })
      ),
      { initialValue: null }
    );
  }

  private isArtifactDeletedHere(kind: PastMeetingArtifactKind): boolean {
    return this.deletedArtifactKeys().has(`${kind}:${this.artifactResourceId()}`) || this.artifactDelete.isDeleted(kind, this.artifactResourceId());
  }

  private isArtifactRestoredHere(kind: PastMeetingArtifactKind): boolean {
    return this.artifactDelete.isRestored(kind, this.artifactResourceId());
  }

  private markArtifactDeleted(kind: PastMeetingArtifactKind | undefined, pastMeetingUid: string): void {
    if (!kind) return;
    this.deletedArtifactKeys.update((keys) => new Set(keys).add(`${kind}:${pastMeetingUid}`));
  }

  // The server resolves the foundation project and maps root-level projects to null (LFXV2-3266) —
  // no client fetch needed here anymore.
  private initializeParentProject(): Signal<PublicMeetingParentProject | null> {
    return computed(() => this.project()?.parent ?? null);
  }

  /** Builds the composite key `initializeRegistrants` uses to detect a stale roster fallback. */
  private buildRegistrantsRosterKey(meetingId: string, occurrenceId: string | undefined): string {
    return `${meetingId}::${occurrenceId ?? ''}`;
  }

  /**
   * Whether the guest list was opened for the shown meeting and date (#6978).
   * @description Kept while the meeting and date stay the same. Another date starts from whether the guest list is open
   * now, read untracked so closing it never clears the date it was opened on (#7197).
   */
  private initializeRosterRequested(): WritableSignal<boolean> {
    return linkedSignal<string, boolean>({
      source: () => `${this.meeting()?.id ?? ''}|${this.currentOccurrence()?.occurrence_id ?? ''}`,
      computation: (key, previous) => (previous?.source === key ? previous.value : untracked(() => this.showRegistrants())),
    });
  }

  private initializeRegistrants(): Signal<MeetingRegistrant[]> {
    // One input for the date and the latch, so a date switch with the guest list closed emits once, already unrequested,
    // instead of fetching the new date before the latch resets (#7197).
    const rosterGate = computed(() => ({ occurrence: this.currentOccurrence(), requested: this.rosterRequested() }));
    return toSignal(
      combineLatest([
        toObservable(this.meeting).pipe(distinctUntilChanged((a, b) => a?.id === b?.id)),
        toObservable(rosterGate).pipe(
          distinctUntilChanged((a, b) => a.occurrence?.occurrence_id === b.occurrence?.occurrence_id && a.requested === b.requested)
        ),
        toObservable(this.authenticated),
        this.registrantsRefresh$,
        toObservable(this.optimisticInvited),
      ]).pipe(
        switchMap(([meeting, { occurrence, requested: rosterRequested }, authenticated, , optimisticInvited]) => {
          const rosterEligible = meeting?.can_view_guests !== false || optimisticInvited;
          const canViewGuests = meeting?.organizer || (rosterEligible && (meeting?.invited || optimisticInvited) && isMeetingAttendeeListShared(meeting));
          if (!meeting?.id || !authenticated || !canViewGuests || !rosterRequested || this.isPastMeeting()) {
            // No fetch will happen on this branch (unauthenticated, not allowed to see the guests, the
            // guest list not opened yet (#6978), or a past meeting) — clear the loading flag so the RSVP
            // card doesn't hang on a skeleton. Refresh requests also land here until the list is opened.
            this.registrantsLoading.set(false);
            this.registrantsLoadFailed.set(false);
            // The roster is now empty, so no meeting+occurrence has a loaded one. Otherwise returning in place to a
            // meeting whose list was opened earlier would read this empty list as its loaded roster (#6978).
            this.registrantsRosterKey.set(null);
            return of([] as MeetingRegistrant[]);
          }
          this.registrantsLoading.set(true);
          this.registrantsLoadFailed.set(false);
          const occurrenceId = resolveRsvpOccurrenceId(meeting, { occurrence });
          const allDatesOnly = isMeetingInviteResponsesEnabled(meeting) && !!meeting.recurrence && !occurrenceId;
          return this.meetingService.getMyMeetingRegistrants(meeting.id, true, occurrenceId, false, allDatesOnly).pipe(
            tap((list) => {
              // Only the rows the refetch has actually absorbed come off the pad — a partial
              // catch-up must not zero out rows the query-service index hasn't reflected yet.
              const next = reconcileOptimisticPad({
                pad: this.optimisticAdditional(),
                before: this.rosterCountBeforeAdd(),
                current: list.length,
              });
              this.optimisticAdditional.set(next.pad);
              this.rosterCountBeforeAdd.set(next.before);
              this.registrantsRosterKey.set(this.buildRegistrantsRosterKey(meeting.id, occurrenceId));
            }),
            catchError((error) => {
              this.registrantsLoadFailed.set(true);
              // A failed refetch for the SAME meeting+occurrence must not reach reconcileOptimisticPad
              // as an empty list — that would look like "the roster shrank to zero" and zero out a
              // pending pad for guests that were actually added. But if the last successful fetch
              // belongs to a DIFFERENT meeting or occurrence (this component is reused across
              // in-place `meetings/:id` navigations, and the roster carries per-occurrence `rsvp`
              // data), `registrants()` is stale — falling back to it would either leak a previous
              // meeting's registrant names/emails, or show accepted/declined chips from the wrong
              // occurrence, so fall back to empty instead.
              console.error(`Failed to refresh registrants for meeting ${meeting.id}:`, error);
              const isSameRoster = this.registrantsRosterKey() === this.buildRegistrantsRosterKey(meeting.id, occurrenceId);
              if (!isSameRoster) {
                // Discarding a stale roster for a different meeting/occurrence — clear the key so a
                // later failure back on THIS meeting/occurrence doesn't mistake the resulting empty
                // list for a confirmed roster and let a guest-add snapshot `before = 0`.
                this.registrantsRosterKey.set(null);
              }
              return of(isSameRoster ? this.registrants() : []);
            }),
            finalize(() => this.registrantsLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  /**
   * Handles the "remove yourself" link in invite emails and calendar events (`?action=leave`).
   * A signed-out visitor goes through login and comes back to the same link; a signed-in one gets the
   * usual removal confirmation once the meeting has loaded. Removal itself never runs from the link,
   * only from the confirmation, so a prefetched or forwarded link changes nothing.
   */
  private initializeLeaveFromLink(): void {
    if (!isPlatformBrowser(this.platformId) || this.activatedRoute.snapshot.queryParamMap.get('action') !== 'leave') {
      return;
    }

    // A new Zoom tab would bury the confirmation; stays off for the visit, including after the param is dropped.
    this.hasAutoJoined.set(true);

    const { paramMap, queryParamMap } = this.activatedRoute.snapshot;
    const leaveRouteId = paramMap.get('id');

    if (!this.authenticated()) {
      // `router.url` still holds the previous URL while the first navigation is in flight, so the link is rebuilt from the route.
      const returnParams = new URLSearchParams({ action: 'leave' });
      const password = queryParamMap.get('password');
      if (password) {
        returnParams.set('password', password);
      }
      window.location.href = `/login?returnTo=${encodeURIComponent(`/meetings/${encodeURIComponent(leaveRouteId ?? '')}?${returnParams.toString()}`)}`;
      return;
    }

    combineLatest([toObservable(this.meeting), toObservable(this.meetingMatchesRoute)])
      .pipe(
        // Tied to the meeting the link named, so a reused component navigating elsewhere never prompts for another meeting.
        filter(([meeting, matchesRoute]) => matchesRoute && !!meeting?.id && this.pageData.routeId() === leaveRouteId),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        // Drop the param so a refresh or a later visit doesn't ask again.
        this.router.navigate([], { relativeTo: this.activatedRoute, queryParams: { action: null }, queryParamsHandling: 'merge', replaceUrl: true });

        if (!this.canLeaveMeeting()) {
          this.messageService.add({ severity: 'info', summary: 'Not registered', detail: 'You are not registered for this meeting.' });
          return;
        }
        this.leaveSource.set('email-link');
        this.confirmLeaveMeeting();
      });
  }

  private leaveMeeting(): void {
    const meetingId = this.meeting().id;
    const subject = this.userService.user()?.sub || this.userService.viewerUsername() || this.userService.user()?.email || '';
    this.leavingMeeting.set(true);

    this.meetingService
      .removeMyMeetingRegistration(meetingId, this.leaveSource())
      .pipe(
        take(1),
        finalize(() => {
          this.leavingMeeting.set(false);
          this.leaveSource.set('meeting-join');
        })
      )
      .subscribe({
        next: (result) => {
          this.userService.clearConfirmedMeetingRsvps(meetingId, subject, result);
          const currentSubject = this.userService.user()?.sub || this.userService.viewerUsername() || this.userService.user()?.email || '';
          if (this.meeting().id !== meetingId || currentSubject !== subject) return;
          if (result.remaining_registrant_ids.length > 0) {
            const meeting = this.meeting();
            const occurrenceId = resolveRsvpOccurrenceId(meeting, { occurrence: this.currentOccurrence() });
            const currentRsvp = this.currentUserRsvp();
            const candidates = [...this.userService.confirmedMeetingRsvps(meetingId), ...(currentRsvp ? [currentRsvp] : [])].filter(
              (rsvp) => this.userService.isMeetingRsvpCurrent(rsvp, meeting) && (!meeting.recurrence || !!occurrenceId || rsvp.scope === 'all')
            );
            this.rsvpUpdateTrigger$.next(selectApplicableRsvp(occurrenceId, candidates));
            this.optimisticInvited.set(true);
            this.messageService.add({
              severity: 'warn',
              summary: 'Removal incomplete',
              detail: 'Some of your registrations could not be removed. You are still invited to this meeting. Please try again.',
            });
            this.userService.refreshUserMeetings(false);
          } else {
            this.rsvpUpdateTrigger$.next(null);
            this.optimisticInvited.set(false);
            this.meetingService.markRegistrationRemoved(meetingId);
            this.messageService.add({
              severity: 'success',
              summary: 'Removed',
              detail: 'You have been removed from this meeting.',
            });
          }
          this.registrantsRefresh$.next();
          this.pageData.refresh();
        },
        error: (error: unknown) => {
          const fallback = 'Unable to remove you from this meeting. Please try again.';
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: isBffValidationError(error) ? extractErrorMessage(error, fallback) : fallback,
          });
        },
      });
  }
}
