// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MeetingService } from '@services/meeting.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingArtifactRestoreService } from './meeting-artifact-restore.service';

describe('MeetingArtifactRestoreService', () => {
  let service: MeetingArtifactRestoreService;
  let meetingService: Record<string, ReturnType<typeof vi.fn>>;
  let toast: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    meetingService = { restorePastMeetingArtifact: vi.fn().mockReturnValue(of(undefined)) };
    toast = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: MeetingService, useValue: meetingService },
        { provide: UiToastService, useValue: { show: toast } },
      ],
    });
    service = TestBed.inject(MeetingArtifactRestoreService);
  });

  it('restores without a confirmation, toasts, and tells the caller', () => {
    const onRestored = vi.fn();
    service.restore('pm-1', 'recording', onRestored);

    expect(meetingService['restorePastMeetingArtifact']).toHaveBeenCalledWith({ kind: 'recording', pastMeetingUid: 'pm-1' });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'dark', message: 'Recording restored', wide: true }));
    expect(onRestored).toHaveBeenCalledTimes(1);
  });

  it('toasts why a restore failed and leaves the caller unchanged', () => {
    meetingService['restorePastMeetingArtifact'].mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    const onRestored = vi.fn();
    service.restore('pm-1', 'transcript', onRestored);

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'error', description: "The transcript can't be restored: Zoom no longer has it in its trash." })
    );
    expect(onRestored).not.toHaveBeenCalled();
    expect(service.isRestoring('transcript', 'pm-1')).toBe(false);
  });

  it('marks the restore in flight and ignores a second request for it', () => {
    const pending = new Subject<void>();
    meetingService['restorePastMeetingArtifact'].mockReturnValue(pending);
    service.restore('pm-1', 'recording', vi.fn());
    service.restore('pm-1', 'recording', vi.fn());

    expect(service.isRestoring('recording', 'pm-1')).toBe(true);
    expect(meetingService['restorePastMeetingArtifact']).toHaveBeenCalledTimes(1);

    pending.next();
    expect(service.isRestoring('recording', 'pm-1')).toBe(false);
  });
});
