// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { Meeting, MeetingHomeRow, UiModalConfig } from '@lfx-one/shared/interfaces';
import { MeetingMessageDialogData } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingMessageDialogComponent } from '../components/meeting-message-dialog/meeting-message-dialog.component';
import { MeetingResendInvitesDialogComponent } from '../components/meeting-resend-invites-dialog/meeting-resend-invites-dialog.component';
import { MeetingMessageDialogsService } from './meeting-message-dialogs.service';

describe('MeetingMessageDialogsService', () => {
  const meeting = { id: 'm-1' } as Meeting;
  const data: MeetingMessageDialogData = {
    meeting,
    occurrence: null,
    row: { meeting } as MeetingHomeRow,
    origin: 'page',
    selectedRegistrantUids: [],
  };
  let open: ReturnType<typeof vi.fn>;
  let closed: Subject<void>;
  let keydownEvents: Subject<KeyboardEvent>;
  let backdropClick: Subject<MouseEvent>;
  let instance: { requestClose: ReturnType<typeof vi.fn> };
  let service: MeetingMessageDialogsService;

  beforeEach(() => {
    closed = new Subject<void>();
    keydownEvents = new Subject<KeyboardEvent>();
    backdropClick = new Subject<MouseEvent>();
    instance = { requestClose: vi.fn() };
    open = vi.fn(() => ({ closed, keydownEvents, backdropClick, componentInstance: instance }));
    TestBed.configureTestingModule({ providers: [{ provide: UiModalService, useValue: { open } }] });
    service = TestBed.inject(MeetingMessageDialogsService);
  });

  it('opens one dialog at a time and leaves Escape and the backdrop to it', () => {
    service.openMessage(data);
    service.openResend(data);

    expect(open).toHaveBeenCalledTimes(1);
    const [component, config] = open.mock.calls[0] as [unknown, UiModalConfig<MeetingMessageDialogData>];
    expect(component).toBe(MeetingMessageDialogComponent);
    expect(config).toEqual(expect.objectContaining({ data, closeOnEscape: false, closeOnBackdropClick: false }));

    keydownEvents.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    backdropClick.next(new MouseEvent('click'));
    expect(instance.requestClose).toHaveBeenCalledTimes(2);

    closed.next();
    service.openResend(data);
    expect(open).toHaveBeenCalledTimes(2);
    expect(open.mock.calls[1][0]).toBe(MeetingResendInvitesDialogComponent);
  });

  it('ignores an Escape something inside the dialog already handled', () => {
    service.openMessage(data);
    const handled = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    handled.preventDefault();

    keydownEvents.next(handled);

    expect(instance.requestClose).not.toHaveBeenCalled();
  });

  it('still closes on an Escape typed in the rich editor, which marks every Escape handled', () => {
    service.openMessage(data);
    const editor = document.createElement('div');
    editor.className = 'ProseMirror';
    const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    Object.defineProperty(escape, 'target', { value: editor });
    escape.preventDefault();

    keydownEvents.next(escape);

    expect(instance.requestClose).toHaveBeenCalledTimes(1);
  });
});
