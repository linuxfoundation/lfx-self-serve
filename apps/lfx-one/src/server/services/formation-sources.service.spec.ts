// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import {
  FORMATION_RECORD_CONFLICT_CODE,
  FORMATION_TEAM_REQUIRED_CODE,
  INVALID_FORMATION_SOURCE_CODE,
  NOT_PROJECT_WRITER_CODE,
} from '@lfx-one/shared/constants';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const checkSingleAccess = vi.fn();
const checkSingleAccessStrict = vi.fn();
const getCommittees = vi.fn();
const fetchAllQueryResources = vi.fn();
const fetchWithETag = vi.fn();
const updateWithETag = vi.fn();
const proxyRequest = vi.fn();

vi.mock('./access-check.service', () => ({
  AccessCheckService: class {
    public checkSingleAccess = (...args: unknown[]) => checkSingleAccess(...args);
    public checkSingleAccessStrict = (...args: unknown[]) => checkSingleAccessStrict(...args);
  },
}));
vi.mock('./committee.service', () => ({
  CommitteeService: class {
    public getCommittees = (...args: unknown[]) => getCommittees(...args);
  },
}));
vi.mock('./etag.service', () => ({
  ETagService: class {
    public fetchWithETag = (...args: unknown[]) => fetchWithETag(...args);
    public updateWithETag = (...args: unknown[]) => updateWithETag(...args);
  },
}));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = (...args: unknown[]) => proxyRequest(...args);
  },
}));
vi.mock('../helpers/query-service.helper', () => ({ fetchAllQueryResources: (...args: unknown[]) => fetchAllQueryResources(...args) }));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

const { FormationSourcesService } = await import('./formation-sources.service');

const PROJECT = 'proj-1';
const COMMITTEE_A = '11111111-1111-4111-8111-111111111111';
const COMMITTEE_B = '33333333-3333-4333-8333-333333333333';
const LIST_A = '22222222-2222-4222-8222-222222222222';
const LIST_NUMERIC = '157996';
const req = { path: '/api/formations/proj-1/sources' } as Request;

describe('FormationSourcesService', () => {
  const service = new FormationSourcesService();

  beforeEach(() => {
    vi.clearAllMocks();
    checkSingleAccess.mockResolvedValue(true);
    checkSingleAccessStrict.mockResolvedValue(true);
    getCommittees.mockResolvedValue([
      { uid: COMMITTEE_B, name: 'technical', display_name: 'Technical Committee' },
      { uid: COMMITTEE_A, name: 'formation' },
    ]);
    fetchAllQueryResources.mockResolvedValue([{ uid: LIST_A, title: 'Formation List', group_name: 'formation' }]);
    proxyRequest.mockResolvedValue({ uid: PROJECT, formation_committee_uid: COMMITTEE_A });
    fetchWithETag.mockResolvedValue({ data: { uid: PROJECT, writers: [], announcement_date: '' }, etag: '7' });
    updateWithETag.mockImplementation(async (_req, _svc, _path, _etag, data) => data);
  });

  describe('access', () => {
    it('refuses a caller outside the formation team before any upstream read', async () => {
      checkSingleAccess.mockResolvedValue(false);

      await expect(service.getSources(req, PROJECT)).rejects.toMatchObject({ code: FORMATION_TEAM_REQUIRED_CODE });
      await expect(service.updateSources(req, PROJECT, { formation_committee_uid: COMMITTEE_A })).rejects.toMatchObject({ code: FORMATION_TEAM_REQUIRED_CODE });

      expect(proxyRequest).not.toHaveBeenCalled();
      expect(getCommittees).not.toHaveBeenCalled();
      expect(fetchWithETag).not.toHaveBeenCalled();
      expect(updateWithETag).not.toHaveBeenCalled();
    });

    it('refuses a caller who is not a writer on the project', async () => {
      checkSingleAccessStrict.mockResolvedValue(false);

      await expect(service.getSources(req, PROJECT)).rejects.toMatchObject({ code: NOT_PROJECT_WRITER_CODE });
      await expect(service.updateSources(req, PROJECT, { formation_committee_uid: COMMITTEE_A })).rejects.toMatchObject({ code: NOT_PROJECT_WRITER_CODE });
      expect(updateWithETag).not.toHaveBeenCalled();
    });

    it('checks writer_guard on the project and team membership', async () => {
      await service.getSources(req, PROJECT);

      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'project', id: PROJECT, access: 'writer_guard' });
      expect(checkSingleAccess).toHaveBeenCalledWith(req, expect.objectContaining({ resource: 'team', access: 'member' }));
    });
  });

  describe('getSources', () => {
    it('returns the stored markers and the project’s own committees and lists, sorted by name', async () => {
      const result = await service.getSources(req, PROJECT);

      expect(result).toEqual({
        formation_committee_uid: COMMITTEE_A,
        formation_mailing_list_uid: null,
        formation_lead: null,
        committees: [
          { uid: COMMITTEE_A, name: 'formation' },
          { uid: COMMITTEE_B, name: 'Technical Committee' },
        ],
        mailing_lists: [{ uid: LIST_A, name: 'Formation List' }],
      });
      expect(getCommittees).toHaveBeenCalledWith(req, { tags: `project_uid:${PROJECT}` }, expect.objectContaining({ requireComplete: true }));
    });

    it('reports an empty or missing marker as null', async () => {
      proxyRequest.mockResolvedValue({ uid: PROJECT, formation_committee_uid: '', formation_mailing_list_uid: '  ' });

      const result = await service.getSources(req, PROJECT);

      expect(result.formation_committee_uid).toBeNull();
      expect(result.formation_mailing_list_uid).toBeNull();
    });

    it('fails instead of showing "Not set" when the settings cannot be read', async () => {
      proxyRequest.mockRejectedValue(new Error('upstream down'));

      await expect(service.getSources(req, PROJECT)).rejects.toThrow('upstream down');
    });
  });

  describe('Formation Lead (#7827)', () => {
    const LEAD = { name: 'Pat Lead', email: 'pat.lead@example.test' };
    const STORED = {
      uid: PROJECT,
      announcement_date: '2026-10-25',
      mission_statement: 'Synthetic mission',
      writers: [{ name: 'Wren Writer', email: 'wren@example.test', username: 'wren' }],
      auditors: [],
      meeting_coordinators: [],
      executive_director: { name: 'Eli Director', email: 'eli@example.test', username: 'eli' },
      formation_lead: { name: 'Sam Old', email: 'sam.old@example.test' },
      formation_committee_uid: COMMITTEE_A,
    };

    beforeEach(() => fetchWithETag.mockResolvedValue({ data: STORED, etag: '11' }));

    it('returns the stored lead', async () => {
      proxyRequest.mockResolvedValue(STORED);

      expect((await service.getSources(req, PROJECT)).formation_lead).toEqual(STORED.formation_lead);
    });

    it('writes the lead under the ETag and leaves every other stored field as it was', async () => {
      const result = await service.updateSources(req, PROJECT, { formation_lead: LEAD });

      expect(updateWithETag).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        `/projects/${PROJECT}/settings`,
        '11',
        { ...STORED, formation_lead: LEAD },
        'update_formation_sources'
      );
      expect(result.formation_lead).toEqual(LEAD);
      expect(getCommittees).not.toHaveBeenCalled();
    });

    it('clears the lead with {} and reports it as not set', async () => {
      const result = await service.updateSources(req, PROJECT, { formation_lead: {} });

      expect(updateWithETag.mock.calls[0][4]).toEqual({ ...STORED, formation_lead: {} });
      expect(result.formation_lead).toBeNull();
    });

    it('refuses a non-member before reading or writing', async () => {
      checkSingleAccess.mockResolvedValue(false);

      await expect(service.updateSources(req, PROJECT, { formation_lead: LEAD })).rejects.toMatchObject({
        statusCode: 403,
        code: FORMATION_TEAM_REQUIRED_CODE,
      });
      expect(fetchWithETag).not.toHaveBeenCalled();
      expect(updateWithETag).not.toHaveBeenCalled();
    });
  });

  describe('updateSources', () => {
    it('reads the stored settings, changes only the picked marker and writes the whole document back under the ETag', async () => {
      const result = await service.updateSources(req, PROJECT, { formation_committee_uid: COMMITTEE_A });

      expect(updateWithETag).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        `/projects/${PROJECT}/settings`,
        '7',
        expect.objectContaining({ uid: PROJECT, writers: [], formation_committee_uid: COMMITTEE_A }),
        'update_formation_sources'
      );
      expect(result).toEqual({ formation_committee_uid: COMMITTEE_A, formation_mailing_list_uid: null, formation_lead: null });
    });

    it('accepts a numeric mailing list id, which is what lists synced from v1 carry', async () => {
      fetchAllQueryResources.mockResolvedValue([{ uid: LIST_NUMERIC, title: 'Formation List', group_name: 'formation' }]);

      const result = await service.updateSources(req, PROJECT, { formation_mailing_list_uid: LIST_NUMERIC });

      expect(updateWithETag.mock.calls[0][4].formation_mailing_list_uid).toBe(LIST_NUMERIC);
      expect(result.formation_mailing_list_uid).toBe(LIST_NUMERIC);
    });

    it('sends a cleared marker as an empty string and needs no committee or list lookup', async () => {
      fetchWithETag.mockResolvedValue({ data: { uid: PROJECT, formation_committee_uid: COMMITTEE_A }, etag: '9' });

      const result = await service.updateSources(req, PROJECT, { formation_committee_uid: '' });

      expect(updateWithETag.mock.calls[0][4].formation_committee_uid).toBe('');
      expect(getCommittees).not.toHaveBeenCalled();
      expect(fetchAllQueryResources).not.toHaveBeenCalled();
      expect(result.formation_committee_uid).toBeNull();
    });

    it('refuses a committee or list that is not on the project, without reading or writing settings', async () => {
      await expect(service.updateSources(req, PROJECT, { formation_committee_uid: '44444444-4444-4444-8444-444444444444' })).rejects.toMatchObject({
        statusCode: 400,
        code: INVALID_FORMATION_SOURCE_CODE,
      });
      await expect(service.updateSources(req, PROJECT, { formation_mailing_list_uid: '44444444-4444-4444-8444-444444444444' })).rejects.toMatchObject({
        code: INVALID_FORMATION_SOURCE_CODE,
      });

      expect(fetchWithETag).not.toHaveBeenCalled();
      expect(updateWithETag).not.toHaveBeenCalled();
    });

    it('rejects a malformed body before any access check or upstream call', async () => {
      await expect(service.updateSources(req, PROJECT, { formation_committee_uid: 'nope' })).rejects.toBeDefined();

      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
      expect(fetchWithETag).not.toHaveBeenCalled();
    });

    it.each([409, 412])('maps a stale ETag (%i) to the conflict the drawer already handles', async (statusCode) => {
      updateWithETag.mockRejectedValue(Object.assign(new Error('stale'), { statusCode }));

      await expect(service.updateSources(req, PROJECT, { formation_committee_uid: COMMITTEE_A })).rejects.toMatchObject({
        statusCode: 409,
        code: FORMATION_RECORD_CONFLICT_CODE,
      });
    });

    it('maps a missing project to not-found', async () => {
      fetchWithETag.mockRejectedValue(Object.assign(new Error('gone'), { statusCode: 404 }));

      await expect(service.updateSources(req, PROJECT, { formation_committee_uid: COMMITTEE_A })).rejects.toMatchObject({ statusCode: 404 });
    });
  });
});
