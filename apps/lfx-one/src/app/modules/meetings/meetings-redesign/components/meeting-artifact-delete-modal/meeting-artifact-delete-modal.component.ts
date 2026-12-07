// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PAST_MEETING_ARTIFACT_COPY } from '@lfx-one/shared/constants';
import { MeetingArtifactDeleteDialogData, PastMeetingArtifactDeleteConfirmation } from '@lfx-one/shared/interfaces';
import { getPastMeetingArtifactDeleteConfirmation } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { Observable, take } from 'rxjs';

/**
 * Confirms deleting a past meeting's recording, transcript or AI summary, then runs the delete; closes with true once done.
 * @description On failure it stays open with an error toast so the organizer can retry.
 */
@Component({
  selector: 'lfx-meeting-artifact-delete-modal',
  imports: [UiButtonComponent, UiModalComponent],
  templateUrl: './meeting-artifact-delete-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingArtifactDeleteModalComponent {
  private readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  private readonly data = inject<MeetingArtifactDeleteDialogData>(DIALOG_DATA);
  private readonly meetingService = inject(MeetingService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly copy: PastMeetingArtifactDeleteConfirmation = getPastMeetingArtifactDeleteConfirmation(this.data.kind);
  /** True while the request runs; the dialog cannot close meanwhile, or its opener would miss the result. */
  public readonly busy = signal(false);

  protected cancel(): void {
    this.dialogRef.close(false);
  }

  protected confirm(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.request()
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.dialogRef.close(true);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          const { noun } = PAST_MEETING_ARTIFACT_COPY[this.data.kind];
          const status = error instanceof HttpErrorResponse ? error.status : null;
          const description = status === 403 ? `Only the meeting organizer can delete the ${noun}.` : `We couldn't delete the ${noun}. Please try again.`;
          this.toast.show({ variant: 'error', position: 'bottom-center', message: 'Delete failed', description });
        },
      });
  }

  private request(): Observable<void> {
    const { pastMeetingId, kind, summaryUid } = this.data;
    if (kind === 'recording') return this.meetingService.deletePastMeetingRecording(pastMeetingId);
    if (kind === 'transcript') return this.meetingService.deletePastMeetingTranscript(pastMeetingId);
    return this.meetingService.deletePastMeetingSummary(pastMeetingId, summaryUid ?? '');
  }
}
