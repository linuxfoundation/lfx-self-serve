// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, linkedSignal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PAST_MEETING_PARTICIPANT_PREVIEW_SIZE, RESTORED_RECORDING_PENDING_TOOLTIP } from '@lfx-one/shared/constants';
import {
  MeetingHomeAttendance,
  MeetingReconcileDialogData,
  PastMeetingArtifactKind,
  PastMeetingArtifactRestoreKind,
  PastMeetingAttendanceSummary,
  PastMeetingParticipant,
  PastMeetingSummary,
} from '@lfx-one/shared/interfaces';
import {
  getPastMeetingArtifactDeletedTooltip,
  getPastMeetingAttendance,
  hasMeetingHomeRowEnded,
  hasPastMeetingCounts,
  isHostKeyVisible,
  isPastMeetingCalendarRow,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerContext } from '@shared/uikit/drawer/drawer.context';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiSplitButtonComponent } from '@shared/uikit/split-button/split-button.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap, take } from 'rxjs';

import { MeetingArtifactDeleteService } from '../../../services/meeting-artifact-delete.service';
import { MeetingArtifactRestoreService } from '../../../services/meeting-artifact-restore.service';
import { MeetingsHomeDialogsService } from '../../../services/meetings-home-dialogs.service';
import { MeetingAttendeeGridComponent } from '../../meeting-attendee-grid/meeting-attendee-grid.component';
import { MeetingHomeAttendanceComponent } from '../../meeting-home-attendance/meeting-home-attendance.component';
import { MeetingHostKeyComponent } from '../../meeting-host-key/meeting-host-key.component';
import { MeetingDetailsContext } from '../meeting-details.context';
import { MeetingDetailsSource } from '../meeting-details.source';
import { MeetingDetailsReconcileDialogComponent } from '../reconcile/meeting-details-reconcile-dialog.component';
import { MeetingDetailsArtifactsService } from './meeting-details-artifacts.service';
import { MeetingDetailsRsvpComponent } from './rsvp/meeting-details-rsvp.component';

/**
 * Right column of the meeting details drawer under the schedule: host controls, the RSVP counts, attendance,
 * the organizer's Reconcile Attendance, the recording, AI summary and transcript, and the private-meeting notice.
 * @description Follows the legacy meeting page's gates and copy. On a page the private notice sits with the agenda, and a
 * signed-out visitor of an ended date is asked to sign in.
 */
@Component({
  selector: 'lfx-meeting-details-tools',
  imports: [
    MeetingDetailsRsvpComponent,
    MeetingAttendeeGridComponent,
    MeetingHomeAttendanceComponent,
    MeetingHostKeyComponent,
    UiButtonComponent,
    UiNoteComponent,
    UiSkeletonComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiMenuSeparatorComponent,
    UiSplitButtonComponent,
    UiTooltipDirective,
  ],
  templateUrl: './meeting-details-tools.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[16px] empty:hidden' },
})
export class MeetingDetailsToolsComponent {
  private readonly meetingService = inject(MeetingService);
  private readonly dialogs = inject(MeetingsHomeDialogsService);
  private readonly artifactDelete = inject(MeetingArtifactDeleteService);
  private readonly artifactRestore = inject(MeetingArtifactRestoreService);
  private readonly modal = inject(UiModalService);
  private readonly source = inject(MeetingDetailsSource);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly context = inject(MeetingDetailsContext);
  protected readonly artifactsService = inject(MeetingDetailsArtifactsService);
  /** Outside a drawer, where the agenda slot carries the private notice. */
  protected readonly page = !inject(UiDrawerContext, { optional: true });

  /** Disabled-button tooltip of each artifact the organizer deleted. */
  protected readonly pendingTooltip = RESTORED_RECORDING_PENDING_TOOLTIP;
  protected readonly deletedTooltip: Record<PastMeetingArtifactKind, string> = {
    recording: getPastMeetingArtifactDeletedTooltip('recording'),
    transcript: getPastMeetingArtifactDeletedTooltip('transcript'),
    summary: getPastMeetingArtifactDeletedTooltip('summary'),
  };
  /** True while the recording's or transcript's restore runs. */
  protected readonly restoring: Signal<Record<PastMeetingArtifactRestoreKind, boolean>> = computed(() => {
    const pastMeetingId = this.context.pastMeetingId() ?? '';
    return {
      recording: this.artifactRestore.isRestoring('recording', pastMeetingId),
      transcript: this.artifactRestore.isRestoring('transcript', pastMeetingId),
    };
  });

  protected readonly ended: Signal<boolean> = computed(() => this.context.state() === 'ended');
  /** Whether there is an invited total above 0 to show; while another date's total loads, the previous date's answer stays (#7450). */
  private readonly hasInvitedTotal: Signal<boolean> = linkedSignal<{ total: number | undefined; loading: boolean }, boolean>({
    source: () => ({ total: this.context.meeting().registrant_count, loading: this.context.guestTotalLoading() }),
    computation: ({ total, loading }, previous) => (total === undefined && loading ? (previous?.value ?? false) : (total ?? 0) > 0),
  });
  /**
   * Organizers and guest-list viewers; invitees who cannot see the guest list get only the invited total (#7197).
   * @description Guest-list viewers see it read-only, with or without RSVPs (#7473). The non-viewer total shows once it is known and above 0,
   * as on the meeting page, and keeps its place while another date's total loads (#7450).
   */
  protected readonly showRsvp: Signal<boolean> = computed(() => {
    if (this.ended()) return false;
    if (this.context.organizer()) return true;
    if (this.context.canViewGuests()) return true;
    return this.context.invited() && this.hasInvitedTotal();
  });
  /** While Join shows and before the scheduled end; the BFF sends the key only to organizers and meeting hosts, inside its own window. */
  protected readonly hostKey: Signal<string | null> = computed(() => {
    const meeting = this.context.meeting();
    const joinable = this.context.state() === 'soon' || this.context.state() === 'live';
    // Join stays open after the scheduled end; the host key does not.
    const over = hasMeetingHomeRowEnded(this.context.shownRow(), this.context.now());
    if (!joinable || over || !this.context.signedIn() || !isHostKeyVisible(meeting)) return null;
    return meeting.host_key ?? null;
  });
  /** The ended date's participant and attended counts, never read from the list (#6978); undefined while loading, null before the end or without access. */
  protected readonly attendanceSummary: Signal<PastMeetingAttendanceSummary | null | undefined> = this.initAttendanceSummary();
  protected readonly attendance: Signal<MeetingHomeAttendance | null | undefined> = computed(() => {
    const summary = this.attendanceSummary();
    return summary === undefined ? undefined : getPastMeetingAttendance(summary);
  });
  /** The first page of the ended date's participants, for the avatar row of viewers who may see them; null without one. */
  protected readonly participants: Signal<PastMeetingParticipant[] | null | undefined> = this.initParticipants();

  protected openRecording(url: string): void {
    this.dialogs.openRecording(url);
  }

  protected copyRecordingLink(url: string): void {
    this.dialogs.copyRecordingLink(url);
  }

  protected openSummary(summary: PastMeetingSummary): void {
    const pastMeetingId = this.context.pastMeetingId();
    if (!pastMeetingId) return;
    // The dialog writes edits back to the past meeting the row key names.
    const row = { ...this.context.shownRow(), key: pastMeetingId, meeting: this.context.meeting() };
    const onChange = (change: PastMeetingSummary): void => {
      this.artifactsService.summary.set(change);
      // The home list behind the drawer shows the same summary.
      this.source.applySummaryChange(pastMeetingId, change);
    };
    this.dialogs.openSummary(row, summary, onChange, { origin: 'drawer', showPending: true, onDeleted: () => this.markDeleted('summary') });
  }

  /** Organizer only: restores a deleted recording or transcript, then shows it again here and in the list behind the drawer. */
  protected restoreArtifact(kind: PastMeetingArtifactRestoreKind): void {
    const pastMeetingId = this.context.pastMeetingId();
    if (!pastMeetingId || !this.context.organizer()) return;
    // Also mirrors the restore into the host's list, which outlives the drawer. The id is kept because the organizer may pick another date meanwhile.
    this.artifactRestore.restore(pastMeetingId, kind, () => this.markRestored(pastMeetingId, kind));
  }

  /** Organizer only: confirms, deletes, then shows the artifact as deleted here and in the list behind the drawer. */
  protected deleteArtifact(kind: PastMeetingArtifactKind): void {
    const pastMeetingId = this.context.pastMeetingId();
    if (!pastMeetingId || !this.context.organizer()) return;
    const summary = this.artifactsService.summary();
    if (kind === 'summary' && !summary) return;
    // Also mirrors the deletion into the host's list, which outlives the drawer.
    this.artifactDelete.delete(pastMeetingId, kind, summary?.uid ?? null, () => this.markDeleted(kind));
  }

  protected openReconcile(): void {
    const pastMeetingId = this.context.pastMeetingId();
    if (!pastMeetingId) return;
    // Changes made in the dialog re-read the drawer behind it once, on close, rather than twice per row action (#6979).
    // A run the dialog lets finish after close refreshes at once; once the drawer is gone, only the list behind it reloads.
    let open = true;
    let changed = false;
    let drawerGone = false;
    const refresh = (): void => (drawerGone || this.destroyRef.destroyed ? this.context.refreshList() : this.context.refreshParticipants());
    const onChange = (): void => {
      // Recorded at once, so a drawer reopened on this date counts again even if this one is gone before it refreshes.
      this.meetingService.markPastMeetingParticipantsChanged(pastMeetingId);
      if (open) changed = true;
      else refresh();
    };
    const data: MeetingReconcileDialogData = { row: this.context.shownRow(), pastMeetingId, onChange };
    const ref = this.modal.open<void, MeetingReconcileDialogData>(MeetingDetailsReconcileDialogComponent, { data, describedBy: true });
    // The dialog belongs to the drawer, so it closes with it.
    const stopClosingOnDestroy = this.destroyRef.onDestroy(() => {
      drawerGone = true;
      ref.close();
    });
    ref.closed.pipe(take(1)).subscribe(() => {
      stopClosingOnDestroy();
      open = false;
      if (changed) refresh();
    });
  }

  protected openTranscript(): void {
    const pastMeetingId = this.context.pastMeetingId();
    if (!pastMeetingId) return;
    this.dialogs.openTranscript(
      pastMeetingId,
      { ...this.context.shownRow(), meeting: this.context.meeting() },
      { origin: 'drawer', onDeleted: () => this.markDeleted('transcript') }
    );
  }

  private initAttendanceSummary(): Signal<PastMeetingAttendanceSummary | null | undefined> {
    const request = computed(() => ({
      id: this.context.signedInAccess() ? this.context.pastMeetingId() : null,
      shared: this.context.canViewGuests(),
    }));
    const version$ = toObservable(this.context.participantsVersion);
    const facts$ = toObservable(this.context.pastGuestFacts);
    const summary$ = toObservable(request).pipe(
      distinctUntilChanged((a, b) => a.id === b.id && a.shared === b.shared),
      switchMap(({ id: pastMeetingId, shared }) => {
        if (!pastMeetingId) return of(null);
        if (shared) {
          // The same permission-gated detail supplies the hosts, tab total and attendance.
          return combineLatest([facts$, version$]).pipe(
            map(([past, version]) => {
              if (past && hasPastMeetingCounts(past)) return { invited: past.participant_count, attended: past.attended_count };
              // The row's own counts stand in while that detail loads, or when it fails or omits them, until a change made here makes them stale.
              const known = this.rowCountsFresh(pastMeetingId, version) ? this.knownAttendance() : undefined;
              if (known) return known;
              return past === undefined ? undefined : null;
            })
          );
        }
        // A reload after a change keeps the shown counts until the new ones arrive.
        return version$.pipe(
          switchMap((version) => {
            // The feed's or the meeting's counts stand in for the row's own date until a change made here makes them stale.
            const known = this.rowCountsFresh(pastMeetingId, version) ? this.knownAttendance() : undefined;
            if (known) return of(known);
            // The server counts the participants, so the browser never loads the list for them (#6978).
            return this.meetingService.getPastMeetingById(pastMeetingId).pipe(
              map((past): PastMeetingAttendanceSummary | null =>
                hasPastMeetingCounts(past) ? { invited: past.participant_count, attended: past.attended_count } : null
              ),
              catchError((error: unknown) => {
                console.error('Failed to load the past meeting attendance:', error);
                return of(null);
              })
            );
          }),
          startWith(undefined)
        );
      })
    );
    return toSignal(summary$, { initialValue: undefined });
  }

  private initParticipants(): Signal<PastMeetingParticipant[] | null | undefined> {
    const id = computed(() => (this.context.signedInAccess() && this.context.canViewGuests() ? this.context.pastMeetingId() : null));
    const version$ = toObservable(this.context.participantsVersion);
    const participants$ = toObservable(id).pipe(
      distinctUntilChanged(),
      switchMap((pastMeetingId) => {
        if (!pastMeetingId) return of(null);
        // One page fills the avatar row; Participants loads everyone (#6978).
        return version$.pipe(
          switchMap(() =>
            this.meetingService.getPastMeetingParticipants(pastMeetingId, PAST_MEETING_PARTICIPANT_PREVIEW_SIZE).pipe(
              catchError((error: unknown) => {
                console.error('Failed to load the past meeting participants:', error);
                return of([]);
              })
            )
          ),
          startWith(undefined)
        );
      })
    );
    return toSignal(participants$, { initialValue: undefined });
  }

  /**
   * Whether the row's cached counts may stand in for this date: only the row's own date, before any change made in this drawer
   * or earlier in this session, since a reopened list row may still hold the counts from before a reconcile (#6979). A page's row
   * is the past detail it just read, so an earlier change in the session does not make it stale.
   */
  private rowCountsFresh(pastMeetingId: string, version: number): boolean {
    if (version !== 0 || pastMeetingId !== this.context.rowPastMeetingId) return false;
    return !!this.source.pastDetailSupplied || !this.meetingService.changedPastMeetingIds().has(pastMeetingId);
  }

  /** Counts the row already carries: the past feed's summary, or the ended meeting's own counts. */
  private knownAttendance(): PastMeetingAttendanceSummary | undefined {
    const meeting = this.context.meeting();
    if (isPastMeetingCalendarRow(meeting) && meeting.attendance_summary) return meeting.attendance_summary;
    return hasPastMeetingCounts(meeting) ? { invited: meeting.participant_count, attended: meeting.attended_count } : undefined;
  }

  /**
   * Shows the artifact as restored in the list behind the drawer and, while the drawer still shows that date, here too, and fetches it again for its links.
   * @param pastMeetingId the date that was restored, which is not necessarily the one shown now
   */
  private markRestored(pastMeetingId: string, kind: PastMeetingArtifactRestoreKind): void {
    this.artifactsService.markRestored(pastMeetingId, kind);
    this.source.applyArtifactRestored?.(pastMeetingId, kind);
    if (this.context.pastMeetingId() === pastMeetingId) this.artifactsService.reload();
  }

  /** Shows the artifact as deleted here and in the list behind the drawer, until the feed reports it. */
  private markDeleted(kind: PastMeetingArtifactKind): void {
    const pastMeetingId = this.context.pastMeetingId();
    const summary = this.artifactsService.summary();
    if (pastMeetingId) this.artifactsService.clearRestored(pastMeetingId, kind);
    if (kind === 'recording') this.artifactsService.recordingDeleted.set(true);
    if (kind === 'transcript') this.artifactsService.transcriptDeleted.set(true);
    if (kind === 'summary' && summary) this.artifactsService.summary.set({ ...summary, deleted_at: new Date().toISOString() });
    if (pastMeetingId) this.source.applyArtifactDeleted?.(pastMeetingId, kind);
  }
}
