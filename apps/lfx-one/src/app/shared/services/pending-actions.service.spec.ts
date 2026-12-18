// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpParams } from '@angular/common/http';
import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PENDING_ACTIONS_CACHE_TTL_MS } from '@lfx-one/shared/constants';
import { PendingActionItem } from '@lfx-one/shared/interfaces';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PendingActionsService } from './pending-actions.service';
import { UserService } from './user.service';

const ACTIONS = [{ type: 'Vote', text: 'Synthetic ballot' }] as PendingActionItem[];

describe('PendingActionsService (#6983)', () => {
  let get: ReturnType<typeof vi.fn>;
  let identity: ReturnType<typeof signal<string>>;

  function setup(platformId: 'browser' | 'server' = 'browser'): PendingActionsService {
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: { get } },
        { provide: UserService, useValue: { meetingFeedIdentity: identity } },
        { provide: PLATFORM_ID, useValue: platformId },
      ],
    });
    return TestBed.inject(PendingActionsService);
  }

  function read(service: PendingActionsService, ...args: Parameters<PendingActionsService['getPendingActions']>): PendingActionItem[] | undefined {
    let result: PendingActionItem[] | undefined;
    service.getPendingActions(...args).subscribe((actions) => (result = actions));
    return result;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T14:30:00Z'));
    get = vi.fn(() => of(ACTIONS));
    identity = signal('synthetic-sub\0synthetic-user');
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('shares one request within the reuse window and refetches after it', () => {
    const service = setup();

    expect(read(service)).toEqual(ACTIONS);
    vi.setSystemTime(Date.now() + PENDING_ACTIONS_CACHE_TTL_MS - 1);
    expect(read(service)).toEqual(ACTIONS);
    expect(get).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 1);
    read(service);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('sends the scope and persona as query params, and caches each scope separately whatever the persona', () => {
    const service = setup();

    read(service);
    read(service, 'synthetic-project', 'project-uid-1', 'board-member');
    read(service, 'synthetic-project', 'project-uid-1', 'executive-director');

    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[0]).toEqual(['/api/user/pending-actions', { params: new HttpParams() }]);
    const params: HttpParams = get.mock.calls[1][1].params;
    expect(params.get('projectSlug')).toBe('synthetic-project');
    expect(params.get('projectUid')).toBe('project-uid-1');
    expect(params.get('persona')).toBe('board-member');
  });

  it('emits an empty list on failure and does not keep it', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    get.mockReturnValueOnce(throwError(() => new Error('pending actions unavailable')));
    const service = setup();

    expect(read(service)).toEqual([]);
    expect(read(service)).toEqual(ACTIONS);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('refetches every scope after invalidate()', () => {
    const service = setup();
    read(service);
    read(service, 'synthetic-project', 'project-uid-1');

    service.invalidate();
    read(service);
    read(service, 'synthetic-project', 'project-uid-1');

    expect(get).toHaveBeenCalledTimes(4);
  });

  it('sends no request during server rendering and completes without a value', () => {
    const service = setup('server');
    const next = vi.fn();
    const complete = vi.fn();

    service.getPendingActions().subscribe({ next, complete });

    expect(get).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalled();
  });

  it('drops the cached actions when the user changes, even before the first change-detection pass', () => {
    const service = setup();
    read(service);

    identity.set('other-sub\0other-user');
    TestBed.tick();
    read(service);

    expect(get).toHaveBeenCalledTimes(2);
  });

  it('keeps the cached actions while the user stays the same', () => {
    const service = setup();
    read(service);

    TestBed.tick();
    read(service);

    expect(get).toHaveBeenCalledTimes(1);
  });

  it('can be invalidated by a write service without HttpClient or UserService being available', () => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'browser' }] });

    expect(() => TestBed.inject(PendingActionsService).invalidate()).not.toThrow();
  });
});
