// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getOrgItems, getLensItems, getActiveSpan, getRPCMetadata, activeContext } = vi.hoisted(() => ({
  getOrgItems: vi.fn(),
  getLensItems: vi.fn(),
  getActiveSpan: vi.fn(),
  getRPCMetadata: vi.fn(),
  activeContext: { name: 'active-context' },
}));

// The shared utils barrel reaches Angular forms, which cannot load in this Node environment.
vi.mock('@lfx-one/shared/utils', () => ({ isFilterSafeIdentifier: (value: string) => /^[A-Za-z0-9_-]+$/.test(value) }));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('../services/navigation.service', () => ({
  NavigationService: class {
    public getLensItems = getLensItems;
  },
}));
vi.mock('@opentelemetry/api', () => ({ trace: { getActiveSpan }, context: { active: () => activeContext } }));
vi.mock('@opentelemetry/core', () => ({ getRPCMetadata }));
vi.mock('../services/user-preference.service', () => ({ UserPreferenceService: class {} }));
vi.mock('../services/org-navigation.service', () => ({
  OrgNavigationService: class {
    public getOrgItems = getOrgItems;
  },
}));

import { ServiceValidationError } from '../errors/service-validation.error';
import { logger } from '../services/logger.service';

import { NavigationController } from './navigation.controller';

function buildReq(query: Record<string, string>): Request {
  return { query, path: '/api/nav/org-items' } as unknown as Request;
}

function buildRes() {
  return { json: vi.fn(), status: vi.fn().mockReturnThis(), setHeader: vi.fn() } as any;
}

describe('NavigationController.getOrgItems — cla_only', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getOrgItems.mockResolvedValue({ items: [], next_page_token: null, upstream_failed: false, total: 0 });
  });

  it('passes cla_only=1 through to the service', async () => {
    const next = vi.fn();
    const res = buildRes();

    await new NavigationController().getOrgItems(buildReq({ cla_only: '1' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(getOrgItems).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ claOnly: true }));
    expect(res.json).toHaveBeenCalled();
  });

  it('asks for the main list when cla_only is absent', async () => {
    await new NavigationController().getOrgItems(buildReq({}), buildRes(), vi.fn());

    expect(getOrgItems).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ claOnly: false }));
  });

  it('rejects cla_only with a page_token, without asking the service', async () => {
    const next = vi.fn();

    await new NavigationController().getOrgItems(buildReq({ cla_only: '1', page_token: 'cursor-2' }), buildRes(), next);

    expect(getOrgItems).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(next.mock.calls[0][0].statusCode).toBe(400);
  });
});

describe('NavigationController.getLensItems — attribution (#6981)', () => {
  // The HTTP server span APM names `GET /api/nav/lens-items`, and the Express `request handler` span active in the handler.
  const setAttributes = vi.fn();
  const handlerSetAttributes = vi.fn();

  function buildLensReq(query: Record<string, string>, headers: Record<string, string> = {}): Request {
    const lowered = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
    return { query, path: '/api/nav/lens-items', get: (name: string) => lowered[name.toLowerCase()] } as unknown as Request;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    getRPCMetadata.mockReturnValue({ type: 'http', span: { setAttributes } });
    getActiveSpan.mockReturnValue({ setAttributes: handlerSetAttributes });
    getLensItems.mockResolvedValue({ items: [], next_page_token: null, upstream_failed: false, lens: 'foundation' });
  });

  it('records valid route and trigger headers on the HTTP server span and in the success log', async () => {
    const next = vi.fn();
    const req = buildLensReq({ lens: 'foundation', name: 'acme' }, { 'x-lfx-nav-route': 'foundation/meetings', 'x-lfx-nav-trigger': 'open' });

    await new NavigationController().getLensItems(req, buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(setAttributes).toHaveBeenCalledWith({
      'lfx.nav.lens': 'foundation',
      'lfx.nav.trigger': 'open',
      'lfx.nav.route': 'foundation/meetings',
      'lfx.nav.has_search': true,
      'lfx.nav.has_page_token': false,
    });
    expect(getRPCMetadata).toHaveBeenCalledWith(activeContext);
    expect(handlerSetAttributes).not.toHaveBeenCalled();
    expect(logger.startOperation).toHaveBeenCalledWith(req, 'get_lens_items', { trigger: 'open', source_route: 'foundation/meetings' });
    expect(logger.success).toHaveBeenCalledWith(
      req,
      'get_lens_items',
      expect.anything(),
      expect.objectContaining({ trigger: 'open', source_route: 'foundation/meetings', has_search: true, has_page_token: false, upstream_failed: false })
    );
  });

  it.each<[string, Record<string, string>]>([
    ['missing headers', {}],
    ['an unlisted trigger and a URL-shaped route', { 'x-lfx-nav-trigger': 'hover', 'x-lfx-nav-route': 'foundation/meetings?project=acme' }],
    ['a route with spaces', { 'x-lfx-nav-trigger': 'OPEN', 'x-lfx-nav-route': 'foundation meetings' }],
  ])('records unknown for %s', async (_name, headers) => {
    await new NavigationController().getLensItems(buildLensReq({ lens: 'project', page_token: 'cursor-2' }, headers), buildRes(), vi.fn());

    expect(setAttributes).toHaveBeenCalledWith(
      expect.objectContaining({ 'lfx.nav.trigger': 'unknown', 'lfx.nav.route': 'unknown', 'lfx.nav.has_page_token': true })
    );
  });

  it('falls back to the active span when the context has no HTTP server span', async () => {
    getRPCMetadata.mockReturnValue(undefined);

    await new NavigationController().getLensItems(buildLensReq({ lens: 'project' }, { 'x-lfx-nav-trigger': 'default' }), buildRes(), vi.fn());

    expect(handlerSetAttributes).toHaveBeenCalledWith(expect.objectContaining({ 'lfx.nav.lens': 'project', 'lfx.nav.trigger': 'default' }));
    expect(setAttributes).not.toHaveBeenCalled();
  });

  it('serves the request when no span is active', async () => {
    getRPCMetadata.mockReturnValue(undefined);
    getActiveSpan.mockReturnValue(undefined);
    const next = vi.fn();
    const res = buildRes();

    await new NavigationController().getLensItems(buildLensReq({ lens: 'project' }, { 'x-lfx-nav-trigger': 'default' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalled();
  });

  it('still rejects an invalid lens, without asking the service', async () => {
    const next = vi.fn();

    await new NavigationController().getLensItems(buildLensReq({ lens: 'org' }, { 'x-lfx-nav-trigger': 'open' }), buildRes(), next);

    expect(getLensItems).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
  });
});
