// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Same reason as orgs.route.spec.ts: the import graph can reach Angular's partially-compiled
// @angular/common, which needs the JIT compiler under vitest.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Router-level coverage that the visa letter stays open while impersonating: the service resolves the
 * letter with the target's token, so an impersonating admin downloads the target's letter.
 */

const eventsHandler = vi.fn((_req: express.Request, res: express.Response) => {
  res.status(200).end();
});

vi.mock('../controllers/events.controller', () => ({
  EventsController: class {
    public getVisaLetter = eventsHandler;
    public getCertificate = eventsHandler;
    public getTravelFundOnlinePresence = eventsHandler;
    public getTravelFundEmails = eventsHandler;
    public submitTravelFundApplication = eventsHandler;
    public findOrganizationsByDomain = eventsHandler;
    public createOrganization = eventsHandler;
  },
}));
const registrationHandler = vi.fn((_req: express.Request, res: express.Response) => {
  res.status(200).end();
});
vi.mock('../controllers/event-service-registration.controller', () => ({
  EventServiceRegistrationController: class {
    public getSetup = registrationHandler;
    public register = registrationHandler;
    public registerOnBehalf = registrationHandler;
    public checkDiscount = registrationHandler;
    public getStatus = registrationHandler;
    public cancel = registrationHandler;
  },
}));
let impersonatingStub = false;
const { orgCreateRateLimiter } = vi.hoisted(() => ({
  orgCreateRateLimiter: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()),
}));
vi.mock('../middleware/rate-limit.middleware', () => ({ orgCreateRateLimiter }));
vi.mock('../utils/auth-helper', () => ({ isImpersonating: () => impersonatingStub }));
vi.mock('../services/logger.service', () => ({
  logger: {
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    startOperation: vi.fn(() => Date.now()),
    success: vi.fn(),
  },
}));

const eventsRouter = (await import('./events.route')).default;

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use('/api/events', eventsRouter);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
  impersonatingStub = true;
});

describe('events router — visa letter while impersonating', () => {
  it('serves the visa letter while impersonating', async () => {
    const res = await fetch(`${baseUrl}/api/events/visa-letter?eventId=evt-1`);

    expect(res.status).toBe(200);
    expect(eventsHandler).toHaveBeenCalledTimes(1);
  });

  it('serves the visa letter when not impersonating', async () => {
    impersonatingStub = false;

    const res = await fetch(`${baseUrl}/api/events/visa-letter?eventId=evt-1`);

    expect(res.status).toBe(200);
    expect(eventsHandler).toHaveBeenCalledTimes(1);
  });

  it('keeps the certificate open while impersonating', async () => {
    const res = await fetch(`${baseUrl}/api/events/certificate?eventId=evt-1`);

    expect(res.status).toBe(200);
    expect(eventsHandler).toHaveBeenCalledTimes(1);
  });
});

describe('events router — travel fund application while impersonating', () => {
  // Filed against the operator's Salesforce record with the impersonated user's GitHub account, so refused (#6807).
  it('refuses to submit a travel fund application while impersonating', async () => {
    const res = await fetch(`${baseUrl}/api/events/travel-fund-applications`, { method: 'POST' });

    expect(res.status).not.toBe(200);
    expect(eventsHandler).not.toHaveBeenCalled();
  });

  it('submits a travel fund application when not impersonating', async () => {
    impersonatingStub = false;

    const res = await fetch(`${baseUrl}/api/events/travel-fund-applications`, { method: 'POST' });

    expect(res.status).toBe(200);
    expect(eventsHandler).toHaveBeenCalledTimes(1);
  });

  it('reads the travel fund emails', async () => {
    const res = await fetch(`${baseUrl}/api/events/travel-fund-emails`);

    expect(res.status).toBe(200);
    expect(eventsHandler).toHaveBeenCalledTimes(1);
  });

  it('still reads the online presence while impersonating', async () => {
    const res = await fetch(`${baseUrl}/api/events/travel-fund-online-presence`);

    expect(res.status).toBe(200);
    expect(eventsHandler).toHaveBeenCalledTimes(1);
  });
});

describe('events router — native registration while impersonating', () => {
  // The setup and status reads return the target's confirmation number (a check-in credential), so every register route refuses impersonation.
  it.each([
    ['GET', '/api/events/summit/register/setup'],
    ['GET', '/api/events/summit/register/status/reg-1'],
    ['POST', '/api/events/summit/register'],
    ['POST', '/api/events/summit/register/on-behalf'],
    ['POST', '/api/events/summit/register/discount-check'],
    ['DELETE', '/api/events/summit/register/reg-1'],
  ])('refuses %s %s while impersonating, without reaching the controller', async (method, path) => {
    const res = await fetch(`${baseUrl}${path}`, { method });

    expect(res.status).not.toBe(200);
    expect(registrationHandler).not.toHaveBeenCalled();
  });

  it.each([
    ['GET', '/api/events/summit/register/setup'],
    ['GET', '/api/events/summit/register/status/reg-1'],
    ['POST', '/api/events/summit/register'],
    ['POST', '/api/events/summit/register/on-behalf'],
    ['POST', '/api/events/summit/register/discount-check'],
    ['DELETE', '/api/events/summit/register/reg-1'],
  ])('serves %s %s when not impersonating', async (method, path) => {
    impersonatingStub = false;

    const res = await fetch(`${baseUrl}${path}`, { method });

    expect(res.status).toBe(200);
    expect(registrationHandler).toHaveBeenCalledTimes(1);
  });
});

describe('events router — adding a company while impersonating', () => {
  // The company is created in organization-service under the caller's identity, so an impersonated session can't add one (#7177).
  it('refuses to create a company while impersonating', async () => {
    const res = await fetch(`${baseUrl}/api/events/create-organization`, { method: 'POST' });

    expect(res.status).not.toBe(200);
    expect(eventsHandler).not.toHaveBeenCalled();
  });

  it('creates a company when not impersonating, through the per-user rate limit', async () => {
    impersonatingStub = false;

    const res = await fetch(`${baseUrl}/api/events/create-organization`, { method: 'POST' });

    expect(res.status).toBe(200);
    expect(orgCreateRateLimiter).toHaveBeenCalledTimes(1);
    expect(eventsHandler).toHaveBeenCalledTimes(1);
  });

  it('keeps the domain check open while impersonating, since it only reads', async () => {
    const res = await fetch(`${baseUrl}/api/events/organizations-by-domain?website=acme-motors.example`);

    expect(res.status).toBe(200);
    expect(eventsHandler).toHaveBeenCalledTimes(1);
  });
});
