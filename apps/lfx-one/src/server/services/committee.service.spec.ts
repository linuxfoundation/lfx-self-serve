// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CommitteeMemberVisibility } from '@lfx-one/shared/enums';
import type {
  AccessCheckRequest,
  ApiRequestOptions,
  Committee,
  CommitteeInvite,
  CommitteeJoinApplication,
  QueryServiceResponse,
} from '@lfx-one/shared/interfaces';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PENDING_APPLICATION_DISCOVERY_TIMEOUT_MS } from '../../../../../packages/shared/src/constants/pending-action.constants';

// Mirrors project.service.spec.ts / meeting.service.spec.ts: the `@lfx-one/shared/*` alias isn't
// wired into this app's vitest config, so runtime (non-type-only) imports need stubs.
const {
  proxyRequest,
  addAccessToResources,
  addAccessToResource,
  checkSingleAccessStrict,
  checkAccessStrict,
  fetchWithETag,
  updateWithETag,
  deleteWithETag,
  resolveAuditUserDisplayName,
  isImpersonating,
  enrichWithProjectData,
  getEffectiveEmail,
  getEffectiveUsername,
  getUserInfoWithNameParts,
  resolveEmailToUsername,
} = vi.hoisted(() => ({
  proxyRequest: vi.fn(),
  addAccessToResources: vi.fn(),
  // getCommitteeById's single-resource variant (LFXV2-3080 tests) — distinct from the plural
  // list-oriented addAccessToResources every other describe block in this file already uses.
  addAccessToResource: vi.fn(),
  // Defaults true — most updateCommittee tests aren't exercising the project-writer gate on
  // chat_webhook_url (LFXV2-3080) and shouldn't need to know it exists to pass.
  checkSingleAccessStrict: vi.fn(() => Promise.resolve(true)),
  checkAccessStrict: vi.fn<(req: Request, resources: AccessCheckRequest[], options?: ApiRequestOptions) => Promise<Map<string, boolean>>>(() =>
    Promise.resolve(new Map<string, boolean>())
  ),
  fetchWithETag: vi.fn(),
  updateWithETag: vi.fn(),
  deleteWithETag: vi.fn(),
  resolveAuditUserDisplayName: vi.fn(),
  isImpersonating: vi.fn(() => false),
  // Default: pass items through unchanged — most tests don't exercise includeProjectMetadata.
  enrichWithProjectData: vi.fn((_req: unknown, items: unknown[]) => Promise.resolve(items)),
  getEffectiveEmail: vi.fn<() => string | null>(() => 'user@example.com'),
  getEffectiveUsername: vi.fn<() => string | null>(() => 'synthetic-reviewer'),
  getUserInfoWithNameParts: vi.fn(),
  resolveEmailToUsername: vi.fn(),
}));

vi.mock('@lfx-one/shared/enums', () => ({
  CommitteeMemberRole: {},
  CommitteeMemberVisibility: { HIDDEN: 'hidden', BASIC_PROFILE: 'basic_profile' },
  CommitteeMemberStatus: { ACTIVE: 'Active', INACTIVE: 'Inactive' },
}));
vi.mock('@lfx-one/shared/utils', async () => {
  // string.utils.ts has no imports of its own, so the real splitDisplayName loads without the mocked barrels.
  const stringUtils = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/string.utils')>(
    '../../../../../packages/shared/src/utils/string.utils'
  );
  return {
    invitationRequiresOrganization: vi.fn(),
    canGroupGrantSocialListening: (category?: string) => category === 'Board',
    // Domain-only stand-in for the real mask, so a test can tell a masked address from a raw one.
    maskEmailForLogs: (email: string) => `[masked]@${email.split('@').pop()}`,
    splitDisplayName: stringUtils.splitDisplayName,
  };
});
vi.mock('@lfx-one/shared/constants', async () => {
  const regex = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/regex.constants')>(
    '../../../../../packages/shared/src/constants/regex.constants'
  );
  const pending = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/pending-action.constants')>(
    '../../../../../packages/shared/src/constants/pending-action.constants'
  );
  const apiConstants = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/api.constants')>(
    '../../../../../packages/shared/src/constants/api.constants'
  );
  const documentConstants = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/documents.constants')>(
    '../../../../../packages/shared/src/constants/documents.constants'
  );
  return {
    DOCUMENT_DELETE_TYPES: documentConstants.DOCUMENT_DELETE_TYPES,
    DOCUMENT_UPDATE_TYPES: documentConstants.DOCUMENT_UPDATE_TYPES,
    DOCUMENT_UPSTREAM_PATH_SEGMENTS: documentConstants.DOCUMENT_UPSTREAM_PATH_SEGMENTS,
    SLACK_INCOMING_WEBHOOK_URL_PATTERN: /^https:\/\/hooks\.slack\.com\/services\/T[A-Za-z0-9]+\/B[A-Za-z0-9]+\/[A-Za-z0-9]+$/,
    CHAT_WEBHOOK_URL_MAX_LENGTH: 500,
    // Mirrors packages/shared/src/constants/member-import.constants.ts; that module pulls in the mocked enums barrel.
    MEMBER_IMPORT_BULK_TIMEOUT_MS: 60_000,
    ACCESS_CHECK_BATCH_SIZE: 100,
    // Mirrors packages/shared/src/constants/committees.constants.ts; that module pulls in the mocked enums barrel.
    COMMITTEE_INVITE_CONCURRENCY: 5,
    COMMITTEE_INVITE_ACCOUNT_RECONCILE_SERVER_BUDGET_MS: 8000,
    // The real fetchAllQueryResources paginator reads its page cap from this barrel (#4964).
    QUERY_SERVICE_MAX_PAGES: apiConstants.QUERY_SERVICE_MAX_PAGES,
    QUERY_SERVICE_MAX_PAGE_SIZE: apiConstants.QUERY_SERVICE_MAX_PAGE_SIZE,
    PENDING_APPLICATION_DISCOVERY_TIMEOUT_MS: pending.PENDING_APPLICATION_DISCOVERY_TIMEOUT_MS,
    UUID_REGEX: regex.UUID_REGEX,
  };
});
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
  },
}));
vi.mock('./access-check.service', () => ({
  AccessCheckService: class {
    public addAccessToResources = addAccessToResources;
    public addAccessToResource = addAccessToResource;
    public checkSingleAccessStrict = checkSingleAccessStrict;
    public checkAccessStrict = checkAccessStrict;
  },
}));
vi.mock('./etag.service', () => ({
  ETagService: class {
    public fetchWithETag = fetchWithETag;
    public updateWithETag = updateWithETag;
    public deleteWithETag = deleteWithETag;
  },
}));
vi.mock('./project.service', () => ({
  ProjectService: class {
    public enrichWithProjectData = enrichWithProjectData;
    public getUserInfoWithNameParts = getUserInfoWithNameParts;
    public resolveEmailToUsername = resolveEmailToUsername;
  },
}));
vi.mock('../helpers/query-service.helper', async () => {
  const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
  return {
    fetchAllQueryResources: vi.fn(actual.fetchAllQueryResources),
  };
});
vi.mock('../utils/auth-helper', () => ({
  resolveAuditUserDisplayName,
  getUsernameFromAuth: vi.fn(),
  isImpersonating,
  getEffectiveEmail,
  getEffectiveUsername,
}));
vi.mock('../utils/m2m-token.util', () => ({ generateM2MToken: vi.fn(() => Promise.resolve('m2m-token')) }));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn(), sanitize: (v: unknown) => v },
}));

import type { Request } from 'express';

import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';
import { logger } from '../services/logger.service';
import { getUsernameFromAuth } from '../utils/auth-helper';
import { CommitteeService } from './committee.service';

const req = {} as unknown as Request;

describe('CommitteeService.getMyCommitteeUids', () => {
  beforeEach(async () => {
    proxyRequest.mockReset();
    vi.mocked(getUsernameFromAuth).mockReset().mockResolvedValue('synthetic-user');
    const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
    vi.mocked(fetchAllQueryResources).mockReset().mockImplementation(actual.fetchAllQueryResources);
  });

  it.each([undefined, { failOnPartial: true }])('preserves username/project filters, pagination and UID dedupe with options %j', async (options) => {
    proxyRequest
      .mockResolvedValueOnce({ resources: [{ data: { committee_uid: 'a' } }], page_token: 'next' })
      .mockResolvedValueOnce({ resources: [{ data: { committee_uid: 'a' } }, { data: { committee_uid: 'b' } }, { data: {} }] });
    expect(await new CommitteeService().getMyCommitteeUids(req, 'project-a', options)).toEqual(new Set(['a', 'b']));
    expect(proxyRequest.mock.calls[0][4]).toEqual({ type: 'committee_member', tags_all: ['username:synthetic-user', 'project_uid:project-a'] });
    expect(proxyRequest.mock.calls[1][4]).toMatchObject({ page_token: 'next' });
  });

  it.each([false, true])('uses real pagination for later-page failure (strict=%s)', async (strict) => {
    const error = new Error('later membership page failed');
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: { committee_uid: 'a' } }], page_token: 'next' }).mockRejectedValueOnce(error);
    const result = new CommitteeService().getMyCommitteeUids(req, undefined, strict ? { failOnPartial: true } : undefined);
    if (strict) await expect(result).rejects.toBe(error);
    else await expect(result).resolves.toEqual(new Set(['a']));
    expect(proxyRequest.mock.calls[0][4].tags_all).toEqual(['username:synthetic-user']);
  });

  it('retains missing-username semantics even in strict mode', async () => {
    vi.mocked(getUsernameFromAuth).mockResolvedValue(null);
    expect(await new CommitteeService().getMyCommitteeUids(req, undefined, { failOnPartial: true })).toEqual(new Set());
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CommitteeService.withdrawApplication', () => {
  beforeEach(() => proxyRequest.mockReset());

  it('posts to the upstream withdraw route with the user token and no body', async () => {
    const withdrawn = { uid: 'application-a', committee_uid: 'committee-a', status: 'withdrawn' } as CommitteeJoinApplication;
    proxyRequest.mockResolvedValueOnce(withdrawn);

    expect(await new CommitteeService().withdrawApplication(req, 'committee-a', 'application-a')).toBe(withdrawn);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/committees/committee-a/applications/application-a/withdraw', 'POST');
  });
});

function pageOf(committees: Partial<Committee>[], pageToken?: string): QueryServiceResponse<Committee> {
  return { resources: committees.map((c) => ({ id: `committee:${c.uid}`, data: c as Committee })), page_token: pageToken } as QueryServiceResponse<Committee>;
}

describe('CommitteeService — mailing_lists enrichment', () => {
  let service: CommitteeService;

  const list = (uid: string, name: string, committeeUids: string[]) => ({
    id: `groupsio_mailing_list:${uid}`,
    data: { uid, group_name: name, title: `${name} title`, committees: committeeUids.map((c) => ({ uid: c })) },
  });

  /** Routes the upstream calls each service method makes by their query `type`. */
  const routeUpstream = (lists: ReturnType<typeof list>[]) =>
    proxyRequest.mockImplementation(async (_req: unknown, _svc: string, _path: string, _method: string, params: Record<string, unknown>) => {
      if (params['type'] === 'committee_member') {
        return {
          resources: ['c1', 'c2', 'c3'].map((uid) => ({ id: `m:${uid}`, data: { uid: `m-${uid}`, committee_uid: uid, role: { name: 'Member' } } })),
        };
      }
      if (params['type'] === 'groupsio_mailing_list') {
        return { resources: lists };
      }
      return pageOf(['c1', 'c2', 'c3'].map((uid) => ({ uid, name: uid })));
    });

  beforeEach(async () => {
    proxyRequest.mockReset();
    addAccessToResources.mockReset().mockImplementation(async (_req: unknown, items: unknown[]) => items);
    vi.mocked(getUsernameFromAuth).mockReset().mockResolvedValue('synthetic-user');
    const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
    vi.mocked(fetchAllQueryResources).mockReset().mockImplementation(actual.fetchAllQueryResources);
    service = new CommitteeService();
  });

  it.each([undefined, false, true])('keeps best-effort committee paging unless requireComplete=%j opts into failure', async (requireComplete) => {
    const failure = new MicroserviceError('Later committee page failed', 400, 'BAD_REQUEST');
    proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'c1', name: 'Synthetic TOC' }], 'next')).mockRejectedValue(failure);
    const result = service.getCommittees(req, { tags: 'project_uid:project-1' }, { skipMailingListEnrichment: true, requireComplete });
    if (requireComplete) await expect(result).rejects.toBe(failure);
    else await expect(result).resolves.toMatchObject([{ uid: 'c1' }]);
    expect(proxyRequest.mock.calls[0][4]).toEqual({ type: 'committee', tags: 'project_uid:project-1' });
    expect(proxyRequest.mock.calls[1][4]).toMatchObject({ page_token: 'next' });
  });

  it('getMyCommittees attaches a deduplicated list of refs per committee, and an empty array when there are none', async () => {
    routeUpstream([
      // Same committee referenced twice on one list, and the list also shared with c2.
      list('ml-1', 'dev', ['c1', 'c1', 'c2']),
      list('ml-2', 'announce', ['c1']),
    ]);

    const result = await service.getMyCommittees(req);
    const byUid = new Map(result.map((c) => [c.uid, c]));

    expect(byUid.get('c1')?.mailing_lists).toEqual([
      { uid: 'ml-1', group_name: 'dev', title: 'dev title' },
      { uid: 'ml-2', group_name: 'announce', title: 'announce title' },
    ]);
    expect(byUid.get('c1')?.has_mailing_list).toBe(true);
    expect(byUid.get('c2')?.mailing_lists).toEqual([{ uid: 'ml-1', group_name: 'dev', title: 'dev title' }]);
    expect(byUid.get('c3')?.mailing_lists).toEqual([]);
    expect(byUid.get('c3')?.has_mailing_list).toBe(false);
  });

  it('getCommittees returns only the has_mailing_list flag, never list refs, so non-members cannot see a private list', async () => {
    proxyRequest.mockImplementation(async (_req: unknown, _svc: string, _path: string, _method: string, params: Record<string, unknown>) =>
      params['type'] === 'groupsio_mailing_list' ? { resources: [list('ml-1', 'private-list', ['c1'])] } : pageOf([{ uid: 'c1' }, { uid: 'c2' }])
    );

    const result = await service.getCommittees(req, { tags: 'project_uid:project-1' });

    expect(result.map((c) => c.has_mailing_list)).toEqual([true, false]);
    for (const committee of result) {
      expect('mailing_lists' in committee).toBe(false);
    }
  });

  it('getCommittees omits both the flag and the refs, and skips the lookup, when enrichment is skipped', async () => {
    proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'c1' }]));

    const result = await service.getCommittees(req, { tags: 'project_uid:project-1' }, { skipMailingListEnrichment: true });

    expect(proxyRequest).toHaveBeenCalledOnce();
    expect('has_mailing_list' in result[0]).toBe(false);
    expect('mailing_lists' in result[0]).toBe(false);
  });
});

describe('CommitteeService — create picker methods', () => {
  let service: CommitteeService;

  beforeEach(() => {
    proxyRequest.mockReset();
    addAccessToResources.mockReset();
    checkAccessStrict.mockReset();
    resolveAuditUserDisplayName.mockReset();
    vi.mocked(fetchAllQueryResources).mockReset();
    service = new CommitteeService();
  });

  describe('getDirectGrantCommittees', () => {
    it('queries filter_grants=direct and returns only writer-permitted committees', async () => {
      proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'a' }, { uid: 'b' }]));
      checkAccessStrict.mockResolvedValueOnce(
        new Map([
          ['a#writer', true],
          ['b#writer', false],
        ])
      );

      const result = await service.getDirectGrantCommittees(req);

      expect(result.map((c) => c.uid)).toEqual(['a']);
      expect(result[0].writer).toBe(true);
      expect(proxyRequest.mock.calls[0][4]).toMatchObject({ type: 'committee', filter_grants: 'direct' });
      expect(checkAccessStrict.mock.calls.at(-1)?.[1]).toEqual([
        { resource: 'committee', id: 'a', access: 'writer' },
        { resource: 'committee', id: 'b', access: 'writer' },
      ]);
    });

    // The picker reads an empty tree as "maybe nowhere to create", so an unverified answer must fail rather than come back empty.
    it('rejects when the writer check fails, instead of returning no committees', async () => {
      proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'a' }]));
      checkAccessStrict.mockRejectedValueOnce(new Error('access check unavailable'));

      await expect(service.getDirectGrantCommittees(req)).rejects.toThrow('access check unavailable');
    });

    it('rejects when a later listing page fails, instead of returning the pages before it', async () => {
      proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'a' }], 'page-2')).mockRejectedValueOnce(new Error('page 2 unavailable'));

      await expect(service.getDirectGrantCommittees(req)).rejects.toThrow('page 2 unavailable');
      expect(checkAccessStrict).not.toHaveBeenCalled();
    });
  });

  describe('getCreatableCommittees', () => {
    it('lists the given scope and keeps only the committees the caller can write to', async () => {
      proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'a' }, { uid: 'b' }]));
      checkAccessStrict.mockResolvedValueOnce(
        new Map([
          ['a#writer', false],
          ['b#writer', true],
        ])
      );

      const result = await service.getCreatableCommittees(req, { parent: 'committee:parent-uid' });

      expect(result.map((c) => c.uid)).toEqual(['b']);
      expect(proxyRequest.mock.calls[0][4]).toMatchObject({ type: 'committee', parent: 'committee:parent-uid' });
    });

    it('rejects when the writer check fails, instead of returning no committees', async () => {
      proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'a' }]));
      checkAccessStrict.mockRejectedValueOnce(new Error('access check unavailable'));

      await expect(service.getCreatableCommittees(req, { tags: 'project_uid:p' })).rejects.toThrow('access check unavailable');
    });
  });

  describe('searchCreatableCommittees', () => {
    it('queries name=<term> with a small page size and filters to writer-permitted matches', async () => {
      proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'match-1' }]));
      addAccessToResources.mockImplementationOnce((_req: Request, committees: Committee[]) => Promise.resolve(committees.map((c) => ({ ...c, writer: true }))));

      const result = await service.searchCreatableCommittees(req, 'security');

      expect(result.map((c) => c.uid)).toEqual(['match-1']);
      expect(proxyRequest.mock.calls[0][4]).toMatchObject({ type: 'committee', name: 'security', page_size: 20 });
    });

    it('excludes non-writer matches even when the query service returns them', async () => {
      proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'writer-committee' }, { uid: 'inherited-not-writer' }]));
      addAccessToResources.mockImplementationOnce((_req: Request, committees: Committee[]) =>
        Promise.resolve(committees.map((c) => ({ ...c, writer: c.uid === 'writer-committee' })))
      );

      const result = await service.searchCreatableCommittees(req, 'security');

      expect(result.map((c) => c.uid)).toEqual(['writer-committee']);
    });

    it('continues to the next page when the first page has no writer-permitted matches', async () => {
      proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'visible-only' }], 'token-2'));
      proxyRequest.mockResolvedValueOnce(pageOf([{ uid: 'inherited-writer' }]));
      addAccessToResources.mockImplementation((_req: Request, committees: Committee[]) =>
        Promise.resolve(committees.map((c) => ({ ...c, writer: c.uid === 'inherited-writer' })))
      );

      const result = await service.searchCreatableCommittees(req, 'security');

      expect(result.map((c) => c.uid)).toEqual(['inherited-writer']);
      expect(proxyRequest).toHaveBeenCalledTimes(2);
      expect(proxyRequest.mock.calls[1][4]).toMatchObject({ page_token: 'token-2' });
    });

    it('stops paging once the page cap is reached, even if pages remain', async () => {
      proxyRequest.mockResolvedValue(pageOf([{ uid: 'no-match' }], 'more'));
      addAccessToResources.mockImplementation((_req: Request, committees: Committee[]) => Promise.resolve(committees.map((c) => ({ ...c, writer: false }))));

      const result = await service.searchCreatableCommittees(req, 'security');

      expect(result).toEqual([]);
      expect(proxyRequest).toHaveBeenCalledTimes(5);
    });
  });

  it('never issues a type=committee query-service call without filter_grants or name', async () => {
    proxyRequest.mockResolvedValue(pageOf([]));
    addAccessToResources.mockImplementation((_req: Request, committees: Committee[]) => Promise.resolve(committees));

    await service.getDirectGrantCommittees(req);
    await service.searchCreatableCommittees(req, 'term');

    const paramsSent = proxyRequest.mock.calls.filter((call) => call[4]?.type === 'committee').map((call) => call[4]);
    expect(paramsSent.length).toBeGreaterThan(0);
    for (const params of paramsSent) {
      expect(params['filter_grants'] === 'direct' || typeof params['name'] === 'string').toBe(true);
    }
  });
});

describe('CommitteeService — getCommitteeDocuments', () => {
  let service: CommitteeService;

  beforeEach(() => {
    proxyRequest.mockReset();
    resolveAuditUserDisplayName.mockReset();
    vi.mocked(fetchAllQueryResources).mockReset();
    resolveAuditUserDisplayName.mockReturnValue('Resolved Display Name');
    service = new CommitteeService();
  });

  it('threads resolveAuditUserDisplayName into uploaded_by for folders, links, and files', async () => {
    proxyRequest
      .mockResolvedValueOnce([{ uid: 'folder-1', name: 'Folder', created_by: { name: 'Ada Lovelace' }, committee_uid: 'committee-1' }])
      .mockResolvedValueOnce([{ uid: 'link-1', name: 'Link', url: 'https://example.com', created_by: { name: 'Bob Builder' }, committee_uid: 'committee-1' }]);
    vi.mocked(fetchAllQueryResources).mockResolvedValueOnce([
      {
        uid: 'file-1',
        name: 'File',
        content_type: 'application/pdf',
        created_by: { name: 'Carol Danvers' },
        uploaded_by_username: 'legacyuser',
        committee_uid: 'committee-1',
      },
    ]);

    const result = await service.getCommitteeDocuments(req, 'committee-1');

    expect(result).toHaveLength(3);
    expect(result.every((doc) => doc.uploaded_by === 'Resolved Display Name')).toBe(true);
    expect(resolveAuditUserDisplayName).toHaveBeenCalledTimes(3);
    expect(resolveAuditUserDisplayName).toHaveBeenCalledWith({ name: 'Ada Lovelace' }, undefined);
    expect(resolveAuditUserDisplayName).toHaveBeenCalledWith({ name: 'Bob Builder' }, undefined);
    expect(resolveAuditUserDisplayName).toHaveBeenCalledWith({ name: 'Carol Danvers' }, 'legacyuser');
  });
});

describe('CommitteeService — deleteCommitteeDocument', () => {
  let service: CommitteeService;

  beforeEach(() => {
    proxyRequest.mockReset();
    fetchWithETag.mockReset();
    deleteWithETag.mockReset();
    vi.mocked(fetchAllQueryResources).mockReset();
    fetchWithETag.mockResolvedValue({ data: {}, etag: 'etag-1' });
    deleteWithETag.mockResolvedValue(undefined);
    service = new CommitteeService();
  });

  it.each([
    ['link', '/committees/committee-1/links/doc-1'],
    ['file', '/committees/committee-1/documents/doc-1'],
    ['folder', '/committees/committee-1/folders/doc-1'],
  ] as const)('deletes a %s through its own upstream path with the fetched ETag', async (type, path) => {
    await service.deleteCommitteeDocument(req, 'committee-1', 'doc-1', type);

    expect(fetchWithETag).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', path, 'delete_committee_document');
    expect(deleteWithETag).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', path, 'etag-1', 'delete_committee_document');
    expect(proxyRequest).not.toHaveBeenCalled();
    expect(fetchAllQueryResources).not.toHaveBeenCalled();
  });

  it('rejects an unknown document type before any upstream call', async () => {
    await expect(service.deleteCommitteeDocument(req, 'committee-1', 'doc-1', 'meeting' as never)).rejects.toMatchObject({ statusCode: 400 });
    expect(fetchWithETag).not.toHaveBeenCalled();
    expect(deleteWithETag).not.toHaveBeenCalled();
  });
});

describe('CommitteeService — updateCommitteeDocument', () => {
  const FOLDER_A = '3f2a8c1e-5b7d-4e69-9a0f-1c2d3e4f5a6b';
  const FOLDER_B = '9d8c7b6a-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
  let service: CommitteeService;

  beforeEach(() => {
    proxyRequest.mockReset();
    fetchWithETag.mockReset();
    updateWithETag.mockReset();
    resolveAuditUserDisplayName.mockReset();
    resolveAuditUserDisplayName.mockReturnValue('Resolved Display Name');
    updateWithETag.mockImplementation((_req: unknown, _svc: string, _path: string, _etag: string, body: Record<string, unknown>) =>
      Promise.resolve({ uid: 'doc-1', committee_uid: 'committee-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-02-02T00:00:00Z', ...body })
    );
    service = new CommitteeService();
  });

  it.each([
    ['link', '/committees/committee-1/links/doc-1', { name: 'Old', url: 'https://example.com', description: 'A link', folder_uid: FOLDER_A }],
    ['file', '/committees/committee-1/documents/doc-1', { name: 'Old', description: 'A file', folder_uid: FOLDER_A }],
    ['folder', '/committees/committee-1/folders/doc-1', { name: 'Old' }],
  ] as const)('renames a %s through its own upstream path, with the fetched ETag and X-Sync', async (type, path, current) => {
    fetchWithETag.mockResolvedValue({ data: current, etag: 'etag-1' });

    await service.updateCommitteeDocument(req, 'committee-1', 'doc-1', type, { name: 'New' });

    expect(fetchWithETag).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', path, 'update_committee_document');
    expect(updateWithETag).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', path, 'etag-1', expect.objectContaining({ name: 'New' }), 'update_committee_document', {
      'X-Sync': 'true',
    });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('carries the description, url and folder over on a link rename', async () => {
    fetchWithETag.mockResolvedValue({ data: { name: 'Old', url: 'https://example.com', description: 'A link', folder_uid: FOLDER_A }, etag: 'etag-1' });

    await service.updateCommitteeDocument(req, 'committee-1', 'doc-1', 'link', { name: 'New' });

    expect(updateWithETag.mock.calls[0][4]).toEqual({ name: 'New', url: 'https://example.com', description: 'A link', folder_uid: FOLDER_A });
  });

  it('moves a file into another folder and keeps its name and description', async () => {
    fetchWithETag.mockResolvedValue({ data: { name: 'Charter', description: 'A file', folder_uid: FOLDER_A }, etag: 'etag-1' });

    await service.updateCommitteeDocument(req, 'committee-1', 'doc-1', 'file', { parent_uid: FOLDER_B });

    expect(updateWithETag.mock.calls[0][4]).toEqual({ name: 'Charter', description: 'A file', folder_uid: FOLDER_B });
  });

  it('moves a link to the root by leaving the folder out of the body', async () => {
    fetchWithETag.mockResolvedValue({ data: { name: 'Old', url: 'https://example.com', folder_uid: FOLDER_A }, etag: 'etag-1' });

    await service.updateCommitteeDocument(req, 'committee-1', 'doc-1', 'link', { parent_uid: null });

    expect(JSON.parse(JSON.stringify(updateWithETag.mock.calls[0][4]))).toEqual({ name: 'Old', url: 'https://example.com' });
  });

  it('maps what the upstream update returns to the document shape the tab lists, with the audit name resolved', async () => {
    fetchWithETag.mockResolvedValue({ data: { name: 'Old', url: 'https://example.com', folder_uid: FOLDER_A }, etag: 'etag-1' });
    updateWithETag.mockResolvedValue({
      uid: 'doc-1',
      committee_uid: 'committee-1',
      name: 'New',
      url: 'https://example.com',
      folder_uid: FOLDER_A,
      created_by: { name: 'Ada Lovelace' },
      updated_at: '2026-02-02T00:00:00Z',
    });

    const link = await service.updateCommitteeDocument(req, 'committee-1', 'doc-1', 'link', { name: 'New' });

    expect(link).toMatchObject({
      uid: 'doc-1',
      type: 'link',
      name: 'New',
      url: 'https://example.com',
      parent_uid: FOLDER_A,
      committee_uid: 'committee-1',
      uploaded_by: 'Resolved Display Name',
    });
    expect(resolveAuditUserDisplayName).toHaveBeenCalledWith({ name: 'Ada Lovelace' }, undefined);
  });

  it('maps a renamed folder and a moved file', async () => {
    fetchWithETag.mockResolvedValue({ data: { name: 'Old' }, etag: 'etag-1' });
    const folder = await service.updateCommitteeDocument(req, 'committee-1', 'doc-1', 'folder', { name: 'Reports' });
    expect(folder).toMatchObject({ uid: 'doc-1', type: 'folder', name: 'Reports', committee_uid: 'committee-1' });

    updateWithETag.mockResolvedValue({
      uid: 'doc-1',
      committee_uid: 'committee-1',
      name: 'Charter',
      file_size: 12,
      content_type: 'application/pdf',
      folder_uid: FOLDER_B,
    });
    const file = await service.updateCommitteeDocument(req, 'committee-1', 'doc-1', 'file', { parent_uid: FOLDER_B });
    expect(file).toMatchObject({ type: 'file', name: 'Charter', file_size: 12, mime_type: 'application/pdf', parent_uid: FOLDER_B });
  });

  it.each([
    [403, 'not a writer on the group'],
    [404, 'document or folder not found'],
    [409, 'a name another record holds, or a stale ETag'],
  ])('passes an upstream %i (%s) on from the write as it is', async (statusCode, message) => {
    fetchWithETag.mockResolvedValue({ data: { name: 'Old' }, etag: 'etag-1' });
    updateWithETag.mockRejectedValue({ statusCode, message });

    await expect(service.updateCommitteeDocument(req, 'committee-1', 'doc-1', 'file', { name: 'Taken' })).rejects.toMatchObject({ statusCode, message });
  });

  it.each([403, 404])('does not write when the read comes back %i', async (statusCode) => {
    fetchWithETag.mockRejectedValue({ statusCode });

    await expect(service.updateCommitteeDocument(req, 'committee-1', 'doc-1', 'file', { name: 'New' })).rejects.toMatchObject({ statusCode });
    expect(updateWithETag).not.toHaveBeenCalled();
  });

  it('rejects an unknown document type before any upstream call', async () => {
    await expect(service.updateCommitteeDocument(req, 'committee-1', 'doc-1', 'meeting' as never, { name: 'New' })).rejects.toMatchObject({ statusCode: 400 });
    expect(fetchWithETag).not.toHaveBeenCalled();
    expect(updateWithETag).not.toHaveBeenCalled();
  });
});

describe('CommitteeService.acceptCommitteeInvite — post-acceptance membership confirmation', () => {
  let service: CommitteeService;
  // Typed from the method itself rather than `ReturnType<typeof vi.spyOn>`: the bare
  // ReturnType picks up `vi.spyOn`'s unparameterised default signature
  // (`(this: unknown, ...args: unknown[]) => unknown`), which the real spy is not
  // assignable to.
  let getCommitteeById: MockInstance<CommitteeService['getCommitteeById']>;

  const COMMITTEE_UID = 'committee-1';
  const INVITE_UID = 'invite-1';

  /** The confirmation is opt-in, so most callers pass nothing and must not pay for it. */
  const acceptWithConfirmation = () => service.acceptCommitteeInvite(req, COMMITTEE_UID, INVITE_UID, undefined, { confirmMembership: true });

  const denied = (status: number) => Object.assign(new Error(`upstream ${status}`), { statusCode: status });

  beforeEach(() => {
    vi.useFakeTimers();
    proxyRequest.mockReset();
    proxyRequest.mockResolvedValue(undefined);
    vi.mocked(logger.warning).mockClear();
    service = new CommitteeService();
    getCommitteeById = vi.spyOn(service, 'getCommitteeById');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not confirm membership by default', async () => {
    await service.acceptCommitteeInvite(req, COMMITTEE_UID, INVITE_UID);

    expect(getCommitteeById).not.toHaveBeenCalled();
  });

  it('returns without delay when membership is already visible', async () => {
    getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, my_role: 'Member' } as any);

    await acceptWithConfirmation();

    expect(getCommitteeById).toHaveBeenCalledOnce();
    expect(getCommitteeById).toHaveBeenCalledWith(req, COMMITTEE_UID, { includeMembership: true });
    // First probe is immediate — nothing was scheduled.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resolves as soon as membership appears within the budget', async () => {
    getCommitteeById
      .mockResolvedValueOnce({ uid: COMMITTEE_UID } as any)
      .mockResolvedValueOnce({ uid: COMMITTEE_UID } as any)
      .mockResolvedValueOnce({ uid: COMMITTEE_UID, my_role: 'Member' } as any);

    const pending = acceptWithConfirmation();
    await vi.runAllTimersAsync();
    await pending;

    expect(getCommitteeById).toHaveBeenCalledTimes(3);
  });

  it('proceeds and warns when the budget is exhausted', async () => {
    getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID } as any);

    const pending = acceptWithConfirmation();
    await vi.runAllTimersAsync();

    // Fails open: acceptance is still reported successful, the committee view covers the tail.
    await expect(pending).resolves.toBeUndefined();
    expect(vi.mocked(logger.warning)).toHaveBeenCalledTimes(1);
  });

  it('treats a 403 during confirmation as not-ready rather than a failure', async () => {
    getCommitteeById
      .mockRejectedValueOnce(denied(403))
      .mockRejectedValueOnce(denied(403))
      .mockResolvedValueOnce({ uid: COMMITTEE_UID, my_role: 'Member' } as any);

    const pending = acceptWithConfirmation();
    await vi.runAllTimersAsync();

    await expect(pending).resolves.toBeUndefined();
    expect(getCommitteeById).toHaveBeenCalledTimes(3);
    expect(vi.mocked(logger.warning)).not.toHaveBeenCalled();
  });

  it('stops polling on a non-403 error but still reports acceptance', async () => {
    getCommitteeById.mockRejectedValue(denied(500));

    const pending = acceptWithConfirmation();
    await vi.runAllTimersAsync();

    await expect(pending).resolves.toBeUndefined();
    expect(getCommitteeById).toHaveBeenCalledOnce();
    expect(vi.mocked(logger.warning)).toHaveBeenCalledTimes(1);
  });

  it('adds no delay when re-accepting an invite whose membership already exists', async () => {
    getCommitteeById.mockResolvedValue({ uid: COMMITTEE_UID, my_role: 'Member' } as any);

    await acceptWithConfirmation();
    await acceptWithConfirmation();

    expect(getCommitteeById).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('CommitteeService — chat_webhook_url (LFXV2-3080)', () => {
  let service: CommitteeService;

  const COMMITTEE_UID = 'committee-1';
  const VALID_WEBHOOK_URL = 'https://hooks.slack.com/services/T000/B000/XXXX';

  beforeEach(() => {
    proxyRequest.mockReset();
    addAccessToResources.mockReset();
    addAccessToResource.mockReset();
    checkSingleAccessStrict.mockReset().mockResolvedValue(true);
    fetchWithETag.mockReset();
    updateWithETag.mockReset();
    resolveAuditUserDisplayName.mockReset();
    isImpersonating.mockReset().mockReturnValue(false);
    enrichWithProjectData.mockReset().mockImplementation((_req: unknown, items: unknown[]) => Promise.resolve(items));
    // Pass-through default — most tests here don't care about access-check enrichment itself.
    addAccessToResource.mockImplementation((_req: Request, committee: Committee) => Promise.resolve(committee));
    // On by default here — this suite's own updateCommittee tests below cover the FEATURE_DISABLED
    // gate explicitly; every other test in this block exercises what happens once it's enabled.
    process.env[ServerFeatureFlag.WeeklyBriefSlack] = 'true';
    service = new CommitteeService();
  });

  afterEach(() => {
    delete process.env[ServerFeatureFlag.WeeklyBriefSlack];
  });

  describe('getCommitteeById', () => {
    it('computes has_slack_webhook from the settings-resource has_chat_webhook boolean and never returns the raw value', async () => {
      // Seeded on the SETTINGS response (second proxyRequest call), not the base one, and via the
      // upstream-computed has_chat_webhook boolean — per LFXV2-3094 / lfx-v2-committee-service
      // PR #179, upstream never returns the raw chat_webhook_url on any read, so has_chat_webhook
      // is the only real signal available.
      proxyRequest
        .mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }) // GET /committees/:id
        .mockResolvedValueOnce({ has_chat_webhook: true }); // GET /committees/:id/settings

      const result = await service.getCommitteeById(req, COMMITTEE_UID);

      expect(result.has_slack_webhook).toBe(true);
      expect('chat_webhook_url' in result).toBe(false);
      // has_chat_webhook itself is upstream's raw wire field, not part of the Committee contract
      // (has_slack_webhook is) — it must not ride out on the response just because it's spread
      // in from the settings fetch.
      expect('has_chat_webhook' in result).toBe(false);
    });

    it('reports has_slack_webhook: false when no webhook is configured upstream', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({ has_chat_webhook: false });

      const result = await service.getCommitteeById(req, COMMITTEE_UID);

      expect(result.has_slack_webhook).toBe(false);
    });

    it('defaults total_members to 0 when upstream omits it and passes a populated count through', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({});
      expect((await service.getCommitteeById(req, COMMITTEE_UID)).total_members).toBe(0);

      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1', total_members: 12 }).mockResolvedValueOnce({});
      expect((await service.getCommitteeById(req, COMMITTEE_UID)).total_members).toBe(12);
    });

    it('strips a chat_webhook_url that unexpectedly shows up on the base committee resource too — defense-in-depth beyond the settings-resource source', async () => {
      proxyRequest
        .mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1', chat_webhook_url: VALID_WEBHOOK_URL })
        .mockResolvedValueOnce({ has_chat_webhook: false });

      const result = await service.getCommitteeById(req, COMMITTEE_UID);

      expect('chat_webhook_url' in result).toBe(false);
      // has_slack_webhook is sourced from settings.has_chat_webhook only — a base-resource leak
      // of the raw URL alone must not flip it true.
      expect(result.has_slack_webhook).toBe(false);
    });

    it('never returns chat_webhook_url on the includeProjectMetadata: true (enriched) path — the one actually used by GET /api/committees/:id', async () => {
      // Seeded on the SETTINGS resource, not the base one: the base-resource field is already
      // destructured away at the top of getCommitteeById, before merged/enriched ever exist —
      // seeding it there would make this pass even with the enriched-path strip deleted. Settings
      // is the one source that reaches `merged`/`enriched` unstripped, so it's the only seed that
      // actually exercises the stripChatWebhookUrl(enriched) call this test claims to cover.
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({
        chat_webhook_url: VALID_WEBHOOK_URL,
      });
      enrichWithProjectData.mockImplementationOnce((_req: unknown, items: unknown[]) =>
        Promise.resolve((items as Committee[]).map((item) => ({ ...item, project_slug: 'test-project' })))
      );

      const result = await service.getCommitteeById(req, COMMITTEE_UID, { includeProjectMetadata: true });

      expect('chat_webhook_url' in result).toBe(false);
      expect(result.project_slug).toBe('test-project');
    });

    it('threads requestOptions.bearerToken into the base fetch and settings lookup, never into addAccessToResource (#1903)', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({ has_chat_webhook: false });
      const m2mOptions = { bearerToken: 'm2m-token' };

      await service.getCommitteeById(req, COMMITTEE_UID, { requestOptions: m2mOptions });

      // proxyRequest(req, service, path, method, query, data, customHeaders, options) — options is arg index 7.
      expect(proxyRequest.mock.calls[0][7]).toBe(m2mOptions); // GET /committees/:id
      expect(proxyRequest.mock.calls[1][7]).toBe(m2mOptions); // GET /committees/:id/settings
      expect(addAccessToResource).toHaveBeenCalledWith(req, expect.objectContaining({ uid: COMMITTEE_UID }), 'committee');
    });

    it('does not run the auditor check or return the field when includeAuditor is not requested', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({ has_chat_webhook: false });

      const result = await service.getCommitteeById(req, COMMITTEE_UID);

      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
      expect('auditor' in result).toBe(false);
    });

    it('sets auditor: true for a writer without running the check — writer implies auditor in the FGA model', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({ has_chat_webhook: false });
      addAccessToResource.mockImplementationOnce((_req: Request, committee: Committee) => Promise.resolve({ ...committee, writer: true }));

      const result = await service.getCommitteeById(req, COMMITTEE_UID, { includeAuditor: true });

      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
      expect(result.auditor).toBe(true);
    });

    it('sets auditor: true when the strict committee#auditor check grants a non-writer (e.g. a team#member auditor)', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({ has_chat_webhook: false });

      const result = await service.getCommitteeById(req, COMMITTEE_UID, { includeAuditor: true });

      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'committee', id: COMMITTEE_UID, access: 'auditor' });
      expect(result.auditor).toBe(true);
    });

    it('sets auditor: false when the strict check runs clean and finds no grant', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({ has_chat_webhook: false });
      checkSingleAccessStrict.mockResolvedValueOnce(false);

      const result = await service.getCommitteeById(req, COMMITTEE_UID, { includeAuditor: true });

      expect(result.auditor).toBe(false);
    });

    it('omits auditor and warns when the strict check rejects — a transient failure is never a false denial', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({ has_chat_webhook: false });
      checkSingleAccessStrict.mockRejectedValueOnce(new Error('fga unavailable'));
      vi.mocked(logger.warning).mockClear();

      const result = await service.getCommitteeById(req, COMMITTEE_UID, { includeAuditor: true });

      expect('auditor' in result).toBe(false);
      expect(logger.warning).toHaveBeenCalledWith(req, 'get_committee_by_id', 'auditor check failed, skipping field', {
        committee_uid: COMMITTEE_UID,
        err: expect.any(Error),
      });
    });

    it('resolves writer with the strict check when strictWriter is requested (#5731)', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({ has_chat_webhook: false });
      checkSingleAccessStrict.mockResolvedValueOnce(false);

      const result = await service.getCommitteeById(req, COMMITTEE_UID, { strictWriter: true });

      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'committee', id: COMMITTEE_UID, access: 'writer' });
      expect(addAccessToResource).not.toHaveBeenCalled();
      expect(result.writer).toBe(false);
    });

    it('propagates a strict writer-check failure instead of answering writer: false (#5731)', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }).mockResolvedValueOnce({ has_chat_webhook: false });
      checkSingleAccessStrict.mockRejectedValueOnce(new Error('fga unavailable'));

      await expect(service.getCommitteeById(req, COMMITTEE_UID, { strictWriter: true })).rejects.toThrow('fga unavailable');
    });
  });

  describe('resolveCommitteeUid', () => {
    const COMMITTEE_UUID = '7cad5a8d-19d0-41a4-81a6-043453daf9ee';

    it('returns a UUID unchanged without querying', async () => {
      const result = await service.resolveCommitteeUid(req, COMMITTEE_UUID);

      expect(result).toBe(COMMITTEE_UUID);
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('resolves a vanity slug via sso_group_name tag lookup and lowercases the slug', async () => {
      vi.mocked(logger.debug).mockClear();
      proxyRequest.mockResolvedValueOnce(pageOf([{ uid: COMMITTEE_UUID }]));

      const result = await service.resolveCommitteeUid(req, 'My-Group-Slug');

      expect(result).toBe(COMMITTEE_UUID);
      expect(proxyRequest).toHaveBeenCalledOnce();
      expect(proxyRequest.mock.calls[0][2]).toBe('/query/resources');
      expect(proxyRequest.mock.calls[0][4]).toMatchObject({
        type: 'committee',
        tags: 'sso_group_name:my-group-slug',
        page_size: 1,
      });
      expect(logger.debug).toHaveBeenCalledWith(
        req,
        'resolve_committee_uid',
        'Resolved slug to UID',
        expect.objectContaining({ slug: 'My-Group-Slug', committee_uid: COMMITTEE_UUID })
      );
    });

    it('throws ResourceNotFoundError when the slug matches no committee the caller can see', async () => {
      proxyRequest.mockResolvedValueOnce(pageOf([]));

      await expect(service.resolveCommitteeUid(req, 'missing-group')).rejects.toMatchObject({
        statusCode: 404,
        message: "Committee with ID 'missing-group' not found",
      });
    });

    it('uses resourceType Group when the public group path asks for it', async () => {
      proxyRequest.mockResolvedValueOnce(pageOf([]));

      await expect(
        service.resolveCommitteeUid(req, 'missing-group', {
          operation: 'get_public_group_by_id',
          service: 'public_groups_controller',
          path: '/groups/missing-group',
          resourceType: 'Group',
        })
      ).rejects.toMatchObject({
        statusCode: 404,
        message: "Group with ID 'missing-group' not found",
      });
    });
  });

  describe('updateCommittee', () => {
    it('rejects a chat_webhook_url change (409 FEATURE_DISABLED) when the server-side kill switch is off, before touching upstream — independent of WG_WEEKLY_BRIEF_SLACK_FLAG, which is UI-only and never reaches this method', async () => {
      delete process.env[ServerFeatureFlag.WeeklyBriefSlack];

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: VALID_WEBHOOK_URL })).rejects.toMatchObject({
        statusCode: 409,
        code: 'FEATURE_DISABLED',
      });

      expect(fetchWithETag).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('does not gate updates that omit chat_webhook_url on the kill switch', async () => {
      delete process.env[ServerFeatureFlag.WeeklyBriefSlack];
      fetchWithETag.mockResolvedValueOnce({ data: { uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }, etag: 'etag-1' });
      updateWithETag.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Updated', project_uid: 'project-1' });

      await expect(service.updateCommittee(req, COMMITTEE_UID, { name: 'Updated' })).resolves.toMatchObject({ uid: COMMITTEE_UID });
    });

    it('rejects any chat_webhook_url change during impersonation (403 IMPERSONATION_READ_ONLY), before touching upstream — even a well-formed URL, and even a clear (null)', async () => {
      isImpersonating.mockReturnValue(true);

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: VALID_WEBHOOK_URL })).rejects.toMatchObject({
        statusCode: 403,
        code: 'IMPERSONATION_READ_ONLY',
      });
      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: null })).rejects.toMatchObject({
        statusCode: 403,
        code: 'IMPERSONATION_READ_ONLY',
      });

      expect(fetchWithETag).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('does not block other fields during impersonation — only chat_webhook_url is guarded', async () => {
      isImpersonating.mockReturnValue(true);
      fetchWithETag.mockResolvedValueOnce({ data: { uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }, etag: 'etag-1' });
      updateWithETag.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Updated', project_uid: 'project-1' });

      await expect(service.updateCommittee(req, COMMITTEE_UID, { name: 'Updated' })).resolves.toMatchObject({ uid: COMMITTEE_UID });
    });

    it('sends repository and website to the core PUT as separate fields', async () => {
      fetchWithETag.mockResolvedValueOnce({
        data: { uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1', website: 'https://example.org', repository: null },
        etag: 'etag-1',
      });
      updateWithETag.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' });

      await service.updateCommittee(req, COMMITTEE_UID, { repository: 'https://github.com/org/repo' });

      expect(updateWithETag).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        `/committees/${COMMITTEE_UID}`,
        'etag-1',
        expect.objectContaining({ website: 'https://example.org', repository: 'https://github.com/org/repo' }),
        'update_committee'
      );
    });

    it('throws a typed 502 (not an untyped 500, and not a silent success) when updateWithETag returns a null body', async () => {
      fetchWithETag.mockResolvedValueOnce({ data: { uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }, etag: 'etag-1' });
      updateWithETag.mockResolvedValueOnce(null);

      await expect(service.updateCommittee(req, COMMITTEE_UID, { name: 'Updated' })).rejects.toMatchObject({
        statusCode: 502,
        code: 'UPSTREAM_INVALID_RESPONSE',
      });
    });

    it('throws a typed 502 when the no-core-update GET fallback returns a null body, but only after the settings write it must not block already ran', async () => {
      proxyRequest.mockResolvedValueOnce(null); // response-shaping GET (no core fields to update)
      fetchWithETag.mockResolvedValueOnce({ data: {}, etag: 'etag-settings' }); // updateCommitteeSettings' own fetch
      updateWithETag.mockResolvedValueOnce({}); // updateCommitteeSettings' own PUT

      await expect(service.updateCommittee(req, COMMITTEE_UID, { business_email_required: true })).rejects.toMatchObject({
        statusCode: 502,
        code: 'UPSTREAM_INVALID_RESPONSE',
      });

      // The guard is checked after the settings update specifically so an empty
      // response-shaping GET can't block an otherwise-successful settings write.
      expect(updateWithETag).toHaveBeenCalledOnce();
    });

    it('rejects a chat_webhook_url change (403 NOT_PROJECT_WRITER) when the caller is a committee writer but not a project writer — choosing the Slack destination must require the same authorization as sending to it, and rejects the whole save, not just the webhook field', async () => {
      fetchWithETag.mockResolvedValueOnce({ data: { uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }, etag: 'etag-1' });
      checkSingleAccessStrict.mockResolvedValueOnce(false);

      // chat_channel (core) and member_visibility (settings) alongside chat_webhook_url — pins
      // the client-facing toast's claim that nothing on this save persisted, not just the
      // webhook: both updateWithETag call sites (core PUT and settings PUT) go through the same
      // mocked function, so a single "not called" assertion covers both.
      await expect(
        service.updateCommittee(req, COMMITTEE_UID, {
          chat_webhook_url: VALID_WEBHOOK_URL,
          chat_channel: '#general',
          member_visibility: CommitteeMemberVisibility.BASIC_PROFILE,
        })
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'NOT_PROJECT_WRITER',
      });

      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'project', id: 'project-1', access: 'writer_guard' });
      expect(updateWithETag).not.toHaveBeenCalled();
    });

    it('authorizes the webhook against the effective post-update project when the same PUT also moves the committee (project_uid) — a writer of only the old project must not pair the move with a webhook they control', async () => {
      fetchWithETag.mockResolvedValueOnce({ data: { uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-a' }, etag: 'etag-1' });
      // The rejection itself isn't what pins the fix — the toHaveBeenCalledWith below is: the
      // check must target the incoming project-b (committeeData.project_uid), not the
      // committee's current project-a, which is what the pre-fix code passed.
      checkSingleAccessStrict.mockResolvedValueOnce(false);

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: VALID_WEBHOOK_URL, project_uid: 'project-b' })).rejects.toMatchObject({
        statusCode: 403,
        code: 'NOT_PROJECT_WRITER',
      });

      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'project', id: 'project-b', access: 'writer_guard' });
      expect(updateWithETag).not.toHaveBeenCalled();
    });

    it('does not run the project-writer check for updates that omit chat_webhook_url', async () => {
      fetchWithETag.mockResolvedValueOnce({ data: { uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }, etag: 'etag-1' });
      updateWithETag.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Updated', project_uid: 'project-1' });

      await expect(service.updateCommittee(req, COMMITTEE_UID, { name: 'Updated' })).resolves.toMatchObject({ uid: COMMITTEE_UID });

      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
    });

    it('rejects a chat_webhook_url that does not match the hooks.slack.com pattern, before touching upstream', async () => {
      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: 'https://evil.example.com/x' })).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(fetchWithETag).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it("rejects non-string chat_webhook_url JSON values (false, 0, objects) with a 400 before any write — the declared string|null type doesn't stop a raw req.body cast, and a truthiness-only check would otherwise let falsy non-strings skip the pattern test entirely", async () => {
      for (const badValue of [false, 0, { url: VALID_WEBHOOK_URL }]) {
        await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: badValue as unknown as string })).rejects.toMatchObject({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
        });
      }

      expect(fetchWithETag).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('rejects a chat_webhook_url longer than CHAT_WEBHOOK_URL_MAX_LENGTH, even if it otherwise matches the pattern, before touching upstream', async () => {
      const overLongUrl = `https://hooks.slack.com/services/T000/B000/${'X'.repeat(500)}`;

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: overLongUrl })).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(fetchWithETag).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('rejects a webhook-only change (403 NOT_PROJECT_WRITER) with no other core or settings field, before any write — the project-writer check must not depend on another core field being present to trigger it', async () => {
      // No core field in this payload, so the old (pre-LFXV2-3094) code path would have skipped
      // the authorization check entirely by going straight to the no-core-update GET fallback.
      // The webhook-only branch must fetch project_uid and run the same check regardless.
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }); // webhook-only branch's committee GET
      checkSingleAccessStrict.mockResolvedValueOnce(false);

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: VALID_WEBHOOK_URL })).rejects.toMatchObject({
        statusCode: 403,
        code: 'NOT_PROJECT_WRITER',
      });

      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'project', id: 'project-1', access: 'writer_guard' });
      expect(fetchWithETag).not.toHaveBeenCalled();
      expect(updateWithETag).not.toHaveBeenCalled();
    });

    it('throws a typed 404 (not a misleading 403 NOT_PROJECT_WRITER, and before any write) for a webhook-only change on a committee that no longer exists', async () => {
      // The webhook-only branch's committee GET resolves null (deleted/nonexistent committee).
      // Thrown immediately, before the authorization check and before updateCommitteeSettings —
      // deferring to the generic response-shaping guard further down would let the settings
      // write (including the webhook itself) commit with no project-writer check at all, since
      // assertWebhookChangeAuthorized never runs without a project_uid to check against.
      proxyRequest.mockResolvedValueOnce(null); // webhook-only branch's committee GET

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: VALID_WEBHOOK_URL })).rejects.toMatchObject({
        statusCode: 404,
      });

      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
      expect(fetchWithETag).not.toHaveBeenCalled();
      expect(updateWithETag).not.toHaveBeenCalled();
    });

    it('accepts a well-formed hooks.slack.com URL, PUTting it through the settings endpoint (not the base committee PUT)', async () => {
      // Webhook-only payload — no core field — so this goes through the settings-only branch: a
      // plain GET for project_uid/response-shaping, then the settings fetchWithETag/updateWithETag
      // pair. No read-back confirmation GET — the upstream schema (LFXV2-3094/#177) is merged and
      // deployed, so a normal updateWithETag failure already surfaces correctly on its own.
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }); // webhook-only branch's committee GET
      fetchWithETag.mockResolvedValueOnce({ data: {}, etag: 'settings-etag-1' }); // updateCommitteeSettings' own fetch
      updateWithETag.mockResolvedValueOnce(undefined); // updateCommitteeSettings' own PUT

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: VALID_WEBHOOK_URL })).resolves.toMatchObject({ uid: COMMITTEE_UID });

      // Pins the actual contract this PR is about: chat_webhook_url must land in the SETTINGS
      // PUT body, not the base committee PUT — a regression that dropped it from the settings
      // body or hit the wrong resource would otherwise still pass every other test here.
      expect(updateWithETag).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        `/committees/${COMMITTEE_UID}/settings`,
        'settings-etag-1',
        expect.objectContaining({ chat_webhook_url: VALID_WEBHOOK_URL }),
        'update_committee_settings'
      );
    });

    it('never echoes has_chat_webhook (upstream read-only computed field) back in the settings PUT body, even though it rides in via the current-settings fetch', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' });
      fetchWithETag.mockResolvedValueOnce({
        data: { business_email_required: false, has_chat_webhook: true },
        etag: 'settings-etag-1',
      });
      updateWithETag.mockResolvedValueOnce(undefined);

      await service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: VALID_WEBHOOK_URL });

      const settingsPutBody = updateWithETag.mock.calls[0][4];
      expect('has_chat_webhook' in settingsPutBody).toBe(false);
      // Confirms the strip targets only has_chat_webhook — a real current setting alongside it
      // must still survive into the PUT body unchanged.
      expect(settingsPutBody.business_email_required).toBe(false);
    });

    it('accepts a combined core-field + webhook change, PUTting the core fields to the base resource and chat_webhook_url to settings', async () => {
      // The production UI (committee-settings-tab.component.ts) always sends chat_channel/
      // join_mode/website alongside chat_webhook_url in one save — this is the actual happy path
      // that reaches upstream, not the webhook-only branch alone. Every other core+webhook test
      // above only covers the authorization-failure side of this branch.
      fetchWithETag.mockResolvedValueOnce({ data: { uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }, etag: 'core-etag-1' });
      updateWithETag.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1', chat_channel: '#general' }); // core PUT
      fetchWithETag.mockResolvedValueOnce({ data: {}, etag: 'settings-etag-1' }); // updateCommitteeSettings' own fetch
      updateWithETag.mockResolvedValueOnce(undefined); // updateCommitteeSettings' own PUT

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_channel: '#general', chat_webhook_url: VALID_WEBHOOK_URL })).resolves.toMatchObject({
        uid: COMMITTEE_UID,
        chat_channel: '#general',
      });

      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'project', id: 'project-1', access: 'writer_guard' });
      expect(updateWithETag).toHaveBeenNthCalledWith(
        1,
        req,
        'LFX_V2_SERVICE',
        `/committees/${COMMITTEE_UID}`,
        'core-etag-1',
        expect.objectContaining({ chat_channel: '#general' }),
        'update_committee'
      );
      expect(updateWithETag).toHaveBeenNthCalledWith(
        2,
        req,
        'LFX_V2_SERVICE',
        `/committees/${COMMITTEE_UID}/settings`,
        'settings-etag-1',
        expect.objectContaining({ chat_webhook_url: VALID_WEBHOOK_URL }),
        'update_committee_settings'
      );
    });

    it('never returns chat_webhook_url on the response even if upstream happens to echo it back', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1', chat_webhook_url: VALID_WEBHOOK_URL });
      fetchWithETag.mockResolvedValueOnce({ data: {}, etag: 'settings-etag-1' });
      updateWithETag.mockResolvedValueOnce(undefined);

      const result = await service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: VALID_WEBHOOK_URL });

      expect('chat_webhook_url' in result).toBe(false);
    });

    it('does not run the webhook-only branch when chat_webhook_url is not part of the update', async () => {
      fetchWithETag.mockResolvedValueOnce({ data: { uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }, etag: 'etag-1' });
      updateWithETag.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Updated', project_uid: 'project-1' });

      await service.updateCommittee(req, COMMITTEE_UID, { name: 'Updated' });

      // The webhook-only branch's committee GET is the only bare proxyRequest call site in this
      // flow — its absence proves the branch was skipped.
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it("sends an empty-string chat_webhook_url through to the settings PUT payload as-is — upstream treats null/omitted as preserve, only '' as clear", async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' });
      fetchWithETag.mockResolvedValueOnce({ data: {}, etag: 'settings-etag-1' });
      updateWithETag.mockResolvedValueOnce(undefined);

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: '' })).resolves.toMatchObject({ uid: COMMITTEE_UID });

      expect(updateWithETag).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        `/committees/${COMMITTEE_UID}/settings`,
        'settings-etag-1',
        expect.objectContaining({ chat_webhook_url: '' }),
        'update_committee_settings'
      );
    });

    it("normalizes an explicit null chat_webhook_url to '' in the settings PUT payload too — a caller sending null to THIS API means clear, same as '', even though upstream's own null means preserve", async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' });
      fetchWithETag.mockResolvedValueOnce({ data: {}, etag: 'settings-etag-1' });
      updateWithETag.mockResolvedValueOnce(undefined);

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: null })).resolves.toMatchObject({ uid: COMMITTEE_UID });

      expect(updateWithETag).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        `/committees/${COMMITTEE_UID}/settings`,
        'settings-etag-1',
        expect.objectContaining({ chat_webhook_url: '' }),
        'update_committee_settings'
      );
    });

    it('sends chat_webhook_url alongside other settings fields in a single settings PUT when there is no core update', async () => {
      // chat_webhook_url and is_audit_enabled are both settings-routed fields — no core field in
      // this payload, so only ONE PUT happens (settings), not two.
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1' }); // webhook-only branch's committee GET
      fetchWithETag.mockResolvedValueOnce({ data: {}, etag: 'settings-etag-1' });
      updateWithETag.mockResolvedValueOnce(undefined);

      await expect(service.updateCommittee(req, COMMITTEE_UID, { chat_webhook_url: VALID_WEBHOOK_URL, is_audit_enabled: true })).resolves.toMatchObject({
        uid: COMMITTEE_UID,
      });

      expect(updateWithETag).toHaveBeenCalledTimes(1);
      expect(updateWithETag).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        `/committees/${COMMITTEE_UID}/settings`,
        'settings-etag-1',
        expect.objectContaining({ chat_webhook_url: VALID_WEBHOOK_URL, is_audit_enabled: true }),
        'update_committee_settings'
      );
    });
  });

  describe('chat_webhook_url redaction on list/create paths (not just getCommitteeById/updateCommittee)', () => {
    it('getCommittees never returns chat_webhook_url even if the query-service index carries it', async () => {
      proxyRequest.mockResolvedValueOnce(
        pageOf([{ uid: COMMITTEE_UID, chat_webhook_url: VALID_WEBHOOK_URL } as Partial<Committee> & { chat_webhook_url: string }])
      );
      addAccessToResources.mockResolvedValueOnce([
        { uid: COMMITTEE_UID, chat_webhook_url: VALID_WEBHOOK_URL, writer: true } as Committee & { chat_webhook_url: string },
      ]);

      const result = await service.getCommittees(req, { tags: 'project_uid:project-1' }, { skipMailingListEnrichment: true });

      expect(result).toHaveLength(1);
      expect('chat_webhook_url' in result[0]).toBe(false);
    });

    it('getCommitteesByIds never returns chat_webhook_url even if the query-service index carries it', async () => {
      proxyRequest.mockResolvedValueOnce(
        pageOf([{ uid: COMMITTEE_UID, chat_webhook_url: VALID_WEBHOOK_URL } as Partial<Committee> & { chat_webhook_url: string }])
      );

      const result = await service.getCommitteesByIds(req, [COMMITTEE_UID]);

      expect(result.size).toBe(1);
      expect('chat_webhook_url' in (result.get(COMMITTEE_UID) ?? {})).toBe(false);
    });

    it('createCommittee never returns chat_webhook_url even if upstream happens to echo it back', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', chat_webhook_url: VALID_WEBHOOK_URL });

      const result = await service.createCommittee(req, { name: 'Test', category: 'general' });

      expect('chat_webhook_url' in result).toBe(false);
    });

    it('createCommittee strips a chat_webhook_url from the create payload before it reaches upstream — the field is update-only and unvalidated here (no pattern check, no impersonation guard)', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test' });

      await service.createCommittee(req, {
        name: 'Test',
        category: 'general',
        ...({ chat_webhook_url: 'https://evil.example.com/x' } as unknown as Record<string, never>),
      });

      expect(proxyRequest).toHaveBeenCalledOnce();
      const sentBody = proxyRequest.mock.calls[0][5];
      expect(sentBody).not.toHaveProperty('chat_webhook_url');
    });

    it('createCommittee throws a typed 502 (not an untyped 500, and not a silent uid-less success) when upstream returns a null body', async () => {
      proxyRequest.mockResolvedValueOnce(null);

      // Fails loud, not silently: a body-less create response means the committee-service never
      // confirmed anything was created. Resolving with a uid-less object instead would let the
      // controller respond 201 with committee.uid undefined, and the client's post-create flow
      // reads that uid immediately to add members.
      await expect(service.createCommittee(req, { name: 'Test', category: 'general' })).rejects.toMatchObject({
        statusCode: 502,
        code: 'UPSTREAM_INVALID_RESPONSE',
      });
    });

    it('createCommittee throws before attempting the settings update when upstream returns a null body AND a settings field was requested', async () => {
      proxyRequest.mockResolvedValueOnce(null);

      await expect(service.createCommittee(req, { name: 'Test', category: 'general', is_audit_enabled: true })).rejects.toMatchObject({
        statusCode: 502,
        code: 'UPSTREAM_INVALID_RESPONSE',
      });

      // The settings PUT itself must not have been attempted — there's no committee uid to target.
      expect(updateWithETag).not.toHaveBeenCalled();
    });
  });
});

describe('CommitteeService.getCommitteesByIds', () => {
  let service: CommitteeService;

  beforeEach(() => {
    proxyRequest.mockReset();
    vi.mocked(fetchAllQueryResources).mockReset();
    service = new CommitteeService();
  });

  it('returns an empty map without calling upstream when given no uids', async () => {
    const result = await service.getCommitteesByIds(req, []);

    expect(result.size).toBe(0);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('chunks more than 100 uids into separate batched requests, keyed by uid', async () => {
    const firstBatch = Array.from({ length: 100 }, (_, i) => `uid-${i}`);
    const secondBatch = ['uid-100', 'uid-101'];
    const uids = [...firstBatch, ...secondBatch];

    proxyRequest
      .mockResolvedValueOnce(pageOf(firstBatch.map((uid) => ({ uid, project_name: `Project ${uid}` }))))
      .mockResolvedValueOnce(pageOf(secondBatch.map((uid) => ({ uid, project_name: `Project ${uid}` }))));

    const result = await service.getCommitteesByIds(req, uids);

    expect(proxyRequest).toHaveBeenCalledTimes(2);
    expect(proxyRequest.mock.calls[0][4]).toMatchObject({ type: 'committee', filters_or: firstBatch.map((uid) => `uid:${uid}`) });
    expect(proxyRequest.mock.calls[1][4]).toMatchObject({ type: 'committee', filters_or: secondBatch.map((uid) => `uid:${uid}`) });
    expect(result.size).toBe(102);
    expect(result.get('uid-101')?.project_name).toBe('Project uid-101');
  });

  it('propagates a batch failure to the caller rather than failing soft (per failOnPartial callers)', async () => {
    const firstBatch = Array.from({ length: 100 }, (_, i) => `uid-${i}`);
    const secondBatch = ['uid-100'];

    proxyRequest.mockResolvedValueOnce(pageOf(firstBatch.map((uid) => ({ uid, project_name: `Project ${uid}` })))).mockRejectedValueOnce(new Error('boom'));

    await expect(service.getCommitteesByIds(req, [...firstBatch, ...secondBatch])).rejects.toThrow('boom');
    expect(logger.warning).toHaveBeenCalledWith(req, 'get_committees_by_ids', expect.any(String), expect.objectContaining({ batch_size: secondBatch.length }));
  });
});

describe('CommitteeService.getCommitteeBase', () => {
  let service: CommitteeService;
  const COMMITTEE_UID = 'committee-1';

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new CommitteeService();
  });

  it("returns the base committee from a single plain GET, not getCommitteeById's enriched fan-out", async () => {
    proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1', category: 'Board' });

    const result = await service.getCommitteeBase(req, COMMITTEE_UID);

    expect(result).toMatchObject({ uid: COMMITTEE_UID, category: 'Board' });
    // Exactly one upstream call — no settings, no access-check, unlike getCommitteeById.
    expect(proxyRequest).toHaveBeenCalledOnce();
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/committees/${COMMITTEE_UID}`, 'GET', undefined, undefined, undefined, undefined);
  });

  it('forwards requestOptions.bearerToken to the single GET (#1903)', async () => {
    proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, name: 'Test', project_uid: 'project-1', category: 'Board' });

    await service.getCommitteeBase(req, COMMITTEE_UID, { bearerToken: 'm2m-token' });

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/committees/${COMMITTEE_UID}`, 'GET', undefined, undefined, undefined, {
      bearerToken: 'm2m-token',
    });
  });

  it('returns undefined when upstream resolves with no committee body (the empty-body-parses-to-null case, not a 404)', async () => {
    proxyRequest.mockResolvedValueOnce(null);

    const result = await service.getCommitteeBase(req, COMMITTEE_UID);

    expect(result).toBeUndefined();
  });

  it('strips chat_webhook_url before returning — this is a raw-upstream-fetch read path, same invariant as every other Committee-returning method', async () => {
    proxyRequest.mockResolvedValueOnce({ uid: COMMITTEE_UID, category: 'Board', chat_webhook_url: 'https://hooks.slack.com/services/T1/B1/secret' });

    const result = await service.getCommitteeBase(req, COMMITTEE_UID);

    expect(result).not.toHaveProperty('chat_webhook_url');
    expect(result).toMatchObject({ uid: COMMITTEE_UID, category: 'Board' });
  });

  it('propagates a genuine upstream error (e.g. 404) rather than normalizing it to undefined', async () => {
    const upstreamError = MicroserviceError.fromMicroserviceResponse(
      404,
      'Not Found',
      undefined,
      'LFX_V2_SERVICE',
      `/committees/${COMMITTEE_UID}`,
      'get_committee'
    );
    proxyRequest.mockRejectedValueOnce(upstreamError);

    // Identity, not just type/status — proves the exact upstream error propagates rather than
    // getting caught and re-thrown as a freshly constructed lookalike (which a type/status-only
    // assertion couldn't tell apart from this).
    await expect(service.getCommitteeBase(req, COMMITTEE_UID)).rejects.toBe(upstreamError);
  });
});

describe('CommitteeService.getMyPendingInvitations — inviter/expiry mapping', () => {
  let service: CommitteeService;

  const baseInvite = (over: Partial<CommitteeInvite>): CommitteeInvite => ({
    uid: 'invite-1',
    committee_uid: 'committee-1',
    invitee_email: 'invitee@example.com',
    status: 'pending',
    created_at: '2026-01-02T03:04:05Z',
    committee_name: 'Technical Steering Committee',
    ...over,
  });

  // Computed relative to now so the expired-invite filter behaves deterministically regardless of
  // the wall clock (a hardcoded date would flip from future to past over time).
  const futureExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const pastExpiry = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  // fetchAllQueryResources (real impl) unwraps resources[].data, so wrap each invite accordingly.
  const mockInvites = (invites: CommitteeInvite[]): void => {
    proxyRequest.mockResolvedValue({ resources: invites.map((data) => ({ data })) });
  };

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new CommitteeService();
    // Isolate the raw-invite → PendingInvitation mapping from committee/project enrichment.
    (service as unknown as { getCommitteesByIds: unknown }).getCommitteesByIds = vi.fn().mockResolvedValue(new Map());
  });

  it('maps inviter_name and expires_at from a fully populated inviter', async () => {
    mockInvites([
      baseInvite({
        inviter: { name: 'First Last', username: 'first-last', email: 'first.last@example.com', avatar: 'https://cdn.example.com/avatar.png' },
        expires_at: futureExpiry,
      }),
    ]);

    const [row] = await service.getMyPendingInvitations(req, 'invitee@example.com');

    expect(row.inviter_name).toBe('First Last');
    expect(row.expires_at).toBe(futureExpiry);
  });

  it('falls back to the username for a username-only partial inviter, and keeps expires_at', async () => {
    mockInvites([
      baseInvite({
        inviter: { username: 'first-last' },
        expires_at: futureExpiry,
      }),
    ]);

    const [row] = await service.getMyPendingInvitations(req, 'invitee@example.com');

    expect(row.inviter_name).toBe('first-last');
    expect(row.expires_at).toBe(futureExpiry);
  });

  it('maps both to null on legacy invites missing inviter and expiry', async () => {
    mockInvites([baseInvite({})]);

    const [row] = await service.getMyPendingInvitations(req, 'invitee@example.com');

    expect(row.inviter_name).toBeNull();
    expect(row.expires_at).toBeNull();
  });

  it('falls back to the username when the inviter name is whitespace-only', async () => {
    mockInvites([baseInvite({ inviter: { name: '   ', username: 'first-last' } })]);

    const [row] = await service.getMyPendingInvitations(req, 'invitee@example.com');

    expect(row.inviter_name).toBe('first-last');
  });

  it('maps inviter_name to null when both name and username are absent', async () => {
    mockInvites([baseInvite({ inviter: { email: 'first.last@example.com' } })]);

    const [row] = await service.getMyPendingInvitations(req, 'invitee@example.com');

    expect(row.inviter_name).toBeNull();
  });

  it('excludes an invite whose expiry has passed (accept would be rejected upstream)', async () => {
    mockInvites([baseInvite({ uid: 'expired-invite', expires_at: pastExpiry })]);

    const rows = await service.getMyPendingInvitations(req, 'invitee@example.com');

    expect(rows).toHaveLength(0);
  });

  it('keeps invites with no expiry or an unparseable expiry, dropping only the expired one', async () => {
    mockInvites([
      baseInvite({ uid: 'legacy-no-expiry' }),
      baseInvite({ uid: 'unparseable-expiry', expires_at: 'not-a-date' }),
      baseInvite({ uid: 'expired', expires_at: pastExpiry }),
    ]);

    const rows = await service.getMyPendingInvitations(req, 'invitee@example.com');

    expect(rows.map((r) => r.uid).sort()).toEqual(['legacy-no-expiry', 'unparseable-expiry']);
  });

  it('maps project_name and project_logo_url from the batched project enrichment', async () => {
    mockInvites([baseInvite({})]);
    (service as unknown as { getCommitteesByIds: unknown }).getCommitteesByIds = vi
      .fn()
      .mockResolvedValue(new Map([['committee-1', { uid: 'committee-1', name: 'TSC', project_uid: 'project-1' }]]));
    enrichWithProjectData.mockResolvedValueOnce([
      { uid: 'committee-1', project_uid: 'project-1', project_name: 'Example Project', project_logo_url: 'https://cdn.example.com/logo.svg' },
    ]);

    const [row] = await service.getMyPendingInvitations(req, 'invitee@example.com');

    expect(row.project_name).toBe('Example Project');
    expect(row.project_logo_url).toBe('https://cdn.example.com/logo.svg');
  });

  it('maps project_logo_url to null when the project lookup returned no logo', async () => {
    mockInvites([baseInvite({})]);
    (service as unknown as { getCommitteesByIds: unknown }).getCommitteesByIds = vi
      .fn()
      .mockResolvedValue(new Map([['committee-1', { uid: 'committee-1', name: 'TSC', project_uid: 'project-1' }]]));
    enrichWithProjectData.mockResolvedValueOnce([{ uid: 'committee-1', project_uid: 'project-1', project_name: '', project_logo_url: '' }]);

    const [row] = await service.getMyPendingInvitations(req, 'invitee@example.com');

    expect(row.project_logo_url).toBeNull();
  });
});

describe.each(['getCommitteeMembers', 'getCommitteeInvites'] as const)('CommitteeService.%s — complete import snapshots', (method) => {
  beforeEach(async () => {
    proxyRequest.mockReset();
    const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
    vi.mocked(fetchAllQueryResources).mockReset().mockImplementation(actual.fetchAllQueryResources);
  });

  it('fetches every page and consumes the import-only flag without mutating caller filters', async () => {
    const first = { uid: 'record-1' };
    const second = { uid: 'record-2' };
    const query = { require_complete: 'true', name: 'Example', page_size: '1', page_token: 'ignored' };
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: first }], page_token: 'next-page' }).mockResolvedValueOnce({ resources: [{ data: second }] });

    expect(await new CommitteeService()[method](req, 'committee-1', query)).toEqual([first, second]);
    expect(proxyRequest.mock.calls.map((call) => call[4])).toEqual([
      {
        type: method === 'getCommitteeMembers' ? 'committee_member' : 'committee_invite',
        tags: 'committee_uid:committee-1',
        name: 'Example',
        ...(method === 'getCommitteeMembers' && { page_size: 1000 }),
      },
      {
        type: method === 'getCommitteeMembers' ? 'committee_member' : 'committee_invite',
        tags: 'committee_uid:committee-1',
        name: 'Example',
        ...(method === 'getCommitteeMembers' && { page_size: 1000 }),
        page_token: 'next-page',
      },
    ]);
    expect(query).toEqual({ require_complete: 'true', name: 'Example', page_size: '1', page_token: 'ignored' });
  });

  it('rejects the whole import snapshot when a later page exhausts server-error retries', async () => {
    const failure = Object.assign(new Error('later page unavailable'), { status: 503 });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: { uid: 'record-1' } }], page_token: 'next-page' }).mockRejectedValue(failure);

    await expect(new CommitteeService()[method](req, 'committee-1', { require_complete: 'true' })).rejects.toBe(failure);
    expect(proxyRequest).toHaveBeenCalledTimes(4);
    for (const call of proxyRequest.mock.calls.slice(1)) {
      expect(call[4]).toMatchObject({ page_token: 'next-page' });
      expect(call[4]).not.toHaveProperty('require_complete');
    }
  });

  it.each([undefined, 'false', ['true']])('preserves ordinary partial-result behavior for require_complete=%j', async (flag) => {
    const first = { uid: 'record-1' };
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: first }], page_token: 'next-page' }).mockRejectedValueOnce(new Error('later page unavailable'));

    expect(await new CommitteeService()[method](req, 'committee-1', { require_complete: flag })).toEqual([first]);
    expect(proxyRequest).toHaveBeenCalledTimes(2);
    expect(proxyRequest.mock.calls[0][4]).not.toHaveProperty('require_complete');
  });
});

describe('CommitteeService.getCommitteeMembers — internal strict pagination', () => {
  it('does not let the HTTP flag disable an internal strict caller', async () => {
    proxyRequest.mockReset();
    const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
    vi.mocked(fetchAllQueryResources).mockReset().mockImplementation(actual.fetchAllQueryResources);
    const failure = new Error('later page unavailable');
    proxyRequest.mockResolvedValueOnce({ resources: [], page_token: 'next-page' }).mockRejectedValueOnce(failure);

    await expect(new CommitteeService().getCommitteeMembers(req, 'committee-1', { require_complete: 'false' }, { failOnPartial: true })).rejects.toBe(failure);
  });
  it('loads a complete roster exceeding 5,000 records using supported page sizes', async () => {
    proxyRequest.mockReset();
    const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
    vi.mocked(fetchAllQueryResources).mockReset().mockImplementation(actual.fetchAllQueryResources);
    proxyRequest.mockImplementation(async (_req, _service, _path, _method, params) => {
      const page = Number(params.page_token ?? 0);
      return {
        resources: Array.from({ length: 1000 }, (_, index) => ({ data: { uid: `member-${page * 1000 + index}` } })),
        ...(page < 5 && { page_token: String(page + 1) }),
      };
    });
    const rows = await new CommitteeService().getCommitteeMembers(req, 'committee-1', { require_complete: 'true', page_size: '1' });
    expect(rows).toHaveLength(6000);
    expect(rows.at(-1)?.uid).toBe('member-5999');
    expect(proxyRequest).toHaveBeenCalledTimes(6);
    expect(proxyRequest.mock.calls.every((call) => call[4].page_size === 1000)).toBe(true);
  });

  it('still rejects a continuing strict roster at the 100-page cap', async () => {
    proxyRequest.mockReset();
    const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
    vi.mocked(fetchAllQueryResources).mockReset().mockImplementation(actual.fetchAllQueryResources);
    proxyRequest.mockImplementation(async (_req, _service, _path, _method, params) => ({
      resources: [{ data: { uid: `member-${params.page_token ?? 'first'}` } }],
      page_token: String(Number(params.page_token ?? 0) + 1),
    }));
    await expect(new CommitteeService().getCommitteeMembers(req, 'committee-1', { require_complete: 'true' })).rejects.toMatchObject({
      code: 'QUERY_SERVICE_PAGINATION_LIMIT',
      statusCode: 502,
    });
    expect(proxyRequest).toHaveBeenCalledTimes(100);
    expect(proxyRequest.mock.calls.every((call) => call[4].page_size === 1000)).toBe(true);
  });
});

describe('CommitteeService.getCommitteeMembers — requestOptions threading (#1903)', () => {
  let service: CommitteeService;
  const COMMITTEE_UID = 'committee-1';

  beforeEach(() => {
    proxyRequest.mockReset();
    vi.mocked(fetchAllQueryResources).mockReset();
    service = new CommitteeService();
  });

  it('threads requestOptions.bearerToken onto every page of the underlying query-service fetch', async () => {
    const m2mOptions = { bearerToken: 'm2m-token' };
    proxyRequest
      .mockResolvedValueOnce({ resources: [{ id: 'committee_member:1', data: { uid: '1' } }], page_token: 'next-page' })
      .mockResolvedValueOnce({ resources: [{ id: 'committee_member:2', data: { uid: '2' } }], page_token: undefined });

    const result = await service.getCommitteeMembers(req, COMMITTEE_UID, {}, {}, m2mOptions);

    expect(result).toHaveLength(2);
    expect(proxyRequest).toHaveBeenCalledTimes(2);
    // proxyRequest(req, service, path, method, query, data, customHeaders, options) — options is arg index 7.
    expect(proxyRequest.mock.calls[0][7]).toBe(m2mOptions);
    expect(proxyRequest.mock.calls[1][7]).toBe(m2mOptions);
  });

  it('omits requestOptions (falls back to req.bearerToken) when not passed', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [], page_token: undefined });

    await service.getCommitteeMembers(req, COMMITTEE_UID);

    expect(proxyRequest.mock.calls[0][7]).toBeUndefined();
  });
});

describe('CommitteeService.getMyApplication', () => {
  let service: CommitteeService;
  const COMMITTEE_UID = 'committee-1';

  beforeEach(() => {
    proxyRequest.mockReset();
    vi.mocked(fetchAllQueryResources).mockReset();
    vi.mocked(getEffectiveEmail).mockReturnValue('user@example.com');
    service = new CommitteeService();
  });

  it('returns null when no pending application exists for the committee', async () => {
    // fetchAllQueryResources yields an empty page — no application on record.
    proxyRequest.mockResolvedValueOnce({ resources: [], page_token: undefined });

    const result = await service.getMyApplication(req, COMMITTEE_UID);

    expect(result).toBeNull();
    expect(proxyRequest).toHaveBeenCalledOnce();
    expect(proxyRequest.mock.calls[0][4]).toMatchObject({
      type: 'committee_application',
      tags_all: [`committee_uid:${COMMITTEE_UID}`, 'applicant_email:user@example.com'],
    });
  });

  it('returns the most-recent pending application when one exists', async () => {
    const older = { uid: 'app-old', status: 'pending', created_at: '2025-01-01T00:00:00Z' };
    const newer = { uid: 'app-new', status: 'pending', created_at: '2025-06-01T00:00:00Z' };

    proxyRequest.mockResolvedValueOnce({
      resources: [
        { id: 'committee_application:app-old', data: older },
        { id: 'committee_application:app-new', data: newer },
      ],
      page_token: undefined,
    });

    const result = await service.getMyApplication(req, COMMITTEE_UID);

    expect(result?.uid).toBe('app-new');
  });

  it('returns null when the caller has no resolvable email (getEffectiveEmail returns null)', async () => {
    vi.mocked(getEffectiveEmail).mockReturnValue(null);

    const result = await service.getMyApplication(req, COMMITTEE_UID);

    // Should bail out immediately without touching the microservice.
    expect(result).toBeNull();
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('propagates a page-2 failure (failOnPartial: true) rather than returning a partial list', async () => {
    // First page succeeds; second fails — failOnPartial must surface the error.
    proxyRequest
      .mockResolvedValueOnce({
        resources: [{ id: 'committee_application:app-1', data: { uid: 'app-1', status: 'pending', created_at: '2025-01-01T00:00:00Z' } }],
        page_token: 'next',
      })
      .mockRejectedValueOnce(new Error('upstream failure'));

    await expect(service.getMyApplication(req, COMMITTEE_UID)).rejects.toThrow('upstream failure');
  });
});

describe('CommitteeService.getMyApplications — project enrichment', () => {
  let service: CommitteeService;
  let getCommitteeById: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    proxyRequest.mockReset();
    vi.mocked(fetchAllQueryResources).mockReset();
    vi.mocked(getEffectiveEmail).mockReturnValue('user@example.com');
    service = new CommitteeService();
    getCommitteeById = vi.fn();
    (service as unknown as { getCommitteeById: unknown }).getCommitteeById = getCommitteeById;
  });

  const mockApplications = (applications: Partial<CommitteeJoinApplication>[]): void => {
    vi.mocked(fetchAllQueryResources).mockResolvedValueOnce(applications as CommitteeJoinApplication[]);
  };

  it('carries project_name and project_logo_url from the enriched committee', async () => {
    mockApplications([{ uid: 'app-1', committee_uid: 'committee-1', status: 'pending', created_at: '2025-01-01T00:00:00Z' }]);
    getCommitteeById.mockResolvedValueOnce({
      name: 'TSC',
      is_foundation: true,
      project_slug: 'example',
      project_name: 'Example Foundation',
      project_logo_url: 'https://cdn.example.com/logo.svg',
    });

    const [row] = await service.getMyApplications(req);

    expect(getCommitteeById).toHaveBeenCalledWith(req, 'committee-1', { includeProjectMetadata: true });
    expect(row).toMatchObject({ committee_name: 'TSC', project_name: 'Example Foundation', project_logo_url: 'https://cdn.example.com/logo.svg' });
  });

  it('leaves project fields absent when enrichment returned empty strings or the lookup failed', async () => {
    mockApplications([
      { uid: 'app-1', committee_uid: 'committee-1', status: 'pending', created_at: '2025-01-01T00:00:00Z' },
      { uid: 'app-2', committee_uid: 'committee-2', status: 'pending', created_at: '2025-01-01T00:00:00Z' },
    ]);
    getCommitteeById.mockImplementation(async (_req: Request, uid: string) => {
      if (uid === 'committee-2') {
        throw new Error('forbidden');
      }
      return { name: 'TSC', project_name: '', project_logo_url: '' };
    });

    const rows = await service.getMyApplications(req);

    for (const row of rows) {
      expect(row.project_name).toBeUndefined();
      expect(row.project_logo_url).toBeUndefined();
    }
    expect(rows.find((r) => r.uid === 'app-2')?.committee_name).toBe('committee-2');
  });
});

describe('CommitteeService.getManagedPendingApplications', () => {
  let service: CommitteeService;
  const application = (committeeUid: string, uid = 'request'): CommitteeJoinApplication => ({
    uid,
    committee_uid: committeeUid,
    applicant_email: 'applicant@example.com',
    status: 'pending',
    created_at: '2026-01-01T00:00:00Z',
  });
  const applicationPage = (applications: CommitteeJoinApplication[], pageToken?: string): QueryServiceResponse<CommitteeJoinApplication> => ({
    resources: applications.map((data) => ({ type: 'committee_application', id: `committee_application:${data.uid}`, data })),
    page_token: pageToken,
  });
  const reviewer = { username: 'synthetic-reviewer', email: 'reviewer@example.com', name: 'Reviewer' };
  const otherWriter = { username: 'other-writer', email: 'other@example.com', name: 'Other' };
  // Groups whose own roster omits the caller — they only reach writer access through inheritance.
  const inheritedOnly = new Set<string>();
  const rosterFor = (uid: string) => ({ writers: inheritedOnly.has(uid) ? [otherWriter] : [reviewer] });
  const isLiveRead = (call: unknown[]) => String(call[2]).includes('/applications/');
  const prime = (applications: CommitteeJoinApplication[]) => {
    checkAccessStrict.mockResolvedValue(new Map(applications.map((app) => [`${app.committee_uid}#writer`, true])));
    proxyRequest.mockImplementation((_req: Request, _service: string, path: string, _method: string, params?: Record<string, unknown>) => {
      const settings = path.match(/^\/committees\/([^/]+)\/settings$/);
      if (settings) return Promise.resolve(rosterFor(settings[1]));
      if (params?.['type'] === 'committee_application') return Promise.resolve(applicationPage(applications));
      if (params?.['type'] === 'committee') {
        return Promise.resolve(pageOf([...new Set(applications.map((app) => app.committee_uid))].map((uid) => ({ uid, name: `Group ${uid}` }))));
      }
      return Promise.resolve(applications.find((app) => path === `/committees/${app.committee_uid}/applications/${app.uid}`));
    });
  };

  beforeEach(async () => {
    proxyRequest.mockReset();
    inheritedOnly.clear();
    getEffectiveUsername.mockReturnValue('synthetic-reviewer');
    getEffectiveEmail.mockReturnValue('reviewer@example.com');
    checkAccessStrict.mockReset().mockResolvedValue(new Map());
    const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
    vi.mocked(fetchAllQueryResources).mockReset().mockImplementation(actual.fetchAllQueryResources);
    service = new CommitteeService();
  });

  it('includes direct roster writers, excludes inherited/applicant/auditor access, and deduplicates composite addresses', async () => {
    const direct = application('direct');
    const inherited = application('inherited'); // Same application UID in another committee remains distinct.
    const sibling = application('direct', 'sibling');
    prime([direct, direct, sibling, inherited, application('applicant'), application('auditor')]);
    inheritedOnly.add('inherited');
    checkAccessStrict.mockResolvedValue(
      new Map([
        ['direct#writer', true],
        ['inherited#writer', true],
        ['applicant#writer', false],
        ['auditor#writer', false],
      ])
    );

    expect(await service.getManagedPendingApplications(req)).toEqual([
      { ...direct, committee_name: 'Group direct' },
      { ...sibling, committee_name: 'Group direct' },
    ]);
    // The roster is read only for groups that already passed the writer access check, and no live read is spent on an inherited-only group.
    const settingsPaths = proxyRequest.mock.calls.filter((call) => String(call[2]).endsWith('/settings')).map((call) => call[2]);
    expect(settingsPaths).toEqual(['/committees/direct/settings', '/committees/inherited/settings']);
    expect(proxyRequest.mock.calls.filter(isLiveRead).map((call) => call.slice(0, 4))).toEqual([
      [req, 'LFX_V2_SERVICE', '/committees/direct/applications/request', 'GET'],
      [req, 'LFX_V2_SERVICE', '/committees/direct/applications/sibling', 'GET'],
    ]);
    expect(proxyRequest.mock.calls.at(-1)?.[4]).toMatchObject({ type: 'committee', filters_or: ['uid:direct'] });
  });

  describe('direct roster match', () => {
    const rosterOf = (writers: unknown[]) => {
      const base = proxyRequest.getMockImplementation()!;
      proxyRequest.mockImplementation((...args: Parameters<typeof base>) =>
        String(args[2]).endsWith('/settings') ? Promise.resolve({ writers }) : base(...args)
      );
    };

    it('matches the caller by email, case-insensitively, when the roster entry has no username', async () => {
      const app = application('manager');
      prime([app]);
      rosterOf([{ username: '', email: 'Reviewer@Example.com', name: 'Reviewer' }]);
      expect((await service.getManagedPendingApplications(req)).map((a) => a.committee_uid)).toEqual(['manager']);
    });

    it('matches the caller by username when the emails differ', async () => {
      prime([application('manager')]);
      rosterOf([{ username: 'Synthetic-Reviewer', email: 'elsewhere@example.com', name: 'Reviewer' }]);
      expect(await service.getManagedPendingApplications(req)).toHaveLength(1);
    });

    it.each([
      ['an empty roster', []],
      ['a roster with only other writers', [{ username: 'other-writer', email: 'other@example.com', name: 'Other' }]],
    ])('excludes the group for %s', async (_label, writers) => {
      prime([application('manager')]);
      rosterOf(writers);
      expect(await service.getManagedPendingApplications(req)).toEqual([]);
      expect(proxyRequest.mock.calls.filter(isLiveRead)).toEqual([]);
    });

    it('treats a settings response with no writers field as an empty roster', async () => {
      prime([application('manager')]);
      const base = proxyRequest.getMockImplementation()!;
      proxyRequest.mockImplementation((...args: Parameters<typeof base>) => (String(args[2]).endsWith('/settings') ? Promise.resolve({}) : base(...args)));
      expect(await service.getManagedPendingApplications(req)).toEqual([]);
    });

    it('shows nothing, without reading any roster, when the caller has no username or email', async () => {
      prime([application('manager')]);
      getEffectiveUsername.mockReturnValue(null);
      getEffectiveEmail.mockReturnValue(null);
      expect(await service.getManagedPendingApplications(req)).toEqual([]);
      expect(proxyRequest.mock.calls.some((call) => String(call[2]).endsWith('/settings'))).toBe(false);
    });

    it.each([403, 404])('drops a group whose roster read returns %s while keeping the others', async (statusCode) => {
      const apps = [application('forbidden'), application('healthy')];
      prime(apps);
      const base = proxyRequest.getMockImplementation()!;
      proxyRequest.mockImplementation((...args: Parameters<typeof base>) =>
        args[2] === '/committees/forbidden/settings' ? Promise.reject(Object.assign(new Error('no access'), { statusCode })) : base(...args)
      );
      expect((await service.getManagedPendingApplications(req)).map((a) => a.committee_uid)).toEqual(['healthy']);
    });

    it('propagates any other roster failure instead of showing a group on a guess', async () => {
      prime([application('manager')]);
      const error = Object.assign(new Error('settings unavailable'), { statusCode: 500 });
      const base = proxyRequest.getMockImplementation()!;
      proxyRequest.mockImplementation((...args: Parameters<typeof base>) => (String(args[2]).endsWith('/settings') ? Promise.reject(error) : base(...args)));
      await expect(service.getManagedPendingApplications(req)).rejects.toBe(error);
    });

    it('forwards the discovery deadline to the roster read', async () => {
      prime([application('manager')]);
      await service.getManagedPendingApplications(req);
      const call = proxyRequest.mock.calls.find((c) => String(c[2]).endsWith('/settings'))!;
      expect(call[7]).toEqual({ deadlineAt: expect.any(Number) });
    });
  });

  it.each([{ applications: [] }, { applications: [application('not-managed')] }])(
    'returns no rows for empty candidates or no managers: %j',
    async ({ applications }) => {
      prime(applications);
      checkAccessStrict.mockResolvedValue(new Map());
      expect(await service.getManagedPendingApplications(req)).toEqual([]);
      expect(proxyRequest).toHaveBeenCalledOnce();
      if (applications.length === 0) expect(checkAccessStrict).not.toHaveBeenCalled();
    }
  );

  it('drains an empty continued page and later pages with the real helper, without caller-email filtering', async () => {
    const first = application('first');
    const later = application('later');
    prime([first, later]);
    proxyRequest
      .mockResolvedValueOnce(applicationPage([], 'second'))
      .mockResolvedValueOnce(applicationPage([first], 'third'))
      .mockResolvedValueOnce(applicationPage([later]));

    expect((await service.getManagedPendingApplications(req)).map((app) => app.committee_uid)).toEqual(['first', 'later']);
    expect(proxyRequest.mock.calls.slice(0, 3).map((call) => call[4])).toEqual([
      { type: 'committee_application', tags_all: ['status:pending'], page_size: 100 },
      { type: 'committee_application', tags_all: ['status:pending'], page_size: 100, page_token: 'second' },
      { type: 'committee_application', tags_all: ['status:pending'], page_size: 100, page_token: 'third' },
    ]);
  });

  it.each([false, true])('propagates an index failure without returning partial rows (later page=%s)', async (laterPage) => {
    const error = new Error('index unavailable');
    if (laterPage) proxyRequest.mockResolvedValueOnce(applicationPage([application('manager')], 'next'));
    proxyRequest.mockRejectedValueOnce(error);
    await expect(service.getManagedPendingApplications(req)).rejects.toBe(error);
    expect(checkAccessStrict).not.toHaveBeenCalled();
  });

  it.each(['approved', 'rejected'] as const)('omits indexed pending applications whose live status is %s', async (status) => {
    const app = application('manager');
    prime([app]);
    proxyRequest
      .mockResolvedValueOnce(applicationPage([app]))
      .mockResolvedValueOnce(rosterFor('manager'))
      .mockResolvedValueOnce({ ...app, status });
    expect(await service.getManagedPendingApplications(req)).toEqual([]);
    expect(proxyRequest).toHaveBeenCalledTimes(3); // Discovery, roster and live read; no metadata fetch for stale candidates.
    expect(proxyRequest.mock.calls.filter(isLiveRead)).toHaveLength(1);
  });

  it('allows a rejected application reinstated as pending under the same UID on the next feed', async () => {
    const app = application('manager');
    prime([app]);
    proxyRequest
      .mockResolvedValueOnce(applicationPage([app]))
      .mockResolvedValueOnce(rosterFor('manager'))
      .mockResolvedValueOnce({ ...app, status: 'rejected' });
    expect(await service.getManagedPendingApplications(req)).toEqual([]);
    const renewed = { ...app, applicant_name: 'Renewed applicant', updated_at: '2026-10-08T00:00:00Z' };
    proxyRequest
      .mockResolvedValueOnce(applicationPage([app]))
      .mockResolvedValueOnce(rosterFor('manager'))
      .mockResolvedValueOnce(renewed);
    expect(await service.getManagedPendingApplications(req)).toEqual([{ ...renewed, committee_name: 'Group manager' }]);
  });

  it.each([{ uid: 'other-request' }, { committee_uid: 'other-group' }])('omits a live response with mismatched identity: %j', async (mismatch) => {
    const app = application('manager');
    prime([app]);
    proxyRequest
      .mockResolvedValueOnce(applicationPage([app]))
      .mockResolvedValueOnce(rosterFor('manager'))
      .mockResolvedValueOnce({ ...app, ...mismatch });
    expect(await service.getManagedPendingApplications(req)).toEqual([]);
    expect(proxyRequest).toHaveBeenCalledTimes(3);
    expect(proxyRequest.mock.calls.filter(isLiveRead)).toHaveLength(1);
  });

  it.each(['statusCode', 'status'])('omits live 403/404 using %s but retains healthy applications', async (statusField) => {
    const apps = [application('revoked'), application('removed'), application('healthy')];
    prime(apps);
    proxyRequest
      .mockResolvedValueOnce(applicationPage(apps))
      .mockResolvedValueOnce(rosterFor('revoked'))
      .mockResolvedValueOnce(rosterFor('removed'))
      .mockResolvedValueOnce(rosterFor('healthy'))
      .mockRejectedValueOnce(Object.assign(new Error('forbidden'), { [statusField]: 403 }))
      .mockRejectedValueOnce(Object.assign(new Error('missing'), { [statusField]: 404 }))
      .mockResolvedValueOnce(apps[2]);
    expect(await service.getManagedPendingApplications(req)).toEqual([{ ...apps[2], committee_name: 'Group healthy' }]);
    expect(proxyRequest.mock.calls.at(-1)?.[4]).toMatchObject({ filters_or: ['uid:healthy'] });
  });

  describe('reviewer context enrichment', () => {
    const withGroupDetails = () => {
      const base = proxyRequest.getMockImplementation()!;
      proxyRequest.mockImplementation((...args: Parameters<typeof base>) =>
        args[4]?.['type'] === 'committee'
          ? Promise.resolve(pageOf([{ uid: 'manager', name: 'Group manager', category: 'Technical Steering Committee' }]))
          : base(...args)
      );
    };

    it('adds the project name, slug, tier and the group category', async () => {
      const app = application('manager');
      prime([app]);
      withGroupDetails();
      enrichWithProjectData.mockImplementationOnce((_req: unknown, items: unknown[]) =>
        Promise.resolve(
          (items as { uid: string }[]).map((item) => ({ ...item, project_name: 'Project Alpha', project_slug: 'project-alpha', is_foundation: false }))
        )
      );

      const result = await service.getManagedPendingApplications(req);
      // The discovery deadline must reach the project lookup so a slow upstream stops, not just stops being awaited.
      expect(enrichWithProjectData).toHaveBeenCalledWith(req, expect.any(Array), { deadlineAt: expect.any(Number) });
      expect(result).toEqual([
        {
          ...app,
          committee_name: 'Group manager',
          project_name: 'Project Alpha',
          project_slug: 'project-alpha',
          is_foundation: false,
          committee_category: 'Technical Steering Committee',
        },
      ]);
    });

    it('treats an empty project name from a failed per-project lookup as absent', async () => {
      prime([application('manager')]);
      enrichWithProjectData.mockImplementationOnce((_req: unknown, items: unknown[]) =>
        Promise.resolve((items as { uid: string }[]).map((item) => ({ ...item, project_name: '' })))
      );

      const [row] = await service.getManagedPendingApplications(req);
      expect(row.project_name).toBeUndefined();
    });

    it('still returns the request, without a project name, when project enrichment fails', async () => {
      const app = application('manager');
      prime([app]);
      enrichWithProjectData.mockRejectedValueOnce(new Error('project lookup down'));

      expect(await service.getManagedPendingApplications(req)).toEqual([{ ...app, committee_name: 'Group manager' }]);
    });

    it('returns the request without a project name when enrichment outlasts the discovery budget', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const app = application('manager');
        prime([app]);
        enrichWithProjectData.mockImplementationOnce(() => new Promise(() => undefined));

        const result = service.getManagedPendingApplications(req);
        await vi.runAllTimersAsync();

        expect(await result).toEqual([{ ...app, committee_name: 'Group manager' }]);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it.each(['statusCode', 'status'])('propagates live 500 using %s instead of returning stale indexed data', async (statusField) => {
    const app = application('manager');
    prime([app]);
    const error = Object.assign(new Error('live unavailable'), { [statusField]: 500 });
    proxyRequest
      .mockResolvedValueOnce(applicationPage([app]))
      .mockResolvedValueOnce(rosterFor('manager'))
      .mockRejectedValueOnce(error);
    await expect(service.getManagedPendingApplications(req)).rejects.toBe(error);
    expect(proxyRequest).toHaveBeenCalledTimes(3);
    expect(proxyRequest.mock.calls.filter(isLiveRead)).toHaveLength(1);
  });

  it('propagates permission failures before any live reads', async () => {
    prime([application('manager')]);
    const error = new Error('permission unavailable');
    checkAccessStrict.mockRejectedValueOnce(error);
    await expect(service.getManagedPendingApplications(req)).rejects.toBe(error);
    expect(proxyRequest).toHaveBeenCalledOnce();
  });

  it('falls back to committee UID only for absent metadata, not a failed name fetch', async () => {
    const app = application('manager');
    prime([app]);
    proxyRequest
      .mockResolvedValueOnce(applicationPage([app]))
      .mockResolvedValueOnce(rosterFor('manager'))
      .mockResolvedValueOnce(app)
      .mockResolvedValueOnce(pageOf([]));
    expect(await service.getManagedPendingApplications(req)).toEqual([{ ...app, committee_name: 'manager' }]);
    const error = new Error('names unavailable');
    proxyRequest
      .mockResolvedValueOnce(applicationPage([app]))
      .mockResolvedValueOnce(rosterFor('manager'))
      .mockResolvedValueOnce(app)
      .mockRejectedValueOnce(error);
    await expect(service.getManagedPendingApplications(req)).rejects.toBe(error);
  });

  it('bounds deferred live reads to ten and returns every row beyond a hundred within the shared budget', async () => {
    const apps = Array.from({ length: 125 }, (_, i) => application('manager', `request-${i}`));
    prime(apps);
    const resolvers: (() => void)[] = [];
    let active = 0;
    let maximumActive = 0;
    const batches = Array.from({ length: Math.ceil(apps.length / 10) }, () => {
      let signal!: () => void;
      const started = new Promise<void>((resolve) => {
        signal = resolve;
      });
      return { started, signal };
    });
    proxyRequest.mockImplementation((_req: Request, _service: string, path: string, _method: string, params?: Record<string, unknown>) => {
      if (params?.['type'] === 'committee_application') return Promise.resolve(applicationPage(apps));
      if (params?.['type'] === 'committee') return Promise.resolve(pageOf([{ uid: 'manager', name: 'Managed group' }]));
      if (path.endsWith('/settings')) return Promise.resolve(rosterFor('manager'));
      const app = apps.find((candidate) => path.endsWith(`/applications/${candidate.uid}`))!;
      active++;
      maximumActive = Math.max(maximumActive, active);
      return new Promise<CommitteeJoinApplication>((resolve) => {
        resolvers.push(() => {
          active--;
          resolve(app);
        });
        if (resolvers.length % 10 === 0 || resolvers.length === apps.length) batches[Math.floor((resolvers.length - 1) / 10)].signal();
      });
    });
    const result = service.getManagedPendingApplications(req);
    for (let batch = 0; batch < batches.length; batch++) {
      await batches[batch].started;
      expect(resolvers).toHaveLength(Math.min((batch + 1) * 10, apps.length));
      expect(active).toBe(Math.min(10, apps.length - batch * 10));
      for (const resolve of resolvers.slice(batch * 10, (batch + 1) * 10)) resolve();
    }
    expect((await result).map((app) => app.uid)).toEqual(apps.map((app) => app.uid));
    expect(maximumActive).toBe(10);
    expect(active).toBe(0);
  });

  it('checks writer access in sequential batches of at most a hundred while retaining inherited managers', async () => {
    const apps = Array.from({ length: 205 }, (_, i) => application(`group-${i}`));
    prime(apps);
    const batches: { ids: string[]; resolve: () => void }[] = [];
    checkAccessStrict.mockImplementation(
      (_req: Request, resources: AccessCheckRequest[]) =>
        new Promise<Map<string, boolean>>((resolve) => {
          batches.push({ ids: resources.map(({ id }) => id), resolve: () => resolve(new Map(resources.map(({ id }) => [`${id}#writer`, true]))) });
        })
    );

    const result = service.getManagedPendingApplications(req);
    for (let index = 0; index < 3; index++) {
      await vi.waitFor(() => expect(batches).toHaveLength(index + 1));
      expect(batches[index].ids).toEqual(apps.slice(index * 100, (index + 1) * 100).map((app) => app.committee_uid));
      expect(proxyRequest.mock.calls.filter((call) => call[2] !== '/query/resources')).toEqual([]);
      batches[index].resolve();
    }
    expect((await result).map((app) => app.committee_uid)).toEqual(apps.map((app) => app.committee_uid));
  });

  it('fails the whole source without starting another live-read wave after its deadline', async () => {
    const apps = Array.from({ length: 11 }, (_, i) => application('manager', `request-${i}`));
    prime(apps);
    let now = 1000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    proxyRequest.mockImplementation((_req: Request, _service: string, path: string, _method: string, params?: Record<string, unknown>) => {
      if (params?.['type'] === 'committee_application') return Promise.resolve(applicationPage(apps));
      if (path.endsWith('/settings')) return Promise.resolve(rosterFor('manager'));
      now = 1000 + PENDING_APPLICATION_DISCOVERY_TIMEOUT_MS + 1;
      return Promise.resolve(apps.find((app) => path.endsWith(`/applications/${app.uid}`)));
    });
    try {
      await expect(service.getManagedPendingApplications(req)).rejects.toThrow('Batch deadline exceeded');
      expect(proxyRequest.mock.calls.filter(isLiveRead)).toHaveLength(10);
      expect(proxyRequest.mock.calls.some((call) => call[4]?.['type'] === 'committee')).toBe(false);
    } finally {
      clock.mockRestore();
    }
  });
});

describe('CommitteeService — group Social Listening access (lfx-self-serve-ops#387)', () => {
  const FOUNDATION_UID = 'foundation-uid';
  let service: CommitteeService;

  beforeEach(async () => {
    proxyRequest.mockReset();
    fetchWithETag.mockReset();
    updateWithETag.mockReset();
    addAccessToResource.mockReset().mockImplementation((_req: Request, committee: Committee) => Promise.resolve(committee));
    isImpersonating.mockReset().mockReturnValue(false);
    vi.mocked(getUsernameFromAuth).mockReset().mockResolvedValue('synthetic-user');
    const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
    vi.mocked(fetchAllQueryResources).mockReset().mockImplementation(actual.fetchAllQueryResources);
    service = new CommitteeService();
  });

  describe('canGroupMemberViewSocialListening', () => {
    /** Membership query, then one settings read per active group. */
    function upstream(
      memberships: string[],
      settings: Record<string, boolean | Error>,
      status = 'Active',
      category: string | undefined = 'Board',
      groupCategory = category,
      groupProjectUid = FOUNDATION_UID
    ): void {
      proxyRequest.mockImplementation((_req: unknown, _svc: string, path: string) => {
        if (path === '/query/resources') {
          return Promise.resolve({ resources: memberships.map((uid) => ({ data: { committee_uid: uid, status, committee_category: category } })) });
        }
        if (!path.endsWith('/settings')) {
          return Promise.resolve({ uid: path.split('/')[2], category: groupCategory, project_uid: groupProjectUid });
        }
        const value = settings[path.split('/')[2]];
        return value instanceof Error ? Promise.reject(value) : Promise.resolve({ members_can_view_social_listening: value });
      });
    }

    it("queries the user's group memberships on the foundation itself and reads each group's setting with M2M", async () => {
      upstream(['board-1', 'board-1'], { 'board-1': true });

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(true);

      expect(proxyRequest.mock.calls[0][4]).toEqual({
        type: 'committee_member',
        tags_all: ['username:synthetic-user', `project_uid:${FOUNDATION_UID}`],
      });
      const settingsCalls = proxyRequest.mock.calls.filter((call) => call[2] === '/committees/board-1/settings');
      expect(settingsCalls).toHaveLength(1);
      expect(settingsCalls[0][7]).toEqual({ bearerToken: 'm2m-token' });
    });

    it('ignores an inactive seat without reading its settings', async () => {
      upstream(['board-1'], { 'board-1': true }, 'Inactive');

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(false);
      expect(proxyRequest).toHaveBeenCalledTimes(1);
    });

    it('ignores a non-Board group even when its setting is on, without reading its settings', async () => {
      upstream(['wg-1'], { 'wg-1': true }, 'Active', 'Working Group');

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(false);
      expect(proxyRequest).toHaveBeenCalledTimes(1);
    });

    it('allows a Board member whose membership lacks the category, using the group record', async () => {
      upstream(['board-1'], { 'board-1': true }, 'Active', undefined, 'Board');

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(true);
    });

    it('denies when the group record is not a Board, even if the membership says it is', async () => {
      upstream(['wg-1'], { 'wg-1': true }, 'Active', 'Board', 'Working Group');

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(false);
    });

    it("denies a Board group that belongs to another project, such as a child project's Board", async () => {
      upstream(['child-board'], { 'child-board': true }, 'Active', 'Board', 'Board', 'child-project-uid');

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(false);
    });

    it('denies when the group setting is off', async () => {
      upstream(['board-1'], { 'board-1': false });

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(false);
    });

    it('allows when any one of several groups has the setting on', async () => {
      upstream(['board-1', 'board-2'], { 'board-1': false, 'board-2': true });

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(true);
    });

    it('denies without reading settings when the user is in no group of the foundation', async () => {
      upstream([], {});

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(false);
      expect(proxyRequest).toHaveBeenCalledTimes(1);
    });

    it("still allows when another group's settings read fails", async () => {
      upstream(['board-1', 'board-2'], { 'board-1': new Error('settings read failed'), 'board-2': true });

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(true);
    });

    it('surfaces a settings read failure so the caller denies without caching', async () => {
      const error = new Error('settings read failed');
      upstream(['board-1'], { 'board-1': error });

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).rejects.toBe(error);
    });

    it('denies without any upstream call when there is no username', async () => {
      vi.mocked(getUsernameFromAuth).mockResolvedValue(null);

      await expect(service.canGroupMemberViewSocialListening(req, FOUNDATION_UID)).resolves.toBe(false);
      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('members_can_view_social_listening writes', () => {
    it('sends the setting on a group update', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: 'committee-1', name: 'TSC', project_uid: 'project-1' });
      fetchWithETag.mockResolvedValueOnce({ data: { members_can_view_social_listening: false }, etag: 'settings-etag' });
      updateWithETag.mockResolvedValueOnce(undefined);

      await service.updateCommittee(req, 'committee-1', { members_can_view_social_listening: true });

      expect(updateWithETag.mock.calls[0][4]).toMatchObject({ members_can_view_social_listening: true });
    });

    it('sends the setting when creating a group', async () => {
      proxyRequest.mockResolvedValueOnce({ uid: 'committee-1', name: 'TSC', category: 'Technical Steering Committee' });
      fetchWithETag.mockResolvedValueOnce({ data: {}, etag: 'settings-etag' });
      updateWithETag.mockResolvedValueOnce(undefined);

      const result = await service.createCommittee(req, {
        name: 'TSC',
        category: 'Technical Steering Committee',
        members_can_view_social_listening: true,
      } as never);

      expect(updateWithETag.mock.calls[0][4]).toMatchObject({ members_can_view_social_listening: true });
      expect(result).toMatchObject({ members_can_view_social_listening: true });
    });
  });
});

describe('CommitteeService.bulkCreateCommitteeMembers', () => {
  let service: CommitteeService;
  const COMMITTEE_UID = 'committee-1';
  const members = [{ email: 'ada@example.com' }, { email: 'grace@example.com' }];
  const result = {
    results: [
      { index: 0, email: 'ada@example.com', status: 'added', retryable: false, member_uid: 'm-1' },
      { index: 1, email: 'grace@example.com', status: 'skipped', reason: 'already_member', retryable: false, member_uid: 'm-2' },
    ],
    added: 1,
    skipped: 1,
    failed: 0,
  };

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new CommitteeService();
  });

  it('proxies the rows to the upstream bulk route with the caller token and a longer timeout', async () => {
    proxyRequest.mockResolvedValueOnce(result);

    await expect(service.bulkCreateCommitteeMembers(req, COMMITTEE_UID, members)).resolves.toEqual(result);

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/committees/${COMMITTEE_UID}/members/bulk`, 'POST', {}, { members }, undefined, {
      timeoutMs: 60_000,
    });
    // No bearerToken override: the user's own token authorizes the write.
    expect(proxyRequest.mock.calls[0][7]).not.toHaveProperty('bearerToken');
  });

  it('sends X-Skip-Notification when notifications are off', async () => {
    proxyRequest.mockResolvedValueOnce(result);

    await service.bulkCreateCommitteeMembers(req, COMMITTEE_UID, members, true);

    expect(proxyRequest.mock.calls[0][6]).toEqual({ 'X-Skip-Notification': 'true' });
  });

  it('logs counts without row data', async () => {
    proxyRequest.mockResolvedValueOnce(result);

    await service.bulkCreateCommitteeMembers(req, COMMITTEE_UID, members);

    const metadata = vi.mocked(logger.debug).mock.calls.find(([, operation]) => operation === 'bulk_create_committee_members')?.[3];
    expect(metadata).toEqual({ committee_uid: COMMITTEE_UID, row_count: 2, added: 1, skipped: 1, failed: 0, skip_notification: false });
    expect(JSON.stringify(metadata)).not.toContain('@example.com');
  });

  it('propagates an upstream error status', async () => {
    proxyRequest.mockRejectedValueOnce(new MicroserviceError('Committee not found', 404, 'NOT_FOUND'));

    await expect(service.bulkCreateCommitteeMembers(req, COMMITTEE_UID, members)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('CommitteeService.lookupMemberAccountByEmail (#7229)', () => {
  const EMAIL = 'ada@acme-motors.example';

  beforeEach(() => {
    getUserInfoWithNameParts.mockReset();
    vi.mocked(logger.debug).mockClear();
  });

  it('maps a directory hit to a typeahead row that carries the typed email and the split name', async () => {
    getUserInfoWithNameParts.mockResolvedValueOnce({ name: 'Ada King Lovelace', email: EMAIL, username: 'ada-lovelace' });

    const row = await new CommitteeService().lookupMemberAccountByEmail(req, '  Ada@Acme-Motors.example ');

    expect(getUserInfoWithNameParts).toHaveBeenCalledWith(req, EMAIL, {});
    expect(row).toEqual({
      uid: 'ada-lovelace',
      email: EMAIL,
      first_name: 'Ada',
      last_name: 'King Lovelace',
      job_title: null,
      organization: null,
      committee: null,
      type: 'committee_member',
      username: 'ada-lovelace',
    });
  });

  it.each([
    { givenName: 'Ada King', familyName: 'Lovelace', firstName: 'Ada King', lastName: 'Lovelace' },
    { givenName: null, familyName: 'Lovelace', firstName: '', lastName: 'Lovelace' },
  ])('prefers structured name parts and leaves a missing part blank ($givenName)', async ({ givenName, familyName, firstName, lastName }) => {
    getUserInfoWithNameParts.mockResolvedValueOnce({
      name: 'Lovelace Ada King',
      email: EMAIL,
      username: 'ada-lovelace',
      given_name: givenName,
      family_name: familyName,
    });

    const result = await new CommitteeService().lookupMemberAccountByEmail(req, EMAIL);

    expect(result).toMatchObject({ first_name: firstName, last_name: lastName });
  });

  it('returns the typed email, not the address the directory reports for the account', async () => {
    getUserInfoWithNameParts.mockResolvedValueOnce({ name: 'Ada Lovelace', email: 'primary@acme-motors.example', username: 'ada-lovelace' });

    const row = await new CommitteeService().lookupMemberAccountByEmail(req, 'secondary@acme-motors.example');

    expect(row?.email).toBe('secondary@acme-motors.example');
  });

  it('leaves the names empty when the account has no display name and getUserInfoWithNameParts fell back to the username', async () => {
    getUserInfoWithNameParts.mockResolvedValueOnce({ name: 'ada-lovelace', email: EMAIL, username: 'ada-lovelace' });

    const row = await new CommitteeService().lookupMemberAccountByEmail(req, EMAIL);

    expect(row).toMatchObject({ first_name: '', last_name: '', username: 'ada-lovelace' });
  });

  it('returns null on an explicit directory miss', async () => {
    getUserInfoWithNameParts.mockRejectedValueOnce(new ResourceNotFoundError('User', '[masked]@acme-motors.example'));

    expect(await new CommitteeService().lookupMemberAccountByEmail(req, EMAIL)).toBeNull();
  });

  it('propagates a directory outage instead of reporting a miss', async () => {
    const outage = new MicroserviceError('The directory lookup could not be completed. Please try again.', 503, 'SERVICE_UNAVAILABLE');
    getUserInfoWithNameParts.mockRejectedValueOnce(outage);

    await expect(new CommitteeService().lookupMemberAccountByEmail(req, EMAIL)).rejects.toBe(outage);
  });

  it('logs only masked addresses', async () => {
    getUserInfoWithNameParts.mockResolvedValueOnce({ name: 'Ada Lovelace', email: EMAIL, username: 'ada-lovelace' });

    await new CommitteeService().lookupMemberAccountByEmail(req, EMAIL);

    const logged = JSON.stringify(vi.mocked(logger.debug).mock.calls);
    expect(logged).toContain('[masked]@acme-motors.example');
    expect(logged).not.toContain(EMAIL);
  });
});

describe('CommitteeService.reconcileAccountInvites (#7277)', () => {
  const COMMITTEE_UID = 'committee-a';
  const MEMBER_EMAIL = 'ada@acme-motors.example';
  const ALT_EMAIL = 'ada.alt@acme-motors.example';
  const OTHER_EMAIL = 'grace@acme-motors.example';
  const UNVERIFIED_EMAIL = 'unverified@acme-motors.example';
  const DOWN_EMAIL = 'down@acme-motors.example';

  /** Directory stub: maps each verified address to its LFID; anything else is an explicit miss. */
  const DIRECTORY: Record<string, string> = { [MEMBER_EMAIL]: 'ada-lovelace', [ALT_EMAIL]: 'ada-lovelace', [OTHER_EMAIL]: 'grace-hopper' };

  function invite(uid: string, email: string, overrides: Partial<CommitteeInvite> = {}): CommitteeInvite {
    return { uid, committee_uid: COMMITTEE_UID, invitee_email: email, status: 'pending', created_at: '2026-01-01T00:00:00Z', ...overrides } as CommitteeInvite;
  }

  /** Answers the invites query with `invites`, then the revoke DELETEs with `revoke`. */
  function mockUpstream(invites: CommitteeInvite[], revoke: (path: string) => Promise<void> = () => Promise.resolve()): void {
    proxyRequest.mockImplementation((_req: unknown, _service: string, path: string, method: string) => {
      if (method === 'DELETE') return revoke(path);
      return Promise.resolve({ resources: invites.map((data) => ({ data })) });
    });
  }

  const revokedPaths = (): string[] => proxyRequest.mock.calls.filter((call) => call[3] === 'DELETE').map((call) => call[2] as string);

  beforeEach(() => {
    proxyRequest.mockReset();
    resolveEmailToUsername.mockReset().mockImplementation((_req: unknown, email: string) => {
      if (email === DOWN_EMAIL)
        return Promise.reject(new MicroserviceError('The directory lookup could not be completed. Please try again.', 503, 'SERVICE_UNAVAILABLE'));
      const username = DIRECTORY[email];
      return username ? Promise.resolve(username) : Promise.reject(new ResourceNotFoundError('User', '[masked]@acme-motors.example'));
    });
    vi.mocked(logger.debug).mockClear();
    vi.mocked(logger.info).mockClear();
    vi.mocked(logger.warning).mockClear();
  });

  it('revokes a pending invite sent to another verified email of the same LF account', async () => {
    mockUpstream([invite('invite-alt', ALT_EMAIL)]);

    const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-alt']);

    expect(result).toEqual({ revoked: 1, unresolved: 0, failed: 0 });
    expect(revokedPaths()).toEqual([`/committees/${COMMITTEE_UID}/invites/invite-alt`]);
  });

  it('keeps an invite that belongs to a different account', async () => {
    mockUpstream([invite('invite-other', OTHER_EMAIL)]);

    const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-other']);

    expect(result).toEqual({ revoked: 0, unresolved: 0, failed: 0 });
    expect(revokedPaths()).toEqual([]);
  });

  it('keeps an invite whose email has no verified account (directory miss)', async () => {
    mockUpstream([invite('invite-unverified', UNVERIFIED_EMAIL)]);

    const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-unverified']);

    expect(result).toEqual({ revoked: 0, unresolved: 0, failed: 0 });
    expect(revokedPaths()).toEqual([]);
  });

  it('returns zeros without checking invites when no added member resolves to an account', async () => {
    mockUpstream([invite('invite-alt', ALT_EMAIL)]);

    const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [UNVERIFIED_EMAIL], ['invite-alt']);

    expect(result).toEqual({ revoked: 0, unresolved: 0, failed: 0 });
    expect(resolveEmailToUsername).toHaveBeenCalledTimes(1);
    expect(revokedPaths()).toEqual([]);
  });

  it('counts a directory outage on an invite email as unresolved and keeps the invite', async () => {
    mockUpstream([invite('invite-down', DOWN_EMAIL), invite('invite-alt', ALT_EMAIL)]);

    const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-down', 'invite-alt']);

    expect(result).toEqual({ revoked: 1, unresolved: 1, failed: 0 });
    expect(revokedPaths()).toEqual([`/committees/${COMMITTEE_UID}/invites/invite-alt`]);
  });

  it('counts a directory outage on a member email as unresolved', async () => {
    mockUpstream([invite('invite-alt', ALT_EMAIL)]);

    const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [DOWN_EMAIL, MEMBER_EMAIL], ['invite-alt']);

    expect(result).toEqual({ revoked: 1, unresolved: 1, failed: 0 });
  });

  it('counts a failed revoke as failed', async () => {
    mockUpstream([invite('invite-alt', ALT_EMAIL)], () => Promise.reject(new MicroserviceError('invite has already been processed', 409, 'CONFLICT')));

    const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-alt']);

    expect(result).toEqual({ revoked: 0, unresolved: 0, failed: 1 });
  });

  it('ignores invites that were not requested, are no longer pending or belong to another committee', async () => {
    mockUpstream([
      invite('invite-unrequested', ALT_EMAIL),
      invite('invite-revoked', ALT_EMAIL, { status: 'revoked' }),
      invite('invite-elsewhere', ALT_EMAIL, { committee_uid: 'committee-b' }),
      invite('invite-alt', ALT_EMAIL, { status: 'PENDING' as CommitteeInvite['status'] }),
    ]);

    const result = await new CommitteeService().reconcileAccountInvites(
      req,
      COMMITTEE_UID,
      [MEMBER_EMAIL],
      ['invite-revoked', 'invite-elsewhere', 'invite-alt']
    );

    expect(result).toEqual({ revoked: 1, unresolved: 0, failed: 0 });
    expect(revokedPaths()).toEqual([`/committees/${COMMITTEE_UID}/invites/invite-alt`]);
  });

  it('makes no directory lookup when no requested invite is still pending', async () => {
    mockUpstream([invite('invite-alt', ALT_EMAIL, { status: 'accepted' })]);

    const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-alt']);

    expect(result).toEqual({ revoked: 0, unresolved: 0, failed: 0 });
    expect(resolveEmailToUsername).not.toHaveBeenCalled();
  });

  it('fails instead of checking fewer invites when a later invites page cannot be read', async () => {
    const pageFailure = new MicroserviceError('query service unavailable', 503, 'SERVICE_UNAVAILABLE');
    proxyRequest.mockImplementation((_req: unknown, _service: string, _path: string, method: string, query: Record<string, unknown> = {}) => {
      if (method === 'DELETE') return Promise.resolve();
      if (query['page_token']) return Promise.reject(pageFailure);
      return Promise.resolve({ resources: [{ data: invite('invite-unrelated', OTHER_EMAIL) }], page_token: 'page-2' });
    });

    await expect(new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-alt'])).rejects.toBe(pageFailure);
    expect(resolveEmailToUsername).not.toHaveBeenCalled();
    expect(revokedPaths()).toEqual([]);
  });

  describe('server budget', () => {
    const BUDGET_MS = 8000;
    let now = 0;

    beforeEach(() => {
      now = 1_000_000;
      vi.spyOn(Date, 'now').mockImplementation(() => now);
    });

    afterEach(() => {
      vi.mocked(Date.now).mockRestore();
    });

    /** Directory stub that moves the clock past the budget while it answers `trigger`. */
    function passBudgetOn(trigger: string): void {
      const answer = resolveEmailToUsername.getMockImplementation()!;
      resolveEmailToUsername.mockImplementation((_req: unknown, email: string) => {
        if (email === trigger) now += BUDGET_MS + 1;
        return answer(_req, email);
      });
    }

    it('skips the invite lookups and revokes nothing when the budget runs out during the member lookups', async () => {
      mockUpstream([invite('invite-alt', ALT_EMAIL), invite('invite-other', OTHER_EMAIL)]);
      passBudgetOn(MEMBER_EMAIL);

      const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-alt', 'invite-other']);

      expect(result).toEqual({ revoked: 0, unresolved: 2, failed: 0 });
      expect(resolveEmailToUsername).toHaveBeenCalledTimes(1);
      expect(revokedPaths()).toEqual([]);
    });

    it('counts invite lookups it never started and matches it found as unresolved, and revokes nothing', async () => {
      const unrelated = Array.from({ length: 5 }, (_, i) => invite(`invite-${i}`, `person-${i}@acme-motors.example`));
      mockUpstream([...unrelated, invite('invite-alt', ALT_EMAIL)]);
      passBudgetOn('person-0@acme-motors.example');

      const result = await new CommitteeService().reconcileAccountInvites(
        req,
        COMMITTEE_UID,
        [MEMBER_EMAIL],
        [...unrelated.map((entry) => entry.uid), 'invite-alt']
      );

      // Batch one (five unrelated misses) runs; the sixth lookup, the only match, is never started.
      expect(result).toEqual({ revoked: 0, unresolved: 1, failed: 0 });
      expect(resolveEmailToUsername).not.toHaveBeenCalledWith(req, ALT_EMAIL);
      expect(revokedPaths()).toEqual([]);
    });

    it('skips the revokes when the budget runs out after the invite lookups matched', async () => {
      mockUpstream([invite('invite-alt', ALT_EMAIL)]);
      passBudgetOn(ALT_EMAIL);

      const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-alt']);

      expect(result).toEqual({ revoked: 0, unresolved: 1, failed: 0 });
      expect(revokedPaths()).toEqual([]);
    });

    it('bounds each revoke DELETE by the server budget deadline', async () => {
      mockUpstream([invite('invite-alt', ALT_EMAIL)]);

      const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-alt']);

      expect(result).toEqual({ revoked: 1, unresolved: 0, failed: 0 });
      const deleteCall = proxyRequest.mock.calls.find((call) => call[3] === 'DELETE');
      expect(deleteCall?.[7]).toEqual({ deadlineAt: 1_000_000 + BUDGET_MS });
    });

    it('counts a revoke that times out at the deadline as failed', async () => {
      mockUpstream([invite('invite-alt', ALT_EMAIL)], () => Promise.reject(new MicroserviceError('Request timeout after 1ms', 408, 'TIMEOUT')));

      const result = await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-alt']);

      expect(result).toEqual({ revoked: 0, unresolved: 0, failed: 1 });
    });

    it('starts no revoke batch after the budget and counts the skipped revokes as unresolved', async () => {
      const alts = Array.from({ length: 6 }, (_, i) => invite(`invite-alt-${i}`, ALT_EMAIL));
      mockUpstream(alts, () => {
        now += BUDGET_MS + 1;
        return Promise.resolve();
      });

      const result = await new CommitteeService().reconcileAccountInvites(
        req,
        COMMITTEE_UID,
        [MEMBER_EMAIL],
        alts.map((entry) => entry.uid)
      );

      expect(result).toEqual({ revoked: 5, unresolved: 1, failed: 0 });
      expect(revokedPaths()).toHaveLength(5);
    });
  });

  it('logs only masked addresses', async () => {
    mockUpstream([invite('invite-down', DOWN_EMAIL)]);

    await new CommitteeService().reconcileAccountInvites(req, COMMITTEE_UID, [MEMBER_EMAIL], ['invite-down']);

    const logged = JSON.stringify([vi.mocked(logger.debug).mock.calls, vi.mocked(logger.info).mock.calls, vi.mocked(logger.warning).mock.calls]);
    expect(logged).toContain('[masked]@acme-motors.example');
    for (const email of [MEMBER_EMAIL, DOWN_EMAIL]) expect(logged).not.toContain(email);
  });
});
