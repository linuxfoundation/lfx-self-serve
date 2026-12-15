// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, linkedSignal, signal, Signal, WritableSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MeetingDetailsArtifactData, MeetingDetailsArtifacts, PastMeetingArtifactKind, PastMeetingSummary } from '@lfx-one/shared/interfaces';
import {
  getLargestSessionShareUrl,
  getPastMeetingSummaryContent,
  getPastMeetingTranscriptUrl,
  isPastMeetingArtifactDeleted,
  isPastMeetingCalendarRow,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { catchError, forkJoin, map, Observable, of, OperatorFunction, startWith, switchMap } from 'rxjs';

import { MeetingDetailsContext } from '../meeting-details.context';
import { MeetingDetailsSource } from '../meeting-details.source';

/**
 * Recording, transcript and AI summary of the date the meeting details drawer shows, once it has ended.
 * @description Provided by the drawer, so the feature badges and the tools card read the same lookups.
 */
@Injectable()
export class MeetingDetailsArtifactsService {
  private readonly context = inject(MeetingDetailsContext);
  private readonly meetingService = inject(MeetingService);
  private readonly source = inject(MeetingDetailsSource);

  // Bumped after a restore, so the artifacts are fetched again with their links back.
  private readonly refresh = signal(0);

  /** Undefined while loading, null before the date ends or without access. */
  public readonly artifacts: Signal<MeetingDetailsArtifactData | null | undefined> = this.initArtifacts();
  /** The summary, replaced by the reviewer's (organizer or Meeting Host) edits and approval in the summary dialog. */
  public readonly summary: WritableSignal<PastMeetingSummary | null> = linkedSignal(() => this.artifacts()?.summary ?? null);
  /** The organizer deleted the recording, as loaded, from the list behind the drawer or here, this session. */
  public readonly recordingDeleted: WritableSignal<boolean> = linkedSignal(
    () => !this.restoredInHost('recording') && ((this.artifacts()?.recordingDeleted ?? false) || this.deletedInHost('recording'))
  );
  /** The organizer deleted the transcript, as loaded, from the list behind the drawer or here, this session. */
  public readonly transcriptDeleted: WritableSignal<boolean> = linkedSignal(
    () => !this.restoredInHost('transcript') && ((this.artifacts()?.transcriptDeleted ?? false) || this.deletedInHost('transcript'))
  );
  /** The organizer deleted the AI summary; its tombstone keeps the uid. */
  public readonly summaryDeleted: Signal<boolean> = computed(() => isPastMeetingArtifactDeleted(this.summary()) || this.deletedInHost('summary'));
  /** Edited text, else generated, pending included as on the meeting page; blank counts as none. */
  public readonly summaryContent: Signal<string | null> = computed(() =>
    this.summaryDeleted() ? null : getPastMeetingSummaryContent({ can_review_summary: true }, this.summary())
  );
  /** What the feature badges show; null while the date has not ended. */
  public readonly flags: Signal<MeetingDetailsArtifacts | null> = computed(() => {
    if (this.context.state() !== 'ended') return null;
    const artifacts = this.artifacts();
    if (!artifacts) {
      // Loading or no access: the past feed's flags stand in.
      const meeting = this.context.meeting();
      const past = isPastMeetingCalendarRow(meeting) ? meeting : null;
      return { recording: past?.has_recording === true, transcript: false, summary: past?.has_ai_summary === true };
    }
    return {
      recording: !!artifacts.recordingUrl && !this.recordingDeleted(),
      transcript: !!artifacts.transcriptUrl && !this.transcriptDeleted(),
      summary: !!this.summaryContent() && !this.summaryDeleted(),
    };
  });

  /** Fetches the artifacts again, as after a restore. */
  public reload(): void {
    this.refresh.update((count) => count + 1);
  }

  /** Restored this session from the host's list, which outranks a tombstone the index has not dropped yet. */
  private restoredInHost(kind: PastMeetingArtifactKind): boolean {
    const pastMeetingId = this.context.pastMeetingId();
    return !!pastMeetingId && !!this.source.restoredArtifactsOf?.(pastMeetingId)?.has(kind);
  }

  /** Deleted this session from the host's list, which the fetched artifacts miss until the index has the tombstone. */
  private deletedInHost(kind: PastMeetingArtifactKind): boolean {
    const pastMeetingId = this.context.pastMeetingId();
    return !!pastMeetingId && !!this.source.deletedArtifactsOf?.(pastMeetingId)?.has(kind);
  }

  private initArtifacts(): Signal<MeetingDetailsArtifactData | null | undefined> {
    const request = computed(() => ({ id: this.context.signedInAccess() ? this.context.pastMeetingId() : null, refresh: this.refresh() }), {
      equal: (a, b) => a.id === b.id && a.refresh === b.refresh,
    });
    const artifacts$ = toObservable(request).pipe(
      switchMap(({ id: pastMeetingId }) => {
        if (!pastMeetingId) return of(null);
        return forkJoin({
          recording: this.meetingService.getPastMeetingRecording(pastMeetingId).pipe(this.orNull('recording')),
          transcript: this.meetingService.getPastMeetingTranscript(pastMeetingId).pipe(this.orNull('transcript')),
          summary: this.meetingService.getPastMeetingSummary(pastMeetingId).pipe(this.orNull('summary')),
        }).pipe(
          // A deleted artifact comes back as a tombstone without links, so it reads as deleted, not missing.
          map(
            ({ recording, transcript, summary }): MeetingDetailsArtifactData => ({
              recordingUrl: isPastMeetingArtifactDeleted(recording) ? null : getLargestSessionShareUrl(recording),
              transcriptUrl: isPastMeetingArtifactDeleted(transcript) ? null : getPastMeetingTranscriptUrl(transcript),
              summary,
              recordingDeleted: isPastMeetingArtifactDeleted(recording),
              transcriptDeleted: isPastMeetingArtifactDeleted(transcript),
            })
          ),
          startWith(undefined)
        );
      })
    );
    return toSignal(artifacts$, { initialValue: undefined });
  }

  /** Shows a missing or failed artifact as unavailable, as the meeting page does; only a failure other than 404 is logged. */
  private orNull<T>(artifact: string): OperatorFunction<T, T | null> {
    return catchError((error: unknown): Observable<null> => {
      if (!(error instanceof HttpErrorResponse && error.status === 404)) console.error(`Failed to load the past meeting ${artifact}:`, error);
      return of(null);
    });
  }
}
