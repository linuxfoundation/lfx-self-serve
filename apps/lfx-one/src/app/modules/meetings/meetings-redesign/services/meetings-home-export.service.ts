// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { MEETING_EXPORT_EVENT } from '@lfx-one/shared/constants';
import { MeetingExportFormatOption, MeetingExportKind, MeetingHomeRow } from '@lfx-one/shared/interfaces';
import { downloadFromUrl, getMeetingExportFilename, isPastMeetingCalendarRow } from '@lfx-one/shared/utils';
import { PlausibleService } from '@services/plausible.service';
import { SegmentService } from '@services/segment.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';

/** Downloads a past meeting's transcript or AI summary from its dialog, reports it, and counts it without the content. */
@Injectable({ providedIn: 'root' })
export class MeetingsHomeExportService {
  private readonly document = inject(DOCUMENT);
  private readonly toast = inject(UiToastService);
  private readonly plausible = inject(PlausibleService);
  private readonly segment = inject(SegmentService);

  /** Saves the text `build` returns as a UTF-8 file named after the row's date and title. */
  public download(row: MeetingHomeRow, kind: MeetingExportKind, option: MeetingExportFormatOption, build: () => string): void {
    const filename = getMeetingExportFilename(row.startTime, row.title, kind, option.format);
    const view = this.document.defaultView;
    if (!view) return;
    try {
      const url = view.URL.createObjectURL(new Blob([build()], { type: `${option.mimeType};charset=utf-8` }));
      downloadFromUrl(url, filename);
      // Deferred: some browsers start the download asynchronously, and revoking at once can invalidate the URL first.
      setTimeout(() => view.URL.revokeObjectURL(url), 0);
    } catch (error) {
      console.error(`Failed to download the meeting ${kind}:`, error);
      this.toast.show({ variant: 'error', position: 'bottom-center', message: `Couldn't download the ${kind}. Try again.` });
      return;
    }
    this.toast.show({ variant: 'dark', message: `Downloaded ${filename}` });
    // The series id, like the drawer's open event, so a past date groups with its meeting.
    const meetingId = isPastMeetingCalendarRow(row.meeting) ? row.meeting.meeting_id : row.meeting.id;
    const properties = { contentType: kind, format: option.format, meetingId };
    this.plausible.trackEvent(MEETING_EXPORT_EVENT, properties);
    this.segment.trackEvent(MEETING_EXPORT_EVENT, properties);
  }
}
