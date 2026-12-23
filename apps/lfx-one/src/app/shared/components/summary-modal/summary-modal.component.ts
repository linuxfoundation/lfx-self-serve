// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, Signal, signal, WritableSignal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { MarkdownRendererComponent } from '@components/markdown-renderer/markdown-renderer.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import { PastMeetingArtifactDeletedResult } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { PastMeetingArtifactDeleteService } from '@services/past-meeting-artifact-delete.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { Subscription, take } from 'rxjs';

@Component({
  selector: 'lfx-summary-modal',
  imports: [ButtonComponent, ReactiveFormsModule, TextareaComponent, MarkdownRendererComponent, ConfirmDialogModule],
  // Own confirmation, rendered by this dialog's <p-confirmDialog>, so it shows over the dialog wherever it was opened from.
  providers: [ConfirmationService],
  templateUrl: './summary-modal.component.html',
})
export class SummaryModalComponent {
  // Injected services
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly dialogConfig = inject(DynamicDialogConfig);
  private readonly meetingService = inject(MeetingService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly artifactDelete = inject(PastMeetingArtifactDeleteService);
  private readonly destroyRef = inject(DestroyRef);

  // Inputs from dialog config
  private readonly summaryUid = this.dialogConfig.data.summaryUid as string;
  private readonly pastMeetingUid = this.dialogConfig.data.pastMeetingUid as string;
  // Optional callback so the opener reflects edit/approve changes immediately,
  // independent of how the dialog is dismissed (Close button, X, or backdrop) —
  // the onClose payload is only produced by the Close button.
  private readonly onSummaryUpdated = this.dialogConfig.data.onSummaryUpdated as ((update: { content: string; approved: boolean }) => void) | undefined;
  public readonly meetingTitle = this.dialogConfig.data.meetingTitle as string;
  public readonly readOnly = signal(!!(this.dialogConfig.data.readOnly as boolean | undefined));
  // Only the meeting organizer may delete the summary, and only one with a uid to delete.
  public readonly canDelete = !!this.dialogConfig.data.canDelete && !!this.summaryUid && !!this.pastMeetingUid;
  public readonly deleting: Signal<boolean> = computed(() => this.artifactDelete.isDeleting('summary', this.pastMeetingUid));

  // Edit mode state
  public readonly isEditMode: WritableSignal<boolean> = signal(false);
  public readonly originalContent: WritableSignal<string> = signal(this.dialogConfig.data.summaryContent as string);
  public readonly isSaving: WritableSignal<boolean> = signal(false);
  public readonly isApproving: WritableSignal<boolean> = signal(false);
  public readonly isApproved: WritableSignal<boolean> = signal(this.dialogConfig.data.approved as boolean);
  private readonly wasUpdated: WritableSignal<boolean> = signal(false);
  /** The summary's ETag (its revision) as read when the current edit started; every write to it makes it stale. */
  private summaryEtag: string | null = null;
  /** The pending edit-start read, dropped when the edit ends or a new one starts so an older read cannot land late. */
  private editRead?: Subscription;
  /** False until the edit-start read has seeded both the text and its ETag; the editor cannot be saved before then. */
  public readonly editReady: WritableSignal<boolean> = signal(false);

  // Reactive form for editing
  public readonly editForm: FormGroup = new FormGroup({
    content: new FormControl(this.dialogConfig.data.summaryContent as string),
  });

  // Raw content for display — rendered as markdown by MarkdownRendererComponent
  public readonly summaryContent: Signal<string> = this.originalContent;

  public constructor() {
    // A read still pending when the dialog closes must not report into a dialog that is gone.
    this.destroyRef.onDestroy(() => this.editRead?.unsubscribe());
  }

  // Public methods
  public enterEditMode(): void {
    // Approving bumps the revision, so an edit opened meanwhile could not be guarded by the ETag it reads.
    if (this.isApproving()) return;
    this.editRead?.unsubscribe();
    this.summaryEtag = null;
    const control = this.editForm.get('content');
    control?.setValue(this.originalContent() || '');
    this.isEditMode.set(true);

    // The text and its ETag are read together when an edit starts (the list carries no ETag) and the
    // editor stays locked until they land, so the revision always guards the text shown. A failed read
    // closes the editor; opening it again retries. No ETag in a successful read is the rollout case.
    if (!this.summaryUid || !this.pastMeetingUid) {
      this.editReady.set(true);
      return;
    }
    this.editReady.set(false);
    control?.disable();
    this.editRead = this.meetingService
      .getPastMeetingSummaryForEdit(this.pastMeetingUid, this.summaryUid)
      .pipe(take(1))
      .subscribe({
        next: ({ summary, etag }) => {
          control?.enable();
          control?.setValue(summary.summary_data?.edited_content || summary.summary_data?.content || (control.value as string));
          this.summaryEtag = etag;
          this.editReady.set(true);
        },
        error: (error: unknown) => {
          console.error('Failed to read the summary for editing:', error);
          control?.enable();
          this.isEditMode.set(false);
          this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Could not load the latest summary. Please try editing again.' });
        },
      });
  }

  public cancelEdit(): void {
    this.editRead?.unsubscribe();
    this.editForm.get('content')?.enable();
    this.editForm.get('content')?.setValue(this.originalContent() || '');
    this.isEditMode.set(false);
  }

  public saveEdit(): void {
    if (!this.editReady()) return;
    this.isSaving.set(true);
    const editedContent = this.editForm.get('content')?.value || '';

    this.meetingService
      .updatePastMeetingSummary(this.pastMeetingUid, this.summaryUid, { edited_content: editedContent }, this.summaryEtag)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.summaryEtag = null;
          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: 'Summary updated successfully',
          });
          this.originalContent.set(editedContent);
          this.wasUpdated.set(true);
          this.isSaving.set(false);
          this.isEditMode.set(false);
          this.onSummaryUpdated?.({ content: editedContent, approved: this.isApproved() });
        },
        error: (error: unknown) => {
          // The ETag is kept: after a 412 a retry of this stale draft must be refused again, not go out unconditional.
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail:
              error instanceof HttpErrorResponse && error.status === 412
                ? 'This summary was changed by someone else since you started editing. Close and reopen it to see the latest.'
                : 'Failed to update summary',
          });
          this.isSaving.set(false);
          console.error('Failed to update summary:', error);
        },
      });
  }

  public approve(): void {
    this.isApproving.set(true);

    this.meetingService
      .approvePastMeetingSummary(this.pastMeetingUid, this.summaryUid)
      .pipe(take(1))
      .subscribe({
        next: () => {
          // Approving is a write too, so the ETag an open edit was started from is now stale.
          this.summaryEtag = null;
          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: 'Summary approved successfully',
          });
          this.isApproved.set(true);
          this.wasUpdated.set(true);
          this.isApproving.set(false);
          this.onSummaryUpdated?.({ content: this.originalContent(), approved: true });
        },
        error: (error: unknown) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: 'Failed to approve summary',
          });
          this.isApproving.set(false);
          console.error('Failed to approve summary:', error);
        },
      });
  }

  public confirmDelete(): void {
    if (!this.canDelete) return;
    this.artifactDelete.confirmDelete(this.confirmationService, { kind: 'summary', pastMeetingUid: this.pastMeetingUid, summaryUid: this.summaryUid }, (kind) =>
      this.dialogRef.close({ deleted: kind } satisfies PastMeetingArtifactDeletedResult)
    );
  }

  public onClose(): void {
    if (this.wasUpdated()) {
      this.dialogRef.close({ updated: true, content: this.originalContent(), approved: this.isApproved() });
    } else {
      this.dialogRef.close();
    }
  }
}
