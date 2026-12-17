// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MeetingArtifactDeleteDialogData } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingArtifactDeleteModalComponent } from './meeting-artifact-delete-modal.component';

describe('MeetingArtifactDeleteModalComponent', () => {
  let close: ReturnType<typeof vi.fn>;
  let deleteArtifact: ReturnType<typeof vi.fn>;
  let toastShow: ReturnType<typeof vi.fn>;
  let onDeleted: ReturnType<typeof vi.fn<() => void>>;

  const render = async (data: MeetingArtifactDeleteDialogData): Promise<ComponentFixture<MeetingArtifactDeleteModalComponent>> => {
    TestBed.configureTestingModule({
      providers: [
        { provide: DIALOG_DATA, useValue: data },
        { provide: DialogRef, useValue: { id: 'synthetic-dialog', close } },
        { provide: MeetingService, useValue: { deletePastMeetingArtifact: deleteArtifact } },
        { provide: UiToastService, useValue: { show: toastShow } },
      ],
    });
    const fixture = TestBed.createComponent(MeetingArtifactDeleteModalComponent);
    await fixture.whenStable();
    return fixture;
  };
  const click = (fixture: ComponentFixture<MeetingArtifactDeleteModalComponent>, testId: string): void =>
    (fixture.nativeElement.querySelector(`[data-testid="${testId}"] button`) as HTMLButtonElement).click();

  beforeEach(() => {
    TestBed.resetTestingModule();
    close = vi.fn();
    deleteArtifact = vi.fn().mockReturnValue(of(undefined));
    toastShow = vi.fn();
    onDeleted = vi.fn<() => void>();
  });

  it('states what is deleted as plain text', async () => {
    const fixture = await render({ pastMeetingId: 'pm-1', kind: 'transcript', summaryUid: null, onDeleted });

    expect(fixture.nativeElement.querySelector('[data-testid="meeting-artifact-delete-message"]').textContent.trim()).toBe(
      "This deletes the transcript of this meeting for everyone. It's also removed everywhere else it appears in LFX, such as Documents. You can restore it from the same button for 30 days."
    );
  });

  it('deletes the artifact with its summary uid and closes with true', async () => {
    const fixture = await render({ pastMeetingId: 'pm-1', kind: 'summary', summaryUid: 'sum-1', onDeleted });

    click(fixture, 'meeting-artifact-delete-confirm');

    expect(deleteArtifact).toHaveBeenCalledWith({ kind: 'summary', pastMeetingUid: 'pm-1', summaryUid: 'sum-1' });
    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('closes with false on cancel without deleting', async () => {
    const fixture = await render({ pastMeetingId: 'pm-1', kind: 'recording', summaryUid: null, onDeleted });

    click(fixture, 'meeting-artifact-delete-cancel');

    expect(deleteArtifact).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(false);
  });

  it('stays busy while the delete runs and ignores a second confirm', async () => {
    const pending = new Subject<void>();
    deleteArtifact.mockReturnValue(pending);
    const fixture = await render({ pastMeetingId: 'pm-1', kind: 'recording', summaryUid: null, onDeleted });

    click(fixture, 'meeting-artifact-delete-confirm');
    click(fixture, 'meeting-artifact-delete-confirm');

    expect(fixture.componentInstance.busy()).toBe(true);
    expect(deleteArtifact).toHaveBeenCalledTimes(1);
    pending.next();
    expect(fixture.componentInstance.busy()).toBe(false);
  });

  it('finishes a confirmed delete and reports it even when the dialog is destroyed first', async () => {
    const pending = new Subject<void>();
    deleteArtifact.mockReturnValue(pending);
    const fixture = await render({ pastMeetingId: 'pm-1', kind: 'recording', summaryUid: null, onDeleted });

    click(fixture, 'meeting-artifact-delete-confirm');
    fixture.destroy();
    expect(pending.observed).toBe(true);
    pending.next();

    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it.each([
    [403, 'Only the meeting organizer can delete the recording.'],
    [500, "We couldn't delete the recording. Please try again."],
  ])('stays open and explains a %s failure', async (status, description) => {
    deleteArtifact.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
    const fixture = await render({ pastMeetingId: 'pm-1', kind: 'recording', summaryUid: null, onDeleted });

    click(fixture, 'meeting-artifact-delete-confirm');

    expect(close).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(fixture.componentInstance.busy()).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', message: 'Delete failed', description }));
  });
});
