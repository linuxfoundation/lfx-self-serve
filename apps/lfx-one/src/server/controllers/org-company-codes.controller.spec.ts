// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/org-company-codes.service', () => ({ OrgCompanyCodesService: class {} }));
vi.mock('../services/org-lens-events.service', () => ({ OrgLensEventsService: class {} }));
vi.mock('../services/event-uid-resolver.service', () => ({ EventUidResolver: class {} }));
vi.mock('../services/access-check.service', () => ({ AccessCheckService: class {} }));
vi.mock('../services/launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({}) } }));
vi.mock('../helpers/org-lens-edit-access.helper', () => ({ resolveOrgLensEdit: vi.fn() }));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { ResourceNotFoundError, ServiceValidationError } from '../errors';
import { logger } from '../services/logger.service';
import { OrgCompanyCodesController } from './org-company-codes.controller';

const ORG = '0014100000Te2QKAAZ';
const KEY = '0b9f6a1e-4c1d-4e0a-9d7e-111111111111';
const service = {
  list: vi.fn(),
  reveal: vi.fn(),
  domains: vi.fn(),
  shares: vi.fn(),
  share: vi.fn(),
  eventShareSummary: vi.fn(),
  eventShares: vi.fn(),
  shareEvent: vi.fn(),
};
const events = { getRegisterSlug: vi.fn() };
const resolver = { resolveDetailed: vi.fn() };
const controller = new OrgCompanyCodesController(service, { isFlagEnabled: vi.fn() }, { checkSingleAccessStrict: vi.fn() }, events, resolver);

function call(body: unknown = { emails: ['dana@acme.example'] }, params: Record<string, string> = { orgUid: ORG, eventId: 'evt-1' }, key = KEY) {
  const req = { params, body, get: () => key } as never;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  return { req, res, next: vi.fn() };
}

describe('OrgCompanyCodesController event shares (#7832)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    events.getRegisterSlug.mockResolvedValue({ slug: 'acme-summit' });
    resolver.resolveDetailed.mockResolvedValue({ kind: 'found', value: { eventUid: 'evt-1' } });
    service.shareEvent.mockResolvedValue({ sent: ['dana@acme.example'], refused: [] });
  });

  it('shares with the slug it derived, never one from the body, and logs counts only', async () => {
    const { req, res, next } = call({ emails: ['dana@acme.example'], message: ' hi ', event_slug: 'spoofed' });
    await controller.shareEvent(req, res as never, next);
    expect(service.shareEvent).toHaveBeenCalledWith(req, ORG, 'evt-1', KEY, { emails: ['dana@acme.example'], message: 'hi' }, 'acme-summit');
    expect(JSON.stringify(vi.mocked(logger.success).mock.calls.map((args) => args.slice(1)))).not.toContain('dana@');
  });

  it.each([
    ['now names another edition', { kind: 'found', value: { eventUid: 'evt-2' } }],
    ['resolves to nothing', { kind: 'none' }],
  ])('leaves out a page slug that %s, so the link uses the event ID', async (_name, resolution) => {
    resolver.resolveDetailed.mockResolvedValue(resolution);
    const { req, res, next } = call();
    await controller.shareEvent(req, res as never, next);
    expect(service.shareEvent.mock.calls[0][5]).toBeUndefined();
  });

  it("refuses an event that is not the company's", async () => {
    events.getRegisterSlug.mockResolvedValue(null);
    const { req, res, next } = call();
    await controller.shareEvent(req, res as never, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    expect(service.shareEvent).not.toHaveBeenCalled();
  });

  it.each([
    ['a bad key', { emails: ['dana@acme.example'] }, { orgUid: ORG, eventId: 'evt-1' }, 'nope'],
    ['no addresses', { emails: [] }, { orgUid: ORG, eventId: 'evt-1' }, KEY],
    ['a bad event ID', { emails: ['dana@acme.example'] }, { orgUid: ORG, eventId: '../x' }, KEY],
  ])('refuses %s', async (_name, body, params, key) => {
    const { req, res, next } = call(body, params, key);
    await controller.shareEvent(req, res as never, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect(service.shareEvent).not.toHaveBeenCalled();
  });

  it('answers the history and the counts', async () => {
    service.eventShares.mockResolvedValue({ shares: [] });
    service.eventShareSummary.mockResolvedValue({ sharingAvailable: false, events: [] });
    const history = call();
    await controller.eventShares(history.req, history.res as never, history.next);
    expect(history.res.json).toHaveBeenCalledWith({ shares: [] });
    const summary = call(undefined, { orgUid: ORG });
    await controller.eventShareSummary(summary.req, summary.res as never, summary.next);
    expect(summary.res.json).toHaveBeenCalledWith({ sharingAvailable: false, events: [] });
  });

  it('still shares, with the event ID in the link, when the slug cannot be checked', async () => {
    resolver.resolveDetailed.mockRejectedValue(new Error('down'));
    const { req, res, next } = call();
    await controller.shareEvent(req, res as never, next);
    expect(service.shareEvent.mock.calls[0][5]).toBeUndefined();
    expect(next).not.toHaveBeenCalled();
  });
});
