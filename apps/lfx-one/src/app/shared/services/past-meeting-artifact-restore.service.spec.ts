// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MeetingService } from '@services/meeting.service';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PastMeetingArtifactDeleteService } from './past-meeting-artifact-delete.service';
import { PastMeetingArtifactRestoreService } from './past-meeting-artifact-restore.service';

describe('PastMeetingArtifactRestoreService', () => {
  let service: PastMeetingArtifactRestoreService;
  let artifactDelete: PastMeetingArtifactDeleteService;
  let meetingService: Record<string, ReturnType<typeof vi.fn>>;
  let toast: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    meetingService = { restorePastMeetingArtifact: vi.fn().mockReturnValue(of(undefined)) };
    toast = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: MeetingService, useValue: meetingService },
        { provide: MessageService, useValue: { add: toast } },
      ],
    });
    service = TestBed.inject(PastMeetingArtifactRestoreService);
    artifactDelete = TestBed.inject(PastMeetingArtifactDeleteService);
  });

  it('restores without a confirmation, toasts, and tells the caller', () => {
    const onRestored = vi.fn();
    service.restore({ kind: 'transcript', pastMeetingUid: 'pm-1' }, onRestored);

    expect(meetingService['restorePastMeetingArtifact']).toHaveBeenCalledWith({ kind: 'transcript', pastMeetingUid: 'pm-1' });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Transcript restored' }));
    expect(onRestored).toHaveBeenCalledWith('transcript');
  });

  it('records the restore where every surface reads the deleted state', () => {
    expect(artifactDelete.isRestored('recording', 'pm-1')).toBe(false);
    service.restore({ kind: 'recording', pastMeetingUid: 'pm-1' }, vi.fn());

    expect(artifactDelete.isRestored('recording', 'pm-1')).toBe(true);
    expect(artifactDelete.isDeleted('recording', 'pm-1')).toBe(false);
    expect(artifactDelete.isRestored('transcript', 'pm-1')).toBe(false);
  });

  it('toasts why a restore failed and leaves the caller unchanged', () => {
    meetingService['restorePastMeetingArtifact'].mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    const onRestored = vi.fn();
    service.restore({ kind: 'recording', pastMeetingUid: 'pm-1' }, onRestored);

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: "The recording can't be restored: Zoom no longer has it in its trash." })
    );
    expect(onRestored).not.toHaveBeenCalled();
    expect(artifactDelete.isRestored('recording', 'pm-1')).toBe(false);
    expect(service.isRestoring('recording', 'pm-1')).toBe(false);
  });

  it('marks the restore in flight and ignores a second request for it', () => {
    const pending = new Subject<void>();
    meetingService['restorePastMeetingArtifact'].mockReturnValue(pending);
    service.restore({ kind: 'recording', pastMeetingUid: 'pm-1' }, vi.fn());
    service.restore({ kind: 'recording', pastMeetingUid: 'pm-1' }, vi.fn());

    expect(service.isRestoring('recording', 'pm-1')).toBe(true);
    expect(meetingService['restorePastMeetingArtifact']).toHaveBeenCalledTimes(1);

    pending.next();
    expect(service.isRestoring('recording', 'pm-1')).toBe(false);
  });
});
