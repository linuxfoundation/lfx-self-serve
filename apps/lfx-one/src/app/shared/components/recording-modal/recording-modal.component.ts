// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { Component, computed, inject, Signal } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { PastMeetingArtifactDeletedResult } from '@lfx-one/shared/interfaces';
import { PastMeetingArtifactDeleteService } from '@services/past-meeting-artifact-delete.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';

@Component({
  selector: 'lfx-recording-modal',
  imports: [ButtonComponent, ConfirmDialogModule],
  // Own confirmation, rendered by this dialog's <p-confirmDialog>, so it shows over the dialog wherever it was opened from.
  providers: [ConfirmationService],
  templateUrl: './recording-modal.component.html',
})
export class RecordingModalComponent {
  // Injected services
  private readonly clipboard = inject(Clipboard);
  private readonly messageService = inject(MessageService);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly dialogConfig = inject(DynamicDialogConfig);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly artifactDelete = inject(PastMeetingArtifactDeleteService);

  // Inputs from dialog config
  public readonly shareUrl = this.dialogConfig.data.shareUrl as string;
  public readonly meetingTitle = this.dialogConfig.data.meetingTitle as string;
  private readonly pastMeetingUid = (this.dialogConfig.data.pastMeetingUid as string | undefined) ?? '';
  // Only the meeting organizer may delete the recording.
  public readonly canDelete = !!this.dialogConfig.data.canDelete && !!this.pastMeetingUid;
  public readonly deleting: Signal<boolean> = computed(() => this.artifactDelete.isDeleting('recording', this.pastMeetingUid));

  // Public methods
  public copyShareUrl(): void {
    const success = this.clipboard.copy(this.shareUrl);

    if (success) {
      this.messageService.add({
        severity: 'success',
        summary: 'Success',
        detail: 'Recording URL copied to clipboard',
      });
    } else {
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'Failed to copy recording URL',
      });
    }
  }

  public confirmDelete(): void {
    if (!this.canDelete) return;
    this.artifactDelete.confirmDelete(this.confirmationService, { kind: 'recording', pastMeetingUid: this.pastMeetingUid }, (kind) =>
      this.dialogRef.close({ deleted: kind } satisfies PastMeetingArtifactDeletedResult)
    );
  }

  public onClose(): void {
    this.dialogRef.close();
  }
}
