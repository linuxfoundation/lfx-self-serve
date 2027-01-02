// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

const {
  gatewayFetch,
  gatewayFetchBinary,
  isImpersonating,
  getProjectById,
  listClaGroupSummaries,
  canCreateClaGroups,
  hasEditPermission,
  proxyRequest,
  resolveRootProjectUid,
  resolveV1MappingBatch,
  warning,
  info,
  debug,
  logError,
} = vi.hoisted(() => ({
  gatewayFetch: vi.fn(),
  gatewayFetchBinary: vi.fn(),
  isImpersonating: vi.fn(),
  getProjectById: vi.fn(),
  listClaGroupSummaries: vi.fn(),
  canCreateClaGroups: vi.fn(),
  hasEditPermission: vi.fn(),
  proxyRequest: vi.fn(),
  resolveRootProjectUid: vi.fn(),
  resolveV1MappingBatch: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('../helpers/gateway-fetch.helper', () => ({ gatewayFetch }));
vi.mock('../helpers/gateway-fetch-binary.helper', () => ({ gatewayFetchBinary }));
vi.mock('../helpers/cla-service-url.helper', () => ({ claServiceBaseUrl: () => 'https://gw.example.org/cla-service' }));
vi.mock('../helpers/query-service.helper', () => ({
  fetchAllQueryResources: async (_req: Request, fetchPage: () => Promise<{ resources: { data: unknown }[] }>) =>
    (await fetchPage()).resources.map((resource) => resource.data),
}));
vi.mock('../helpers/root-project.helper', () => ({ resolveRootProjectUid }));
vi.mock('../helpers/v1-mapping-batch.helper', () => ({ resolveV1MappingBatch }));
vi.mock('../utils/auth-helper', () => ({ isImpersonating }));
vi.mock('./project.service', () => ({
  ProjectService: class {
    public getProjectById = getProjectById;
  },
}));
vi.mock('./project-cla.service', async (importOriginal) => {
  const original = await importOriginal<typeof import('./project-cla.service')>();
  return {
    ...original,
    ProjectClaService: class {
      public listClaGroupSummaries = listClaGroupSummaries;
      /** The real read, so these tests answer `foundation-mapping` by its address and cover its failures end to end. */
      public listClaGroupsFiledUnder = original.ProjectClaService.prototype.listClaGroupsFiledUnder;
    },
  };
});
vi.mock('./project-cla-access.service', () => ({
  ProjectClaAccessService: class {
    public canCreateClaGroups = canCreateClaGroups;
    public hasEditPermission = hasEditPermission;
  },
}));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
  },
}));
vi.mock('./nats.service', () => ({ NatsService: class {} }));
vi.mock('./logger.service', () => ({
  logger: { info, warning, error: logError, debug },
}));

import {
  PROJECT_CLA_EDIT_COPY,
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_ERROR_MESSAGES,
  PROJECT_CLA_PAGE_COPY,
  PROJECT_CLA_TEMPLATE_COPY,
  PROJECT_CLA_WIZARD_ERRORS,
} from '@lfx-one/shared/constants';
import type { Project, ProjectClaGroupCreate } from '@lfx-one/shared/interfaces';

import { MicroserviceError } from '../errors';
import type { EasyClaGroupProjects, EasyClaGroupSummary } from '../types/cla.types';
import { missingClaDocuments, ProjectClaGroupCreateService, toClaGroupCreateError } from './project-cla-group-create.service';

const BASE = 'https://gw.example.org/cla-service';
const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const PROJECT_SFID = 'a0900000000TestAAA';
const PARENT_UID = '00000000-0000-4000-8000-000000000002';
const PARENT_SFID = 'a0900000000PrntAAA';
const LEGAL_UID = '00000000-0000-4000-8000-000000000003';
const ROOT_UID = '00000000-0000-4000-8000-000000000009';
const TLF_UID = '00000000-0000-4000-8000-000000000008';
const CHILD_A_UID = '00000000-0000-4000-8000-00000000000a';
const CHILD_A_SFID = 'a0900000000ChdAAAA';
const CHILD_B_UID = '00000000-0000-4000-8000-00000000000b';
const CHILD_B_SFID = 'a0900000000ChdBAAA';
const CHILD_C_UID = '00000000-0000-4000-8000-00000000000c';
const ARCHIVED_UID = '00000000-0000-4000-8000-00000000000d';
const TEMPLATE_ID = '00000000-0000-4000-8000-0000000000a1';
const CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c1';
const OTHER_CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c2';
const MAPPING_URL = `${BASE}/v4/foundation-mapping?foundationSFID=${PROJECT_SFID}`;
const PDF = Buffer.from('%PDF-1.7 synthetic');

const META_FIELDS = [
  { name: 'Project Name', description: "Project's Full Name.", templateVariable: 'PROJECT_NAME' },
  { name: 'Project Entity Name', description: 'The Full Entity Name of the Project.', templateVariable: 'PROJECT_ENTITY_NAME' },
  { name: 'Contact Email Address', description: 'The E-Mail Address of the Person managing the CLA.', templateVariable: 'CONTACT_EMAIL' },
];
const TEMPLATES = [
  { ID: TEMPLATE_ID, Name: 'Apache Style', description: 'For use of projects under the Apache style of CLA.', metaFields: META_FIELDS },
  { ID: '00000000-0000-4000-8000-0000000000a2', Name: 'Needs more', metaFields: [...META_FIELDS, { name: 'Extra', templateVariable: 'EXTRA' }] },
  { Name: 'No id' },
];
const FILLED_FIELDS = [
  { ...META_FIELDS[0], value: 'Synthetic Project' },
  { ...META_FIELDS[1], value: 'Synthetic Project a Series of LF Projects, LLC' },
  { ...META_FIELDS[2], value: 'cla@example.org' },
];

function project(overrides: Partial<Project> = {}): Project {
  return {
    uid: PROJECT_UID,
    slug: 'synthetic-project',
    name: 'Synthetic Project',
    stage: 'Active',
    parent_uid: TLF_UID,
    legal_entity_type: 'Series LLC',
    legal_entity_name: 'Synthetic Project a Series of LF Projects, LLC',
    legal_parent_uid: '',
    ...overrides,
  } as Project;
}

const TLF = project({ uid: TLF_UID, slug: 'tlf', name: 'The Linux Foundation', parent_uid: ROOT_UID, legal_entity_type: 'Incorporated Entity' });
const PARENT = project({ uid: PARENT_UID, slug: 'synthetic-parent', name: 'Synthetic Parent' });
const CHILD_A = project({ uid: CHILD_A_UID, slug: 'child-a', name: 'Child A', parent_uid: PROJECT_UID });
const CHILD_B = project({ uid: CHILD_B_UID, slug: 'child-b', name: 'Child B', parent_uid: PROJECT_UID });
const CHILD_C = project({ uid: CHILD_C_UID, slug: 'child-c', name: 'Child C', parent_uid: PROJECT_UID });
const ARCHIVED = project({ uid: ARCHIVED_UID, slug: 'old-child', name: 'Old Child', parent_uid: PROJECT_UID, stage: 'Archived' });

const INPUT: ProjectClaGroupCreate = {
  name: 'Synthetic CLA',
  description: '',
  iclaEnabled: true,
  cclaEnabled: true,
  templateId: TEMPLATE_ID,
  contactEmail: 'cla@example.org',
  projectUids: [PROJECT_UID],
};
const CREATED: EasyClaGroupSummary = {
  cla_group_id: CLA_GROUP_ID,
  icla_pdf_url: 'https://files.example.org/icla.pdf',
  ccla_pdf_url: 'https://files.example.org/ccla.pdf',
};

function req(overrides: Partial<Request> = {}): Request {
  return { apiGatewayToken: 'gateway-token', bearerToken: 'v2-token', ...overrides } as unknown as Request;
}

function upstreamError(status: number, message?: string): MicroserviceError {
  return new MicroserviceError(`upstream ${status}`, status, PROJECT_CLA_ERROR_CODES.unavailable, {
    errorBody: message === undefined ? undefined : JSON.stringify({ Code: String(status), Message: message, message }),
  });
}

/** The world the wizard reads: v2 projects by uid, the page's children, EasyCLA's CLA Groups and its own table of enrolled projects, and the known Salesforce ids. */
function world(
  options: {
    projects?: Project[];
    children?: Project[];
    groups?: EasyClaGroupSummary[];
    /** The CLA Groups filed under the page's project in EasyCLA's own table, which carries no names. */
    filed?: EasyClaGroupProjects[];
    sfids?: Record<string, string>;
    /** Project uids whose Salesforce id lookup gets no answer at all. */
    noAnswer?: string[];
    upstream?: (url: string) => unknown;
  } = {}
): void {
  const byUid = new Map([project(), TLF, ...(options.projects ?? [])].map((entry) => [entry.uid, entry] as const));
  const sfids: Record<string, string> = { [PARENT_UID]: PARENT_SFID, [CHILD_A_UID]: CHILD_A_SFID, [CHILD_B_UID]: CHILD_B_SFID, ...options.sfids };

  getProjectById.mockImplementation(async (_req: Request, uid: string) => {
    const found = byUid.get(uid);
    if (!found) throw Object.assign(new Error(`project ${uid} is not visible to the caller`), { statusCode: 404 });
    return found;
  });
  proxyRequest.mockResolvedValue({ resources: (options.children ?? []).map((data) => ({ data })) });
  listClaGroupSummaries.mockResolvedValue(options.groups ?? []);
  resolveV1MappingBatch.mockImplementation(async (_req: Request, _nats: unknown, ids: string[]) => ({
    resolved: new Map(ids.filter((id) => sfids[id]).map((id) => [id, sfids[id]] as const)),
    confirmedUnresolved: new Set(ids.filter((id) => !sfids[id] && !options.noAnswer?.includes(id))),
  }));
  gatewayFetch.mockImplementation(async (_req: Request, url: string) => {
    const answer = options.upstream?.(url);
    if (answer instanceof Error) throw answer;
    if (answer !== undefined) return answer;
    if (url === MAPPING_URL) return { list: options.filed ? [{ foundation_sfid: PROJECT_SFID, cla_groups: options.filed }] : [] };
    if (url.startsWith(`${BASE}/v4/foundation-mapping?foundationSFID=`)) return { list: [] };
    if (url === `${BASE}/v4/template`) return TEMPLATES;
    if (url === `${BASE}/v4/cla-group/validate`) return { valid: true };
    if (url === `${BASE}/v4/cla-group`) return CREATED;
    throw new Error(`unexpected upstream call ${url}`);
  });
}

function createCall(): { url: string; options: { method?: string; body?: Record<string, unknown>; bearerToken?: string } } | undefined {
  const call = gatewayFetch.mock.calls.find(([, url]) => url === `${BASE}/v4/cla-group`);
  return call ? { url: call[1], options: call[2] } : undefined;
}

describe('ProjectClaGroupCreateService (#6716)', () => {
  let service: ProjectClaGroupCreateService;

  beforeEach(() => {
    vi.clearAllMocks();
    isImpersonating.mockReturnValue(false);
    canCreateClaGroups.mockResolvedValue(true);
    hasEditPermission.mockResolvedValue(true);
    resolveRootProjectUid.mockResolvedValue(ROOT_UID);
    gatewayFetchBinary.mockResolvedValue(PDF);
    world();
    service = new ProjectClaGroupCreateService();
  });

  describe('who may use it', () => {
    it.each([
      ['the wizard context', () => service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)],
      ['the name check', () => service.checkName(req(), PROJECT_SFID, 'Synthetic CLA')],
      ['the preview', () => service.getTemplatePreview(req(), PROJECT_UID, PROJECT_SFID, 'icla', { templateId: TEMPLATE_ID, contactEmail: 'cla@example.org' })],
      ['create', () => service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, INPUT)],
    ])('refuses %s without asking EasyCLA when ACS does not allow creating CLA Groups', async (_label, run) => {
      canCreateClaGroups.mockResolvedValue(false);

      await expect(run()).rejects.toMatchObject({
        statusCode: 403,
        code: PROJECT_CLA_ERROR_CODES.forbidden,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.forbidden,
      });
      expect(canCreateClaGroups).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID);
      expect(getProjectById).not.toHaveBeenCalled();
      expect(gatewayFetch).not.toHaveBeenCalled();
      expect(gatewayFetchBinary).not.toHaveBeenCalled();
    });

    it('stays retryable when ACS cannot answer', async () => {
      canCreateClaGroups.mockRejectedValue(new MicroserviceError('acs down', 502, PROJECT_CLA_ERROR_CODES.unavailable));

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).rejects.toMatchObject({
        statusCode: 502,
        code: PROJECT_CLA_ERROR_CODES.unavailable,
      });
      expect(gatewayFetch).not.toHaveBeenCalled();
    });

    it.each([
      ['a project that is not Active', project({ stage: 'Archived' }), PROJECT_CLA_PAGE_COPY.notActiveTitle],
      ['The Linux Foundation itself', project({ slug: 'tlf' }), PROJECT_CLA_WIZARD_ERRORS.linuxFoundation],
      ['the hidden root project', project({ slug: 'ROOT' }), PROJECT_CLA_WIZARD_ERRORS.linuxFoundation],
    ])('refuses %s', async (_label, own, clientMessage) => {
      world({ projects: [own] });

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).rejects.toMatchObject({
        statusCode: 409,
        code: PROJECT_CLA_ERROR_CODES.rejected,
        clientMessage,
      });
      expect(gatewayFetch).not.toHaveBeenCalled();
    });

    it('answers unavailable, never an empty wizard, when the project cannot be read', async () => {
      getProjectById.mockRejectedValue(new Error('down'));

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).rejects.toMatchObject({
        statusCode: 502,
        code: PROJECT_CLA_ERROR_CODES.unavailable,
      });
    });
  });

  describe('getWizardContext', () => {
    it('answers the project, its entity, the templates it can fill and one row for a project with nothing under it', async () => {
      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).resolves.toEqual({
        projectUid: PROJECT_UID,
        projectName: 'Synthetic Project',
        topLevel: true,
        entity: { status: 'ok', name: 'Synthetic Project a Series of LF Projects, LLC' },
        templates: [{ id: TEMPLATE_ID, name: 'Apache Style', description: 'For use of projects under the Apache style of CLA.' }],
        rows: [{ projectUid: PROJECT_UID, name: 'Synthetic Project', level: 0, activeChildren: 0, state: 'free', claGroupName: null }],
        blocked: null,
      });
    });

    it('reads the direct children itself, without the Self Serve writer filter, and keeps the Active ones by name', async () => {
      world({ children: [CHILD_B, ARCHIVED, CHILD_A] });

      const context = await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID);

      expect(proxyRequest).toHaveBeenCalledWith(expect.anything(), 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'project',
        parent: `project:${PROJECT_UID}`,
      });
      expect(context.rows.map((row) => [row.name, row.level, row.activeChildren])).toEqual([
        ['Synthetic Project', 0, 2],
        ['Child A', 1, null],
        ['Child B', 1, null],
      ]);
    });

    it('marks a project in a CLA Group as taken with that CLA Group, and one EasyCLA does not know as unavailable', async () => {
      world({
        children: [CHILD_A, CHILD_B, CHILD_C],
        groups: [{ cla_group_id: CLA_GROUP_ID, cla_group_name: 'Child A CLA', project_list: [{ project_sfid: CHILD_A_SFID }] }],
      });

      const { rows, blocked } = await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID);

      expect(rows.map((row) => [row.name, row.state, row.claGroupName])).toEqual([
        ['Synthetic Project', 'children-covered', null],
        ['Child A', 'taken', 'Child A CLA'],
        ['Child B', 'free', null],
        ['Child C', 'unavailable', null],
      ]);
      expect(blocked).toBeNull();
      expect(resolveV1MappingBatch.mock.calls[0][3].buildLookupKey(CHILD_A_UID)).toBe(`project.uid.${CHILD_A_UID}`);
    });

    it("marks a project the CLA Group list leaves out as taken from EasyCLA's own table, with the name only where the list has it", async () => {
      world({
        children: [CHILD_A, CHILD_B],
        groups: [{ cla_group_id: CLA_GROUP_ID, cla_group_name: 'Child B CLA', project_list: [{ project_sfid: CHILD_B_SFID }] }],
        filed: [
          { cla_group_id: OTHER_CLA_GROUP_ID, project_sfid_list: [CHILD_A_SFID] },
          { cla_group_id: CLA_GROUP_ID, project_sfid_list: [CHILD_B_SFID] },
        ],
      });

      const { rows } = await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID);

      expect(rows.map((row) => [row.name, row.state, row.claGroupName])).toEqual([
        ['Synthetic Project', 'children-covered', null],
        ['Child A', 'taken', null],
        ['Child B', 'taken', 'Child B CLA'],
      ]);
    });

    it("offers no Project Group level when only EasyCLA's own table has a CLA Group under the project", async () => {
      world({ children: [CHILD_A, CHILD_B], filed: [{ cla_group_id: OTHER_CLA_GROUP_ID, project_sfid_list: [CHILD_A_SFID] }] });

      const { rows } = await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID);

      expect(rows.map((row) => [row.name, row.state])).toEqual([
        ['Synthetic Project', 'children-covered'],
        ['Child A', 'taken'],
        ['Child B', 'free'],
      ]);
    });

    it('keeps the project itself selectable below the top when a project under it has a CLA Group', async () => {
      world({
        projects: [project({ parent_uid: PARENT_UID }), PARENT],
        children: [CHILD_A],
        groups: [{ cla_group_id: CLA_GROUP_ID, cla_group_name: 'Child A CLA', project_list: [{ project_sfid: CHILD_A_SFID }] }],
      });

      const { rows } = await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID);

      expect(rows.map((row) => [row.name, row.state])).toEqual([
        ['Synthetic Project', 'free'],
        ['Child A', 'taken'],
      ]);
    });

    it('keeps the project itself selectable while only its own CLA Group exists, and blocks the wizard when nothing is free', async () => {
      world({ groups: [{ cla_group_id: CLA_GROUP_ID, cla_group_name: 'Own CLA', project_list: [{ project_sfid: PROJECT_SFID }] }] });

      const { rows, blocked } = await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID);

      expect(rows).toEqual([expect.objectContaining({ state: 'taken', claGroupName: 'Own CLA' })]);
      expect(blocked).toBe('project-in-cla-group');
    });

    it.each([
      ['no parent', project({ parent_uid: '' }), true],
      ['the hidden root as parent', project({ parent_uid: ROOT_UID }), true],
      ['The Linux Foundation as parent', project({ parent_uid: TLF_UID }), true],
      ['another project as parent', project({ parent_uid: PARENT_UID }), false],
    ])('reads a project with %s as top level: %s', async (_label, own, topLevel) => {
      world({ projects: [own, PARENT] });

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).resolves.toMatchObject({ topLevel });
    });

    it("finds a sub-project's entity on its legal parent, not in its own entity name", async () => {
      const legal = project({
        uid: LEGAL_UID,
        name: 'Synthetic Foundation',
        legal_entity_type: 'Incorporated Entity',
        legal_entity_name: 'Synthetic Foundation, Inc.',
      });
      world({ projects: [project({ legal_entity_type: 'Subproject', legal_entity_name: 'Synthetic Project', legal_parent_uid: LEGAL_UID }), legal] });

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).resolves.toMatchObject({
        entity: { status: 'ok', name: 'Synthetic Foundation, Inc.' },
      });
    });

    it.each([
      ['a legal entity without a formal name', project({ legal_entity_name: '' }), { status: 'missing-name', legalProjectName: 'Synthetic Project' }],
      ['a legal parent the caller cannot see', project({ legal_entity_type: 'Subproject', legal_parent_uid: LEGAL_UID }), { status: 'not-found' }],
      ['no legal entity at all', project({ legal_entity_type: 'Internal Allocation' }), { status: 'not-found' }],
    ])('answers the wizard with %s instead of failing', async (_label, own, entity) => {
      world({ projects: [own] });

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).resolves.toMatchObject({ entity });
    });

    it('offers no row for a project below the top whose parent EasyCLA does not know', async () => {
      world({ projects: [project({ parent_uid: PARENT_UID }), PARENT], sfids: { [PARENT_UID]: '' } });

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).resolves.toMatchObject({
        topLevel: false,
        rows: [expect.objectContaining({ state: 'unavailable' })],
        blocked: 'no-active-projects',
      });
    });

    it('answers unavailable, not "no legal entity", when a legal parent could not be read', async () => {
      const own = project({ legal_entity_type: 'Subproject', legal_parent_uid: LEGAL_UID });
      world({ projects: [own] });
      getProjectById.mockImplementation(async (_req: Request, uid: string) => {
        if (uid === LEGAL_UID) throw Object.assign(new Error('gateway timeout'), { statusCode: 504 });
        return own;
      });

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).rejects.toMatchObject({
        statusCode: 502,
        code: PROJECT_CLA_ERROR_CODES.unavailable,
      });
    });

    it('reads the templates as the impersonated user while impersonating', async () => {
      isImpersonating.mockReturnValue(true);

      await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID);

      expect(gatewayFetch).toHaveBeenCalledWith(expect.anything(), `${BASE}/v4/template`, expect.objectContaining({ bearerToken: 'v2-token' }));
    });

    it.each([
      ['EasyCLA does not answer the template list', { upstream: (url: string) => (url.endsWith('/v4/template') ? upstreamError(500) : undefined) }],
      [
        'EasyCLA answers the template list with its own error text',
        { upstream: (url: string) => (url.endsWith('/v4/template') ? upstreamError(400, 'RequestError: send request failed') : undefined) },
      ],
      ['the template list is not a list', { upstream: (url: string) => (url.endsWith('/v4/template') ? { list: [] } : undefined) }],
    ])('answers unavailable when %s', async (_label, options) => {
      world(options);

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).rejects.toMatchObject({
        statusCode: 502,
        code: PROJECT_CLA_ERROR_CODES.unavailable,
      });
    });

    it("answers unavailable, without EasyCLA's text, when EasyCLA refuses the CLA Group list because its own lookup failed", async () => {
      listClaGroupSummaries.mockRejectedValue(
        new MicroserviceError('list refused', 400, PROJECT_CLA_ERROR_CODES.rejected, { clientMessage: 'Failed to get salesforce project: RequestError' })
      );

      const failure = await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID).catch((error: unknown) => error);

      expect(failure).toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable, clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable });
    });

    it.each([
      ['cannot be read', upstreamError(503)],
      ['is refused by EasyCLA', upstreamError(400, 'Failed to get salesforce project: RequestError')],
      ['is malformed', { list: [{ cla_groups: 'none' }] }],
    ])("answers unavailable, never a free project, when EasyCLA's own table %s", async (_label, answer) => {
      world({ children: [CHILD_A], upstream: (url) => (url === MAPPING_URL ? answer : undefined) });

      const failure = await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID).catch((error: unknown) => error);

      expect(failure).toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable, clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable });
    });

    it('answers unavailable when the children cannot be read', async () => {
      proxyRequest.mockRejectedValue(new Error('query service down'));

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).rejects.toMatchObject({
        statusCode: 502,
        code: PROJECT_CLA_ERROR_CODES.unavailable,
      });
    });
  });

  describe('a Salesforce id lookup without an answer', () => {
    it.each([
      ['a project under it', { children: [CHILD_A, CHILD_C], noAnswer: [CHILD_C_UID] }],
      ['the parent', { projects: [project({ parent_uid: PARENT_UID }), PARENT], sfids: { [PARENT_UID]: '' }, noAnswer: [PARENT_UID] }],
    ])('fails the wizard for %s instead of calling a valid project unavailable', async (_label, options) => {
      world(options);

      await expect(service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID)).rejects.toMatchObject({
        statusCode: 502,
        code: PROJECT_CLA_ERROR_CODES.unavailable,
      });
    });

    it('fails create as unavailable, not as a refusal of the picked projects', async () => {
      world({ children: [CHILD_C], noAnswer: [CHILD_C_UID] });

      await expect(service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, { ...INPUT, projectUids: [CHILD_C_UID] })).rejects.toMatchObject({
        statusCode: 502,
        code: PROJECT_CLA_ERROR_CODES.unavailable,
      });
      expect(createCall()).toBeUndefined();
    });

    it('treats an answer that is not a Salesforce id as no id', async () => {
      world({ children: [CHILD_A], sfids: { [CHILD_A_UID]: 'not-an-id' } });

      const { rows } = await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID);

      expect(rows[1]).toMatchObject({ name: 'Child A', state: 'unavailable' });
    });

    it('reads a fresh CLA Group list, so a project taken a moment ago shows as taken', async () => {
      await service.getWizardContext(req(), PROJECT_UID, PROJECT_SFID);

      expect(listClaGroupSummaries).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, true);
      expect(gatewayFetch).toHaveBeenCalledWith(expect.anything(), MAPPING_URL, expect.objectContaining({ bypassCache: true }));
    });
  });

  describe('the contact email', () => {
    const everyLogCall = (): string => JSON.stringify([info, warning, debug, logError].flatMap((log) => log.mock.calls.map((call) => call.slice(1))));

    it.each([
      ['a preview', () => service.getTemplatePreview(req(), PROJECT_UID, PROJECT_SFID, 'icla', { templateId: TEMPLATE_ID, contactEmail: 'cla@example.org' })],
      ['a create', () => service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, INPUT)],
      [
        'a create with a missing document',
        async () => {
          world({ upstream: (url) => (url === `${BASE}/v4/cla-group` ? { cla_group_id: CLA_GROUP_ID } : undefined) });
          return service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, INPUT);
        },
      ],
      [
        'a preview EasyCLA refuses',
        async () => {
          gatewayFetchBinary.mockRejectedValue(upstreamError(400, 'bad request: template field value of variable CONTACT_EMAIL cannot be empty'));
          return service
            .getTemplatePreview(req(), PROJECT_UID, PROJECT_SFID, 'icla', { templateId: TEMPLATE_ID, contactEmail: 'cla@example.org' })
            .catch(() => null);
        },
      ],
      [
        'a create EasyCLA refuses',
        async () => {
          world({ upstream: (url) => (url === `${BASE}/v4/cla-group` ? upstreamError(500) : undefined) });
          return service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, INPUT).catch(() => null);
        },
      ],
    ])('is never logged for %s', async (_label, run) => {
      await run();

      expect(everyLogCall()).not.toContain('cla@example.org');
    });
  });

  describe('checkName', () => {
    it('asks EasyCLA for the name and answers available', async () => {
      await expect(service.checkName(req(), PROJECT_SFID, 'Synthetic CLA')).resolves.toEqual({ status: 'available', message: null });

      const [, url, options] = gatewayFetch.mock.calls[0];
      expect(url).toBe(`${BASE}/v4/cla-group/validate`);
      expect(options).toMatchObject({ method: 'POST', body: { cla_group_name: 'Synthetic CLA' } });
    });

    it("answers taken with EasyCLA's message", async () => {
      world({ upstream: () => ({ valid: false, validation_errors: ['CLA Group with name Synthetic CLA already exist'] }) });

      await expect(service.checkName(req(), PROJECT_SFID, 'Synthetic CLA')).resolves.toEqual({
        status: 'taken',
        message: 'CLA Group with name Synthetic CLA already exist',
      });
    });

    it("answers unavailable, without EasyCLA's text, when EasyCLA could not look the name up", async () => {
      world({ upstream: () => ({ valid: false, validation_errors: ['unable to query project service - error: RequestError: send request failed'] }) });

      const failure = await service.checkName(req(), PROJECT_SFID, 'Synthetic CLA').catch((error: unknown) => error);

      expect(failure).toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable, clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable });
      expect(JSON.stringify(failure)).not.toContain('RequestError');
    });

    it("answers an invalid name, without EasyCLA's text, when EasyCLA's own pattern refuses it", async () => {
      world({ upstream: () => upstreamError(422, 'cla_group_name in body should match pattern') });

      const failure = await service.checkName(req(), PROJECT_SFID, 'A.').catch((error: unknown) => error);

      expect(failure).toMatchObject({ statusCode: 400 });
      expect(JSON.stringify(failure)).not.toContain('should match');
    });

    it.each([
      ['an answer without a verdict', {}, 502],
      ['an empty answer', null, 502],
    ])('answers unavailable for %s rather than calling the name taken', async (_label, answer, statusCode) => {
      gatewayFetch.mockResolvedValue(answer);

      await expect(service.checkName(req(), PROJECT_SFID, 'Synthetic CLA')).rejects.toMatchObject({ statusCode, code: PROJECT_CLA_ERROR_CODES.unavailable });
    });
  });

  describe('getTemplatePreview', () => {
    it('sends the template with names resolved on the server and answers the PDF', async () => {
      const request = { templateId: TEMPLATE_ID, contactEmail: 'cla@example.org', projectName: 'Forged', entityName: 'Forged Inc.' };

      await expect(service.getTemplatePreview(req(), PROJECT_UID, PROJECT_SFID, 'ccla', request)).resolves.toBe(PDF);

      const [, url, options] = gatewayFetchBinary.mock.calls[0];
      expect(url).toBe(`${BASE}/v4/template/preview?template_for=ccla`);
      expect(options).toMatchObject({ method: 'POST', body: { TemplateID: TEMPLATE_ID, MetaFields: FILLED_FIELDS } });
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it.each([
      ['a project with no legal entity name', { projects: [project({ legal_entity_name: '' })] }, TEMPLATE_ID, PROJECT_CLA_WIZARD_ERRORS.entityMissing],
      ['a template the wizard does not offer', {}, '00000000-0000-4000-8000-0000000000a2', PROJECT_CLA_WIZARD_ERRORS.templateUnavailable],
    ])('refuses %s without asking for a document', async (_label, options, templateId, clientMessage) => {
      world(options);

      await expect(service.getTemplatePreview(req(), PROJECT_UID, PROJECT_SFID, 'icla', { templateId, contactEmail: 'cla@example.org' })).rejects.toMatchObject(
        {
          statusCode: 409,
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage,
        }
      );
      expect(gatewayFetchBinary).not.toHaveBeenCalled();
    });

    it("answers unavailable with the preview message, not EasyCLA's text, when EasyCLA cannot generate the document", async () => {
      gatewayFetchBinary.mockRejectedValue(upstreamError(400, 'bad request: required fields for template were not found'));

      await expect(
        service.getTemplatePreview(req(), PROJECT_UID, PROJECT_SFID, 'icla', { templateId: TEMPLATE_ID, contactEmail: 'cla@example.org' })
      ).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable, clientMessage: PROJECT_CLA_WIZARD_ERRORS.previewFailed });
    });

    it('answers unavailable for an answer that is not a PDF', async () => {
      gatewayFetchBinary.mockResolvedValue(Buffer.from('<html>error</html>'));

      await expect(
        service.getTemplatePreview(req(), PROJECT_UID, PROJECT_SFID, 'icla', { templateId: TEMPLATE_ID, contactEmail: 'cla@example.org' })
      ).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
    });
  });

  describe('createClaGroup', () => {
    it("sends PCC's payload with the user's own token and answers the new CLA Group", async () => {
      await expect(service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, INPUT)).resolves.toEqual({ claGroupId: CLA_GROUP_ID, missingDocuments: [] });

      expect(createCall()?.options).toMatchObject({
        method: 'POST',
        body: {
          cla_group_name: 'Synthetic CLA',
          icla_enabled: true,
          ccla_enabled: true,
          ccla_requires_icla: false,
          foundation_sfid: PROJECT_SFID,
          project_sfid_list: [PROJECT_SFID],
          template_fields: { TemplateID: TEMPLATE_ID, MetaFields: FILLED_FIELDS },
        },
      });
      expect(createCall()?.options.body).not.toHaveProperty('cla_group_description');
      expect(createCall()?.options.bearerToken).toBeUndefined();
      expect(gatewayFetch.mock.calls.filter(([, url]) => url === `${BASE}/v4/cla-group`)).toHaveLength(1);
    });

    it('sends a description when there is one', async () => {
      await service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, { ...INPUT, description: 'For Synthetic projects' });

      expect(createCall()?.options.body).toMatchObject({ cla_group_description: 'For Synthetic projects' });
    });

    it.each([
      ['the project and a project under it, at the top', { children: [CHILD_A] }, [PROJECT_UID, CHILD_A_UID], PROJECT_SFID, [PROJECT_SFID, CHILD_A_SFID]],
      ['a project under it', { children: [CHILD_A, CHILD_B] }, [CHILD_B_UID], PROJECT_SFID, [CHILD_B_SFID]],
      ['the project itself, below the top', { projects: [project({ parent_uid: PARENT_UID }), PARENT] }, [PROJECT_UID], PARENT_SFID, [PROJECT_SFID]],
      [
        'a project under it, below the top',
        { projects: [project({ parent_uid: PARENT_UID }), PARENT], children: [CHILD_A] },
        [CHILD_A_UID],
        PROJECT_SFID,
        [CHILD_A_SFID],
      ],
    ])('files %s under the right project', async (_label, options, projectUids, foundationSfid, projectSfids) => {
      world(options);

      await service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, { ...INPUT, projectUids });

      expect(createCall()?.options.body).toMatchObject({ foundation_sfid: foundationSfid, project_sfid_list: projectSfids });
    });

    it("sends the same projects and parent for a child's CLA Group from the child's page and from its parent's page", async () => {
      // From the parent's page: the parent is top level and the child is ticked.
      world({ projects: [project({ uid: PARENT_UID, name: 'Synthetic Parent' })], children: [project({ uid: PROJECT_UID, parent_uid: PARENT_UID })] });
      resolveV1MappingBatch.mockResolvedValue({ resolved: new Map([[PROJECT_UID, PROJECT_SFID]]), confirmedUnresolved: new Set() });
      await service.createClaGroup(req(), PARENT_UID, PARENT_SFID, { ...INPUT, projectUids: [PROJECT_UID] });
      const fromParentPage = createCall()?.options.body;

      // From the child's own page: the child ticks itself.
      vi.clearAllMocks();
      canCreateClaGroups.mockResolvedValue(true);
      resolveRootProjectUid.mockResolvedValue(ROOT_UID);
      world({ projects: [project({ parent_uid: PARENT_UID }), PARENT] });
      await service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, INPUT);
      const fromChildPage = createCall()?.options.body;

      expect(fromParentPage).toMatchObject({ foundation_sfid: PARENT_SFID, project_sfid_list: [PROJECT_SFID] });
      expect(fromChildPage).toMatchObject({ foundation_sfid: PARENT_SFID, project_sfid_list: [PROJECT_SFID] });
    });

    it.each([
      ['two sibling projects', { children: [CHILD_A, CHILD_B] }, [CHILD_A_UID, CHILD_B_UID]],
      [
        'the project and a project under it, below the top',
        { projects: [project({ parent_uid: PARENT_UID }), PARENT], children: [CHILD_A] },
        [PROJECT_UID, CHILD_A_UID],
      ],
      [
        'the project itself while a project under it has a CLA Group',
        { children: [CHILD_A], groups: [{ cla_group_id: CLA_GROUP_ID, cla_group_name: 'Child A CLA', project_list: [{ project_sfid: CHILD_A_SFID }] }] },
        [PROJECT_UID],
      ],
      ['a project that is not on this page', {}, ['00000000-0000-4000-8000-0000000000ff']],
      ['a project EasyCLA does not know', { children: [CHILD_C] }, [CHILD_C_UID]],
      [
        'the project below the top when its parent has no Salesforce id',
        { projects: [project({ parent_uid: PARENT_UID }), PARENT], sfids: { [PARENT_UID]: '' } },
        [PROJECT_UID],
      ],
    ])('refuses %s without asking EasyCLA', async (_label, options, projectUids) => {
      world(options);

      await expect(service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, { ...INPUT, projectUids })).rejects.toMatchObject({
        statusCode: 409,
        code: PROJECT_CLA_ERROR_CODES.rejected,
        clientMessage: PROJECT_CLA_WIZARD_ERRORS.selectionInvalid,
      });
      expect(createCall()).toBeUndefined();
    });

    it('answers "project taken" for a picked project that only EasyCLA\'s own table has, without asking EasyCLA', async () => {
      world({ children: [CHILD_A], filed: [{ cla_group_id: OTHER_CLA_GROUP_ID, project_sfid_list: [CHILD_A_SFID] }] });

      await expect(service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, { ...INPUT, projectUids: [CHILD_A_UID] })).rejects.toMatchObject({
        statusCode: 409,
        code: PROJECT_CLA_ERROR_CODES.claGroupProjectTaken,
        clientMessage: PROJECT_CLA_WIZARD_ERRORS.projectTaken,
      });
      expect(createCall()).toBeUndefined();
    });

    it("refuses a Project Group level CLA Group over a project that only EasyCLA's own table has, without asking EasyCLA", async () => {
      world({ children: [CHILD_A, CHILD_B], filed: [{ cla_group_id: OTHER_CLA_GROUP_ID, project_sfid_list: [CHILD_A_SFID] }] });

      await expect(service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, INPUT)).rejects.toMatchObject({
        statusCode: 409,
        code: PROJECT_CLA_ERROR_CODES.rejected,
        clientMessage: PROJECT_CLA_WIZARD_ERRORS.selectionInvalid,
      });
      expect(createCall()).toBeUndefined();
    });

    it('answers "project taken" for a picked project that is in a CLA Group by now, without asking EasyCLA', async () => {
      world({
        children: [CHILD_A],
        groups: [{ cla_group_id: CLA_GROUP_ID, cla_group_name: 'Child A CLA', project_list: [{ project_sfid: CHILD_A_SFID }] }],
      });

      await expect(service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, { ...INPUT, projectUids: [CHILD_A_UID] })).rejects.toMatchObject({
        statusCode: 409,
        code: PROJECT_CLA_ERROR_CODES.claGroupProjectTaken,
        clientMessage: PROJECT_CLA_WIZARD_ERRORS.projectTaken,
      });
      expect(createCall()).toBeUndefined();
    });

    it.each([
      ['a project with no legal entity name', { projects: [project({ legal_entity_name: '' })] }, TEMPLATE_ID, PROJECT_CLA_WIZARD_ERRORS.entityMissing],
      ['a template the wizard does not offer', {}, '00000000-0000-4000-8000-0000000000a2', PROJECT_CLA_WIZARD_ERRORS.templateUnavailable],
    ])('refuses %s without asking EasyCLA', async (_label, options, templateId, clientMessage) => {
      world(options);

      await expect(service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, { ...INPUT, templateId })).rejects.toMatchObject({
        statusCode: 409,
        clientMessage,
      });
      expect(createCall()).toBeUndefined();
    });

    it('answers unavailable with "check the list" when EasyCLA answers without a CLA Group id', async () => {
      world({ upstream: (url) => (url === `${BASE}/v4/cla-group` ? {} : undefined) });

      await expect(service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, INPUT)).rejects.toMatchObject({
        statusCode: 502,
        code: PROJECT_CLA_ERROR_CODES.unavailable,
        clientMessage: PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed,
      });
    });

    it('reports a document EasyCLA did not generate, and logs it', async () => {
      world({ upstream: (url) => (url === `${BASE}/v4/cla-group` ? { ...CREATED, ccla_pdf_url: '' } : undefined) });

      await expect(service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, INPUT)).resolves.toEqual({ claGroupId: CLA_GROUP_ID, missingDocuments: ['ccla'] });
      expect(warning).toHaveBeenCalledWith(expect.anything(), 'create_project_cla_group', expect.any(String), {
        cla_group_id: CLA_GROUP_ID,
        missing: ['ccla'],
      });
    });

    it('maps what EasyCLA answers through toClaGroupCreateError', async () => {
      world({
        upstream: (url) => (url === `${BASE}/v4/cla-group` ? upstreamError(400, "bad request: cla_group with name 'Synthetic CLA' already exists") : undefined),
      });

      await expect(service.createClaGroup(req(), PROJECT_UID, PROJECT_SFID, INPUT)).rejects.toMatchObject({
        statusCode: 409,
        code: PROJECT_CLA_ERROR_CODES.claGroupNameTaken,
      });
    });
  });

  describe('the edit actions of a CLA Group (#6717)', () => {
    const CHILD_C_SFID = 'a0900000000ChdCAAA';
    const OLD_CHILD_SFID = 'a0900000000OldAAAA';
    const GROUP_URL = `${BASE}/v4/cla-group/${CLA_GROUP_ID}`;
    const TEMPLATE_URL = `${BASE}/v4/clagroup/${CLA_GROUP_ID}/template`;
    const GROUP: EasyClaGroupSummary = {
      cla_group_id: CLA_GROUP_ID,
      cla_group_name: 'Synthetic CLA',
      template_id: TEMPLATE_ID,
      foundation_sfid: PROJECT_SFID,
      project_list: [
        { project_sfid: CHILD_A_SFID, project_name: 'Child A', repositories_count: 3 },
        { project_sfid: OLD_CHILD_SFID, project_name: 'Old Child', repositories_count: 0 },
      ],
    };
    const OTHER_GROUP: EasyClaGroupSummary = {
      cla_group_id: OTHER_CLA_GROUP_ID,
      cla_group_name: 'Other CLA',
      foundation_sfid: PROJECT_SFID,
      project_list: [{ project_sfid: CHILD_B_SFID }],
    };

    /**
     * Child A is enrolled here, Child B is in another CLA Group and Child C is free. Old Child is enrolled too, but is no longer one of the
     * page's Active projects. EasyCLA accepts every edit unless `refusal` says otherwise.
     */
    function editWorld(refusal?: Error): void {
      world({
        children: [CHILD_A, CHILD_B, CHILD_C],
        groups: [GROUP, OTHER_GROUP],
        sfids: { [CHILD_C_UID]: CHILD_C_SFID },
        upstream: (url) => (url.startsWith(GROUP_URL) || url === TEMPLATE_URL ? (refusal ?? null) : undefined),
      });
    }

    function callTo(url: string): { method?: string; body?: unknown; acceptEmptyBody?: boolean } | undefined {
      return gatewayFetch.mock.calls.find(([, called]) => called === url)?.[2];
    }

    beforeEach(() => editWorld());

    it.each([
      ['a new name', 'claGroupUpdate', () => service.updateClaGroup(req(), PROJECT_SFID, CLA_GROUP_ID, { name: 'Renamed', description: '' })],
      ['the projects list', 'enrollProjectsUpdate', () => service.getClaGroupProjects(req(), PROJECT_UID, PROJECT_SFID, GROUP)],
      ['an enroll', 'enrollProjectsUpdate', () => service.setClaGroupProjectEnrolled(req(), PROJECT_UID, PROJECT_SFID, GROUP, CHILD_C_UID, true)],
      ['an unenroll', 'unenrollProjectsUpdate', () => service.setClaGroupProjectEnrolled(req(), PROJECT_UID, PROJECT_SFID, GROUP, CHILD_A_UID, false)],
      ['a template change', 'claGroupTemplateCreate', () => service.updateClaGroupTemplate(req(), PROJECT_UID, PROJECT_SFID, GROUP, 'cla@example.org')],
    ])('refuses %s without asking EasyCLA when ACS does not allow it', async (_label, key, run) => {
      hasEditPermission.mockResolvedValue(false);

      await expect(run()).rejects.toMatchObject({
        statusCode: 403,
        code: PROJECT_CLA_ERROR_CODES.forbidden,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.forbidden,
      });
      expect(hasEditPermission).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, key);
      expect(getProjectById).not.toHaveBeenCalled();
      expect(gatewayFetch).not.toHaveBeenCalled();
    });

    describe('updateClaGroup', () => {
      it('sends the name and the description', async () => {
        await service.updateClaGroup(req(), PROJECT_SFID, CLA_GROUP_ID, { name: 'Renamed', description: 'New text' });

        expect(callTo(GROUP_URL)).toMatchObject({ method: 'PUT', body: { cla_group_name: 'Renamed', cla_group_description: 'New text' } });
      });

      it('leaves an empty description out, because EasyCLA cannot clear one', async () => {
        await service.updateClaGroup(req(), PROJECT_SFID, CLA_GROUP_ID, { name: 'Renamed', description: '' });

        expect(callTo(GROUP_URL)?.body).toEqual({ cla_group_name: 'Renamed' });
      });

      it('answers that the name exists when EasyCLA finds another CLA Group with it', async () => {
        editWorld(upstreamError(409, 'cla group name conflict: Renamed'));

        await expect(service.updateClaGroup(req(), PROJECT_SFID, CLA_GROUP_ID, { name: 'Renamed', description: '' })).rejects.toMatchObject({
          statusCode: 409,
          code: PROJECT_CLA_ERROR_CODES.claGroupNameTaken,
          clientMessage: PROJECT_CLA_EDIT_COPY.nameTaken,
        });
      });

      it('never relays the text of another refusal', async () => {
        editWorld(upstreamError(400, 'no new values passed for a0900000000TestAAA, nothing to change, aborting.'));

        await expect(service.updateClaGroup(req(), PROJECT_SFID, CLA_GROUP_ID, { name: 'Renamed', description: '' })).rejects.toMatchObject({
          statusCode: 400,
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage: PROJECT_CLA_EDIT_COPY.updateFailed,
        });
      });
    });

    describe('getClaGroupProjects', () => {
      it('lists the Active projects of the page: enrolled here with its repositories, taken by another CLA Group, or free', async () => {
        await expect(service.getClaGroupProjects(req(), PROJECT_UID, PROJECT_SFID, GROUP)).resolves.toEqual({
          claGroupId: CLA_GROUP_ID,
          editable: true,
          rows: [
            { projectUid: CHILD_A_UID, name: 'Child A', state: 'enrolled', claGroupName: null, repositoriesCount: 3 },
            { projectUid: CHILD_B_UID, name: 'Child B', state: 'taken', claGroupName: 'Other CLA', repositoriesCount: null },
            { projectUid: CHILD_C_UID, name: 'Child C', state: 'free', claGroupName: null, repositoriesCount: null },
            // Enrolled, but not one of the page's Active projects: it stays on the list, locked.
            { projectUid: OLD_CHILD_SFID, name: 'Old Child', state: 'locked', claGroupName: null, repositoriesCount: 0 },
          ],
        });
      });

      it('marks a project EasyCLA cannot match as unavailable', async () => {
        world({ children: [CHILD_C], groups: [GROUP] });

        const { rows } = await service.getClaGroupProjects(req(), PROJECT_UID, PROJECT_SFID, GROUP);

        expect(rows).toContainEqual({ projectUid: CHILD_C_UID, name: 'Child C', state: 'unavailable', claGroupName: null, repositoriesCount: null });
      });

      it('opens the list to someone who may unenroll but not enroll', async () => {
        hasEditPermission.mockImplementation(async (_req: unknown, _sfid: string, key: string) => key === 'unenrollProjectsUpdate');

        await expect(service.getClaGroupProjects(req(), PROJECT_UID, PROJECT_SFID, GROUP)).resolves.toMatchObject({ editable: true });
      });

      it.each([
        ['on the page of a project the CLA Group is not filed under', { ...GROUP, foundation_sfid: PARENT_SFID }],
        ["for a CLA Group that holds the page's project itself", { ...GROUP, project_list: [{ project_sfid: PROJECT_SFID }] }],
      ])('is not editable %s, and reads no project', async (_label, group) => {
        await expect(service.getClaGroupProjects(req(), PROJECT_UID, PROJECT_SFID, group)).resolves.toEqual({
          claGroupId: CLA_GROUP_ID,
          editable: false,
          rows: [],
        });
        expect(getProjectById).not.toHaveBeenCalled();
      });
    });

    describe('setClaGroupProjectEnrolled', () => {
      it('enrolls a free project by its Salesforce id', async () => {
        await service.setClaGroupProjectEnrolled(req(), PROJECT_UID, PROJECT_SFID, GROUP, CHILD_C_UID, true);

        expect(callTo(`${GROUP_URL}/enroll-projects`)).toMatchObject({ method: 'PUT', body: [CHILD_C_SFID], acceptEmptyBody: true });
      });

      it('unenrolls an enrolled project by its Salesforce id', async () => {
        await service.setClaGroupProjectEnrolled(req(), PROJECT_UID, PROJECT_SFID, GROUP, CHILD_A_UID, false);

        expect(callTo(`${GROUP_URL}/unenroll-projects`)).toMatchObject({ method: 'PUT', body: [CHILD_A_SFID], acceptEmptyBody: true });
      });

      it('refuses to enroll a project another CLA Group took in the meantime, without asking EasyCLA to', async () => {
        await expect(service.setClaGroupProjectEnrolled(req(), PROJECT_UID, PROJECT_SFID, GROUP, CHILD_B_UID, true)).rejects.toMatchObject({
          statusCode: 409,
          code: PROJECT_CLA_ERROR_CODES.claGroupProjectTaken,
          clientMessage: PROJECT_CLA_WIZARD_ERRORS.projectTaken,
        });
        expect(callTo(`${GROUP_URL}/enroll-projects`)).toBeUndefined();
      });

      it.each([
        ['enroll a project that is already enrolled', CHILD_A_UID, true, PROJECT_CLA_EDIT_COPY.enrollFailed],
        ['unenroll a project that is not enrolled', CHILD_C_UID, false, PROJECT_CLA_EDIT_COPY.unenrollFailed],
        ['enroll a project that is not on the page', PARENT_UID, true, PROJECT_CLA_EDIT_COPY.enrollFailed],
        ["unenroll an enrolled project that is not one of the page's Active projects", OLD_CHILD_SFID, false, PROJECT_CLA_EDIT_COPY.unenrollFailed],
      ])('refuses to %s', async (_label, uid, enroll, clientMessage) => {
        await expect(service.setClaGroupProjectEnrolled(req(), PROJECT_UID, PROJECT_SFID, GROUP, uid, enroll)).rejects.toMatchObject({
          statusCode: 409,
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage,
        });
        expect(gatewayFetch.mock.calls.some(([, url]) => String(url).includes('enroll-projects'))).toBe(false);
      });

      it('keeps the last project of a CLA Group, as PCC does', async () => {
        const single = { ...GROUP, project_list: [{ project_sfid: CHILD_A_SFID }] };
        world({ children: [CHILD_A], groups: [single] });

        await expect(service.setClaGroupProjectEnrolled(req(), PROJECT_UID, PROJECT_SFID, single, CHILD_A_UID, false)).rejects.toMatchObject({
          statusCode: 409,
          clientMessage: PROJECT_CLA_EDIT_COPY.lastProject,
        });
        expect(callTo(`${GROUP_URL}/unenroll-projects`)).toBeUndefined();
      });

      it('answers the same when EasyCLA itself keeps the last project', async () => {
        editWorld(
          upstreamError(
            400,
            'validation failure - must have at least one project enrolled in the CLA group under parent: Synthetic with ID: a0900000000TestAAA'
          )
        );

        await expect(service.setClaGroupProjectEnrolled(req(), PROJECT_UID, PROJECT_SFID, GROUP, CHILD_A_UID, false)).rejects.toMatchObject({
          statusCode: 409,
          clientMessage: PROJECT_CLA_EDIT_COPY.lastProject,
        });
      });

      it('never relays the text of another refusal, which can print project ids', async () => {
        editWorld(upstreamError(400, 'bad request: invalid project_sfid: a0900000000ChdCAAA. One or more provided projects are not under the parent'));

        await expect(service.setClaGroupProjectEnrolled(req(), PROJECT_UID, PROJECT_SFID, GROUP, CHILD_C_UID, true)).rejects.toMatchObject({
          statusCode: 400,
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage: PROJECT_CLA_EDIT_COPY.enrollFailed,
        });
      });
    });

    describe('updateClaGroupTemplate', () => {
      it("sends the CLA Group's own template, filled with the project, its legal entity and the new contact e-mail", async () => {
        await service.updateClaGroupTemplate(req(), PROJECT_UID, PROJECT_SFID, GROUP, 'cla@example.org');

        expect(callTo(TEMPLATE_URL)).toMatchObject({ method: 'POST', body: { TemplateID: TEMPLATE_ID, MetaFields: FILLED_FIELDS } });
      });

      it.each([
        ['a custom template', { ...GROUP, template_id: '' }, PROJECT_CLA_TEMPLATE_COPY.customLocked],
        ['a template the lens cannot fill', { ...GROUP, template_id: '00000000-0000-4000-8000-0000000000a2' }, PROJECT_CLA_EDIT_COPY.templateFailed],
      ])('refuses %s without asking EasyCLA to change it', async (_label, group, clientMessage) => {
        await expect(service.updateClaGroupTemplate(req(), PROJECT_UID, PROJECT_SFID, group, 'cla@example.org')).rejects.toMatchObject({
          statusCode: 409,
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage,
        });
        expect(callTo(TEMPLATE_URL)).toBeUndefined();
      });

      it.each([
        ['no Corporate CLA document', { individualPDFURL: 'https://files.example.org/icla.pdf', corporatePDFURL: '' }],
        ['no document at all', null],
      ])('reports a failure when EasyCLA answers OK with %s', async (_label, pdfs) => {
        const group = { ...GROUP, ccla_enabled: true, icla_enabled: true };
        world({
          children: [CHILD_A, CHILD_B, CHILD_C],
          groups: [group, OTHER_GROUP],
          sfids: { [CHILD_C_UID]: CHILD_C_SFID },
          upstream: (url) => (url === TEMPLATE_URL ? pdfs : undefined),
        });

        await expect(service.updateClaGroupTemplate(req(), PROJECT_UID, PROJECT_SFID, group, 'cla@example.org')).rejects.toMatchObject({
          statusCode: 502,
          code: PROJECT_CLA_ERROR_CODES.unavailable,
          clientMessage: PROJECT_CLA_EDIT_COPY.templateDocumentMissing,
        });
      });

      it('accepts an answer that holds a document for each CLA type the CLA Group has', async () => {
        const group = { ...GROUP, ccla_enabled: true, icla_enabled: false };
        world({
          children: [CHILD_A, CHILD_B, CHILD_C],
          groups: [group, OTHER_GROUP],
          sfids: { [CHILD_C_UID]: CHILD_C_SFID },
          upstream: (url) => (url === TEMPLATE_URL ? { corporatePDFURL: 'https://files.example.org/ccla.pdf' } : undefined),
        });

        await expect(service.updateClaGroupTemplate(req(), PROJECT_UID, PROJECT_SFID, group, 'cla@example.org')).resolves.toBeUndefined();
      });

      it('answers its own message when EasyCLA cannot generate the documents', async () => {
        editWorld(upstreamError(400, 'unable to generate the PDF for a0900000000TestAAA'));

        await expect(service.updateClaGroupTemplate(req(), PROJECT_UID, PROJECT_SFID, GROUP, 'cla@example.org')).rejects.toMatchObject({
          code: PROJECT_CLA_ERROR_CODES.rejected,
          clientMessage: PROJECT_CLA_EDIT_COPY.templateFailed,
        });
      });
    });
  });

  describe('toClaGroupCreateError', () => {
    it.each([
      [
        'a name another CLA Group uses',
        upstreamError(400, "EasyCLA - 400 Bad Request - bad request: cla_group with name 'Synthetic CLA' already exists"),
        409,
        PROJECT_CLA_ERROR_CODES.claGroupNameTaken,
        PROJECT_CLA_WIZARD_ERRORS.nameTaken,
      ],
      [
        'a taken name that holds a line break',
        upstreamError(400, "bad request: cla_group with name 'Synthetic\nCLA' already exists"),
        409,
        PROJECT_CLA_ERROR_CODES.claGroupNameTaken,
        PROJECT_CLA_WIZARD_ERRORS.nameTaken,
      ],
      [
        'a name that itself says "already enrolled"',
        upstreamError(400, "bad request: cla_group with name 'already enrolled' already exists"),
        409,
        PROJECT_CLA_ERROR_CODES.claGroupNameTaken,
        PROJECT_CLA_WIZARD_ERRORS.nameTaken,
      ],
      [
        'a project enrolled in the meantime',
        upstreamError(
          400,
          'bad request: invalid project_sfid provided: [a0900000000ChdAAAA]. One or more of the provided projects are already enrolled in an existing cla_group'
        ),
        409,
        PROJECT_CLA_ERROR_CODES.claGroupProjectTaken,
        PROJECT_CLA_WIZARD_ERRORS.projectTaken,
      ],
      [
        'a project that already has a record',
        upstreamError(400, 'enroll validation error: cla_group project association already exist'),
        409,
        PROJECT_CLA_ERROR_CODES.claGroupProjectTaken,
        PROJECT_CLA_WIZARD_ERRORS.projectTaken,
      ],
      [
        'any other refusal, without its text',
        upstreamError(400, 'bad request: invalid project_sfid: tree a0900000000TestAAA. One or more provided projects are not under the parent'),
        400,
        PROJECT_CLA_ERROR_CODES.rejected,
        PROJECT_CLA_WIZARD_ERRORS.createFailed,
      ],
      ['a refusal by the gateway', upstreamError(403), 403, PROJECT_CLA_ERROR_CODES.forbidden, PROJECT_CLA_ERROR_MESSAGES.forbidden],
      [
        'a CLA Group EasyCLA created and then could not read back',
        upstreamError(400, 'EasyCLA - 400 Bad Request - problem loading newly created CLA Group - error: timeout'),
        502,
        PROJECT_CLA_ERROR_CODES.unavailable,
        PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed,
      ],
      ['an EasyCLA failure', upstreamError(500), 502, PROJECT_CLA_ERROR_CODES.unavailable, PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed],
      ['a timeout', upstreamError(504), 504, PROJECT_CLA_ERROR_CODES.unavailable, PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed],
    ])('maps %s', (_label, error, statusCode, code, clientMessage) => {
      const mapped = toClaGroupCreateError(error, 'create_project_cla_group') as MicroserviceError;

      expect(mapped).toMatchObject({ statusCode, code, clientMessage });
      expect(mapped.errorBody).toBeUndefined();
    });

    it('keeps the transport-failure mark of a lost answer', () => {
      const lost = new MicroserviceError('timeout', 504, PROJECT_CLA_ERROR_CODES.unavailable, { transportFailure: true });

      expect(toClaGroupCreateError(lost, 'create_project_cla_group')).toMatchObject({ statusCode: 504, transportFailure: true });
    });

    it('passes on an error that is not an upstream answer', () => {
      const error = new Error('boom');
      expect(toClaGroupCreateError(error, 'create_project_cla_group')).toBe(error);
    });
  });

  describe('missingClaDocuments', () => {
    it.each<[string, EasyClaGroupSummary, Pick<ProjectClaGroupCreate, 'iclaEnabled' | 'cclaEnabled'>, string[]]>([
      ['both documents', CREATED, { iclaEnabled: true, cclaEnabled: true }, []],
      ['no ICLA document', { ...CREATED, icla_pdf_url: undefined }, { iclaEnabled: true, cclaEnabled: true }, ['icla']],
      ['neither document', { cla_group_id: CLA_GROUP_ID }, { iclaEnabled: true, cclaEnabled: true }, ['ccla', 'icla']],
      ['no CCLA document for an ICLA-only CLA Group', { ...CREATED, ccla_pdf_url: '' }, { iclaEnabled: true, cclaEnabled: false }, []],
      ['an address that is not https', { ...CREATED, icla_pdf_url: 'http://files.example.org/icla.pdf' }, { iclaEnabled: true, cclaEnabled: false }, ['icla']],
    ])('for %s', (_label, created, input, expected) => {
      expect(missingClaDocuments(created, input)).toEqual(expected);
    });
  });
});
