// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, OnInit, PLATFORM_ID, Signal, signal, WritableSignal } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { parseTranscriptVtt, PastMeetingArtifactDeletedResult, TranscriptCue } from '@lfx-one/shared';
import { MeetingService } from '@services/meeting.service';
import { PastMeetingArtifactDeleteService } from '@services/past-meeting-artifact-delete.service';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, of, take } from 'rxjs';

@Component({
  selector: 'lfx-transcript-modal',
  imports: [ButtonComponent, ConfirmDialogModule],
  // Own confirmation, rendered by this dialog's <p-confirmDialog>, so it shows over the dialog wherever it was opened from.
  providers: [ConfirmationService],
  templateUrl: './transcript-modal.component.html',
})
export class TranscriptModalComponent implements OnInit {
  // Injected services
  private readonly dialogConfig = inject(DynamicDialogConfig);
  private readonly meetingService = inject(MeetingService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly artifactDelete = inject(PastMeetingArtifactDeleteService);

  // Inputs from dialog config (defensively read in case the dialog is opened without data)
  private readonly pastMeetingUid = this.dialogConfig.data?.pastMeetingUid as string | undefined;
  public readonly meetingTitle = (this.dialogConfig.data?.meetingTitle as string | undefined) ?? '';
  // Only the meeting organizer may delete the transcript.
  public readonly canDelete: boolean = !!this.dialogConfig.data?.canDelete && !!this.pastMeetingUid;

  // State — the transcript file (WebVTT) is fetched on open and parsed into cues
  public readonly loading: WritableSignal<boolean> = signal(true);
  public readonly cues: WritableSignal<TranscriptCue[]> = signal([]);
  public readonly deleting: Signal<boolean> = computed(() => this.artifactDelete.isDeleting('transcript', this.pastMeetingUid ?? ''));

  public ngOnInit(): void {
    // The transcript fetch is a browser-only side effect — skip during SSR and
    // when the dialog was opened without a meeting id.
    if (!this.pastMeetingUid || !isPlatformBrowser(this.platformId)) {
      this.loading.set(false);
      return;
    }

    this.fetchTranscript(this.pastMeetingUid);
  }

  public confirmDelete(): void {
    if (!this.canDelete || !this.pastMeetingUid) return;
    this.artifactDelete.confirmDelete(this.confirmationService, { kind: 'transcript', pastMeetingUid: this.pastMeetingUid }, (kind) =>
      this.dialogRef.close({ deleted: kind } satisfies PastMeetingArtifactDeletedResult)
    );
  }

  private fetchTranscript(pastMeetingUid: string): void {
    this.meetingService
      .getPastMeetingTranscriptContent(pastMeetingUid)
      .pipe(
        take(1),
        catchError(() => of({ content: '' }))
      )
      .subscribe((result) => {
        this.cues.set(parseTranscriptVtt(result?.content));
        this.loading.set(false);
      });
  }
}
