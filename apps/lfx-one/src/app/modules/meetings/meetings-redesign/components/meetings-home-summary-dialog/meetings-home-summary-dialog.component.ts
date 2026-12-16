// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, Signal, signal } from '@angular/core';
import { MarkdownRendererComponent } from '@components/markdown-renderer/markdown-renderer.component';
import { MEETING_SUMMARY_EXPORT_FORMATS } from '@lfx-one/shared/constants';
import { MeetingExportFormatOption, MeetingSummaryDialogData, PastMeetingSummary } from '@lfx-one/shared/interfaces';
import {
  buildMeetingSummaryMarkdown,
  formatMeetingWhenFull,
  getPastMeetingSummaryContent,
  isMeetingExportServerFormat,
  isPastMeetingSummaryAwaitingApproval,
  isPastMeetingSummaryReadOnly,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { Subscription, take } from 'rxjs';

import { MeetingArtifactDeleteService } from '../../services/meeting-artifact-delete.service';
import { MeetingsHomeExportService } from '../../services/meetings-home-export.service';
import { MeetingDialogContextComponent } from '../meeting-dialog-context/meeting-dialog-context.component';
import { MeetingDownloadMenuComponent } from '../meeting-download-menu/meeting-download-menu.component';

/** AI summary of a past meeting on the meetings home, as markdown; an organizer or Meeting Host can also edit and approve it. */
@Component({
  selector: 'lfx-meetings-home-summary-dialog',
  imports: [
    MarkdownRendererComponent,
    MeetingDialogContextComponent,
    MeetingDownloadMenuComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiModalComponent,
    UiTextareaComponent,
  ],
  templateUrl: './meetings-home-summary-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingsHomeSummaryDialogComponent {
  private readonly data = inject<MeetingSummaryDialogData>(DIALOG_DATA);
  private readonly meetingService = inject(MeetingService);
  private readonly artifactDelete = inject(MeetingArtifactDeleteService);
  private readonly dialogRef = inject(DialogRef);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly clipboard = inject(Clipboard);
  private readonly exporter = inject(MeetingsHomeExportService);
  // showPending skips the approval gate, the helper's only reviewer branch.
  private readonly reader = this.data.showPending ? { can_review_summary: true } : this.data.row.meeting;

  /** Only the organizer (write access) may delete; upstream enforces it too. */
  protected readonly canDelete: boolean = this.data.row.meeting.organizer === true && !!this.data.summary.uid;
  protected readonly row = this.data.row;
  protected readonly origin = this.data.origin ?? 'page';
  protected readonly exportFormats = MEETING_SUMMARY_EXPORT_FORMATS;
  protected readonly readOnly = isPastMeetingSummaryReadOnly(this.data.row.meeting, this.data.summary);
  protected readonly summary = signal<PastMeetingSummary>(this.data.summary);
  protected readonly editing = signal(false);
  protected readonly draft = signal('');
  protected readonly saving = signal(false);
  protected readonly approving = signal(false);
  /** A server-generated file is on its way; the Download button shows a spinner. */
  protected readonly exporting = signal(false);
  /** The summary's ETag (its revision) as read when the current edit started; every write to it makes it stale. */
  private summaryEtag: string | null = null;
  /** The pending edit-start read, dropped when the edit ends or a new one starts so an older read cannot land late. */
  private editRead?: Subscription;
  /** False until the edit-start read has seeded both the text and its ETag; the editor cannot be saved before then. */
  protected readonly editReady = signal(false);
  /** A blank summary is not saved. */
  protected readonly canSave: Signal<boolean> = computed(() => this.draft().trim() !== '');
  protected readonly content: Signal<string> = computed(() => getPastMeetingSummaryContent(this.reader, this.summary()) ?? '');
  /** Saved text the viewer may copy or download: not while editing, and an unapproved one only for a summary reviewer (organizer or Meeting Host). */
  protected readonly exportContent: Signal<string | null> = computed(() =>
    this.editing() ? null : getPastMeetingSummaryContent(this.data.row.meeting, this.summary())
  );
  protected readonly awaitingReview: Signal<boolean> = computed(() => !this.readOnly && isPastMeetingSummaryAwaitingApproval(this.summary()));
  /** A reader shown a summary before an organizer or Meeting Host approved it. */
  protected readonly pendingReview: Signal<boolean> = computed(
    () => this.readOnly && !!this.data.showPending && isPastMeetingSummaryAwaitingApproval(this.summary())
  );

  public constructor() {
    // A read still pending when the dialog closes must not report into a dialog that is gone.
    this.destroyRef.onDestroy(() => this.editRead?.unsubscribe());
  }

  protected edit(): void {
    this.editRead?.unsubscribe();
    this.summaryEtag = null;
    this.draft.set(this.content());
    this.editReady.set(false);
    this.editing.set(true);

    // The text and its ETag are read together when an edit starts (the list carries no ETag) and the
    // editor stays locked until they land, so the revision always guards the text shown. A failed read
    // closes the editor; opening it again retries. No ETag in a successful read is the rollout case.
    this.editRead = this.meetingService
      .getPastMeetingSummaryForEdit(this.data.row.key, this.summary().uid)
      .pipe(take(1))
      .subscribe({
        next: ({ summary, etag }) => {
          this.draft.set(getPastMeetingSummaryContent(this.reader, summary) ?? this.draft());
          this.summaryEtag = etag;
          this.editReady.set(true);
        },
        error: (error: unknown) => {
          console.error('Failed to read the summary for editing:', error);
          this.editing.set(false);
          this.toast.show({ variant: 'error', position: 'bottom-center', message: 'Could not load the latest summary. Please try editing again.' });
        },
      });
  }

  protected cancelEdit(): void {
    this.editRead?.unsubscribe();
    this.editing.set(false);
  }

  protected save(): void {
    if (!this.canSave() || !this.editReady()) return;
    const summary = this.summary();
    const editedContent = this.draft();
    this.saving.set(true);
    this.meetingService
      .updatePastMeetingSummary(this.data.row.key, summary.uid, { edited_content: editedContent }, this.summaryEtag)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.summaryEtag = null;
          this.saving.set(false);
          this.editing.set(false);
          this.apply({ ...summary, summary_data: { ...summary.summary_data, edited_content: editedContent } });
          this.toast.show({ variant: 'dark', message: 'Summary updated successfully' });
        },
        error: (error: unknown) => {
          console.error('Failed to update summary:', error);
          // The ETag is kept: after a 412 a retry of this stale draft must be refused again, not go out unconditional.
          this.saving.set(false);
          this.toast.show({
            variant: 'error',
            position: 'bottom-center',
            message:
              error instanceof HttpErrorResponse && error.status === 412
                ? 'This summary was changed by someone else since you started editing. Close and reopen it to see the latest.'
                : 'Failed to update summary',
          });
        },
      });
  }

  protected approve(): void {
    const summary = this.summary();
    this.approving.set(true);
    this.meetingService
      .approvePastMeetingSummary(this.data.row.key, summary.uid)
      .pipe(take(1))
      .subscribe({
        next: () => {
          // Approving is a write too, so the ETag an open edit was started from is now stale.
          this.summaryEtag = null;
          this.approving.set(false);
          this.apply({ ...summary, approved: true });
          this.toast.show({ variant: 'dark', message: 'Summary approved successfully' });
        },
        error: (error: unknown) => {
          console.error('Failed to approve summary:', error);
          this.approving.set(false);
          this.toast.show({ variant: 'error', position: 'bottom-center', message: 'Failed to approve summary' });
        },
      });
  }

  /** Call it straight from the click: Safari only allows the copy during the user's gesture. */
  protected copy(): void {
    const content = this.exportContent();
    if (!content) return;
    if (this.clipboard.copy(content)) {
      this.toast.show({ variant: 'dark', message: 'Meeting summary copied to clipboard' });
    } else {
      this.toast.show({ variant: 'error', position: 'bottom-center', message: 'Failed to copy summary' });
    }
  }

  protected download(option: MeetingExportFormatOption): void {
    const content = this.exportContent();
    if (!content) return;
    const row = this.data.row;
    if (isMeetingExportServerFormat(option.format)) {
      // The row key names the past meeting, as for edits; the server applies the same approval rule.
      this.exporter.downloadGenerated(row, 'summary', option, row.key, this.exporting);
      return;
    }
    this.exporter.download(row, 'summary', option, () => buildMeetingSummaryMarkdown(row.title, formatMeetingWhenFull(row), content));
  }

  /** Organizer only: confirms and deletes, then closes; the opener shows the deletion. */
  protected deleteArtifact(): void {
    if (!this.canDelete) return;
    this.artifactDelete.delete(this.data.row.key, 'summary', this.summary().uid, () => {
      this.data.onDeleted?.();
      this.dialogRef.close();
    });
  }

  /** Reports each saved change straight away, so the opener is in step however the dialog is closed. */
  private apply(summary: PastMeetingSummary): void {
    this.summary.set(summary);
    this.data.onChange?.(summary);
  }
}
