// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

// Hoisted mocks — defined before any module is imported so vi.mock factories can reference them.
const { getFormationPeople, getMyFormations, getStatusBrief, updateFormationItem, updateFormationItemAssignment, updateFormationItemStatus } = vi.hoisted(
  () => ({
    getStatusBrief: vi.fn(),
    getMyFormations: vi.fn(),
    getFormationPeople: vi.fn(),
    updateFormationItem: vi.fn(),
    updateFormationItemAssignment: vi.fn(),
    updateFormationItemStatus: vi.fn(),
  })
);

// The `@lfx-one/shared/*` path alias isn't wired into the server-side vitest config.
vi.mock('@lfx-one/shared/constants', () => ({}));
vi.mock('@lfx-one/shared/interfaces', () => ({}));

// validation.helper.ts pulls in @lfx-one/shared/utils, which transitively drags in @angular/common
// (JIT-compilation failure under vitest's node environment) — mock it wholesale.
vi.mock('../helpers/validation.helper', () => ({
  validateUidParameter: vi.fn(() => true),
  validateItemKeyParameter: vi.fn(() => true),
}));

vi.mock('../services/formation-companies.service', () => ({ formationCompaniesService: { getCompanies: vi.fn() } }));
vi.mock('../services/formation-sources.service', () => ({ formationSourcesService: { getSources: vi.fn(), updateSources: vi.fn() } }));
vi.mock('../services/formation-status-brief.service', () => ({ formationStatusBriefService: { getStatusBrief } }));
vi.mock('../services/formation.service', () => ({
  formationService: { getFormationPeople, updateFormationItem, updateFormationItemAssignment, updateFormationItemStatus },
}));
vi.mock('../services/logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));
vi.mock('../services/my-formations.service', () => ({ myFormationsService: { getMyFormations } }));
vi.mock('../utils/auth-helper', () => ({ getUsernameFromAuth: vi.fn() }));

import {
  getFormationPeople as getFormationPeopleController,
  getFormationStatusBrief as getFormationStatusBriefController,
  getMyFormations as getMyFormationsController,
  updateFormationItem as updateFormationItemController,
  updateFormationItemAssignment as updateFormationItemAssignmentController,
  updateFormationItemStatus as updateFormationItemStatusController,
} from './formation.controller';

function buildReq(query: Record<string, unknown> = {}): any {
  return { query, path: '/api/formations', log: {} };
}

function buildWriteReq(ifMatch: string | undefined, body: unknown = {}): any {
  return {
    params: { projectUid: 'project-1', itemKey: 'item-1' },
    body,
    path: '/api/formations/project-1/items/item-1',
    header: (name: string) => (name === 'If-Match' ? (ifMatch ?? '') : ''),
  };
}

function buildRes(): any {
  return { json: vi.fn(), set: vi.fn() };
}

describe('formation.controller — getFormationPeople (#2724)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function buildPeopleReq(): any {
    return { params: { slug: 'cascade-data-alliance' }, path: '/api/projects/cascade-data-alliance/formation/people', log: {} };
  }

  it('forwards the slug to the service and returns its response as JSON', async () => {
    const response = { state: 'loaded', people: [{ key: 'sam.chen' }] };
    getFormationPeople.mockResolvedValue(response);
    const res = buildRes();

    await getFormationPeopleController(buildPeopleReq(), res, vi.fn());

    expect(getFormationPeople).toHaveBeenCalledWith(expect.anything(), 'cascade-data-alliance');
    expect(res.json).toHaveBeenCalledWith(response);
  });

  it('hands a service failure to next() rather than answering itself', async () => {
    const failure = new Error('boom');
    getFormationPeople.mockRejectedValue(failure);
    const res = buildRes();
    const next = vi.fn();

    await getFormationPeopleController(buildPeopleReq(), res, next);

    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('formation.controller — If-Match on the three write routes (GH-2576 Phase 2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateFormationItem.mockResolvedValue({ item: { uid: 'item-1', version: 2 }, etag: '2' });
    updateFormationItemAssignment.mockResolvedValue({ item: { uid: 'item-1', version: 2 }, etag: '2' });
    updateFormationItemStatus.mockResolvedValue({ item: { uid: 'item-1', version: 2 }, etag: '2' });
  });

  it.each([
    ['updateFormationItem', updateFormationItemController, updateFormationItem],
    ['updateFormationItemAssignment', updateFormationItemAssignmentController, updateFormationItemAssignment],
    ['updateFormationItemStatus', updateFormationItemStatusController, updateFormationItemStatus],
  ] as const)('%s rejects a missing If-Match header via next(), never calling the service', async (_name, controllerFn, serviceFn) => {
    const next = vi.fn();

    await controllerFn(buildWriteReq(undefined), buildRes(), next);

    expect(serviceFn).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'ServiceValidationError' }));
  });

  it.each([
    ['updateFormationItem', updateFormationItemController, updateFormationItem],
    ['updateFormationItemAssignment', updateFormationItemAssignmentController, updateFormationItemAssignment],
    ['updateFormationItemStatus', updateFormationItemStatusController, updateFormationItemStatus],
  ] as const)('%s rejects a quoted If-Match value via next(), never calling the service', async (_name, controllerFn, serviceFn) => {
    const next = vi.fn();

    await controllerFn(buildWriteReq('"5"'), buildRes(), next);

    expect(serviceFn).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'ServiceValidationError' }));
  });

  it('updateFormationItem forwards the parsed If-Match, sets the ETag response header, and returns {item, etag}', async () => {
    const res = buildRes();
    const next = vi.fn();

    await updateFormationItemController(buildWriteReq('5', { note: 'x' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(updateFormationItem).toHaveBeenCalledWith(expect.anything(), 'project-1', 'item-1', '5', { note: 'x' });
    expect(res.set).toHaveBeenCalledWith('ETag', '2');
    expect(res.json).toHaveBeenCalledWith({ item: { uid: 'item-1', version: 2 }, etag: '2' });
  });

  it('updateFormationItemAssignment forwards the parsed If-Match and the assignment patch', async () => {
    const res = buildRes();
    const next = vi.fn();

    await updateFormationItemAssignmentController(buildWriteReq('7', { assignee: 'sam.chen' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(updateFormationItemAssignment).toHaveBeenCalledWith(expect.anything(), 'project-1', 'item-1', '7', { assignee: 'sam.chen' });
    expect(res.set).toHaveBeenCalledWith('ETag', '2');
  });

  it('updateFormationItemStatus forwards the parsed If-Match and the status patch', async () => {
    const res = buildRes();
    const next = vi.fn();

    await updateFormationItemStatusController(buildWriteReq('3', { status: 'done' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(updateFormationItemStatus).toHaveBeenCalledWith(expect.anything(), 'project-1', 'item-1', '3', { status: 'done' });
    expect(res.set).toHaveBeenCalledWith('ETag', '2');
  });

  it('propagates a service rejection (e.g. PreconditionFailedError) via next() rather than throwing', async () => {
    const { PreconditionFailedError } = await import('../errors');
    updateFormationItem.mockRejectedValue(new PreconditionFailedError());
    const next = vi.fn();

    await updateFormationItemController(buildWriteReq('5', { note: 'x' }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'PreconditionFailedError' }));
  });
});

describe('formation.controller — getMyFormations (#7028)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { getUsernameFromAuth } = await import('../utils/auth-helper');
    vi.mocked(getUsernameFromAuth).mockResolvedValue('someone');
    getMyFormations.mockResolvedValue({ formations: [], state: 'complete' });
  });

  it("serves the caller's own formations, uncached, scoped by the resolved username", async () => {
    const res = buildRes();
    const next = vi.fn();

    await getMyFormationsController(buildReq(), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(getMyFormations).toHaveBeenCalledWith(expect.anything(), 'someone');
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'private, no-cache');
    expect(res.json).toHaveBeenCalledWith({ formations: [], state: 'complete' });
  });

  it('rejects an unauthenticated caller without reading anything', async () => {
    const { getUsernameFromAuth } = await import('../utils/auth-helper');
    vi.mocked(getUsernameFromAuth).mockResolvedValue(null as never);
    const next = vi.fn();

    await getMyFormationsController(buildReq(), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'AuthenticationError' }));
    expect(getMyFormations).not.toHaveBeenCalled();
  });
});

describe('formation.controller — getFormationStatusBrief (#7896)', () => {
  const req = (): any => ({ params: { projectUid: 'project-1' }, path: '/api/formations/project-1/status-brief', log: {} });
  const res = (): any => ({ json: vi.fn(), setHeader: vi.fn() });

  beforeEach(() => vi.clearAllMocks());

  it('keeps the brief out of shared caches', async () => {
    getStatusBrief.mockResolvedValue({ committee_state: 'none' });
    const response = res();

    await getFormationStatusBriefController(req(), response, vi.fn());

    expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(response.json).toHaveBeenCalledWith({ committee_state: 'none' });
  });

  it('passes a refusal to the error handler without answering', async () => {
    const refusal = Object.assign(new Error('refused'), { statusCode: 403 });
    getStatusBrief.mockRejectedValue(refusal);
    const response = res();
    const next = vi.fn();

    await getFormationStatusBriefController(req(), response, next);

    expect(next).toHaveBeenCalledWith(refusal);
    expect(response.json).not.toHaveBeenCalled();
  });
});
