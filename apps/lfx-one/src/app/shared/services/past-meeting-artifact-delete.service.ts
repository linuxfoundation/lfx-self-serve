// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject, Injectable, signal } from '@angular/core';
import { PAST_MEETING_ARTIFACT_COPY } from '@lfx-one/shared/constants';
import { PastMeetingArtifactDeleteRequest, PastMeetingArtifactKind } from '@lfx-one/shared/interfaces';
import { getPastMeetingArtifactDeleteConfirmation } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { finalize, Observable, take, throwError } from 'rxjs';

/**
 * Confirms and deletes a past meeting's recording, transcript or AI summary for its organizer.
 * @description The confirmation goes through the caller's own `ConfirmationService`, the one its
 * `<p-confirmDialog>` listens to, so each surface keeps its confirmation in its own view.
 */
@Injectable({ providedIn: 'root' })
export class PastMeetingArtifactDeleteService {
  private readonly meetingService = inject(MeetingService);
  private readonly messageService = inject(MessageService);

  // Deletes in flight, keyed by artifact kind and past meeting
  private readonly pending = signal<ReadonlySet<string>>(new Set());

  /** Whether the artifact's delete is in flight; reads a signal, so templates and computeds track it. */
  public isDeleting(kind: PastMeetingArtifactKind, pastMeetingUid: string): boolean {
    return this.pending().has(this.key(kind, pastMeetingUid));
  }

  /**
   * Asks the organizer to confirm, then deletes the artifact and toasts the outcome.
   * @param onDeleted runs only after the delete succeeded; on error the caller's UI stays unchanged
   */
  public confirmDelete(
    confirmationService: ConfirmationService,
    request: PastMeetingArtifactDeleteRequest,
    onDeleted: (kind: PastMeetingArtifactKind) => void
  ): void {
    if (this.pending().has(this.key(request.kind, request.pastMeetingUid))) return;

    const { header, message, acceptLabel } = getPastMeetingArtifactDeleteConfirmation(request.kind);
    confirmationService.confirm({
      header,
      message,
      acceptLabel,
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept: () => this.delete(request, onDeleted),
    });
  }

  private delete(request: PastMeetingArtifactDeleteRequest, onDeleted: (kind: PastMeetingArtifactKind) => void): void {
    const key = this.key(request.kind, request.pastMeetingUid);
    const copy = PAST_MEETING_ARTIFACT_COPY[request.kind];
    this.pending.update((keys) => new Set(keys).add(key));

    this.deleteRequest(request)
      .pipe(
        take(1),
        finalize(() =>
          this.pending.update((keys) => {
            const next = new Set(keys);
            next.delete(key);
            return next;
          })
        )
      )
      .subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Deleted', detail: `${copy.title} deleted` });
          onDeleted(request.kind);
        },
        error: () => {
          this.messageService.add({ severity: 'error', summary: 'Error', detail: `Couldn't delete the ${copy.noun}. Please try again.` });
        },
      });
  }

  private deleteRequest(request: PastMeetingArtifactDeleteRequest): Observable<void> {
    switch (request.kind) {
      case 'recording':
        return this.meetingService.deletePastMeetingRecording(request.pastMeetingUid);
      case 'transcript':
        return this.meetingService.deletePastMeetingTranscript(request.pastMeetingUid);
      case 'summary':
        return request.summaryUid
          ? this.meetingService.deletePastMeetingSummary(request.pastMeetingUid, request.summaryUid)
          : throwError(() => new Error('Missing summary uid'));
    }
  }

  private key(kind: PastMeetingArtifactKind, pastMeetingUid: string): string {
    return `${kind}:${pastMeetingUid}`;
  }
}
