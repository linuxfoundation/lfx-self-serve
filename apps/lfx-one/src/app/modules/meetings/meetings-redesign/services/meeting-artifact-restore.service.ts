// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { PastMeetingArtifactRestoreKind } from '@lfx-one/shared/interfaces';
import { getPastMeetingArtifactRestoredMessage, getPastMeetingArtifactRestoreError } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { finalize, take } from 'rxjs';

/**
 * Restores a past meeting's deleted recording or transcript for its organizer, and toasts the outcome.
 * @description A restore is not destructive, so it runs without a confirmation, unlike `MeetingArtifactDeleteService`.
 */
@Injectable({ providedIn: 'root' })
export class MeetingArtifactRestoreService {
  private readonly meetingService = inject(MeetingService);
  private readonly toast = inject(UiToastService);

  // Restores in flight, keyed by artifact kind and past meeting
  private readonly pending = signal<ReadonlySet<string>>(new Set());

  /** Whether the artifact's restore is in flight; reads a signal, so templates and computeds track it. */
  public isRestoring(kind: PastMeetingArtifactRestoreKind, pastMeetingId: string): boolean {
    return this.pending().has(this.key(kind, pastMeetingId));
  }

  /**
   * Restores the artifact. A failure toasts why and leaves the caller unchanged.
   * @param onRestored runs once the restore succeeds, even if the caller's view is gone by then, so keep it to state that outlives the view
   */
  public restore(pastMeetingId: string, kind: PastMeetingArtifactRestoreKind, onRestored: () => void): void {
    const key = this.key(kind, pastMeetingId);
    if (this.pending().has(key)) return;
    this.pending.update((keys) => new Set(keys).add(key));

    this.meetingService
      .restorePastMeetingArtifact({ kind, pastMeetingUid: pastMeetingId })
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
          const { title, detail } = getPastMeetingArtifactRestoredMessage(kind);
          this.toast.show({ variant: 'dark', message: title, description: detail, wide: true });
          onRestored();
        },
        error: (error: unknown) => {
          const status = error instanceof HttpErrorResponse ? error.status : null;
          this.toast.show({
            variant: 'error',
            position: 'bottom-center',
            message: 'Restore failed',
            wide: true,
            description: getPastMeetingArtifactRestoreError(kind, status),
          });
        },
      });
  }

  private key(kind: PastMeetingArtifactRestoreKind, pastMeetingId: string): string {
    return `${kind}:${pastMeetingId}`;
  }
}
