// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { Meeting, UiDrawerConfig } from '@lfx-one/shared/interfaces';
import { MeetingMessageDrawerData } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingMessageDrawerComponent } from '../components/meeting-message-drawer/meeting-message-drawer.component';
import { MeetingResendInvitesDrawerComponent } from '../components/meeting-resend-invites-drawer/meeting-resend-invites-drawer.component';
import { MeetingMessageDrawersService } from './meeting-message-drawers.service';

describe('MeetingMessageDrawersService', () => {
  const data: MeetingMessageDrawerData = { meeting: { id: 'm-1' } as Meeting, occurrence: null, selectedRegistrantUids: [] };
  let open: ReturnType<typeof vi.fn>;
  let closed: Subject<void>;
  let instance: { canClose?: () => boolean; sending?: () => boolean };
  let service: MeetingMessageDrawersService;

  beforeEach(() => {
    closed = new Subject<void>();
    instance = {};
    open = vi.fn(() => ({ closed, componentInstance: instance }));
    TestBed.configureTestingModule({ providers: [{ provide: UiDrawerService, useValue: { open } }] });
    service = TestBed.inject(MeetingMessageDrawersService);
  });

  it('opens one drawer at a time, at the message drawer width, guarded by the open drawer', () => {
    service.openMessage(data);
    service.openResend(data);

    expect(open).toHaveBeenCalledTimes(1);
    const [component, config] = open.mock.calls[0] as [unknown, UiDrawerConfig<MeetingMessageDrawerData>];
    expect(component).toBe(MeetingMessageDrawerComponent);
    expect(config).toEqual(expect.objectContaining({ data, width: 640 }));
    instance.canClose = () => false;
    expect(config.canClose?.()).toBe(false);

    closed.next();
    service.openResend(data);
    expect(open).toHaveBeenCalledTimes(2);
    const [resend, resendConfig] = open.mock.calls[1] as [unknown, UiDrawerConfig<MeetingMessageDrawerData>];
    expect(resend).toBe(MeetingResendInvitesDrawerComponent);
    instance.sending = () => true;
    expect(resendConfig.canClose?.()).toBe(false);
  });
});
