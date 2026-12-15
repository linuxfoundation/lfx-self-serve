// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { MeetingService } from '@services/meeting.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PastMeetingArtifactDeleteService } from './past-meeting-artifact-delete.service';

describe('PastMeetingArtifactDeleteService', () => {
  let service: PastMeetingArtifactDeleteService;
  let meetingService: Record<string, ReturnType<typeof vi.fn>>;
  let toast: ReturnType<typeof vi.fn>;
  let confirm: ReturnType<typeof vi.fn>;
  let confirmationService: ConfirmationService;

  /** Runs the confirmation's accept, as the organizer clicking the danger button would. */
  function accept(): void {
    (confirm.mock.calls[0][0] as Confirmation).accept?.();
  }

  beforeEach(() => {
    meetingService = {
      deletePastMeetingArtifact: vi.fn().mockReturnValue(of(undefined)),
    };
    toast = vi.fn();
    confirm = vi.fn();
    confirmationService = { confirm } as unknown as ConfirmationService;
    TestBed.configureTestingModule({
      providers: [
        { provide: MeetingService, useValue: meetingService },
        { provide: MessageService, useValue: { add: toast } },
      ],
    });
    service = TestBed.inject(PastMeetingArtifactDeleteService);
  });

  it('asks for confirmation with the danger copy and deletes nothing until accepted', () => {
    service.confirmDelete(confirmationService, { kind: 'recording', pastMeetingUid: 'pm-1' }, vi.fn());

    expect(confirm.mock.calls[0][0]).toMatchObject({
      header: 'Delete recording?',
      acceptLabel: 'Delete recording',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
    });
    expect(meetingService['deletePastMeetingArtifact']).not.toHaveBeenCalled();
  });

  it('deletes the recording on accept, toasts and reports it deleted', () => {
    const onDeleted = vi.fn();
    service.confirmDelete(confirmationService, { kind: 'recording', pastMeetingUid: 'pm-1' }, onDeleted);
    accept();

    expect(meetingService['deletePastMeetingArtifact']).toHaveBeenCalledWith({ kind: 'recording', pastMeetingUid: 'pm-1' });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: 'Recording deleted' }));
    expect(onDeleted).toHaveBeenCalledWith('recording');
    // Remembered here too, so a dialog dismissed before the delete settled still reports it to its opener.
    expect(service.isDeleted('recording', 'pm-1')).toBe(true);
    expect(service.isDeleted('recording', 'pm-2')).toBe(false);
  });

  it('passes the summary uid through with the request', () => {
    service.confirmDelete(confirmationService, { kind: 'summary', pastMeetingUid: 'pm-1', summaryUid: 'sum-1' }, vi.fn());
    accept();

    expect(meetingService['deletePastMeetingArtifact']).toHaveBeenCalledWith({ kind: 'summary', pastMeetingUid: 'pm-1', summaryUid: 'sum-1' });
  });

  it('toasts the failure and leaves the caller unchanged when the delete fails', () => {
    meetingService['deletePastMeetingArtifact'].mockReturnValue(throwError(() => new Error('500')));
    const onDeleted = vi.fn();
    service.confirmDelete(confirmationService, { kind: 'summary', pastMeetingUid: 'pm-1', summaryUid: 'sum-1' }, onDeleted);
    accept();

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: "Couldn't delete the AI summary. Please try again." }));
    expect(onDeleted).not.toHaveBeenCalled();
    expect(service.isDeleting('summary', 'pm-1')).toBe(false);
    expect(service.isDeleted('summary', 'pm-1')).toBe(false);
  });

  it('marks the delete in flight and ignores a second request for it', () => {
    const pending = new Subject<void>();
    meetingService['deletePastMeetingArtifact'].mockReturnValue(pending);
    service.confirmDelete(confirmationService, { kind: 'recording', pastMeetingUid: 'pm-1' }, vi.fn());
    accept();

    expect(service.isDeleting('recording', 'pm-1')).toBe(true);
    service.confirmDelete(confirmationService, { kind: 'recording', pastMeetingUid: 'pm-1' }, vi.fn());
    expect(confirm).toHaveBeenCalledTimes(1);

    pending.next();
    expect(service.isDeleting('recording', 'pm-1')).toBe(false);
  });

  it('counts a restored artifact as not deleted until it is deleted again', () => {
    service.confirmDelete(confirmationService, { kind: 'recording', pastMeetingUid: 'pm-1' }, vi.fn());
    accept();
    expect(service.isDeleted('recording', 'pm-1')).toBe(true);

    service.markRestored('recording', 'pm-1');
    expect(service.isDeleted('recording', 'pm-1')).toBe(false);
    expect(service.isRestored('recording', 'pm-1')).toBe(true);

    confirm.mockClear();
    service.confirmDelete(confirmationService, { kind: 'recording', pastMeetingUid: 'pm-1' }, vi.fn());
    accept();
    expect(service.isDeleted('recording', 'pm-1')).toBe(true);
    expect(service.isRestored('recording', 'pm-1')).toBe(false);
  });
});
