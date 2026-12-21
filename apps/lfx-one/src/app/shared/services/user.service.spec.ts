// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ApplicationRef, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { MEETING_SELF_GUEST_LOOKUP_TIMEOUT_MS, USER_PROFILE_DATA_CACHE_TTL_MS } from '@lfx-one/shared/constants';
import {
  CombinedProfile,
  EmailManagementData,
  EnrichedIdentity,
  Meeting,
  MeetingRsvp,
  MeetingSelfGuest,
  PastMeeting,
  User,
  UserMetadata,
} from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { defer, NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProfileSavedFieldsService } from './profile-saved-fields.service';
import { UserService } from './user.service';

/**
 * Covers the `effectiveAvatarUrl` priority chain (LFXV2-2628): an uploaded avatar must win over
 * the Auth0 `picture` claim even while the claim is stale, since that's exactly the race a
 * successful upload racing a slower post-hydration profile fetch depends on. Also covers the two
 * lines that actually enforce that race guard — the post-hydration clobber guard and the
 * on-user-change reset — not just the pure computed that reads their result.
 */
describe('UserService', () => {
  let service: UserService;
  let httpGet: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Benign default so tests that don't care about the post-hydration fetch (most of them) don't
    // crash when afterNextRender's callback happens to fire during an ApplicationRef flush.
    httpGet = vi.fn().mockReturnValue(of({ profile: {} }));
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: { get: httpGet, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });
    service = TestBed.inject(UserService);
  });

  describe('consumeLinkedEmailSupportContext', () => {
    it('posts the opaque handle and returns only the authenticated response', () => {
      const post = vi.mocked(TestBed.inject(HttpClient).post).mockReturnValue(of({ email: 'linked@example.test' }));
      const next = vi.fn();
      service.consumeLinkedEmailSupportContext('a'.repeat(64)).subscribe(next);
      expect(post).toHaveBeenCalledExactlyOnceWith('/api/profile/auth/email-support-context', { handle: 'a'.repeat(64) });
      expect(next).toHaveBeenCalledExactlyOnceWith({ email: 'linked@example.test' });
    });

    it.each([undefined, null, '', 'not-a-handle', ['a'.repeat(64)]])('does not request missing or malformed context %j', (handle) => {
      const next = vi.fn();
      service.consumeLinkedEmailSupportContext(handle).subscribe(next);
      expect(TestBed.inject(HttpClient).post).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledExactlyOnceWith({});
    });

    it('logs a failed context request without sensitive error data and keeps the generic draft', () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        vi.mocked(TestBed.inject(HttpClient).post).mockReturnValue(throwError(() => new Error('linked@example.test; handle=' + 'a'.repeat(64))));
        const next = vi.fn();
        service.consumeLinkedEmailSupportContext('a'.repeat(64)).subscribe(next);
        expect(next).toHaveBeenCalledExactlyOnceWith({});
        expect(log).toHaveBeenCalledExactlyOnceWith('Linked-email support context unavailable; using the generic support draft.');
      } finally {
        log.mockRestore();
      }
    });
  });

  it('refreshes identities only after a successful primary-email change, without rewriting session claims', () => {
    const response$ = new Subject<{ message: string }>();
    const put = vi.mocked(TestBed.inject(HttpClient).put).mockReturnValue(response$);
    const refreshed = vi.fn();
    const subscription = service.identitiesRefresh$.subscribe(refreshed);
    service.user.set({ email: 'old-primary@example.org' } as User);
    const result = vi.fn();

    service.setPrimaryEmail('new+primary@example.org').subscribe(result);
    expect(put).toHaveBeenCalledWith('/api/profile/emails/new%2Bprimary%40example.org/primary', {});
    expect(refreshed).not.toHaveBeenCalled();

    response$.next({ message: 'ok' });
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(result).toHaveBeenCalledWith({ message: 'ok' });
    expect(service.user()?.email).toBe('old-primary@example.org');
    subscription.unsubscribe();
  });

  it('does not refresh identities when a primary-email change fails', () => {
    const response$ = new Subject<{ message: string }>();
    vi.mocked(TestBed.inject(HttpClient).put).mockReturnValue(response$);
    const refreshed = vi.fn();
    const subscription = service.identitiesRefresh$.subscribe(refreshed);
    const onError = vi.fn();

    service.setPrimaryEmail('new-primary@example.org').subscribe({ error: onError });
    const error = new Error('primary change failed');
    response$.error(error);

    expect(onError).toHaveBeenCalledWith(error);
    expect(refreshed).not.toHaveBeenCalled();
    subscription.unsubscribe();
  });

  // #4523: every identities GET re-runs the server's CDP reconcile, so the page must share one.
  describe('getIdentities', () => {
    const identitiesUrl = '/api/profile/identities';
    let response$: Subject<EnrichedIdentity[]>;
    // HttpClient observables are cold: every subscription is a request, so count subscriptions, not get() calls.
    let subscriptions: number;
    const identitiesRequests = (): number => subscriptions;

    beforeEach(() => {
      response$ = new Subject<EnrichedIdentity[]>();
      subscriptions = 0;
      httpGet.mockImplementation((url: string) =>
        url === identitiesUrl
          ? defer(() => {
              subscriptions++;
              return response$;
            })
          : of({ profile: {} })
      );
    });

    function respond(rows: EnrichedIdentity[] = []): void {
      response$.next(rows);
      response$.complete();
    }

    it('shares one request between concurrent and later subscribers', () => {
      const shell = vi.fn();
      const tab = vi.fn();
      service.getIdentities().subscribe(shell);
      service.getIdentities().subscribe(tab);
      respond([{ id: 'id-1' } as EnrichedIdentity]);
      const late = vi.fn();
      service.getIdentities().subscribe(late);

      expect(identitiesRequests()).toBe(1);
      for (const consumer of [shell, tab, late]) {
        expect(consumer).toHaveBeenCalledExactlyOnceWith([{ id: 'id-1' }]);
      }
    });

    it('shares a response carrying synthetic auth0: ids with current subscribers only', () => {
      const shell = vi.fn();
      const tab = vi.fn();
      const synthetic = [{ id: 'cdp-1' }, { id: 'auth0:github|1' }] as EnrichedIdentity[];
      service.getIdentities().subscribe(shell);
      service.getIdentities().subscribe(tab);
      respond(synthetic);
      response$ = new Subject<EnrichedIdentity[]>();

      // A later visit must see the real CDP id, so removal does not skip CDP rejection.
      service.getIdentities().subscribe();

      expect(shell).toHaveBeenCalledExactlyOnceWith(synthetic);
      expect(tab).toHaveBeenCalledExactlyOnceWith(synthetic);
      expect(identitiesRequests()).toBe(2);
    });

    it('fetches once more after refreshUserIdentities(), for every consumer together', () => {
      service.getIdentities().subscribe();
      respond();
      response$ = new Subject<EnrichedIdentity[]>();

      service.refreshUserIdentities();
      service.getIdentities().subscribe();
      service.getIdentities().subscribe();

      expect(identitiesRequests()).toBe(2);
    });

    it('does not cache a failed request', () => {
      const onError = vi.fn();
      service.getIdentities().subscribe({ error: onError });
      response$.error(new Error('unavailable'));
      response$ = new Subject<EnrichedIdentity[]>();

      service.getIdentities().subscribe();

      expect(onError).toHaveBeenCalledOnce();
      expect(identitiesRequests()).toBe(2);
    });

    it('drops the cache after a successful identity removal or email link', () => {
      vi.mocked(TestBed.inject(HttpClient).patch).mockReturnValue(of({ success: true }));
      vi.mocked(TestBed.inject(HttpClient).post).mockReturnValue(of({ success: true }));
      service.getIdentities().subscribe();
      respond();

      for (const mutate of [() => service.rejectIdentity('id-1'), () => service.verifyAndLinkEmail('dev@example.org', '123456')]) {
        response$ = new Subject<EnrichedIdentity[]>();
        const before = identitiesRequests();
        mutate().subscribe();
        service.getIdentities().subscribe();
        expect(identitiesRequests()).toBe(before + 1);
        respond();
      }
    });

    // A removal can fail after the Auth0 unlink already landed, so the cached list can't be trusted.
    it('drops the cache after a failed identity removal or email link', () => {
      vi.mocked(TestBed.inject(HttpClient).patch).mockReturnValue(throwError(() => new Error('cdp unavailable')));
      vi.mocked(TestBed.inject(HttpClient).post).mockReturnValue(throwError(() => new Error('link step failed')));
      service.getIdentities().subscribe();
      respond();

      for (const mutate of [() => service.rejectIdentity('id-1'), () => service.verifyAndLinkEmail('dev@example.org', '123456')]) {
        response$ = new Subject<EnrichedIdentity[]>();
        const before = identitiesRequests();
        const onError = vi.fn();
        mutate().subscribe({ error: onError });
        service.getIdentities().subscribe();
        expect(onError).toHaveBeenCalledOnce();
        expect(identitiesRequests()).toBe(before + 1);
        respond();
      }
    });
  });

  // #6983: emails and identities are reused across profile and account pages, and every write clears both.
  describe('profile data reuse (#6983)', () => {
    const emailsUrl = '/api/profile/emails';
    const identitiesUrl = '/api/profile/identities';
    const EMAILS: EmailManagementData = { primary_email: 'primary@example.org', alternate_emails: [] };
    let requests: Record<string, number>;
    let emailsFail: boolean;

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-08T14:30:00Z'));
      requests = { [emailsUrl]: 0, [identitiesUrl]: 0 };
      emailsFail = false;
      httpGet.mockImplementation((url: string) =>
        defer(() => {
          if (url in requests) requests[url]++;
          if (url === emailsUrl) return emailsFail ? throwError(() => new Error('emails unavailable')) : of(EMAILS);
          if (url === identitiesUrl) return of([{ id: 'id-1' } as EnrichedIdentity]);
          return of({ profile: {} });
        })
      );
    });

    afterEach(() => vi.useRealTimers());

    function readBoth(): void {
      service.getUserEmails().subscribe();
      service.getIdentities().subscribe();
    }

    it('shares one emails request within the window and refetches after it', () => {
      const first = vi.fn();
      const second = vi.fn();
      service.getUserEmails().subscribe(first);
      vi.setSystemTime(Date.now() + USER_PROFILE_DATA_CACHE_TTL_MS - 1);
      service.getUserEmails().subscribe(second);

      expect(requests[emailsUrl]).toBe(1);
      expect(first).toHaveBeenCalledExactlyOnceWith(EMAILS);
      expect(second).toHaveBeenCalledExactlyOnceWith(EMAILS);

      vi.setSystemTime(Date.now() + 1);
      service.getUserEmails().subscribe();
      expect(requests[emailsUrl]).toBe(2);
    });

    it('does not cache a failed emails request', () => {
      emailsFail = true;
      const onError = vi.fn();
      service.getUserEmails().subscribe({ error: onError });
      emailsFail = false;
      const next = vi.fn();
      service.getUserEmails().subscribe(next);

      expect(onError).toHaveBeenCalledOnce();
      expect(next).toHaveBeenCalledExactlyOnceWith(EMAILS);
      expect(requests[emailsUrl]).toBe(2);
    });

    it('refetches identities after the window', () => {
      service.getIdentities().subscribe();
      vi.setSystemTime(Date.now() + USER_PROFILE_DATA_CACHE_TTL_MS - 1);
      service.getIdentities().subscribe();
      expect(requests[identitiesUrl]).toBe(1);

      vi.setSystemTime(Date.now() + 1);
      service.getIdentities().subscribe();
      expect(requests[identitiesUrl]).toBe(2);
    });

    it.each([
      ['setPrimaryEmail', (s: UserService) => s.setPrimaryEmail('primary@example.org').subscribe()],
      ['verifyAndLinkEmail', (s: UserService) => s.verifyAndLinkEmail('new@example.org', '123456').subscribe()],
      ['rejectIdentity', (s: UserService) => s.rejectIdentity('id-1').subscribe()],
      ['refreshUserIdentities', (s: UserService) => s.refreshUserIdentities()],
    ])('%s forces fresh emails and identities', (_name, write) => {
      const http = TestBed.inject(HttpClient);
      vi.mocked(http.put).mockReturnValue(of({ message: 'ok' }));
      vi.mocked(http.post).mockReturnValue(of({ success: true }));
      vi.mocked(http.patch).mockReturnValue(of({ success: true }));
      readBoth();

      write(service);
      readBoth();

      expect(requests[emailsUrl]).toBe(2);
      expect(requests[identitiesUrl]).toBe(2);
    });

    it('forces fresh emails and identities after a failed email link or identity removal', () => {
      const http = TestBed.inject(HttpClient);
      vi.mocked(http.post).mockReturnValue(throwError(() => new Error('link step failed')));
      vi.mocked(http.patch).mockReturnValue(throwError(() => new Error('cdp unavailable')));
      readBoth();

      service.verifyAndLinkEmail('new@example.org', '123456').subscribe({ error: vi.fn() });
      readBoth();
      service.rejectIdentity('id-1').subscribe({ error: vi.fn() });
      readBoth();

      expect(requests[emailsUrl]).toBe(3);
      expect(requests[identitiesUrl]).toBe(3);
    });

    it('forces fresh emails and identities after a change of user', async () => {
      service.user.set({ sub: 'synthetic-a' } as User);
      await TestBed.inject(ApplicationRef).whenStable();
      readBoth();

      service.user.set({ sub: 'synthetic-b' } as User);
      await TestBed.inject(ApplicationRef).whenStable();
      readBoth();

      expect(requests[emailsUrl]).toBe(2);
      expect(requests[identitiesUrl]).toBe(2);
    });
  });

  it.each([
    [{ 'https://sso.linuxfoundation.org/claims/username': 'canonical' }, 'canonical'],
    [{ username: 'display-alias', 'https://sso.linuxfoundation.org/claims/username': 'canonical' }, 'canonical'],
    [{ username: 'alias-only' }, 'alias-only'],
    [{}, null],
    [null, null],
  ])('resolves meeting comparison identity from %j', (user, expected) => {
    service.user.set(user as User | null);
    expect(service.viewerUsername()).toBe(expected);
  });

  it('updates meeting comparison identity when the canonical claim resolves late', () => {
    service.user.set({ username: 'display-alias' } as User);
    expect(service.viewerUsername()).toBe('display-alias');

    service.user.set({ username: 'display-alias', 'https://sso.linuxfoundation.org/claims/username': 'canonical' } as User);
    expect(service.viewerUsername()).toBe('canonical');
  });

  it.each([undefined, 'unchanged-alias'])('isolates all personal meeting feeds when canonical identity changes with alias %s', async (username) => {
    const feeds = [
      ['/api/user/meetings', () => service.getUserMeetings()],
      ['/api/user/past-meetings', () => service.getUserPastMeetings()],
      ['/api/user/latest-past-meetings', () => service.getUserLatestPastMeetings()],
    ] as const;
    service.user.set({ username, 'https://sso.linuxfoundation.org/claims/username': 'synthetic-a' } as User);
    await TestBed.inject(ApplicationRef).whenStable();

    const previousRequests = new Map<string, Subject<PastMeeting[]>>(feeds.map(([url]) => [url, new Subject<PastMeeting[]>()]));
    httpGet.mockImplementation((url: string) => previousRequests.get(url) ?? of({ profile: {} }));
    const priorRows = feeds.map(() => [] as string[]);
    const previousSubscriptions = feeds.map(([, getFeed], index) => getFeed().subscribe((rows) => priorRows[index].push(...rows.map((row) => row.id))));
    for (const request of previousRequests.values()) request.next([{ id: 'synthetic-a-meeting' } as PastMeeting]);

    service.user.set({ username, 'https://sso.linuxfoundation.org/claims/username': 'synthetic-b' } as User);
    await TestBed.inject(ApplicationRef).whenStable();
    for (const request of previousRequests.values()) request.next([{ id: 'synthetic-late-a-meeting' } as PastMeeting]);
    expect(priorRows).toEqual(feeds.map(() => ['synthetic-a-meeting']));

    httpGet.mockImplementation((url: string) => of(url.startsWith('/api/user/') ? [{ id: 'synthetic-b-meeting' }] : { profile: {} }));
    for (const [, getFeed] of feeds) {
      let rows: string[] = [];
      const subscription = getFeed().subscribe((meetings) => (rows = meetings.map((meeting) => meeting.id)));
      expect(rows).toEqual(['synthetic-b-meeting']);
      subscription.unsubscribe();
    }
    previousSubscriptions.forEach((subscription) => subscription.unsubscribe());
  });

  it('isolates past personal feeds when the subject changes without LFID claims', async () => {
    const feeds = [() => service.getUserPastMeetings(), () => service.getUserLatestPastMeetings()];
    httpGet.mockImplementation((url: string) => of(url.startsWith('/api/user/') ? [{ id: 'synthetic-a-meeting' }] : { profile: {} }));
    service.user.set({ sub: 'synthetic-a' } as User);
    await TestBed.inject(ApplicationRef).whenStable();
    feeds.forEach((getFeed) => getFeed().subscribe().unsubscribe());

    httpGet.mockImplementation((url: string) => of(url.startsWith('/api/user/') ? [{ id: 'synthetic-b-meeting' }] : { profile: {} }));
    service.user.set({ sub: 'synthetic-b' } as User);
    await TestBed.inject(ApplicationRef).whenStable();

    for (const getFeed of feeds) {
      let rows: string[] = [];
      getFeed()
        .subscribe((meetings) => (rows = meetings.map((meeting) => meeting.id)))
        .unsubscribe();
      expect(rows).toEqual(['synthetic-b-meeting']);
    }
  });

  it("never replays the previous viewer's past feeds before the identity effect runs", async () => {
    const feeds = [
      () => service.getUserPastMeetings(),
      () => service.getUserPastMeetings({ includeArtifactsAndAttendance: true }),
      () => service.getUserLatestPastMeetings(),
    ];
    httpGet.mockImplementation((url: string) => of(url.startsWith('/api/user/') ? [{ id: 'synthetic-a-meeting' }] : { profile: {} }));
    service.user.set({ sub: 'synthetic-a' } as User);
    await TestBed.inject(ApplicationRef).whenStable();
    feeds.forEach((getFeed) => getFeed().subscribe().unsubscribe());

    httpGet.mockImplementation((url: string) => of(url.startsWith('/api/user/') ? [{ id: 'synthetic-b-meeting' }] : { profile: {} }));
    service.user.set({ sub: 'synthetic-b' } as User);

    for (const getFeed of feeds) {
      let rows: string[] = [];
      getFeed()
        .subscribe((meetings) => (rows = meetings.map((meeting) => meeting.id)))
        .unsubscribe();
      expect(rows).toEqual(['synthetic-b-meeting']);
    }
  });

  describe('retry after a failed personal-meeting fetch (GH-4780)', () => {
    // The dashboard's Retry control re-calls these getters after an error. shareReplay
    // otherwise caches and replays a failure forever, so a real retry must issue a fresh
    // request instead of immediately re-erroring from the stale cached observable.
    it('getUserMeetings does not cache a failed request', () => {
      let subscriptions = 0;
      let response$ = new Subject<Meeting[]>();
      httpGet.mockImplementation((url: string) =>
        url === '/api/user/meetings'
          ? defer(() => {
              subscriptions++;
              return response$;
            })
          : of({ profile: {} })
      );

      const onError = vi.fn();
      service.getUserMeetings().subscribe({ error: onError });
      response$.error(new Error('unavailable'));
      response$ = new Subject<Meeting[]>();

      let rows: Meeting[] = [];
      service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      response$.next([{ id: 'synthetic-meeting' } as Meeting]);

      expect(onError).toHaveBeenCalledOnce();
      expect(subscriptions).toBe(2);
      expect(rows).toEqual([{ id: 'synthetic-meeting' }]);
    });

    it('getUserPastMeetings does not cache a failed request', () => {
      let subscriptions = 0;
      let response$ = new Subject<PastMeeting[]>();
      httpGet.mockImplementation((url: string) =>
        url === '/api/user/past-meetings'
          ? defer(() => {
              subscriptions++;
              return response$;
            })
          : of({ profile: {} })
      );

      const onError = vi.fn();
      service.getUserPastMeetings().subscribe({ error: onError });
      response$.error(new Error('unavailable'));
      response$ = new Subject<PastMeeting[]>();

      let rows: PastMeeting[] = [];
      service.getUserPastMeetings().subscribe((meetings) => (rows = meetings));
      response$.next([{ id: 'synthetic-past-meeting' } as PastMeeting]);

      expect(onError).toHaveBeenCalledOnce();
      expect(subscriptions).toBe(2);
      expect(rows).toEqual([{ id: 'synthetic-past-meeting' }]);
    });

    it('getUserMeetings caches the attendance feed apart from the plain feed', () => {
      httpGet.mockImplementation((url: string, options?: { params?: Record<string, string> }) =>
        url === '/api/user/meetings' ? of([{ id: options?.params?.['include'] ?? 'plain' } as Meeting]) : of({ profile: {} })
      );

      let plain: string[] = [];
      let withAttendance: string[] = [];
      service.getUserMeetings().subscribe((meetings) => (plain = meetings.map((meeting) => meeting.id)));
      service.getUserMeetings({ includeAttendance: true }).subscribe((meetings) => (withAttendance = meetings.map((meeting) => meeting.id)));

      expect(plain).toEqual(['plain']);
      expect(withAttendance).toEqual(['attendance']);
      expect(service.getUserMeetings({ includeAttendance: true })).toBe(service.getUserMeetings({ includeAttendance: true }));
      expect(service.getUserMeetings()).not.toBe(service.getUserMeetings({ includeAttendance: true }));
    });

    it('getUserPastMeetings caches the artifacts and attendance feed apart from the plain feed', () => {
      httpGet.mockImplementation((url: string, options?: { params?: Record<string, string> }) =>
        url === '/api/user/past-meetings' ? of([{ id: options?.params?.['include'] ?? 'plain' } as PastMeeting]) : of({ profile: {} })
      );

      let plain: string[] = [];
      let withDetails: string[] = [];
      service.getUserPastMeetings().subscribe((meetings) => (plain = meetings.map((meeting) => meeting.id)));
      service.getUserPastMeetings({ includeArtifactsAndAttendance: true }).subscribe((meetings) => (withDetails = meetings.map((meeting) => meeting.id)));

      expect(plain).toEqual(['plain']);
      expect(withDetails).toEqual(['artifacts,attendance']);
      expect(service.getUserPastMeetings({ includeArtifactsAndAttendance: true })).toBe(service.getUserPastMeetings({ includeArtifactsAndAttendance: true }));
      expect(service.getUserPastMeetings()).not.toBe(service.getUserPastMeetings({ includeArtifactsAndAttendance: true }));
    });

    it('getUserLatestPastMeetings does not cache a failed request', () => {
      let subscriptions = 0;
      let response$ = new Subject<PastMeeting[]>();
      httpGet.mockImplementation((url: string) =>
        url === '/api/user/latest-past-meetings'
          ? defer(() => {
              subscriptions++;
              return response$;
            })
          : of({ profile: {} })
      );

      const onError = vi.fn();
      service.getUserLatestPastMeetings().subscribe({ error: onError });
      response$.error(new Error('unavailable'));
      response$ = new Subject<PastMeeting[]>();

      let rows: PastMeeting[] = [];
      service.getUserLatestPastMeetings().subscribe((meetings) => (rows = meetings));
      response$.next([{ id: 'synthetic-latest-past-meeting' } as PastMeeting]);

      expect(onError).toHaveBeenCalledOnce();
      expect(subscriptions).toBe(2);
      expect(rows).toEqual([{ id: 'synthetic-latest-past-meeting' }]);
    });
  });

  describe('refresh of feeds nobody reads', () => {
    const requests = (url: string): string[] =>
      httpGet.mock.calls
        .filter(([called]) => called === url)
        .map(([, options]) => (options as { params?: Record<string, string> })?.params?.['include'] ?? 'plain');

    beforeEach(() =>
      httpGet.mockImplementation((url: string, options?: { params?: Record<string, string> }) =>
        String(url).startsWith('/api/user/') ? of([{ id: options?.params?.['include'] ?? 'plain' }]) : of({ profile: {} })
      )
    );

    it('sends one meetings request per refresh after a dashboard left its plain feed behind, and refetches that feed on its next read', () => {
      service.getUserMeetings().subscribe().unsubscribe();
      const meetingsHome = service.getUserMeetings({ includeAttendance: true }).subscribe();
      httpGet.mockClear();

      service.refreshUserMeetings();
      expect(requests('/api/user/meetings')).toEqual(['attendance']);

      let rows: Meeting[] = [];
      service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      expect(requests('/api/user/meetings')).toEqual(['attendance', 'plain']);
      expect(rows).toEqual([{ id: 'plain' }]);
      meetingsHome.unsubscribe();
    });

    it('keeps refreshing a feed that is still read, and replays an unread one that no refresh touched', () => {
      const dashboard = service.getUserMeetings().subscribe();
      service.getUserMeetings({ includeAttendance: true }).subscribe().unsubscribe();
      httpGet.mockClear();

      service.refreshUserMeetings();
      expect(requests('/api/user/meetings')).toEqual(['plain']);
      dashboard.unsubscribe();

      httpGet.mockClear();
      service.getUserMeetings().subscribe().unsubscribe();
      expect(requests('/api/user/meetings')).toEqual([]);
    });

    it('refreshes only the past feeds still read', () => {
      service.getUserPastMeetings().subscribe().unsubscribe();
      service.getUserLatestPastMeetings().subscribe().unsubscribe();
      const meetingsHome = service.getUserPastMeetings({ includeArtifactsAndAttendance: true }).subscribe();
      httpGet.mockClear();

      service.refreshUserPastMeetings();
      expect(requests('/api/user/past-meetings')).toEqual(['artifacts,attendance']);
      expect(requests('/api/user/latest-past-meetings')).toEqual([]);
      meetingsHome.unsubscribe();
    });

    it('fetches the unread past feeds again on their next read once marked stale, and leaves a read one alone', () => {
      service.getUserPastMeetings().subscribe().unsubscribe();
      service.getUserLatestPastMeetings().subscribe().unsubscribe();
      const meetingsHome = service.getUserPastMeetings({ includeArtifactsAndAttendance: true }).subscribe();
      httpGet.mockClear();

      service.markUserPastMeetingsStale();
      expect(httpGet).not.toHaveBeenCalled();
      service.getUserLatestPastMeetings().subscribe().unsubscribe();
      service.getUserPastMeetings().subscribe().unsubscribe();
      service.getUserPastMeetings({ includeArtifactsAndAttendance: true }).subscribe().unsubscribe();
      expect(requests('/api/user/latest-past-meetings')).toEqual(['plain']);
      expect(requests('/api/user/past-meetings')).toEqual(['plain']);
      meetingsHome.unsubscribe();
    });

    it('reads the latest past meetings with artifacts and attendance fresh on every call', () => {
      service.getUserLatestPastMeetingsWithDetails().subscribe();
      service.getUserLatestPastMeetingsWithDetails().subscribe();
      expect(requests('/api/user/latest-past-meetings')).toEqual(['artifacts,attendance', 'artifacts,attendance']);
    });
  });

  it('refetches a primed personal feed on return after an inactive-lens response without fetching while inactive', () => {
    const pending = { id: 'synthetic-meeting', is_invite_responses_enabled: true, my_rsvp: null } as Meeting;
    const accepted = { ...pending, my_rsvp: { response_type: 'accepted', scope: 'all' } } as Meeting;
    let currentRows = [pending];
    httpGet.mockImplementation((url: string) => of(url === '/api/user/meetings' ? currentRows : { profile: {} }));
    const first = service.getUserMeetings().subscribe();
    first.unsubscribe();
    currentRows = [accepted];
    httpGet.mockClear();

    service.refreshUserMeetings(false);
    expect(httpGet).not.toHaveBeenCalled();

    let returnedRows: Meeting[] = [];
    const returning = service.getUserMeetings().subscribe((rows) => (returnedRows = rows));
    expect(returnedRows.find((meeting) => meeting.id === pending.id)?.my_rsvp?.response_type).toBe('accepted');
    expect(returnedRows.filter((meeting) => meeting.is_invite_responses_enabled && !meeting.my_rsvp)).toEqual([]);
    returning.unsubscribe();
  });

  it('keeps a late confirmation under the dispatch subject instead of the current impersonation subject', async () => {
    const pending = { id: 'synthetic-meeting', is_invite_responses_enabled: true, my_rsvp: null } as Meeting;
    httpGet.mockImplementation((url: string) => of(url === '/api/user/meetings' ? [pending] : { profile: {} }));
    service.user.set({ sub: 'synthetic-a', username: 'unchanged-alias' } as User);
    await TestBed.inject(ApplicationRef).whenStable();
    const primed = service.getUserMeetings().subscribe();
    primed.unsubscribe();

    service.user.set({ sub: 'synthetic-b', username: 'unchanged-alias' } as User);
    await TestBed.inject(ApplicationRef).whenStable();
    let otherRows: Meeting[] = [];
    const other = service.getUserMeetings().subscribe((rows) => (otherRows = rows));
    service.recordConfirmedMeetingRsvp(
      {
        id: 'synthetic-response',
        meeting_id: pending.id,
        registrant_id: 'synthetic-registrant',
        username: 'unchanged-alias',
        email: 'synthetic@example.com',
        response_type: 'accepted',
        scope: 'all',
        created_at: '2026-10-12T10:00:00Z',
      } as MeetingRsvp,
      'synthetic-a'
    );
    expect(otherRows[0].my_rsvp).toBeNull();

    service.user.set({ sub: 'synthetic-a', username: 'unchanged-alias' } as User);
    await TestBed.inject(ApplicationRef).whenStable();
    let returningRows: Meeting[] = [];
    const returning = service.getUserMeetings().subscribe((rows) => (returningRows = rows));
    expect(returningRows[0].my_rsvp?.response_type).toBe('accepted');
    expect(pending.my_rsvp).toBeNull();
    other.unsubscribe();
    returning.unsubscribe();
  });

  describe('display name', () => {
    it('overrides the SSR name with the given parts', () => {
      service.user.set({ sub: 'auth0|u1', name: 'Ada Lovelace' } as User);

      service.applyDisplayName('Ada', 'Byron');

      expect(service.user()?.name).toBe('Ada Byron');
    });

    it('is a no-op when both parts are empty or there is no user', () => {
      service.applyDisplayName('Ada', 'Byron');
      expect(service.user()).toBeNull();

      service.user.set({ name: 'Ada Lovelace' } as User);
      service.applyDisplayName('  ', null);
      expect(service.user()?.name).toBe('Ada Lovelace');
    });

    it('applies the stored name from the post-hydration profile fetch', async () => {
      httpGet.mockReturnValue(of({ user: { first_name: 'Ada', last_name: 'Byron' }, profile: {} }));
      service.user.set({ sub: 'auth0|u1', name: 'Ada Lovelace' } as User);

      await TestBed.inject(ApplicationRef).whenStable();

      expect(service.user()?.name).toBe('Ada Byron');
    });

    it('keeps a name saved in-session over a stale post-hydration fetch', async () => {
      httpGet.mockReturnValue(of({ user: { first_name: 'Ada', last_name: 'Lovelace' }, profile: {} }));
      service.user.set({ sub: 'auth0|u1', name: 'Ada Lovelace' } as User);
      service.applyDisplayName('Ada', 'Byron', true);

      await TestBed.inject(ApplicationRef).whenStable();

      expect(service.user()?.name).toBe('Ada Byron');
    });

    it('keeps a saved name that matches the displayed name over a stale post-hydration fetch', async () => {
      httpGet.mockReturnValue(of({ user: { first_name: 'Ada', last_name: 'Byron' }, profile: {} }));
      service.user.set({ sub: 'auth0|u1', name: 'Ada Lovelace' } as User);
      const before = service.user();
      service.applyDisplayName('Ada', 'Lovelace', true);
      expect(service.user()).toBe(before);

      await TestBed.inject(ApplicationRef).whenStable();

      expect(service.user()?.name).toBe('Ada Lovelace');
    });

    it('ignores the post-hydration name when the stored profile metadata did not load', async () => {
      httpGet.mockReturnValue(of({ user: { first_name: 'Old', last_name: 'Login' }, profile: null }));
      service.user.set({ sub: 'auth0|u1', name: 'Ada Byron' } as User);

      await TestBed.inject(ApplicationRef).whenStable();

      expect(service.user()?.name).toBe('Ada Byron');
    });

    it('does not apply the stored name while impersonating', async () => {
      httpGet.mockReturnValue(of({ user: { first_name: 'Ada', last_name: 'Byron' }, profile: {} }));
      service.impersonating.set(true);
      service.user.set({ sub: 'auth0|target', name: 'Target User' } as User);

      await TestBed.inject(ApplicationRef).whenStable();

      expect(service.user()?.name).toBe('Target User');
    });
  });

  describe('RSVP registration retention', () => {
    const response = (overrides: Partial<MeetingRsvp> = {}): MeetingRsvp => ({
      id: 'synthetic-response',
      meeting_id: 'synthetic-meeting',
      registrant_id: 'synthetic-old-registration',
      username: 'synthetic-viewer',
      email: 'synthetic@example.com',
      response_type: 'accepted',
      scope: 'all',
      created_at: '2026-10-12T10:00:00Z',
      ...overrides,
    });
    let indexed: Meeting;

    beforeEach(() => {
      service.user.set({ sub: 'synthetic-subject', username: 'synthetic-viewer' } as User);
      indexed = { id: 'synthetic-meeting', my_rsvp: null, my_registrant_ids: ['synthetic-old-registration'] } as Meeting;
      httpGet.mockImplementation((url: string) => of(url === '/api/user/meetings' ? [indexed] : { profile: {} }));
    });

    it.each([null, undefined])('retains a confirmed write through stale RSVP %s and a personal-feed remount', (myRsvp) => {
      service.recordConfirmedMeetingRsvp(response());
      let rows: Meeting[] = [];
      const first = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      expect(rows[0].my_rsvp?.response_type).toBe('accepted');
      indexed = { ...indexed, my_rsvp: myRsvp, my_registrant_ids: myRsvp === undefined ? undefined : indexed.my_registrant_ids };
      service.refreshUserMeetings();
      expect(rows[0].my_rsvp?.response_type).toBe('accepted');
      first.unsubscribe();
      service.refreshUserMeetings(false);
      const returning = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      expect(rows[0].my_rsvp?.response_type).toBe('accepted');
      expect(indexed.my_rsvp).toBe(myRsvp);
      returning.unsubscribe();
    });

    describe('after a schedule change asked guests to answer again', () => {
      const start = '2099-01-01T10:00:00Z';
      const reset = { from_occurrence_id: String(Date.parse(start)), reset_at: '2026-10-13T00:00:00Z', ics_sequence: 5 };

      it.each([
        ['made before the change', 4, null],
        ['made after the change', 5, 'accepted'],
      ])('restores a retained answer %s only when it still applies', (_name, sequence, expected) => {
        indexed = { ...indexed, start_time: start, response_resets: [reset] };
        service.recordConfirmedMeetingRsvp(response({ ics_sequence: sequence }));
        let rows: Meeting[] = [];
        const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));

        expect(rows[0].my_rsvp?.response_type ?? null).toBe(expected);
        subscription.unsubscribe();
      });

      it('does not let an answer for another date stand in for a date that only has a stale answer', () => {
        const nextDate = '2099-01-08T10:00:00Z';
        indexed = {
          ...indexed,
          start_time: start,
          recurrence: { type: 2, repeat_interval: 1 },
          occurrences: [
            { occurrence_id: String(Date.parse(start) / 1000), start_time: start, duration: 60 },
            { occurrence_id: String(Date.parse(nextDate) / 1000), start_time: nextDate, duration: 60 },
          ],
          response_resets: [{ ...reset, single_occurrence: true }],
        } as Meeting;
        service.recordConfirmedMeetingRsvp(response({ id: 'synthetic-stale', response_type: 'declined', ics_sequence: 4 }));
        service.recordConfirmedMeetingRsvp(
          response({
            id: 'synthetic-elsewhere',
            response_type: 'accepted',
            scope: 'single',
            occurrence_id: String(Date.parse('2099-01-08T10:00:00Z')),
            ics_sequence: 5,
          })
        );
        let rows: Meeting[] = [];
        const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));

        expect(rows[0].my_rsvp).toBeNull();
        subscription.unsubscribe();
      });
    });

    it.each([{ registrantIds: [] }, { registrantIds: ['synthetic-new-registration'] }])(
      'invalidates old retained and indexed answers on authoritative registrations $registrantIds',
      ({ registrantIds }) => {
        const oldResponse = response();
        service.recordConfirmedMeetingRsvp(oldResponse);
        let rows: Meeting[] = [];
        const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
        indexed = { ...indexed, my_rsvp: oldResponse, my_registrant_ids: registrantIds };
        service.refreshUserMeetings();
        expect(rows[0].my_rsvp).toBeNull();

        // A later query outage or late acknowledgement cannot resurrect a registration already known to have ended.
        indexed = { ...indexed, my_rsvp: undefined, my_registrant_ids: undefined };
        service.refreshUserMeetings();
        service.recordConfirmedMeetingRsvp({ ...oldResponse, id: 'synthetic-late-old-response' });
        expect(rows[0].my_rsvp).toBeUndefined();
        subscription.unsubscribe();
        service.refreshUserMeetings(false);
        const returning = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
        expect(rows[0].my_rsvp).toBeUndefined();
        returning.unsubscribe();
      }
    );

    it('ends the removed registration through stale indexed reads and accepts a new registration response', () => {
      const oldResponse = response({ created_at: '2026-10-12T12:00:00Z' });
      indexed = { ...indexed, my_rsvp: oldResponse };
      service.recordConfirmedMeetingRsvp(oldResponse);
      let rows: Meeting[] = [];
      const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      const generation = service.meetingRegistrationGeneration(indexed.id, 'synthetic-subject');
      service.clearConfirmedMeetingRsvps(indexed.id, 'synthetic-subject', {
        removed_registrant_ids: [oldResponse.registrant_id],
        remaining_registrant_ids: [],
      });
      expect(service.meetingRegistrationGeneration(indexed.id, 'synthetic-subject')).toBe(generation + 1);
      expect(rows[0].my_rsvp).toBeNull();
      service.recordConfirmedMeetingRsvp({ ...oldResponse, id: 'synthetic-late-acknowledgement' });
      expect(rows[0].my_rsvp).toBeNull();

      indexed = { ...indexed, my_rsvp: null, my_registrant_ids: ['synthetic-new-registration'] };
      service.refreshUserMeetings();
      const newResponse = response({ id: 'synthetic-new-response', registrant_id: 'synthetic-new-registration', response_type: 'maybe' });
      service.recordConfirmedMeetingRsvp(newResponse);
      expect(rows[0].my_rsvp).toEqual(newResponse);
      subscription.unsubscribe();
      service.refreshUserMeetings(false);
      const returning = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      expect(rows[0].my_rsvp).toEqual(newResponse);
      returning.unsubscribe();
    });

    it.each([{ registrantIds: [] }, { registrantIds: ['synthetic-old-registration'] }])(
      'retains a new registration answer through stale registration metadata $registrantIds until indexing catches up',
      ({ registrantIds }) => {
        const oldResponse = response();
        service.recordConfirmedMeetingRsvp(oldResponse);
        let rows: Meeting[] = [];
        const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
        service.clearConfirmedMeetingRsvps(indexed.id, 'synthetic-subject', {
          removed_registrant_ids: [oldResponse.registrant_id],
          remaining_registrant_ids: [],
        });
        indexed = { ...indexed, my_rsvp: oldResponse, my_registrant_ids: registrantIds };
        service.refreshUserMeetings();
        const newResponse = response({ id: 'synthetic-new-response', registrant_id: 'synthetic-new-registration', response_type: 'maybe' });
        service.recordConfirmedMeetingRsvp(newResponse);
        expect(rows[0].my_rsvp).toEqual(newResponse);
        service.refreshUserMeetings();
        expect(rows[0].my_rsvp).toEqual(newResponse);

        indexed = { ...indexed, my_rsvp: null, my_registrant_ids: [newResponse.registrant_id] };
        service.refreshUserMeetings();
        expect(rows[0].my_rsvp).toEqual(newResponse);
        indexed = { ...indexed, my_registrant_ids: [] };
        service.refreshUserMeetings();
        expect(rows[0].my_rsvp).toBeNull();
        service.recordConfirmedMeetingRsvp(oldResponse);
        expect(rows[0].my_rsvp).toBeNull();
        subscription.unsubscribe();
      }
    );

    it.each(['single', 'this_and_following'] as const)(
      'retains a confirmed %s answer from reg-A when reg-B indexes the same date, including an enrichment outage',
      (scope) => {
        const occurrenceId = String(Date.parse('2099-01-01T10:00:00Z') / 1000);
        const confirmed = response({ registrant_id: 'reg-A', scope, occurrence_id: occurrenceId });
        const newerIndexed = response({
          id: 'synthetic-reg-B-response',
          registrant_id: 'reg-B',
          scope,
          occurrence_id: `${occurrenceId}000`,
          response_type: 'declined',
          created_at: '2026-10-12T11:00:00Z',
        });
        indexed = {
          ...indexed,
          recurrence: { type: 2, repeat_interval: 1 },
          occurrences: [{ occurrence_id: occurrenceId, start_time: '2099-01-01T10:00:00Z', duration: 60 }],
          my_registrant_ids: ['reg-A', 'reg-B'],
        };
        service.recordConfirmedMeetingRsvp(confirmed);
        let rows: Meeting[] = [];
        const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
        expect(rows[0].my_rsvp).toEqual(confirmed);

        indexed = { ...indexed, my_rsvp: newerIndexed };
        service.refreshUserMeetings();
        expect(rows[0].my_rsvp).toEqual(newerIndexed);
        // Organizer overview consumes these retained answers separately from the feed's newest applicable answer.
        expect(service.confirmedMeetingRsvps(indexed.id)).toEqual([confirmed]);
        expect(service.isMeetingRsvpCurrent(confirmed, indexed)).toBe(true);

        indexed = { ...indexed, my_rsvp: undefined, my_registrant_ids: undefined };
        service.refreshUserMeetings();
        expect(service.confirmedMeetingRsvps(indexed.id)).toEqual([confirmed]);
        expect(rows[0].my_rsvp).toEqual(confirmed);
        subscription.unsubscribe();
      }
    );

    it.each([false, true])('recovers fresh-load survivor history immediately without changing its timestamps (recurring=%s)', (recurring) => {
      const removed = response({ registrant_id: 'synthetic-removed-registration', created_at: '2026-10-12T12:00:00Z' });
      const allDates = response({ id: 'synthetic-survivor-all', registrant_id: 'synthetic-survivor', response_type: 'accepted' });
      const scoped = response({
        ...allDates,
        id: 'synthetic-survivor-single',
        response_type: 'maybe',
        scope: 'single',
        occurrence_id: '4070944800',
        created_at: '2026-10-12T11:00:00Z',
      });
      indexed = {
        ...indexed,
        my_rsvp: removed,
        my_registrant_ids: [removed.registrant_id, allDates.registrant_id],
        ...(recurring ? { recurrence: { type: 2, repeat_interval: 1 }, occurrences: [] } : {}),
      };
      let rows: Meeting[] = [];
      const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      expect(rows[0].my_rsvp).toEqual(removed);
      const requestsBefore = httpGet.mock.calls.length;

      service.clearConfirmedMeetingRsvps(indexed.id, 'synthetic-subject', {
        removed_registrant_ids: [removed.registrant_id],
        remaining_registrant_ids: [allDates.registrant_id],
        remaining_rsvps: [scoped, allDates],
      });

      expect(rows[0].my_rsvp).toEqual(recurring ? allDates : scoped);
      expect(httpGet.mock.calls.length).toBe(requestsBefore);
      expect(service.confirmedMeetingRsvps(indexed.id)).toEqual([scoped, allDates]);
      expect(service.isMeetingRsvpCurrent(removed, indexed)).toBe(false);
      subscription.unsubscribe();
    });

    it.each([false, true])('keeps the newer same-row answer when recovering survivor history (indexedNewer=%s)', (indexedNewer) => {
      const survivor = response({ registrant_id: 'synthetic-survivor', response_type: 'maybe' });
      const newer = { ...survivor, response_type: 'declined' as const, modified_at: '2026-10-12T13:00:00Z' };
      const confirmed = indexedNewer ? survivor : newer;
      const recovered = indexedNewer ? newer : survivor;
      indexed = { ...indexed, my_registrant_ids: [survivor.registrant_id] };
      service.recordConfirmedMeetingRsvp(confirmed);
      let rows: Meeting[] = [];
      const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));

      service.clearConfirmedMeetingRsvps(indexed.id, 'synthetic-subject', {
        removed_registrant_ids: ['synthetic-deleted-registration'],
        remaining_registrant_ids: [survivor.registrant_id],
        remaining_rsvps: [recovered],
      });

      expect(rows[0].my_rsvp).toEqual(newer);
      expect(service.confirmedMeetingRsvps(indexed.id)).toEqual([newer]);
      subscription.unsubscribe();
    });

    it('retains survivor confirmations and pending acknowledgements after partial removal, but rejects deleted registrations', () => {
      const removed = response({ scope: 'single', occurrence_id: '4070944800' });
      const survivor = response({ id: 'synthetic-survivor-response', registrant_id: 'synthetic-survivor-registration' });
      indexed = { ...indexed, my_registrant_ids: [removed.registrant_id, survivor.registrant_id] };
      service.recordConfirmedMeetingRsvp(survivor);
      service.recordConfirmedMeetingRsvp(removed);
      let rows: Meeting[] = [];
      const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      const generation = service.meetingRegistrationGeneration(indexed.id, 'synthetic-subject');

      service.clearConfirmedMeetingRsvps(indexed.id, 'synthetic-subject', {
        removed_registrant_ids: [removed.registrant_id],
        remaining_registrant_ids: [survivor.registrant_id],
      });
      expect(service.meetingRegistrationGeneration(indexed.id, 'synthetic-subject')).toBe(generation);
      expect(service.confirmedMeetingRsvps(indexed.id)).toEqual([survivor]);
      expect(rows[0].my_rsvp).toEqual(survivor);
      expect(service.isMeetingRsvpCurrent(removed, indexed)).toBe(false);
      expect(service.isMeetingRsvpCurrent(survivor, indexed)).toBe(true);

      const survivorAck = { ...survivor, response_type: 'maybe' as const, modified_at: '2026-10-12T12:00:00Z' };
      expect(service.recordConfirmedMeetingRsvp(survivorAck, 'synthetic-subject', generation)).toEqual(survivorAck);
      expect(service.recordConfirmedMeetingRsvp({ ...removed, id: 'synthetic-deleted-late-ack' }, 'synthetic-subject', generation)).toBeNull();
      expect(service.confirmedMeetingRsvps(indexed.id)).toEqual([survivorAck]);
      expect(rows[0].my_rsvp).toEqual(survivorAck);

      indexed = { ...indexed, my_rsvp: undefined, my_registrant_ids: undefined };
      service.refreshUserMeetings();
      expect(rows[0].my_rsvp).toEqual(survivorAck);
      service.clearConfirmedMeetingRsvps(indexed.id, 'synthetic-subject', {
        removed_registrant_ids: [survivor.registrant_id],
        remaining_registrant_ids: [],
      });
      expect(service.meetingRegistrationGeneration(indexed.id, 'synthetic-subject')).toBe(generation + 1);
      expect(service.confirmedMeetingRsvps(indexed.id)).toEqual([]);
      expect(service.recordConfirmedMeetingRsvp({ ...survivorAck, id: 'synthetic-survivor-late-ack' }, 'synthetic-subject', generation)).toBeNull();
      expect(service.confirmedMeetingRsvps(indexed.id)).toEqual([]);
      subscription.unsubscribe();
    });

    it('does not let a retained answer from another registration beat a newly confirmed response during an enrichment outage', () => {
      indexed = { ...indexed, my_registrant_ids: undefined };
      service.recordConfirmedMeetingRsvp(response({ created_at: '2026-10-12T12:00:00Z' }));
      const newResponse = response({ id: 'synthetic-new-response', registrant_id: 'synthetic-new-registration', response_type: 'declined' });
      const saved = service.recordConfirmedMeetingRsvp(newResponse);
      let rows: Meeting[] = [];
      const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      // Stamped after the earlier confirmation so the new answer keeps winning wherever the older one resurfaces.
      expect(saved).toEqual({ ...newResponse, modified_at: '2026-10-12T12:00:00.001Z' });
      expect(rows[0].my_rsvp).toEqual(saved);
      subscription.unsubscribe();
    });

    it('keeps an all-dates answer from another live registration when a single date is answered through a second one', () => {
      const firstDate = String(Date.parse('2099-01-01T10:00:00Z') / 1000);
      const secondDate = String(Date.parse('2099-01-08T10:00:00Z') / 1000);
      indexed = {
        ...indexed,
        recurrence: { type: 2, repeat_interval: 1 },
        occurrences: [
          { occurrence_id: firstDate, start_time: '2099-01-01T10:00:00Z', duration: 60 },
          { occurrence_id: secondDate, start_time: '2099-01-08T10:00:00Z', duration: 60 },
        ],
        my_registrant_ids: ['synthetic-old-registration', 'synthetic-new-registration'],
      };
      const allDates = response();
      const singleDecline = response({
        id: 'synthetic-single-response',
        registrant_id: 'synthetic-new-registration',
        scope: 'single',
        occurrence_id: secondDate,
        response_type: 'declined',
        created_at: '2026-10-12T11:00:00Z',
      });
      service.recordConfirmedMeetingRsvp(allDates);
      service.recordConfirmedMeetingRsvp(singleDecline);
      let rows: Meeting[] = [];
      const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      expect(rows[0].my_rsvp).toEqual(allDates);
      indexed = { ...indexed, occurrences: indexed.occurrences?.slice(1) };
      service.refreshUserMeetings();
      expect(rows[0].my_rsvp).toEqual(singleDecline);
      subscription.unsubscribe();
    });

    it('shows a single-date answer confirmed after a retained all-dates answer even when its acknowledgement timestamp is older', () => {
      const firstDate = String(Date.parse('2099-01-01T10:00:00Z') / 1000);
      indexed = {
        ...indexed,
        recurrence: { type: 2, repeat_interval: 1 },
        occurrences: [{ occurrence_id: firstDate, start_time: '2099-01-01T10:00:00Z', duration: 60 }],
      };
      service.recordConfirmedMeetingRsvp(response({ modified_at: '2026-10-12T12:00:00Z' }));
      const stored = service.recordConfirmedMeetingRsvp(
        response({ id: 'synthetic-single-response', scope: 'single', occurrence_id: firstDate, response_type: 'declined', modified_at: '2026-10-12T11:00:00Z' })
      );
      let rows: Meeting[] = [];
      const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      expect(stored?.modified_at).toBe('2026-10-12T12:00:00.001Z');
      expect(rows[0].my_rsvp).toEqual(stored);
      subscription.unsubscribe();
    });

    it('keeps newer applicable indexed responses and occurrence-specific precedence on the same registration', () => {
      const occurrenceId = String(Date.parse('2099-01-01T10:00:00Z') / 1000);
      indexed = {
        ...indexed,
        recurrence: { type: 1, repeat_interval: 1 },
        occurrences: [{ occurrence_id: occurrenceId, start_time: '2099-01-01T10:00:00Z', duration: 60 }],
      };
      service.recordConfirmedMeetingRsvp(response());
      let rows: Meeting[] = [];
      const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      const indexedResponse = response({
        id: 'synthetic-newer-single',
        scope: 'single',
        occurrence_id: occurrenceId,
        response_type: 'declined',
        created_at: '2026-10-12T11:00:00Z',
      });
      indexed = { ...indexed, my_rsvp: indexedResponse };
      service.refreshUserMeetings();
      expect(rows[0].my_rsvp).toEqual(indexedResponse);
      indexed = { ...indexed, occurrences: [] };
      service.refreshUserMeetings();
      expect(rows[0].my_rsvp?.scope).toBe('all');
      expect(rows[0].my_rsvp?.response_type).toBe('accepted');
      subscription.unsubscribe();
    });

    it('retires a retained answer that a newer indexed answer covers, so an enrichment outage cannot resurface it', () => {
      service.recordConfirmedMeetingRsvp(response());
      let rows: Meeting[] = [];
      const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      const indexedResponse = response({ id: 'synthetic-newer-all', response_type: 'declined', created_at: '2026-10-12T11:00:00Z' });
      indexed = { ...indexed, my_rsvp: indexedResponse };
      service.refreshUserMeetings();
      expect(rows[0].my_rsvp).toEqual(indexedResponse);
      expect(service.confirmedMeetingRsvps(indexed.id)).toEqual([]);

      indexed = { ...indexed, my_rsvp: undefined, my_registrant_ids: undefined };
      service.refreshUserMeetings();
      expect(rows[0].my_rsvp).toBeUndefined();
      subscription.unsubscribe();
    });

    it.each(['single', 'this_and_following'] as const)('does not resurrect a %s confirmation fully covered by a newer indexed following range', (scope) => {
      const occurrenceId = String(Date.parse('2099-01-01T10:00:00Z') / 1000);
      const confirmed = response({ scope, occurrence_id: `${occurrenceId}000` });
      indexed = {
        ...indexed,
        recurrence: { type: 2, repeat_interval: 1 },
        occurrences: [{ occurrence_id: occurrenceId, start_time: '2099-01-01T10:00:00Z', duration: 60 }],
      };
      service.recordConfirmedMeetingRsvp(confirmed);
      let rows: Meeting[] = [];
      const subscription = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      expect(rows[0].my_rsvp).toEqual(confirmed);

      const newer = response({
        id: 'synthetic-newer-following',
        scope: 'this_and_following',
        occurrence_id: String(Number(occurrenceId) - 86400),
        response_type: 'declined',
        created_at: '2026-10-12T11:00:00Z',
      });
      indexed = { ...indexed, my_rsvp: newer };
      service.refreshUserMeetings();
      expect(rows[0].my_rsvp).toEqual(newer);
      expect(service.confirmedMeetingRsvps(indexed.id)).toEqual([]);

      indexed = { ...indexed, my_rsvp: undefined, my_registrant_ids: undefined };
      service.refreshUserMeetings();
      expect(rows[0].my_rsvp).toBeUndefined();
      subscription.unsubscribe();
    });

    it('applies late registration removal only to its dispatch subject, even when aliases and registration UIDs match', async () => {
      service.user.set({ sub: 'synthetic-a', username: 'unchanged-alias' } as User);
      await TestBed.inject(ApplicationRef).whenStable();
      service.recordConfirmedMeetingRsvp(response(), 'synthetic-a');
      service.recordConfirmedMeetingRsvp(response({ id: 'synthetic-b-response', response_type: 'maybe' }), 'synthetic-b');
      service.user.set({ sub: 'synthetic-b', username: 'unchanged-alias' } as User);
      await TestBed.inject(ApplicationRef).whenStable();
      let rows: Meeting[] = [];
      const other = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      service.clearConfirmedMeetingRsvps(indexed.id, 'synthetic-a', {
        removed_registrant_ids: ['synthetic-old-registration'],
        remaining_registrant_ids: [],
      });
      expect(rows[0].my_rsvp?.response_type).toBe('maybe');
      other.unsubscribe();

      service.user.set({ sub: 'synthetic-a', username: 'unchanged-alias' } as User);
      await TestBed.inject(ApplicationRef).whenStable();
      const returning = service.getUserMeetings().subscribe((meetings) => (rows = meetings));
      service.recordConfirmedMeetingRsvp(response({ id: 'synthetic-late-a-response' }), 'synthetic-a');
      expect(rows[0].my_rsvp).toBeNull();
      returning.unsubscribe();
    });
  });

  it('falls back to the Auth0 picture claim when no avatar has been uploaded', () => {
    service.user.set({ picture: 'https://cdn.auth0.com/stale.png' } as User);
    expect(service.effectiveAvatarUrl()).toBe('https://cdn.auth0.com/stale.png');
  });

  it('prefers the uploaded avatar over the picture claim even when the claim is unchanged', () => {
    service.user.set({ picture: 'https://cdn.auth0.com/stale.png' } as User);
    service.uploadedAvatarUrl.set('https://cdn.example.com/fresh-upload.png');
    expect(service.effectiveAvatarUrl()).toBe('https://cdn.example.com/fresh-upload.png');
  });

  it('returns an empty string when neither source is set', () => {
    expect(service.effectiveAvatarUrl()).toBe('');
  });

  it('keeps a removed photo empty instead of falling back to the picture claim', () => {
    service.user.set({ picture: 'https://cdn.auth0.com/stale.png' } as User);
    service.uploadedAvatarUrl.set('');
    expect(service.effectiveAvatarUrl()).toBe('');
  });

  it('takes a removed photo (an empty stored picture) from the post-hydration profile fetch', () => {
    httpGet.mockReturnValue(of({ profile: { picture: '' } }));
    service.user.set({ username: 'alice', picture: 'https://cdn.auth0.com/stale.png' } as User);

    TestBed.inject(ApplicationRef).tick();

    expect(service.uploadedAvatarUrl()).toBe('');
    expect(service.effectiveAvatarUrl()).toBe('');
  });

  it('does not let a slower post-hydration profile fetch clobber an upload that already resolved', () => {
    httpGet.mockReturnValue(of({ profile: { picture: 'https://stale-fetch.png' } }));
    service.user.set({ username: 'alice', picture: 'https://cdn.auth0.com/stale.png' } as User);
    // Simulate the upload finishing before the post-hydration fetch's afterNextRender callback runs.
    service.uploadedAvatarUrl.set('https://cdn.example.com/fresh-upload.png');

    TestBed.inject(ApplicationRef).tick();

    expect(httpGet).toHaveBeenCalledWith('/api/profile');
    expect(service.uploadedAvatarUrl()).toBe('https://cdn.example.com/fresh-upload.png');
  });

  it('retains an uploaded avatar when the same subject gains its canonical LFID', async () => {
    service.user.set({ sub: 'synthetic-subject', username: 'display-alias', picture: 'https://cdn.example.com/claim.png' } as User);
    await TestBed.inject(ApplicationRef).whenStable();
    service.uploadedAvatarUrl.set('https://cdn.example.com/upload.png');

    service.user.update((user) => ({ ...user!, 'https://sso.linuxfoundation.org/claims/username': 'canonical' }));
    await TestBed.inject(ApplicationRef).whenStable();

    expect(service.viewerUsername()).toBe('canonical');
    expect(service.effectiveAvatarUrl()).toBe('https://cdn.example.com/upload.png');
  });

  it('clears the uploaded avatar when the subject changes with unchanged LFID claims', async () => {
    service.user.set({ sub: 'synthetic-a', username: 'alias', 'https://sso.linuxfoundation.org/claims/username': 'canonical' } as User);
    await TestBed.inject(ApplicationRef).whenStable();
    service.uploadedAvatarUrl.set('https://cdn.example.com/upload.png');

    service.user.update((user) => ({ ...user!, sub: 'synthetic-b', picture: 'https://cdn.example.com/other.png' }));
    await TestBed.inject(ApplicationRef).whenStable();

    expect(service.uploadedAvatarUrl()).toBeNull();
    expect(service.effectiveAvatarUrl()).toBe('https://cdn.example.com/other.png');
  });

  it('resets the uploaded avatar when the user changes, so an impersonation swap cannot inherit it', async () => {
    service.user.set({ username: 'alice', picture: 'https://cdn.auth0.com/alice.png' } as User);
    // Flush before setting the upload — otherwise this synchronous test would batch both user.set
    // calls into a single downstream emission and the reset subscription would never see "alice"
    // as a distinct value to transition away from.
    await TestBed.inject(ApplicationRef).whenStable();
    service.uploadedAvatarUrl.set('https://cdn.example.com/alice-upload.png');

    service.user.set({ username: 'bob', picture: 'https://cdn.auth0.com/bob.png' } as User);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(service.uploadedAvatarUrl()).toBeNull();
    expect(service.effectiveAvatarUrl()).toBe('https://cdn.auth0.com/bob.png');
  });

  describe('meetingJoinIdentity', () => {
    const target = { name: 'Rashad Mohammed', email: 'rashad@acme-motors.example' } as User;
    const operator = { sub: 'auth0|operator', name: 'Andres Tobon', email: 'andres@acme-motors.example' };

    it('is the signed-in user when not impersonating', () => {
      service.user.set(target);

      expect(service.meetingJoinIdentity()).toBe(target);
    });

    it("is the operator's name and email — never the impersonation target's — while impersonating", () => {
      service.user.set(target);
      service.impersonating.set(true);
      service.impersonator.set(operator);

      expect(service.meetingJoinIdentity()).toEqual({ name: 'Andres Tobon', email: 'andres@acme-motors.example' });
    });

    it('is null while impersonating without a known operator, rather than falling back to the target', () => {
      service.user.set(target);
      service.impersonating.set(true);
      service.impersonator.set(null);

      expect(service.meetingJoinIdentity()).toBeNull();
    });
  });

  describe('getCurrentEmployerName (#5251)', () => {
    const lookup = (): { name: string | null; messages: ReturnType<typeof vi.fn> } => {
      const result = { name: 'unset' as string | null, messages: vi.mocked(TestBed.inject(MessageService).add) };
      service.getCurrentEmployerName().subscribe((value) => (result.name = value));
      return result;
    };

    it('reads the work experiences from the profile endpoint', () => {
      httpGet.mockReturnValue(of([]));

      lookup();

      expect(httpGet).toHaveBeenCalledWith('/api/profile/work-experiences');
    });

    it('returns the name of the current employer', () => {
      httpGet.mockReturnValue(
        of([
          { organization: 'Old Co', organizationId: null, startDate: 'Jan 2015', endDate: 'Dec 2019' },
          { organization: 'Acme Motors', organizationId: 'org-1', startDate: 'Jan 2020', endDate: null },
        ])
      );

      expect(lookup().name).toBe('Acme Motors');
    });

    it('returns null for an empty history', () => {
      httpGet.mockReturnValue(of([]));

      expect(lookup().name).toBeNull();
    });

    it('returns null when every job has ended, rather than a company the user has left', () => {
      httpGet.mockReturnValue(
        of([
          { organization: 'Old Co', organizationId: null, startDate: 'Jan 2015', endDate: 'Dec 2019' },
          { organization: 'Older Co', organizationId: null, startDate: 'Jan 2010', endDate: 'Dec 2014' },
        ])
      );

      expect(lookup().name).toBeNull();
    });

    it('returns null without raising a toast, and logs, when the request fails', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      httpGet.mockReturnValue(throwError(() => new Error('boom')));

      const { name, messages } = lookup();

      expect(name).toBeNull();
      expect(messages).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });

    it('returns null without raising a toast when the request does not answer within two seconds', () => {
      vi.useFakeTimers();
      try {
        httpGet.mockReturnValue(NEVER);

        const result = lookup();
        expect(result.name).toBe('unset');

        vi.advanceTimersByTime(2000);

        expect(result.name).toBeNull();
        expect(result.messages).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('profile saves (#6082)', () => {
    it('records an uploaded photo, whichever editor uploaded it', () => {
      const http = TestBed.inject(HttpClient) as unknown as { post: ReturnType<typeof vi.fn> };
      http.post.mockReturnValue(of({ public_url: 'https://cdn.example/ada.png' }));

      service.uploadProfilePicture(new File(['x'], 'ada.png', { type: 'image/png' })).subscribe();

      expect(TestBed.inject(ProfileSavedFieldsService).fields()).toEqual({ picture: 'https://cdn.example/ada.png' });
    });

    it('leaves field saves for the editor to record after it syncs them', () => {
      const http = TestBed.inject(HttpClient) as unknown as { patch: ReturnType<typeof vi.fn> };
      http.patch.mockReturnValue(of({}));

      service.updateUserProfile({ user_metadata: { given_name: 'Ada' } as UserMetadata }).subscribe();

      expect(TestBed.inject(ProfileSavedFieldsService).fields()).toEqual({});
    });
  });

  describe('getWorkHistoryLogo (#6082)', () => {
    const logo = (company: string): { value: string | null | undefined; messages: ReturnType<typeof vi.fn> } => {
      const result = { value: undefined as string | null | undefined, messages: vi.mocked(TestBed.inject(MessageService).add) };
      service.getWorkHistoryLogo(company).subscribe((value) => (result.value = value));
      return result;
    };

    it('matches the company however it is cased or spaced, a current job before a past one', () => {
      httpGet.mockReturnValue(
        of([
          { organization: 'Acme Motors', organizationLogo: 'https://logos.example/past.png', endDate: 'Dec 2019' },
          { organization: ' ACME MOTORS ', organizationLogo: 'https://logos.example/current.png' },
        ])
      );

      expect(logo('acme motors ').value).toBe('https://logos.example/current.png');
      expect(httpGet).toHaveBeenCalledWith('/api/profile/work-experiences');
    });

    it('takes a past job’s logo when the current one has none', () => {
      httpGet.mockReturnValue(
        of([{ organization: 'Acme Motors', organizationLogo: 'https://logos.example/past.png', endDate: 'Dec 2019' }, { organization: 'Acme Motors' }])
      );

      expect(logo('Acme Motors').value).toBe('https://logos.example/past.png');
    });

    it('returns null when no job matches', () => {
      httpGet.mockReturnValue(of([{ organization: 'Vendor Corp', organizationLogo: 'https://logos.example/vendor.png' }]));

      expect(logo('Acme Motors').value).toBeNull();
    });

    it('returns null without raising a toast, and logs, when the request fails', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      httpGet.mockReturnValue(throwError(() => new Error('boom')));

      const { value, messages } = logo('Acme Motors');

      expect(value).toBeNull();
      expect(messages).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });
  });

  describe('getMeetingSelfGuest (#5798)', () => {
    const PROFILE: CombinedProfile = {
      user: { id: 'auth0|1', email: 'primary@example.com', first_name: 'Pat', last_name: 'Doe', username: 'pdoe', created_at: '', updated_at: '' },
      profile: { job_title: 'Engineer', organization: 'Profile Org', picture: 'https://avatars.example.com/pdoe.png' },
    };

    /** Answers each lookup by URL; `failing` URLs error instead. */
    const respond = (failing: string[] = []): void => {
      const responses: Record<string, unknown> = {
        '/api/profile': PROFILE,
        '/api/profile/emails/meeting-invite': { email_id: 'email-2', email: 'invites@example.com' },
        '/api/profile/work-experiences': [{ organization: 'Employer Org', organizationId: 'org-1', startDate: 'Jan 2020', endDate: null }],
      };
      httpGet.mockImplementation((url: string) => (failing.includes(url) ? throwError(() => new Error('boom')) : of(responses[url])));
    };

    const lookup = (): MeetingSelfGuest | null | 'unset' => {
      let result: MeetingSelfGuest | null | 'unset' = 'unset';
      service.getMeetingSelfGuest().subscribe((value) => (result = value));
      return result;
    };

    beforeEach(() => {
      service.user.set({
        email: 'session@example.com',
        given_name: 'Session',
        family_name: 'Name',
        picture: 'https://avatars.example.com/session.png',
        'https://sso.linuxfoundation.org/claims/username': 'pdoe',
      } as User);
    });

    it('combines the profile, meeting-invite email and current employer', () => {
      respond();

      expect(lookup()).toEqual({
        email: 'invites@example.com',
        first_name: 'Pat',
        last_name: 'Doe',
        job_title: 'Engineer',
        org_name: 'Employer Org',
        username: 'pdoe',
        avatar_url: 'https://avatars.example.com/pdoe.png',
        matchEmails: ['invites@example.com', 'primary@example.com', 'session@example.com'],
      });
    });

    it('falls back to the session names, without a toast, when the profile lookup fails', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      respond(['/api/profile']);

      const guest = lookup() as MeetingSelfGuest;

      expect(guest.first_name).toBe('Session');
      expect(guest.last_name).toBe('Name');
      expect(guest.email).toBe('invites@example.com');
      expect(TestBed.inject(MessageService).add).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    it('invites the primary email when the user set no meeting-invite email', () => {
      respond();
      const answered = httpGet.getMockImplementation() as (url: string) => unknown;
      httpGet.mockImplementation((url: string) => (url === '/api/profile/emails/meeting-invite' ? of({ email_id: null, email: null }) : answered(url)));

      const guest = lookup() as MeetingSelfGuest;

      expect(guest.email).toBe('primary@example.com');
      expect(guest.matchEmails).toEqual(['primary@example.com', 'session@example.com']);
    });

    it('returns null, without a toast, when the meeting-invite lookup fails, since the invite address is unknown', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      respond(['/api/profile/emails/meeting-invite']);

      expect(lookup()).toBeNull();
      expect(TestBed.inject(MessageService).add).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    it('returns null when the meeting-invite lookup does not settle in time', () => {
      vi.useFakeTimers();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      try {
        respond();
        const answered = httpGet.getMockImplementation() as (url: string) => unknown;
        httpGet.mockImplementation((url: string) => (url === '/api/profile/emails/meeting-invite' ? NEVER : answered(url)));

        let result: MeetingSelfGuest | null | 'unset' = 'unset';
        service.getMeetingSelfGuest().subscribe((value) => (result = value));
        expect(result).toBe('unset');

        vi.advanceTimersByTime(MEETING_SELF_GUEST_LOOKUP_TIMEOUT_MS);

        expect(result).toBeNull();
      } finally {
        warn.mockRestore();
        vi.useRealTimers();
      }
    });

    it('returns null on the server without making any request', () => {
      TestBed.resetTestingModule();
      httpGet = vi.fn();
      TestBed.configureTestingModule({
        providers: [
          { provide: PLATFORM_ID, useValue: 'server' },
          { provide: HttpClient, useValue: { get: httpGet, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } },
          { provide: MessageService, useValue: { add: vi.fn() } },
        ],
      });
      service = TestBed.inject(UserService);

      expect(lookup()).toBeNull();
      expect(httpGet).not.toHaveBeenCalled();
    });
  });
});
