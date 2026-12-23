// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MeetingArtifactDeleteDialogData } from '@lfx-one/shared/interfaces';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingArtifactDeleteModalComponent } from '../components/meeting-artifact-delete-modal/meeting-artifact-delete-modal.component';
import { MeetingArtifactDeleteService } from './meeting-artifact-delete.service';

describe('MeetingArtifactDeleteService', () => {
  let service: MeetingArtifactDeleteService;
  let modalOpen: ReturnType<typeof vi.fn>;
  let toastShow: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    modalOpen = vi.fn();
    toastShow = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: UiModalService, useValue: { open: modalOpen } },
        { provide: UiToastService, useValue: { show: toastShow } },
      ],
    });
    service = TestBed.inject(MeetingArtifactDeleteService);
  });

  it('confirms in an alertdialog that cannot close while the delete runs', () => {
    service.delete('pm-1', 'summary', 'sum-1', vi.fn());

    const [content, config, overrides] = modalOpen.mock.calls[0] as [
      unknown,
      { data: MeetingArtifactDeleteDialogData; role: string },
      { closePredicate: (...args: unknown[]) => boolean },
    ];
    expect(content).toBe(MeetingArtifactDeleteModalComponent);
    expect(config).toEqual(
      expect.objectContaining({ data: expect.objectContaining({ pastMeetingId: 'pm-1', kind: 'summary', summaryUid: 'sum-1' }), role: 'alertdialog' })
    );
    const dialog = (busy: boolean): MeetingArtifactDeleteModalComponent =>
      Object.assign(Object.create(MeetingArtifactDeleteModalComponent.prototype), { busy: signal(busy) });
    expect(overrides.closePredicate(undefined, {}, dialog(true))).toBe(false);
    expect(overrides.closePredicate(undefined, {}, dialog(false))).toBe(true);
  });

  it('toasts and reports the deletion once the modal says the delete succeeded', () => {
    const onDeleted = vi.fn();
    service.delete('pm-1', 'recording', null, onDeleted);
    expect(onDeleted).not.toHaveBeenCalled();

    (modalOpen.mock.calls[0][1] as { data: MeetingArtifactDeleteDialogData }).data.onDeleted();

    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Recording deleted' }));
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it('reports nothing and toasts nothing until a delete succeeds', () => {
    const onDeleted = vi.fn();
    service.delete('pm-1', 'transcript', null, onDeleted);

    expect(toastShow).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
