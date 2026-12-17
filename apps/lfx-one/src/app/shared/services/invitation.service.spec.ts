// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InvitationService } from './invitation.service';
import { PendingActionsService } from './pending-actions.service';

describe('InvitationService pending-actions invalidation (#6983)', () => {
  let service: InvitationService;
  let post: ReturnType<typeof vi.fn>;
  let invalidatePendingActions: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    post = vi.fn();
    invalidatePendingActions = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: { get: vi.fn(), post } },
        { provide: PendingActionsService, useValue: { invalidate: invalidatePendingActions } },
      ],
    });
    service = TestBed.inject(InvitationService);
  });

  afterEach(() => TestBed.resetTestingModule());

  it.each([
    ['acceptInvitation', () => service.acceptInvitation('committee-1', 'invite-1')],
    ['declineInvitation', () => service.declineInvitation('committee-1', 'invite-1')],
  ])('%s clears the cached pending actions once the answer is saved', (_name, answer) => {
    post.mockReturnValue(of(undefined));

    answer().subscribe();

    expect(invalidatePendingActions).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['acceptInvitation', () => service.acceptInvitation('committee-1', 'invite-1')],
    ['declineInvitation', () => service.declineInvitation('committee-1', 'invite-1')],
  ])('%s keeps the cached pending actions when the answer fails', (_name, answer) => {
    post.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    answer().subscribe({ error: vi.fn() });

    expect(invalidatePendingActions).not.toHaveBeenCalled();
  });

  it('still posts to the invitee-authenticated accept and decline routes', () => {
    post.mockReturnValue(of(undefined));

    service.acceptInvitation('committee/1', 'invite/1', { fromLfidInvite: true }).subscribe();
    service.declineInvitation('committee/1', 'invite/1').subscribe();

    expect(post.mock.calls[0]).toEqual(['/api/committees/committee%2F1/invites/invite%2F1/accept', { from_lfid_invite: true }]);
    expect(post.mock.calls[1]).toEqual(['/api/committees/committee%2F1/invites/invite%2F1/decline', {}]);
  });
});
