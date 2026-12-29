// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, Signal, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MEETINGS_HOME_SUMMARY_ARTIFACT, RESTORED_RECORDING_PENDING_TOOLTIP } from '@lfx-one/shared/constants';
import { Meeting, MeetingHomeArtifact, MeetingHomeRow, PastMeeting, PastMeetingArtifactKind } from '@lfx-one/shared/interfaces';
import { getPastMeetingArtifactDeletedTooltip, getPastMeetingSummaryContent, isPastMeetingSummaryAwaitingApproval } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { PastMeetingTranscriptStateService } from '@services/past-meeting-transcript-state.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiSplitButtonComponent } from '@shared/uikit/split-button/split-button.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { finalize, Observable, take } from 'rxjs';

import { MeetingArtifactDeleteService } from '../../services/meeting-artifact-delete.service';
import { MeetingsHomeDialogsService } from '../../services/meetings-home-dialogs.service';
import { MeetingsHomeStore } from '../../services/meetings-home.store';

/**
 * Recording, AI Summary and Transcript buttons of a past meetings home row, each shown only when the past feed has it or says it was deleted.
 * @description Recording opens the feed's share link in a new tab, and its split half copies it. AI Summary fetches the
 * summary on click and opens its dialog; an organizer sees "Review summary" until it is approved. Transcript opens its dialog,
 * and simply goes once deleted. All stay labelled at every width.
 * A deleted artifact's button is disabled and struck through; the recording's restore is in the row's options menu.
 */
@Component({
  selector: 'lfx-meeting-home-artifacts',
  imports: [UiButtonComponent, UiMenuComponent, UiMenuItemComponent, UiMenuSeparatorComponent, UiSplitButtonComponent, UiTooltipDirective],
  templateUrl: './meeting-home-artifacts.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class MeetingHomeArtifactsComponent {
  private readonly meetingService = inject(MeetingService);
  private readonly transcriptState = inject(PastMeetingTranscriptStateService);
  private readonly dialogs = inject(MeetingsHomeDialogsService);
  private readonly artifactDelete = inject(MeetingArtifactDeleteService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly store = inject(MeetingsHomeStore);

  public readonly row = input.required<MeetingHomeRow>();

  protected readonly loadingSummary: WritableSignal<boolean> = signal(false);
  // Comes with the feed so the copy runs within the click; no link (or a failed lookup) hides the button.
  protected readonly recordingUrl: Signal<string | null> = computed(() => {
    const meeting: Partial<PastMeeting> = this.row().meeting;
    if (this.store.isArtifactDeleted(this.row(), 'recording')) return null;
    // A recording restored this session: the feed row lacks its link until it is re-indexed.
    return meeting.recording_share_url || this.store.restoredRecordingUrl(this.row().key);
  });
  protected readonly recordingDeleted: Signal<boolean> = computed(() => this.store.isArtifactDeleted(this.row(), 'recording'));
  /** The recording was restored this session and its link is not back yet: a disabled button stands in for it. */
  protected readonly recordingPending: Signal<boolean> = computed(() => {
    const meeting: Partial<PastMeeting> = this.row().meeting;
    return !this.recordingUrl() && !meeting.recording_share_url && this.store.isRecordingLinkPending(this.row().key);
  });
  protected readonly pendingTooltip = RESTORED_RECORDING_PENDING_TOOLTIP;
  protected readonly recordingDeletedTooltip = getPastMeetingArtifactDeletedTooltip('recording');
  protected readonly summaryDeletedTooltip = getPastMeetingArtifactDeletedTooltip('summary');

  protected readonly summaryDeleted: Signal<boolean> = computed(() => this.store.isArtifactDeleted(this.row(), 'summary'));
  protected readonly hasSummary: Signal<boolean> = computed(() => {
    const meeting: Meeting | PastMeeting = this.row().meeting;
    return !this.summaryDeleted() && 'has_ai_summary' in meeting && meeting.has_ai_summary === true;
  });
  protected readonly hasTranscript: Signal<boolean> = computed(() => {
    const meeting: Partial<PastMeeting> = this.row().meeting;
    // A change made this session outranks the feed flag and any deletion marker.
    const change = this.transcriptState.changeOf(this.row().key);
    if (change) return change === 'restored';
    return meeting.has_transcript === true && !this.store.isArtifactDeleted(this.row(), 'transcript');
  });
  /** Only the organizer (write access) may delete; upstream enforces it too. */
  protected readonly organizer: Signal<boolean> = computed(() => this.row().meeting.organizer === true);
  /** The feed's summary uid, which the delete needs. */
  protected readonly summaryUid: Signal<string | null> = computed(() => {
    const meeting: Partial<PastMeeting> = this.row().meeting;
    return meeting.ai_summary_uid ?? null;
  });
  /** The organizer's summary awaits approval: the Last card's copy, else false once the feed's summary was approved this session, else the feed. */
  protected readonly summaryPending: Signal<boolean> = computed(() => {
    const row = this.row();
    const lastSummary = this.store.lastMeeting()?.key === row.key ? this.store.lastMeetingSummary() : null;
    if (lastSummary) return isPastMeetingSummaryAwaitingApproval(lastSummary);
    const meeting: Partial<PastMeeting> = row.meeting;
    if (meeting.ai_summary_uid && this.store.approvedSummaries().get(row.key) === meeting.ai_summary_uid) return false;
    return meeting.ai_summary_awaiting_approval === true;
  });

  protected openRecording(shareUrl: string): void {
    this.dialogs.openRecording(shareUrl);
  }

  protected copyRecordingLink(shareUrl: string): void {
    this.dialogs.copyRecordingLink(shareUrl);
  }

  /** Organizer only: confirms and deletes, then the row shows it as a disabled, struck-through button. */
  protected deleteArtifact(kind: PastMeetingArtifactKind): void {
    const row = this.row();
    if (!this.organizer()) return;
    const summaryUid = this.summaryUid();
    if (kind === 'summary' && !summaryUid) return;
    // The store outlives this row, so the deletion lands even if the row is gone when the delete finishes.
    const store = this.store;
    this.artifactDelete.delete(row.key, kind, summaryUid, () => store.applyArtifactDeleted(row.key, kind));
  }

  protected openTranscript(): void {
    const row = this.row();
    // The store outlives this row, as for a delete from the row's own menus.
    const store = this.store;
    this.dialogs.openTranscript(row.key, row, { onDeleted: () => store.applyArtifactDeleted(row.key, 'transcript') });
  }

  protected openSummary(): void {
    const row = this.row();
    this.load(this.loadingSummary, this.meetingService.getPastMeetingSummary(row.key), MEETINGS_HOME_SUMMARY_ARTIFACT, (summary) => {
      // The dialog leaves the visibility check to its caller.
      const visible = getPastMeetingSummaryContent(row.meeting, summary) !== null;
      // The Last meeting card shows this summary too when the row is the last meeting.
      if (visible) {
        this.dialogs.openSummary(row, summary, (change) => this.store.applySummaryChange(row.key, change), {
          onDeleted: () => this.store.applyArtifactDeleted(row.key, 'summary'),
        });
      }
      return visible;
    });
  }

  /** Runs one artifact request; `open` returns false when the artifact turns out to be missing. */
  private load<T>(loading: WritableSignal<boolean>, request$: Observable<T>, artifact: MeetingHomeArtifact, open: (value: T) => boolean): void {
    if (loading()) return;
    loading.set(true);
    request$
      .pipe(
        take(1),
        finalize(() => loading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (value) => {
          if (!open(value)) this.showUnavailable(artifact, false);
        },
        error: (error: unknown) => {
          // A 404 just means the meeting has no such artifact.
          const missing = error instanceof HttpErrorResponse && error.status === 404;
          if (!missing) console.error(`Failed to load a past meeting ${artifact.noun}:`, error);
          this.showUnavailable(artifact, !missing);
        },
      });
  }

  /** Only a failed request is worth retrying; a missing or not-yet-visible artifact is not. */
  private showUnavailable(artifact: MeetingHomeArtifact, retryable: boolean): void {
    this.toast.show({
      variant: 'error',
      position: 'bottom-center',
      message: `${artifact.title} unavailable`,
      description: retryable ? `We couldn't load this ${artifact.noun}. Please try again.` : `This ${artifact.noun} isn't available yet.`,
    });
  }
}
