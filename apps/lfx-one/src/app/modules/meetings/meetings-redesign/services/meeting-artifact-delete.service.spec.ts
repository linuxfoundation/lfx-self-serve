// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingArtifactDeleteModalComponent } from '../components/meeting-artifact-delete-modal/meeting-artifact-delete-modal.component';
import { MeetingArtifactDeleteService } from './meeting-artifact-delete.service';

describe('MeetingArtifactDeleteService', () => {
  let service: MeetingArtifactDeleteService;
  let modalOpen: ReturnType<typeof vi.fn>;
  let toastShow: ReturnType<typeof vi.fn>;
  let closed: Subject<boolean | undefined>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    closed = new Subject();
    modalOpen = vi.fn(() => ({ closed }));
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
    service.delete('pm-1', 'summary', 'sum-1').subscribe();

    const [content, config, overrides] = modalOpen.mock.calls[0] as [
      unknown,
      { data: unknown; role: string },
      { closePredicate: (...args: unknown[]) => boolean },
    ];
    expect(content).toBe(MeetingArtifactDeleteModalComponent);
    expect(config).toEqual(expect.objectContaining({ data: { pastMeetingId: 'pm-1', kind: 'summary', summaryUid: 'sum-1' }, role: 'alertdialog' }));
    const dialog = (busy: boolean): MeetingArtifactDeleteModalComponent =>
      Object.assign(Object.create(MeetingArtifactDeleteModalComponent.prototype), { busy: signal(busy) });
    expect(overrides.closePredicate(undefined, {}, dialog(true))).toBe(false);
    expect(overrides.closePredicate(undefined, {}, dialog(false))).toBe(true);
  });

  it('toasts and emits true once the modal reports the artifact deleted', () => {
    const result = vi.fn();
    service.delete('pm-1', 'recording').subscribe(result);

    closed.next(true);

    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Recording deleted' }));
    expect(result).toHaveBeenCalledWith(true);
  });

  it('emits false and toasts nothing when the organizer cancels', () => {
    const result = vi.fn();
    service.delete('pm-1', 'transcript').subscribe(result);

    closed.next(undefined);

    expect(toastShow).not.toHaveBeenCalled();
    expect(result).toHaveBeenCalledWith(false);
  });
});
