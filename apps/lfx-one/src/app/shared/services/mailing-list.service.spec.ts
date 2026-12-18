// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpHeaders, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { GroupsIOMailingList, MailingListMember, MyMailingList } from '@lfx-one/shared/interfaces';
import {
  MY_MAILING_LISTS_ENRICHMENT_FAILED_HEADER,
  MY_MAILING_LISTS_PENDING_WRITE_MAX_AGE_MS,
  MY_MAILING_LISTS_WRITE_SETTLE_MS,
} from '@lfx-one/shared/constants';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MailingListService } from './mailing-list.service';

// Pins the detail-cache contract the writerGuard probe relies on (GH-1567): the probe and the
// manage-page load share one request, writes evict, and a failed fetch must never stick.
describe('MailingListService detail cache', () => {
  const LIST = { uid: 'ml-1' } as unknown as GroupsIOMailingList;

  let service: MailingListService;
  let http: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    http = { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() };
    http.get.mockReturnValue(of(LIST));
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: http }] });
    service = TestBed.inject(MailingListService);
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('shares one request between the guard probe and the page load within the TTL', () => {
    service.getMailingList('ml-1').subscribe();
    service.getMailingList('ml-1').subscribe();

    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get).toHaveBeenCalledWith('/api/mailing-lists/ml-1');
  });

  it('refetches once the TTL has expired', () => {
    vi.useFakeTimers();
    service.getMailingList('ml-1').subscribe();
    vi.setSystemTime(Date.now() + 11_000);
    service.getMailingList('ml-1').subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('skipCache forces a fresh fetch within the TTL', () => {
    service.getMailingList('ml-1').subscribe();
    service.getMailingList('ml-1', { skipCache: true }).subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('evicts on error so the next caller retries instead of serving the failure', () => {
    http.get.mockReturnValueOnce(throwError(() => new Error('boom')));
    service.getMailingList('ml-1').subscribe({ error: vi.fn() });
    service.getMailingList('ml-1').subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('evicts the cached detail on updateMailingList', () => {
    http.put.mockReturnValue(of(LIST));
    service.getMailingList('ml-1').subscribe();
    service.updateMailingList('ml-1', {}).subscribe();
    service.getMailingList('ml-1').subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('evicts the cached detail on deleteMember', () => {
    http.delete.mockReturnValue(of(void 0));
    service.getMailingList('ml-1').subscribe();
    service.deleteMember('ml-1', 'member-1').subscribe();
    service.getMailingList('ml-1').subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('evicts the cached detail on createMember', () => {
    http.post.mockReturnValue(of({} as MailingListMember));
    service.getMailingList('ml-1').subscribe();
    service.createMember('ml-1', { email: 'member@example.com' }).subscribe();
    service.getMailingList('ml-1').subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('evicts the cached detail on updateMember', () => {
    http.put.mockReturnValue(of({} as MailingListMember));
    service.getMailingList('ml-1').subscribe();
    service.updateMember('ml-1', 'member-1', {}).subscribe();
    service.getMailingList('ml-1').subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });
});

describe('MailingListService ETag (If-Match on edit)', () => {
  let service: MailingListService;
  let http: { get: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn> };

  const response = <T>(body: T, etag?: string): HttpResponse<T> =>
    new HttpResponse<T>({ body, headers: etag === undefined ? new HttpHeaders() : new HttpHeaders({ ETag: etag }) });

  beforeEach(() => {
    http = { get: vi.fn(), put: vi.fn() };
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: http }] });
    service = TestBed.inject(MailingListService);
  });

  afterEach(() => TestBed.resetTestingModule());

  describe('getMailingListForEdit', () => {
    it('asks the BFF for the ETag with an uncached read and returns it with the list, 0 included', () => {
      http.get.mockReturnValue(of(response({ uid: 'ml-1' }, '0')));
      let result: unknown;

      service.getMailingListForEdit('ml-1').subscribe((value) => (result = value));

      expect(http.get).toHaveBeenCalledWith('/api/mailing-lists/ml-1', { params: { include_etag: 'true' }, observe: 'response' });
      expect(result).toEqual({ mailingList: { uid: 'ml-1' }, etag: '0' });
    });

    it.each([
      ['a weak ETag', 'W/"abc"'],
      ['no ETag', undefined],
    ])('returns a null ETag for %s', (_label, etag) => {
      http.get.mockReturnValue(of(response({ uid: 'ml-1' }, etag)));
      let result: { etag: string | null } | undefined;

      service.getMailingListForEdit('ml-1').subscribe((value) => (result = value));

      expect(result?.etag).toBeNull();
    });

    it('does not touch the shared detail cache', () => {
      http.get.mockReturnValue(of(response({ uid: 'ml-1' }, '1')));

      service.getMailingListForEdit('ml-1').subscribe();
      service.getMailingListForEdit('ml-1').subscribe();

      expect(http.get).toHaveBeenCalledTimes(2);
    });
  });

  describe('getMemberForEdit', () => {
    it('returns the member with its ETag', () => {
      http.get.mockReturnValue(of(response({ uid: 'member-1' }, '4')));
      let result: unknown;

      service.getMemberForEdit('ml-1', 'member-1').subscribe((value) => (result = value));

      expect(http.get).toHaveBeenCalledWith('/api/mailing-lists/ml-1/members/member-1', { observe: 'response' });
      expect(result).toEqual({ member: { uid: 'member-1' }, etag: '4' });
    });
  });

  describe('updates', () => {
    it.each([
      ['0', '0'],
      ['  7 ', '7'],
    ])('sends %j as If-Match on the mailing list update', (ifMatch, expected) => {
      http.put.mockReturnValue(of({}));

      service.updateMailingList('ml-1', {}, ifMatch).subscribe();

      expect(http.put.mock.calls[0][2].headers.get('If-Match')).toBe(expected);
    });

    it.each([[null], ['W/"abc"'], ['  ']])('sends no If-Match on the mailing list update for %j', (ifMatch) => {
      http.put.mockReturnValue(of({}));

      service.updateMailingList('ml-1', {}, ifMatch).subscribe();

      expect(http.put.mock.calls[0][2].headers).toBeUndefined();
    });

    it('sends no If-Match when none is passed', () => {
      http.put.mockReturnValue(of({}));

      service.updateMailingList('ml-1', {}).subscribe();
      service.updateMember('ml-1', 'member-1', {}).subscribe();

      expect(http.put.mock.calls[0][2].headers).toBeUndefined();
      expect(http.put.mock.calls[1][2].headers).toBeUndefined();
    });

    it('sends the ETag as If-Match on the member update', () => {
      http.put.mockReturnValue(of({}));

      service.updateMember('ml-1', 'member-1', {}, '3').subscribe();

      expect(http.put.mock.calls[0][2].headers.get('If-Match')).toBe('3');
    });

    it('leaves a refused (412) update to the caller', () => {
      http.put.mockReturnValue(throwError(() => ({ status: 412 })));
      let error: unknown;

      service.updateMailingList('ml-1', {}, '3').subscribe({ error: (e) => (error = e) });

      expect(error).toEqual({ status: 412 });
    });
  });
});

// Pins the My Mailing Lists cache (#6982): every lens shares one request within the TTL,
// relevant writes evict it, skipCache bypasses it, and a failed request is never served from the cache.
describe('MailingListService my mailing lists cache', () => {
  const MY_LISTS = [{ uid: 'ml-1' }] as unknown as MyMailingList[];
  const healthy = new HttpResponse({ body: MY_LISTS });
  const options = { observe: 'response', transferCache: { includeHeaders: [MY_MAILING_LISTS_ENRICHMENT_FAILED_HEADER] } };

  let service: MailingListService;
  let http: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    http = { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() };
    http.get.mockReturnValue(of(healthy));
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: http }] });
    service = TestBed.inject(MailingListService);
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('shares one request between lenses within the TTL', () => {
    const results: MyMailingList[][] = [];
    service.getMyMailingLists().subscribe((lists) => results.push(lists));
    service.getMyMailingLists({ skipCache: false }).subscribe((lists) => results.push(lists));

    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get).toHaveBeenCalledWith('/api/mailing-lists/my-mailing-lists', options);
    expect(results).toEqual([MY_LISTS, MY_LISTS]);
  });

  it('refetches once the 60 second TTL has expired', () => {
    vi.useFakeTimers();
    service.getMyMailingLists().subscribe();
    vi.setSystemTime(Date.now() + 59_000);
    service.getMyMailingLists().subscribe();
    expect(http.get).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 2_000);
    service.getMyMailingLists().subscribe();
    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('skipCache forces a fresh fetch within the TTL and caches the new result', () => {
    service.getMyMailingLists().subscribe();
    service.getMyMailingLists({ skipCache: true }).subscribe();
    service.getMyMailingLists().subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('refetches after a successful list edit and does not cache reads taken while the edit is indexing', () => {
    vi.useFakeTimers();
    const savedAt = Date.now();
    http.put.mockReturnValue(of({ uid: 'ml-1', title: 'Updated list' }));
    service.getMyMailingLists().subscribe();

    service.updateMailingList('ml-1', { title: 'Updated list' }).subscribe();
    service.getMyMailingLists().subscribe();
    expect(http.get).toHaveBeenCalledTimes(2);

    vi.setSystemTime(savedAt + MY_MAILING_LISTS_WRITE_SETTLE_MS);
    service.getMyMailingLists().subscribe();
    service.getMyMailingLists().subscribe();
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it.each(['completed', 'failed'])('refetches after a %s sync and does not reuse an unsettled result', (status) => {
    vi.useFakeTimers();
    const statusUrl = '/api/mailing-lists/ml-1/sync-apply/job-1/status';
    const myListsUrl = '/api/mailing-lists/my-mailing-lists';
    service.getMyMailingLists().subscribe();

    http.get.mockReturnValueOnce(of({ status: 'ongoing' }));
    service.getSyncApplyStatus('ml-1', 'job-1').subscribe();
    service.getMyMailingLists().subscribe();
    expect(http.get.mock.calls).toEqual([[myListsUrl, options], [statusUrl]]);

    http.get.mockReturnValueOnce(of({ status }));
    service.getSyncApplyStatus('ml-1', 'job-1').subscribe();
    service.getMyMailingLists().subscribe();
    service.getMyMailingLists().subscribe();
    expect(http.get.mock.calls).toEqual([[myListsUrl, options], [statusUrl], [statusUrl], [myListsUrl, options], [myListsUrl, options]]);
  });

  it('evicts on createMember so a join shows on the next load', () => {
    http.post.mockReturnValue(of({} as MailingListMember));
    service.getMyMailingLists().subscribe();
    service.createMember('ml-2', { email: 'member@example.com' }).subscribe();
    service.getMyMailingLists().subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('evicts on updateMember so a subscription change shows on the next load', () => {
    http.put.mockReturnValue(of({} as MailingListMember));
    service.getMyMailingLists().subscribe();
    service.updateMember('ml-1', 'member-1', {}).subscribe();
    service.getMyMailingLists().subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('evicts on deleteMember so a leave shows on the next load', () => {
    http.delete.mockReturnValue(of(void 0));
    service.getMyMailingLists().subscribe();
    service.deleteMember('ml-1', 'member-1').subscribe();
    service.getMyMailingLists().subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('does not reuse a result fetched while a join may still be indexing, then caches again once it settles', () => {
    vi.useFakeTimers();
    const writtenAt = Date.now();
    http.post.mockReturnValue(of({} as MailingListMember));
    service.createMember('ml-2', { email: 'member@example.com' }).subscribe();

    // This read can race the query-service index, so a lens switch a moment later must refetch
    service.getMyMailingLists().subscribe();
    vi.setSystemTime(writtenAt + 1_000);
    service.getMyMailingLists().subscribe();
    expect(http.get).toHaveBeenCalledTimes(2);

    vi.setSystemTime(writtenAt + MY_MAILING_LISTS_WRITE_SETTLE_MS);
    service.getMyMailingLists().subscribe();
    service.getMyMailingLists().subscribe();
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it('does not evict when a member write fails', () => {
    http.delete.mockReturnValue(throwError(() => new Error('boom')));
    service.getMyMailingLists().subscribe();
    service.deleteMember('ml-1', 'member-1').subscribe({ error: vi.fn() });
    service.getMyMailingLists().subscribe();

    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it('evicts a failed request so the next caller retries instead of getting the error', () => {
    http.get.mockReturnValueOnce(throwError(() => new Error('boom')));
    const onError = vi.fn();
    service.getMyMailingLists().subscribe({ error: onError });
    service.getMyMailingLists().subscribe();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('delivers degraded rows but reuses only the recovered response', () => {
    const degraded = new HttpResponse({ body: MY_LISTS, headers: new HttpHeaders({ [MY_MAILING_LISTS_ENRICHMENT_FAILED_HEADER]: 'true' }) });
    http.get.mockReturnValueOnce(of(degraded));
    const results: MyMailingList[][] = [];

    for (let i = 0; i < 3; i++) {
      service.getMyMailingLists().subscribe((lists) => results.push(lists));
    }

    expect(results).toEqual([MY_LISTS, MY_LISTS, MY_LISTS]);
    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('shows a confirmed Join but does not cache a late snapshot missing the new member', () => {
    vi.useFakeTimers();
    const old$ = new Subject<HttpResponse<MyMailingList[]>>();
    const list = MY_LISTS[0];
    const joined = { ...list, my_member_uid: 'joined-member' };
    http.get.mockReturnValueOnce(old$);
    service.getMyMailingLists().subscribe();
    http.post.mockReturnValue(of({ id: 'joined-member' }));
    service.joinMailingList(list, { email: 'member@example.com' }).subscribe();
    old$.next(new HttpResponse({ body: [joined] }));
    old$.complete();

    expect(service.withPendingSelfMemberships([])).toMatchObject([{ uid: list.uid, my_member_uid: undefined }]);
    vi.setSystemTime(Date.now() + MY_MAILING_LISTS_WRITE_SETTLE_MS);
    // A previous member UID is not confirmation of the new Join.
    http.get.mockReturnValueOnce(of(new HttpResponse({ body: [{ ...list, my_member_uid: 'old-member' }] })));
    service.getMyMailingLists().subscribe((rows) => {
      expect(service.withPendingSelfMemberships(rows)).toMatchObject([{ uid: list.uid, my_member_uid: undefined }]);
    });

    http.get.mockReturnValueOnce(of(new HttpResponse({ body: [joined] })));
    service.getMyMailingLists().subscribe((rows) => expect(service.withPendingSelfMemberships(rows)).toEqual([joined]));
    service.getMyMailingLists().subscribe();
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it('only replaces a pending Join when the matching member is deleted through Subscribers', () => {
    const list = MY_LISTS[0];
    const joined = { ...list, my_member_uid: 'joined-member' };
    http.post.mockReturnValue(of({ id: 'joined-member' }));
    http.delete.mockReturnValue(of(undefined));
    service.joinMailingList(list, { email: 'member@example.com' }).subscribe();
    service.deleteMember(list.uid, 'another-member').subscribe();
    expect(service.withPendingSelfMemberships([])).toHaveLength(1);
    expect(service.isSelfLeavePending(list.uid)).toBe(false);

    service.deleteMember(list.uid, 'joined-member').subscribe();
    expect(service.withPendingSelfMemberships([joined])).toEqual([]);
    expect(service.isSelfLeavePending(list.uid)).toBe(true);
    http.get.mockReturnValueOnce(of(new HttpResponse({ body: [] })));
    service.getMyMailingLists().subscribe();
    expect(service.isSelfLeavePending(list.uid)).toBe(false);
  });

  it('stops applying a Join the index never confirms, so the cache works again', () => {
    vi.useFakeTimers();
    const list = MY_LISTS[0];
    http.post.mockReturnValue(of({ id: 'joined-member' }));
    service.joinMailingList(list, { email: 'member@example.com' }).subscribe();
    // The membership never comes back from the index.
    http.get.mockReturnValue(of(new HttpResponse({ body: [] })));

    vi.setSystemTime(Date.now() + MY_MAILING_LISTS_PENDING_WRITE_MAX_AGE_MS);
    // No phantom row whose Leave could never work.
    expect(service.withPendingSelfMemberships([])).toEqual([]);

    service.getMyMailingLists().subscribe();
    service.getMyMailingLists().subscribe();
    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it('stops hiding Join once an unconfirmed Leave has expired', () => {
    vi.useFakeTimers();
    const old = { ...MY_LISTS[0], my_member_uid: 'removed-member' };
    http.delete.mockReturnValue(of(undefined));
    service.leaveMailingList(old.uid, old.my_member_uid as string).subscribe();
    expect(service.isSelfLeavePending(old.uid)).toBe(true);

    vi.setSystemTime(Date.now() + MY_MAILING_LISTS_PENDING_WRITE_MAX_AGE_MS);
    expect(service.isSelfLeavePending(old.uid)).toBe(false);
    expect(service.withPendingSelfMemberships([old])).toEqual([old]);
  });

  it('hides the member removed by Leave and caches only after a fresh read confirms removal', () => {
    vi.useFakeTimers();
    const old = { ...MY_LISTS[0], my_member_uid: 'removed-member' };
    const alternate = { ...old, my_member_uid: 'alternate-member' };
    http.delete.mockReturnValue(of(undefined));
    service.leaveMailingList(old.uid, old.my_member_uid).subscribe();
    expect(service.withPendingSelfMemberships([old])).toEqual([]);

    vi.setSystemTime(Date.now() + MY_MAILING_LISTS_WRITE_SETTLE_MS);
    http.get.mockReturnValueOnce(of(new HttpResponse({ body: [old] })));
    service.getMyMailingLists().subscribe((rows) => expect(service.withPendingSelfMemberships(rows)).toEqual([]));

    http.get.mockReturnValueOnce(of(new HttpResponse({ body: [alternate] })));
    service.getMyMailingLists().subscribe((rows) => expect(service.withPendingSelfMemberships(rows)).toEqual([alternate]));
    service.getMyMailingLists().subscribe();
    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it('keeps a newer cached request when an older one fails later', () => {
    const stale$ = new Subject<HttpResponse<MyMailingList[]>>();
    http.get.mockReturnValueOnce(stale$).mockReturnValueOnce(of(healthy));
    service.getMyMailingLists().subscribe({ error: vi.fn() });
    service.getMyMailingLists({ skipCache: true }).subscribe();

    stale$.error(new Error('boom'));
    service.getMyMailingLists().subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
  });
});
