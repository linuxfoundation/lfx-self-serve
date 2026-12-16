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
import { catchError, concat, forkJoin, map, Observable, of, OperatorFunction, startWith, switchMap } from 'rxjs';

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
  // Restores confirmed here, keyed `pastMeetingId:kind`; the standalone page has no host list to remember them.
  private readonly restoredHere = signal<ReadonlySet<string>>(new Set());

  /** Undefined while loading, null before the date ends or without access. */
  public readonly artifacts: Signal<MeetingDetailsArtifactData | null | undefined> = this.initArtifacts();
  // Each piece is its own computed, so a later answer that only brings the recording's link does not reset the edits and deletes made since.
  private readonly loadedSummary: Signal<PastMeetingSummary | null> = computed(() => this.artifacts()?.summary ?? null);
  private readonly loadedRecordingDeleted: Signal<boolean> = computed(() => this.artifacts()?.recordingDeleted ?? false);
  private readonly loadedTranscriptDeleted: Signal<boolean> = computed(() => this.artifacts()?.transcriptDeleted ?? false);

  /** The summary, replaced by the reviewer's (organizer or Meeting Host) edits and approval in the summary dialog. */
  public readonly summary: WritableSignal<PastMeetingSummary | null> = linkedSignal(() => this.loadedSummary());
  /** The organizer deleted the recording, as loaded, from the list behind the drawer or here, this session. */
  public readonly recordingDeleted: WritableSignal<boolean> = linkedSignal(
    () => !this.restoredInHost('recording') && (this.loadedRecordingDeleted() || this.deletedInHost('recording'))
  );
  /** The recording was restored here or in the list behind the drawer, and its link is not back yet. */
  public readonly recordingLinkPending: Signal<boolean> = computed(
    () => !!this.artifacts() && !this.artifacts()?.recordingUrl && this.restoredInHost('recording')
  );
  /** The organizer deleted the transcript, as loaded, from the list behind the drawer or here, this session. */
  public readonly transcriptDeleted: WritableSignal<boolean> = linkedSignal(
    () => !this.restoredInHost('transcript') && (this.loadedTranscriptDeleted() || this.deletedInHost('transcript'))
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

  /** Remembers a restore of date `pastMeetingId`, so a tombstone the index has not dropped yet does not bring the deleted state back. */
  public markRestored(pastMeetingId: string, kind: PastMeetingArtifactKind): void {
    this.restoredHere.update((keys) => new Set(keys).add(`${pastMeetingId}:${kind}`));
  }

  /** Forgets a restore, as when the artifact is deleted again. */
  public clearRestored(pastMeetingId: string, kind: PastMeetingArtifactKind): void {
    this.restoredHere.update((keys) => {
      const next = new Set(keys);
      next.delete(`${pastMeetingId}:${kind}`);
      return next;
    });
  }

  /** Restored this session here or from the host's list, which outranks a tombstone the index has not dropped yet. */
  private restoredInHost(kind: PastMeetingArtifactKind): boolean {
    const pastMeetingId = this.context.pastMeetingId();
    return !!pastMeetingId && (this.restoredHere().has(`${pastMeetingId}:${kind}`) || !!this.source.restoredArtifactsOf?.(pastMeetingId)?.has(kind));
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
          // A restored recording whose link the index has not returned yet is looked up again on its own, so the transcript and summary are not held up.
          switchMap((data) =>
            !data.recordingUrl && this.restoredInHost('recording')
              ? concat(
                  of(data),
                  this.meetingService.getPastMeetingRecording(pastMeetingId, { waitForRestoredLink: true }).pipe(
                    this.orNull('recording'),
                    map(
                      (recording): MeetingDetailsArtifactData => ({
                        ...data,
                        recordingUrl: isPastMeetingArtifactDeleted(recording) ? null : getLargestSessionShareUrl(recording),
                        recordingDeleted: isPastMeetingArtifactDeleted(recording),
                      })
                    )
                  )
                )
              : of(data)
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
