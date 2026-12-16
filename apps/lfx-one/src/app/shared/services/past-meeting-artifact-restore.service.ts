// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { PastMeetingArtifactKind, PastMeetingArtifactRestoreRequest } from '@lfx-one/shared/interfaces';
import { getPastMeetingArtifactRestoredMessage, getPastMeetingArtifactRestoreError } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { MessageService } from 'primeng/api';
import { finalize, take } from 'rxjs';

import { PastMeetingArtifactDeleteService } from './past-meeting-artifact-delete.service';

/**
 * Restores a past meeting's deleted recording or transcript for its organizer.
 * @description A restore is not destructive, so it runs without a confirmation. A success is recorded on
 * `PastMeetingArtifactDeleteService`, which every surface already reads to decide whether an artifact is deleted.
 */
@Injectable({ providedIn: 'root' })
export class PastMeetingArtifactRestoreService {
  private readonly meetingService = inject(MeetingService);
  private readonly messageService = inject(MessageService);
  private readonly artifactDelete = inject(PastMeetingArtifactDeleteService);

  // Restores in flight, keyed by artifact kind and past meeting
  private readonly pending = signal<ReadonlySet<string>>(new Set());

  /** Whether the artifact's restore is in flight; reads a signal, so templates and computeds track it. */
  public isRestoring(kind: PastMeetingArtifactKind, pastMeetingUid: string): boolean {
    return this.pending().has(this.key(kind, pastMeetingUid));
  }

  /**
   * Restores the artifact and toasts the outcome.
   * @param onRestored runs only after the restore succeeded; on error the caller's UI stays unchanged
   */
  public restore(request: PastMeetingArtifactRestoreRequest, onRestored: (kind: PastMeetingArtifactKind) => void): void {
    const key = this.key(request.kind, request.pastMeetingUid);
    if (this.pending().has(key)) return;
    this.pending.update((keys) => new Set(keys).add(key));

    this.meetingService
      .restorePastMeetingArtifact(request)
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
          this.artifactDelete.markRestored(request.kind, request.pastMeetingUid);
          const { title, detail } = getPastMeetingArtifactRestoredMessage(request.kind);
          this.messageService.add({ severity: 'success', summary: title, detail });
          onRestored(request.kind);
        },
        error: (error: unknown) => {
          const status = error instanceof HttpErrorResponse ? error.status : null;
          this.messageService.add({ severity: 'error', summary: 'Restore failed', detail: getPastMeetingArtifactRestoreError(request.kind, status) });
        },
      });
  }

  private key(kind: PastMeetingArtifactKind, pastMeetingUid: string): string {
    return `${kind}:${pastMeetingUid}`;
  }
}
