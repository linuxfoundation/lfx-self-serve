// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { MEETING_EXPORT_EVENT, MEETING_EXPORT_FORMAT_OPTIONS } from '@lfx-one/shared/constants';
import { Meeting, MeetingHomeRow } from '@lfx-one/shared/interfaces';
import { signal } from '@angular/core';
import { MeetingService } from '@services/meeting.service';
import { PlausibleService } from '@services/plausible.service';
import { SegmentService } from '@services/segment.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingsHomeExportService } from './meetings-home-export.service';

const ROW: MeetingHomeRow = {
  key: 'synthetic-past-meeting',
  meeting: { id: 'synthetic-meeting', title: 'Synthetic sync' } as Meeting,
  occurrence: null,
  title: 'Synthetic sync',
  occurrenceId: null,
  startTime: new Date(2026, 8, 25, 9, 0).toISOString(),
  durationMinutes: 30,
};

describe('MeetingsHomeExportService', () => {
  let show: ReturnType<typeof vi.fn>;
  let plausibleEvent: ReturnType<typeof vi.fn>;
  let segmentEvent: ReturnType<typeof vi.fn>;
  let click: ReturnType<typeof vi.spyOn>;
  let downloadPastMeetingExport: ReturnType<typeof vi.fn>;
  let service: MeetingsHomeExportService;

  beforeEach(() => {
    show = vi.fn();
    plausibleEvent = vi.fn();
    segmentEvent = vi.fn();
    downloadPastMeetingExport = vi.fn();
    // jsdom has no object URLs and does not navigate on a link click.
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn().mockReturnValue('blob:synthetic'), revokeObjectURL: vi.fn() }));
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: UiToastService, useValue: { show } },
        { provide: PlausibleService, useValue: { trackEvent: plausibleEvent } },
        { provide: SegmentService, useValue: { trackEvent: segmentEvent } },
        { provide: MeetingService, useValue: { downloadPastMeetingExport } },
      ],
    });
    service = TestBed.inject(MeetingsHomeExportService);
  });

  afterEach(() => {
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it('saves the file under its dated name, reports it and counts it without the content', () => {
    vi.useFakeTimers();
    service.download(ROW, 'transcript', MEETING_EXPORT_FORMAT_OPTIONS.txt, () => 'Synthetic text');

    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe('2026-09-25_synthetic-sync_transcript.txt');
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    vi.useRealTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic');
    expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'Downloaded 2026-09-25_synthetic-sync_transcript.txt' });
    const properties = { contentType: 'transcript', format: 'txt', meetingId: 'synthetic-meeting' };
    expect(plausibleEvent).toHaveBeenCalledWith(MEETING_EXPORT_EVENT, properties);
    expect(segmentEvent).toHaveBeenCalledWith(MEETING_EXPORT_EVENT, properties);
  });

  it('reports a file it could not build and counts nothing', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    service.download(ROW, 'summary', MEETING_EXPORT_FORMAT_OPTIONS.md, () => {
      throw new Error('synthetic failure');
    });

    expect(click).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledWith({ variant: 'error', position: 'bottom-center', message: "Couldn't download the summary. Try again." });
    expect(plausibleEvent).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('fetches a generated PDF, shows the spinner only after 300 ms, and saves it under the dated name', () => {
    vi.useFakeTimers();
    const response = new Subject<{ blob: Blob; fileName: string }>();
    downloadPastMeetingExport.mockReturnValue(response);
    const busy = signal(false);

    service.downloadGenerated(ROW, 'summary', MEETING_EXPORT_FORMAT_OPTIONS.pdf, 'synthetic-past-meeting', busy);
    expect(downloadPastMeetingExport).toHaveBeenCalledWith('synthetic-past-meeting', 'summary', 'pdf', expect.any(String));
    // A second pick before the spinner shows starts nothing either.
    service.downloadGenerated(ROW, 'summary', MEETING_EXPORT_FORMAT_OPTIONS.docx, 'synthetic-past-meeting', busy);
    expect(downloadPastMeetingExport).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(299);
    expect(busy()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(busy()).toBe(true);
    // A second click while busy starts nothing.
    service.downloadGenerated(ROW, 'summary', MEETING_EXPORT_FORMAT_OPTIONS.pdf, 'synthetic-past-meeting', busy);
    expect(downloadPastMeetingExport).toHaveBeenCalledTimes(1);

    response.next({ blob: new Blob(['%PDF']), fileName: 'server-name.pdf' });
    vi.runAllTimers();
    vi.useRealTimers();

    expect(busy()).toBe(false);
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('2026-09-25_synthetic-sync_summary.pdf');
    expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'Downloaded 2026-09-25_synthetic-sync_summary.pdf' });
    expect(plausibleEvent).toHaveBeenCalledWith(MEETING_EXPORT_EVENT, { contentType: 'summary', format: 'pdf', meetingId: 'synthetic-meeting' });
  });

  it('reports a failed generated download, never shows the spinner for a fast failure, and counts nothing', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    downloadPastMeetingExport.mockReturnValue(throwError(() => new Error('synthetic 404')));
    const busy = signal(false);

    service.downloadGenerated(ROW, 'transcript', MEETING_EXPORT_FORMAT_OPTIONS.docx, 'synthetic-past-meeting', busy);

    expect(busy()).toBe(false);
    expect(click).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledWith({ variant: 'error', position: 'bottom-center', message: "Couldn't download the transcript. Try again." });
    expect(plausibleEvent).not.toHaveBeenCalled();
    // A failure frees the dialog for a retry.
    service.downloadGenerated(ROW, 'transcript', MEETING_EXPORT_FORMAT_OPTIONS.docx, 'synthetic-past-meeting', busy);
    expect(downloadPastMeetingExport).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });
});
