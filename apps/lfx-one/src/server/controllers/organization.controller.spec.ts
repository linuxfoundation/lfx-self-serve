// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { searchOrganizationsWithCdp } = vi.hoisted(() => ({ searchOrganizationsWithCdp: vi.fn() }));

vi.mock('../services/organization.service', () => ({
  OrganizationService: class {
    public searchOrganizationsWithCdp = searchOrganizationsWithCdp;
  },
}));
vi.mock('../services/cdp.service', () => ({ CdpService: class {} }));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY } from '../../../../../packages/shared/src/constants/cdp-company.constants';
import { ServiceValidationError } from '../errors';
import { OrganizationController } from './organization.controller';

import type { NextFunction, Request, Response } from 'express';

function makeReq(query: Record<string, unknown>): Request {
  return { query, path: '/organizations/search' } as unknown as Request;
}

function makeRes(locals: Record<string, unknown> = {}): Response {
  return { json: vi.fn(), locals } as unknown as Response;
}

describe('OrganizationController.searchOrganizations reads the cdp_partial opt-in strictly', () => {
  const controller = new OrganizationController();
  let next: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    next = vi.fn();
    searchOrganizationsWithCdp.mockResolvedValue([]);
  });

  it('passes includeCdpPartial: true for cdp_partial=true', async () => {
    const res = makeRes();
    await controller.searchOrganizations(makeReq({ query: ' acme ', cdp_partial: 'true' }), res, next as unknown as NextFunction);

    expect(searchOrganizationsWithCdp).toHaveBeenCalledWith(expect.anything(), 'acme', { includeCdpPartial: true });
    expect(res.json).toHaveBeenCalledWith({ suggestions: [] });
    expect(next).not.toHaveBeenCalled();
  });

  it('drops the opt-in, still searching, when the rate limiter marked the request over budget', async () => {
    const res = makeRes({ [ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY]: true });
    await controller.searchOrganizations(makeReq({ query: 'acme', cdp_partial: 'true' }), res, next as unknown as NextFunction);

    expect(searchOrganizationsWithCdp).toHaveBeenCalledWith(expect.anything(), 'acme', { includeCdpPartial: false });
    expect(res.json).toHaveBeenCalledWith({ suggestions: [] });
    expect(next).not.toHaveBeenCalled();
  });

  it('passes includeCdpPartial: false when the flag is absent', async () => {
    await controller.searchOrganizations(makeReq({ query: 'acme' }), makeRes(), next as unknown as NextFunction);

    expect(searchOrganizationsWithCdp).toHaveBeenCalledWith(expect.anything(), 'acme', { includeCdpPartial: false });
  });

  it.each([
    ['another value', 'yes'],
    ['a repeated param', ['true', 'true']],
  ])('answers 400 on cdp_partial for %s, without searching', async (_case, cdpPartial) => {
    await controller.searchOrganizations(makeReq({ query: 'acme', cdp_partial: cdpPartial }), makeRes(), next as unknown as NextFunction);

    expect(searchOrganizationsWithCdp).not.toHaveBeenCalled();
    const error = next.mock.calls[0][0] as ServiceValidationError;
    expect(error).toBeInstanceOf(ServiceValidationError);
    expect(error.statusCode).toBe(400);
    expect(error.validationErrors[0].field).toBe('cdp_partial');
  });

  it.each([
    ['one character', 'a'],
    ['over 200 characters', 'a'.repeat(201)],
  ])('keeps the 2–200 character query rule: %s is a 400 on query', async (_case, query) => {
    await controller.searchOrganizations(makeReq({ query, cdp_partial: 'true' }), makeRes(), next as unknown as NextFunction);

    expect(searchOrganizationsWithCdp).not.toHaveBeenCalled();
    const error = next.mock.calls[0][0] as ServiceValidationError;
    expect(error).toBeInstanceOf(ServiceValidationError);
    expect(error.validationErrors[0].field).toBe('query');
  });
});
