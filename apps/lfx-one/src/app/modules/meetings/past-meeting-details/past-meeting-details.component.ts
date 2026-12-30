// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, Location, NgClass } from '@angular/common';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, Signal, signal, viewChild, WritableSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { AttendanceReconciliationDrawerComponent } from '@app/modules/meetings/components/attendance-reconciliation-drawer/attendance-reconciliation-drawer.component';
import { MailingListMaterialsComponent } from '@app/modules/meetings/components/mailing-list-materials/mailing-list-materials.component';
import { MeetingMaterialsDrawerComponent } from '@app/modules/meetings/components/meeting-materials-drawer/meeting-materials-drawer.component';
import { MeetingOrganizerComponent } from '@app/modules/meetings/components/meeting-organizer/meeting-organizer.component';
import { MeetingSummaryModalComponent } from '@app/modules/meetings/components/meeting-summary-modal/meeting-summary-modal.component';
import { MeetingComposerService } from '@app/modules/meetings/meeting-composer/meeting-composer.service';
import { AvatarComponent } from '@components/avatar/avatar.component';
import { ButtonComponent } from '@components/button/button.component';
import { MenuComponent } from '@components/menu/menu.component';
import { CardComponent } from '@components/card/card.component';
import { ExpandableTextComponent } from '@components/expandable-text/expandable-text.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import {
  DEFAULT_MEETING_TYPE_CONFIG,
  EnrichedPastMeetingParticipant,
  compareMeetingPeopleByHostThenName,
  EntityWithProject,
  getPastMeetingResourceId,
  getPastMeetingArtifactDeletedTooltip,
  getPastMeetingTranscriptUrl,
  isPastMeetingArtifactDeleted,
  isPastMeetingSummaryAwaitingApproval,
  MEETING_TYPE_CONFIGS,
  PAST_MEETING_ARTIFACT_COPY,
  PastMeeting,
  PastMeetingArtifactDeletedResult,
  PastMeetingArtifactKind,
  PastMeetingAttachment,
  PastMeetingParticipant,
  PastMeetingRecording,
  PastMeetingSummary,
  PastMeetingTranscript,
  TagSeverity,
} from '@lfx-one/shared';
import { RESTORED_RECORDING_PENDING_TOOLTIP } from '@lfx-one/shared/constants';
import { LinkifyPipe } from '@pipes/linkify.pipe';
import { MeetingTimePipe } from '@pipes/meeting-time.pipe';
import { PersonCompanyPipe } from '@pipes/person-company.pipe';
import { RecurrenceSummaryPipe } from '@pipes/recurrence-summary.pipe';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { PastMeetingArtifactDeleteService } from '@services/past-meeting-artifact-delete.service';
import { PastMeetingArtifactRestoreService } from '@services/past-meeting-artifact-restore.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { syncEntityProjectContext, syncEntityProjectContextFallback } from '@shared/utils/entity-project-context.util';
import { bindLfxDocumentTitle } from '@shared/utils/document-title.util';
import { ConfirmationService, MenuItem, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService, DynamicDialogModule } from 'primeng/dynamicdialog';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import { BehaviorSubject, catchError, combineLatest, distinctUntilChanged, filter, map, of, switchMap, take, tap, timer } from 'rxjs';

@Component({
  selector: 'lfx-past-meeting-details',
  imports: [
    NgClass,
    SkeletonModule,
    ButtonComponent,
    CardComponent,
    TagComponent,
    ExpandableTextComponent,
    MeetingTimePipe,
    RecurrenceSummaryPipe,
    LinkifyPipe,
    PersonCompanyPipe,
    DynamicDialogModule,
    TableComponent,
    AvatarComponent,
    TooltipModule,
    MailingListMaterialsComponent,
    MeetingMaterialsDrawerComponent,
    MeetingOrganizerComponent,
    AttendanceReconciliationDrawerComponent,
    MenuComponent,
    ConfirmDialogModule,
  ],
  providers: [ConfirmationService],
  templateUrl: './past-meeting-details.component.html',
})
export class PastMeetingDetailsComponent {
  // Private injections
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly artifactMenu = viewChild<MenuComponent>('artifactMenu');
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly meetingService = inject(MeetingService);
  private readonly messageService = inject(MessageService);
  private readonly committeeService = inject(CommitteeService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectService = inject(ProjectService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly artifactDelete = inject(PastMeetingArtifactDeleteService);
  private readonly artifactRestore = inject(PastMeetingArtifactRestoreService);
  // Fires after a restore, so the recording is fetched again with its links back.
  private readonly recordingRefresh$ = new BehaviorSubject<void>(undefined);
  private readonly composer = inject(MeetingComposerService);

  // Simple writable signals
  public loading = signal(true);
  public participantsLoading = signal(true);
  public invitationFilter = signal<'all' | 'invited' | 'uninvited'>('all');
  public attendanceFilter = signal<'all' | 'attended' | 'absent'>('all');
  public votingOnly = signal(false);
  public materialsDrawerVisible = signal(false);
  public reconciliationDrawerVisible = signal(false);
  public artifactMenuItems: WritableSignal<MenuItem[]> = signal([]);
  /** The ellipsis that opened the artifact menu, so the menu can line up with it. */
  private artifactMenuTrigger: HTMLElement | null = null;
  // Artifacts the organizer deleted on this page, keyed `kind:pastMeetingResourceId` so another meeting never inherits one.
  private readonly deletedArtifactKeys = signal<ReadonlySet<string>>(new Set());
  protected readonly recordingDeletedTooltip = getPastMeetingArtifactDeletedTooltip('recording');
  protected readonly summaryDeletedTooltip = getPastMeetingArtifactDeletedTooltip('summary');

  // Must be declared before initAttachments()/initParticipants() are called so combineLatest receives the subject, not undefined.
  private readonly attachmentRefresh$ = new BehaviorSubject<void>(undefined);
  private readonly participantsRefresh$ = new BehaviorSubject<void>(undefined);

  // Complex signals via init functions
  public meeting: Signal<PastMeeting | null> = this.initMeeting();
  public recording: Signal<PastMeetingRecording | null> = this.initRecording();
  public transcript: Signal<PastMeetingTranscript | null> = this.initTranscript();
  public summary: Signal<PastMeetingSummary | null> = this.initSummary();
  public attachments: Signal<PastMeetingAttachment[]> = this.initAttachments();
  public participants: Signal<EnrichedPastMeetingParticipant[]> = this.initParticipants();

  // Computed signals
  protected readonly pastMeetingResourceId: Signal<string> = computed(() => (this.meeting() ? getPastMeetingResourceId(this.meeting()!) : ''));
  // Meeting → EntityWithProject adapter so the active project context syncs from the loaded
  // past meeting — PastMeeting carries `id`, not `uid`, and pre-enrichment payloads can lack
  // the project fields entirely, so absent values map to null there.
  private readonly meetingEntityContext: Signal<EntityWithProject | null> = computed(() => {
    const meeting = this.meeting();
    if (!meeting) {
      return null;
    }
    return {
      uid: meeting.id,
      project_uid: meeting.project_uid,
      project_slug: meeting.project_slug,
      project_name: meeting.project_name,
      is_foundation: meeting.is_foundation ?? null,
    };
  });
  public attendeeCount: Signal<number> = computed(() => this.participants().filter((p) => p.is_attended).length);
  public absenteeCount: Signal<number> = computed(() => this.participants().filter((p) => !p.is_attended).length);
  public invitedCount: Signal<number> = computed(() => this.participants().filter((p) => p.is_invited).length);
  public uninvitedCount: Signal<number> = computed(() => this.participants().filter((p) => !p.is_invited).length);
  public votingRepCount: Signal<number> = computed(
    () => this.participants().filter((p) => p.committee_voting_status === 'Voting Rep' || p.committee_voting_status === 'Alternate Voting Rep').length
  );
  public hasVotingCommittees: Signal<boolean> = computed(() => {
    const meeting = this.meeting();
    return meeting?.committees?.some((c) => c.allowed_voting_statuses && c.allowed_voting_statuses.length > 0) ?? false;
  });
  public isRecurring: Signal<boolean> = computed(() => !!this.meeting()?.recurrence);
  public filteredParticipants: Signal<EnrichedPastMeetingParticipant[]> = computed(() => {
    let result = this.participants();
    const invitation = this.invitationFilter();
    if (invitation === 'invited') result = result.filter((p) => p.is_invited);
    if (invitation === 'uninvited') result = result.filter((p) => !p.is_invited);
    const attendance = this.attendanceFilter();
    if (attendance === 'attended') result = result.filter((p) => p.is_attended);
    if (attendance === 'absent') result = result.filter((p) => !p.is_attended);
    if (this.votingOnly()) {
      result = result.filter((p) => p.committee_voting_status === 'Voting Rep' || p.committee_voting_status === 'Alternate Voting Rep');
    }
    // Organizers (hosts) float to the top; unresolvable "[unknown]" rows sink to the bottom.
    return [...result].sort((a, b) => compareMeetingPeopleByHostThenName(a, b));
  });
  public meetingTypeBadge = this.initMeetingTypeBadge();
  public attendancePercentage = this.initAttendancePercentage();
  public attendanceBarColor = this.initAttendanceBarColor();
  // Deleted artifacts keep a disabled tile: deleted on this page, fetched as a tombstone, or flagged by the past meetings feed.
  public recordingDeleted: Signal<boolean> = computed(
    () =>
      !this.artifactDelete.isRestored('recording', this.pastMeetingResourceId()) &&
      (this.isArtifactDeletedHere('recording') || isPastMeetingArtifactDeleted(this.recording()) || !!this.meeting()?.recording_deleted)
  );
  /** An organizer's restore of the recording is in flight. */
  public recordingRestoring: Signal<boolean> = computed(() => this.artifactRestore.isRestoring('recording', this.pastMeetingResourceId()));
  public summaryDeleted: Signal<boolean> = computed(
    () => this.isArtifactDeletedHere('summary') || isPastMeetingArtifactDeleted(this.summary()) || !!this.meeting()?.ai_summary_deleted
  );
  public hasRecording = this.initHasRecording();
  /** A restored recording whose link the search index has not returned yet keeps a disabled tile instead of vanishing. */
  public recordingPending: Signal<boolean> = computed(
    () =>
      this.artifactDelete.isRestored('recording', this.pastMeetingResourceId()) &&
      !this.hasRecording() &&
      this.meetingService.isRestoredRecordingLinkPending(this.pastMeetingResourceId())
  );
  protected readonly recordingPendingTooltip = RESTORED_RECORDING_PENDING_TOOLTIP;
  public hasTranscript = this.initHasTranscript();
  public recordingShareUrl = this.initRecordingShareUrl();
  public hasSummary = this.initHasSummary();
  public summaryContent = this.initSummaryContent();
  public summaryApproved = this.initSummaryApproved();
  public summaryAwaitingApproval = this.initSummaryAwaitingApproval();

  public constructor() {
    // Derive the project context from the loaded past meeting so a card link opened from a
    // non-default lens/project (e.g. the Me lens) lands under the meeting's own project instead
    // of the stale/default context — the tier-prefixed "See Meeting Details" link carries no
    // ?project= query param of its own. The fallback covers BFF project-enrichment failure.
    syncEntityProjectContext(this.meetingEntityContext, this.projectContextService, this.router, this.destroyRef, { preferEntityKind: true });
    syncEntityProjectContextFallback(this.meetingEntityContext, this.projectService, this.projectContextService, this.router, this.destroyRef, {
      entityKind: 'past meeting',
      freshFetch: (uid) => this.meetingService.getPastMeetingById(uid),
    });
    bindLfxDocumentTitle(computed(() => this.meeting()?.title));
  }

  // Public methods
  public goBack(): void {
    this.location.back();
  }

  public openMaterialsDrawer(): void {
    this.materialsDrawerVisible.set(true);
  }

  public onMaterialsChanged(): void {
    this.attachmentRefresh$.next();
    timer(1000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.attachmentRefresh$.next());
  }

  public openReconciliationDrawer(): void {
    this.reconciliationDrawerVisible.set(true);
  }

  /**
   * Opens the composer to duplicate this past meeting (#6847). There is no live meeting record
   * to edit here, so the form seeds via `sourcePastMeetingUid` — guests are still fetched from the
   * source's live `meeting_id`, not from past-meeting attendance.
   */
  public onDuplicateMeeting(): void {
    const meeting = this.meeting();
    if (!meeting) {
      return;
    }

    this.composer.open({ mode: 'duplicate', sourcePastMeetingUid: this.pastMeetingResourceId(), projectUid: meeting.project_uid });
  }

  public onReconciliationChanged(): void {
    this.participantsRefresh$.next();
    timer(1000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.participantsRefresh$.next());
  }

  public openSummaryModal(): void {
    const summary = this.summary();
    if (!summary) return;

    const pastMeetingUid = this.pastMeetingResourceId();
    this.dialogService
      .open(MeetingSummaryModalComponent, {
        header: summary.summary_data?.title || 'AI Summary',
        width: '700px',
        modal: true,
        closable: true,
        dismissableMask: true,
        data: { summary, pastMeetingUid, canDelete: !!this.meeting()?.organizer },
      })
      ?.onClose.pipe(take(1))
      .subscribe((result?: PastMeetingArtifactDeletedResult) => this.markArtifactDeleted(result?.deleted, pastMeetingUid));
  }

  /** Opens the organizer's menu on the recording or AI summary tile without opening the tile itself. */
  public toggleArtifactMenu(event: MouseEvent, kind: PastMeetingArtifactKind, menu: MenuComponent): void {
    event.stopPropagation();
    const { noun } = PAST_MEETING_ARTIFACT_COPY[kind];
    // Only a deleted recording's tile keeps its ellipsis here: an AI summary cannot be restored.
    const restorable = kind === 'recording' && this.recordingDeleted();
    this.artifactMenuItems.set([
      restorable
        ? { label: `Restore ${noun}`, icon: 'fa-light fa-rotate-left', command: () => this.restoreRecording() }
        : {
            label: `Delete ${noun}`,
            icon: 'fa-light fa-trash-can',
            styleClass: 'text-red-500',
            disabled: this.artifactDelete.isDeleting(kind, this.pastMeetingResourceId()),
            command: () => this.confirmDeleteArtifact(kind),
          },
    ]);
    this.artifactMenuTrigger = (event.target as HTMLElement | null)?.closest('button') ?? null;
    menu.toggle(event);
  }

  /**
   * Lines the artifact menu's right edge up with its ellipsis, at the tile's right edge.
   * @description PrimeNG only left-aligns a popup. Runs next frame so it doesn't race PrimeNG's own
   * `left` write (see `VoteCreateMenuComponent.onShow`).
   */
  public alignArtifactMenu(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const trigger = this.artifactMenuTrigger;
    requestAnimationFrame(() => {
      const panel = this.artifactMenu()?.overlayElement() ?? null;
      if (!trigger || !panel) return;
      // 8px: the smallest gap left between the panel and either viewport edge.
      const furthestLeft = document.documentElement.clientWidth - panel.offsetWidth - 8;
      const left = Math.max(Math.min(trigger.getBoundingClientRect().right - panel.offsetWidth, furthestLeft), 8);
      panel.style.left = `${window.scrollX + left}px`;
    });
  }

  /** Confirms with the organizer, then deletes the artifact; its tile stays, disabled, with a "deleted" tooltip. */
  public confirmDeleteArtifact(kind: PastMeetingArtifactKind): void {
    const pastMeetingUid = this.pastMeetingResourceId();
    if (!this.meeting()?.organizer || !pastMeetingUid) return;
    const summaryUid = this.summary()?.uid;
    if (kind === 'summary' && !summaryUid) return;
    this.artifactDelete.confirmDelete(this.confirmationService, { kind, pastMeetingUid, summaryUid }, (deleted) =>
      this.markArtifactDeleted(deleted, pastMeetingUid)
    );
  }

  /** Restores the organizer's deleted recording from Zoom's trash, then fetches it again so its tile works. */
  public restoreRecording(): void {
    const pastMeetingUid = this.pastMeetingResourceId();
    if (!this.meeting()?.organizer || !pastMeetingUid) return;
    this.artifactRestore.restore({ kind: 'recording', pastMeetingUid }, () => this.recordingRefresh$.next());
  }

  public downloadAttachment(attachment: PastMeetingAttachment): void {
    const meeting = this.meeting();
    if (!meeting) return;

    this.meetingService
      .getPastMeetingAttachmentDownloadUrl(getPastMeetingResourceId(meeting), attachment.uid)
      .pipe(take(1))
      .subscribe({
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

  public openRecording(): void {
    const url = this.recordingShareUrl();
    if (url && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  // Private init functions
  private initMeeting(): Signal<PastMeeting | null> {
    return toSignal(
      this.activatedRoute.paramMap.pipe(
        switchMap((params) => {
          const meetingId = params.get('id');
          if (!meetingId) {
            this.router.navigate(['/meetings']);
            return of(null);
          }
          this.loading.set(true);
          return this.meetingService.getPastMeetingById(meetingId).pipe(
            catchError((error) => {
              if ([404, 403].includes(error.status)) {
                this.router.navigate(['/meetings']);
              }
              return of(null);
            })
          );
        }),
        tap(() => this.loading.set(false))
      ),
      { initialValue: null }
    );
  }

  private initRecording(): Signal<PastMeetingRecording | null> {
    return toSignal(
      toObservable(this.meeting).pipe(
        filter((m): m is PastMeeting => !!m?.id),
        map((m) => getPastMeetingResourceId(m)),
        distinctUntilChanged(),
        take(1),
        switchMap((id) =>
          this.recordingRefresh$.pipe(
            switchMap(() => this.meetingService.getPastMeetingRecording(id, { waitForRestoredLink: true }).pipe(catchError(() => of(null))))
          )
        )
      ),
      { initialValue: null }
    );
  }

  private initTranscript(): Signal<PastMeetingTranscript | null> {
    return toSignal(
      toObservable(this.meeting).pipe(
        filter((m): m is PastMeeting => !!m?.id),
        map((m) => m.id),
        distinctUntilChanged(),
        take(1),
        switchMap((id) => this.meetingService.getPastMeetingTranscript(id).pipe(catchError(() => of(null))))
      ),
      { initialValue: null }
    );
  }

  private initSummary(): Signal<PastMeetingSummary | null> {
    return toSignal(
      toObservable(this.meeting).pipe(
        filter((m): m is PastMeeting => !!m?.id),
        map((m) => m.id),
        distinctUntilChanged(),
        take(1),
        switchMap((id) => this.meetingService.getPastMeetingSummary(id).pipe(catchError(() => of(null))))
      ),
      { initialValue: null }
    );
  }

  private initParticipants(): Signal<EnrichedPastMeetingParticipant[]> {
    return toSignal(
      combineLatest([
        toObservable(this.meeting).pipe(
          filter((m): m is PastMeeting => !!m?.id),
          distinctUntilChanged((a, b) => a.id === b.id)
        ),
        this.participantsRefresh$,
      ]).pipe(
        tap(() => this.participantsLoading.set(true)),
        switchMap(([meeting]) => {
          const committeeUids = (meeting.committees || []).map((c) => c.uid).filter(Boolean);
          const committeeMembers$ =
            committeeUids.length > 0
              ? combineLatest(committeeUids.map((uid) => this.committeeService.getCommitteeMembers(uid).pipe(catchError(() => of([]))))).pipe(
                  map((arrays) => arrays.flat())
                )
              : of([]);

          return combineLatest([
            this.meetingService.getPastMeetingParticipants(meeting.id).pipe(catchError(() => of([] as PastMeetingParticipant[]))),
            committeeMembers$,
          ]).pipe(
            map(([participants, committeeMembers]) => {
              const memberMap = new Map(committeeMembers.map((m) => [m.email?.toLowerCase(), m]));
              return participants.map((p) => {
                const member = memberMap.get(p.email?.toLowerCase());
                const enriched: EnrichedPastMeetingParticipant = {
                  ...p,
                  committee_name: member?.committee_name ?? null,
                  committee_role: member?.role?.name ?? null,
                  committee_voting_status: member?.voting?.status ?? null,
                  committee_category: member?.committee_category ?? null,
                };
                return enriched;
              });
            }),
            tap(() => this.participantsLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  private initAttachments(): Signal<PastMeetingAttachment[]> {
    return toSignal(
      combineLatest([
        toObservable(this.meeting).pipe(
          filter((m): m is PastMeeting => !!m?.id),
          map((m) => getPastMeetingResourceId(m)),
          distinctUntilChanged()
        ),
        this.attachmentRefresh$,
      ]).pipe(switchMap(([id]) => this.meetingService.getPastMeetingAttachments(id).pipe(catchError(() => of([] as PastMeetingAttachment[]))))),
      { initialValue: [] }
    );
  }

  private initMeetingTypeBadge(): Signal<{ severity: TagSeverity; styleClass: string; icon?: string; text: string } | null> {
    return computed(() => {
      const meetingType = this.meeting()?.meeting_type;
      if (!meetingType) return null;
      const type = meetingType.toLowerCase();
      const config = MEETING_TYPE_CONFIGS[type] ?? DEFAULT_MEETING_TYPE_CONFIG;
      return { severity: 'secondary' as TagSeverity, styleClass: config.tagStyleClass, icon: config.icon, text: meetingType };
    });
  }

  private initAttendancePercentage(): Signal<number> {
    return computed(() => {
      const meeting = this.meeting();
      if (!meeting) return 0;
      const total = meeting.participant_count || 0;
      const attended = meeting.attended_count || 0;
      return total > 0 ? Math.round((attended / total) * 100) : 0;
    });
  }

  private initAttendanceBarColor(): Signal<string> {
    return computed(() => {
      const pct = this.attendancePercentage();
      if (pct < 25) return 'bg-amber-500';
      if (pct < 70) return 'bg-blue-500';
      return 'bg-emerald-500';
    });
  }

  private initRecordingShareUrl(): Signal<string | null> {
    return computed(() => {
      const rec = this.recording();
      if (!rec?.sessions?.length) return null;
      const largest = rec.sessions.reduce((a, b) => ((a.total_size || 0) >= (b.total_size || 0) ? a : b));
      return largest.share_url || null;
    });
  }

  private initHasRecording(): Signal<boolean> {
    return computed(() => this.recordingShareUrl() !== null && !this.recordingDeleted());
  }

  private initHasTranscript(): Signal<boolean> {
    return computed(() => getPastMeetingTranscriptUrl(this.transcript()) !== null);
  }

  private initSummaryContent(): Signal<string | null> {
    return computed(() => {
      const s = this.summary();
      if (!s?.summary_data) return null;
      return s.summary_data.edited_content || s.summary_data.content;
    });
  }

  private initSummaryApproved(): Signal<boolean> {
    return computed(() => this.summary()?.approved || false);
  }

  // "Pending" only applies when the summary requires approval and isn't approved
  // yet — summaries that never required approval are not pending.
  private initSummaryAwaitingApproval(): Signal<boolean> {
    return computed(() => isPastMeetingSummaryAwaitingApproval(this.summary()));
  }

  private initHasSummary(): Signal<boolean> {
    // Require real content: a summary record can exist with empty content (the AI
    // result was never populated), which must not surface an "AI Summary" affordance.
    return computed(() => !!this.summaryContent() && !this.summaryDeleted());
  }

  private isArtifactDeletedHere(kind: PastMeetingArtifactKind): boolean {
    return this.deletedArtifactKeys().has(`${kind}:${this.pastMeetingResourceId()}`) || this.artifactDelete.isDeleted(kind, this.pastMeetingResourceId());
  }

  private markArtifactDeleted(kind: PastMeetingArtifactKind | undefined, pastMeetingUid: string): void {
    if (!kind) return;
    this.deletedArtifactKeys.update((keys) => new Set(keys).add(`${kind}:${pastMeetingUid}`));
  }
}
