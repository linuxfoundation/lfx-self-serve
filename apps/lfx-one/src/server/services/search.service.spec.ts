// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The service imports the shared `utils` barrel, which statically pulls in `@angular/forms`; under
// vitest's plain Node runtime that needs the JIT compiler loaded first (as `formation.service.spec.ts` does).
import '@angular/compiler';

import type { CommitteeMember, MeetingRegistrant, QueryServiceResponse } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const proxyRequest = vi.fn();

vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = (...args: unknown[]) => proxyRequest(...args);
  },
}));

import { SearchService } from './search.service';

function member(overrides: Partial<CommitteeMember>): CommitteeMember {
  return {
    uid: 'member:1',
    email: 'kim.park@partner-corp.example',
    first_name: 'Kim',
    last_name: 'Park',
    job_title: 'Counsel',
    organization: { name: 'Partner Corp', website: 'https://partner-corp.example' },
    committee_uid: 'committee:1',
    committee_name: 'Governing Board',
    username: 'kim.park',
    ...overrides,
  } as unknown as CommitteeMember;
}

function registrant(overrides: Partial<MeetingRegistrant>): MeetingRegistrant {
  return {
    uid: 'registrant:1',
    email: 'rosa.diaz@vendor-corp.example',
    first_name: 'Rosa',
    last_name: 'Diaz',
    job_title: 'Engineer',
    org_name: 'Vendor Corp',
    username: 'rosa.diaz',
    ...overrides,
  } as unknown as MeetingRegistrant;
}

function upstream<T>(rows: T[]): QueryServiceResponse<T> {
  return { resources: rows.map((data) => ({ data })) } as unknown as QueryServiceResponse<T>;
}

describe('SearchService (server)', () => {
  const req = {} as Request;
  let service: SearchService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new SearchService();
  });

  it('forwards a name typeahead with best_match ordering to the query service', async () => {
    proxyRequest.mockResolvedValue(upstream([]));

    await service.searchUsers(req, { name: 'kim', type: 'committee_member', sort: 'best_match' });

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      {
        name: 'kim',
        sort: 'best_match',
        type: 'committee_member',
      },
      undefined,
      undefined,
      undefined
    );
  });

  it('forwards a per-request bearer token override to the query service', async () => {
    proxyRequest.mockResolvedValue(upstream([]));

    await service.searchUsers(req, { name: 'kim', type: 'committee_member', sort: 'best_match' }, { bearerToken: 'real-admin-token' });

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      { name: 'kim', sort: 'best_match', type: 'committee_member' },
      undefined,
      undefined,
      { bearerToken: 'real-admin-token' }
    );
  });

  it('forwards an exact email tag lookup without a sort', async () => {
    proxyRequest.mockResolvedValue(upstream([]));

    await service.searchUsers(req, { tags: 'email:kim.park@partner-corp.example', type: 'committee_member' });

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      {
        tags: 'email:kim.park@partner-corp.example',
        type: 'committee_member',
      },
      undefined,
      undefined,
      undefined
    );
  });

  it('maps committee members without committee attribution and collapses repeated memberships of the same person', async () => {
    proxyRequest.mockResolvedValue(
      upstream([
        member({}),
        member({ uid: 'member:2', committee_uid: 'committee:2', committee_name: 'TOC' }),
        member({ uid: 'member:3', username: '', email: 'pat@partner-corp.example', first_name: 'Pat', last_name: 'Lee', organization: undefined }),
      ])
    );

    const response = await service.searchUsers(req, { name: 'p', type: 'committee_member', sort: 'best_match' });

    expect(response.total).toBe(2);
    expect(response.results[0]).toEqual({
      uid: 'member:1',
      email: 'kim.park@partner-corp.example',
      first_name: 'Kim',
      last_name: 'Park',
      job_title: 'Counsel',
      organization: { name: 'Partner Corp', website: 'https://partner-corp.example' },
      committee: null,
      type: 'committee_member',
      username: 'kim.park',
    });
    expect(response.results[1]).toEqual(expect.objectContaining({ uid: 'member:3', username: null, organization: null }));
  });

  it('returns no company for a member recorded as having none (#7730)', async () => {
    proxyRequest.mockResolvedValue(upstream([member({ organization: { name: 'Individual - No Account' } })]));

    const response = await service.searchUsers(req, { name: 'p', type: 'committee_member', sort: 'best_match' });

    expect(response.results[0].organization).toBeNull();
  });

  it('returns no company for a meeting registrant recorded as having none (#7730)', async () => {
    proxyRequest.mockResolvedValue(upstream([registrant({ org_name: 'Individual - No Account' })]));

    const response = await service.searchUsers(req, { name: 'rosa', type: 'v1_meeting_registrant', sort: 'best_match' });

    expect(response.results[0].organization).toBeNull();
  });

  it('drops committee-member rows that matched only on an indexed alias such as the committee name', async () => {
    proxyRequest.mockResolvedValue(
      upstream([member({}), member({ uid: 'member:2', username: 'gov.chair', email: 'gc@partner-corp.example', first_name: 'Governor', last_name: 'Chair' })])
    );

    const byCommittee = await service.searchUsers(req, { name: 'Governing Board', type: 'committee_member', sort: 'best_match' });
    expect(byCommittee).toEqual({ results: [], total: 0 });

    const byPerson = await service.searchUsers(req, { name: 'gover', type: 'committee_member', sort: 'best_match' });
    expect(byPerson.results.map((r) => r.uid)).toEqual(['member:2']);
  });

  it('does not let a committee-name query pass members whose email domain shares the name', async () => {
    proxyRequest.mockResolvedValue(upstream([member({})]));

    const response = await service.searchUsers(req, { name: 'partner', type: 'committee_member', sort: 'best_match' });

    expect(response).toEqual({ results: [], total: 0 });
  });

  it('does not filter exact email tag lookups', async () => {
    proxyRequest.mockResolvedValue(upstream([member({})]));

    const response = await service.searchUsers(req, { tags: 'email:kim.park@partner-corp.example', type: 'committee_member' });

    expect(response.total).toBe(1);
  });

  it('maps meeting registrants and forwards the v1_meeting_registrant type verbatim', async () => {
    proxyRequest.mockResolvedValue(
      upstream([
        registrant({}),
        registrant({ uid: 'registrant:2', username: 'amy.s', email: 'amy.s@vendor-corp.example', first_name: 'Amy', last_name: 'Santiago', org_name: null }),
      ])
    );

    const response = await service.searchUsers(req, { name: 'rosa', type: 'v1_meeting_registrant', sort: 'best_match' });

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      {
        name: 'rosa',
        sort: 'best_match',
        type: 'v1_meeting_registrant',
      },
      undefined,
      undefined,
      undefined
    );
    expect(response.results[0]).toEqual({
      uid: 'registrant:1',
      email: 'rosa.diaz@vendor-corp.example',
      first_name: 'Rosa',
      last_name: 'Diaz',
      job_title: 'Engineer',
      organization: { name: 'Vendor Corp', website: null },
      committee: null,
      type: 'v1_meeting_registrant',
      username: 'rosa.diaz',
    });
    expect(response.results[1]).toEqual(expect.objectContaining({ uid: 'registrant:2', organization: null, committee: null, type: 'v1_meeting_registrant' }));
  });
});
