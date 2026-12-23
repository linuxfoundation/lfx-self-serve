// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const COMMITTEE_UID = 'committee-1111';

const { getMyCommitteesMock, getPastMeetingOccurrenceIdsMock, proxyRequestMock, fetchAllQueryResourcesMock, checkAccessMock } = vi.hoisted(() => ({
  getMyCommitteesMock: vi.fn(),
  getPastMeetingOccurrenceIdsMock: vi.fn(),
  proxyRequestMock: vi.fn(),
  fetchAllQueryResourcesMock: vi.fn(),
  checkAccessMock: vi.fn(),
}));

vi.mock('./access-check.service', () => ({
  AccessCheckService: class {
    public checkAccess = checkAccessMock;
  },
}));

vi.mock('./committee.service', () => ({
  CommitteeService: class {
    public getMyCommittees = getMyCommitteesMock;
  },
}));

vi.mock('./user.service', () => ({
  UserService: class {
    public getPastMeetingOccurrenceIds = getPastMeetingOccurrenceIdsMock;
    public getUserRegisteredMeetingIds = vi.fn().mockResolvedValue(new Set<string>());
  },
}));

vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequestMock;
  },
}));

vi.mock('../helpers/query-service.helper', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../helpers/query-service.helper')>()),
  fetchAllQueryResources: fetchAllQueryResourcesMock,
}));

vi.mock('../utils/auth-helper', () => ({
  getEffectiveEmail: vi.fn().mockReturnValue('user@example.com'),
}));

vi.mock('./logger.service', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));

import { MicroserviceError } from '../errors';
import { DocumentService } from './document.service';
import { logger } from './logger.service';

const UNSATISFIABLE_GROUPSIO_MESSAGE = 'tag prefix "committee_uid:" is not carried by any indexed groupsio_artifact document';
const unsatisfiable = (message = UNSATISFIABLE_GROUPSIO_MESSAGE) => new MicroserviceError(message, 400, 'BAD_REQUEST', { errorBody: { message } });

describe('DocumentService.getMyDocuments — committee-scoped request from a non-member', () => {
  const req = { bearerToken: 'user-token' } as unknown as Request;
  let queriedTypes: string[];
  let queriedParams: Record<string, unknown>[];

  beforeEach(() => {
    vi.clearAllMocks();
    queriedTypes = [];
    queriedParams = [];

    // The caller belongs to no committees.
    getMyCommitteesMock.mockResolvedValue([]);
    getPastMeetingOccurrenceIdsMock.mockResolvedValue([]);

    // Run each fetcher's page callback so the query params it builds are captured; every query returns no rows.
    proxyRequestMock.mockImplementation(async (_req: Request, _service: string, _path: string, _method: string, params: Record<string, unknown>) => {
      queriedTypes.push(params['type'] as string);
      queriedParams.push(params);
      return { resources: [] };
    });
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<unknown>) => {
      await fetchPage();
      return [];
    });
  });

  it('issues no committee_link query because committee links come from the caller memberships', async () => {
    const result = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(result).toEqual([]);
    expect(queriedTypes).not.toContain('committee_link');
  });

  it('still queries meeting and mailing list sources by the committee ref, with the caller request', async () => {
    await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(queriedTypes).toEqual(
      expect.arrayContaining([
        'groupsio_artifact',
        'v1_meeting_attachment',
        'v1_past_meeting_attachment',
        'v1_past_meeting_recording',
        'v1_past_meeting_transcript',
        'v1_past_meeting_summary',
      ])
    );
    expect(queriedParams.find((p) => p['type'] === 'groupsio_artifact')?.['tags']).toBe(`committee_uid:${COMMITTEE_UID}`);
    expect(queriedParams.find((p) => p['type'] === 'v1_past_meeting_summary')?.['parent']).toBe(`committee:${COMMITTEE_UID}`);

    // Every upstream call is made with the caller's own request (user bearer token), never an M2M override.
    for (const call of proxyRequestMock.mock.calls) {
      expect(call[0]).toBe(req);
      expect(call).toHaveLength(5);
    }
  });
});

describe('DocumentService.getCommitteeDocumentCount', () => {
  const req = { bearerToken: 'user-token' } as unknown as Request;
  const ARTIFACT_TYPES = ['v1_past_meeting_recording', 'v1_past_meeting_transcript', 'v1_past_meeting_summary'];
  type Params = Record<string, unknown>;
  // Count sources answer with `count`; the past meeting artifact types are listed, two live documents each unless overridden.
  const respond = (count: (params: Params) => { count: number; has_more: boolean }, rows: (params: Params) => Params[] = () => [{ id: 'a' }, { id: 'b' }]) =>
    proxyRequestMock.mockImplementation(async (_req: Request, _service: string, path: string, _method: string, params: Params) =>
      path === '/query/resources/count' ? count(params) : { resources: rows(params).map((data) => ({ type: params['type'], id: data['id'], data })) }
    );

  beforeEach(() => {
    vi.clearAllMocks();
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: () => Promise<{ resources: { data: unknown }[] }>) =>
      (await fetchPage()).resources.map((resource) => resource.data)
    );
  });

  it('sums every document source for the committee, listing the past meeting artifact types', async () => {
    respond(() => ({ count: 2, has_more: false }));

    const total = await new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID);

    const calls = proxyRequestMock.mock.calls.map((call) => ({ path: call[2], params: call[4] as Params }));
    expect(calls.filter((call) => call.path === '/query/resources/count').map((call) => call.params['type'])).toEqual([
      'committee_link',
      'committee_document',
      'groupsio_artifact',
      'v1_meeting_attachment',
      'v1_past_meeting_attachment',
      'groupsio_artifact', // the soft-deleted count, last
    ]);
    const listed = calls.filter((call) => call.path === '/query/resources');
    expect(listed.map((call) => call.params['type'])).toEqual(ARTIFACT_TYPES);
    expect(calls[0].params['tags']).toBe(`committee_uid:${COMMITTEE_UID}`);
    expect(listed.every((call) => call.params['parent'] === `committee:${COMMITTEE_UID}`)).toBe(true);
    // Soft-deleted mailing list documents stay indexed, so the total is every live source less the deleted count.
    expect(calls.find((call) => call.params['tags_all'])?.params['tags_all']).toEqual([`committee_uid:${COMMITTEE_UID}`, 'deleted:true']);
    expect(total).toBe(14);
  });

  it('takes soft-deleted mailing list documents off the total', async () => {
    respond((params) => ({ count: params['tags_all'] ? 3 : 5, has_more: false }));

    const total = await new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID);

    // Five counted sources at 5, three listed past meeting artifact types with two live documents each, less 3 deleted.
    expect(total).toBe(5 * 5 + 3 * 2 - 3);
  });

  it('counts no deleted documents when the deleted filter is unsatisfiable (no soft-deleted artifact exists yet)', async () => {
    respond((params) => {
      if (params['tags_all']) throw unsatisfiable('tag "deleted:true" is not carried by any indexed groupsio_artifact document');
      return { count: 2, has_more: false };
    });

    expect(await new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID)).toBe(16);
  });

  it('leaves out recordings, transcripts and summaries the organizer deleted', async () => {
    respond(
      () => ({ count: 0, has_more: false }),
      (params) => [{ id: `${params['type']}-live` }, { id: `${params['type']}-deleted`, deleted_at: '2026-12-09T12:00:00Z' }]
    );

    await expect(new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID)).resolves.toBe(3);
  });

  it('lists past meeting artifacts at the largest page size', async () => {
    respond(() => ({ count: 0, has_more: false }));

    await new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID);

    const listed = proxyRequestMock.mock.calls.filter((call) => call[2] === '/query/resources').map((call) => call[4] as Params);
    expect(listed.every((params) => params['page_size'] === 1000)).toBe(true);
  });

  it('falls back to the plain count when listing an artifact type hits the pagination cap', async () => {
    respond(() => ({ count: 2, has_more: false }));
    fetchAllQueryResourcesMock.mockRejectedValue(new MicroserviceError('Query service pagination stopped: max_pages', 502, 'QUERY_SERVICE_PAGINATION_LIMIT'));

    // Eight counted sources at 2, less the 2 soft-deleted mailing list documents.
    await expect(new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID)).resolves.toBe(14);
    const counted = proxyRequestMock.mock.calls.filter((call) => call[2] === '/query/resources/count').map((call) => (call[4] as Params)['type']);
    expect(counted).toEqual(expect.arrayContaining(ARTIFACT_TYPES));
  });

  it('throws when a source fails, so a partial total is never presented as exact', async () => {
    respond(
      () => ({ count: 1, has_more: false }),
      (params) => {
        if (params['type'] === 'v1_past_meeting_recording') throw new Error('upstream unavailable');
        return [];
      }
    );

    await expect(new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID)).rejects.toThrow('upstream unavailable');
  });

  it('throws when a source reports an incomplete count', async () => {
    respond((params) => ({ count: 1, has_more: params['type'] === 'groupsio_artifact' }));

    await expect(new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID)).rejects.toThrow('incomplete');
  });

  it('returns a genuine zero when every source reports zero', async () => {
    respond(
      () => ({ count: 0, has_more: false }),
      () => []
    );

    await expect(new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID)).resolves.toBe(0);
  });

  it('counts a source rejected as an unsatisfiable filter as zero and sums the rest (#6184)', async () => {
    respond((params) => {
      if (params['type'] === 'groupsio_artifact') throw unsatisfiable();
      return { count: 2, has_more: false };
    });

    await expect(new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID)).resolves.toBe(14);
    expect(logger.warning).not.toHaveBeenCalled();
  });

  it('returns zero when every source is rejected as an unsatisfiable filter', async () => {
    proxyRequestMock.mockRejectedValue(unsatisfiable());

    await expect(new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID)).resolves.toBe(0);
  });

  it('still throws on a 400 that is not an unsatisfiable filter', async () => {
    respond((params) => {
      if (params['type'] === 'groupsio_artifact') throw unsatisfiable('at least one search parameter must be provided');
      return { count: 2, has_more: false };
    });

    await expect(new DocumentService().getCommitteeDocumentCount(req, COMMITTEE_UID)).rejects.toThrow('at least one search parameter must be provided');
  });
});

describe('DocumentService.getMyDocuments — meeting summaries', () => {
  const req = { bearerToken: 'user-token' } as unknown as Request;
  const baseSummary = { meeting_id: 'meeting-1', meeting_and_occurrence_id: 'meeting-1-occ-1', created_at: '2026-10-14T12:00:00Z' };

  const summariesFetch = (rows: Record<string, unknown>[]) =>
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<unknown>) => {
      // fetchPage issues its proxy call synchronously, so read it before yielding to the other parallel fetchers.
      const pending = fetchPage();
      const type = (proxyRequestMock.mock.calls.at(-1)?.[4] as Record<string, unknown>)['type'];
      await pending;
      return type === 'v1_past_meeting_summary' ? rows : [];
    });

  beforeEach(() => {
    vi.clearAllMocks();
    getMyCommitteesMock.mockResolvedValue([]);
    getPastMeetingOccurrenceIdsMock.mockResolvedValue([]);
    proxyRequestMock.mockResolvedValue({ resources: [] });
  });

  it('falls back to content when edited_content is an empty string (an unedited summary)', async () => {
    summariesFetch([{ ...baseSummary, id: 'unedited', content: '# Notes', edited_content: '' }]);

    const [summary] = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(summary.source).toBe('summary');
    expect(summary.summaryContent).toBe('# Notes');
  });

  it('leaves out a summary the organizer deleted, which the index keeps as a tombstone', async () => {
    summariesFetch([
      { ...baseSummary, id: 'live', content: '# Notes', edited_content: '' },
      { ...baseSummary, id: 'deleted', content: '', edited_content: '', deleted_at: '2026-12-09T12:00:00Z', deleted_by: { username: 'organizer' } },
    ]);

    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(documents.map((document) => document.id)).toEqual(['past_meeting_summary:live']);
  });

  it('prefers edited_content when the summary was edited', async () => {
    summariesFetch([{ ...baseSummary, id: 'edited', content: '# Notes', edited_content: '# Edited notes' }]);

    const [summary] = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(summary.summaryContent).toBe('# Edited notes');
  });
});

describe('DocumentService.getMyDocuments — mailing list documents', () => {
  const req = { bearerToken: 'user-token' } as unknown as Request;

  const artifact = (id: string, groupId: number) => ({
    artifact_id: id,
    group_id: groupId,
    project_uid: 'project-1',
    committee_uid: COMMITTEE_UID,
    type: 'link',
    link_url: `https://example.com/${id}`,
    created_at: '2026-10-01T00:00:00Z',
  });

  beforeEach(() => {
    vi.clearAllMocks();
    getMyCommitteesMock.mockResolvedValue([]);
    getPastMeetingOccurrenceIdsMock.mockResolvedValue([]);
    checkAccessMock.mockResolvedValue(new Map([['list-uuid-1#writer', true]]));

    // The fetchers run in parallel, so each page response echoes the type it was asked for.
    proxyRequestMock.mockImplementation(async (_req: Request, _service: string, _path: string, _method: string, params: Record<string, unknown>) => ({
      resources: [],
      type: params['type'],
    }));
    // Each fetcher runs its page callback, then gets the rows for the type it queried.
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<{ type?: string }>) => {
      const { type } = await fetchPage();
      if (type === 'groupsio_artifact') return [artifact('a1', 154980), artifact('a2', 999)];
      if (type === 'groupsio_mailing_list') return [{ uid: 'list-uuid-1', group_id: 154980, title: 'Maintainers' }];
      return [];
    });
  });

  it('carries the mailing list uid, which the details page opens by, beside the numeric groups.io id', async () => {
    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    const resolved = documents.find((doc) => doc.id === 'groupsio_artifact:a1');
    expect(resolved).toMatchObject({ groupOrMeetingName: 'Maintainers', mailingListId: '154980', mailingListUid: 'list-uuid-1' });
  });

  it('leaves the name and uid empty when the list cannot be resolved, so nothing links to a guess', async () => {
    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    const unresolved = documents.find((doc) => doc.id === 'groupsio_artifact:a2');
    expect(unresolved?.groupOrMeetingName).toBe('');
    expect(unresolved?.mailingListUid).toBeUndefined();
  });

  it('resolves a list synced from v1, whose title is blank and whose uid is the numeric group id, by its group name', async () => {
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<{ type?: string }>) => {
      const { type } = await fetchPage();
      if (type === 'groupsio_artifact') return [artifact('a1', 145863)];
      if (type === 'groupsio_mailing_list') return [{ uid: '145863', group_id: 145863, group_name: 'technical-committee', title: '' }];
      return [];
    });
    checkAccessMock.mockResolvedValue(new Map([['145863#writer', true]]));

    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(checkAccessMock).toHaveBeenCalledWith(req, [{ resource: 'groupsio_mailing_list', id: '145863', access: 'writer' }]);
    expect(documents.find((doc) => doc.id === 'groupsio_artifact:a1')).toMatchObject({
      groupOrMeetingName: 'technical-committee',
      mailingListUid: '145863',
      mailingListWritable: true,
    });
  });

  it('shows a renamed document under its LFX name and an unrenamed one under its link', async () => {
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<{ type?: string }>) => {
      const { type } = await fetchPage();
      if (type === 'groupsio_artifact') return [{ ...artifact('a1', 154980), name: 'Q3 roadmap', filename: 'old.pdf' }, artifact('a2', 154980)];
      if (type === 'groupsio_mailing_list') return [{ uid: 'list-uuid-1', group_id: 154980, title: 'Maintainers' }];
      return [];
    });

    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(documents.find((doc) => doc.id === 'groupsio_artifact:a1')?.name).toBe('Q3 roadmap');
    expect(documents.find((doc) => doc.id === 'groupsio_artifact:a2')?.name).toBe('https://example.com/a2');
  });

  it('leaves soft-deleted documents out of the list', async () => {
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<{ type?: string }>) => {
      const { type } = await fetchPage();
      if (type === 'groupsio_artifact') return [artifact('a1', 154980), { ...artifact('a2', 154980), deleted_at: '2026-11-01T00:00:00Z' }];
      if (type === 'groupsio_mailing_list') return [{ uid: 'list-uuid-1', group_id: 154980, title: 'Maintainers' }];
      return [];
    });

    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    const ids = documents.filter((doc) => doc.id.startsWith('groupsio_artifact:')).map((doc) => doc.id);
    expect(ids).toEqual(['groupsio_artifact:a1']);
  });

  it('marks a document writable only when the viewer is a writer on its list', async () => {
    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(documents.find((doc) => doc.id === 'groupsio_artifact:a1')?.mailingListWritable).toBe(true);
    // a2's list could not be resolved, so there is nothing to check access on.
    expect(documents.find((doc) => doc.id === 'groupsio_artifact:a2')?.mailingListWritable).toBe(false);
  });

  it('marks nothing writable when the viewer has no writer access', async () => {
    checkAccessMock.mockResolvedValue(new Map([['list-uuid-1#writer', false]]));

    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(documents.find((doc) => doc.id === 'groupsio_artifact:a1')?.mailingListWritable).toBe(false);
  });

  it('keeps the combined Documents page lenient: a failed artifact query lists none, with a warning', async () => {
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<{ type?: string }>) => {
      const { type } = await fetchPage();
      if (type === 'groupsio_artifact') throw new Error('upstream down');
      return [];
    });

    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(documents.some((doc) => doc.id.startsWith('groupsio_artifact:'))).toBe(false);
    expect(logger.warning).toHaveBeenCalledWith(expect.anything(), 'get_my_documents', 'Failed to fetch groupsio artifacts', expect.anything());
    expect(fetchAllQueryResourcesMock.mock.calls.find((c) => c[2]?.failOnPartial)).toBeUndefined();
  });

  it('lists no mailing list documents, without a warning, when the committee filter is unsatisfiable (#6184)', async () => {
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<{ type?: string }>) => {
      const { type } = await fetchPage();
      if (type === 'groupsio_artifact') throw unsatisfiable();
      return [];
    });

    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(documents.some((doc) => doc.id.startsWith('groupsio_artifact:'))).toBe(false);
    expect(logger.warning).not.toHaveBeenCalledWith(expect.anything(), 'get_my_documents', 'Failed to fetch groupsio artifacts', expect.anything());
  });
});

describe('DocumentService.getMailingListDocuments', () => {
  const req = { bearerToken: 'user-token' } as unknown as Request;

  const artifact = (id: string, overrides: Record<string, unknown> = {}) => ({
    artifact_id: id,
    group_id: 154980,
    project_uid: 'project-1',
    type: 'link',
    link_url: `https://example.com/${id}`,
    created_at: '2026-10-01T00:00:00Z',
    ...overrides,
  });
  const list = (overrides: Record<string, unknown> = {}) => ({ uid: 'list-uuid-1', group_id: 154980, title: 'Maintainers', writer: true, ...overrides });

  const respondWith = (rows: unknown[] | Error) => {
    proxyRequestMock.mockImplementation(async () => ({ resources: [] }));
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: () => Promise<unknown>) => {
      await fetchPage();
      if (rows instanceof Error) throw rows;
      return rows;
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    respondWith([artifact('a1'), artifact('a2')]);
  });

  const call = (mailingList: object) => new DocumentService().getMailingListDocuments(req, mailingList as never);

  it('asks the index for the artifacts tagged with the list group id', async () => {
    await call(list());

    expect(proxyRequestMock).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', { type: 'groupsio_artifact', tags: 'group_id:154980' });
  });

  it("names the rows for the list and carries the list's writer flag, with no further access check", async () => {
    const documents = await call(list());

    expect(documents.map((doc) => doc.id)).toEqual(['groupsio_artifact:a1', 'groupsio_artifact:a2']);
    expect(documents[0]).toMatchObject({
      groupOrMeetingName: 'Maintainers',
      mailingListUid: 'list-uuid-1',
      mailingListId: '154980',
      mailingListWritable: true,
    });
    expect(checkAccessMock).not.toHaveBeenCalled();
  });

  it('names the rows by the group name for a list synced from v1, whose title is blank and whose uid is the numeric group id', async () => {
    respondWith([artifact('a1', { group_id: 145863 })]);

    const documents = await call(list({ uid: '145863', group_id: 145863, title: '', group_name: 'technical-committee' }));

    expect(documents[0]).toMatchObject({ groupOrMeetingName: 'technical-committee', mailingListUid: '145863', mailingListWritable: true });
  });

  it.each([
    ['is false', { writer: false }],
    ['is missing', { writer: undefined }],
  ])('marks no row writable when the list writer flag %s', async (_label, overrides) => {
    const documents = await call(list(overrides));

    expect(documents.every((doc) => doc.mailingListWritable === false)).toBe(true);
  });

  it('leaves soft-deleted documents out', async () => {
    respondWith([artifact('a1'), artifact('a2', { deleted_at: '2026-11-01T00:00:00Z' })]);

    const documents = await call(list());

    expect(documents.map((doc) => doc.id)).toEqual(['groupsio_artifact:a1']);
  });

  it('shows a renamed document under its LFX name', async () => {
    respondWith([artifact('a1', { name: 'Q3 roadmap', filename: 'old.pdf' })]);

    const documents = await call(list());

    expect(documents[0].name).toBe('Q3 roadmap');
  });

  it('lists nothing and queries nothing for a list without a group id', async () => {
    const documents = await call(list({ group_id: undefined }));

    expect(documents).toEqual([]);
    expect(fetchAllQueryResourcesMock).not.toHaveBeenCalled();
  });

  it('fails, rather than showing an empty list, when the index query fails', async () => {
    const failure = new Error('upstream down');
    respondWith(failure);

    await expect(call(list())).rejects.toBe(failure);
  });

  it('reads the artifacts to completion, so a partial page set is refused rather than shown', async () => {
    await call(list());

    expect(fetchAllQueryResourcesMock).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
  });

  it('lists nothing, without failing, when no artifact is indexed under the list yet (an unsatisfiable filter)', async () => {
    respondWith(unsatisfiable('tag prefix "group_id:" is not carried by any indexed groupsio_artifact document'));

    await expect(call(list())).resolves.toEqual([]);
  });
});

describe('DocumentService.getMyDocuments — committee parent ref documents', () => {
  const req = { bearerToken: 'user-token' } as unknown as Request;
  const unsatisfiableParent = (type: string) => unsatisfiable(`parent kind "committee:" is not carried by any indexed ${type} document`);

  beforeEach(() => {
    vi.clearAllMocks();
    getMyCommitteesMock.mockResolvedValue([]);
    getPastMeetingOccurrenceIdsMock.mockResolvedValue([]);
    proxyRequestMock.mockImplementation(async (_req: Request, _service: string, _path: string, _method: string, params: Record<string, unknown>) => ({
      resources: [],
      type: params['type'],
    }));
  });

  it('lists no meeting documents, without a warning, when the committee parent filter is unsatisfiable (#6184)', async () => {
    const parentTypes = [
      'v1_meeting_attachment',
      'v1_past_meeting_attachment',
      'v1_past_meeting_recording',
      'v1_past_meeting_transcript',
      'v1_past_meeting_summary',
    ];
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<{ type?: string }>) => {
      const { type } = await fetchPage();
      if (type && parentTypes.includes(type)) throw unsatisfiableParent(type);
      return [];
    });

    const documents = await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(documents).toEqual([]);
    expect(logger.warning).not.toHaveBeenCalledWith(
      expect.anything(),
      'get_my_documents',
      expect.stringContaining('by committee parent ref'),
      expect.anything()
    );
  });

  it('still warns when a committee parent ref fetch fails for another reason', async () => {
    fetchAllQueryResourcesMock.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<{ type?: string }>) => {
      const { type } = await fetchPage();
      if (type === 'v1_past_meeting_summary') throw new MicroserviceError('upstream unavailable', 503, 'SERVICE_UNAVAILABLE');
      return [];
    });

    await new DocumentService().getMyDocuments(req, { committee_uid: COMMITTEE_UID });

    expect(logger.warning).toHaveBeenCalledWith(
      expect.anything(),
      'get_my_documents',
      'Failed to fetch past meeting summaries by committee parent ref',
      expect.objectContaining({ committee_uid: COMMITTEE_UID })
    );
  });
});
