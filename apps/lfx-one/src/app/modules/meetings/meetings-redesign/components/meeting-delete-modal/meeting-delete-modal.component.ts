// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, Signal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MEETING_OCCURRENCE_CANCEL_NOTE_MAX_LENGTH } from '@lfx-one/shared/constants';
import { MeetingCancelScope, MeetingDeleteDialogData, MeetingDeleteDialogResult, MeetingDialogOrigin, MeetingHomeRow } from '@lfx-one/shared/interfaces';
import {
  codePointLength,
  getFollowingOccurrenceIds,
  getMeetingSeriesUid,
  isFirstMeetingOccurrence,
  isPastMeetingCalendarRow,
  resolveMeetingBaseCount,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiRadioGroupComponent } from '@shared/uikit/radio/radio-group.component';
import { UiRadioComponent } from '@shared/uikit/radio/radio.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { Observable, take } from 'rxjs';

import { MeetingDialogContextComponent } from '../meeting-dialog-context/meeting-dialog-context.component';

/**
 * Confirms deleting a meeting, or with an occurrence cancelling that date, with an optional reason, then runs it; closes with the result once done.
 * @description A recurring meeting's cancel asks for the scope first: this occurrence, this and following occurrences, or all occurrences,
 * as in PCC and Google Calendar. "This and following" ends the series before the date, so earlier dates stay on guests' calendars, and takes
 * no reason because that write carries none; "all" deletes the whole series. From the series' first date the two are the same delete.
 * On failure it stays open with an error toast so the organizer can retry, as the legacy delete dialog does.
 */
@Component({
  selector: 'lfx-meeting-delete-modal',
  imports: [MeetingDialogContextComponent, UiButtonComponent, UiModalComponent, UiNoteComponent, UiRadioComponent, UiRadioGroupComponent, UiTextareaComponent],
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
  /** A cancel of one date of a series asks how far it reaches; a delete of a whole meeting does not. */
  protected readonly scopeChoice = !!this.occurrence && this.recurring;
  /** The default is the narrowest scope, as the cancel always was. */
  protected readonly scope = signal<MeetingCancelScope>('occurrence');
  /** From the first date, "this and following" covers the whole series. */
  private readonly firstDate = !!this.occurrence && isFirstMeetingOccurrence(this.data.row.meeting, this.occurrence);
  /** What the confirm runs: a delete of a whole meeting reads as "all", and a series' first date makes "this and following" the same delete. */
  protected readonly effectiveScope: Signal<MeetingCancelScope> = computed(() => {
    if (!this.occurrence) return 'all';
    return this.scope() === 'following' && this.firstDate ? 'all' : this.scope();
  });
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
    this.showReason() && codePointLength(this.reason().trim()) > this.reasonMaxLength ? `Reason must be ${this.reasonMaxLength} characters or fewer.` : ''
  );
  /** The end-date write of "this and following" carries no reason, so the field only shows for the other scopes. */
  protected readonly showReason: Signal<boolean> = computed(() => this.effectiveScope() !== 'following');
  /** True while the request runs; the dialog cannot close meanwhile, or the list would miss the result. */
  public readonly busy = signal(false);
  protected readonly confirmLabel: Signal<string> = computed(() => {
    if (!this.occurrence) return 'Delete Meeting';
    if (this.busy()) return 'Canceling...';
    const labels: Record<MeetingCancelScope, string> = {
      occurrence: 'Cancel Occurrence',
      following: 'Cancel This and Following',
      all: 'Cancel All Occurrences',
    };
    return labels[this.effectiveScope()];
  });

  protected cancel(): void {
    this.dialogRef.close();
  }

  protected confirm(): void {
    if (this.busy() || this.reasonError()) return;
    this.busy.set(true);
    const meeting = this.data.row.meeting;
    const occurrence = this.occurrence;
    const scope = this.effectiveScope();
    const reason = this.showReason() ? this.reason().trim() || undefined : undefined;
    // A past row's id names one past date; the delete goes to its parent meeting.
    const request$: Observable<void> = occurrence
      ? this.buildCancelRequest(scope, meeting.id, occurrence.occurrence_id, reason)
      : this.meetingService.deleteMeeting(getMeetingSeriesUid(meeting), this.recurring ? 'series' : undefined, reason);

    request$.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        const result: MeetingDeleteDialogResult = { withReason: !!reason, scope };
        if (occurrence && scope === 'following') result.occurrenceIds = getFollowingOccurrenceIds(meeting, occurrence);
        this.dialogRef.close(result);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const status = error instanceof HttpErrorResponse ? error.status : null;
        this.toast.show({
          variant: 'error',
          position: 'bottom-center',
          message: scope === 'all' ? 'Delete Failed' : 'Error',
          description: this.describeFailure(scope, error, status),
        });
      },
    });
  }

  private buildCancelRequest(scope: MeetingCancelScope, meetingId: string, occurrenceId: string, reason: string | undefined): Observable<void> {
    if (scope === 'all') return this.meetingService.deleteMeeting(getMeetingSeriesUid(this.data.row.meeting), 'series', reason);
    if (scope === 'following') return this.meetingService.cancelFollowingOccurrences(meetingId, occurrenceId);
    return this.meetingService.cancelOccurrence(meetingId, occurrenceId, reason);
  }

  private initDeleteScopeText(): string {
    if (this.recurring) return 'This will permanently delete the whole series, including every upcoming date.';
    if (isPastMeetingCalendarRow(this.data.row.meeting)) return 'This will permanently delete this meeting, and every upcoming date if it repeats.';
    return 'This will permanently delete this meeting.';
  }

  private describeFailure(scope: MeetingCancelScope, error: unknown, status: number | null): string {
    if (scope === 'all') return this.describeDeleteFailure(status);
    if (scope === 'following') return this.describeFollowingFailure(status);
    return this.describeCancelFailure(error, status);
  }

  private describeDeleteFailure(status: number | null): string {
    if (status === 404) return 'Meeting not found. It may have already been deleted.';
    if (status === 403) return 'You do not have permission to delete this meeting.';
    if (status === 500) return 'Server error occurred. Please try again later.';
    if (status === 0) return 'Network error. Please check your connection and try again.';
    return 'Failed to delete meeting. Please try again.';
  }

  private describeFollowingFailure(status: number | null): string {
    if (status === 409 || status === 412) return 'This meeting was changed while this was open — please refresh the page and try again.';
    if (status === 404) return 'Meeting occurrence not found.';
    if (status === 403) return 'You do not have permission to cancel these occurrences.';
    if (status === 500) return 'Server error occurred while canceling occurrences.';
    if (status === 0) return 'Network error. Please check your connection.';
    return 'Failed to cancel this and the following occurrences. Please try again.';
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
