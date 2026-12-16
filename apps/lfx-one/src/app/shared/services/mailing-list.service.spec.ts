// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpHeaders, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { GroupsIOMailingList, MailingListMember } from '@lfx-one/shared/interfaces';
import { of, throwError } from 'rxjs';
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
