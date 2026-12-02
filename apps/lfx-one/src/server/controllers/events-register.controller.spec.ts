// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const registerMock = vi.fn();
let emailStub: string | null = 'session@example.com';

vi.mock('../services/event-registration.service', () => ({
  EventRegistrationService: class {
    public register = registerMock;
    public getPageSetup = vi.fn();
  },
}));
vi.mock('../services/events.service', () => ({ EventsService: class {} }));
vi.mock('../services/certificate.service', () => ({ CertificateService: class {} }));
vi.mock('../services/visa-letter.service', () => ({ VisaLetterService: class {} }));
vi.mock('../services/persona-detection.service', () => ({ PersonaDetectionService: class {} }));
vi.mock('../services/user.service', () => ({ UserService: class {} }));
vi.mock('../helpers/event-registrant.helper', () => ({ resolveEventRegistrant: vi.fn() }));
vi.mock('../utils/auth-helper', () => ({ getEffectiveEmail: () => emailStub, getEffectiveName: () => null, getEffectiveUsername: () => 'lfid-user' }));
vi.mock('../services/logger.service', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), startOperation: vi.fn(() => 0), success: vi.fn() },
}));

import { EventsController } from './events.controller';

const makeReq = (body: unknown, slug = 'test-one-page-form-2027'): Request =>
  ({ params: { slug }, body, oidc: { user: { given_name: 'Sess', family_name: 'Ion', name: 'Sess Ion' } } }) as unknown as Request;

describe('EventsController.registerForEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    emailStub = 'session@example.com';
    registerMock.mockResolvedValue({ confirmationNumber: 'C1', attendeeId: 'a1' });
  });

  it('uses the session email and ignores any email in the body', async () => {
    const res = { json: vi.fn() } as unknown as Response;
    const next = vi.fn();
    await new EventsController().registerForEvent(makeReq({ email: 'attacker@example.com', answers: [] }), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(registerMock.mock.calls[0][2]).toEqual({ email: 'session@example.com', firstName: 'Sess', lastName: 'Ion', username: 'lfid-user' });
    expect(res.json).toHaveBeenCalledWith({ confirmationNumber: 'C1', attendeeId: 'a1' });
  });

  it('rejects an unauthenticated session before touching the service', async () => {
    emailStub = null;
    const next = vi.fn();
    await new EventsController().registerForEvent(makeReq({}), { json: vi.fn() } as unknown as Response, next);
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 401 });
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid slug', async () => {
    const next = vi.fn();
    await new EventsController().registerForEvent(makeReq({}, 'Bad Slug!'), { json: vi.fn() } as unknown as Response, next);
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 400 });
    expect(registerMock).not.toHaveBeenCalled();
  });
});
