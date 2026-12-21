// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injector, runInInjectionContext, Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Meeting, MeetingHomeRow } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingsHomeJoinService } from './meetings-home-join.service';

function buildRow(minutesFromNow: number, overrides: Partial<Meeting> = {}): MeetingHomeRow {
  const startTime = new Date(Date.now() + minutesFromNow * 60_000).toISOString();
  const meeting = { id: 'm-1', password: 'pw', restricted: false, invited: true, start_time: startTime, duration: 30, ...overrides } as Meeting;
  return { key: 'm-1', meeting, occurrence: null, title: 'Synthetic sync', occurrenceId: null, startTime, durationMinutes: 30 };
}

describe('MeetingsHomeJoinService', () => {
  let service: MeetingsHomeJoinService;
  let navigate: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;
  let getPublicMeetingJoinUrl: ReturnType<typeof vi.fn>;
  let getMeetingDetail: ReturnType<typeof vi.fn>;
  const now = signal(new Date());
  const identity = signal<{ name: string; email: string } | null>(null);
  const authenticated = signal(true);

  beforeEach(() => {
    identity.set({ name: 'Real Viewer', email: 'real@example.test' });
    authenticated.set(true);
    navigate = vi.fn().mockResolvedValue(true);
    open = vi.fn();
    getPublicMeetingJoinUrl = vi.fn(() => of({ link: 'https://zoom.example.test/j/1' }));
    getMeetingDetail = vi.fn(() => of({ id: 'm-1', organizer: true, can_view_host_key: true, host_key: '482193' }));
    vi.stubGlobal('open', open);
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigate } },
        { provide: MeetingService, useValue: { getPublicMeetingJoinUrl, getMeetingDetail } },
        {
          provide: UserService,
          useValue: { authenticated, meetingJoinIdentity: identity, meetingFeedIdentity: signal('viewer') },
        },
      ],
    });
    service = TestBed.inject(MeetingsHomeJoinService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each<[string, MeetingHomeRow | null, boolean]>([
    ['inside the join window', buildRow(5), true],
    ['before the join window', buildRow(3 * 60), false],
    ['for a restricted meeting the viewer is not invited to', buildRow(5, { restricted: true, invited: false }), false],
    ['for an invited restricted meeting', buildRow(5, { restricted: true, invited: true }), true],
    ['without a row', null, false],
  ])('checks joinability %s', (_label, row, joinable) => {
    expect(service.joinable(signal(row), now)()).toBe(joinable);
  });

  it('builds the join link for the real viewer, and none when the request fails', () => {
    const injector = TestBed.inject(Injector);
    const url = runInInjectionContext(injector, () => service.joinUrl(signal(buildRow(5)), signal(true)));
    TestBed.tick();
    expect(getPublicMeetingJoinUrl).toHaveBeenCalledWith('m-1', 'pw', { email: 'real@example.test' });
    expect(url()).toMatch(/^https:\/\/zoom\.example\.test\/j\/1\?uname=Real%20Viewer/);

    getPublicMeetingJoinUrl.mockReturnValue(throwError(() => new Error('upstream down')));
    const failed = runInInjectionContext(injector, () => service.joinUrl(signal(buildRow(5, { id: 'm-2' })), signal(true)));
    TestBed.tick();
    expect(failed()).toBeNull();
  });

  it('shares one join link and one host-key read between the Next card and its row', () => {
    const injector = TestBed.inject(Injector);
    const row = signal(buildRow(5, { organizer: true }));
    const [cardUrl, rowUrl, cardKey, rowKey] = runInInjectionContext(injector, () => [
      service.joinUrl(row, signal(true)),
      service.joinUrl(row, signal(true)),
      service.hostKey(row, signal(true), now),
      service.hostKey(row, signal(true), now),
    ]);
    TestBed.tick();

    expect([cardUrl(), rowUrl()].every((url) => url?.startsWith('https://zoom.example.test/j/1'))).toBe(true);
    expect([cardKey(), rowKey()]).toEqual(['482193', '482193']);
    expect(getPublicMeetingJoinUrl).toHaveBeenCalledTimes(1);
    expect(getMeetingDetail).toHaveBeenCalledTimes(1);
  });

  it('asks again after a failed request, and once the shared result is a minute old', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const injector = TestBed.inject(Injector);
    getPublicMeetingJoinUrl.mockReturnValueOnce(throwError(() => new Error('upstream down')));
    const read = (): Signal<string | null> => runInInjectionContext(injector, () => service.joinUrl(signal(buildRow(5)), signal(true)));

    const failed = read();
    TestBed.tick();
    expect(failed()).toBeNull();
    const retried = read();
    TestBed.tick();
    expect(retried()).not.toBeNull();
    expect(getPublicMeetingJoinUrl).toHaveBeenCalledTimes(2);

    vi.setSystemTime(Date.now() + 60_001);
    read();
    TestBed.tick();
    expect(getPublicMeetingJoinUrl).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  const KEY = { organizer: true, can_view_host_key: true, host_key: '482193' };
  it.each<[string, MeetingHomeRow, boolean, Record<string, unknown>, string | null, boolean]>([
    ['for the organizer while joinable', buildRow(5, { organizer: true }), true, KEY, '482193', true],
    ['when the BFF withholds the key', buildRow(5, { organizer: true }), true, { can_view_host_key: false }, null, true],
    ['for a meeting host the feed does not mark as organizer', buildRow(5), true, { ...KEY, organizer: false }, '482193', true],
    ['when the BFF withholds the key from a guest', buildRow(5), true, { organizer: false, can_view_host_key: false }, null, true],
    ['outside the join window', buildRow(5, { organizer: true }), false, KEY, null, false],
    ['after the scheduled end, in the join buffer', buildRow(-40, { organizer: true }), true, KEY, null, false],
  ])('reads the host key %s', (_label, row, joinable, detail, key, fetches) => {
    getMeetingDetail.mockReturnValue(of(detail));
    const hostKey = runInInjectionContext(TestBed.inject(Injector), () => service.hostKey(signal(row), signal(joinable), now));
    TestBed.tick();
    expect(hostKey()).toBe(key);
    expect(getMeetingDetail).toHaveBeenCalledTimes(fetches ? 1 : 0);
  });

  it('fetches no host key for a signed-out visitor', () => {
    authenticated.set(false);
    const hostKey = runInInjectionContext(TestBed.inject(Injector), () => service.hostKey(signal(buildRow(5)), signal(true), now));
    TestBed.tick();
    expect(hostKey()).toBeNull();
    expect(getMeetingDetail).not.toHaveBeenCalled();
  });

  it("never offers the previous meeting's host key while the next one loads", () => {
    const first = new Subject<Partial<Meeting>>();
    const second = new Subject<Partial<Meeting>>();
    getMeetingDetail.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const row = signal(buildRow(5, { organizer: true }));
    const hostKey = runInInjectionContext(TestBed.inject(Injector), () => service.hostKey(row, signal(true), now));
    TestBed.tick();
    first.next(KEY);
    expect(hostKey()).toBe('482193');

    row.set(buildRow(5, { id: 'm-2', organizer: true }));
    TestBed.tick();
    expect(getMeetingDetail).toHaveBeenLastCalledWith('m-2', { skipCache: true });
    expect(hostKey()).toBeNull();

    second.next({ ...KEY, host_key: '551208' });
    expect(hostKey()).toBe('551208');
  });

  it('falls back to no host key, and logs, when the request fails', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    getMeetingDetail.mockReturnValue(throwError(() => new Error('upstream down')));
    const hostKey = runInInjectionContext(TestBed.inject(Injector), () => service.hostKey(signal(buildRow(5, { organizer: true })), signal(true), now));
    TestBed.tick();

    expect(hostKey()).toBeNull();
    expect(consoleError).toHaveBeenCalledWith('Failed to load the meeting host key:', 'm-1', expect.any(Error));
    consoleError.mockRestore();
  });

  it('drops the host key once the clock passes the scheduled end', () => {
    const clock = signal(new Date());
    const hostKey = runInInjectionContext(TestBed.inject(Injector), () => service.hostKey(signal(buildRow(-10, { organizer: true })), signal(true), clock));
    TestBed.tick();
    expect(hostKey()).toBe('482193');

    clock.set(new Date(Date.now() + 30 * 60_000));
    TestBed.tick();
    expect(hostKey()).toBeNull();
  });

  it('keeps the reason and code of a failed join link, with a fallback message', () => {
    const injector = TestBed.inject(Injector);
    getPublicMeetingJoinUrl.mockReturnValue(throwError(() => ({ error: { error: 'Not registered', code: 'NOT_REGISTERED_FOR_MEETING' } })));
    const link = runInInjectionContext(injector, () => service.joinLink(signal(buildRow(5)), signal(true)));
    TestBed.tick();
    expect(link()).toEqual({ url: null, error: 'Not registered', code: 'NOT_REGISTERED_FOR_MEETING' });

    getPublicMeetingJoinUrl.mockReturnValue(throwError(() => new Error('upstream down')));
    const fallback = runInInjectionContext(injector, () => service.joinLink(signal(buildRow(5)), signal(true)));
    TestBed.tick();
    expect(fallback()).toEqual({ url: null, error: 'Failed to load the join link', code: null });

    getPublicMeetingJoinUrl.mockReturnValue(of({ link: '' }));
    const empty = runInInjectionContext(injector, () => service.joinLink(signal(buildRow(5)), signal(true)));
    TestBed.tick();
    expect(empty()).toEqual({ url: null, error: 'Join link unavailable', code: null });

    identity.set(null);
    const noIdentity = runInInjectionContext(injector, () => service.joinLink(signal(buildRow(5)), signal(true)));
    TestBed.tick();
    expect(noIdentity()).toEqual({ url: null, error: 'No email to join with', code: null });
  });

  it('opens the join link in a new tab, or the meeting page with its password without one', () => {
    const { meeting } = buildRow(5);

    service.join(meeting, 'https://zoom.example.test/j/1');
    expect(open).toHaveBeenCalledWith('https://zoom.example.test/j/1', '_blank', 'noopener,noreferrer');

    service.join(meeting, null);
    expect(navigate).toHaveBeenCalledWith(['/meetings', 'm-1'], { queryParams: { password: 'pw' } });
  });
});
