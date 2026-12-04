// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MEETING_TRANSCRIPT_EXPORT_FORMATS } from '@lfx-one/shared/constants';
import { MeetingExportFormatOption, MeetingTranscriptDialogData, TranscriptCue, TranscriptCueRow } from '@lfx-one/shared/interfaces';
import {
  buildMeetingTranscriptText,
  formatMeetingWhenFull,
  getTranscriptSpeakerPhoto,
  getTranscriptSpeakerPhotos,
  isMeetingExportServerFormat,
  parseTranscriptVtt,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

import { MeetingArtifactDeleteService } from '../../services/meeting-artifact-delete.service';
import { MeetingsHomeExportService } from '../../services/meetings-home-export.service';
import { MeetingDialogContextComponent } from '../meeting-dialog-context/meeting-dialog-context.component';
import { MeetingDownloadMenuComponent } from '../meeting-download-menu/meeting-download-menu.component';

/**
 * Transcript of a past meeting on the meetings home: one message per cue with the speaker, its start time and the text.
 * @description Loads and parses the transcript file like the legacy transcript modal; a failed load shows an error with Retry.
 */
@Component({
  selector: 'lfx-meeting-transcript-dialog',
  imports: [
    MeetingDialogContextComponent,
    MeetingDownloadMenuComponent,
    UiAvatarComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiModalComponent,
    UiSpinnerComponent,
  ],
  templateUrl: './meeting-transcript-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingTranscriptDialogComponent {
  private readonly data = inject<MeetingTranscriptDialogData>(DIALOG_DATA);
  private readonly meetingService = inject(MeetingService);
  private readonly artifactDelete = inject(MeetingArtifactDeleteService);
  private readonly dialogRef = inject(DialogRef);
  private readonly exporter = inject(MeetingsHomeExportService);

  /** Only the organizer (write access) may delete; upstream enforces it too. */
  protected readonly canDelete: boolean = this.data.row.meeting.organizer === true;
  protected readonly row = this.data.row;
  protected readonly origin = this.data.origin ?? 'page';
  protected readonly exportFormats = MEETING_TRANSCRIPT_EXPORT_FORMATS;
  private readonly reload = signal(0);
  /** A server-generated file is on its way; the Download button shows a spinner. */
  protected readonly exporting = signal(false);
  /** Undefined while loading, `'error'` after a failed load. */
  protected readonly cues: Signal<TranscriptCue[] | 'error' | undefined> = this.initCues();
  private readonly speakerPhotos: Signal<Map<string, string>> = this.initSpeakerPhotos();
  /** The cues with each speaker's photo resolved once, not per change detection. */
  protected readonly cueRows: Signal<TranscriptCueRow[] | 'error' | undefined> = this.initCueRows();
  /** The loaded cues when there are any; Download shows only then. */
  protected readonly exportCues: Signal<TranscriptCue[] | null> = this.initExportCues();

  protected retry(): void {
    this.reload.update((count) => count + 1);
  }

  protected download(option: MeetingExportFormatOption): void {
    const cues = this.exportCues();
    if (!cues) return;
    if (isMeetingExportServerFormat(option.format)) {
      this.exporter.downloadGenerated(this.row, 'transcript', option, this.data.pastMeetingId, this.exporting);
      return;
    }
    this.exporter.download(this.row, 'transcript', option, () => buildMeetingTranscriptText(this.row.title, formatMeetingWhenFull(this.row), cues));
  }

  /** Organizer only: confirms and deletes, then closes; the opener shows the deletion. */
  protected deleteArtifact(): void {
    if (!this.canDelete) return;
    this.artifactDelete.delete(this.data.pastMeetingId, 'transcript', null, () => {
      this.data.onDeleted?.();
      this.dialogRef.close();
    });
  }

  private initCues(): Signal<TranscriptCue[] | 'error' | undefined> {
    const cues$ = toObservable(this.reload).pipe(
      switchMap(() =>
        this.meetingService.getPastMeetingTranscriptContent(this.data.pastMeetingId).pipe(
          map((result): TranscriptCue[] | 'error' => parseTranscriptVtt(result?.content)),
          catchError((error: unknown) => {
            console.error('Failed to load the meeting transcript:', error);
            return of('error' as const);
          }),
          startWith(undefined)
        )
      )
    );
    return toSignal(cues$, { initialValue: undefined });
  }

  private initExportCues(): Signal<TranscriptCue[] | null> {
    return computed(() => {
      const cues = this.cues();
      return Array.isArray(cues) && cues.length > 0 ? cues : null;
    });
  }

  private initCueRows(): Signal<TranscriptCueRow[] | 'error' | undefined> {
    return computed(() => {
      const cues = this.cues();
      if (!Array.isArray(cues)) return cues;
      const photos = this.speakerPhotos();
      return cues.map((cue) => ({ ...cue, photo: getTranscriptSpeakerPhoto(photos, cue.speaker) }));
    });
  }

  private initSpeakerPhotos(): Signal<Map<string, string>> {
    // The transcript only names speakers, so photos come from the participants; without them the avatars keep initials.
    const participants = toSignal(
      this.meetingService.getPastMeetingParticipants(this.data.pastMeetingId).pipe(
        catchError((error: unknown) => {
          console.error('Failed to load the past meeting participants:', error);
          return of([]);
        })
      ),
      { initialValue: [] }
    );
    return computed(() => getTranscriptSpeakerPhotos(participants()));
  }
}
