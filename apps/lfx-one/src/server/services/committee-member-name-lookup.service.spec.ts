// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Pasted-list name lookup (#7154). All people are synthetic.

import { MEMBER_NAME_LOOKUP_ACCOUNT_CONCURRENCY, MEMBER_NAME_LOOKUP_QUERY_BATCH_SIZE } from '@lfx-one/shared/constants';
import { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { proxyRequest, lookupAccount, loggerMock } = vi.hoisted(() => ({
  proxyRequest: vi.fn(),
  lookupAccount: vi.fn(),
  loggerMock: { debug: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn(), success: vi.fn(), startOperation: vi.fn(() => 0) },
}));

vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: vi.fn(function () {
    return { proxyRequest };
  }),
}));
vi.mock('./committee.service', () => ({
  CommitteeService: vi.fn(function () {
    return { lookupMemberAccountByEmail: lookupAccount };
  }),
}));
vi.mock('./logger.service', () => ({ logger: loggerMock }));

import { CommitteeMemberNameLookupService } from './committee-member-name-lookup.service';

const req = {} as Request;
const address = (name: string): string => `${name}@example.com`;
const page = (...data: object[]) => ({ resources: data.map((entry) => ({ data: entry })) });
const queriesOfType = (type: string) => proxyRequest.mock.calls.map((call) => call[4]).filter((query) => query.type === type);

describe('CommitteeMemberNameLookupService', () => {
  let service: CommitteeMemberNameLookupService;

  beforeEach(() => {
    vi.clearAllMocks();
    proxyRequest.mockResolvedValue(page());
    lookupAccount.mockResolvedValue(null);
    service = new CommitteeMemberNameLookupService();
  });

  it('takes names from group members first, then registrants, then the account, and returns only four fields', async () => {
    proxyRequest.mockImplementation((_req, _svc, _path, _method, query) => {
      if (query.type === 'committee_member') {
        return Promise.resolve(page({ email: address('member'), first_name: 'Mia', last_name: 'Member', username: 'mia', organization: { name: 'Acme' } }));
      }
      return Promise.resolve(page({ email: address('guest'), first_name: 'Gus', last_name: 'Guest' }));
    });
    lookupAccount.mockResolvedValue({ first_name: 'Ava', last_name: 'Account', username: 'ava' });

    const results = await service.lookupNames(req, [address('member'), address('guest'), address('account')]);

    expect(results).toEqual([
      { email: address('member'), first_name: 'Mia', last_name: 'Member', source: 'existing_record' },
      { email: address('guest'), first_name: 'Gus', last_name: 'Guest', source: 'existing_record' },
      { email: address('account'), first_name: 'Ava', last_name: 'Account', source: 'account' },
    ]);
    expect(lookupAccount).toHaveBeenCalledTimes(1);
    expect(lookupAccount).toHaveBeenCalledWith(req, address('account'), { quiet: true });
  });

  it('uses the caller token for every search', async () => {
    await service.lookupNames(req, [address('a')]);

    expect(proxyRequest.mock.calls.every((call) => call[7].bearerToken === undefined && call[7].deadlineAt > 0)).toBe(true);
  });

  it('searches both spellings of an address and in batches', async () => {
    const many = Array.from({ length: MEMBER_NAME_LOOKUP_QUERY_BATCH_SIZE + 1 }, (_, i) => address(`p${i}`));
    await service.lookupNames(req, ['Mixed@Example.com', ...many]);

    const [first, second] = queriesOfType('committee_member');
    expect(first.tags).toContain('email:Mixed@Example.com');
    expect(first.tags).toContain('email:mixed@example.com');
    expect(second.tags.length).toBeGreaterThan(0);
    expect(queriesOfType('v1_meeting_registrant')[0].filters_or).toContain('case_insensitive_email:mixed@example.com');
  });

  it('ignores records for other addresses and records without both names, and prefers the newest', async () => {
    proxyRequest.mockImplementation((_req, _svc, _path, _method, query) =>
      Promise.resolve(
        query.type === 'committee_member'
          ? page(
              { email: address('other'), first_name: 'Not', last_name: 'Asked' },
              { email: address('a'), first_name: 'Only', last_name: ' ' },
              { email: address('a'), first_name: 'Old', last_name: 'Name', updated_at: '2025-01-01T00:00:00Z' },
              { email: address('a'), first_name: 'New', last_name: 'Name', updated_at: '2026-01-01T00:00:00Z' }
            )
          : page()
      )
    );

    expect(await service.lookupNames(req, [address('a')])).toEqual([{ email: address('a'), first_name: 'New', last_name: 'Name', source: 'existing_record' }]);
  });

  it.each(['updated_at', 'modified_at'])('compares %s as times when the fractional precision differs', async (field) => {
    const newer = { email: address('a'), first_name: 'New', last_name: 'Name', [field]: '2026-01-01T12:00:00.123Z' };
    const older = { email: address('a'), first_name: 'Old', last_name: 'Name', [field]: '2026-01-01T12:00:00.12Z' };
    for (const records of [
      [older, newer],
      [newer, older],
    ]) {
      proxyRequest.mockImplementation((_req, _svc, _path, _method, query) => Promise.resolve(query.type === 'committee_member' ? page(...records) : page()));

      expect((await service.lookupNames(req, [address('a')]))[0].first_name).toBe('New');
    }
  });

  it('stops searching records after the first failed search, and still looks up accounts', async () => {
    proxyRequest.mockRejectedValue(new Error('down'));
    lookupAccount.mockResolvedValue({ first_name: 'Ava', last_name: 'Account' });
    const many = Array.from({ length: MEMBER_NAME_LOOKUP_QUERY_BATCH_SIZE + 1 }, (_, i) => address(`p${i}`));

    expect(await service.lookupNames(req, many)).toHaveLength(many.length);
    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });

  it('drops an account that has no full name', async () => {
    lookupAccount.mockResolvedValue({ first_name: 'Solo', last_name: '' });

    expect(await service.lookupNames(req, [address('a')])).toEqual([]);
  });

  it('stops account lookups after repeated failures', async () => {
    lookupAccount.mockRejectedValue(new Error('down'));
    const many = Array.from({ length: 40 }, (_, i) => address(`p${i}`));

    expect(await service.lookupNames(req, many)).toEqual([]);
    expect(lookupAccount.mock.calls.length).toBeLessThan(MEMBER_NAME_LOOKUP_ACCOUNT_CONCURRENCY * 2);
  });

  it('never logs an address or a name, including when upstream fails', async () => {
    proxyRequest.mockImplementation((_req, _svc, _path, _method, query) =>
      query.type === 'committee_member'
        ? Promise.resolve(page({ email: address('known'), first_name: 'Kai', last_name: 'Known' }))
        : Promise.reject(new Error(`GET /query/resources?filters_or=email:${address('secret')}`))
    );
    lookupAccount.mockRejectedValue(new Error(`no account for ${address('secret')}`));

    await service.lookupNames(req, [address('known'), address('secret')]);

    const logged = JSON.stringify(Object.values(loggerMock).flatMap((fn) => fn.mock.calls.map((call: unknown[]) => call.slice(1))));
    expect(logged).not.toMatch(/example\.com|Kai|Known/);
  });
});
