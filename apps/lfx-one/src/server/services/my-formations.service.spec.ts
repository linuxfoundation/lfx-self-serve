// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { QUERY_SERVICE_FILTERS_OR_BATCH_SIZE } from '@lfx-one/shared/constants';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getDirectGrantProjectRows = vi.fn();
const proxyRequest = vi.fn();
const fetchProjectsByUids = vi.fn();
const fetchSettings = vi.fn();

vi.mock('./project.service', () => ({
  ProjectService: class {
    public getDirectGrantProjectRows = (...args: unknown[]) => getDirectGrantProjectRows(...args);
  },
}));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = (...args: unknown[]) => proxyRequest(...args);
  },
}));
vi.mock('./formation-pipeline.service', () => ({
  formationPipelineService: {
    fetchProjectsByUids: (...args: unknown[]) => fetchProjectsByUids(...args),
    fetchSettings: (...args: unknown[]) => fetchSettings(...args),
  },
}));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

const { MyFormationsService } = await import('./my-formations.service');
const { logger } = await import('./logger.service');

const req = { path: '/api/user/formations' } as Request;
const NOW = new Date('2026-12-10T12:00:00Z');

const page = (rows: object[]) => ({ resources: rows.map((data, index) => ({ id: String(index), type: 'x', data })) });
const project = (uid: string, stage: string, name = `Project ${uid}`) => ({ uid, slug: `slug-${uid}`, name, stage });

/** Routes the query-service reads by `type`; each handler receives the request params. */
function routeQueries(handlers: {
  committee_member?: (p: Record<string, unknown>) => unknown;
  committee?: (p: Record<string, unknown>) => unknown;
  v1_meeting?: (p: Record<string, unknown>) => unknown;
}): void {
  proxyRequest.mockImplementation(async (_req: unknown, _svc: string, _path: string, _method: string, params: Record<string, unknown>) => {
    const handler = handlers[params['type'] as keyof typeof handlers];
    if (!handler) return page([]);
    return handler(params);
  });
}

describe('MyFormationsService (#7028)', () => {
  let service: InstanceType<typeof MyFormationsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    getDirectGrantProjectRows.mockResolvedValue([]);
    fetchProjectsByUids.mockResolvedValue(new Map());
    fetchSettings.mockResolvedValue(new Map());
    routeQueries({});
    service = new MyFormationsService();
  });

  it('lists directly granted projects in a live formation stage only, with launch and next meeting', async () => {
    getDirectGrantProjectRows.mockResolvedValue([
      project('p-draft', 'Prospect'),
      project('p-explore', 'Formation - Exploratory'),
      project('p-active', 'Active'),
      project('p-archived', 'Archived'),
      project('p-disengaged', 'Formation - Disengaged'),
    ]);
    fetchSettings.mockResolvedValue(new Map([['p-explore', { uid: 'p-explore', announcement_date: '2027-01-15' }]]));
    routeQueries({
      v1_meeting: () =>
        page([
          { project_uid: 'p-explore', start_time: '2026-12-01T10:00:00Z', next_occurrence_start_time: '2026-12-20T10:00:00Z' },
          { project_uid: 'p-explore', start_time: '2026-12-30T10:00:00Z' },
        ]),
    });

    const result = await service.getMyFormations(req, 'auth0|someone', NOW);

    expect(result.state).toBe('complete');
    expect(result.formations.map((row) => [row.uid, row.stage]).sort()).toEqual([
      ['p-draft', 'prospect'],
      ['p-explore', 'exploratory'],
    ]);
    const explore = result.formations.find((row) => row.uid === 'p-explore');
    expect(explore).toMatchObject({ announcement_date: '2027-01-15', next_meeting_start: '2026-12-20T10:00:00Z' });
    expect(result.formations.find((row) => row.uid === 'p-draft')).toMatchObject({ announcement_date: null, next_meeting_start: null });
  });

  it('normalises a timestamped announcement date to its calendar date', async () => {
    getDirectGrantProjectRows.mockResolvedValue([project('p-explore', 'Formation - Exploratory')]);
    fetchSettings.mockResolvedValue(new Map([['p-explore', { uid: 'p-explore', announcement_date: '2027-01-15T00:00:00Z' }]]));
    routeQueries({ v1_meeting: () => page([]) });

    const result = await service.getMyFormations(req, 'auth0|someone', NOW);

    expect(result.formations[0]).toMatchObject({ announcement_date: '2027-01-15' });
  });

  it('keeps a recurring series whose reported next occurrence is already under way, using its next non-cancelled future occurrence', async () => {
    getDirectGrantProjectRows.mockResolvedValue([project('p-explore', 'Formation - Exploratory')]);
    fetchSettings.mockResolvedValue(new Map());
    routeQueries({
      v1_meeting: () =>
        page([
          {
            project_uid: 'p-explore',
            start_time: '2026-11-01T10:00:00Z',
            next_occurrence_start_time: '2026-11-30T10:00:00Z',
            cancelled_occurrences: [String(Math.floor(Date.parse('2026-12-10T10:00:00Z') / 1000))],
            occurrences: [
              { occurrence_id: String(Math.floor(Date.parse('2026-11-30T10:00:00Z') / 1000)), start_time: '2026-11-30T10:00:00Z', duration: 60 },
              { occurrence_id: String(Math.floor(Date.parse('2026-12-10T10:00:00Z') / 1000)), start_time: '2026-12-10T10:00:00Z', duration: 60 },
              { occurrence_id: 'cancelled-status', start_time: '2026-12-12T10:00:00Z', duration: 60, status: 'cancel' },
              { occurrence_id: 'later', start_time: '2026-12-17T10:00:00Z', duration: 60 },
            ],
          },
        ]),
    });

    const result = await service.getMyFormations(req, 'auth0|someone', NOW);

    expect(result.formations[0]).toMatchObject({ next_meeting_start: '2026-12-17T10:00:00Z' });
  });

  it('honours the indexed is_cancelled flag, and never falls back to the reported time once an occurrence list leaves nothing upcoming', async () => {
    getDirectGrantProjectRows.mockResolvedValue([project('p-explore', 'Formation - Exploratory'), project('p-draft', 'Prospect')]);
    fetchSettings.mockResolvedValue(new Map());
    routeQueries({
      v1_meeting: () =>
        page([
          {
            project_uid: 'p-explore',
            start_time: '2026-11-01T10:00:00Z',
            next_occurrence_start_time: '2026-12-15T10:00:00Z',
            occurrences: [
              { occurrence_id: 'a', start_time: '2026-12-15T10:00:00Z', duration: 60, is_cancelled: true },
              { occurrence_id: 'b', start_time: '2026-12-22T10:00:00Z', duration: 60, is_cancelled: false },
            ],
          },
          {
            project_uid: 'p-draft',
            start_time: '2026-11-01T10:00:00Z',
            next_occurrence_start_time: '2026-12-15T10:00:00Z',
            occurrences: [{ occurrence_id: 'c', start_time: '2026-12-15T10:00:00Z', duration: 60, is_cancelled: true }],
          },
        ]),
    });

    const result = await service.getMyFormations(req, 'auth0|someone', NOW);

    expect(result.formations.find((row) => row.uid === 'p-explore')).toMatchObject({ next_meeting_start: '2026-12-22T10:00:00Z' });
    expect(result.formations.find((row) => row.uid === 'p-draft')).toMatchObject({ next_meeting_start: null });
  });

  it('adds projects reached through an active group seat, skips inactive seats, and does not duplicate a project that is also granted', async () => {
    getDirectGrantProjectRows.mockResolvedValue([project('p-both', 'Formation - Engaged')]);
    routeQueries({
      committee_member: (params) => {
        expect(params['tags_all']).toEqual(['username:someone']);
        return page([{ committee_uid: 'c-1', status: 'Active' }, { committee_uid: 'c-2' }, { committee_uid: 'c-3', status: 'Inactive' }]);
      },
      committee: (params) => {
        expect(params['filters_or']).toEqual(['uid:c-1', 'uid:c-2']);
        return page([
          { uid: 'c-1', project_uid: 'p-group' },
          { uid: 'c-2', project_uid: 'p-both' },
        ]);
      },
    });
    fetchProjectsByUids.mockResolvedValue(new Map([['p-group', project('p-group', 'Formation - On Hold')]]));

    const result = await service.getMyFormations(req, 'auth0|someone', NOW);

    expect(fetchProjectsByUids).toHaveBeenCalledWith(req, ['p-group']);
    expect(result.formations.map((row) => [row.uid, row.stage]).sort()).toEqual([
      ['p-both', 'engaged'],
      ['p-group', 'on_hold'],
    ]);
  });

  it('reads meetings in batches, never one request per project', async () => {
    const many = Array.from({ length: QUERY_SERVICE_FILTERS_OR_BATCH_SIZE + 5 }, (_unused, index) => project(`p-${index}`, 'Prospect'));
    getDirectGrantProjectRows.mockResolvedValue(many);

    await service.getMyFormations(req, 'someone', NOW);

    const meetingCalls = proxyRequest.mock.calls.filter((call) => (call[4] as Record<string, unknown>)['type'] === 'v1_meeting');
    expect(meetingCalls).toHaveLength(2);
    expect(fetchSettings).toHaveBeenCalledTimes(1);
  });

  it('returns partial, not an empty complete list, when a membership source fails', async () => {
    getDirectGrantProjectRows.mockRejectedValue(new Error('upstream down'));

    const result = await service.getMyFormations(req, 'someone', NOW);

    expect(result).toEqual({ formations: [], state: 'partial' });
    expect(logger.warning).toHaveBeenCalled();
  });

  it('keeps the granted rows and flags partial when only the group membership read fails', async () => {
    getDirectGrantProjectRows.mockResolvedValue([project('p-1', 'Prospect')]);
    routeQueries({
      committee_member: () => {
        throw new Error('query service down');
      },
    });

    const result = await service.getMyFormations(req, 'someone', NOW);

    expect(result.state).toBe('partial');
    expect(result.formations.map((row) => row.uid)).toEqual(['p-1']);
  });

  it('degrades launch and next meeting to null, without partial, when the enrichment reads fail', async () => {
    getDirectGrantProjectRows.mockResolvedValue([project('p-1', 'Prospect')]);
    fetchSettings.mockRejectedValue(new Error('settings refused'));
    routeQueries({
      v1_meeting: () => {
        throw new Error('meetings down');
      },
    });

    const result = await service.getMyFormations(req, 'someone', NOW);

    expect(result.state).toBe('complete');
    expect(result.formations).toEqual([expect.objectContaining({ uid: 'p-1', announcement_date: null, next_meeting_start: null })]);
  });

  it('shows no next meeting rather than a later one when a meeting page fails partway', async () => {
    getDirectGrantProjectRows.mockResolvedValue([project('p-1', 'Prospect')]);
    routeQueries({
      v1_meeting: (params) => {
        if (params['page_token']) {
          throw new Error('page 2 down');
        }
        return { ...page([{ project_uid: 'p-1', start_time: '2027-03-01T10:00:00Z' }]), page_token: 'next' };
      },
    });

    const result = await service.getMyFormations(req, 'someone', NOW);

    expect(result.state).toBe('complete');
    expect(result.formations[0].next_meeting_start).toBeNull();
  });

  it('ignores meetings that already started', async () => {
    getDirectGrantProjectRows.mockResolvedValue([project('p-1', 'Prospect')]);
    routeQueries({ v1_meeting: () => page([{ project_uid: 'p-1', start_time: '2026-12-09T10:00:00Z' }]) });

    const result = await service.getMyFormations(req, 'someone', NOW);

    expect(result.formations[0].next_meeting_start).toBeNull();
  });

  it('returns an empty complete list, with no enrichment reads, when the caller belongs to no formation', async () => {
    const result = await service.getMyFormations(req, 'someone', NOW);

    expect(result).toEqual({ formations: [], state: 'complete' });
    expect(fetchSettings).not.toHaveBeenCalled();
  });
});
