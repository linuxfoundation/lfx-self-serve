// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, Signal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MEETING_OCCURRENCE_CANCEL_NOTE_MAX_LENGTH } from '@lfx-one/shared/constants';
import { MeetingDeleteDialogData, MeetingDeleteDialogResult, MeetingDialogOrigin, MeetingHomeRow } from '@lfx-one/shared/interfaces';
import { codePointLength, getMeetingSeriesUid, isPastMeetingCalendarRow, resolveMeetingBaseCount } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { Observable, take } from 'rxjs';

import { MeetingDialogContextComponent } from '../meeting-dialog-context/meeting-dialog-context.component';

/**
 * Confirms deleting a meeting, or with an occurrence cancelling that date, with an optional reason, then runs it; closes with the result once done.
 * @description On failure it stays open with an error toast so the organizer can retry, as the legacy delete dialog does.
 */
@Component({
  selector: 'lfx-meeting-delete-modal',
  imports: [MeetingDialogContextComponent, UiButtonComponent, UiModalComponent, UiNoteComponent, UiTextareaComponent],
  templateUrl: './meeting-delete-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingDeleteModalComponent {
  private readonly dialogRef = inject<DialogRef<MeetingDeleteDialogResult>>(DialogRef);
  private readonly data = inject<MeetingDeleteDialogData>(DIALOG_DATA);
  private readonly meetingService = inject(MeetingService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly occurrence = this.data.occurrence;
  protected readonly recurring = !!this.data.row.meeting.recurrence;
  /** A past date's record may leave out the series' recurrence, so its delete never reads as one meeting only. */
  protected readonly deleteScopeText: string = this.initDeleteScopeText();
  protected readonly origin: MeetingDialogOrigin = this.data.origin ?? 'page';
  /** The row as the context block shows it: on a cancel, the picked date, which can differ from the clicked row's. */
  protected readonly contextRow: MeetingHomeRow = this.occurrence
    ? {
        ...this.data.row,
        occurrence: this.occurrence,
        occurrenceId: this.occurrence.occurrence_id,
        title: this.occurrence.title || this.data.row.meeting.title,
        startTime: this.occurrence.start_time,
        durationMinutes: this.occurrence.duration || this.data.row.meeting.duration || 0,
      }
    : this.data.row;
  /** The invited total the row's attendance block shows, else the registrant counts; null hides the line. */
  protected readonly guestCount: number | null =
    (this.data.row.occurrence ?? this.data.row.meeting).rsvp_summary?.invited ?? resolveMeetingBaseCount(this.data.row.meeting) ?? null;
  protected readonly reasonMaxLength = MEETING_OCCURRENCE_CANCEL_NOTE_MAX_LENGTH;
  protected readonly reason = signal('');
  // Counted like the BFF: code points of the trimmed text.
  protected readonly reasonError: Signal<string> = computed(() =>
    codePointLength(this.reason().trim()) > this.reasonMaxLength ? `Reason must be ${this.reasonMaxLength} characters or fewer.` : ''
  );
  /** True while the request runs; the dialog cannot close meanwhile, or the list would miss the result. */
  public readonly busy = signal(false);
  protected readonly confirmLabel: Signal<string> = computed(() => {
    if (!this.occurrence) return 'Delete Meeting';
    return this.busy() ? 'Canceling...' : 'Cancel Occurrence';
  });

  protected cancel(): void {
    this.dialogRef.close();
  }

  protected confirm(): void {
    if (this.busy() || this.reasonError()) return;
    this.busy.set(true);
    const meeting = this.data.row.meeting;
    const occurrence = this.occurrence;
    const reason = this.reason().trim() || undefined;
    // A past row's id names one past date; the delete goes to its parent meeting.
    const request$: Observable<void> = occurrence
      ? this.meetingService.cancelOccurrence(meeting.id, occurrence.occurrence_id, reason)
      : this.meetingService.deleteMeeting(getMeetingSeriesUid(meeting), this.recurring ? 'series' : undefined, reason);

    request$.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        this.dialogRef.close({ withReason: !!reason });
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const status = error instanceof HttpErrorResponse ? error.status : null;
        this.toast.show({
          variant: 'error',
          position: 'bottom-center',
          message: occurrence ? 'Error' : 'Delete Failed',
          description: occurrence ? this.describeCancelFailure(error, status) : this.describeDeleteFailure(status),
        });
      },
    });
  }

  private initDeleteScopeText(): string {
    if (this.recurring) return 'This will permanently delete the whole series, including every upcoming date.';
    if (isPastMeetingCalendarRow(this.data.row.meeting)) return 'This will permanently delete this meeting, and every upcoming date if it repeats.';
    return 'This will permanently delete this meeting.';
  }

  private describeDeleteFailure(status: number | null): string {
    if (status === 404) return 'Meeting not found. It may have already been deleted.';
    if (status === 403) return 'You do not have permission to delete this meeting.';
    if (status === 500) return 'Server error occurred. Please try again later.';
    if (status === 0) return 'Network error. Please check your connection and try again.';
    return 'Failed to delete meeting. Please try again.';
  }

  private describeCancelFailure(error: unknown, status: number | null): string {
    const message = error instanceof HttpErrorResponse ? error.error?.error : undefined;
    if (status === 400 && typeof message === 'string' && message.includes('already cancelled')) {
      return 'This occurrence has already been cancelled — please refresh the page.';
    }
    if (status === 404) return 'Meeting occurrence not found.';
    if (status === 403) return 'You do not have permission to cancel this occurrence.';
    if (status === 500) return 'Server error occurred while canceling occurrence.';
    if (status === 0) return 'Network error. Please check your connection.';
    return 'Failed to cancel occurrence. Please try again.';
  }
}
