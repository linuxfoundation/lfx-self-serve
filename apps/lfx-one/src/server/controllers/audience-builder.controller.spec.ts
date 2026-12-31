// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS,
  AUDIENCE_ATTACH_MAX_LIST_IDS,
  AUDIENCE_CUSTOM_OPERATORS,
  AUDIENCE_PREVIEW_MAX_LIST_IDS,
  AUDIENCE_SPEAKER_SCOPES,
} from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ServiceValidationError } from '../errors';
import { MicroserviceError } from '../errors/microservice.error';

vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

vi.mock('../utils/shutdown', () => ({
  addShutdownHook: vi.fn(),
  isShuttingDown: vi.fn(() => false),
}));

vi.mock('../helpers/url-validation', () => ({ validateScrapeUrl: vi.fn(async (url: string) => url) }));

const proxyMethods = {
  getCapabilities: vi.fn(),
  discover: vi.fn(),
  searchLists: vi.fn(),
  getSuppressionLists: vi.fn(),
  getLastSent: vi.fn(),
  getBrandNewsletters: vi.fn(),
  getNewsletterBrands: vi.fn(),
  getUpcomingEvents: vi.fn(),
  getExistingMasterLists: vi.fn(),
  previewCount: vi.fn(),
  describeLists: vi.fn(),
  composeMaster: vi.fn(),
  attachExisting: vi.fn(),
  runQa: vi.fn(),
  interpretCustom: vi.fn(),
  previewCustom: vi.fn(),
  createCustom: vi.fn(),
  listMasterLists: vi.fn(),
  planBrandMaster: vi.fn(),
  createBrandMaster: vi.fn(),
};

// One mock stands in for all nine upstream calls, because the controller no longer holds any
// audience logic — every handler validates, delegates, and shapes the response.
//
// `AudienceComposePartialError` is kept REAL: the controller branches on `instanceof`, so a
// stubbed class would make the 502-with-partial-state path untestable — and that path is the whole
// reason a failed compose is not answered with a bare error.
vi.mock('../services/audience-builder-proxy.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/audience-builder-proxy.service')>();
  return {
    AudienceComposePartialError: actual.AudienceComposePartialError,
    AudienceBuilderProxyService: class {
      public constructor() {
        Object.assign(this, proxyMethods);
      }
    },
  };
});

const { AudienceBuilderController } = await import('./audience-builder.controller');
const { validateScrapeUrl } = await import('../helpers/url-validation');
const { AudienceComposePartialError } = await import('../services/audience-builder-proxy.service');
const { isShuttingDown } = await import('../utils/shutdown');

const scrapeUrl = vi.mocked(validateScrapeUrl);
const shuttingDown = vi.mocked(isShuttingDown);

/** Every route is project-scoped, so the slug is part of the baseline request. */
function buildReq(body: unknown = {}, query: Record<string, unknown> = {}): Request {
  return { body, query: { project: 'tlf', ...query }, path: '/api/campaigns/audience-builder/test', method: 'POST' } as unknown as Request;
}

/** A JSON response double: enough surface for `status().json()` and nothing more. */
function buildRes(): Response {
  return { json: vi.fn(), status: vi.fn().mockReturnThis() } as unknown as Response;
}

interface StreamRes extends Response {
  chunks: string[];
  headers: Record<string, string>;
  flushed: boolean;
  ended: boolean;
  fireClose: () => void;
}

/** An SSE response double that records the wire bytes and can simulate a client disconnect. */
function buildStreamRes(): StreamRes {
  const chunks: string[] = [];
  const headers: Record<string, string> = {};
  const closeHandlers: (() => void)[] = [];
  const res = {
    chunks,
    headers,
    flushed: false,
    ended: false,
    writableEnded: false,
    setHeader: (key: string, value: string) => {
      headers[key] = value;
    },
    flushHeaders: () => {
      res.flushed = true;
    },
    socket: { setNoDelay: vi.fn(), destroy: vi.fn() },
    on: (event: string, handler: () => void) => {
      if (event === 'close') closeHandlers.push(handler);
      return res;
    },
    write: (chunk: string) => {
      chunks.push(chunk);
      return true;
    },
    end: () => {
      res.ended = true;
      return res;
    },
    json: vi.fn(),
    status: vi.fn(() => res),
    fireClose: () => closeHandlers.forEach((handler) => handler()),
  };
  return res as unknown as StreamRes;
}

/** The `event:` names written to the stream, in order. */
function eventNames(res: StreamRes): string[] {
  return res.chunks.map((chunk) => chunk.split('\n')[0]?.replace('event: ', '') ?? '');
}

/** The parsed `data:` payload of the first frame named `name`. */
function payloadOf(res: StreamRes, name: string): unknown {
  const frame = res.chunks.find((chunk) => chunk.startsWith(`event: ${name}\n`));
  const data = frame?.split('\n')[1]?.replace('data: ', '') ?? 'null';
  return JSON.parse(data);
}

/** The error handed to `next`, typed for assertions. */
function nextError(next: NextFunction): ServiceValidationError {
  return vi.mocked(next).mock.calls[0]?.[0] as unknown as ServiceValidationError;
}

let controller: InstanceType<typeof AudienceBuilderController>;
let next: NextFunction;

beforeEach(() => {
  vi.clearAllMocks();
  shuttingDown.mockReturnValue(false);
  scrapeUrl.mockImplementation(async (url: string) => url);
  controller = new AudienceBuilderController();
  next = vi.fn();
});

describe('project scoping', () => {
  it('refuses every handler without a project rather than calling upstream unscoped', async () => {
    const unscoped = {
      body: { listIds: ['10'], eventUrl: 'https://events.example/k', listRef: '10' },
      query: {},
      path: '/x',
      method: 'POST',
    } as unknown as Request;

    // Upstream resolves HubSpot credentials from the project's stored connection, so a request
    // with no project cannot reach a portal at all — and `/projects//…` is a different route that
    // 404s at the gateway, which reads as "no such feature" rather than "no project given".
    await controller.getCapabilities(unscoped, buildRes(), next);
    expect(proxyMethods.getCapabilities).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'project' }]);

    for (const handler of [
      controller.discover,
      controller.searchLists,
      controller.getSuppressionLists,
      controller.getLastSent,
      controller.getExistingMasterLists,
      controller.previewCount,
      controller.composeMaster,
      controller.runQa,
    ]) {
      const localNext = vi.fn();
      await handler.call(controller, unscoped, buildStreamRes(), localNext);
      expect(vi.mocked(localNext).mock.calls[0]?.[0]).toBeInstanceOf(ServiceValidationError);
    }

    expect(proxyMethods.discover).not.toHaveBeenCalled();
    expect(proxyMethods.composeMaster).not.toHaveBeenCalled();
  });
});

describe('getCapabilities', () => {
  it('passes upstream capabilities through so the client can degrade instead of failing per click', async () => {
    proxyMethods.getCapabilities.mockResolvedValue({ hubspotConfigured: false, detail: 'No HubSpot connection for this project.' });
    const res = buildRes();

    await controller.getCapabilities(buildReq(), res, next);

    // The degrade banner exists precisely for this: tab rendered, actions disabled.
    expect(proxyMethods.getCapabilities).toHaveBeenCalledWith(expect.anything(), 'tlf');
    expect(res.json).toHaveBeenCalledWith({ hubspotConfigured: false, detail: 'No HubSpot connection for this project.' });
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a blank exclusion id rather than dropping it', async () => {
    // campaign-service refuses a blank exclusion (ErrBlankExclusionID) so a master is never
    // composed without a suppression the caller asked for. Filtering it out here made that
    // guard unreachable through the UI and turned the same request into a silent 201.
    const res = buildRes();

    await controller.composeMaster(buildReq({ listIds: ['1'], excludeListIds: [' '], eventName: 'Synthetic Summit' }), res, next);

    expect(proxyMethods.composeMaster, 'a blank exclusion was normalised away and forwarded as no suppression').not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  it('answers a successful compose with 201, not 200', async () => {
    // This creates real HubSpot lists. A 200 describes it as an ordinary read, and the upstream
    // contract documents 201 — the repo's other create controllers answer the same way.
    const composed = { master: { listId: '900', name: 'Master', hubspotUrl: 'https://app.hubspot.com/x/900' }, suppression: null };
    proxyMethods.composeMaster.mockResolvedValue(composed);
    const res = buildRes();

    await controller.composeMaster(buildReq({ listIds: ['1'], eventName: 'Synthetic Summit', excludeListIds: ['201'] }), res, next);

    expect(res.status, 'a create answered 200; the documented status is 201').toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(composed);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('discover', () => {
  const discovered = {
    event: { eventName: 'KubeCon NA', brandShort: 'CNCF', eventDates: ['2026-11-10'] },
    result: { lists: [], missingSignals: ['page_view'] },
    inspected: 3,
  };

  it('refuses a missing eventUrl before touching the stream', async () => {
    const res = buildStreamRes();

    await controller.discover(buildReq({}), res, next);

    expect(res.flushed).toBe(false);
    expect(proxyMethods.discover).not.toHaveBeenCalled();
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
  });

  it('rejects an SSRF-guard failure BEFORE flushing headers', async () => {
    scrapeUrl.mockRejectedValue(new Error('Blocked host'));
    const res = buildStreamRes();

    await controller.discover(buildReq({ eventUrl: 'http://169.254.169.254/' }), res, next);

    // `apiErrorHandler` abdicates once `res.headersSent`, so a rejection after the flush would
    // hang the client on an open stream instead of failing the request. Upstream re-validates the
    // same URL through its own guard; neither side may rely on the other having checked.
    expect(res.flushed).toBe(false);
    expect(proxyMethods.discover).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toEqual([{ field: 'eventUrl', message: 'Blocked host', code: 'FIELD_VALIDATION_ERROR' }]);
  });

  it('answers a shutting-down server with 503 and opens no stream', async () => {
    shuttingDown.mockReturnValue(true);
    const res = buildStreamRes();

    await controller.discover(buildReq({ eventUrl: 'https://events.example/kubecon' }), res, next);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.flushed).toBe(false);
  });

  it('unpacks the single upstream response into the ticker, identity, result and done frames', async () => {
    proxyMethods.discover.mockResolvedValue(discovered);
    const res = buildStreamRes();

    await controller.discover(buildReq({ eventUrl: 'https://events.example/kubecon' }), res, next);

    // Upstream discovery is ONE synchronous call — Goa's HTTP transport has no SSE encoding — so
    // the frames are this handler's shim. Their order is still the contract: the UI labels the
    // panel from `event` and fetches suppression lists for that brand off it.
    expect(proxyMethods.discover).toHaveBeenCalledWith(expect.anything(), 'tlf', 'https://events.example/kubecon');
    expect(eventNames(res)).toEqual(['progress', 'event', 'progress', 'discovered', 'done']);
    expect(payloadOf(res, 'event')).toMatchObject({ brandShort: 'CNCF' });
    expect(payloadOf(res, 'discovered')).toMatchObject({ missingSignals: ['page_view'] });
    expect(res.ended).toBe(true);
    expect(res.headers['Content-Type']).toBe('text/event-stream');
  });

  it('omits the identity frame when upstream could not name the event', async () => {
    proxyMethods.discover.mockResolvedValue({ ...discovered, event: null });
    const res = buildStreamRes();

    await controller.discover(buildReq({ eventUrl: 'https://events.example/kubecon' }), res, next);

    // An absent frame is honest; an empty one would have the UI label the panel with a blank name.
    expect(eventNames(res)).toEqual(['progress', 'progress', 'discovered', 'done']);
  });

  it('reports a mid-stream failure as an error event and still closes the stream', async () => {
    proxyMethods.discover.mockRejectedValue(new Error('HubSpot 500'));
    const res = buildStreamRes();

    await controller.discover(buildReq({ eventUrl: 'https://events.example/kubecon' }), res, next);

    // The opening ticker is already on the wire by the time upstream fails — it is written
    // before the call, so the client sees work started and then the failure, not silence.
    expect(eventNames(res)).toEqual(['progress', 'error']);
    expect(res.ended).toBe(true);
    // The response is already owned by this handler, so the error middleware is unreachable.
    expect(next).not.toHaveBeenCalled();
  });

  it('writes nothing more once the client has disconnected', async () => {
    const res = buildStreamRes();
    proxyMethods.discover.mockImplementation(async () => {
      res.fireClose();
      return discovered;
    });

    await controller.discover(buildReq({ eventUrl: 'https://events.example/kubecon' }), res, next);

    // Only the opening ticker, written before the upstream call and so before the disconnect.
    expect(eventNames(res)).toEqual(['progress']);
    // `end()` on an already-closed socket is the write-after-end that shows up as a 500 in logs.
    expect(res.ended).toBe(false);
  });
});

describe('searchLists', () => {
  it('refuses a blank query rather than searching for everything', async () => {
    await controller.searchLists(buildReq({}, { q: '   ' }), buildRes(), next);

    expect(proxyMethods.searchLists).not.toHaveBeenCalled();
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
  });

  it('answers with the bare array the client expects', async () => {
    const results = [{ listId: '10', name: 'KubeCon NA Registrants', size: 4200, hubspotUrl: 'https://app.hubspot.com/x/10' }];
    proxyMethods.searchLists.mockResolvedValue(results);
    const res = buildRes();

    await controller.searchLists(buildReq({}, { q: 'KubeCon' }), res, next);

    expect(proxyMethods.searchLists).toHaveBeenCalledWith(expect.anything(), 'tlf', 'KubeCon');
    expect(res.json).toHaveBeenCalledWith(results);
  });

  it('ignores a repeated query param instead of searching for "q1,q2"', async () => {
    await controller.searchLists(buildReq({}, { q: ['a', 'b'] }), buildRes(), next);

    expect(proxyMethods.searchLists).not.toHaveBeenCalled();
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
  });
});

describe('getSuppressionLists', () => {
  it('accepts an empty brand and event, since the standard lists are portfolio-wide', async () => {
    proxyMethods.getSuppressionLists.mockResolvedValue({ lists: [] });
    const res = buildRes();

    await controller.getSuppressionLists(buildReq({}, {}), res, next);

    expect(proxyMethods.getSuppressionLists).toHaveBeenCalledWith(expect.anything(), 'tlf', '', '', '');
    expect(res.json).toHaveBeenCalledWith({ lists: [] });
  });

  it("returns the project's standing standard list beside the rows", async () => {
    const standardList = { listId: '300', name: 'LFX Standard Suppressions - tlf', hubspotUrl: 'https://app.hubspot.com/l/300' };
    proxyMethods.getSuppressionLists.mockResolvedValue({ lists: [], standardList });
    const res = buildRes();

    await controller.getSuppressionLists(buildReq({}, {}), res, next);

    expect(res.json).toHaveBeenCalledWith({ lists: [], standardList });
  });

  it('passes the registrants edition through, and drops one over the limit rather than truncating it', async () => {
    proxyMethods.getSuppressionLists.mockResolvedValue({ lists: [] });

    await controller.getSuppressionLists(buildReq({}, { registrantsEvent: ' Synthetic Summit 2026 ' }), buildRes(), next);
    expect(proxyMethods.getSuppressionLists).toHaveBeenLastCalledWith(expect.anything(), 'tlf', '', '', 'Synthetic Summit 2026');

    // A truncated edition would look up a list attach can never create, so no row is asked for.
    await controller.getSuppressionLists(buildReq({}, { registrantsEvent: 'x'.repeat(201) }), buildRes(), next);
    expect(proxyMethods.getSuppressionLists).toHaveBeenLastCalledWith(expect.anything(), 'tlf', '', '', '');
  });
});

describe('getLastSent', () => {
  it('requires an event name', async () => {
    await controller.getLastSent(buildReq({}, {}), buildRes(), next);

    expect(proxyMethods.getLastSent).not.toHaveBeenCalled();
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
  });

  it('clamps an oversized limit instead of letting upstream reject it', async () => {
    proxyMethods.getLastSent.mockResolvedValue([]);

    await controller.getLastSent(buildReq({}, { eventName: 'KubeCon NA', limit: '500' }), buildRes(), next);

    // Upstream's `Maximum(10)` REJECTS an over-limit value, so a picker asking for one row too
    // many should get ten rows rather than a 400 the operator cannot act on.
    expect(proxyMethods.getLastSent).toHaveBeenCalledWith(expect.anything(), 'tlf', 'KubeCon NA', '', 10);
  });

  it.each([
    ['a non-numeric limit', 'many'],
    ['a zero limit', '0'],
    ['a negative limit', '-3'],
  ])('falls back to the default for %s', async (_label, limit) => {
    proxyMethods.getLastSent.mockResolvedValue([]);

    await controller.getLastSent(buildReq({}, { eventName: 'KubeCon NA', limit }), buildRes(), next);

    expect(proxyMethods.getLastSent).toHaveBeenCalledWith(expect.anything(), 'tlf', 'KubeCon NA', '', 3);
  });
});

describe('getUpcomingEvents', () => {
  it('requires a project', async () => {
    await controller.getUpcomingEvents(buildReq({}, { project: undefined }), buildRes(), next);

    expect(proxyMethods.getUpcomingEvents).not.toHaveBeenCalled();
  });

  it('passes the project through and returns the listing', async () => {
    const listing = { events: [{ id: '31', name: 'Synthetic Summit', url: 'https://events.example.org/synthetic-summit/', virtual: false }], stale: false };
    proxyMethods.getUpcomingEvents.mockResolvedValue(listing);
    const res = buildRes();

    await controller.getUpcomingEvents(buildReq({}, {}), res, next);

    expect(proxyMethods.getUpcomingEvents).toHaveBeenCalledWith(expect.anything(), 'tlf');
    expect(res.json).toHaveBeenCalledWith(listing);
  });

  it('hands an upstream failure to the error handler', async () => {
    const failure = new Error('upstream 503');
    proxyMethods.getUpcomingEvents.mockRejectedValue(failure);

    await controller.getUpcomingEvents(buildReq({}, {}), buildRes(), next);

    expect(next).toHaveBeenCalledWith(failure);
  });
});

describe('getNewsletterBrands', () => {
  it('requires a project', async () => {
    await controller.getNewsletterBrands(buildReq({}, { project: undefined }), buildRes(), next);

    expect(proxyMethods.getNewsletterBrands).not.toHaveBeenCalled();
  });

  it('passes the project through and returns the brands', async () => {
    proxyMethods.getNewsletterBrands.mockResolvedValue([{ brand: 'OpenSSF', latestEmailName: 'x', issues: 1 }]);
    const res = buildRes();

    await controller.getNewsletterBrands(buildReq({}, {}), res, next);

    expect(proxyMethods.getNewsletterBrands).toHaveBeenCalledWith(expect.anything(), 'tlf');
  });
});

describe('getBrandNewsletters', () => {
  it('requires a brand', async () => {
    await controller.getBrandNewsletters(buildReq({}, {}), buildRes(), next);

    expect(proxyMethods.getBrandNewsletters).not.toHaveBeenCalled();
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
  });

  it("refuses a brand over upstream's 120-character limit", async () => {
    await controller.getBrandNewsletters(buildReq({}, { brand: 'x'.repeat(121) }), buildRes(), next);

    expect(proxyMethods.getBrandNewsletters).not.toHaveBeenCalled();
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
  });

  it('passes the brand through with the limit clamped', async () => {
    proxyMethods.getBrandNewsletters.mockResolvedValue([]);

    await controller.getBrandNewsletters(buildReq({}, { brand: 'OpenSSF', limit: '50' }), buildRes(), next);

    expect(proxyMethods.getBrandNewsletters).toHaveBeenCalledWith(expect.anything(), 'tlf', 'OpenSSF', 10);
  });
});

describe('getExistingMasterLists', () => {
  it('requires an event name', async () => {
    await controller.getExistingMasterLists(buildReq({}, { brandShort: 'CNCF' }), buildRes(), next);

    expect(proxyMethods.getExistingMasterLists).not.toHaveBeenCalled();
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
  });

  it('passes brand and event straight through', async () => {
    proxyMethods.getExistingMasterLists.mockResolvedValue([]);

    await controller.getExistingMasterLists(buildReq({}, { brandShort: 'CNCF', eventName: 'KubeCon NA' }), buildRes(), next);

    expect(proxyMethods.getExistingMasterLists).toHaveBeenCalledWith(expect.anything(), 'tlf', 'CNCF', 'KubeCon NA');
  });
});

describe('previewCount', () => {
  it('answers an empty selection itself as an exact zero', async () => {
    const res = buildRes();

    await controller.previewCount(buildReq({ listIds: [] }), res, next);

    // Upstream's `list_ids` has `MinLength(1)`, so sending none is a 400 — and "no lists
    // selected" is an exact zero, not a malformed request.
    expect(proxyMethods.previewCount).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ exact: true, estimate: 0, count: 0, reason: '' });
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ['a non-array', { listIds: '10' }],
    ['an array holding a non-string', { listIds: ['10', 20] }],
  ])('refuses %s', async (_label, body) => {
    await controller.previewCount(buildReq(body), buildRes(), next);

    expect(proxyMethods.previewCount).not.toHaveBeenCalled();
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
  });

  it('drops blank entries before counting', async () => {
    proxyMethods.previewCount.mockResolvedValue({ exact: true, estimate: 1, count: 1, reason: '' });

    await controller.previewCount(buildReq({ listIds: ['10', '  ', ' 20 '] }), buildRes(), next);

    expect(proxyMethods.previewCount).toHaveBeenCalledWith(expect.anything(), 'tlf', ['10', '20']);
  });
});

describe('describeLists', () => {
  it('answers an empty selection itself with no descriptions', async () => {
    const res = buildRes();

    await controller.describeLists(buildReq({ listIds: [] }), res, next);

    // Upstream's `list_ids` has `MinLength(1)`; "nothing selected" has an empty answer.
    expect(proxyMethods.describeLists).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith([]);
    expect(next).not.toHaveBeenCalled();
  });

  it('refuses a non-array and an over-long selection before calling upstream', async () => {
    await controller.describeLists(buildReq({ listIds: '10' }), buildRes(), next);
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);

    const tooMany = vi.fn();
    const ids = Array.from({ length: 26 }, (_, i) => String(i + 1));
    await controller.describeLists(buildReq({ listIds: ids }), buildRes(), tooMany);
    expect(vi.mocked(tooMany).mock.calls[0]?.[0]).toBeInstanceOf(ServiceValidationError);

    expect(proxyMethods.describeLists).not.toHaveBeenCalled();
  });

  it('de-duplicates and trims the ids, then forwards the descriptions unchanged', async () => {
    const described = [{ listId: '10', name: 'A', hubspotUrl: '', status: 'static', summary: 's', match: 'any', groups: [], complete: true }];
    proxyMethods.describeLists.mockResolvedValue(described);
    const res = buildRes();

    await controller.describeLists(buildReq({ listIds: ['10', ' 10 ', '20'] }), res, next);

    expect(proxyMethods.describeLists).toHaveBeenCalledWith(expect.anything(), 'tlf', ['10', '20']);
    expect(res.json).toHaveBeenCalledWith(described);
  });
});

describe('composeMaster', () => {
  const created = { listId: '100', name: '26Q3 - CNCF - KubeCon NA - Master', size: 0, hubspotUrl: 'https://app.hubspot.com/x/100' };

  it('refuses an empty selection without creating anything', async () => {
    await controller.composeMaster(buildReq({ listIds: [] }), buildRes(), next);

    expect(proxyMethods.composeMaster).not.toHaveBeenCalled();
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
  });

  it('refuses a malformed exclusion list', async () => {
    await controller.composeMaster(buildReq({ listIds: ['10'], excludeListIds: '50' }), buildRes(), next);

    expect(proxyMethods.composeMaster).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'excludeListIds' }]);
  });

  // compose shares the array helper with attach, so the bound is pinned at BOTH callers -- a cap
  // on one leaves the other as the way in, and compose is the one that CREATES a HubSpot list.
  it.each([
    ['too many ids', { listIds: Array.from({ length: AUDIENCE_ATTACH_MAX_LIST_IDS + 1 }, (_unused, i) => `${i}`) }, 'listIds'],
    [
      'too many exclusions',
      { listIds: ['10'], excludeListIds: Array.from({ length: AUDIENCE_ATTACH_MAX_LIST_IDS + 1 }, (_unused, i) => `${i}`) },
      'excludeListIds',
    ],
    ['an over-long exclusion id', { listIds: ['10'], excludeListIds: ['5'.repeat(65)] }, 'excludeListIds'],
    // `?? []` replaced an explicit null before validation, so it composed with no exclusions.
    ['a null exclusion list', { listIds: ['10'], excludeListIds: null }, 'excludeListIds'],
  ])('refuses %s', async (_label, body, field) => {
    await controller.composeMaster(buildReq({ eventName: 'Synthetic Summit', ...body }), buildRes(), next);

    expect(proxyMethods.composeMaster, 'an unbounded payload reached a non-idempotent create').not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field }]);
  });

  it('forwards the naming inputs alongside the cleaned selections', async () => {
    proxyMethods.composeMaster.mockResolvedValue({ master: created, sourceListIds: ['10'] });

    await controller.composeMaster(
      buildReq({ listIds: [' 10 '], excludeListIds: ['50'], eventName: 'KubeCon NA', brandShort: 'CNCF', eventDates: ['2026-08-14'] }),
      buildRes(),
      next
    );

    expect(proxyMethods.composeMaster).toHaveBeenCalledWith(
      expect.anything(),
      'tlf',
      expect.objectContaining({
        listIds: ['10'],
        excludeListIds: ['50'],
        eventName: 'KubeCon NA',
        brandShort: 'CNCF',
        eventDates: ['2026-08-14'],
      })
    );
  });

  it('refuses a mistyped briefId without composing anything', async () => {
    // The guard that matters most on this handler. A dropped `briefId` composes two real HubSpot
    // lists and leaves them attached to NOTHING while the operator reads a success banner — and
    // compose is not idempotent, so correcting it costs a second master list.
    await controller.composeMaster(buildReq({ listIds: ['10'], briefId: { id: 'b1' } }), buildRes(), next);

    expect(proxyMethods.composeMaster).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'briefId' }]);
  });

  it('forwards a briefId but never a blank one', async () => {
    // A blank string passes the type guard and would be sent as an attach naming no brief, which
    // upstream answers with a 404 after refusing to create anything — worse than the exploratory
    // compose the caller plainly meant.
    proxyMethods.composeMaster.mockResolvedValue({ master: created, sourceListIds: ['10'], recorded: false });

    await controller.composeMaster(buildReq({ listIds: ['10'], briefId: '', excludeListIds: ['201'] }), buildRes(), next);
    expect(proxyMethods.composeMaster.mock.calls[0]?.[2]).not.toHaveProperty('briefId');

    proxyMethods.composeMaster.mockClear();
    await controller.composeMaster(buildReq({ listIds: ['10'], briefId: 'brief-1', excludeListIds: ['201'] }), buildRes(), next);
    expect(proxyMethods.composeMaster.mock.calls[0]?.[2]).toMatchObject({ briefId: 'brief-1' });
  });

  it('carries the confirmed master through the 502 so a loose list can be reconciled', async () => {
    // The fifth partial shape: both lists exist, only the attach failed. It is the one partial
    // whose master is usable as it stands, so dropping it here would leave a real list in HubSpot
    // that no screen in the app can name.
    const master = { listId: '100', name: '26Q3 - CNCF - KubeCon NA - Master', size: 0, hubspotUrl: 'https://app.hubspot.com/x/100' };
    proxyMethods.composeMaster.mockRejectedValue(new AudienceComposePartialError('Lists created but not attached.', undefined, undefined, undefined, master));
    const res = buildRes();

    await controller.composeMaster(buildReq({ listIds: ['10'], briefId: 'brief-1', excludeListIds: ['201'] }), res, next);

    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ master, error: 'Lists created but not attached.' }));
    expect(next).not.toHaveBeenCalled();
  });

  it('surfaces the orphaned suppression list as a 502 partial rather than a bare error', async () => {
    const suppression = { listId: '99', name: '26Q3 - KubeCon NA - Combined Suppression', size: 0, hubspotUrl: 'https://app.hubspot.com/x/99' };
    proxyMethods.composeMaster.mockRejectedValue(new AudienceComposePartialError('Master list create failed', suppression));
    const res = buildRes();

    await controller.composeMaster(buildReq({ listIds: ['10'], excludeListIds: ['50'] }), res, next);

    // Compose is not idempotent: an operator told only "failed" clicks again and leaves a second
    // suppression list behind, so the one already created has to come back with the failure.
    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.json).toHaveBeenCalledWith({ suppression, error: 'Master list create failed' });
    expect(next).not.toHaveBeenCalled();
  });

  it('passes a 409 squatted-name conflict on compose and attach through with its message', async () => {
    // Not a partial: upstream refuses before creating the master, and its message names the list
    // squatting the standing or current-registrants name, so it must reach the tab unchanged.
    const message = 'a HubSpot list "LFX Standard Suppressions - tlf" (id 4242) already uses this name; rename or remove it in HubSpot';
    const conflict = MicroserviceError.fromMicroserviceResponse(409, 'Conflict', { code: '409', message }, 'LFX_V2_CAMPAIGN_SERVICE', '/x', 'compose');
    proxyMethods.composeMaster.mockRejectedValue(conflict);
    const res = buildRes();

    await controller.composeMaster(buildReq({ listIds: ['10'], excludeListIds: ['201'] }), res, next);

    expect(res.status, 'a 409 was rewritten as a compose partial').not.toHaveBeenCalled();
    const forwarded = vi.mocked(next).mock.calls[0]?.[0] as unknown as MicroserviceError;
    expect(forwarded.statusCode).toBe(409);
    expect(forwarded.toResponse()['error']).toBe(message);

    proxyMethods.attachExisting.mockRejectedValue(conflict);
    vi.mocked(next).mockClear();
    await controller.attachExisting(buildReq({ briefId: 'brief-1', masterListId: '501', suppressionListIds: ['201'] }), buildRes(), next);
    expect((vi.mocked(next).mock.calls[0]?.[0] as unknown as MicroserviceError).statusCode).toBe(409);
  });

  it('sends any other failure to the error middleware', async () => {
    proxyMethods.composeMaster.mockRejectedValue(new Error('boom'));
    const res = buildRes();

    await controller.composeMaster(buildReq({ listIds: ['10'] }), res, next);

    expect(res.status).not.toHaveBeenCalled();
    expect(vi.mocked(next).mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });
});

describe('runQa', () => {
  it('requires a list reference', async () => {
    await controller.runQa(buildReq({ listRef: '  ' }), buildRes(), next);

    expect(proxyMethods.runQa).not.toHaveBeenCalled();
    expect(nextError(next)).toBeInstanceOf(ServiceValidationError);
  });

  it('coerces the jurisdiction flags to real booleans', async () => {
    proxyMethods.runQa.mockResolvedValue({ needsDisambiguation: true, candidates: [] });

    await controller.runQa(buildReq({ listRef: '10', targetsEu: 'yes', targetsCa: true }), buildRes(), next);

    // A truthy string must not turn into an EU send: `targetsEu` decides whether a missing GDPR
    // suppression list is a CRITICAL failure or nothing at all.
    expect(proxyMethods.runQa).toHaveBeenCalledWith(expect.anything(), 'tlf', { listRef: '10', targetsEu: false, targetsCa: true });
  });
});

describe('composeMaster payload', () => {
  it('forwards only validated fields, not whatever the body carried', async () => {
    // `{ ...body, listIds, excludeListIds }` typed every field as validated when only the two
    // arrays were, so an EXTRA property could be typed as validated even though the proxy's
    // named picks meant it never reached the wire.
    proxyMethods.composeMaster.mockResolvedValue({ master: { listId: '1', name: 'm', size: 1, hubspotUrl: 'u' }, sourceListIds: [] });

    const req = buildReq({ listIds: ['101'], eventName: 'KubeCon NA', excludeListIds: ['201'], injected: 'should not survive' }, { project: 'tlf' });
    await controller.composeMaster(req, buildRes(), vi.fn());

    const sent = proxyMethods.composeMaster.mock.calls.at(-1)?.[2];
    expect(sent, 'an unknown body property was forwarded upstream').not.toHaveProperty('injected');
    expect(sent).toMatchObject({ listIds: ['101'], eventName: 'KubeCon NA' });
  });

  it('rejects a mistyped optional field instead of dropping it', async () => {
    // Dropping it silently changed what the request MEANS on a non-idempotent create:
    // `{ name: {} }` proceeded under an auto-derived name and created a real HubSpot list
    // nobody asked for. A provided-but-mistyped field is a client bug, not an absent field.
    const next = vi.fn();

    await controller.composeMaster(buildReq({ listIds: ['101'], name: { nested: 'not a string' } }, { project: 'tlf' }), buildRes(), next);

    expect(proxyMethods.composeMaster, 'a mistyped name was dropped and the create proceeded').not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  // Refused, not dropped: dropping it would compose without the registrants exclusion the operator ticked.
  it.each([
    ['a non-string', { nested: 'Synthetic Summit 2026' }],
    ['an over-long edition', 'x'.repeat(201)],
  ])('refuses %s currentRegistrantsEvent', async (_label, value) => {
    const next = vi.fn();
    await controller.composeMaster(buildReq({ listIds: ['101'], excludeListIds: ['201'], currentRegistrantsEvent: value }), buildRes(), next);

    expect(proxyMethods.composeMaster).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'currentRegistrantsEvent' }]);
  });

  it('forwards a trimmed registrants edition, and leaves a blank one out', async () => {
    proxyMethods.composeMaster.mockResolvedValue({ master: { listId: '1', name: 'm', size: 1, hubspotUrl: 'u' }, sourceListIds: [] });

    await controller.composeMaster(
      buildReq({ listIds: ['101'], excludeListIds: ['201'], currentRegistrantsEvent: ' Synthetic Summit 2026 ' }),
      buildRes(),
      vi.fn()
    );
    expect(proxyMethods.composeMaster.mock.calls.at(-1)?.[2]).toMatchObject({ currentRegistrantsEvent: 'Synthetic Summit 2026' });

    await controller.composeMaster(buildReq({ listIds: ['101'], excludeListIds: ['201'], currentRegistrantsEvent: '   ' }), buildRes(), vi.fn());
    expect(proxyMethods.composeMaster.mock.calls.at(-1)?.[2]).not.toHaveProperty('currentRegistrantsEvent');
  });
});

describe('previewCount bound', () => {
  it('keeps preview-count at its own 50-list bound, not the 200 attach cap', async () => {
    const ids = Array.from({ length: AUDIENCE_PREVIEW_MAX_LIST_IDS + 1 }, (_, i) => String(1000 + i));
    await controller.previewCount(buildReq({ listIds: ids }), buildRes(), next);
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'listIds' }]);
  });
});

describe('attachExisting', () => {
  const attached = {
    master: { listId: '501', name: 'Prospects', hubspotUrl: 'u' },
    suppressionListIds: ['201'],
    audience: { id: 'aud-2', briefId: 'brief-1', platform: 'hubspot', platformMasterListId: '501', status: 'built', version: 1 },
  };

  it('requires a brief and a master list id', async () => {
    await controller.attachExisting(buildReq({ masterListId: '501' }), buildRes(), next);
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'briefId' }]);

    const next2 = vi.fn();
    await controller.attachExisting(buildReq({ briefId: 'brief-1', masterListId: '  ' }), buildRes(), next2);
    expect(nextError(next2).toResponse()['errors']).toMatchObject([{ field: 'masterListId' }]);
    expect(proxyMethods.attachExisting).not.toHaveBeenCalled();
  });

  it.each([
    ['a non-string', 42],
    ['an over-long edition', 'x'.repeat(201)],
  ])('refuses %s currentRegistrantsEvent', async (_label, value) => {
    await controller.attachExisting(
      buildReq({ briefId: 'brief-1', masterListId: '501', suppressionListIds: ['201'], currentRegistrantsEvent: value }),
      buildRes(),
      next
    );

    expect(proxyMethods.attachExisting).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'currentRegistrantsEvent' }]);
  });

  it("accepts campaign-service's own per-array bound, not a narrower one", async () => {
    proxyMethods.attachExisting.mockResolvedValue(attached);
    const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => String(from + i));
    // 150 includes and 50 suppressions: each under the per-array cap, exactly the combined cap.
    await controller.attachExisting(
      buildReq({ briefId: 'brief-1', includeListIds: ids(1000, 150), suppressionListIds: ids(5000, AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS - 150) }),
      buildRes(),
      next
    );
    expect(next).not.toHaveBeenCalled();
    expect(proxyMethods.attachExisting).toHaveBeenCalledTimes(1);
    expect(AUDIENCE_ATTACH_MAX_LIST_IDS).toBe(200);
  });

  it('refuses includes and suppressions that together pass the combined cap, before the upstream call', async () => {
    const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => String(from + i));
    await controller.attachExisting(
      buildReq({ briefId: 'brief-1', includeListIds: ids(1000, 150), suppressionListIds: ids(5000, AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS - 149) }),
      buildRes(),
      next
    );
    expect(proxyMethods.attachExisting).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'suppressionListIds' }]);
    expect(JSON.stringify(nextError(next).toResponse())).toContain(`together cannot name more than ${AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS}`);
  });

  it('does not apply the combined cap to the single-master form, which campaign-service does not cap together', async () => {
    proxyMethods.attachExisting.mockResolvedValue(attached);
    const sup = Array.from({ length: AUDIENCE_ATTACH_MAX_LIST_IDS }, (_, i) => String(5000 + i));
    await controller.attachExisting(buildReq({ briefId: 'brief-1', masterListId: '501', suppressionListIds: sup }), buildRes(), next);
    expect(next).not.toHaveBeenCalled();
    expect(proxyMethods.attachExisting).toHaveBeenCalledTimes(1);
  });

  it('counts distinct ids on each side for the combined cap, as campaign-service does', async () => {
    proxyMethods.attachExisting.mockResolvedValue(attached);
    const sup = Array.from({ length: AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS - 1 }, (_, i) => String(5000 + i));
    await controller.attachExisting(buildReq({ briefId: 'brief-1', includeListIds: ['1000', '1000'], suppressionListIds: sup }), buildRes(), next);
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards a trimmed registrants edition on attach, and leaves a blank one out', async () => {
    proxyMethods.attachExisting.mockResolvedValue(attached);

    await controller.attachExisting(
      buildReq({ briefId: 'brief-1', masterListId: '501', suppressionListIds: ['201'], currentRegistrantsEvent: ' Synthetic Summit 2026 ' }),
      buildRes(),
      vi.fn()
    );
    expect(proxyMethods.attachExisting.mock.calls.at(-1)?.[2]).toMatchObject({ currentRegistrantsEvent: 'Synthetic Summit 2026' });

    await controller.attachExisting(
      buildReq({ briefId: 'brief-1', masterListId: '501', suppressionListIds: ['201'], currentRegistrantsEvent: '' }),
      buildRes(),
      vi.fn()
    );
    expect(proxyMethods.attachExisting.mock.calls.at(-1)?.[2]).not.toHaveProperty('currentRegistrantsEvent');
  });

  it('refuses a blank suppression id rather than attaching with less suppression', async () => {
    await controller.attachExisting(buildReq({ briefId: 'brief-1', masterListId: '501', suppressionListIds: ['201', ' '] }), buildRes(), next);

    expect(proxyMethods.attachExisting).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'suppressionListIds' }]);
  });

  // Every id here is forwarded upstream and a 201 audience row is created, so an unbounded array
  // is an unbounded upstream payload reachable by any campaign manager. REFUSED, not truncated:
  // dropping ids past a cap would record a send with less suppression than was asked for.
  it.each([
    [
      'too many suppression ids',
      { suppressionListIds: Array.from({ length: AUDIENCE_ATTACH_MAX_LIST_IDS + 1 }, (_unused, i) => `${i}`) },
      'suppressionListIds',
    ],
    ['an over-long suppression id', { suppressionListIds: ['2'.repeat(65)] }, 'suppressionListIds'],
    ['an over-long master list id', { masterListId: '5'.repeat(65) }, 'masterListId'],
    ['an over-long inclusion summary', { suppressionListIds: ['201'], inclusionSummary: 'x'.repeat(2_001) }, 'inclusionSummary'],
    // `?? []` replaced an explicit null before validation, so it attached with no suppression.
    ['a null suppression list', { suppressionListIds: null }, 'suppressionListIds'],
  ])('refuses %s', async (_label, overrides, field) => {
    await controller.attachExisting(buildReq({ briefId: 'brief-1', masterListId: '501', ...overrides }), buildRes(), next);

    expect(proxyMethods.attachExisting, 'an unbounded payload reached upstream').not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field }]);
  });

  it.each([
    ['the largest allowed selection', Array.from({ length: 50 }, (_unused, i) => `${i}`)],
    ['the longest allowed id', ['2'.repeat(64)]],
  ])('still accepts %s', async (_label, suppressionListIds) => {
    proxyMethods.attachExisting.mockResolvedValue(attached);

    await controller.attachExisting(buildReq({ briefId: 'brief-1', masterListId: '501', suppressionListIds }), buildRes(), next);

    expect(proxyMethods.attachExisting, 'a legitimate selection was refused').toHaveBeenCalledWith(
      expect.anything(),
      'tlf',
      expect.objectContaining({ suppressionListIds })
    );
  });

  it.each([
    ['attach', 'suppressionListIds'],
    ['compose', 'excludeListIds'],
  ])('refuses an OMITTED or empty exclusion field on %s: every send keeps a suppression list', async (kind, field) => {
    // The Audience tab's mandatory-suppression gate is enforced at the server boundary too, so a
    // direct API call cannot compose or attach an unsuppressed audience.
    for (const extra of [{}, { [field]: [] }]) {
      vi.mocked(next).mockClear();
      if (kind === 'attach') {
        await controller.attachExisting(buildReq({ briefId: 'brief-1', masterListId: '501', ...extra }), buildRes(), next);
      } else {
        await controller.composeMaster(buildReq({ listIds: ['10'], eventName: 'Synthetic Summit', ...extra }), buildRes(), next);
      }
      expect(nextError(next).toResponse()['errors']).toMatchObject([{ field }]);
      expect(JSON.stringify(nextError(next).toResponse())).toContain('at least one suppression list');
    }
    expect(proxyMethods.attachExisting).not.toHaveBeenCalled();
    expect(proxyMethods.composeMaster).not.toHaveBeenCalled();
  });

  it('forwards the trimmed request and answers 201', async () => {
    proxyMethods.attachExisting.mockResolvedValue(attached);
    const res = buildRes();

    await controller.attachExisting(
      buildReq({ briefId: ' brief-1 ', masterListId: ' 501 ', suppressionListIds: ['201'], inclusionSummary: 'Same lists as X' }),
      res,
      next
    );

    expect(proxyMethods.attachExisting).toHaveBeenCalledWith(expect.anything(), 'tlf', {
      briefId: 'brief-1',
      masterListId: '501',
      suppressionListIds: ['201'],
      inclusionSummary: 'Same lists as X',
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(attached);
  });

  // Several existing lists used as they are, with no master list: upstream sends to all of them.
  it('forwards several include lists in place of a master', async () => {
    proxyMethods.attachExisting.mockResolvedValue(attached);

    await controller.attachExisting(buildReq({ briefId: 'brief-1', includeListIds: [' 101 ', '102'], suppressionListIds: ['201'] }), buildRes(), next);

    expect(proxyMethods.attachExisting).toHaveBeenCalledWith(expect.anything(), 'tlf', {
      briefId: 'brief-1',
      includeListIds: ['101', '102'],
      suppressionListIds: ['201'],
    });
  });

  it.each([
    ['both a master and include lists', { masterListId: '501', includeListIds: ['101'] }, 'includeListIds'],
    ['neither a master nor include lists', {}, 'masterListId'],
    ['an empty include list', { includeListIds: [] }, 'includeListIds'],
    ['a blank include id', { includeListIds: ['101', ' '] }, 'includeListIds'],
    ['too many include ids', { includeListIds: Array.from({ length: AUDIENCE_ATTACH_MAX_LIST_IDS + 1 }, (_unused, i) => `${i}`) }, 'includeListIds'],
  ])('refuses %s', async (_label, overrides, field) => {
    await controller.attachExisting(buildReq({ briefId: 'brief-1', ...overrides }), buildRes(), next);

    expect(proxyMethods.attachExisting).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field }]);
  });
});

describe('runQa event name', () => {
  it('forwards a trimmed event name so the current-registrants check can run', async () => {
    proxyMethods.runQa.mockResolvedValue({ needsDisambiguation: true, candidates: [] });

    await controller.runQa(buildReq({ listRef: '10', eventName: '  KubeCon Japan 2026 ' }), buildRes(), next);

    expect(proxyMethods.runQa).toHaveBeenCalledWith(expect.anything(), 'tlf', {
      listRef: '10',
      targetsEu: false,
      targetsCa: false,
      eventName: 'KubeCon Japan 2026',
    });
  });

  it('omits a blank event name rather than sending one', async () => {
    proxyMethods.runQa.mockResolvedValue({ needsDisambiguation: true, candidates: [] });

    await controller.runQa(buildReq({ listRef: '10', eventName: '   ' }), buildRes(), next);

    expect(proxyMethods.runQa).toHaveBeenCalledWith(expect.anything(), 'tlf', { listRef: '10', targetsEu: false, targetsCa: false });
  });
});

// lfx-v2-campaign-service#244: the stage lets campaign-service set the current-registrants check
// aside for a Post-Event send, whose intended audience IS this edition's attendees.
describe('runQa stage', () => {
  it.each(['Post-Event', 'Registration Push'] as const)('forwards stage %s', async (stage) => {
    proxyMethods.runQa.mockResolvedValue({ needsDisambiguation: true, candidates: [] });

    await controller.runQa(buildReq({ listRef: '10', eventName: 'KubeCon Japan 2026', stage }), buildRes(), next);

    expect(proxyMethods.runQa).toHaveBeenCalledWith(expect.anything(), 'tlf', {
      listRef: '10',
      targetsEu: false,
      targetsCa: false,
      eventName: 'KubeCon Japan 2026',
      stage,
    });
  });

  it.each([
    ['absent', {}],
    ['empty', { stage: '' }],
  ])('omits the stage when it is %s', async (_label, extra) => {
    proxyMethods.runQa.mockResolvedValue({ needsDisambiguation: true, candidates: [] });

    await controller.runQa(buildReq({ listRef: '10', ...extra }), buildRes(), next);

    expect(proxyMethods.runQa).toHaveBeenCalledWith(expect.anything(), 'tlf', { listRef: '10', targetsEu: false, targetsCa: false });
  });

  it.each([
    ['a misspelt stage', 'Post Event'],
    ['a non-string stage', 7],
  ])('refuses %s rather than auditing the send as a registration push', async (_label, stage) => {
    await controller.runQa(buildReq({ listRef: '10', stage }), buildRes(), next);

    expect(proxyMethods.runQa).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'stage' }]);
  });
});

describe('custom audiences', () => {
  const criteria = { cities: [' Seoul '], countries: [], contactLocation: true, gateListId: '26716', propertyFilters: [] };

  it('interprets a request with its answers', async () => {
    proxyMethods.interpretCustom.mockResolvedValue({ criteria: {}, questions: [], notes: [] });

    await controller.interpretCustom(buildReq({ request: ' Seoul contacts ', answers: [{ questionId: 'mailability', answer: 'Stricter' }] }), buildRes(), next);

    expect(proxyMethods.interpretCustom).toHaveBeenCalledWith(expect.anything(), 'tlf', {
      request: 'Seoul contacts',
      answers: [{ questionId: 'mailability', answer: 'Stricter' }],
    });
  });

  it.each([
    ['an empty request', { request: '  ' }, 'request'],
    ['an over-long request', { request: 'x'.repeat(2001) }, 'request'],
    ['answers that are not an array', { request: 'x', answers: 'yes' }, 'answers'],
    ['a non-string answer', { request: 'x', answers: [{ answer: 1 }] }, 'answers'],
    ['a blank answer', { request: 'x', answers: [{ answer: '   ' }] }, 'answers'],
    ['an over-long question id (refused, never cut)', { request: 'x', answers: [{ answer: 'a', questionId: 'q'.repeat(65) }] }, 'answers'],
    ['an over-long question', { request: 'x', answers: [{ answer: 'a', question: 'q'.repeat(501) }] }, 'answers'],
    ['more than 12 answers', { request: 'x', answers: Array.from({ length: 13 }, () => ({ answer: 'a' })) }, 'answers'],
  ])('refuses %s before calling the model', async (_label, body, field) => {
    await controller.interpretCustom(buildReq(body), buildRes(), next);

    expect(proxyMethods.interpretCustom).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field }]);
  });

  it('forwards an event URL for an event audience after the SSRF pre-check', async () => {
    proxyMethods.interpretCustom.mockResolvedValue({ criteria: {}, questions: [], notes: [], similar: [] });

    await controller.interpretCustom(buildReq({ request: 'Plan it', eventUrl: ' https://events.example.org/x ' }), buildRes(), next);

    expect(validateScrapeUrl).toHaveBeenCalledWith('https://events.example.org/x');
    expect(proxyMethods.interpretCustom.mock.calls[0][2]).toMatchObject({ eventUrl: 'https://events.example.org/x' });
  });

  it('refuses an event URL the SSRF guard rejects, before calling the model', async () => {
    scrapeUrl.mockRejectedValueOnce(new Error('private address'));

    await controller.interpretCustom(buildReq({ request: 'Plan it', eventUrl: 'http://10.0.0.1/' }), buildRes(), next);

    expect(proxyMethods.interpretCustom).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'eventUrl' }]);
  });

  it('accepts every operator and speaker scope the UI offers', async () => {
    proxyMethods.previewCustom.mockResolvedValue({ name: 'n', criteria, branchCount: 1, warnings: [] });
    const propertyFilters = AUDIENCE_CUSTOM_OPERATORS.map((o) => ({ property: 'jobtitle', operator: o.value, values: [] }));

    for (const scope of AUDIENCE_SPEAKER_SCOPES) {
      await controller.previewCustom(
        buildReq({ criteria: { ...criteria, propertyFilters, speakers: { scope: scope.key, eventNames: [] } } }),
        buildRes(),
        next
      );
    }

    expect(proxyMethods.previewCustom).toHaveBeenCalledTimes(AUDIENCE_SPEAKER_SCOPES.length);
  });

  it('rebuilds previewed criteria from checked fields only', async () => {
    proxyMethods.previewCustom.mockResolvedValue({ name: 'n', criteria, branchCount: 2, warnings: [] });

    await controller.previewCustom(buildReq({ criteria: { ...criteria, injected: 'filterBranch' } }), buildRes(), next);

    const sent = proxyMethods.previewCustom.mock.calls[0][2];
    expect(sent.criteria).not.toHaveProperty('injected');
    expect(sent.criteria.cities).toEqual(['Seoul']);
    expect(sent.criteria.eventRegistered, 'an omitted flag is false, never undefined').toBe(false);
  });

  it.each([
    ['a non-object criteria', { criteria: [] }, 'criteria'],
    ['a string flag', { criteria: { ...criteria, contactLocation: 'true' } }, 'contactLocation'],
    [
      'a property name with spaces',
      { criteria: { ...criteria, propertyFilters: [{ property: 'job title', operator: 'contains', values: ['x'] }] } },
      'propertyFilters',
    ],
    ['an unknown operator', { criteria: { ...criteria, propertyFilters: [{ property: 'jobtitle', operator: 'like', values: [] }] } }, 'propertyFilters'],
    ['an unknown speaker scope', { criteria: { ...criteria, speakers: { scope: 'future', eventNames: [] } } }, 'speakers'],
    ['too many cities', { criteria: { ...criteria, cities: Array.from({ length: 26 }, (_u, i) => `c${i}`) } }, 'cities'],
    ['a non-string name', { criteria, name: 5 }, 'name'],
    // 200 is HubSpot's list-search limit; upstream refuses a longer explicit name rather than cut it.
    ['an over-long name', { criteria, name: 'n'.repeat(201) }, 'name'],
    [
      'more than 10 filters',
      { criteria: { ...criteria, propertyFilters: Array.from({ length: 11 }, () => ({ property: 'jobtitle', operator: 'is_known', values: [] })) } },
      'propertyFilters',
    ],
    [
      'more than 25 filter values',
      { criteria: { ...criteria, propertyFilters: [{ property: 'jobtitle', operator: 'is_any_of', values: Array.from({ length: 26 }, (_u, i) => `v${i}`) }] } },
      'propertyFilters',
    ],
    [
      'more than 10 page URLs (upstream caps them at 10)',
      { criteria: { ...criteria, pageViewUrls: Array.from({ length: 11 }, (_u, i) => `https://e.org/p${i}`) } },
      'pageViewUrls',
    ],
    ['an over-long label (refused, never silently cut)', { criteria: { ...criteria, label: 'l'.repeat(201) } }, 'label'],
    ['an over-long gate list id', { criteria: { ...criteria, gateListId: '1'.repeat(65) } }, 'gateListId'],
    ['an over-long speakers list id', { criteria: { ...criteria, speakers: { scope: 'current', eventNames: [], listId: '1'.repeat(65) } } }, 'speakers'],
  ])('refuses %s without reaching the create', async (_label, body, field) => {
    await controller.createCustom(buildReq(body), buildRes(), next);

    expect(proxyMethods.createCustom).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field }]);
  });

  it('answers a created list with 201', async () => {
    const created = { listId: '7777', name: 'Seoul', hubspotUrl: 'https://app.hubspot.com/x/7777' };
    proxyMethods.createCustom.mockResolvedValue(created);
    const res = buildRes();

    await controller.createCustom(buildReq({ criteria, name: ' Seoul ' }), res, next);

    expect(proxyMethods.createCustom.mock.calls[0][2].name).toBe('Seoul');
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(created);
  });

  it('answers an unconfirmed create with 502 and the name to search for, never a retryable error', async () => {
    proxyMethods.createCustom.mockRejectedValue(new AudienceComposePartialError('unconfirmed', undefined, undefined, 'Seoul test'));
    const res = buildRes();

    await controller.createCustom(buildReq({ criteria }), res, next);

    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.json).toHaveBeenCalledWith({ masterName: 'Seoul test', error: 'unconfirmed' });
    expect(next).not.toHaveBeenCalled();
  });
});

describe('brand master lists', () => {
  it('passes the master lists through, and refuses a blank or over-long brand before reaching the plan', async () => {
    const lists = [{ listId: '26716', name: '26Q2 - The Linux Foundation - Master-list', hubspotUrl: 'https://app.hubspot.com/x/26716' }];
    proxyMethods.listMasterLists.mockResolvedValue(lists);
    const res = buildRes();
    await controller.listMasterLists(buildReq(), res, next);
    expect(res.json).toHaveBeenCalledWith(lists);

    await controller.planBrandMaster(buildReq({}, { brand: '   ' }), buildRes(), next);
    expect(proxyMethods.planBrandMaster).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'brand' }]);

    const localNext = vi.fn();
    await controller.planBrandMaster(buildReq({}, { brand: 'x'.repeat(65) }), buildRes(), localNext);
    expect(proxyMethods.planBrandMaster).not.toHaveBeenCalled();
    expect(vi.mocked(localNext).mock.calls[0]?.[0]).toBeInstanceOf(ServiceValidationError);
  });

  it('plans by the trimmed brand', async () => {
    const plan = { brand: 'CNCF', name: '26Q4 - CNCF - Master-list', ready: true, components: [] };
    proxyMethods.planBrandMaster.mockResolvedValue(plan);
    const res = buildRes();

    await controller.planBrandMaster(buildReq({}, { brand: ' CNCF ' }), res, next);

    expect(proxyMethods.planBrandMaster).toHaveBeenCalledWith(expect.anything(), 'tlf', 'CNCF');
    expect(res.json).toHaveBeenCalledWith(plan);
  });

  it('creates by the trimmed brand, and answers an unconfirmed create with 502 and the name to search for', async () => {
    const result = {
      list: { listId: '7777', name: '26Q4 - CNCF - Master-list', hubspotUrl: 'https://app.hubspot.com/x/7777' },
      created: true,
      plan: { brand: 'CNCF', name: '26Q4 - CNCF - Master-list', ready: true, components: [] },
    };
    proxyMethods.createBrandMaster.mockResolvedValue(result);
    const res = buildRes();
    await controller.createBrandMaster(buildReq({ brand: ' CNCF ' }), res, next);
    expect(proxyMethods.createBrandMaster).toHaveBeenCalledWith(expect.anything(), 'tlf', 'CNCF');
    expect(res.json).toHaveBeenCalledWith(result);

    await controller.createBrandMaster(buildReq({ brand: 7 }), buildRes(), next);
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'brand' }]);

    proxyMethods.createBrandMaster.mockRejectedValue(new AudienceComposePartialError('unconfirmed', undefined, undefined, '26Q4 - CNCF - Master-list'));
    const partialRes = buildRes();
    const localNext = vi.fn();
    await controller.createBrandMaster(buildReq({ brand: 'CNCF' }), partialRes, localNext);
    expect(partialRes.status).toHaveBeenCalledWith(502);
    expect(partialRes.json).toHaveBeenCalledWith({ masterName: '26Q4 - CNCF - Master-list', error: 'unconfirmed' });
    expect(localNext).not.toHaveBeenCalled();
  });
});

describe('runQa send-time suppression', () => {
  it('forwards the send-time suppression lists', async () => {
    proxyMethods.runQa.mockResolvedValue({ needsDisambiguation: true, candidates: [] });

    await controller.runQa(buildReq({ listRef: '31594', sendSuppressionListIds: ['201', ' 202 '] }), buildRes(), next);

    expect(proxyMethods.runQa.mock.calls.at(-1)?.[2]).toMatchObject({ sendSuppressionListIds: ['201', '202'] });
  });

  it('refuses a malformed list of send-time suppressions', async () => {
    await controller.runQa(buildReq({ listRef: '31594', sendSuppressionListIds: '201' }), buildRes(), next);

    expect(proxyMethods.runQa).not.toHaveBeenCalled();
    expect(nextError(next).toResponse()['errors']).toMatchObject([{ field: 'sendSuppressionListIds' }]);
  });
});
