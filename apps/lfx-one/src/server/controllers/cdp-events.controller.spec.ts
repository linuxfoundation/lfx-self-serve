// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The helper chain reaches Angular's partially-compiled @angular/common, so the JIT compiler is loaded first.
import '@angular/compiler';

import { CDP_OVERVIEW_COMPANY_LOCALS_KEY, CDP_VIEW_OUTCOME_LOCALS_KEY, ORG_EVENTS_COMPANY_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getOrgEvents, getEventSpeakers, source } = vi.hoisted(() => ({ getOrgEvents: vi.fn(), getEventSpeakers: vi.fn(), source: { value: '' } }));

vi.mock('../services/org-lens-events.service', () => ({
  OrgLensEventsService: class {
    public constructor(eventsSource: string) {
      source.value = eventsSource;
    }
    public getOrgEvents = (...args: unknown[]) => getOrgEvents(...args);
    public getEventSpeakers = (...args: unknown[]) => getEventSpeakers(...args);
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { ServiceValidationError } from '../errors';
import { CdpEventsController } from './cdp-events.controller';

const COMPANY = { cdpId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', name: 'Acme' };

function response() {
  return {
    locals: { [CDP_OVERVIEW_COMPANY_LOCALS_KEY]: COMPANY } as Record<string, unknown>,
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
}

describe('CdpEventsController', () => {
  beforeEach(() => {
    getOrgEvents.mockReset();
    getEventSpeakers.mockReset();
  });

  it('reads the CDP twin tables, keyed by the admitted company', async () => {
    const value = { data: [], total: 0, pageSize: 10, offset: 0 };
    getOrgEvents.mockResolvedValue(value);
    const res = response();
    const next = vi.fn();

    await new CdpEventsController().getEvents(
      { query: { isPast: 'true', status: 'speaker-accepted' } } as unknown as Request,
      res as unknown as Response,
      next as unknown as NextFunction
    );

    expect(source.value).toBe('cdp');
    expect(getOrgEvents).toHaveBeenCalledWith(expect.anything(), COMPANY.cdpId, expect.objectContaining({ isPast: true, status: 'speaker-accepted' }));
    expect(res.json).toHaveBeenCalledWith(value);
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('ok');
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ['submitted talks, which are not measured', { status: 'speaker-submitted' }],
    ['sponsorship, which is not measured', { status: 'event-sponsor' }],
    ['a roll-up company filter', { [ORG_EVENTS_COMPANY_QUERY_PARAM]: 'acct-1' }],
  ])('refuses a filter on %s with a validation error and reads nothing', async (_label, query) => {
    const next = vi.fn();

    await new CdpEventsController().getEvents({ query } as unknown as Request, response() as unknown as Response, next as unknown as NextFunction);

    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(getOrgEvents).not.toHaveBeenCalled();
  });

  it('answers a failed read as 503 SECTION_COULD_NOT_LOAD, never an empty list', async () => {
    getEventSpeakers.mockRejectedValue(new Error('Object does not exist: CDP_EVENT_PARTICIPATION'));
    const res = response();

    await new CdpEventsController().getSpeakers(
      { params: { eventId: 'evt-1' }, query: {} } as unknown as Request,
      res as unknown as Response,
      vi.fn() as unknown as NextFunction
    );

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ code: 'SECTION_COULD_NOT_LOAD' });
    expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('could_not_load');
  });
});
