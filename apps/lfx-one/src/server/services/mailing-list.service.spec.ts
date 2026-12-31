// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { QUERY_SERVICE_MAX_PAGE_SIZE, QUERY_SERVICE_MAX_PAGES } from '@lfx-one/shared/constants';
import { MailingListAudienceAccess, MailingListMemberDeliveryMode, MailingListMemberModStatus, MailingListMemberType } from '@lfx-one/shared/enums';
import type { GroupsIOMailingList, GroupsIOMemberResponse, GroupsIOService, MailingListMember } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  checkSingleAccessStrict,
  addAccessToResource,
  addAccessToResources,
  proxyRequest,
  proxyRequestWithResponse,
  getEffectiveEmail,
  getUsernameFromAuth,
  getProjectById,
  enrichWithProjectData,
  generateM2MToken,
} = vi.hoisted(() => ({
  checkSingleAccessStrict: vi.fn(),
  addAccessToResource: vi.fn(async (_req: unknown, resource: unknown) => resource),
  addAccessToResources: vi.fn(async (_req: unknown, resources: unknown) => resources),
  proxyRequest: vi.fn(),
  proxyRequestWithResponse: vi.fn(),
  getEffectiveEmail: vi.fn(),
  // A bare test request has no session, so the real helper answers null too.
  getUsernameFromAuth: vi.fn(async () => null as string | null),
  getProjectById: vi.fn(),
  enrichWithProjectData: vi.fn<(req: unknown, items: unknown, options?: unknown, onBatchFailure?: () => void) => Promise<unknown>>(
    async (_req, items) => items
  ),
  generateM2MToken: vi.fn(),
}));

vi.mock('./access-check.service', () => ({
  AccessCheckService: class {
    public checkSingleAccessStrict = checkSingleAccessStrict;
    public addAccessToResource = addAccessToResource;
    public addAccessToResources = addAccessToResources;
  },
}));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
    public proxyRequestWithResponse = proxyRequestWithResponse;
  },
}));
vi.mock('./project.service', () => ({
  ProjectService: class {
    public getProjectById = getProjectById;
    public enrichWithProjectData = enrichWithProjectData;
  },
}));
vi.mock('../utils/m2m-token.util', () => ({ generateM2MToken }));
vi.mock('../utils/auth-helper', async () => {
  const actual = await vi.importActual<typeof import('../utils/auth-helper')>('../utils/auth-helper');
  return { ...actual, getEffectiveEmail, getUsernameFromAuth };
});

import { MailingListService } from './mailing-list.service';

const req = { log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } } as unknown as Request;

// Mirrors the upstream single-GET `GroupsioMember` response, which carries `id` but no `uid` or
// `mailing_list_uid`.
const existingMember: GroupsIOMemberResponse = {
  id: 'member-1',
  email: 'self@example.com',
  member_type: MailingListMemberType.DIRECT,
  delivery_mode: MailingListMemberDeliveryMode.NORMAL,
  mod_status: MailingListMemberModStatus.NONE,
  status: 'active',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

// The query-service index document for the same member, tagged with its mailing list.
const indexedMember: MailingListMember = { ...existingMember, uid: 'member-1', mailing_list_uid: 'list-1' };

/**
 * Routes proxied calls for update/delete: the membership lookup (`tags_all` with `member_uid:`)
 * answers from the index (or rejects with `lookupError`), any other query-service call (the delete
 * removal poll) finds nothing, the member GET returns `member`, and PUT/DELETE return `mutation`.
 */
function routeProxy({
  member = existingMember,
  indexed = true,
  lookupError,
  mutation,
}: { member?: GroupsIOMemberResponse; indexed?: boolean; lookupError?: Error; mutation?: unknown } = {}): void {
  proxyRequest.mockImplementation(async (_req: unknown, _svc: unknown, path: string, method: string, params?: Record<string, unknown>) => {
    if (path === '/query/resources') {
      const tagsAll = params?.['tags_all'];
      if (Array.isArray(tagsAll) && tagsAll.some((tag) => String(tag).startsWith('member_uid:'))) {
        if (lookupError) {
          throw lookupError;
        }
        return { resources: indexed ? [{ data: indexedMember }] : [] };
      }
      return { resources: [] };
    }
    if (method === 'GET') {
      return member;
    }
    return mutation;
  });
}

function proxiedMethods(): string[] {
  return proxyRequest.mock.calls.map(([, , , method]) => method as string);
}

describe('MailingListService member authorization', () => {
  let service: MailingListService;

  beforeEach(() => {
    checkSingleAccessStrict.mockReset();
    addAccessToResource.mockReset().mockImplementation(async (_req: unknown, resource: unknown) => resource);
    addAccessToResources.mockReset().mockImplementation(async (_req: unknown, resources: unknown) => resources);
    proxyRequest.mockReset();
    getEffectiveEmail.mockReset();
    service = new MailingListService();
  });

  describe('getMembers completeness', () => {
    it('returns a complete roster across pages without per-member access checks', async () => {
      proxyRequest
        .mockResolvedValueOnce({ resources: [{ type: 'groupsio_member', id: 'groupsio_member:member-1', data: indexedMember }], page_token: 'next' })
        .mockResolvedValueOnce({ resources: [] });

      await expect(service.getMembers(req, 'list-1', { page_size: 1, page_token: 'ignored' })).resolves.toEqual([indexedMember]);
      expect(proxyRequest.mock.calls[0][4]).toEqual({ type: 'groupsio_member', tags: 'mailing_list_uid:list-1', page_size: QUERY_SERVICE_MAX_PAGE_SIZE });
      expect(proxyRequest.mock.calls[1][4]).toEqual({
        type: 'groupsio_member',
        tags: 'mailing_list_uid:list-1',
        page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
        page_token: 'next',
      });
      expect(addAccessToResources).not.toHaveBeenCalled();
      expect(addAccessToResource).not.toHaveBeenCalled();
      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
    });

    it('makes no access checks however large the roster is (#6420)', async () => {
      const roster: MailingListMember[] = Array.from({ length: 250 }, (_, i) => ({
        ...indexedMember,
        uid: `member-${i}`,
        id: `member-${i}`,
        email: `member-${i}@example.com`,
      }));
      const page = (start: number, end: number, pageToken?: string) => ({
        resources: roster.slice(start, end).map((member) => ({ type: 'groupsio_member', id: `groupsio_member:${member.uid}`, data: member })),
        ...(pageToken && { page_token: pageToken }),
      });
      proxyRequest
        .mockResolvedValueOnce(page(0, 100, 'page-2'))
        .mockResolvedValueOnce(page(100, 200, 'page-3'))
        .mockResolvedValueOnce(page(200, 250));

      await expect(service.getMembers(req, 'list-1')).resolves.toEqual(roster);
      expect(proxyRequest).toHaveBeenCalledTimes(3);
      expect(addAccessToResources).not.toHaveBeenCalled();
      expect(addAccessToResource).not.toHaveBeenCalled();
      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
    });

    it('rejects a repeated token instead of returning a partial roster', async () => {
      proxyRequest.mockResolvedValue({
        resources: [{ type: 'groupsio_member', id: 'groupsio_member:member-1', data: indexedMember }],
        page_token: 'repeated',
      });

      await expect(service.getMembers(req, 'list-1')).rejects.toMatchObject({ code: 'QUERY_SERVICE_PAGINATION_LIMIT', statusCode: 502 });
      expect(proxyRequest).toHaveBeenCalledTimes(2);
      expect(addAccessToResources).not.toHaveBeenCalled();
    });

    it('rejects a continuing roster at the page cap instead of reporting a complete list', async () => {
      let page = 0;
      proxyRequest.mockImplementation(async () => ({
        resources: [{ type: 'groupsio_member', id: 'groupsio_member:member-1', data: indexedMember }],
        page_token: `page-${++page}`,
      }));

      await expect(service.getMembers(req, 'list-1')).rejects.toMatchObject({ code: 'QUERY_SERVICE_PAGINATION_LIMIT', statusCode: 502 });
      expect(proxyRequest).toHaveBeenCalledTimes(QUERY_SERVICE_MAX_PAGES);
      expect(addAccessToResources).not.toHaveBeenCalled();
    });

    it('propagates a later-page error rather than returning a successful prefix', async () => {
      const failure = Object.assign(new Error('page failed'), { statusCode: 400 });
      proxyRequest
        .mockResolvedValueOnce({ resources: [{ type: 'groupsio_member', id: 'groupsio_member:member-1', data: indexedMember }], page_token: 'next' })
        .mockRejectedValueOnce(failure);

      await expect(service.getMembers(req, 'list-1')).rejects.toBe(failure);
      expect(addAccessToResources).not.toHaveBeenCalled();
    });
  });

  describe('createMember', () => {
    it('rejects a non-string email', async () => {
      await expect(service.createMember(req, 'list-1', { email: 1 as unknown as string })).rejects.toMatchObject({
        statusCode: 400,
      });
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('rejects a blank email', async () => {
      await expect(service.createMember(req, 'list-1', { email: '   ' })).rejects.toMatchObject({ statusCode: 400 });
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('allows a self-service caller to add themselves as a plain direct subscriber to a public list', async () => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      proxyRequest.mockImplementation(async (_req: unknown, _svc: unknown, path: string, method: string) => {
        if (method === 'GET') {
          return { resources: [{ data: { uid: 'list-1', audience_access: MailingListAudienceAccess.PUBLIC } }] };
        }
        expect(path).toBe('/groupsio/mailing-lists/list-1/members');
        return { ...existingMember, uid: 'new-member' };
      });

      await service.createMember(req, 'list-1', { email: 'self@example.com' });

      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
    });

    it('gives no self-service path while impersonating', async () => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      checkSingleAccessStrict.mockResolvedValue(false);
      const impersonatingReq = {
        ...req,
        appSession: { impersonationToken: 'target-token', impersonationUser: { sub: 'auth0|target' }, impersonationExpiresAt: Date.now() + 60_000 },
      } as unknown as Request;

      await expect(service.createMember(impersonatingReq, 'list-1', { email: 'self@example.com' })).rejects.toMatchObject({ statusCode: 403 });
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('rejects a self-service caller joining a non-public list without writer access', async () => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      checkSingleAccessStrict.mockResolvedValue(false);
      proxyRequest.mockResolvedValue({ resources: [{ data: { uid: 'list-1', audience_access: MailingListAudienceAccess.APPROVAL_REQUIRED } }] });

      await expect(service.createMember(req, 'list-1', { email: 'self@example.com' })).rejects.toMatchObject({ statusCode: 403 });
    });

    it('rejects a self-service caller attempting to add themselves with an escalated mod_status', async () => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      checkSingleAccessStrict.mockResolvedValue(false);

      await expect(service.createMember(req, 'list-1', { email: 'self@example.com', mod_status: MailingListMemberModStatus.OWNER })).rejects.toMatchObject({
        statusCode: 403,
      });
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('rejects adding a different email without writer access', async () => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      checkSingleAccessStrict.mockResolvedValue(false);

      await expect(service.createMember(req, 'list-1', { email: 'other@example.com' })).rejects.toMatchObject({ statusCode: 403 });
    });

    it('allows a writer to add any member regardless of payload', async () => {
      getEffectiveEmail.mockReturnValue('writer@example.com');
      checkSingleAccessStrict.mockResolvedValue(true);
      proxyRequest.mockResolvedValue({ ...existingMember, uid: 'new-member' });

      await expect(service.createMember(req, 'list-1', { email: 'other@example.com', mod_status: MailingListMemberModStatus.OWNER })).resolves.toBeDefined();
    });

    it('returns the created member after a single list-level writer check', async () => {
      const created = { ...existingMember, id: 'new-member', email: 'other@example.com' };
      getEffectiveEmail.mockReturnValue('writer@example.com');
      checkSingleAccessStrict.mockResolvedValue(true);
      proxyRequest.mockResolvedValue(created);

      await expect(service.createMember(req, 'list-1', { email: 'other@example.com' })).resolves.toEqual(created);
      expect(checkSingleAccessStrict).toHaveBeenCalledTimes(1);
      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'groupsio_mailing_list', id: 'list-1', access: 'writer' });
      expect(addAccessToResource).not.toHaveBeenCalled();
    });
  });

  describe('getMemberById', () => {
    it('returns the upstream member without an access check', async () => {
      proxyRequest.mockResolvedValue(existingMember);

      await expect(service.getMemberById(req, 'list-1', 'member-1')).resolves.toEqual(existingMember);
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/groupsio/mailing-lists/list-1/members/member-1', 'GET');
      expect(addAccessToResource).not.toHaveBeenCalled();
      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
    });
  });

  describe('getMemberById ETag', () => {
    it('reads the ETag only when asked, and hands it to the caller', async () => {
      proxyRequestWithResponse.mockResolvedValue({ data: existingMember, status: 200, statusText: 'OK', headers: { etag: '0' } });
      const onEtag = vi.fn();

      await expect(service.getMemberById(req, 'list-1', 'member-1', { onEtag })).resolves.toEqual(existingMember);

      expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/groupsio/mailing-lists/list-1/members/member-1', 'GET');
      expect(onEtag).toHaveBeenCalledWith('0');
    });

    it('does not call back when upstream sent no ETag', async () => {
      proxyRequestWithResponse.mockResolvedValue({ data: existingMember, status: 200, statusText: 'OK', headers: {} });
      const onEtag = vi.fn();

      await service.getMemberById(req, 'list-1', 'member-1', { onEtag });

      expect(onEtag).not.toHaveBeenCalled();
    });
  });

  describe('updateMember If-Match', () => {
    const putCall = () => proxyRequest.mock.calls.find((call) => call[3] === 'PUT');

    it.each([
      ['0', { 'If-Match': '0' }],
      ['  7 ', { 'If-Match': '7' }],
      ['W/"abc"', undefined],
      ['   ', undefined],
      [undefined, undefined],
    ])('sends %j as %j', async (ifMatch, expected) => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      routeProxy({ mutation: existingMember });

      await service.updateMember(req, 'list-1', 'member-1', { name: 'N' }, ifMatch as string | undefined);

      expect(putCall()?.[6]).toEqual(expected);
    });
  });

  describe('updateMember', () => {
    it('allows a self-service caller to update their own already-plain record without escalation', async () => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      routeProxy({ mutation: { ...existingMember, name: 'Updated Name' } });

      await expect(service.updateMember(req, 'list-1', 'member-1', { name: 'Updated Name' })).resolves.toBeDefined();
      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
    });

    it('rejects a self-service caller attempting to escalate their own mod_status', async () => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      checkSingleAccessStrict.mockResolvedValue(false);
      routeProxy();

      await expect(service.updateMember(req, 'list-1', 'member-1', { mod_status: MailingListMemberModStatus.MODERATOR })).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it('rejects a self-service caller updating a record that is already privileged', async () => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      checkSingleAccessStrict.mockResolvedValue(false);
      routeProxy({ member: { ...existingMember, mod_status: MailingListMemberModStatus.MODERATOR } });

      await expect(service.updateMember(req, 'list-1', 'member-1', { name: 'New Name' })).rejects.toMatchObject({ statusCode: 403 });
    });

    it('rejects a confused-deputy update where the member belongs to a different mailing list', async () => {
      getEffectiveEmail.mockReturnValue('writer@example.com');
      checkSingleAccessStrict.mockResolvedValue(true);
      routeProxy({ indexed: false });

      await expect(service.updateMember(req, 'list-1', 'member-1', { name: 'New Name' })).rejects.toMatchObject({ statusCode: 404 });
      expect(proxiedMethods()).not.toContain('PUT');
    });

    it('fails closed without updating when the membership lookup errors', async () => {
      getEffectiveEmail.mockReturnValue('writer@example.com');
      checkSingleAccessStrict.mockResolvedValue(true);
      const lookupError = new Error('query service unavailable');
      routeProxy({ lookupError });

      await expect(service.updateMember(req, 'list-1', 'member-1', { name: 'New Name' })).rejects.toBe(lookupError);
      expect(proxiedMethods()).not.toContain('PUT');
    });

    it('allows a writer to update any member including mod_status', async () => {
      getEffectiveEmail.mockReturnValue('writer@example.com');
      checkSingleAccessStrict.mockResolvedValue(true);
      routeProxy({ mutation: { ...existingMember, mod_status: MailingListMemberModStatus.MODERATOR } });

      await expect(service.updateMember(req, 'list-1', 'member-1', { mod_status: MailingListMemberModStatus.MODERATOR })).resolves.toBeDefined();
    });

    it('updates a member when the upstream GET carries no mailing_list_uid', async () => {
      getEffectiveEmail.mockReturnValue('writer@example.com');
      checkSingleAccessStrict.mockResolvedValue(true);
      routeProxy({ mutation: { ...existingMember, mod_status: MailingListMemberModStatus.MODERATOR } });
      expect(existingMember).not.toHaveProperty('mailing_list_uid');

      await expect(service.updateMember(req, 'list-1', 'member-1', { mod_status: MailingListMemberModStatus.MODERATOR })).resolves.toBeDefined();
      expect(proxyRequest).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        '/groupsio/mailing-lists/list-1/members/member-1',
        'PUT',
        undefined,
        expect.objectContaining({ mod_status: MailingListMemberModStatus.MODERATOR }),
        undefined
      );
    });

    it('scopes the membership lookup to the member and mailing list', async () => {
      getEffectiveEmail.mockReturnValue('writer@example.com');
      checkSingleAccessStrict.mockResolvedValue(true);
      routeProxy({ mutation: existingMember });

      await service.updateMember(req, 'list-1', 'member-1', { name: 'New Name' });

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'groupsio_member',
        tags_all: ['member_uid:member-1', 'mailing_list_uid:list-1'],
      });
    });
  });

  describe('deleteMember', () => {
    it('allows a self-service caller to remove their own membership', async () => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      routeProxy();

      await expect(service.deleteMember(req, 'list-1', 'member-1')).resolves.toBeUndefined();
      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
      expect(proxiedMethods()).toContain('DELETE');
    });

    it('rejects a caller deleting someone else without writer access', async () => {
      getEffectiveEmail.mockReturnValue('self@example.com');
      checkSingleAccessStrict.mockResolvedValue(false);
      routeProxy({ member: { ...existingMember, email: 'other@example.com' } });

      await expect(service.deleteMember(req, 'list-1', 'member-1')).rejects.toMatchObject({ statusCode: 403 });
    });

    it('rejects a confused-deputy delete where the member belongs to a different mailing list', async () => {
      getEffectiveEmail.mockReturnValue('writer@example.com');
      checkSingleAccessStrict.mockResolvedValue(true);
      routeProxy({ indexed: false });

      await expect(service.deleteMember(req, 'list-1', 'member-1')).rejects.toMatchObject({ statusCode: 404 });
      expect(proxiedMethods()).not.toContain('DELETE');
    });

    it('fails closed without deleting when the membership lookup errors', async () => {
      getEffectiveEmail.mockReturnValue('writer@example.com');
      checkSingleAccessStrict.mockResolvedValue(true);
      const lookupError = new Error('query service unavailable');
      routeProxy({ lookupError });

      await expect(service.deleteMember(req, 'list-1', 'member-1')).rejects.toBe(lookupError);
      expect(proxiedMethods()).not.toContain('DELETE');
    });
  });
});

describe('MailingListService mailing list documents', () => {
  const LIST_UID = '11111111-1111-4111-8111-111111111111';
  const ARTIFACT_UID = '22222222-2222-4222-8222-222222222222';
  let service: MailingListService;

  beforeEach(() => {
    checkSingleAccessStrict.mockReset();
    proxyRequest.mockReset();
    service = new MailingListService();
  });

  describe('updateArtifactName', () => {
    it('renames through the mailing list artifact route when the caller is a writer', async () => {
      checkSingleAccessStrict.mockResolvedValue(true);
      proxyRequest.mockResolvedValue({ artifact_id: ARTIFACT_UID, name: 'Q3 roadmap' });

      const result = await service.updateArtifactName(req, LIST_UID, ARTIFACT_UID, { name: 'Q3 roadmap' });

      expect(result).toEqual({ artifact_id: ARTIFACT_UID, name: 'Q3 roadmap' });
      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'groupsio_mailing_list', id: LIST_UID, access: 'writer' });
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/groupsio/mailing-lists/${LIST_UID}/artifacts/${ARTIFACT_UID}`, 'PUT', undefined, {
        name: 'Q3 roadmap',
      });
    });

    it('refuses a caller who is not a writer, without calling upstream', async () => {
      checkSingleAccessStrict.mockResolvedValue(false);

      await expect(service.updateArtifactName(req, LIST_UID, ARTIFACT_UID, { name: 'x' })).rejects.toMatchObject({ statusCode: 403 });
      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('deleteArtifact', () => {
    it('deletes through the mailing list artifact route when the caller is a writer', async () => {
      checkSingleAccessStrict.mockResolvedValue(true);
      proxyRequest.mockResolvedValue(undefined);

      await expect(service.deleteArtifact(req, LIST_UID, ARTIFACT_UID)).resolves.toBeUndefined();

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/groupsio/mailing-lists/${LIST_UID}/artifacts/${ARTIFACT_UID}`, 'DELETE');
    });

    it('refuses a caller who is not a writer, without calling upstream', async () => {
      checkSingleAccessStrict.mockResolvedValue(false);

      await expect(service.deleteArtifact(req, LIST_UID, ARTIFACT_UID)).rejects.toMatchObject({ statusCode: 403 });
      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });
});

describe('MailingListService.updateMailingList index wait', () => {
  const service = new MailingListService();

  beforeEach(() => {
    proxyRequest.mockReset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function routeUpdate(indexedCommittees: { uid: string }[][]): void {
    let queryCalls = 0;
    proxyRequest.mockImplementation(async (_req: unknown, _svc: unknown, path: string) => {
      if (path === '/query/resources') {
        const committees = indexedCommittees[Math.min(queryCalls++, indexedCommittees.length - 1)];
        return { resources: [{ data: { uid: 'list-1', committees } }] };
      }
      return { uid: 'list-1', committees: [] };
    });
  }

  it('waits until the linked group is visible in the index before returning', async () => {
    routeUpdate([[], [], [{ uid: 'committee-1' }]]);

    const pending = service.updateMailingList(req, 'list-1', { committee_uid: 'committee-1' });
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await pending;

    expect(result.committees).toEqual([{ uid: 'committee-1' }]);
    expect(proxyRequest.mock.calls.filter((call) => call[2] === '/query/resources')).toHaveLength(3);
  });

  it('does not wait on a specific group when unlinking', async () => {
    routeUpdate([[]]);

    const result = await service.updateMailingList(req, 'list-1', { committee_uid: null });

    expect(result.uid).toBe('list-1');
    expect(proxyRequest.mock.calls.filter((call) => call[2] === '/query/resources')).toHaveLength(1);
  });

  it('sends an empty committee_uid upstream when the caller sends null, so the group is unlinked', async () => {
    routeUpdate([[]]);

    await service.updateMailingList(req, 'list-1', { committee_uid: null, description: 'Kept' });

    const put = proxyRequest.mock.calls.find((call) => call[3] === 'PUT');
    expect(put?.[5]).toEqual({ committee_uid: '', description: 'Kept' });
  });

  it('leaves committee_uid out of the upstream body when the caller omits it, so the linked group is kept', async () => {
    routeUpdate([[]]);

    await service.updateMailingList(req, 'list-1', { description: 'Kept' });

    const put = proxyRequest.mock.calls.find((call) => call[3] === 'PUT');
    expect(put?.[5]).toEqual({ description: 'Kept' });
    expect(put?.[5]).not.toHaveProperty('committee_uid');
  });

  it('forwards a committee_uid the caller sends as it is', async () => {
    routeUpdate([[{ uid: 'committee-1' }]]);

    await service.updateMailingList(req, 'list-1', { committee_uid: 'committee-1' });

    const put = proxyRequest.mock.calls.find((call) => call[3] === 'PUT');
    expect(put?.[5]).toEqual({ committee_uid: 'committee-1' });
  });
});

describe('MailingListService mailing list ETag', () => {
  const service = new MailingListService();
  const indexed = { uid: 'list-1', project_uid: '', service_uid: '', committees: [] };

  beforeEach(() => {
    proxyRequest.mockReset();
    proxyRequestWithResponse.mockReset();
    proxyRequest.mockImplementation(async (_req: unknown, _svc: unknown, path: string) =>
      path === '/query/resources' ? { resources: [{ data: indexed }] } : {}
    );
  });

  it('makes no extra upstream read unless the caller asks for the ETag', async () => {
    await service.getMailingListById(req, 'list-1');

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  it('reads the ETag from the source record, not the index, when asked', async () => {
    proxyRequestWithResponse.mockResolvedValue({ data: {}, status: 200, statusText: 'OK', headers: { etag: '0' } });
    const onEtag = vi.fn();

    await service.getMailingListById(req, 'list-1', { onEtag });

    expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/groupsio/mailing-lists/list-1', 'GET');
    expect(onEtag).toHaveBeenCalledWith('0');
  });

  it('still returns the list, without an ETag, when the ETag read fails', async () => {
    proxyRequestWithResponse.mockRejectedValue(new Error('upstream down'));
    const onEtag = vi.fn();

    await expect(service.getMailingListById(req, 'list-1', { onEtag })).resolves.toMatchObject({ uid: 'list-1' });

    expect(onEtag).not.toHaveBeenCalled();
  });

  it.each([
    ['0', { 'If-Match': '0' }],
    ['W/"abc"', undefined],
    [undefined, undefined],
  ])('sends If-Match %j on the update as %j', async (ifMatch, expected) => {
    await service.updateMailingList(req, 'list-1', { description: 'D' }, ifMatch as string | undefined);

    const put = proxyRequest.mock.calls.find((call) => call[3] === 'PUT');
    expect(put?.[6]).toEqual(expected);
  });
});

describe('MailingListService.getInheritedServices', () => {
  const parentService = {
    uid: 'svc-parent',
    type: 'primary',
    domain: 'lists.parent.example',
    prefix: '',
    project_slug: 'parent',
    project_uid: 'project-parent',
    project_name: 'Parent',
    group_name: 'main',
    status: 'active',
    public: false,
    url: 'https://lists.parent.example/g/main',
    global_owners: ['owner@example.com'],
    writers: [{ username: 'someone' }],
    writer: true,
  };

  const queryResponse = (services: unknown[]) => ({ resources: services.map((data) => ({ data })) });

  beforeEach(() => {
    vi.clearAllMocks();
    getProjectById.mockResolvedValue({ uid: 'project-child', parent_uid: 'project-parent' });
    generateM2MToken.mockResolvedValue('m2m-token');
  });

  it('returns no services and makes no query when the project has no parent', async () => {
    getProjectById.mockResolvedValue({ uid: 'project-child', parent_uid: '' });

    const result = await new MailingListService().getInheritedServices(req, 'project-child');

    expect(result).toEqual([]);
    expect(proxyRequest).not.toHaveBeenCalled();
    expect(generateM2MToken).not.toHaveBeenCalled();
  });

  it('uses the user token and never an M2M token when the parent service is already visible to the user', async () => {
    proxyRequest.mockResolvedValue(queryResponse([parentService]));

    const result = await new MailingListService().getInheritedServices(req, 'project-child');

    expect(result).toHaveLength(1);
    expect(checkSingleAccessStrict).not.toHaveBeenCalled();
    expect(generateM2MToken).not.toHaveBeenCalled();
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    expect(proxyRequest.mock.calls[0][4]).toMatchObject({ type: 'groupsio_service', tags: 'project_uid:project-parent' });
  });

  it('falls back to an M2M-scoped lookup for a writer on the child project', async () => {
    proxyRequest.mockResolvedValueOnce(queryResponse([])).mockResolvedValueOnce(queryResponse([parentService]));
    checkSingleAccessStrict.mockResolvedValue(true);

    const result = await new MailingListService().getInheritedServices(req, 'project-child');

    expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'project', id: 'project-child', access: 'writer_guard' });
    expect(proxyRequest).toHaveBeenCalledTimes(2);
    expect(proxyRequest.mock.calls[0][7]).toBeUndefined();
    expect(proxyRequest.mock.calls[1][7]).toEqual({ bearerToken: 'm2m-token' });
    expect(result).toHaveLength(1);
    expect(result[0].uid).toBe('svc-parent');
  });

  it('returns only identity fields for a privately resolved service', async () => {
    proxyRequest.mockResolvedValueOnce(queryResponse([])).mockResolvedValueOnce(queryResponse([parentService]));
    checkSingleAccessStrict.mockResolvedValue(true);

    const [service] = await new MailingListService().getInheritedServices(req, 'project-child');

    expect(service).not.toHaveProperty('global_owners');
    expect(service).not.toHaveProperty('writers');
    expect(service).not.toHaveProperty('writer');
    expect(service).toMatchObject({ uid: 'svc-parent', domain: 'lists.parent.example', type: 'primary' });
  });

  it('does not resolve the parent service with an M2M token for a user who cannot write to the child project', async () => {
    proxyRequest.mockResolvedValue(queryResponse([]));
    checkSingleAccessStrict.mockResolvedValue(false);

    const result = await new MailingListService().getInheritedServices(req, 'project-child');

    expect(result).toEqual([]);
    expect(generateM2MToken).not.toHaveBeenCalled();
    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });

  it('propagates an access-check failure instead of reporting a false denial', async () => {
    proxyRequest.mockResolvedValue(queryResponse([]));
    checkSingleAccessStrict.mockRejectedValue(new Error('fga unavailable'));

    await expect(new MailingListService().getInheritedServices(req, 'project-child')).rejects.toThrow('fga unavailable');
    expect(generateM2MToken).not.toHaveBeenCalled();
  });
});

describe('MailingListService.getMyMailingLists batching (#6982)', () => {
  const memberFor = (i: number, overrides: Partial<MailingListMember> = {}): MailingListMember => ({
    ...indexedMember,
    uid: `member-${i}`,
    mailing_list_uid: `list-${i}`,
    ...overrides,
  });
  const listFor = (i: number): GroupsIOMailingList =>
    ({
      uid: `list-${i}`,
      group_name: `group-${i}`,
      public: true,
      project_uid: 'project-1',
      service_uid: `svc-${i % 2}`,
      committees: [{ uid: 'committee-1' }],
    }) as unknown as GroupsIOMailingList;
  const serviceFor = (uid: string): GroupsIOService => ({ uid, url: `https://lists.example.com/g/${uid}` }) as unknown as GroupsIOService;
  const resourcesOf = (items: unknown[]) => ({ resources: items.map((data) => ({ data })) });
  const tagsOf = (params?: Record<string, unknown>): string[] => (params?.['tags'] as string[]) ?? [];

  /**
   * Routes `/query/resources` by `type`, answering each batched tag query with the matching
   * documents, so the tests see exactly what the service asks for.
   */
  function routeQueries({
    members,
    missingLists = new Set<string>(),
    listError,
    serviceError,
    committeeError,
  }: {
    members: MailingListMember[];
    missingLists?: Set<string>;
    listError?: Error;
    serviceError?: Error;
    committeeError?: Error;
  }): void {
    proxyRequest.mockImplementation(async (_req: unknown, _svc: unknown, _path: string, _method: string, params?: Record<string, unknown>) => {
      switch (params?.['type']) {
        case 'groupsio_member':
          return resourcesOf(members);
        case 'groupsio_mailing_list': {
          if (listError) throw listError;
          const uids = tagsOf(params).map((tag) => tag.replace('groupsio_mailing_list_uid:', ''));
          return resourcesOf(uids.filter((uid) => !missingLists.has(uid)).map((uid) => listFor(Number(uid.replace('list-', '')))));
        }
        case 'groupsio_service':
          if (serviceError) throw serviceError;
          return resourcesOf(tagsOf(params).map((tag) => serviceFor(tag.replace('service_uid:', ''))));
        case 'committee':
          if (committeeError) throw committeeError;
          return resourcesOf([{ uid: 'committee-1', name: 'Technical Steering Committee' }]);
        default:
          return resourcesOf([]);
      }
    });
  }

  const callsOfType = (type: string) => proxyRequest.mock.calls.filter((call) => (call[4] as Record<string, unknown> | undefined)?.['type'] === type);

  let service: MailingListService;

  beforeEach(() => {
    proxyRequest.mockReset();
    generateM2MToken.mockClear();
    getEffectiveEmail.mockReset().mockReturnValue('self@example.com');
    getUsernameFromAuth.mockReset().mockResolvedValue('auth0|self');
    enrichWithProjectData
      .mockReset()
      .mockImplementation(async (_req: unknown, items: unknown) => (items as GroupsIOMailingList[]).map((item) => ({ ...item, project_name: 'Project One' })));
    addAccessToResources.mockReset().mockImplementation(async (_req: unknown, resources: unknown) => resources);
    vi.mocked(req.log.warn).mockClear();
    service = new MailingListService();
  });

  afterEach(() => {
    getUsernameFromAuth.mockReset().mockResolvedValue(null);
    enrichWithProjectData.mockReset().mockImplementation(async (_req: unknown, items: unknown) => items);
  });

  it('loads 100 memberships with one member, list, service and committee search each (AC-1)', async () => {
    routeQueries({ members: Array.from({ length: 100 }, (_, i) => memberFor(i)) });

    const { mailingLists: result, enrichmentFailed } = await service.getMyMailingLists(req);

    expect(enrichmentFailed).toBe(false);
    expect(result).toHaveLength(100);
    expect(proxyRequest).toHaveBeenCalledTimes(4);
    expect(generateM2MToken).not.toHaveBeenCalled();
    for (const call of proxyRequest.mock.calls) {
      expect(call[0]).toBe(req);
      expect(call[7]).toBeUndefined();
    }
    expect(callsOfType('groupsio_member')).toHaveLength(1);
    expect(callsOfType('groupsio_member')[0][4]).toEqual({
      type: 'groupsio_member',
      tags: ['email:self@example.com', 'username:self'],
      page_size: String(QUERY_SERVICE_MAX_PAGE_SIZE),
    });
    expect(callsOfType('groupsio_mailing_list')).toHaveLength(1);
    expect(tagsOf(callsOfType('groupsio_mailing_list')[0][4])).toHaveLength(100);
    expect(callsOfType('groupsio_mailing_list')[0][4]).toMatchObject({ page_size: '101' });
    expect(callsOfType('groupsio_service')).toHaveLength(1);
    expect(callsOfType('groupsio_service')[0][4]).toEqual({ type: 'groupsio_service', tags: ['service_uid:svc-0', 'service_uid:svc-1'], page_size: '3' });
    expect(callsOfType('committee')).toHaveLength(1);
    expect(enrichWithProjectData).toHaveBeenCalledTimes(1);
  });

  it('splits 150 lists into batches of 100 and 50', async () => {
    routeQueries({ members: Array.from({ length: 150 }, (_, i) => memberFor(i)) });

    const { mailingLists: result } = await service.getMyMailingLists(req);

    const listCalls = callsOfType('groupsio_mailing_list');
    expect(result).toHaveLength(150);
    expect(listCalls.map((call) => tagsOf(call[4]).length)).toEqual([100, 50]);
    expect(listCalls.map((call) => (call[4] as Record<string, unknown>)['page_size'])).toEqual(['101', '51']);
    expect(tagsOf(listCalls[1][4])[0]).toBe('groupsio_mailing_list_uid:list-100');
  });

  it('maps membership fields, service, committee names and project name onto each row (AC-2)', async () => {
    routeQueries({
      members: [
        memberFor(0, { delivery_mode: undefined, mod_status: undefined } as unknown as Partial<MailingListMember>),
        memberFor(1, { delivery_mode: MailingListMemberDeliveryMode.DIGEST, mod_status: MailingListMemberModStatus.MODERATOR }),
      ],
    });

    const {
      mailingLists: [first, second],
    } = await service.getMyMailingLists(req);

    expect(first).toMatchObject({
      uid: 'list-0',
      group_name: 'group-0',
      my_delivery_mode: MailingListMemberDeliveryMode.NORMAL,
      my_mod_status: MailingListMemberModStatus.NONE,
      my_member_uid: 'member-0',
      service: { uid: 'svc-0', url: 'https://lists.example.com/g/svc-0' },
      committees: [{ uid: 'committee-1', name: 'Technical Steering Committee' }],
      project_name: 'Project One',
    });
    expect(second).toMatchObject({
      uid: 'list-1',
      my_delivery_mode: MailingListMemberDeliveryMode.DIGEST,
      my_mod_status: MailingListMemberModStatus.MODERATOR,
      my_member_uid: 'member-1',
      service: { uid: 'svc-1' },
    });
  });

  it('returns a membership document repeated in the search results once', async () => {
    routeQueries({ members: [memberFor(0), memberFor(0)] });

    const { mailingLists: result } = await service.getMyMailingLists(req);

    expect(result.map((row) => row.uid)).toEqual(['list-0']);
    expect(tagsOf(callsOfType('groupsio_mailing_list')[0][4])).toEqual(['groupsio_mailing_list_uid:list-0']);
  });

  it.each([false, true])('prefers the username membership regardless of email-match order (email first: %s)', async (emailFirst) => {
    const emailMatch = memberFor(0, { username: undefined, delivery_mode: MailingListMemberDeliveryMode.NORMAL });
    const usernameMatch = memberFor(1, {
      email: 'alias@example.com',
      username: 'self',
      mailing_list_uid: emailMatch.mailing_list_uid,
      delivery_mode: MailingListMemberDeliveryMode.DIGEST,
    });
    routeQueries({ members: emailFirst ? [emailMatch, usernameMatch] : [usernameMatch, emailMatch] });

    const { mailingLists } = await service.getMyMailingLists(req);

    expect(mailingLists).toHaveLength(1);
    expect(mailingLists[0]).toMatchObject({ my_member_uid: usernameMatch.uid, my_delivery_mode: MailingListMemberDeliveryMode.DIGEST });
    expect(callsOfType('groupsio_member')).toHaveLength(1);
  });

  it('makes no search for a user with no email or username', async () => {
    getEffectiveEmail.mockReturnValue(null);
    getUsernameFromAuth.mockResolvedValue(null);

    await expect(service.getMyMailingLists(req)).resolves.toEqual({ mailingLists: [], enrichmentFailed: false });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('searches by email alone when the user has no username', async () => {
    getUsernameFromAuth.mockResolvedValue(null);
    routeQueries({ members: [] });

    await expect(service.getMyMailingLists(req)).resolves.toEqual({ mailingLists: [], enrichmentFailed: false });
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    expect(tagsOf(callsOfType('groupsio_member')[0][4])).toEqual(['email:self@example.com']);
  });

  it('fails the request when a list batch fails, instead of hiding lists', async () => {
    routeQueries({ members: [memberFor(0), memberFor(1)], listError: new Error('query service down') });

    await expect(service.getMyMailingLists(req)).rejects.toThrow('query service down');
    expect(callsOfType('groupsio_service')).toHaveLength(0);
  });

  it('still returns the lists, without service details, when the service batch fails', async () => {
    routeQueries({ members: [memberFor(0), memberFor(1)], serviceError: new Error('query service down') });

    const { mailingLists: result, enrichmentFailed } = await service.getMyMailingLists(req);
    expect(enrichmentFailed).toBe(true);

    expect(result.map((row) => row.uid)).toEqual(['list-0', 'list-1']);
    expect(result.every((row) => row.service === undefined)).toBe(true);
    expect(req.log.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'enrich_mailing_list_services',
        err: expect.objectContaining({ message: 'query service down' }),
        data: { batch_size: 2 },
      }),
      expect.any(String)
    );
  });

  it('fails the request when a later page of the member search fails, instead of returning partial memberships', async () => {
    proxyRequest.mockImplementation(async (_req: unknown, _svc: unknown, _path: string, _method: string, params?: Record<string, unknown>) => {
      if (params?.['type'] === 'groupsio_member') {
        if (params['page_token']) throw new Error('member page 2 down');
        return { ...resourcesOf([memberFor(0)]), page_token: 'page-2' };
      }
      return resourcesOf([]);
    });

    await expect(service.getMyMailingLists(req)).rejects.toThrow('member page 2 down');
    expect(callsOfType('groupsio_member')).toHaveLength(2);
    expect(callsOfType('groupsio_mailing_list')).toHaveLength(0);
  });

  it('still returns the lists, without committee names, when the committee batch fails', async () => {
    routeQueries({ members: [memberFor(0)], committeeError: new Error('committee lookup down') });

    const { mailingLists: result, enrichmentFailed } = await service.getMyMailingLists(req);

    expect(result.map((row) => row.uid)).toEqual(['list-0']);
    expect(enrichmentFailed).toBe(true);
    expect(req.log.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'enrich_committee_names',
        err: expect.objectContaining({ message: 'committee lookup down' }),
        data: { batch_size: 1 },
      }),
      expect.any(String)
    );
  });

  it('still returns subscriptions but marks the result degraded when a project batch fails', async () => {
    routeQueries({ members: [memberFor(0)] });
    enrichWithProjectData.mockImplementationOnce(async (_req, items, _options, onBatchFailure) => {
      onBatchFailure?.();
      return items;
    });

    const { mailingLists, enrichmentFailed } = await service.getMyMailingLists(req);
    expect(mailingLists.map((row) => row.uid)).toEqual(['list-0']);
    expect(enrichmentFailed).toBe(true);
  });

  it('skips a membership whose list is not returned', async () => {
    routeQueries({ members: [memberFor(0), memberFor(1), memberFor(2)], missingLists: new Set(['list-1']) });

    const { mailingLists: result } = await service.getMyMailingLists(req);

    expect(result.map((row) => row.uid)).toEqual(['list-0', 'list-2']);
  });

  it('getMailingLists looks up a service shared by two lists once and attaches it to both', async () => {
    proxyRequest.mockImplementation(async (_req: unknown, _svc: unknown, _path: string, _method: string, params?: Record<string, unknown>) => {
      if (params?.['type'] === 'groupsio_mailing_list') {
        return resourcesOf([listFor(0), listFor(2)]);
      }
      if (params?.['type'] === 'groupsio_service') {
        return resourcesOf(tagsOf(params).map((tag) => serviceFor(tag.replace('service_uid:', ''))));
      }
      return resourcesOf([]);
    });

    const result = await service.getMailingLists(req, { tags: 'project_uid:project-1' });

    expect(callsOfType('groupsio_service')).toHaveLength(1);
    expect(callsOfType('groupsio_service')[0][4]).toEqual({ type: 'groupsio_service', tags: ['service_uid:svc-0'], page_size: '2' });
    expect(result.map((list) => list.service?.uid)).toEqual(['svc-0', 'svc-0']);
  });
});
