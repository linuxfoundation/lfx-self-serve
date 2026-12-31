// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

const {
  gatewayFetch,
  isImpersonating,
  getProjectSfidByUid,
  isLfStaff,
  canConnectGitlabGroups,
  gitlabGroupPermissions,
  gerritInstancePermissions,
  hasGitlabPermission,
  canViewSignatures,
  canViewEvents,
  gatewayFetchBinary,
} = vi.hoisted(() => ({
  gatewayFetch: vi.fn(),
  isImpersonating: vi.fn(),
  getProjectSfidByUid: vi.fn(),
  isLfStaff: vi.fn(),
  canConnectGitlabGroups: vi.fn(),
  gitlabGroupPermissions: vi.fn(),
  gerritInstancePermissions: vi.fn(),
  hasGitlabPermission: vi.fn(),
  canViewSignatures: vi.fn(),
  canViewEvents: vi.fn(),
  gatewayFetchBinary: vi.fn(),
}));

vi.mock('../helpers/gateway-fetch.helper', () => ({ gatewayFetch }));
vi.mock('../helpers/gateway-fetch-binary.helper', () => ({ gatewayFetchBinary }));
vi.mock('../helpers/cla-service-url.helper', () => ({ claServiceBaseUrl: () => 'https://gw.example.org/cla-service' }));
vi.mock('../utils/auth-helper', () => ({ isImpersonating }));
vi.mock('./project.service', () => ({
  ProjectService: class {
    public getProjectSfidByUid = getProjectSfidByUid;
  },
}));
vi.mock('./project-cla-access.service', () => ({
  ProjectClaAccessService: class {
    public isLfStaff = isLfStaff;
    public canConnectGitlabGroups = canConnectGitlabGroups;
    public gitlabGroupPermissions = gitlabGroupPermissions;
    public gerritInstancePermissions = gerritInstancePermissions;
    public hasGitlabPermission = hasGitlabPermission;
    public canViewSignatures = canViewSignatures;
    public canViewEvents = canViewEvents;
  },
}));
vi.mock('./logger.service', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  PROJECT_CLA_ACTIVITY_ERRORS,
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_ERROR_MESSAGES,
  PROJECT_GERRIT_INSTANCE_COPY,
  PROJECT_GITLAB_GROUP_COPY,
  PROJECT_ICLA_SIGNATURE_ERRORS,
} from '@lfx-one/shared/constants';

import { MicroserviceError } from '../errors';
import type { EasyClaGroupSummary } from '../types/cla.types';
import { logger } from './logger.service';
import {
  claGroupEventsProjectSfid,
  ProjectClaService,
  projectClaActivityScope,
  toProjectCclaSignature,
  toProjectClaActivityEntry,
  toProjectClaError,
  toProjectIclaSignature,
} from './project-cla.service';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const PROJECT_SFID = 'a0900000000TestAAA';
const CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c1';
const TEMPLATE_ID = '00000000-0000-4000-8000-0000000000a1';
const ICLA_PDF = 'https://files.example.org/icla.pdf';
const CCLA_PDF = 'https://files.example.org/ccla.pdf';

const SUMMARY: EasyClaGroupSummary = {
  cla_group_id: CLA_GROUP_ID,
  cla_group_name: 'Synthetic CLA Group',
  icla_enabled: true,
  ccla_enabled: true,
  template_id: TEMPLATE_ID,
  icla_pdf_url: ICLA_PDF,
  ccla_pdf_url: CCLA_PDF,
  project_list: [],
};

const TEMPLATES = [
  { ID: 'another-template', Name: 'ASWF Style' },
  { ID: TEMPLATE_ID, Name: 'Apache Style', iclaHtmlBody: '<p>body</p>' },
];

function req(overrides: Partial<Request> = {}): Request {
  return { apiGatewayToken: 'gateway-token', bearerToken: 'v2-token', ...overrides } as unknown as Request;
}

function upstreamError(status: number, body?: string): MicroserviceError {
  return new MicroserviceError(`Failed to fetch project CLA groups: ${status}`, status, PROJECT_CLA_ERROR_CODES.unavailable, {
    operation: 'list_project_cla_groups',
    errorBody: body,
  });
}

describe('ProjectClaService', () => {
  let service: ProjectClaService;

  beforeEach(() => {
    vi.clearAllMocks();
    isImpersonating.mockReturnValue(false);
    getProjectSfidByUid.mockResolvedValue(PROJECT_SFID);
    isLfStaff.mockResolvedValue(false);
    canConnectGitlabGroups.mockResolvedValue(true);
    gitlabGroupPermissions.mockResolvedValue({ view: true, create: true });
    gerritInstancePermissions.mockResolvedValue({ view: true, remove: true });
    hasGitlabPermission.mockResolvedValue(true);
    canViewSignatures.mockResolvedValue(true);
    canViewEvents.mockResolvedValue(true);
    service = new ProjectClaService();
  });

  describe('resolveProjectSfid', () => {
    it('returns the Salesforce id the lookup answers', async () => {
      await expect(service.resolveProjectSfid(req(), PROJECT_UID)).resolves.toBe(PROJECT_SFID);
      expect(getProjectSfidByUid).toHaveBeenCalledWith(expect.anything(), PROJECT_UID);
    });

    it.each([
      ['no mapping or a failed lookup', null],
      ['an answer that is not a Salesforce id', 'error:not-found'],
    ])('answers 404 EASYCLA_PROJECT_UNAVAILABLE for %s', async (_case, answer) => {
      getProjectSfidByUid.mockResolvedValue(answer);

      await expect(service.resolveProjectSfid(req(), PROJECT_UID)).rejects.toMatchObject({
        statusCode: 404,
        code: PROJECT_CLA_ERROR_CODES.projectUnavailable,
      });
    });
  });

  describe('listClaGroups', () => {
    it('asks EasyCLA for the Salesforce project with the user token and maps the groups', async () => {
      gatewayFetch.mockResolvedValue({
        list: [
          {
            foundationLevelCLA: true,
            cla_group_id: CLA_GROUP_ID,
            cla_group_name: 'Synthetic CLA Group',
            cla_group_description: 'Synthetic description',
            icla_enabled: true,
            ccla_enabled: true,
            ccla_requires_icla: false,
            template_id: 'synthetic-template',
            foundation_sfid: PROJECT_SFID,
            foundation_name: 'Synthetic Foundation',
            total_signatures: 7,
            setup_completion_pct: 80,
            icla_pdf_url: 'https://files.example.org/icla.pdf',
            ccla_pdf_url: 'https://files.example.org/ccla.pdf',
            project_list: [{ project_sfid: PROJECT_SFID, project_name: 'Synthetic Project', repositories_count: 2 }],
          },
        ],
      });

      const groups = await service.listClaGroups(req(), PROJECT_SFID);

      const [, url, options] = gatewayFetch.mock.calls[0];
      expect(url).toBe(`https://gw.example.org/cla-service/v4/foundation/${PROJECT_SFID}/cla-groups`);
      expect(options.bearerToken).toBeUndefined();
      // A CLA Group created a moment ago has to be in the project's list, so the list is never read from the gateway cache.
      expect(options.bypassCache).toBe(true);
      expect(groups).toEqual([
        {
          claGroupId: CLA_GROUP_ID,
          claGroupName: 'Synthetic CLA Group',
          claGroupDescription: 'Synthetic description',
          foundationLevelCla: true,
          foundationSfid: PROJECT_SFID,
          foundationName: 'Synthetic Foundation',
          iclaEnabled: true,
          cclaEnabled: true,
          cclaRequiresIcla: false,
          templateId: 'synthetic-template',
          customTemplate: false,
          repositoriesCount: 0,
          totalSignatures: 7,
          setupCompletionPct: 80,
          projects: [{ projectSfid: PROJECT_SFID, projectName: 'Synthetic Project', repositoriesCount: 2 }],
        },
      ]);
      expect(JSON.stringify(groups)).not.toContain('files.example.org');
    });

    it('reads as the impersonated user while impersonating', async () => {
      isImpersonating.mockReturnValue(true);
      gatewayFetch.mockResolvedValue({ list: [] });

      await service.listClaGroups(req(), PROJECT_SFID);

      expect(gatewayFetch.mock.calls[0][2].bearerToken).toBe('v2-token');
    });

    it('treats an empty answer as no CLA Groups', async () => {
      gatewayFetch.mockResolvedValue(null);
      await expect(service.listClaGroups(req(), PROJECT_SFID)).resolves.toEqual([]);
    });

    it.each([
      ['an envelope with no list', {}],
      ['a list that is not an array', { list: 'not-a-list' }],
      ['an array envelope', []],
      ['a group that is not an object', { list: [null] }],
      ['a group with no id', { list: [{ cla_group_name: 'No id', project_list: [] }] }],
      ['a group with an empty id', { list: [{ cla_group_id: '', project_list: [] }] }],
      ['a project list that is not an array', { list: [{ cla_group_id: CLA_GROUP_ID, project_list: {} }] }],
      ['a project that is not an object', { list: [{ cla_group_id: CLA_GROUP_ID, project_list: [null] }] }],
    ])('answers 502 EASYCLA_UNAVAILABLE for %s', async (_case, answer) => {
      gatewayFetch.mockResolvedValue(answer);
      await expect(service.listClaGroups(req(), PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
    });

    it('maps an EasyCLA 403 to EASYCLA_FORBIDDEN without the upstream body', async () => {
      gatewayFetch.mockRejectedValue(upstreamError(403, '{"Code":403,"Message":"User someone does not have access"}'));

      const error = (await service.listClaGroups(req(), PROJECT_SFID).catch((e: unknown) => e)) as MicroserviceError;

      expect(error).toBeInstanceOf(MicroserviceError);
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe(PROJECT_CLA_ERROR_CODES.forbidden);
      expect(error.clientMessage).toBe(PROJECT_CLA_ERROR_MESSAGES.forbidden);
      expect(error.errorBody).toBeUndefined();
      expect(JSON.stringify(error.toResponse())).not.toContain('someone');
    });
  });

  describe('custom template', () => {
    it.each([
      ['no template id', undefined],
      ['an empty template id', ''],
    ])('marks a group with %s as custom', async (_case, templateId) => {
      gatewayFetch.mockResolvedValue({ list: [{ cla_group_id: CLA_GROUP_ID, template_id: templateId }] });

      const [group] = await service.listClaGroups(req(), PROJECT_SFID);

      expect(group.customTemplate).toBe(true);
      expect(group.templateId).toBe('');
    });
  });

  describe('listClaGroupSummaries', () => {
    it('returns EasyCLA’s records as they came, for the membership check', async () => {
      gatewayFetch.mockResolvedValue({ list: [SUMMARY] });

      await expect(service.listClaGroupSummaries(req(), PROJECT_SFID)).resolves.toEqual([SUMMARY]);
    });

    it('reads through the gateway cache unless a fresh list is asked for', async () => {
      gatewayFetch.mockResolvedValue({ list: [SUMMARY] });

      await service.listClaGroupSummaries(req(), PROJECT_SFID);
      await service.listClaGroupSummaries(req(), PROJECT_SFID, true);

      expect(gatewayFetch.mock.calls[0][2].bypassCache).toBeUndefined();
      expect(gatewayFetch.mock.calls[1][2].bypassCache).toBe(true);
    });
  });

  describe('CLA Groups EasyCLA’s list leaves out', () => {
    const CHILD_SFID = 'a0900000000ChilAAA';
    const CHILD_CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c2';
    const CHILD_SUMMARY: EasyClaGroupSummary = {
      cla_group_id: CHILD_CLA_GROUP_ID,
      cla_group_name: 'Child CLA Group',
      foundation_sfid: PROJECT_SFID,
      project_list: [{ project_sfid: CHILD_SFID }],
    };
    const listUrl = (sfid: string): string => `https://gw.example.org/cla-service/v4/foundation/${sfid}/cla-groups`;
    const MAPPING_URL = `https://gw.example.org/cla-service/v4/foundation-mapping?foundationSFID=${PROJECT_SFID}`;
    const OWN_FILED = { cla_group_id: CLA_GROUP_ID, project_sfid_list: [PROJECT_SFID] };
    const CHILD_FILED = { cla_group_id: CHILD_CLA_GROUP_ID, project_sfid_list: [CHILD_SFID] };
    const mapping = (...groups: unknown[]): unknown => ({ list: [{ foundation_sfid: PROJECT_SFID, cla_groups: groups }] });

    /** Answers each address with its entry; an `Error` entry is thrown, an address with no entry fails the test. */
    function upstream(answers: Record<string, unknown>): void {
      gatewayFetch.mockImplementation(async (_req: Request, url: string) => {
        if (!(url in answers)) throw new Error(`unexpected upstream call: ${url}`);
        if (answers[url] instanceof Error) throw answers[url];
        return answers[url];
      });
    }

    const calledUrls = (): string[] => gatewayFetch.mock.calls.map((call) => call[1] as string);

    describe('listClaGroupsFiledUnder', () => {
      it('returns the CLA Groups EasyCLA’s table of enrolled projects files under the project', async () => {
        upstream({ [MAPPING_URL]: mapping(OWN_FILED, CHILD_FILED) });

        await expect(service.listClaGroupsFiledUnder(req(), PROJECT_SFID)).resolves.toEqual([OWN_FILED, CHILD_FILED]);
      });

      it('treats a project with nothing filed under it as no CLA Groups', async () => {
        upstream({ [MAPPING_URL]: { list: [] } });

        await expect(service.listClaGroupsFiledUnder(req(), PROJECT_SFID)).resolves.toEqual([]);
      });

      it.each([
        ['no list', {}],
        ['CLA Groups that are not a list', { list: [{ cla_groups: 'none' }] }],
        ['a project that is not text', mapping({ cla_group_id: CHILD_CLA_GROUP_ID, project_sfid_list: [7] })],
      ])('answers 502 EASYCLA_UNAVAILABLE for an answer with %s', async (_case, answer) => {
        upstream({ [MAPPING_URL]: answer });

        await expect(service.listClaGroupsFiledUnder(req(), PROJECT_SFID)).rejects.toMatchObject({
          statusCode: 502,
          code: PROJECT_CLA_ERROR_CODES.unavailable,
        });
      });

      it('reads through the gateway cache unless a fresh read is asked for', async () => {
        upstream({ [MAPPING_URL]: { list: [] } });

        await service.listClaGroupsFiledUnder(req(), PROJECT_SFID);
        await service.listClaGroupsFiledUnder(req(), PROJECT_SFID, true);

        expect(gatewayFetch.mock.calls[0][2].bypassCache).toBeUndefined();
        expect(gatewayFetch.mock.calls[1][2].bypassCache).toBe(true);
      });
    });

    describe('listAllClaGroupSummaries', () => {
      it('adds a CLA Group filed under the project that the list leaves out, read through one of its projects', async () => {
        upstream({
          [listUrl(PROJECT_SFID)]: { list: [SUMMARY] },
          [MAPPING_URL]: mapping(OWN_FILED, CHILD_FILED),
          [listUrl(CHILD_SFID)]: { list: [CHILD_SUMMARY] },
        });

        await expect(service.listAllClaGroupSummaries(req(), PROJECT_SFID)).resolves.toEqual([SUMMARY, CHILD_SUMMARY]);
        expect(calledUrls().sort()).toEqual([listUrl(PROJECT_SFID), MAPPING_URL, listUrl(CHILD_SFID)].sort());
      });

      it('reads nothing more when the list has every CLA Group filed under the project', async () => {
        upstream({ [listUrl(PROJECT_SFID)]: { list: [SUMMARY] }, [MAPPING_URL]: mapping(OWN_FILED) });

        await expect(service.listAllClaGroupSummaries(req(), PROJECT_SFID)).resolves.toEqual([SUMMARY]);
        expect(gatewayFetch).toHaveBeenCalledTimes(2);
      });

      it.each([
        ['cannot be read', upstreamError(500)],
        ['is refused', upstreamError(403)],
        ['is malformed', { list: [{ cla_groups: 'none' }] }],
      ])('keeps EasyCLA’s list as it came when the table of enrolled projects %s', async (_case, answer) => {
        upstream({ [listUrl(PROJECT_SFID)]: { list: [SUMMARY] }, [MAPPING_URL]: answer });

        await expect(service.listAllClaGroupSummaries(req(), PROJECT_SFID)).resolves.toEqual([SUMMARY]);
      });

      it.each([
        ['its project’s list cannot be read', upstreamError(500)],
        ['its project’s list does not have it', { list: [] }],
      ])('leaves out a CLA Group when %s', async (_case, answer) => {
        upstream({ [listUrl(PROJECT_SFID)]: { list: [SUMMARY] }, [MAPPING_URL]: mapping(OWN_FILED, CHILD_FILED), [listUrl(CHILD_SFID)]: answer });

        await expect(service.listAllClaGroupSummaries(req(), PROJECT_SFID)).resolves.toEqual([SUMMARY]);
      });

      it('leaves out a CLA Group with no project to read it through, without another read', async () => {
        upstream({
          [listUrl(PROJECT_SFID)]: { list: [SUMMARY] },
          [MAPPING_URL]: mapping(OWN_FILED, { cla_group_id: CHILD_CLA_GROUP_ID, project_sfid_list: ['not-a-salesforce-id'] }),
        });

        await expect(service.listAllClaGroupSummaries(req(), PROJECT_SFID)).resolves.toEqual([SUMMARY]);
        expect(gatewayFetch).toHaveBeenCalledTimes(2);
        expect(logger.warning).toHaveBeenCalledWith(
          expect.anything(),
          expect.any(String),
          expect.any(String),
          expect.objectContaining({ cla_group_id: CHILD_CLA_GROUP_ID, projects_tried: 0 })
        );
      });

      it('fails as EasyCLA’s list fails, whatever the table of enrolled projects answers', async () => {
        upstream({ [listUrl(PROJECT_SFID)]: upstreamError(403), [MAPPING_URL]: mapping(CHILD_FILED) });

        await expect(service.listAllClaGroupSummaries(req(), PROJECT_SFID)).rejects.toMatchObject({ statusCode: 403, code: PROJECT_CLA_ERROR_CODES.forbidden });
      });

      it('reads through the gateway cache unless a fresh list is asked for, in all three reads', async () => {
        upstream({
          [listUrl(PROJECT_SFID)]: { list: [SUMMARY] },
          [MAPPING_URL]: mapping(OWN_FILED, CHILD_FILED),
          [listUrl(CHILD_SFID)]: { list: [CHILD_SUMMARY] },
        });

        await service.listAllClaGroupSummaries(req(), PROJECT_SFID);
        expect(gatewayFetch.mock.calls.map((call) => call[2].bypassCache)).toEqual([undefined, undefined, undefined]);

        gatewayFetch.mockClear();
        await service.listAllClaGroupSummaries(req(), PROJECT_SFID, true);
        expect(gatewayFetch.mock.calls.map((call) => call[2].bypassCache)).toEqual([true, true, true]);
      });
    });

    describe('a CLA Group read through its projects', () => {
      const SECOND_SFID = 'a0900000000SecoAAA';
      const TWO_PROJECTS = { cla_group_id: CHILD_CLA_GROUP_ID, project_sfid_list: [CHILD_SFID, SECOND_SFID] };

      it.each([
        ['cannot be read', upstreamError(500)],
        ['does not have it', { list: [] }],
      ])('tries the next project when the list of the first one %s', async (_case, answer) => {
        upstream({
          [listUrl(PROJECT_SFID)]: { list: [SUMMARY] },
          [MAPPING_URL]: mapping(OWN_FILED, TWO_PROJECTS),
          [listUrl(CHILD_SFID)]: answer,
          [listUrl(SECOND_SFID)]: { list: [CHILD_SUMMARY] },
        });

        await expect(service.listAllClaGroupSummaries(req(), PROJECT_SFID)).resolves.toEqual([SUMMARY, CHILD_SUMMARY]);
        expect(logger.warning).not.toHaveBeenCalled();
      });

      it('stops after three projects and logs one warning for the CLA Group it could not read', async () => {
        const sfids = ['a0900000000Try1AAA', 'a0900000000Try2AAA', 'a0900000000Try3AAA', 'a0900000000Try4AAA'];
        upstream({
          [listUrl(PROJECT_SFID)]: { list: [SUMMARY] },
          [MAPPING_URL]: mapping({ cla_group_id: CHILD_CLA_GROUP_ID, project_sfid_list: sfids }),
          ...Object.fromEntries(sfids.map((sfid) => [listUrl(sfid), { list: [] }])),
        });

        await expect(service.listAllClaGroupSummaries(req(), PROJECT_SFID)).resolves.toEqual([SUMMARY]);
        expect(calledUrls()).not.toContain(listUrl(sfids[3]));
        expect(logger.warning).toHaveBeenCalledTimes(1);
        expect(logger.warning).toHaveBeenCalledWith(
          expect.anything(),
          expect.any(String),
          expect.any(String),
          expect.objectContaining({ cla_group_id: CHILD_CLA_GROUP_ID, projects_tried: 3 })
        );
      });
    });

    describe('the time limit of the extra reads', () => {
      const SLOW_SFID = 'a0900000000SlowAAA';
      const SLOW_SECOND_SFID = 'a0900000000Slo2AAA';
      const SLOW_CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c3';
      const never = new Promise<never>(() => undefined);

      beforeEach(() => {
        vi.useFakeTimers();
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('answers with what it has read when a CLA Group the list leaves out takes too long, and tries no further project', async () => {
        upstream({
          [listUrl(PROJECT_SFID)]: { list: [SUMMARY] },
          [MAPPING_URL]: mapping(OWN_FILED, CHILD_FILED, { cla_group_id: SLOW_CLA_GROUP_ID, project_sfid_list: [SLOW_SFID, SLOW_SECOND_SFID] }),
          [listUrl(CHILD_SFID)]: { list: [CHILD_SUMMARY] },
          [listUrl(SLOW_SFID)]: never,
        });

        const answer = service.listAllClaGroupSummaries(req(), PROJECT_SFID);
        await vi.advanceTimersByTimeAsync(10_000);

        await expect(answer).resolves.toEqual([SUMMARY, CHILD_SUMMARY]);
        expect(calledUrls()).not.toContain(listUrl(SLOW_SECOND_SFID));
        expect(logger.warning).toHaveBeenCalledWith(
          expect.anything(),
          expect.any(String),
          expect.any(String),
          expect.objectContaining({ cla_group_id: SLOW_CLA_GROUP_ID, reason: 'time limit reached' })
        );
      });

      it('starts no further batch once the time limit has passed', async () => {
        const slow = Array.from({ length: 6 }, (_unused, index) => ({
          cla_group_id: `00000000-0000-4000-8000-0000000000d${index}`,
          project_sfid_list: [`a0900000000Slo${index}AAA`],
        }));
        upstream({
          [listUrl(PROJECT_SFID)]: { list: [SUMMARY] },
          [MAPPING_URL]: mapping(OWN_FILED, ...slow),
          ...Object.fromEntries(slow.map((group) => [listUrl(group.project_sfid_list[0]), never])),
        });

        const answer = service.listAllClaGroupSummaries(req(), PROJECT_SFID);
        await vi.advanceTimersByTimeAsync(10_000);

        await expect(answer).resolves.toEqual([SUMMARY]);
        expect(calledUrls()).not.toContain(listUrl(slow[5].project_sfid_list[0]));
        expect(logger.warning).toHaveBeenCalledWith(expect.anything(), expect.any(String), expect.any(String), expect.objectContaining({ not_read: 1 }));
      });

      it('answers null from the single CLA Group lookup when the CLA Group cannot be read in time', async () => {
        upstream({ [listUrl(PROJECT_SFID)]: { list: [SUMMARY] }, [MAPPING_URL]: mapping(OWN_FILED, CHILD_FILED), [listUrl(CHILD_SFID)]: never });

        const answer = service.findClaGroupSummary(req(), PROJECT_SFID, CHILD_CLA_GROUP_ID);
        await vi.advanceTimersByTimeAsync(10_000);

        await expect(answer).resolves.toBeNull();
      });
    });

    describe('findClaGroupSummary', () => {
      const ALL_THREE = {
        [listUrl(PROJECT_SFID)]: { list: [SUMMARY] },
        [MAPPING_URL]: mapping(OWN_FILED, CHILD_FILED),
        [listUrl(CHILD_SFID)]: { list: [CHILD_SUMMARY] },
      };

      it('answers a CLA Group the list has from that one read, in any spelling of its id', async () => {
        upstream({ [listUrl(PROJECT_SFID)]: { list: [SUMMARY] } });

        await expect(service.findClaGroupSummary(req(), PROJECT_SFID, CLA_GROUP_ID.toUpperCase())).resolves.toEqual(SUMMARY);
        expect(gatewayFetch).toHaveBeenCalledTimes(1);
      });

      it('finds a CLA Group the list leaves out in the table of enrolled projects and reads it through its project', async () => {
        upstream(ALL_THREE);

        await expect(service.findClaGroupSummary(req(), PROJECT_SFID, CHILD_CLA_GROUP_ID)).resolves.toEqual(CHILD_SUMMARY);
      });

      it.each([
        ['is not filed under the project', mapping(OWN_FILED)],
        ['cannot be looked up because the table cannot be read', upstreamError(500)],
      ])('answers null for a CLA Group that %s', async (_case, answer) => {
        upstream({ [listUrl(PROJECT_SFID)]: { list: [SUMMARY] }, [MAPPING_URL]: answer });

        await expect(service.findClaGroupSummary(req(), PROJECT_SFID, CHILD_CLA_GROUP_ID)).resolves.toBeNull();
        expect(gatewayFetch).toHaveBeenCalledTimes(2);
      });

      it('fails as the list fails', async () => {
        upstream({ [listUrl(PROJECT_SFID)]: upstreamError(403) });

        await expect(service.findClaGroupSummary(req(), PROJECT_SFID, CLA_GROUP_ID)).rejects.toMatchObject({
          statusCode: 403,
          code: PROJECT_CLA_ERROR_CODES.forbidden,
        });
      });

      it('reads through the gateway cache unless fresh reads are asked for, in all three reads', async () => {
        upstream(ALL_THREE);

        await service.findClaGroupSummary(req(), PROJECT_SFID, CHILD_CLA_GROUP_ID);
        expect(gatewayFetch.mock.calls.map((call) => call[2].bypassCache)).toEqual([undefined, undefined, undefined]);

        gatewayFetch.mockClear();
        await service.findClaGroupSummary(req(), PROJECT_SFID, CHILD_CLA_GROUP_ID, true);
        expect(gatewayFetch.mock.calls.map((call) => call[2].bypassCache)).toEqual([true, true, true]);
      });
    });

    it('listClaGroups shows such a CLA Group, from fresh reads', async () => {
      upstream({
        [listUrl(PROJECT_SFID)]: { list: [SUMMARY] },
        [MAPPING_URL]: mapping(OWN_FILED, CHILD_FILED),
        [listUrl(CHILD_SFID)]: { list: [CHILD_SUMMARY] },
      });

      const groups = await service.listClaGroups(req(), PROJECT_SFID);

      expect(groups.map((group) => group.claGroupName)).toEqual(['Synthetic CLA Group', 'Child CLA Group']);
      expect(gatewayFetch.mock.calls.every((call) => call[2].bypassCache === true)).toBe(true);
    });
  });

  describe('getClaGroupDetail (#7242)', () => {
    beforeEach(() => {
      gatewayFetch.mockResolvedValue(TEMPLATES);
    });

    it('gives LF staff the template name and both template PDF addresses', async () => {
      isLfStaff.mockResolvedValue(true);

      const detail = await service.getClaGroupDetail(req(), SUMMARY);

      expect(detail).toMatchObject({
        claGroupId: CLA_GROUP_ID,
        templateId: TEMPLATE_ID,
        customTemplate: false,
        templateName: 'Apache Style',
        iclaPdfUrl: ICLA_PDF,
        cclaPdfUrl: CCLA_PDF,
      });
      const [, url] = gatewayFetch.mock.calls[0];
      expect(url).toBe('https://gw.example.org/cla-service/v4/template');
    });

    it('withholds the template PDF addresses from anyone who is not LF staff', async () => {
      const detail = await service.getClaGroupDetail(req(), SUMMARY);

      expect(detail.iclaPdfUrl).toBeNull();
      expect(detail.cclaPdfUrl).toBeNull();
      expect(detail.templateName).toBe('Apache Style');
      expect(JSON.stringify(detail)).not.toContain('files.example.org');
    });

    it('drops an address that is not https, even for LF staff', async () => {
      isLfStaff.mockResolvedValue(true);

      const detail = await service.getClaGroupDetail(req(), {
        ...SUMMARY,
        icla_pdf_url: 'javascript:alert(1)',
        ccla_pdf_url: 'http://files.example.org/ccla.pdf',
      });

      expect(detail.iclaPdfUrl).toBeNull();
      expect(detail.cclaPdfUrl).toBeNull();
    });

    it('gives LF staff null for a template type EasyCLA has no PDF for', async () => {
      isLfStaff.mockResolvedValue(true);

      const detail = await service.getClaGroupDetail(req(), { ...SUMMARY, ccla_pdf_url: '' });

      expect(detail.iclaPdfUrl).toBe(ICLA_PDF);
      expect(detail.cclaPdfUrl).toBeNull();
    });

    it('does not look up a name for a custom template', async () => {
      const detail = await service.getClaGroupDetail(req(), { ...SUMMARY, template_id: '' });

      expect(detail.customTemplate).toBe(true);
      expect(detail.templateName).toBe('');
      expect(gatewayFetch).not.toHaveBeenCalled();
    });

    it.each([
      ['the template list fails', () => gatewayFetch.mockRejectedValue(upstreamError(503))],
      ['the template list is not an array', () => gatewayFetch.mockResolvedValue({ list: TEMPLATES })],
      ['no template has the id', () => gatewayFetch.mockResolvedValue([{ ID: 'another-template', Name: 'ASWF Style' }])],
    ])('leaves the name empty and still answers when %s', async (_case, arrange) => {
      arrange();

      await expect(service.getClaGroupDetail(req(), SUMMARY)).resolves.toMatchObject({ templateName: '', claGroupId: CLA_GROUP_ID });
    });

    it('reads the template list as the impersonated user while impersonating', async () => {
      isImpersonating.mockReturnValue(true);

      await service.getClaGroupDetail(req(), SUMMARY);

      expect(gatewayFetch.mock.calls[0][2].bearerToken).toBe('v2-token');
    });
  });

  describe('listGithubOrganizations (#6711)', () => {
    it('asks EasyCLA for the project’s organizations with the user token and maps them', async () => {
      gatewayFetch.mockResolvedValue({
        list: [
          {
            github_organization_name: 'synthetic-org',
            connection_status: 'connected',
            auto_enabled: true,
            branchProtectionEnabled: true,
            installationURL: 'https://github.com/organizations/synthetic-org/settings/installations/1',
            repositories: [{ repository_name: 'synthetic-org/one' }, { repository_name: 'synthetic-org/two' }],
          },
          { github_organization_name: 'pending-org', connection_status: 'no_connection' },
        ],
      });

      const organizations = await service.listGithubOrganizations(req(), PROJECT_SFID);

      const [, url, options] = gatewayFetch.mock.calls[0];
      expect(url).toBe(`https://gw.example.org/cla-service/v4/project/${PROJECT_SFID}/github/organizations`);
      expect(options.method).toBeUndefined();
      expect(options.bearerToken).toBeUndefined();
      expect(options.bypassCache).toBe(true);
      expect(organizations).toEqual([
        {
          organizationName: 'synthetic-org',
          installed: true,
          connectionStatus: 'connected',
          autoEnabled: true,
          autoEnabledClaGroupId: '',
          autoEnabledClaGroupName: '',
          branchProtectionEnabled: true,
          repositoryCount: 2,
          configureUrl: 'https://github.com/organizations/synthetic-org/settings/installations/1',
          repositories: [
            expect.objectContaining({ name: 'synthetic-org/one', ownership: 'available' }),
            expect.objectContaining({ name: 'synthetic-org/two', ownership: 'available' }),
          ],
        },
        {
          organizationName: 'pending-org',
          installed: false,
          connectionStatus: 'no_connection',
          autoEnabled: false,
          autoEnabledClaGroupId: '',
          autoEnabledClaGroupName: '',
          branchProtectionEnabled: false,
          repositoryCount: 0,
          configureUrl: null,
          repositories: [],
        },
      ]);
    });

    it.each([
      ['connection_failure', true],
      ['partial_connection', true],
      ['no_connection', false],
      [undefined, false],
      ['unexpected', false],
    ])('reads connection status %j as installed: %s', async (status, installed) => {
      gatewayFetch.mockResolvedValue({ list: [{ github_organization_name: 'synthetic-org', connection_status: status }] });

      const [organization] = await service.listGithubOrganizations(req(), PROJECT_SFID);

      expect(organization.installed).toBe(installed);
    });

    it('reads as the impersonated user while impersonating', async () => {
      isImpersonating.mockReturnValue(true);
      gatewayFetch.mockResolvedValue({ list: [] });

      await service.listGithubOrganizations(req(), PROJECT_SFID);

      expect(gatewayFetch.mock.calls[0][2].bearerToken).toBe('v2-token');
    });

    it('treats an empty answer as no organizations', async () => {
      gatewayFetch.mockResolvedValue(null);
      await expect(service.listGithubOrganizations(req(), PROJECT_SFID)).resolves.toEqual([]);
    });

    it.each([
      ['an envelope with no list', {}],
      ['an organization with no name', { list: [{ connection_status: 'connected' }] }],
      ['an organization that is not an object', { list: ['synthetic-org'] }],
      ['repositories that are not an array', { list: [{ github_organization_name: 'synthetic-org', repositories: {} }] }],
      ['a repository that is not an object', { list: [{ github_organization_name: 'synthetic-org', repositories: ['synthetic-org/one'] }] }],
      ['a repository with no name', { list: [{ github_organization_name: 'synthetic-org', repositories: [{ repository_id: 'r-nameless', enabled: true }] }] }],
    ])('answers 502 EASYCLA_UNAVAILABLE for %s', async (_case, answer) => {
      gatewayFetch.mockResolvedValue(answer);
      await expect(service.listGithubOrganizations(req(), PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
    });

    it('maps an EasyCLA 403 to EASYCLA_FORBIDDEN', async () => {
      gatewayFetch.mockRejectedValue(upstreamError(403));
      await expect(service.listGithubOrganizations(req(), PROJECT_SFID)).rejects.toMatchObject({ statusCode: 403, code: PROJECT_CLA_ERROR_CODES.forbidden });
    });
  });

  describe('addGithubOrganization (#6711)', () => {
    it('posts the organization with auto-enable and branch protection off, as PCC does, with the user’s own token', async () => {
      gatewayFetch.mockResolvedValue({ organizationName: 'synthetic-org', organizationInstallationID: 0, autoEnabled: false });

      const organization = await service.addGithubOrganization(req(), PROJECT_SFID, 'synthetic-org');

      const [, url, options] = gatewayFetch.mock.calls[0];
      expect(url).toBe(`https://gw.example.org/cla-service/v4/project/${PROJECT_SFID}/github/organizations`);
      expect(options.method).toBe('POST');
      expect(options.body).toEqual({ organizationName: 'synthetic-org', autoEnabled: false, branchProtectionEnabled: false });
      expect(options.bearerToken).toBeUndefined();
      expect(organization).toEqual({
        organizationName: 'synthetic-org',
        installed: false,
        connectionStatus: 'no_connection',
        autoEnabled: false,
        autoEnabledClaGroupId: '',
        autoEnabledClaGroupName: '',
        branchProtectionEnabled: false,
        repositoryCount: 0,
        configureUrl: null,
        repositories: [],
      });
    });

    it('reads an organization the app is already installed on as installed', async () => {
      gatewayFetch.mockResolvedValue({ organizationName: 'synthetic-org', organizationInstallationID: 42 });

      await expect(service.addGithubOrganization(req(), PROJECT_SFID, 'synthetic-org')).resolves.toMatchObject({
        installed: true,
        connectionStatus: 'connected',
      });
    });

    it('relays EasyCLA’s message when it rejects the name', async () => {
      gatewayFetch.mockRejectedValue(upstreamError(400, '{"code":"400","message":"github organization name not found"}'));

      await expect(service.addGithubOrganization(req(), PROJECT_SFID, 'synthetic-org')).rejects.toMatchObject({
        statusCode: 400,
        code: PROJECT_CLA_ERROR_CODES.rejected,
        clientMessage: 'github organization name not found',
      });
    });

    it('relays a 409 conflict as a rejection', async () => {
      gatewayFetch.mockRejectedValue(upstreamError(409, '{"code":"409","message":"github organization already exists"}'));

      await expect(service.addGithubOrganization(req(), PROJECT_SFID, 'synthetic-org')).rejects.toMatchObject({
        statusCode: 409,
        code: PROJECT_CLA_ERROR_CODES.rejected,
      });
    });
  });

  describe('GitHub repositories in the organization list (#6711)', () => {
    const OTHER_SFID = 'a0900000000OtherAA';

    it('maps each repository and never sends another project’s id', async () => {
      gatewayFetch.mockResolvedValue({
        list: [
          {
            github_organization_name: 'synthetic-org',
            connection_status: 'partial_connection',
            autoEnableCLAGroupID: CLA_GROUP_ID,
            autoEnabledCLAGroupName: 'Synthetic CLA Group',
            repositories: [
              { repository_id: '', repository_github_id: 101, repository_name: 'synthetic-org/free', enabled: false, connection_status: 'connected' },
              {
                repository_id: 'r-here',
                repository_github_id: 102,
                repository_name: 'synthetic-org/here',
                enabled: true,
                cla_group_id: CLA_GROUP_ID,
                project_id: PROJECT_SFID,
                connection_status: 'connected',
              },
              {
                repository_id: 'r-elsewhere',
                repository_github_id: 103,
                repository_name: 'synthetic-org/elsewhere',
                enabled: true,
                cla_group_id: 'another-group',
                project_id: OTHER_SFID,
                connection_status: 'connected',
              },
              {
                repository_id: 'r-gone',
                repository_name: 'synthetic-org/gone',
                enabled: true,
                project_id: PROJECT_SFID,
                connection_status: 'connection_failure',
              },
            ],
          },
        ],
      });

      const [organization] = await service.listGithubOrganizations(req(), PROJECT_SFID);

      expect(organization.autoEnabledClaGroupId).toBe(CLA_GROUP_ID);
      expect(organization.autoEnabledClaGroupName).toBe('Synthetic CLA Group');
      expect(organization.repositoryCount).toBe(4);
      expect(organization.repositories).toEqual([
        { repositoryId: '', githubId: '101', name: 'synthetic-org/free', enforced: false, reachable: true, ownership: 'available', claGroupId: null },
        {
          repositoryId: 'r-here',
          githubId: '102',
          name: 'synthetic-org/here',
          enforced: true,
          reachable: true,
          ownership: 'this-project',
          claGroupId: CLA_GROUP_ID,
        },
        {
          repositoryId: 'r-elsewhere',
          githubId: '103',
          name: 'synthetic-org/elsewhere',
          enforced: true,
          reachable: true,
          ownership: 'other-project',
          claGroupId: null,
        },
        { repositoryId: 'r-gone', githubId: '', name: 'synthetic-org/gone', enforced: true, reachable: false, ownership: 'this-project', claGroupId: null },
      ]);
      expect(JSON.stringify(organization)).not.toContain(OTHER_SFID);
    });

    it.each([
      ['https://github.com/organizations/synthetic-org/settings/installations/7', 'https://github.com/organizations/synthetic-org/settings/installations/7'],
      ['http://github.com/organizations/synthetic-org/settings/installations/7', null],
      ['https://github.com.example.org/settings', null],
      ['javascript:alert(1)', null],
      ['not a url', null],
      [null, null],
    ])('keeps the configure address %j only as a github.com https address', async (installationURL, expected) => {
      gatewayFetch.mockResolvedValue({ list: [{ github_organization_name: 'synthetic-org', connection_status: 'connected', installationURL }] });

      const [organization] = await service.listGithubOrganizations(req(), PROJECT_SFID);

      expect(organization.configureUrl).toBe(expected);
    });
  });

  describe('GitHub writes (#6711)', () => {
    const ORG_URL = `https://gw.example.org/cla-service/v4/project/${PROJECT_SFID}/github/organizations`;
    const REPO_URL = `https://gw.example.org/cla-service/v4/project/${PROJECT_SFID}/github/repositories`;

    it('enforces repositories for the CLA Group in one request', async () => {
      gatewayFetch.mockResolvedValue({ list: [] });

      await service.enforceGithubRepositories(req(), PROJECT_SFID, CLA_GROUP_ID, 'synthetic-org', ['101', '102']);

      const [, url, options] = gatewayFetch.mock.calls[0];
      expect(url).toBe(REPO_URL);
      expect(options.method).toBe('POST');
      expect(options.body).toEqual({ github_organization_name: 'synthetic-org', cla_group_id: CLA_GROUP_ID, repository_github_ids: ['101', '102'] });
      expect(options.bearerToken).toBeUndefined();
    });

    it('unenforces one repository by its EasyCLA id', async () => {
      gatewayFetch.mockResolvedValue(null);

      await service.unenforceGithubRepository(req(), PROJECT_SFID, CLA_GROUP_ID);

      expect(gatewayFetch.mock.calls[0][1]).toBe(`${REPO_URL}/${CLA_GROUP_ID}`);
      expect(gatewayFetch.mock.calls[0][2].method).toBe('DELETE');
    });

    describe('updateGithubOrganizationConfig', () => {
      const OTHER_GROUP = 'another-group';

      function listWith(organization: Record<string, unknown>): unknown {
        return { list: [{ github_organization_name: 'Synthetic-Org', connection_status: 'connected', ...organization }] };
      }

      it('points auto-enable at the CLA Group when it is turned on, accepting an empty answer', async () => {
        gatewayFetch.mockResolvedValueOnce(listWith({ auto_enabled: false, autoEnableCLAGroupID: OTHER_GROUP })).mockResolvedValueOnce(null);

        await service.updateGithubOrganizationConfig(req(), PROJECT_SFID, CLA_GROUP_ID, 'synthetic-org', { autoEnabled: true, branchProtectionEnabled: false });

        const [, url, options] = gatewayFetch.mock.calls[1];
        expect(url).toBe(`${ORG_URL}/Synthetic-Org/config`);
        expect(options.method).toBe('PUT');
        expect(options.body).toEqual({ autoEnabled: true, autoEnabledClaGroupID: CLA_GROUP_ID, branchProtectionEnabled: false });
        expect(options.acceptEmptyBody).toBe(true);
      });

      it.each([
        ['auto-enable stays on', true],
        ['auto-enable is turned off', false],
      ])('keeps the existing auto-enable group when %s', async (_case, autoEnabled) => {
        gatewayFetch.mockResolvedValueOnce(listWith({ auto_enabled: true, autoEnableCLAGroupID: OTHER_GROUP })).mockResolvedValueOnce(null);

        await service.updateGithubOrganizationConfig(req(), PROJECT_SFID, CLA_GROUP_ID, 'synthetic-org', { autoEnabled, branchProtectionEnabled: true });

        expect(gatewayFetch.mock.calls[1][2].body).toEqual({ autoEnabled, autoEnabledClaGroupID: OTHER_GROUP, branchProtectionEnabled: true });
      });

      it('answers 404 without writing for an organization the project does not have', async () => {
        gatewayFetch.mockResolvedValueOnce({ list: [] });

        await expect(
          service.updateGithubOrganizationConfig(req(), PROJECT_SFID, CLA_GROUP_ID, 'unknown-org', { autoEnabled: true, branchProtectionEnabled: false })
        ).rejects.toMatchObject({ statusCode: 404 });
        expect(gatewayFetch).toHaveBeenCalledTimes(1);
      });
    });

    it('relays EasyCLA’s message when it rejects an enforce', async () => {
      gatewayFetch.mockRejectedValue(upstreamError(400, '{"code":"400","message":"repository not enrolled"}'));

      await expect(service.enforceGithubRepositories(req(), PROJECT_SFID, CLA_GROUP_ID, 'synthetic-org', ['101'])).rejects.toMatchObject({
        statusCode: 400,
        code: PROJECT_CLA_ERROR_CODES.rejected,
        clientMessage: 'repository not enrolled',
      });
    });

    describe('disassociateGithubOrganization', () => {
      function listWith(repositories: unknown[]): unknown {
        return { list: [{ github_organization_name: 'Synthetic-Org', connection_status: 'connected', repositories }] };
      }

      it('deletes an organization with no enforced repository, by its listed name', async () => {
        gatewayFetch.mockResolvedValueOnce(listWith([{ repository_name: 'Synthetic-Org/one', enabled: false }])).mockResolvedValueOnce(null);

        await service.disassociateGithubOrganization(req(), PROJECT_SFID, 'synthetic-org');

        expect(gatewayFetch.mock.calls[0][2].bypassCache).toBe(true);
        expect(gatewayFetch.mock.calls[1][1]).toBe(`${ORG_URL}/Synthetic-Org`);
        expect(gatewayFetch.mock.calls[1][2].method).toBe('DELETE');
      });

      it.each([
        ['this project', PROJECT_SFID],
        ['another project', 'a0900000000OtherAA'],
      ])('answers 409 without deleting while a repository is enforced by %s', async (_case, projectId) => {
        gatewayFetch.mockResolvedValueOnce(listWith([{ repository_name: 'Synthetic-Org/one', enabled: true, project_id: projectId }]));

        await expect(service.disassociateGithubOrganization(req(), PROJECT_SFID, 'synthetic-org')).rejects.toMatchObject({
          statusCode: 409,
          code: PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories,
        });
        expect(gatewayFetch).toHaveBeenCalledTimes(1);
      });

      it('answers 404 for an organization the project does not have', async () => {
        gatewayFetch.mockResolvedValueOnce(listWith([]));

        await expect(service.disassociateGithubOrganization(req(), PROJECT_SFID, 'unknown-org')).rejects.toMatchObject({ statusCode: 404 });
        expect(gatewayFetch).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('GitLab groups (#6712)', () => {
    const INSTALL_URL = 'https://gitlab.com/oauth/authorize?client_id=synthetic&response_type=code&state=synthetic-state';
    const GROUPS_URL = `https://gw.example.org/cla-service/v4/project/${PROJECT_SFID}/gitlab/organizations`;

    describe('listGitlabGroups', () => {
      it('asks EasyCLA for the project’s groups with the user token and maps them', async () => {
        gatewayFetch.mockResolvedValue({
          list: [
            {
              project_sfid: PROJECT_SFID,
              organization_full_path: 'synthetic-group/sub',
              organization_external_id: 101,
              connection_status: 'connected',
              auto_enabled: true,
              branch_protection_enabled: true,
              installation_url: INSTALL_URL,
              repositories: [{ repository_name: 'one' }, { repository_name: 'two' }],
            },
            { organization_full_path: 'pending-group', connection_status: 'no_connection' },
          ],
        });

        const groups = await service.listGitlabGroups(req(), PROJECT_SFID);

        const [, url, options] = gatewayFetch.mock.calls[0];
        expect(url).toBe(GROUPS_URL);
        expect(options.method).toBeUndefined();
        expect(options.bearerToken).toBeUndefined();
        expect(options.bypassCache).toBe(true);
        expect(gitlabGroupPermissions).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID);
        expect(groups).toEqual([
          {
            groupId: 101,
            fullPath: 'synthetic-group/sub',
            url: 'https://gitlab.com/synthetic-group/sub',
            installed: true,
            connectionStatus: 'connected',
            autoEnabled: true,
            autoEnabledClaGroupId: '',
            autoEnabledClaGroupName: '',
            branchProtectionEnabled: true,
            repositoryCount: 2,
            ownedByProject: true,
            installUrl: INSTALL_URL,
            repositories: [
              { gitlabId: '', name: 'one', url: '', enforced: false, reachable: true, ownership: 'available', claGroupId: null },
              { gitlabId: '', name: 'two', url: '', enforced: false, reachable: true, ownership: 'available', claGroupId: null },
            ],
          },
          {
            groupId: 0,
            fullPath: 'pending-group',
            url: 'https://gitlab.com/pending-group',
            installed: false,
            connectionStatus: 'no_connection',
            autoEnabled: false,
            autoEnabledClaGroupId: '',
            autoEnabledClaGroupName: '',
            branchProtectionEnabled: false,
            repositoryCount: 0,
            ownedByProject: false,
            installUrl: null,
            repositories: [],
          },
        ]);
      });

      it('answers 403 EASYCLA_FORBIDDEN, without asking EasyCLA, when ACS does not let the caller view GitLab groups', async () => {
        gitlabGroupPermissions.mockResolvedValue({ view: false, create: true });

        await expect(service.listGitlabGroups(req(), PROJECT_SFID)).rejects.toMatchObject({ statusCode: 403, code: PROJECT_CLA_ERROR_CODES.forbidden });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('answers unavailable, not forbidden, when ACS cannot be read', async () => {
        gitlabGroupPermissions.mockRejectedValue(
          new MicroserviceError('down', 502, PROJECT_CLA_ERROR_CODES.unavailable, { clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable })
        );

        await expect(service.listGitlabGroups(req(), PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('withholds the install link from a caller ACS does not let connect groups', async () => {
        gitlabGroupPermissions.mockResolvedValue({ view: true, create: false });
        gatewayFetch.mockResolvedValue({ list: [{ project_sfid: PROJECT_SFID, organization_full_path: 'synthetic-group', installation_url: INSTALL_URL }] });

        const [group] = await service.listGitlabGroups(req(), PROJECT_SFID);

        expect(group.installUrl).toBeNull();
      });

      it.each([
        ['another project in the foundation', 'a0000000000sibling'],
        ['no owning project', undefined],
      ])('withholds the install link from a group owned by %s', async (_case, projectSfid) => {
        gatewayFetch.mockResolvedValue({ list: [{ project_sfid: projectSfid, organization_full_path: 'synthetic-group', installation_url: INSTALL_URL }] });

        const [group] = await service.listGitlabGroups(req(), PROJECT_SFID);

        expect(group.installUrl).toBeNull();
        expect(group.ownedByProject).toBe(false);
      });

      it('checks the impersonated user’s permissions and reads as them, but never sends the install link, while impersonating', async () => {
        isImpersonating.mockReturnValue(true);
        gatewayFetch.mockResolvedValue({ list: [{ project_sfid: PROJECT_SFID, organization_full_path: 'synthetic-group', installation_url: INSTALL_URL }] });

        const [group] = await service.listGitlabGroups(req(), PROJECT_SFID);

        expect(gitlabGroupPermissions).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID);
        expect(gatewayFetch.mock.calls[0][2].bearerToken).toBe('v2-token');
        expect(group.installUrl).toBeNull();
      });

      it.each([
        ['another host', 'https://example.org/oauth/authorize?state=synthetic'],
        ['plain http', 'http://gitlab.com/oauth/authorize?state=synthetic'],
        ['another GitLab page', 'https://gitlab.com/synthetic-group'],
      ])('drops an install link on %s', async (_case, installationUrl) => {
        gatewayFetch.mockResolvedValue({
          list: [{ project_sfid: PROJECT_SFID, organization_full_path: 'synthetic-group', installation_url: installationUrl }],
        });

        const [group] = await service.listGitlabGroups(req(), PROJECT_SFID);

        expect(group.installUrl).toBeNull();
      });

      it.each([
        ['connection_failure', true],
        ['partial_connection', true],
        ['no_connection', false],
        [undefined, false],
        ['unexpected', false],
      ])('reads connection status %j as installed: %s', async (status, installed) => {
        gatewayFetch.mockResolvedValue({ list: [{ organization_full_path: 'synthetic-group', connection_status: status }] });

        const [group] = await service.listGitlabGroups(req(), PROJECT_SFID);

        expect(group.installed).toBe(installed);
      });

      it.each([
        ['an empty answer', null],
        ['an envelope with no list', {}],
        ['a null list', { list: null }],
      ])('treats %s as no groups', async (_case, answer) => {
        gatewayFetch.mockResolvedValue(answer);
        await expect(service.listGitlabGroups(req(), PROJECT_SFID)).resolves.toEqual([]);
      });

      it('skips a group EasyCLA holds by ID with no full path, and keeps the rest', async () => {
        gatewayFetch.mockResolvedValue({
          list: [
            { organization_external_id: 202, connection_status: 'connected' },
            { organization_full_path: '', connection_status: 'connected' },
            { project_sfid: PROJECT_SFID, organization_full_path: 'synthetic-group' },
          ],
        });

        const groups = await service.listGitlabGroups(req(), PROJECT_SFID);

        expect(groups.map((group) => group.fullPath)).toEqual(['synthetic-group']);
      });

      it.each([
        ['a list that is not an array', { list: {} }],
        ['a full path that is not a string', { list: [{ organization_full_path: 42 }] }],
        ['a group that is not an object', { list: ['synthetic-group'] }],
        ['repositories that are not an array', { list: [{ organization_full_path: 'synthetic-group', repositories: {} }] }],
        ['a repository that is not an object', { list: [{ organization_full_path: 'synthetic-group', repositories: ['one'] }] }],
      ])('answers 502 EASYCLA_UNAVAILABLE for %s', async (_case, answer) => {
        gatewayFetch.mockResolvedValue(answer);
        await expect(service.listGitlabGroups(req(), PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
      });

      it('maps an EasyCLA 403 to EASYCLA_FORBIDDEN', async () => {
        gatewayFetch.mockRejectedValue(upstreamError(403));
        await expect(service.listGitlabGroups(req(), PROJECT_SFID)).rejects.toMatchObject({ statusCode: 403, code: PROJECT_CLA_ERROR_CODES.forbidden });
      });
    });

    describe('setGitlabRepositoriesEnforced', () => {
      const REPOSITORIES_URL = `https://gw.example.org/cla-service/v4/project/${PROJECT_SFID}/gitlab/repositories`;
      const OTHER_PROJECT_SFID = 'a0900000000OtherAAA';
      const OTHER_GROUP = '00000000-0000-4000-8000-0000000000c2';
      const puts = (): unknown[][] => gatewayFetch.mock.calls.filter(([, , options]) => options.method === 'PUT');

      function listWith(repositories: Record<string, unknown>[], projectSfid = PROJECT_SFID): void {
        gatewayFetch.mockImplementation(async (_req: unknown, _url: string, options: { method?: string }) =>
          options.method === 'PUT' ? null : { list: [{ project_sfid: projectSfid, organization_full_path: 'synthetic-group', repositories }] }
        );
      }

      it('enrolls a free repository of this project into this CLA Group by its GitLab id', async () => {
        listWith([{ repository_name: 'free', repository_gitlab_id: 7, enabled: false }]);

        await service.setGitlabRepositoriesEnforced(req(), PROJECT_SFID, CLA_GROUP_ID, ['7'], true);

        expect(puts()).toHaveLength(1);
        const [, url, options] = puts()[0] as [unknown, string, { body: unknown }];
        expect(url).toBe(REPOSITORIES_URL);
        expect(options.body).toEqual({ cla_group_id: CLA_GROUP_ID, enroll: [7] });
      });

      it('unenrolls a repository this project enforces for this CLA Group', async () => {
        listWith([{ repository_name: 'mine', repository_gitlab_id: 8, enabled: true, project_id: PROJECT_SFID, cla_group_id: CLA_GROUP_ID }]);

        await service.setGitlabRepositoriesEnforced(req(), PROJECT_SFID, CLA_GROUP_ID, ['8'], false);

        expect((puts()[0] as [unknown, string, { body: unknown }])[2].body).toEqual({ cla_group_id: CLA_GROUP_ID, unenroll: [8] });
      });

      it('refuses a repository owned by another project without writing to EasyCLA', async () => {
        listWith([{ repository_name: 'theirs', repository_gitlab_id: 9, enabled: true, project_id: OTHER_PROJECT_SFID }]);

        await expect(service.setGitlabRepositoriesEnforced(req(), PROJECT_SFID, CLA_GROUP_ID, ['9'], false)).rejects.toMatchObject({
          statusCode: 409,
          code: PROJECT_CLA_ERROR_CODES.rejected,
        });
        expect(puts()).toHaveLength(0);
      });

      it('refuses a repository enforced by another CLA Group of this project', async () => {
        listWith([{ repository_name: 'grouped', repository_gitlab_id: 10, enabled: true, project_id: PROJECT_SFID, cla_group_id: OTHER_GROUP }]);

        await expect(service.setGitlabRepositoriesEnforced(req(), PROJECT_SFID, CLA_GROUP_ID, ['10'], false)).rejects.toMatchObject({ statusCode: 409 });
        expect(puts()).toHaveLength(0);
      });

      it('answers 404 for a repository that is only listed under a sibling project’s group', async () => {
        listWith([{ repository_name: 'sibling', repository_gitlab_id: 11, enabled: false }], OTHER_PROJECT_SFID);

        await expect(service.setGitlabRepositoriesEnforced(req(), PROJECT_SFID, CLA_GROUP_ID, ['11'], true)).rejects.toMatchObject({ statusCode: 404 });
        expect(puts()).toHaveLength(0);
      });

      it('answers 403 without asking EasyCLA when ACS does not allow updating GitLab repositories', async () => {
        hasGitlabPermission.mockResolvedValue(false);

        await expect(service.setGitlabRepositoriesEnforced(req(), PROJECT_SFID, CLA_GROUP_ID, ['7'], true)).rejects.toMatchObject({
          statusCode: 403,
          code: PROJECT_CLA_ERROR_CODES.forbidden,
        });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('skips the write when every repository is already in the requested state', async () => {
        listWith([{ repository_name: 'mine', repository_gitlab_id: 8, enabled: true, project_id: PROJECT_SFID, cla_group_id: CLA_GROUP_ID }]);

        await service.setGitlabRepositoriesEnforced(req(), PROJECT_SFID, CLA_GROUP_ID, ['8'], true);

        expect(puts()).toHaveLength(0);
      });
    });

    describe('updateGitlabGroupConfig and disassociateGitlabGroup', () => {
      const GITLAB_URL = `https://gw.example.org/cla-service/v4/project/${PROJECT_SFID}/gitlab`;
      const OTHER_GROUP = '00000000-0000-4000-8000-0000000000c2';
      const writes = (): [unknown, string, { method: string; body?: unknown }][] =>
        gatewayFetch.mock.calls.filter(([, , options]) => options.method === 'PUT' || options.method === 'DELETE') as [
          unknown,
          string,
          { method: string; body?: unknown },
        ][];

      function listWith(org: Record<string, unknown>): void {
        gatewayFetch.mockImplementation(async (_req: unknown, _url: string, options: { method?: string }) =>
          options.method
            ? null
            : { list: [{ project_sfid: PROJECT_SFID, organization_full_path: 'synthetic-group/sub', organization_external_id: 101, ...org }] }
        );
      }

      it('saves settings through the group config endpoint, pointing auto-enable at this CLA Group', async () => {
        listWith({ auto_enabled: false });

        await service.updateGitlabGroupConfig(req(), PROJECT_SFID, CLA_GROUP_ID, 101, { autoEnabled: true, branchProtectionEnabled: true });

        expect(writes()).toHaveLength(1);
        const [, url, options] = writes()[0];
        expect(url).toBe(`${GITLAB_URL}/group/101/config`);
        expect(options.method).toBe('PUT');
        expect(options.body).toEqual({ auto_enabled: true, auto_enabled_cla_group_id: CLA_GROUP_ID, branch_protection_enabled: true });
        expect(gatewayFetch.mock.calls.some(([, , opts]) => opts.method === 'POST')).toBe(false);
      });

      it('keeps the CLA Group auto-enable already points at when only branch protection changes', async () => {
        listWith({ auto_enabled: true, auto_enable_cla_group_id: OTHER_GROUP });

        await service.updateGitlabGroupConfig(req(), PROJECT_SFID, CLA_GROUP_ID, 101, { autoEnabled: true, branchProtectionEnabled: true });

        expect(writes()[0][2].body).toEqual({ auto_enabled: true, auto_enabled_cla_group_id: OTHER_GROUP, branch_protection_enabled: true });
      });

      it('answers 404 without writing for a group owned by another project', async () => {
        listWith({ project_sfid: 'a0900000000OtherAAA' });

        await expect(
          service.updateGitlabGroupConfig(req(), PROJECT_SFID, CLA_GROUP_ID, 101, { autoEnabled: false, branchProtectionEnabled: true })
        ).rejects.toMatchObject({ statusCode: 404 });
        await expect(service.disassociateGitlabGroup(req(), PROJECT_SFID, 'synthetic-group/sub')).rejects.toMatchObject({ statusCode: 404 });
        expect(writes()).toHaveLength(0);
      });

      it('answers 403 without asking EasyCLA when ACS does not allow configuring or removing GitLab groups', async () => {
        hasGitlabPermission.mockResolvedValue(false);

        await expect(
          service.updateGitlabGroupConfig(req(), PROJECT_SFID, CLA_GROUP_ID, 101, { autoEnabled: false, branchProtectionEnabled: false })
        ).rejects.toMatchObject({ statusCode: 403, code: PROJECT_CLA_ERROR_CODES.forbidden });
        await expect(service.disassociateGitlabGroup(req(), PROJECT_SFID, 'synthetic-group/sub')).rejects.toMatchObject({ statusCode: 403 });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('disassociates a group with no enforced repositories by its full path', async () => {
        listWith({ repositories: [{ repository_name: 'free', repository_gitlab_id: 7, enabled: false }] });

        await service.disassociateGitlabGroup(req(), PROJECT_SFID, 'synthetic-group/sub');

        const [, url, options] = writes()[0];
        expect(url).toBe(`${GITLAB_URL}/organization?organization_full_path=synthetic-group%2Fsub`);
        expect(options.method).toBe('DELETE');
      });

      it('disassociates a group that is not authorized yet and has no GitLab id', async () => {
        listWith({ organization_external_id: 0, connection_status: 'no_connection' });

        await service.disassociateGitlabGroup(req(), PROJECT_SFID, 'synthetic-group/sub');

        expect(writes()).toHaveLength(1);
        expect(writes()[0][1]).toBe(`${GITLAB_URL}/organization?organization_full_path=synthetic-group%2Fsub`);
      });

      it.each([
        ['another path', 'synthetic-group'],
        ['a path that differs in case', 'Synthetic-Group/Sub'],
      ])('answers 404 without writing for %s', async (_, fullPath) => {
        listWith({});

        await expect(service.disassociateGitlabGroup(req(), PROJECT_SFID, fullPath)).rejects.toMatchObject({ statusCode: 404 });
        expect(writes()).toHaveLength(0);
      });

      it('asks to unenforce first when EasyCLA refuses because repositories under the path are still enabled', async () => {
        gatewayFetch.mockImplementation(async (_req: unknown, _url: string, options: { method?: string }) => {
          if (options.method === 'DELETE') {
            throw upstreamError(
              400,
              JSON.stringify({
                message:
                  'EasyCLA - 400 Bad Request - problem deleting Gitlab Group - error: the following repositories are still enabled under the GitLab Group/Organization: synthetic-group/sub - synthetic-group/sub/repo',
              })
            );
          }
          return { list: [{ project_sfid: PROJECT_SFID, organization_full_path: 'synthetic-group/sub', organization_external_id: 101 }] };
        });

        await expect(service.disassociateGitlabGroup(req(), PROJECT_SFID, 'synthetic-group/sub')).rejects.toMatchObject({
          statusCode: 409,
          code: PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories,
          clientMessage: PROJECT_GITLAB_GROUP_COPY.disassociateBlocked,
        });
      });

      it('refuses to disassociate while any repository is enforced', async () => {
        listWith({ repositories: [{ repository_name: 'mine', repository_gitlab_id: 8, enabled: true, project_id: PROJECT_SFID, cla_group_id: CLA_GROUP_ID }] });

        await expect(service.disassociateGitlabGroup(req(), PROJECT_SFID, 'synthetic-group/sub')).rejects.toMatchObject({
          statusCode: 409,
          code: PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories,
          clientMessage: PROJECT_GITLAB_GROUP_COPY.disassociateBlocked,
        });
        expect(writes()).toHaveLength(0);
      });
    });

    describe('addGitlabGroup', () => {
      const posts = (): unknown[][] => gatewayFetch.mock.calls.filter(([, , options]) => options.method === 'POST');

      it('posts the full path with auto-enable and branch protection off, as PCC does, and answers that group', async () => {
        gatewayFetch.mockResolvedValueOnce({ list: [] }).mockResolvedValueOnce({
          list: [
            { project_sfid: PROJECT_SFID, organization_full_path: 'other-group', connection_status: 'connected' },
            { project_sfid: PROJECT_SFID, organization_full_path: 'Synthetic-Group/Sub', connection_status: 'no_connection', installation_url: INSTALL_URL },
          ],
        });

        const group = await service.addGitlabGroup(req(), PROJECT_SFID, 'synthetic-group/sub');

        expect(canConnectGitlabGroups).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID);
        expect(posts()).toHaveLength(1);
        const [, url, options] = posts()[0] as [unknown, string, Record<string, unknown>];
        expect(url).toBe(GROUPS_URL);
        expect(options['body']).toEqual({ organization_full_path: 'synthetic-group/sub', auto_enabled: false, branch_protection_enabled: false });
        expect(options['bearerToken']).toBeUndefined();
        expect(group).toMatchObject({ fullPath: 'Synthetic-Group/Sub', installed: false, installUrl: INSTALL_URL });
      });

      it('answers 403 EASYCLA_FORBIDDEN, without contacting EasyCLA, when ACS does not let the caller connect groups', async () => {
        canConnectGitlabGroups.mockResolvedValue(false);
        gatewayFetch.mockRejectedValue(upstreamError(504));

        await expect(service.addGitlabGroup(req(), PROJECT_SFID, 'synthetic-group')).rejects.toMatchObject({
          statusCode: 403,
          code: PROJECT_CLA_ERROR_CODES.forbidden,
        });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('answers a timed-out read before any write as 502, so the lens does not wait for a connect that never started', async () => {
        gatewayFetch.mockRejectedValue(upstreamError(504));

        await expect(service.addGitlabGroup(req(), PROJECT_SFID, 'synthetic-group')).rejects.toMatchObject({
          statusCode: 502,
          code: PROJECT_CLA_ERROR_CODES.unavailable,
        });
        expect(posts()).toHaveLength(0);
      });

      it('answers a group the project already has without posting, so its settings stay as they are', async () => {
        gatewayFetch.mockResolvedValue({
          list: [
            {
              project_sfid: PROJECT_SFID,
              organization_full_path: 'Synthetic-Group',
              auto_enabled: true,
              branch_protection_enabled: true,
              installation_url: INSTALL_URL,
            },
          ],
        });

        const group = await service.addGitlabGroup(req(), PROJECT_SFID, 'synthetic-group');

        expect(posts()).toHaveLength(0);
        expect(group).toMatchObject({ fullPath: 'Synthetic-Group', autoEnabled: true, branchProtectionEnabled: true, installUrl: INSTALL_URL });
      });

      it('still posts when only another project in the foundation has the group, and answers 502 if the project still does not have it', async () => {
        const sibling = { project_sfid: 'a0000000000sibling', organization_full_path: 'synthetic-group', installation_url: INSTALL_URL };
        gatewayFetch.mockResolvedValueOnce({ list: [sibling] }).mockResolvedValueOnce({ list: [sibling] });

        await expect(service.addGitlabGroup(req(), PROJECT_SFID, 'synthetic-group')).rejects.toMatchObject({
          statusCode: 502,
          code: PROJECT_CLA_ERROR_CODES.unavailable,
        });
        expect(posts()).toHaveLength(1);
      });

      it('answers 502 when EasyCLA’s answer does not hold the group', async () => {
        gatewayFetch.mockResolvedValueOnce({ list: [] }).mockResolvedValueOnce({ list: [{ organization_full_path: 'other-group' }] });

        await expect(service.addGitlabGroup(req(), PROJECT_SFID, 'synthetic-group')).rejects.toMatchObject({
          statusCode: 502,
          code: PROJECT_CLA_ERROR_CODES.unavailable,
        });
      });

      it('relays a 409 conflict as fixed copy, never EasyCLA’s text naming the owning project', async () => {
        gatewayFetch
          .mockResolvedValueOnce({ list: [] })
          .mockRejectedValueOnce(
            upstreamError(
              409,
              '{"code":"409","message":"unable to add or update the GitLab Group/Organization - already taken by another project: Synthetic Sibling (a0000000000sibling)"}'
            )
          );

        await expect(service.addGitlabGroup(req(), PROJECT_SFID, 'synthetic-group')).rejects.toMatchObject({
          statusCode: 409,
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage: 'GitLab group already exists in another project',
        });
      });

      it('relays any other rejection as the fixed fallback copy', async () => {
        gatewayFetch.mockResolvedValueOnce({ list: [] }).mockRejectedValueOnce(upstreamError(400, '{"code":"400","message":"synthetic upstream detail"}'));

        await expect(service.addGitlabGroup(req(), PROJECT_SFID, 'synthetic-group')).rejects.toMatchObject({
          statusCode: 400,
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage: PROJECT_GITLAB_GROUP_COPY.rejectedFallback,
        });
      });

      it('keeps a gateway timeout as 504, so the lens can look for the group', async () => {
        gatewayFetch.mockResolvedValueOnce({ list: [] }).mockRejectedValueOnce(upstreamError(504));

        await expect(service.addGitlabGroup(req(), PROJECT_SFID, 'synthetic-group')).rejects.toMatchObject({
          statusCode: 504,
          code: PROJECT_CLA_ERROR_CODES.unavailable,
        });
      });
    });
  });

  describe('Gerrit instances (#7435)', () => {
    const GERRIT_ID = '00000000-0000-4000-8000-0000000000e1';
    const GERRITS_URL = `https://gw.example.org/cla-service/v4/cla-group/${CLA_GROUP_ID}/project/${PROJECT_SFID}/gerrits`;
    const GERRIT = {
      gerritId: GERRIT_ID,
      gerritName: 'Synthetic Gerrit',
      gerritUrl: 'https://gerrit.example.org',
      projectSFID: PROJECT_SFID,
      projectId: CLA_GROUP_ID,
      'gerrit-repo-list': {
        repos: [{ name: 'synthetic/core', claEnabled: true, connected: true }, { name: 'synthetic/docs', claEnabled: false }, { name: '' }],
      },
    };

    describe('listGerritInstances', () => {
      it("maps the CLA Group's instances and their repositories, reading with the user's own token", async () => {
        gatewayFetch.mockResolvedValue({
          list: [GERRIT, { gerritId: 'other-gerrit', gerritName: 'Other Gerrit', gerritUrl: 'http://gerrit.example.org', projectSFID: 'a0900000000OtherAA' }],
        });

        const instances = await service.listGerritInstances(req(), PROJECT_SFID, CLA_GROUP_ID);

        expect(gerritInstancePermissions).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID);
        expect(gatewayFetch).toHaveBeenCalledWith(
          expect.anything(),
          GERRITS_URL,
          expect.objectContaining({ bypassCache: true, redactResponseBodyFromLogs: true, bearerToken: undefined })
        );
        expect(instances).toEqual([
          {
            gerritId: GERRIT_ID,
            name: 'Synthetic Gerrit',
            url: 'https://gerrit.example.org',
            ownedByProject: true,
            repositoriesReadable: true,
            repositories: [
              { name: 'synthetic/core', claEnabled: true },
              { name: 'synthetic/docs', claEnabled: false },
            ],
          },
          { gerritId: 'other-gerrit', name: 'Other Gerrit', url: '', ownedByProject: false, repositoriesReadable: false, repositories: [] },
        ]);
      });

      it('reads a mistyped name or CLA flag as absent, and skips an instance with no name', async () => {
        gatewayFetch.mockResolvedValue({
          list: [
            { ...GERRIT, 'gerrit-repo-list': { repos: [{ name: 'synthetic/core', claEnabled: 'true' }] } },
            { gerritId: 'nameless-gerrit', gerritName: 42, projectSFID: PROJECT_SFID },
            { gerritId: 'blank-gerrit', gerritName: '  ', projectSFID: PROJECT_SFID },
          ],
        });

        const instances = await service.listGerritInstances(req(), PROJECT_SFID, CLA_GROUP_ID);

        expect(instances.map((instance) => instance.gerritId)).toEqual([GERRIT_ID]);
        expect(instances[0].repositories).toEqual([{ name: 'synthetic/core', claEnabled: false }]);
      });

      it('tells a host EasyCLA could not read apart from a host with no repositories', async () => {
        gatewayFetch.mockResolvedValue({
          list: [
            { ...GERRIT, 'gerrit-repo-list': { repos: [] } },
            { ...GERRIT, gerritId: 'unread-gerrit', 'gerrit-repo-list': undefined },
          ],
        });

        const instances = await service.listGerritInstances(req(), PROJECT_SFID, CLA_GROUP_ID);

        expect(instances.map((instance) => [instance.gerritId, instance.repositoriesReadable, instance.repositories.length])).toEqual([
          [GERRIT_ID, true, 0],
          ['unread-gerrit', false, 0],
        ]);
      });

      it("reads with the impersonated user's token while impersonating", async () => {
        isImpersonating.mockReturnValue(true);
        gatewayFetch.mockResolvedValue({ list: [] });

        await service.listGerritInstances(req(), PROJECT_SFID, CLA_GROUP_ID);

        expect(gatewayFetch).toHaveBeenCalledWith(expect.anything(), GERRITS_URL, expect.objectContaining({ bearerToken: 'v2-token' }));
      });

      it('treats an omitted list as no instances', async () => {
        gatewayFetch.mockResolvedValue({});

        await expect(service.listGerritInstances(req(), PROJECT_SFID, CLA_GROUP_ID)).resolves.toEqual([]);
      });

      it('answers 403, without asking EasyCLA, when ACS does not let the caller view Gerrit instances', async () => {
        gerritInstancePermissions.mockResolvedValue({ view: false, remove: true });

        await expect(service.listGerritInstances(req(), PROJECT_SFID, CLA_GROUP_ID)).rejects.toMatchObject({
          statusCode: 403,
          code: PROJECT_CLA_ERROR_CODES.forbidden,
        });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('answers unavailable, not forbidden, when ACS cannot be read', async () => {
        gerritInstancePermissions.mockRejectedValue(
          new MicroserviceError('down', 502, PROJECT_CLA_ERROR_CODES.unavailable, { clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable })
        );

        await expect(service.listGerritInstances(req(), PROJECT_SFID, CLA_GROUP_ID)).rejects.toMatchObject({
          statusCode: 502,
          code: PROJECT_CLA_ERROR_CODES.unavailable,
        });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('answers 502 for a malformed upstream list', async () => {
        gatewayFetch.mockResolvedValue({ list: [{ gerritName: 'No id' }] });

        await expect(service.listGerritInstances(req(), PROJECT_SFID, CLA_GROUP_ID)).rejects.toMatchObject({
          statusCode: 502,
          code: PROJECT_CLA_ERROR_CODES.unavailable,
        });
      });

      it("replaces EasyCLA's rejection text with fixed copy", async () => {
        gatewayFetch.mockRejectedValue(upstreamError(400, JSON.stringify({ Message: 'provided CLA Group and project a0900000000OtherAA are not associated' })));

        await expect(service.listGerritInstances(req(), PROJECT_SFID, CLA_GROUP_ID)).rejects.toMatchObject({
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage: PROJECT_GERRIT_INSTANCE_COPY.loadFailed,
        });
      });
    });

    describe('unlinkGerritInstance', () => {
      it('deletes the instance under the CLA Group and project', async () => {
        gatewayFetch.mockResolvedValue(null);

        await service.unlinkGerritInstance(req(), PROJECT_SFID, CLA_GROUP_ID, GERRIT_ID);

        expect(gatewayFetch).toHaveBeenCalledWith(
          expect.anything(),
          `${GERRITS_URL}/${GERRIT_ID}`,
          expect.objectContaining({ method: 'DELETE', acceptEmptyBody: true, redactResponseBodyFromLogs: true })
        );
      });

      it('answers 403, without asking EasyCLA, when ACS does not let the caller remove Gerrit instances', async () => {
        gerritInstancePermissions.mockResolvedValue({ view: true, remove: false });

        await expect(service.unlinkGerritInstance(req(), PROJECT_SFID, CLA_GROUP_ID, GERRIT_ID)).rejects.toMatchObject({
          statusCode: 403,
          code: PROJECT_CLA_ERROR_CODES.forbidden,
        });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it("replaces EasyCLA's rejection text with fixed copy", async () => {
        gatewayFetch.mockRejectedValue(upstreamError(400, JSON.stringify({ Message: 'projectSFID a0900000000OtherAA does not match' })));

        await expect(service.unlinkGerritInstance(req(), PROJECT_SFID, CLA_GROUP_ID, GERRIT_ID)).rejects.toMatchObject({
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage: PROJECT_GERRIT_INSTANCE_COPY.unlinkFailed,
        });
      });
    });
  });

  describe('ICLA signatures (#6713)', () => {
    const SIGNATURES_URL = `https://gw.example.org/cla-service/v4/cla-group/${CLA_GROUP_ID}/icla/signatures`;
    const USER_ID = '00000000-0000-4000-8000-0000000000b1';
    const SIGNATURE_ID = '00000000-0000-4000-8000-0000000000d1';
    const ACTIVE_ROW = {
      signature_id: SIGNATURE_ID,
      user_id: USER_ID,
      lf_username: 'contributor',
      github_username: 'contributor-gh',
      user_name: 'Sample Contributor',
      userDocusignName: 'S. Contributor',
      user_email: 'contributor@example.org',
      signed_on: '2026-03-01T10:00:00Z',
      signatureApproved: true,
      signatureSigned: true,
    };

    describe('toProjectIclaSignature', () => {
      it('maps an active ICLA with no invalidation fields', () => {
        expect(toProjectIclaSignature(ACTIVE_ROW)).toEqual({
          signatureId: SIGNATURE_ID,
          userId: USER_ID,
          lfUsername: 'contributor',
          githubUsername: 'contributor-gh',
          gitlabUsername: '',
          name: 'Sample Contributor',
          docusignName: 'S. Contributor',
          email: 'contributor@example.org',
          signedOn: '2026-03-01T10:00:00Z',
          status: 'active',
          invalidatedAt: null,
          invalidatedBy: null,
          invalidationReason: null,
        });
      });

      it('maps an invalidated ICLA with who, when and the free-text note', () => {
        expect(
          toProjectIclaSignature({
            ...ACTIVE_ROW,
            signatureApproved: false,
            invalidatedAt: '2026-04-02T09:00:00Z',
            invalidatedBy: 'project-admin',
            invalidationReason: 'should-be-corporate',
            invalidationNote: 'Covered by the company CCLA',
          })
        ).toMatchObject({
          status: 'invalidated',
          invalidatedAt: '2026-04-02T09:00:00Z',
          invalidatedBy: 'project-admin',
          invalidationReason: 'Covered by the company CCLA',
        });
      });

      it('treats a disapproved ICLA from before invalidation metadata as invalidated, with nothing to show', () => {
        expect(toProjectIclaSignature({ ...ACTIVE_ROW, signatureApproved: false })).toMatchObject({
          status: 'invalidated',
          invalidatedAt: null,
          invalidatedBy: null,
          invalidationReason: null,
        });
      });

      it('falls back to the DocuSign date when EasyCLA has no signed_on', () => {
        expect(toProjectIclaSignature({ ...ACTIVE_ROW, signed_on: '', userDocusignDateSigned: '2026-03-02' }).signedOn).toBe('2026-03-02');
      });
    });

    describe('listIclaSignatures', () => {
      it('asks for signed ICLAs only, so active and invalidated rows come back and unsigned ones do not', async () => {
        gatewayFetch.mockResolvedValue({ list: [ACTIVE_ROW], lastKeyScanned: '' });

        const page = await service.listIclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, {});

        const url = new URL(gatewayFetch.mock.calls[0][1] as string);
        expect(`${url.origin}${url.pathname}`).toBe(SIGNATURES_URL);
        expect(url.searchParams.get('signed')).toBe('true');
        expect(url.searchParams.has('approved')).toBe(false);
        expect(url.searchParams.has('searchTerm')).toBe(false);
        expect(gatewayFetch.mock.calls[0][2]).toMatchObject({ redactResponseBodyFromLogs: true, bypassCache: true });
        expect(page).toEqual({ signatures: [toProjectIclaSignature(ACTIVE_ROW)], nextKey: null });
      });

      it('forwards the search term and next key, and returns the next page key', async () => {
        gatewayFetch.mockResolvedValue({ list: [ACTIVE_ROW], lastKeyScanned: SIGNATURE_ID });

        const page = await service.listIclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, { searchTerm: 'contributor@example.org', nextKey: USER_ID });

        const url = new URL(gatewayFetch.mock.calls[0][1] as string);
        expect(url.searchParams.get('searchTerm')).toBe('contributor@example.org');
        expect(url.searchParams.get('nextKey')).toBe(USER_ID);
        expect(page.nextKey).toBe(SIGNATURE_ID);
      });

      it('drops rows without a signature or user id', async () => {
        gatewayFetch.mockResolvedValue({ list: [ACTIVE_ROW, { ...ACTIVE_ROW, signature_id: '' }, { ...ACTIVE_ROW, user_id: undefined }] });

        await expect(service.listIclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, {})).resolves.toMatchObject({ signatures: [{ signatureId: SIGNATURE_ID }] });
      });

      it('answers 403, without asking EasyCLA, when ACS does not let the caller view project signatures', async () => {
        canViewSignatures.mockResolvedValue(false);

        await expect(service.listIclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, {})).rejects.toMatchObject({
          statusCode: 403,
          code: PROJECT_CLA_ERROR_CODES.forbidden,
        });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('answers 502 on a malformed response rather than an empty list', async () => {
        gatewayFetch.mockResolvedValue({ list: 'nope' });

        await expect(service.listIclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, {})).rejects.toMatchObject({
          statusCode: 502,
          clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
        });
      });
    });

    describe('invalidateIcla', () => {
      it('sends the reason as the EasyCLA note, with no reason code', async () => {
        gatewayFetch.mockResolvedValue(null);

        await service.invalidateIcla(req(), PROJECT_SFID, CLA_GROUP_ID, USER_ID, 'Covered by the company CCLA');

        expect(gatewayFetch).toHaveBeenCalledWith(
          expect.anything(),
          `https://gw.example.org/cla-service/v4/cla-group/${CLA_GROUP_ID}/user/${USER_ID}/icla`,
          expect.objectContaining({ method: 'PUT', body: { note: 'Covered by the company CCLA' }, acceptEmptyBody: true })
        );
      });

      it("replaces EasyCLA's generic rejection with fixed copy", async () => {
        gatewayFetch.mockRejectedValue(upstreamError(400, JSON.stringify({ Message: 'unable to invalidate icla' })));

        await expect(service.invalidateIcla(req(), PROJECT_SFID, CLA_GROUP_ID, USER_ID, 'Covered by the company CCLA')).rejects.toMatchObject({
          statusCode: 400,
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage: PROJECT_ICLA_SIGNATURE_ERRORS.invalidateRejected,
        });
      });

      it('answers 403, without asking EasyCLA, when ACS does not let the caller view project signatures', async () => {
        canViewSignatures.mockResolvedValue(false);

        await expect(service.invalidateIcla(req(), PROJECT_SFID, CLA_GROUP_ID, USER_ID, 'Covered by the company CCLA')).rejects.toMatchObject({
          statusCode: 403,
        });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });
    });

    describe('signed CLA downloads', () => {
      it.each([
        ['getIclaSignedDocument', () => service.getIclaSignedDocument(req(), CLA_GROUP_ID, SIGNATURE_ID)],
        ['getIclaSignedPdfsZip', () => service.getIclaSignedPdfsZip(req(), CLA_GROUP_ID)],
        ['getIclaSignaturesCsv', () => service.getIclaSignaturesCsv(req(), CLA_GROUP_ID)],
      ])('%s answers 403 with fixed copy, without asking EasyCLA, for a caller who is not LF staff', async (_name, call) => {
        isLfStaff.mockResolvedValue(false);

        await expect(call()).rejects.toMatchObject({ statusCode: 403, clientMessage: PROJECT_ICLA_SIGNATURE_ERRORS.staffOnly });
        expect(gatewayFetch).not.toHaveBeenCalled();
        expect(gatewayFetchBinary).not.toHaveBeenCalled();
      });

      it('returns the signed document URL for LF staff when the signature belongs to the CLA Group', async () => {
        isLfStaff.mockResolvedValue(true);
        gatewayFetch
          .mockResolvedValueOnce({ signatureID: SIGNATURE_ID, projectID: CLA_GROUP_ID.toUpperCase() })
          .mockResolvedValueOnce({ signature_id: SIGNATURE_ID, signed_cla_url: 'https://files.example.org/icla-signed.pdf' });

        await expect(service.getIclaSignedDocument(req(), CLA_GROUP_ID, SIGNATURE_ID)).resolves.toEqual({ url: 'https://files.example.org/icla-signed.pdf' });
        expect(gatewayFetch.mock.calls[0][1]).toBe(`https://gw.example.org/cla-service/v4/signatures/id/${SIGNATURE_ID}`);
        expect(gatewayFetch.mock.calls[1][1]).toBe(`https://gw.example.org/cla-service/v4/signatures/${SIGNATURE_ID}/signed-document`);
      });

      it.each([
        ['another CLA Group', { signatureID: SIGNATURE_ID, projectID: '00000000-0000-4000-8000-0000000000c2' }],
        ['no CLA Group', { signatureID: SIGNATURE_ID }],
        ['an empty body', null],
      ])('answers 404 without fetching the document when the signature belongs to %s', async (_case, signature) => {
        isLfStaff.mockResolvedValue(true);
        gatewayFetch.mockResolvedValueOnce(signature);

        await expect(service.getIclaSignedDocument(req(), CLA_GROUP_ID, SIGNATURE_ID)).rejects.toMatchObject({
          statusCode: 404,
          code: PROJECT_CLA_ERROR_CODES.notFound,
        });
        expect(gatewayFetch).toHaveBeenCalledTimes(1);
        expect(gatewayFetch.mock.calls[0][1]).toBe(`https://gw.example.org/cla-service/v4/signatures/id/${SIGNATURE_ID}`);
      });

      it('returns the signed PDFs zip URL for LF staff', async () => {
        isLfStaff.mockResolvedValue(true);
        gatewayFetch.mockResolvedValue({ url: 'https://files.example.org/icla.zip' });

        await expect(service.getIclaSignedPdfsZip(req(), CLA_GROUP_ID)).resolves.toEqual({ url: 'https://files.example.org/icla.zip' });
        expect(gatewayFetch.mock.calls[0][1]).toBe(`https://gw.example.org/cla-service/v4/signatures/project/${CLA_GROUP_ID}/icla/pdfs`);
      });

      it.each([['http://files.example.org/icla.zip'], ['javascript:alert(1)'], [''], [undefined]])('refuses a download URL of %s', async (url) => {
        isLfStaff.mockResolvedValue(true);
        gatewayFetch.mockResolvedValue({ url });

        await expect(service.getIclaSignedPdfsZip(req(), CLA_GROUP_ID)).rejects.toMatchObject({ statusCode: 502 });
      });

      it('returns the CSV bytes for LF staff', async () => {
        isLfStaff.mockResolvedValue(true);
        const csv = Buffer.from('name,email\n');
        gatewayFetchBinary.mockResolvedValue(csv);

        await expect(service.getIclaSignaturesCsv(req(), CLA_GROUP_ID)).resolves.toBe(csv);
        expect(gatewayFetchBinary.mock.calls[0][1]).toBe(`https://gw.example.org/cla-service/v4/signatures/project/${CLA_GROUP_ID}/icla/csv`);
      });
    });
  });

  describe('CCLA signatures (#7760)', () => {
    const SIGNATURES_URL = `https://gw.example.org/cla-service/v4/signatures/project/${CLA_GROUP_ID}`;
    const CONTRIBUTORS_URL = `https://gw.example.org/cla-service/v4/cla-group/${CLA_GROUP_ID}/corporate-contributors`;
    const SIGNATURE_ID = '00000000-0000-4000-8000-0000000000e1';
    const COMPANY_ID = '00000000-0000-4000-8000-0000000000f1';
    const NEXT_KEY = 'eyJzaWduYXR1cmVfaWQiOnsiUyI6ImFiYyJ9fQ==';
    const CCLA_ROW = {
      signatureID: SIGNATURE_ID,
      signatureType: 'ccla',
      signatureSigned: true,
      signatureApproved: true,
      signatureReferenceID: COMPANY_ID,
      signatureReferenceName: 'Example Corp',
      companyName: 'Example Corp',
      signingEntityName: 'Example Corp Ltd',
      signedOn: '2026-05-02T09:10:00Z',
      signatureACL: [
        { username: 'Sample Manager', lfUsername: 'manager', lfEmail: 'manager@example.org' },
        { lfUsername: 'second-manager', lfEmail: '' },
      ],
      domainApprovalList: ['example.org'],
      emailApprovalList: ['contributor@example.org'],
      githubOrgApprovalList: null,
      githubUsernameApprovalList: ['contributor-gh'],
      gitlabOrgApprovalList: ['https://gitlab.com/example-group'],
      gitlabUsernameApprovalList: [],
    };
    const CONTRIBUTOR_ROW = {
      signatureID: '00000000-0000-4000-8000-0000000000e2',
      name: 'Sample Contributor',
      linux_foundation_id: 'contributor',
      github_id: 'contributor-gh',
      gitlab_id: '',
      email: 'contributor@example.org',
      timestamp: '2026-05-03T10:00:00Z',
      userDocusignDateSigned: '2026-05-04T11:00:00Z',
      signatureSigned: true,
      signatureApproved: true,
    };

    describe('toProjectCclaSignature', () => {
      it('maps the company, its CLA Managers and the six approval lists in the shared order', () => {
        expect(toProjectCclaSignature(CCLA_ROW)).toEqual({
          signatureId: SIGNATURE_ID,
          companyId: COMPANY_ID,
          companyName: 'Example Corp Ltd',
          signedOn: '2026-05-02T09:10:00Z',
          managers: [
            { name: 'Sample Manager', lfUsername: 'manager', email: 'manager@example.org' },
            { name: 'second-manager', lfUsername: 'second-manager', email: '' },
          ],
          approvalCriteria: [
            { kind: 'domain', value: 'example.org' },
            { kind: 'email', value: 'contributor@example.org' },
            { kind: 'github-username', value: 'contributor-gh' },
            { kind: 'gitlab-group', value: 'https://gitlab.com/example-group' },
          ],
        });
      });

      it('falls back to the company name, then the reference name, and to the DocuSign then created date', () => {
        expect(toProjectCclaSignature({ ...CCLA_ROW, signingEntityName: '', signedOn: '', userDocusignDateSigned: '2026-05-03' })).toMatchObject({
          companyName: 'Example Corp',
          signedOn: '2026-05-03',
        });
        expect(
          toProjectCclaSignature({ ...CCLA_ROW, signingEntityName: '', companyName: '', signedOn: '', signatureCreated: '2026-05-01T00:00:00Z' })
        ).toMatchObject({ companyName: 'Example Corp', signedOn: '2026-05-01T00:00:00Z' });
      });

      it('drops ACL entries that are not objects or carry neither a name nor an e-mail', async () => {
        gatewayFetch.mockResolvedValue({ signatures: [{ ...CCLA_ROW, signatureACL: ['manager', null, {}, { lfEmail: 'manager@example.org' }] }] });

        const page = await service.listCclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, {});

        expect(page.signatures[0].managers).toEqual([{ name: '', lfUsername: '', email: 'manager@example.org' }]);
      });

      it('reads a field of the wrong type as empty rather than failing the page', async () => {
        gatewayFetch.mockResolvedValue({ signatures: [{ ...CCLA_ROW, signingEntityName: 7, signedOn: { at: 'x' } }] });

        const page = await service.listCclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, {});

        expect(page.signatures[0]).toMatchObject({ companyName: 'Example Corp', signedOn: '' });
      });
    });

    describe('listCclaSignatures', () => {
      it('asks for signed, approved CCLAs only', async () => {
        gatewayFetch.mockResolvedValue({ signatures: [CCLA_ROW], lastKeyScanned: '' });

        const page = await service.listCclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, {});

        const url = new URL(gatewayFetch.mock.calls[0][1] as string);
        expect(`${url.origin}${url.pathname}`).toBe(SIGNATURES_URL);
        expect(Object.fromEntries(url.searchParams)).toEqual({ signatureType: 'ccla', claType: 'ccla', signed: 'true', approved: 'true', pageSize: '25' });
        expect(gatewayFetch.mock.calls[0][2]).toMatchObject({ redactResponseBodyFromLogs: true, bypassCache: true });
        expect(page).toEqual({ signatures: [toProjectCclaSignature(CCLA_ROW)], nextKey: null });
      });

      it('forwards the search term and the base64 next key intact, and returns the next page key', async () => {
        gatewayFetch.mockResolvedValue({ signatures: [CCLA_ROW], lastKeyScanned: NEXT_KEY });

        const page = await service.listCclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, { searchTerm: 'example', nextKey: 'ab+cd/ef==' });

        const url = new URL(gatewayFetch.mock.calls[0][1] as string);
        expect(url.searchParams.get('searchTerm')).toBe('example');
        expect(url.searchParams.get('nextKey')).toBe('ab+cd/ef==');
        expect(page.nextKey).toBe(NEXT_KEY);
      });

      it('leaves out rows without a signature id, rows that are not CCLAs, and rows not marked signed and approved', async () => {
        gatewayFetch.mockResolvedValue({
          signatures: [
            CCLA_ROW,
            { ...CCLA_ROW, signatureID: '' },
            { ...CCLA_ROW, signatureType: 'cla' },
            { ...CCLA_ROW, signatureType: undefined },
            { ...CCLA_ROW, signatureSigned: false },
            { ...CCLA_ROW, signatureApproved: false },
            { ...CCLA_ROW, signatureSigned: undefined },
            { ...CCLA_ROW, signatureApproved: undefined },
          ],
        });

        await expect(service.listCclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, {})).resolves.toMatchObject({
          signatures: [{ signatureId: SIGNATURE_ID }],
        });
      });

      it('answers 403, without asking EasyCLA, when ACS does not let the caller view project signatures', async () => {
        canViewSignatures.mockResolvedValue(false);

        await expect(service.listCclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, {})).rejects.toMatchObject({
          statusCode: 403,
          code: PROJECT_CLA_ERROR_CODES.forbidden,
        });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it.each([[{ signatures: 'nope' }], [{ signatures: ['nope'] }], [{ lastKeyScanned: 7 }], [null]])(
        'answers 502 on a malformed response %j rather than an empty list',
        async (body) => {
          gatewayFetch.mockResolvedValue(body);

          await expect(service.listCclaSignatures(req(), PROJECT_SFID, CLA_GROUP_ID, {})).rejects.toMatchObject({
            statusCode: 502,
            clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
          });
        }
      );
    });

    describe('listCclaContributors', () => {
      it('reads the company under this CLA Group and keeps signed, approved acknowledgements only', async () => {
        gatewayFetch.mockResolvedValue({
          list: [
            CONTRIBUTOR_ROW,
            { ...CONTRIBUTOR_ROW, signatureID: 'x2', signatureApproved: false },
            { ...CONTRIBUTOR_ROW, signatureID: 'x3', signatureSigned: false },
          ],
        });

        const result = await service.listCclaContributors(req(), PROJECT_SFID, CLA_GROUP_ID, COMPANY_ID);

        const url = new URL(gatewayFetch.mock.calls[0][1] as string);
        expect(`${url.origin}${url.pathname}`).toBe(CONTRIBUTORS_URL);
        expect(Object.fromEntries(url.searchParams)).toEqual({ companyID: COMPANY_ID, pageSize: '1000' });
        expect(result).toEqual({
          contributors: [
            {
              signatureId: CONTRIBUTOR_ROW.signatureID,
              name: 'Sample Contributor',
              lfUsername: 'contributor',
              githubUsername: 'contributor-gh',
              gitlabUsername: '',
              email: 'contributor@example.org',
              signedOn: '2026-05-04T11:00:00Z',
            },
          ],
          truncated: false,
        });
      });

      it('keeps a signed legacy acknowledgement that carries no approval flag', async () => {
        gatewayFetch.mockResolvedValue({ list: [{ ...CONTRIBUTOR_ROW, signatureID: 'legacy-1', signatureApproved: undefined }] });

        const result = await service.listCclaContributors(req(), PROJECT_SFID, CLA_GROUP_ID, COMPANY_ID);

        expect(result.contributors.map((contributor) => contributor.signatureId)).toEqual(['legacy-1']);
      });

      it('reads a contributor field of the wrong type as empty rather than failing the list', async () => {
        gatewayFetch.mockResolvedValue({ list: [{ ...CONTRIBUTOR_ROW, name: 7, email: ['contributor@example.org'] }] });

        const result = await service.listCclaContributors(req(), PROJECT_SFID, CLA_GROUP_ID, COMPANY_ID);

        expect(result.contributors[0]).toMatchObject({ name: '', email: '', lfUsername: 'contributor' });
      });

      it('flags the list as truncated when EasyCLA has another page', async () => {
        gatewayFetch.mockResolvedValue({ list: [CONTRIBUTOR_ROW], nextKey: 'more' });

        await expect(service.listCclaContributors(req(), PROJECT_SFID, CLA_GROUP_ID, COMPANY_ID)).resolves.toMatchObject({ truncated: true });
      });

      it('answers 403, without asking EasyCLA, when ACS does not let the caller view project signatures', async () => {
        canViewSignatures.mockResolvedValue(false);

        await expect(service.listCclaContributors(req(), PROJECT_SFID, CLA_GROUP_ID, COMPANY_ID)).rejects.toMatchObject({ statusCode: 403 });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('answers 502 on a malformed response rather than an empty list', async () => {
        gatewayFetch.mockResolvedValue({ list: 'nope' });

        await expect(service.listCclaContributors(req(), PROJECT_SFID, CLA_GROUP_ID, COMPANY_ID)).rejects.toMatchObject({ statusCode: 502 });
      });
    });

    describe('signed CCLA downloads', () => {
      it.each([
        ['getCclaSignedDocument', () => service.getCclaSignedDocument(req(), CLA_GROUP_ID, SIGNATURE_ID)],
        ['getCclaSignedPdfsZip', () => service.getCclaSignedPdfsZip(req(), CLA_GROUP_ID)],
        ['getCclaSignaturesCsv', () => service.getCclaSignaturesCsv(req(), CLA_GROUP_ID)],
        ['getCclaContributorsCsv', () => service.getCclaContributorsCsv(req(), CLA_GROUP_ID, COMPANY_ID)],
      ])('%s answers 403 with fixed copy, without asking EasyCLA, for a caller who is not LF staff', async (_name, call) => {
        isLfStaff.mockResolvedValue(false);

        await expect(call()).rejects.toMatchObject({ statusCode: 403, clientMessage: PROJECT_ICLA_SIGNATURE_ERRORS.staffOnly });
        expect(gatewayFetch).not.toHaveBeenCalled();
        expect(gatewayFetchBinary).not.toHaveBeenCalled();
      });

      it('returns the signed document URL for LF staff when the signature is a CCLA of the CLA Group', async () => {
        isLfStaff.mockResolvedValue(true);
        gatewayFetch
          .mockResolvedValueOnce({ signatureID: SIGNATURE_ID, projectID: CLA_GROUP_ID, signatureType: 'ccla' })
          .mockResolvedValueOnce({ signature_id: SIGNATURE_ID, signed_cla_url: 'https://files.example.org/ccla-signed.pdf' });

        await expect(service.getCclaSignedDocument(req(), CLA_GROUP_ID, SIGNATURE_ID)).resolves.toEqual({ url: 'https://files.example.org/ccla-signed.pdf' });
        expect(gatewayFetch.mock.calls[0][1]).toBe(`https://gw.example.org/cla-service/v4/signatures/id/${SIGNATURE_ID}`);
        expect(gatewayFetch.mock.calls[1][1]).toBe(`https://gw.example.org/cla-service/v4/signatures/${SIGNATURE_ID}/signed-document`);
      });

      it.each([
        ['another CLA Group', { signatureID: SIGNATURE_ID, projectID: '00000000-0000-4000-8000-0000000000c2', signatureType: 'ccla' }],
        ['an individual or employee signature', { signatureID: SIGNATURE_ID, projectID: CLA_GROUP_ID, signatureType: 'cla' }],
        ['no signature type', { signatureID: SIGNATURE_ID, projectID: CLA_GROUP_ID }],
        ['an empty body', null],
      ])('answers 404 without fetching the document for %s', async (_case, signature) => {
        isLfStaff.mockResolvedValue(true);
        gatewayFetch.mockResolvedValueOnce(signature);

        await expect(service.getCclaSignedDocument(req(), CLA_GROUP_ID, SIGNATURE_ID)).rejects.toMatchObject({
          statusCode: 404,
          code: PROJECT_CLA_ERROR_CODES.notFound,
        });
        expect(gatewayFetch).toHaveBeenCalledTimes(1);
      });

      it('returns the signed CCLA PDFs zip URL for LF staff, refusing one that is not https', async () => {
        isLfStaff.mockResolvedValue(true);
        gatewayFetch.mockResolvedValueOnce({ url: 'https://files.example.org/ccla.zip' }).mockResolvedValueOnce({ url: 'http://files.example.org/ccla.zip' });

        await expect(service.getCclaSignedPdfsZip(req(), CLA_GROUP_ID)).resolves.toEqual({ url: 'https://files.example.org/ccla.zip' });
        expect(gatewayFetch.mock.calls[0][1]).toBe(`${SIGNATURES_URL}/ccla/pdfs`);
        await expect(service.getCclaSignedPdfsZip(req(), CLA_GROUP_ID)).rejects.toMatchObject({ statusCode: 502 });
      });

      it('returns the CCLA CSV for LF staff', async () => {
        isLfStaff.mockResolvedValue(true);
        const csv = Buffer.from('company\n');
        gatewayFetchBinary.mockResolvedValue(csv);

        await expect(service.getCclaSignaturesCsv(req(), CLA_GROUP_ID)).resolves.toBe(csv);
        expect(gatewayFetchBinary.mock.calls[0][1]).toBe(`${SIGNATURES_URL}/ccla/csv`);
      });

      it('builds the contributors CSV from every page, leaving out invalidated and unsigned acknowledgements', async () => {
        isLfStaff.mockResolvedValue(true);
        gatewayFetch
          .mockResolvedValueOnce({
            list: [CONTRIBUTOR_ROW, { ...CONTRIBUTOR_ROW, signatureID: 'x2', name: 'Removed Contributor', signatureApproved: false }],
            nextKey: 'page-2',
          })
          .mockResolvedValueOnce({
            list: [
              { ...CONTRIBUTOR_ROW, signatureID: 'x3', name: 'Legacy Contributor', signatureApproved: undefined },
              { ...CONTRIBUTOR_ROW, signatureID: 'x4', name: 'Unsigned Contributor', signatureSigned: false },
            ],
          });

        const csv = (await service.getCclaContributorsCsv(req(), CLA_GROUP_ID, COMPANY_ID)).toString('utf8');

        expect(gatewayFetchBinary).not.toHaveBeenCalled();
        const firstPage = new URL(gatewayFetch.mock.calls[0][1] as string);
        const secondPage = new URL(gatewayFetch.mock.calls[1][1] as string);
        expect(`${firstPage.origin}${firstPage.pathname}`).toBe(CONTRIBUTORS_URL);
        expect(firstPage.searchParams.get('nextKey')).toBeNull();
        expect(secondPage.searchParams.get('nextKey')).toBe('page-2');
        expect(csv.replace(/^\ufeff/, '').split('\r\n')).toEqual([
          'Name,LF Username,GitHub Username,GitLab Username,Email,Date Signed',
          'Sample Contributor,contributor,contributor-gh,,contributor@example.org,2026-05-04T11:00:00Z',
          'Legacy Contributor,contributor,contributor-gh,,contributor@example.org,2026-05-04T11:00:00Z',
        ]);
      });

      it('answers 502 rather than a partial contributors CSV when EasyCLA repeats its next key', async () => {
        isLfStaff.mockResolvedValue(true);
        gatewayFetch.mockResolvedValueOnce({ list: [CONTRIBUTOR_ROW], nextKey: 'same' }).mockResolvedValueOnce({ list: [CONTRIBUTOR_ROW], nextKey: 'same' });

        await expect(service.getCclaContributorsCsv(req(), CLA_GROUP_ID, COMPANY_ID)).rejects.toMatchObject({ statusCode: 502 });
        expect(gatewayFetch).toHaveBeenCalledTimes(2);
      });

      it('answers 502 rather than a partial contributors CSV when the pages never end', async () => {
        isLfStaff.mockResolvedValue(true);
        for (let page = 1; page <= 100; page++) gatewayFetch.mockResolvedValueOnce({ list: [], nextKey: `page-${page}` });

        await expect(service.getCclaContributorsCsv(req(), CLA_GROUP_ID, COMPANY_ID)).rejects.toMatchObject({ statusCode: 502 });
        expect(gatewayFetch).toHaveBeenCalledTimes(100);
      });

      it('answers 502 on a malformed contributors page rather than a partial CSV', async () => {
        isLfStaff.mockResolvedValue(true);
        gatewayFetch.mockResolvedValueOnce({ list: [CONTRIBUTOR_ROW], nextKey: 'page-2' }).mockResolvedValueOnce({ list: 'nope' });

        await expect(service.getCclaContributorsCsv(req(), CLA_GROUP_ID, COMPANY_ID)).rejects.toMatchObject({ statusCode: 502 });
      });
    });
  });

  describe('activity log (#7769)', () => {
    const FOUNDATION_SFID = 'a0900000000FounAAA';
    const SIBLING_SFID = 'a0900000000SiblAAA';
    const EVENTS_URL = 'https://gw.example.org/cla-service/v4/events';
    const EVENT = {
      EventID: 'e-1',
      EventTime: '2026-12-01T10:00:00Z',
      UserName: 'Sample Admin',
      LfUsername: 'sample-admin',
      EventSummary: 'Sample Admin added a GitHub organization.',
      EventData: 'Sample Admin added the GitHub organization example-org to the project.',
      EventCompanyName: 'Example Corp',
      EventProjectName: 'Sample Project',
      EventCLAGroupName: 'Synthetic CLA Group',
    };
    const groupWith = (sfids: string[], overrides: Partial<EasyClaGroupSummary> = {}): EasyClaGroupSummary => ({
      ...SUMMARY,
      project_list: sfids.map((sfid) => ({ project_sfid: sfid })),
      ...overrides,
    });

    function upstream(groups: EasyClaGroupSummary[], ...pages: unknown[]): void {
      gatewayFetch.mockImplementation(async (_req: Request, url: string) => {
        if (url.includes('/cla-groups')) return { list: groups };
        if (pages.length === 0) throw new Error(`unexpected request ${url}`);
        const page = pages.shift();
        if (page instanceof Error) throw page;
        return page;
      });
    }

    function eventCalls(): URL[] {
      return gatewayFetch.mock.calls.map((call) => new URL(call[1] as string)).filter((url) => url.pathname.includes('/v4/events/'));
    }

    describe('projectClaActivityScope', () => {
      it('is foundation when the project is the foundation of one of its CLA Groups, cla-group otherwise', () => {
        expect(projectClaActivityScope(FOUNDATION_SFID, [groupWith([], { foundation_sfid: FOUNDATION_SFID })])).toBe('foundation');
        expect(projectClaActivityScope(PROJECT_SFID, [groupWith([PROJECT_SFID], { foundation_sfid: FOUNDATION_SFID })])).toBe('cla-group');
        expect(projectClaActivityScope(PROJECT_SFID, [])).toBe('cla-group');
      });
    });

    describe('claGroupEventsProjectSfid', () => {
      it('prefers the route project when it is enrolled, else the first enrolled project, else none', () => {
        expect(claGroupEventsProjectSfid(PROJECT_SFID, groupWith([SIBLING_SFID, PROJECT_SFID]))).toBe(PROJECT_SFID);
        expect(claGroupEventsProjectSfid(FOUNDATION_SFID, groupWith(['', SIBLING_SFID, PROJECT_SFID]))).toBe(SIBLING_SFID);
        expect(claGroupEventsProjectSfid(PROJECT_SFID, groupWith([]))).toBeNull();
        expect(claGroupEventsProjectSfid(PROJECT_SFID, { ...SUMMARY, project_list: undefined })).toBeNull();
      });
    });

    describe('toProjectClaActivityEntry', () => {
      it('maps the summary, actor, company, project and CLA Group, and never the full audit sentence', () => {
        expect(toProjectClaActivityEntry(EVENT)).toEqual({
          id: 'e-1',
          when: '2026-12-01T10:00:00Z',
          actor: 'Sample Admin',
          summary: 'Sample Admin added a GitHub organization.',
          companyName: 'Example Corp',
          projectName: 'Sample Project',
          claGroupName: 'Synthetic CLA Group',
        });
      });

      it('falls back to the LF username and the Salesforce project name, and leaves an unknown actor null', () => {
        expect(toProjectClaActivityEntry({ ...EVENT, UserName: ' ', EventProjectName: '', EventProjectSFName: 'Sample SF Project' })).toMatchObject({
          actor: 'sample-admin',
          projectName: 'Sample SF Project',
        });
        expect(toProjectClaActivityEntry({ ...EVENT, UserName: '', LfUsername: '' })?.actor).toBeNull();
      });

      it('drops a row without an event id', () => {
        expect(toProjectClaActivityEntry({ ...EVENT, EventID: ' ' })).toBeNull();
      });
    });

    describe('listProjectActivity', () => {
      it('reads the foundation events of a parent project, 25 at a time, with the search term and next key', async () => {
        upstream([groupWith([], { foundation_sfid: FOUNDATION_SFID })], { Events: [EVENT, { ...EVENT, EventID: '' }], NextKey: 'ab+cd/ef==' });

        const page = await service.listProjectActivity(req(), FOUNDATION_SFID, { searchTerm: 'example', nextKey: 'k1==' });

        const [url] = eventCalls();
        expect(`${url.origin}${url.pathname}`).toBe(`${EVENTS_URL}/foundation/${FOUNDATION_SFID}`);
        expect(Object.fromEntries(url.searchParams)).toEqual({ pageSize: '25', searchTerm: 'example', nextKey: 'k1==' });
        expect(gatewayFetch.mock.calls.at(-1)?.[2]).toMatchObject({ redactResponseBodyFromLogs: true, bypassCache: true });
        expect(page).toEqual({ scope: 'foundation', entries: [toProjectClaActivityEntry(EVENT)], nextKey: 'ab+cd/ef==' });
      });

      it('reads the project events of any other project, the CLA Group that covers it', async () => {
        upstream([groupWith([PROJECT_SFID], { foundation_sfid: FOUNDATION_SFID })], { Events: [] });

        await expect(service.listProjectActivity(req(), PROJECT_SFID, {})).resolves.toEqual({ scope: 'cla-group', entries: [], nextKey: null });
        const [url] = eventCalls();
        expect(`${url.origin}${url.pathname}`).toBe(`${EVENTS_URL}/project/${PROJECT_SFID}`);
        expect(Object.fromEntries(url.searchParams)).toEqual({ pageSize: '25' });
      });

      it('answers 403, without asking EasyCLA, when ACS does not let the caller view EasyCLA events', async () => {
        canViewEvents.mockResolvedValue(false);

        await expect(service.listProjectActivity(req(), PROJECT_SFID, {})).rejects.toMatchObject({ statusCode: 403, code: PROJECT_CLA_ERROR_CODES.forbidden });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it.each([[{}], [{ Events: null }], [{ Events: ['nope'] }], [{ Events: [], NextKey: 7 }], [null]])(
        'answers 502 on a malformed response %j rather than an empty list',
        async (body) => {
          upstream([], body);

          await expect(service.listProjectActivity(req(), PROJECT_SFID, {})).rejects.toMatchObject({
            statusCode: 502,
            clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
          });
        }
      );

      it('maps an EasyCLA refusal to the lens error', async () => {
        gatewayFetch.mockImplementation(async (_req: Request, url: string) => {
          if (url.includes('/cla-groups')) return { list: [] };
          throw upstreamError(403);
        });

        await expect(service.listProjectActivity(req(), PROJECT_SFID, {})).rejects.toMatchObject({ statusCode: 403, code: PROJECT_CLA_ERROR_CODES.forbidden });
      });

      it('reads with the impersonated user’s token while impersonating', async () => {
        isImpersonating.mockReturnValue(true);
        upstream([], { Events: [] });

        await service.listProjectActivity(req(), PROJECT_SFID, {});

        expect(gatewayFetch.mock.calls.at(-1)?.[2]).toMatchObject({ bearerToken: 'v2-token' });
      });
    });

    describe('listClaGroupActivity', () => {
      it('reads the project events of the route project when it is enrolled', async () => {
        upstream([], { Events: [EVENT] });

        const page = await service.listClaGroupActivity(req(), PROJECT_SFID, groupWith([SIBLING_SFID, PROJECT_SFID]), { searchTerm: 'example' });

        const [url] = eventCalls();
        expect(`${url.origin}${url.pathname}`).toBe(`${EVENTS_URL}/project/${PROJECT_SFID}`);
        expect(url.searchParams.get('searchTerm')).toBe('example');
        expect(page).toEqual({ scope: 'cla-group', entries: [toProjectClaActivityEntry(EVENT)], nextKey: null });
      });

      it('reads through the first enrolled project on a parent project that is not itself enrolled', async () => {
        upstream([], { Events: [] });

        await service.listClaGroupActivity(req(), FOUNDATION_SFID, groupWith([SIBLING_SFID]), {});

        expect(eventCalls()[0].pathname).toBe(`/cla-service/v4/events/project/${SIBLING_SFID}`);
      });

      it('answers an empty page, without asking EasyCLA, for a CLA Group with no enrolled project', async () => {
        await expect(service.listClaGroupActivity(req(), PROJECT_SFID, groupWith([]), {})).resolves.toEqual({ scope: 'cla-group', entries: [], nextKey: null });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('answers 403, without asking EasyCLA, when ACS does not let the caller view EasyCLA events', async () => {
        canViewEvents.mockResolvedValue(false);

        await expect(service.listClaGroupActivity(req(), PROJECT_SFID, groupWith([PROJECT_SFID]), {})).rejects.toMatchObject({ statusCode: 403 });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });
    });

    describe('activity CSV', () => {
      it.each([
        ['getProjectActivityCsv', () => service.getProjectActivityCsv(req(), PROJECT_SFID)],
        ['getClaGroupActivityCsv', () => service.getClaGroupActivityCsv(req(), PROJECT_SFID, groupWith([PROJECT_SFID]))],
      ])('%s answers 403 with its own copy, without asking EasyCLA, for a caller who is not LF staff', async (_name, call) => {
        isLfStaff.mockResolvedValue(false);

        await expect(call()).rejects.toMatchObject({ statusCode: 403, clientMessage: PROJECT_CLA_ACTIVITY_ERRORS.staffOnly });
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('builds a parent project’s CSV from every page, with the full audit sentence and a CLA Group column', async () => {
        isLfStaff.mockResolvedValue(true);
        upstream(
          [groupWith([], { foundation_sfid: FOUNDATION_SFID, foundation_name: 'Sample Foundation' })],
          { Events: [EVENT], NextKey: 'page-2' },
          { Events: [{ ...EVENT, EventID: '', EventData: '=HYPERLINK("x")', UserName: '', LfUsername: '', EventCompanyName: '' }] }
        );

        const { csv, name } = await service.getProjectActivityCsv(req(), FOUNDATION_SFID);

        const [first, second] = eventCalls();
        expect(first.pathname).toBe(`/cla-service/v4/events/foundation/${FOUNDATION_SFID}`);
        expect(Object.fromEntries(first.searchParams)).toEqual({ returnAllEvents: 'true' });
        expect(Object.fromEntries(second.searchParams)).toEqual({ returnAllEvents: 'true', nextKey: 'page-2' });
        expect(name).toBe('Sample Foundation');
        const text = csv.toString('utf8');
        expect(text.startsWith('\ufeff')).toBe(true);
        const lines = text.slice(1).split('\r\n');
        expect(lines[0]).toBe('Date-Time,Activity,Performed By,Company Name,Project,CLA Group');
        expect(lines[1]).toBe(
          '2026-12-01T10:00:00Z,Sample Admin added the GitHub organization example-org to the project.,Sample Admin,Example Corp,Sample Project,Synthetic CLA Group'
        );
        expect(lines[2]).toBe(`2026-12-01T10:00:00Z,"'=HYPERLINK(""x"")",,,Sample Project,Synthetic CLA Group`);
        expect(lines).toHaveLength(3);
      });

      it('names a sub-project’s CSV after the one CLA Group that covers it, without a CLA Group column', async () => {
        isLfStaff.mockResolvedValue(true);
        upstream([groupWith([PROJECT_SFID], { foundation_sfid: FOUNDATION_SFID })], { Events: [EVENT] });

        const { csv, name } = await service.getProjectActivityCsv(req(), PROJECT_SFID);

        expect(eventCalls()[0].pathname).toBe(`/cla-service/v4/events/project/${PROJECT_SFID}`);
        expect(name).toBe('Synthetic CLA Group');
        expect(csv.toString('utf8').slice(1).split('\r\n')[0]).toBe('Date-Time,Activity,Performed By,Company Name,Project');
      });

      it('builds one CLA Group’s CSV through its enrolled project, and a header-only CSV when none is enrolled', async () => {
        isLfStaff.mockResolvedValue(true);
        upstream([], { Events: [EVENT] });

        const csv = await service.getClaGroupActivityCsv(req(), FOUNDATION_SFID, groupWith([SIBLING_SFID]));
        expect(eventCalls()[0].pathname).toBe(`/cla-service/v4/events/project/${SIBLING_SFID}`);
        expect(csv.toString('utf8').slice(1).split('\r\n')).toHaveLength(2);

        gatewayFetch.mockClear();
        const empty = await service.getClaGroupActivityCsv(req(), PROJECT_SFID, groupWith([]));
        expect(empty.toString('utf8').slice(1)).toBe('Date-Time,Activity,Performed By,Company Name,Project');
        expect(gatewayFetch).not.toHaveBeenCalled();
      });

      it('answers 502 rather than a partial CSV when EasyCLA repeats its next key', async () => {
        isLfStaff.mockResolvedValue(true);
        upstream([], { Events: [EVENT], NextKey: 'same' }, { Events: [EVENT], NextKey: 'same' });

        await expect(service.getClaGroupActivityCsv(req(), PROJECT_SFID, groupWith([PROJECT_SFID]))).rejects.toMatchObject({ statusCode: 502 });
        expect(eventCalls()).toHaveLength(2);
      });

      it('answers 502 rather than a partial CSV when the pages never end', async () => {
        isLfStaff.mockResolvedValue(true);
        upstream([], ...Array.from({ length: 20 }, (_unused, page) => ({ Events: [], NextKey: `page-${page + 1}` })));

        await expect(service.getClaGroupActivityCsv(req(), PROJECT_SFID, groupWith([PROJECT_SFID]))).rejects.toMatchObject({ statusCode: 502 });
        expect(eventCalls()).toHaveLength(20);
      });

      it.each([
        ['getClaGroupActivityCsv', () => service.getClaGroupActivityCsv(req(), PROJECT_SFID, groupWith([PROJECT_SFID]))],
        ['getProjectActivityCsv', () => service.getProjectActivityCsv(req(), PROJECT_SFID)],
      ])('%s answers 502 rather than a partial CSV when EasyCLA fails a later page', async (_name, call) => {
        isLfStaff.mockResolvedValue(true);
        upstream([groupWith([PROJECT_SFID], { foundation_sfid: 'a0900000000FounAAA' })], { Events: [EVENT], NextKey: 'page-2' }, upstreamError(500));

        await expect(call()).rejects.toMatchObject({
          statusCode: 502,
          code: PROJECT_CLA_ERROR_CODES.unavailable,
          clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
        });
        expect(eventCalls()).toHaveLength(2);
        expect(eventCalls()[1].searchParams.get('nextKey')).toBe('page-2');
      });

      it('answers 502 on a malformed page rather than a partial CSV', async () => {
        isLfStaff.mockResolvedValue(true);
        upstream([], { Events: [EVENT], NextKey: 'page-2' }, { Events: 'nope' });

        await expect(service.getClaGroupActivityCsv(req(), PROJECT_SFID, groupWith([PROJECT_SFID]))).rejects.toMatchObject({ statusCode: 502 });
      });
    });
  });

  describe('toProjectClaError', () => {
    it.each([
      [401, 403, PROJECT_CLA_ERROR_CODES.forbidden],
      [403, 403, PROJECT_CLA_ERROR_CODES.forbidden],
      [404, 404, PROJECT_CLA_ERROR_CODES.notFound],
      [500, 502, PROJECT_CLA_ERROR_CODES.unavailable],
      [503, 502, PROJECT_CLA_ERROR_CODES.unavailable],
      [504, 504, PROJECT_CLA_ERROR_CODES.unavailable],
    ])('maps upstream %i to %i %s', (upstream, status, code) => {
      expect(toProjectClaError(upstreamError(upstream, '{"message":"upstream detail"}'), 'op')).toMatchObject({
        statusCode: status,
        code,
        errorBody: undefined,
      });
    });

    it('relays EasyCLA’s own message for a rejected request', () => {
      const error = toProjectClaError(upstreamError(422, '{"code":601,"message":"gerritHost in query must be of type hostname"}'), 'op') as MicroserviceError;

      expect(error.statusCode).toBe(422);
      expect(error.code).toBe(PROJECT_CLA_ERROR_CODES.rejected);
      expect(error.clientMessage).toBe('gerritHost in query must be of type hostname');
    });

    it('passes a non-upstream error through unchanged', () => {
      const error = new Error('bug');
      expect(toProjectClaError(error, 'op')).toBe(error);
    });
  });
});
