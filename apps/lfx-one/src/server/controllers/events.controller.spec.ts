// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MAX_EVENTS_PAGE_SIZE, MAX_SNOWFLAKE_PAGINATION_PAGE, TRAVEL_FUND_EMAIL_NOT_VERIFIED_ERROR } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { ServiceValidationError } from '../errors';

const {
  getEffectiveEmail,
  getTravelFundEvents,
  getTravelFundOnlinePresence,
  getOpenTravelFundEvent,
  submitTravelFundApplication,
  getVisaRequestEventId,
  submitVisaRequestApplication,
  getMyEvents,
  getRecommendedEvents,
  getEvents,
  getVisaRequests,
  getTravelFundRequests,
  getEventOrganizations,
  getAffiliatedProjectSlugs,
  getAffiliatedProjectSlugsOrThrow,
  generateVisaLetter,
  resolveEventRegistrant,
  listWorkspaceEventIds,
  foundationRows,
  isFlagEnabled,
  getPersonas,
  getDashboardAccessReason,
  resolveVerifiedUserEmails,
  findOrganizationsByDomain,
  createOrganization,
  logger,
} = vi.hoisted(() => ({
  getEffectiveEmail: vi.fn(() => 'user@example.com'),
  getTravelFundEvents: vi.fn(),
  getTravelFundOnlinePresence: vi.fn(),
  getOpenTravelFundEvent: vi.fn(),
  submitTravelFundApplication: vi.fn(),
  getVisaRequestEventId: vi.fn(),
  submitVisaRequestApplication: vi.fn(),
  getMyEvents: vi.fn(),
  getRecommendedEvents: vi.fn(),
  getEvents: vi.fn(),
  getVisaRequests: vi.fn(),
  getTravelFundRequests: vi.fn(),
  getEventOrganizations: vi.fn(),
  getAffiliatedProjectSlugs: vi.fn(),
  getAffiliatedProjectSlugsOrThrow: vi.fn(),
  generateVisaLetter: vi.fn(),
  resolveEventRegistrant: vi.fn(async (_req: unknown, _userService: unknown, email: string) => ({ email, userId: 'sfid-1' })),
  listWorkspaceEventIds: vi.fn(),
  foundationRows: vi.fn(),
  isFlagEnabled: vi.fn(),
  getPersonas: vi.fn(),
  getDashboardAccessReason: vi.fn(),
  resolveVerifiedUserEmails: vi.fn(async () => ['user@example.com', 'alt@example.org']),
  findOrganizationsByDomain: vi.fn(),
  createOrganization: vi.fn(),
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

// validation.helper imports `@lfx-one/shared/utils`, whose barrel pulls Angular; see validation.helper.spec.ts.
// The real pagination parsing is what runs here; the date parser comes from its Angular-free module.
vi.mock('@lfx-one/shared/utils', async () => {
  const { parseIsoDateAsUtcMidnight } = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/date-time.utils')>(
    '../../../../../packages/shared/src/utils/date-time.utils'
  );
  // The real company website rule, so the controller refuses exactly what the dialog refuses.
  const { isValidCompanyWebsite } = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/event.utils')>(
    '../../../../../packages/shared/src/utils/event.utils'
  );
  return { isValidCompanyWebsite, parseIsoDateAsUtcMidnight };
});
vi.mock('../services/events.service', () => ({
  EventsService: class {
    public getMyEvents = getMyEvents;
    public getRecommendedEvents = getRecommendedEvents;
    public getTravelFundEvents = getTravelFundEvents;
    public getTravelFundOnlinePresence = getTravelFundOnlinePresence;
    public getOpenTravelFundEvent = getOpenTravelFundEvent;
    public submitTravelFundApplication = submitTravelFundApplication;
    public getVisaRequestEventId = getVisaRequestEventId;
    public submitVisaRequestApplication = submitVisaRequestApplication;
    public getEvents = getEvents;
    public getVisaRequests = getVisaRequests;
    public getTravelFundRequests = getTravelFundRequests;
    public getEventOrganizations = getEventOrganizations;
    public findOrganizationsByDomain = findOrganizationsByDomain;
    public createOrganization = createOrganization;
  },
}));
vi.mock('../services/certificate.service', () => ({ CertificateService: class {} }));
vi.mock('../services/visa-letter.service', () => ({
  VisaLetterService: class {
    public generateVisaLetter = generateVisaLetter;
  },
}));
vi.mock('../services/persona-detection.service', () => ({
  PersonaDetectionService: class {
    public getAffiliatedProjectSlugs = getAffiliatedProjectSlugs;
    public getAffiliatedProjectSlugsOrThrow = getAffiliatedProjectSlugsOrThrow;
    public getPersonas = getPersonas;
  },
}));
vi.mock('../services/event-workspace.service', () => ({
  EventWorkspaceService: class {
    public listWorkspaceEventIds = listWorkspaceEventIds;
  },
}));
vi.mock('../services/event-service-events.service', () => ({
  EventServiceEventsService: class {
    public foundationRows = foundationRows;
  },
}));
vi.mock('../services/launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled }) } }));
vi.mock('../helpers/dashboard-access.helper', () => ({ getDashboardAccessReason }));
vi.mock('../services/logger.service', () => ({ logger }));
vi.mock('../services/user.service', () => ({ UserService: class {} }));
vi.mock('../helpers/event-registrant.helper', () => ({ resolveEventRegistrant }));
vi.mock('../helpers/user-emails.helper', () => ({ resolveVerifiedUserEmails }));
vi.mock('../services/email-verification.service', () => ({ EmailVerificationService: class {} }));
vi.mock('../utils/auth-helper', () => ({ getEffectiveEmail, getEffectiveName: () => 'User' }));

import { EventsController } from './events.controller';

type Handler = (controller: EventsController, req: Request, res: Response, next: NextFunction) => Promise<void>;

function buildReq(query: Record<string, unknown>): Request {
  return { params: {}, query, path: '/test' } as unknown as Request;
}

function buildRes(): Response {
  const res = { setHeader: vi.fn(), json: vi.fn(), send: vi.fn(), status: vi.fn() };
  res.status.mockReturnValue(res);
  return res as unknown as Response;
}

// [endpoint, service mock, index of the options argument, handler]
const endpoints: [string, Mock, number, Handler][] = [
  ['getMyEvents', getMyEvents, 2, (c, req, res, next) => c.getMyEvents(req, res, next)],
  ['getEvents', getEvents, 1, (c, req, res, next) => c.getEvents(req, res, next)],
  ['getVisaRequests', getVisaRequests, 2, (c, req, res, next) => c.getVisaRequests(req, res, next)],
  ['getTravelFundRequests', getTravelFundRequests, 2, (c, req, res, next) => c.getTravelFundRequests(req, res, next)],
];

describe('EventsController Foundation scope', () => {
  const controller = new EventsController();

  beforeEach(() => {
    vi.clearAllMocks();
    getEventOrganizations.mockResolvedValue({ data: ['Example Foundation'] });
    getAffiliatedProjectSlugs.mockResolvedValue(['alpha']);
  });

  it.each([
    ['true', true],
    ['false', false],
    [undefined, false],
    ['TRUE', false],
    [['true'], false],
    [true, false],
  ])('parses registeredOnly=%j strictly', async (raw, expected) => {
    const next = vi.fn();
    const res = buildRes();
    await controller.getEventOrganizations(buildReq({ isPast: 'false', registeredOnly: raw }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(getEventOrganizations.mock.calls[0][2]).toMatchObject({ isPast: false, registeredOnly: expected });
    expect(res.json).toHaveBeenCalledWith({ data: ['Example Foundation'] });
    if (expected) expect(getAffiliatedProjectSlugs).not.toHaveBeenCalled();
    else expect(getEventOrganizations.mock.calls[0][2].affiliatedProjectSlugs).toEqual(['alpha']);
  });

  it('does not look up affiliations for Past', async () => {
    await controller.getEventOrganizations(buildReq({ isPast: 'true', registeredOnly: 'true', projectName: 'Example Foundation' }), buildRes(), vi.fn());

    expect(getAffiliatedProjectSlugs).not.toHaveBeenCalled();
    expect(getEventOrganizations.mock.calls[0][2]).toMatchObject({ isPast: true, projectName: 'Example Foundation' });
  });
});

describe('EventsController.getTravelFundEvents', () => {
  const controller = new EventsController();

  beforeEach(() => {
    vi.clearAllMocks();
    getTravelFundEvents.mockResolvedValue({ data: [], total: 0 });
  });

  it('rejects an unauthenticated request without querying', async () => {
    getEffectiveEmail.mockReturnValueOnce(undefined as never);
    const next = vi.fn();

    await controller.getTravelFundEvents(buildReq({}), buildRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(getTravelFundEvents).not.toHaveBeenCalled();
  });

  it('passes the filters through without registration scoping', async () => {
    const res = buildRes();

    await controller.getTravelFundEvents(buildReq({ eventId: 'evt-1', searchQuery: ' summit ', country: 'China' }), res, vi.fn());

    expect(getTravelFundEvents.mock.calls[0][1]).toMatchObject({ eventId: 'evt-1', searchQuery: 'summit', country: 'China' });
    expect(res.json).toHaveBeenCalledWith({ data: [], total: 0 });
  });
});

describe('EventsController.getTravelFundOnlinePresence', () => {
  const controller = new EventsController();

  beforeEach(() => {
    vi.clearAllMocks();
    getEffectiveEmail.mockReturnValue('user@example.com');
  });

  it('returns the online presence for the signed-in user', async () => {
    const presence = { githubAccount: { githubId: '11', githubUsername: 'octocat' }, linkedinHandle: 'jane-doe' };
    getTravelFundOnlinePresence.mockResolvedValue(presence);
    const res = buildRes();

    await controller.getTravelFundOnlinePresence(buildReq({}), res, vi.fn());

    expect(res.json).toHaveBeenCalledWith(presence);
  });

  it('refuses an unauthenticated request without reading identities', async () => {
    getEffectiveEmail.mockReturnValueOnce(null as never);
    const next = vi.fn();

    await controller.getTravelFundOnlinePresence(buildReq({}), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
    expect(getTravelFundOnlinePresence).not.toHaveBeenCalled();
  });

  it('passes a failed lookup to the error handler', async () => {
    const failure = new Error('auth-service down');
    getTravelFundOnlinePresence.mockRejectedValue(failure);
    const next = vi.fn();

    await controller.getTravelFundOnlinePresence(buildReq({}), buildRes(), next);

    expect(next).toHaveBeenCalledWith(failure);
  });
});

describe('EventsController.getTravelFundEmails', () => {
  const controller = new EventsController();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists exactly the emails the submit check accepts, from the same non-strict resolver', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.getTravelFundEmails(buildReq({}), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledExactlyOnceWith({ emails: ['user@example.com', 'alt@example.org'] });
    expect(resolveVerifiedUserEmails).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything());
  });

  it('requires a signed-in user', async () => {
    getEffectiveEmail.mockReturnValueOnce(null as never);
    const next = vi.fn();

    await controller.getTravelFundEmails(buildReq({}), buildRes(), next);

    expect(next).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ statusCode: 401 }));
    expect(resolveVerifiedUserEmails).not.toHaveBeenCalled();
  });
});

describe('EventsController.submitTravelFundApplication', () => {
  const controller = new EventsController();
  const communityEvent = {
    name: 'Example Meetup',
    country: 'Example Country',
    address: '1 Example Street',
    city: 'Example City',
    state: 'Example State',
    zip: '00000',
    startDate: '2099-03-01',
    endDate: '2099-03-02',
  };

  function buildSubmitReq(body: Record<string, unknown>): Request {
    return {
      params: {},
      query: {},
      path: '/test',
      body: { eventId: 'platform-1', aboutMe: { email: 'user@example.com' }, termsAccepted: true, expenses: {}, ...body },
    } as unknown as Request;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    submitTravelFundApplication.mockResolvedValue({ success: true, message: 'ok' });
  });

  it('rejects an event that is not open for travel funding', async () => {
    getOpenTravelFundEvent.mockResolvedValue(null);
    const next = vi.fn();

    await controller.submitTravelFundApplication(buildSubmitReq({}), buildRes(), next);

    expect(next).toHaveBeenCalledExactlyOnceWith(expect.any(ServiceValidationError));
    expect(submitTravelFundApplication).not.toHaveBeenCalled();
  });

  it('submits with the resolved event', async () => {
    const resolved = { userServiceEventId: 'platform-1', isCommunityEvent: false, projectId: 'proj-1' };
    getOpenTravelFundEvent.mockResolvedValue(resolved);
    const next = vi.fn();

    await controller.submitTravelFundApplication(buildSubmitReq({}), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(getOpenTravelFundEvent.mock.calls[0][1]).toBe('platform-1');
    expect(submitTravelFundApplication.mock.calls[0][2]).toEqual(resolved);
  });

  it.each([
    ['missing details', undefined],
    ['a blank field', { ...communityEvent, city: ' ' }],
    ['an impossible date', { ...communityEvent, startDate: '2099-02-31' }],
    ['a start in the past', { ...communityEvent, startDate: '2020-01-01', endDate: '2020-01-02' }],
    ['an end before the start', { ...communityEvent, endDate: '2099-02-28' }],
  ])('rejects a community event application with %s', async (_label, community) => {
    getOpenTravelFundEvent.mockResolvedValue({ userServiceEventId: 'sf-community', isCommunityEvent: true, projectId: null });
    const next = vi.fn();

    await controller.submitTravelFundApplication(buildSubmitReq({ communityEvent: community }), buildRes(), next);

    expect(next).toHaveBeenCalledExactlyOnceWith(expect.any(ServiceValidationError));
    expect(submitTravelFundApplication).not.toHaveBeenCalled();
  });

  describe('email', () => {
    beforeEach(() => {
      getOpenTravelFundEvent.mockResolvedValue({ userServiceEventId: 'platform-1', isCommunityEvent: false, projectId: 'proj-1' });
    });

    it("submits a verified alternate email the applicant chose, as the server's copy of it", async () => {
      const next = vi.fn();

      await controller.submitTravelFundApplication(buildSubmitReq({ aboutMe: { email: '  Alt@Example.org ' } }), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(submitTravelFundApplication.mock.calls[0][1].aboutMe.email).toBe('alt@example.org');
      // Not strict: a failed lookup falls back to the session email instead of blocking the application.
      expect(resolveVerifiedUserEmails).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything());
    });

    it.each([
      ['an email the applicant does not own', 'someone@example.net'],
      ['no email', undefined],
      ['a non-string email', ['user@example.com']],
    ])('rejects %s with a 422 the dialog can recognise', async (_label, email) => {
      const next = vi.fn();

      await controller.submitTravelFundApplication(buildSubmitReq({ aboutMe: { email } }), buildRes(), next);

      expect(next).toHaveBeenCalledOnce();
      expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 422, code: TRAVEL_FUND_EMAIL_NOT_VERIFIED_ERROR });
      expect(submitTravelFundApplication).not.toHaveBeenCalled();
    });
  });

  it('accepts a complete community event application', async () => {
    getOpenTravelFundEvent.mockResolvedValue({ userServiceEventId: 'sf-community', isCommunityEvent: true, projectId: null });
    const next = vi.fn();

    await controller.submitTravelFundApplication(buildSubmitReq({ communityEvent }), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(submitTravelFundApplication).toHaveBeenCalledTimes(1);
  });
});

describe('EventsController adding a company (#7177)', () => {
  const controller = new EventsController();

  function buildCreateReq(body: unknown): Request {
    return { params: {}, query: {}, path: '/test', body } as unknown as Request;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    findOrganizationsByDomain.mockResolvedValue({ data: [] });
    createOrganization.mockResolvedValue({ id: 'lf-new-company', name: 'Acme Motors Example' });
  });

  it('checks a valid website', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.findOrganizationsByDomain(buildReq({ website: ' https://acme-motors.example ' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(findOrganizationsByDomain.mock.calls[0][1]).toBe('https://acme-motors.example');
    expect(res.json).toHaveBeenCalledWith({ data: [] });
  });

  it.each([[''], ['not a website'], ['https://'], ['ftp://acme-motors.example']])('refuses to check the website %j', async (website) => {
    const next = vi.fn();

    await controller.findOrganizationsByDomain(buildReq({ website }), buildRes(), next);

    expect(next).toHaveBeenCalledExactlyOnceWith(expect.any(ServiceValidationError));
    expect(findOrganizationsByDomain).not.toHaveBeenCalled();
  });

  it('accepts a website whose subdomain has a digit or a hyphen', async () => {
    const next = vi.fn();

    await controller.createOrganization(buildCreateReq({ name: 'Acme Motors Example', website: 'https://corp.k8s-lab.example' }), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(createOrganization).toHaveBeenCalledTimes(1);
  });

  it('creates the company with the trimmed name and website, and answers 201', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.createOrganization(buildCreateReq({ name: ' Acme Motors Example ', website: 'acme-motors.example' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(createOrganization.mock.calls[0][1]).toEqual({ name: 'Acme Motors Example', website: 'acme-motors.example' });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ id: 'lf-new-company', name: 'Acme Motors Example' });
  });

  it.each([
    [{ name: 'A', website: 'acme-motors.example' }],
    [{ name: 'x'.repeat(101), website: 'acme-motors.example' }],
    [{ name: 'Acme Motors Example', website: 'not a website' }],
    [{ name: 42, website: 'acme-motors.example' }],
    [undefined],
  ])('refuses to create %j', async (body) => {
    const next = vi.fn();

    await controller.createOrganization(buildCreateReq(body), buildRes(), next);

    expect(next).toHaveBeenCalledExactlyOnceWith(expect.any(ServiceValidationError));
    expect(createOrganization).not.toHaveBeenCalled();
  });
});

describe('EventsController.submitVisaRequestApplication', () => {
  const controller = new EventsController();

  function buildSubmitReq(): Request {
    return {
      params: {},
      query: {},
      path: '/test',
      body: { eventId: 'sf-1', applicantInfo: { email: 'client@example.com' }, termsAccepted: true },
    } as unknown as Request;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    submitVisaRequestApplication.mockResolvedValue({ success: true, message: 'ok' });
  });

  it('rejects an event the user may not apply for', async () => {
    getVisaRequestEventId.mockResolvedValue(null);
    const next = vi.fn();

    await controller.submitVisaRequestApplication(buildSubmitReq(), buildRes(), next);

    expect(next).toHaveBeenCalledExactlyOnceWith(expect.any(ServiceValidationError));
    expect(submitVisaRequestApplication).not.toHaveBeenCalled();
  });

  it('submits with the server-resolved event ID and the session email', async () => {
    getVisaRequestEventId.mockResolvedValue('platform-1');
    const next = vi.fn();

    await controller.submitVisaRequestApplication(buildSubmitReq(), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(getVisaRequestEventId.mock.calls[0][2]).toBe('sf-1');
    expect(submitVisaRequestApplication.mock.calls[0][1].applicantInfo.email).toBe('user@example.com');
    expect(submitVisaRequestApplication.mock.calls[0][2]).toBe('platform-1');
  });
});

describe.each<[string, Mock, number, Handler]>([
  ['getMyEvents', getMyEvents, 2, (c, req, res, next) => c.getMyEvents(req, res, next)],
  ['getTravelFundEvents', getTravelFundEvents, 1, (c, req, res, next) => c.getTravelFundEvents(req, res, next)],
])('EventsController.%s date filters', (_name, serviceMethod, optionsIndex, handler) => {
  const controller = new EventsController();

  beforeEach(() => {
    vi.clearAllMocks();
    serviceMethod.mockResolvedValue({ data: [], total: 0 });
  });

  it.each([
    ['startDateFrom', 'x'],
    ['startDateTo', 'x'],
    ['startDateFrom', '2026-02-31'],
    ['startDateTo', '2026-02-31'],
    ['startDateFrom', '2026-10-01T25:00:00Z'],
    ['startDateTo', '2026-10-01T04:00:00+05:00'],
  ])('rejects %s=%s before querying events', async (field, value) => {
    const next = vi.fn();
    const res = buildRes();

    await handler(controller, buildReq({ [field]: value }), res, next);

    expect(next).toHaveBeenCalledExactlyOnceWith(expect.any(ServiceValidationError));
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 400, validationErrors: [expect.objectContaining({ field })] });
    expect(serviceMethod).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it.each(['2026-10-01', new Date('2026-10-01T04:00:00.000Z').toISOString()])('preserves the accepted date filter %s', async (value) => {
    const next = vi.fn();

    await handler(controller, buildReq({ startDateFrom: value, startDateTo: value }), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(serviceMethod.mock.calls[0][optionsIndex]).toMatchObject({ startDateFrom: value, startDateTo: value });
  });
});

describe('EventsController My Events affiliation scope', () => {
  const controller = new EventsController();

  beforeEach(() => {
    vi.clearAllMocks();
    getMyEvents.mockResolvedValue({ data: [], total: 0 });
    getAffiliatedProjectSlugs.mockReset().mockResolvedValue(['alpha']);
  });

  it('does not consult affiliations for registered-only Upcoming rows', async () => {
    const req = buildReq({ isPast: 'false', registeredOnly: 'true', pageSize: '1' });
    const res = buildRes();
    const next = vi.fn();
    getAffiliatedProjectSlugs.mockRejectedValueOnce(new Error('Affiliations unavailable'));

    await controller.getMyEvents(req, res, next);

    expect(getAffiliatedProjectSlugs).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(getMyEvents).toHaveBeenCalledWith(
      req,
      { email: 'user@example.com', userId: 'sfid-1' },
      expect.objectContaining({
        isPast: false,
        registeredOnly: true,
        affiliatedProjectSlugs: undefined,
        pageSize: 1,
      })
    );
    expect(res.json).toHaveBeenCalledWith({ data: [], total: 0 });
  });

  it('forwards registered-count service errors without sending a successful zero response', async () => {
    const error = new Error('Snowflake unavailable');
    getMyEvents.mockRejectedValueOnce(error);
    const res = buildRes();
    const next = vi.fn();

    await controller.getMyEvents(buildReq({ isPast: 'false', registeredOnly: 'true', pageSize: '1' }), res, next);

    expect(next).toHaveBeenCalledExactlyOnceWith(error);
    expect(res.json).not.toHaveBeenCalled();
    expect(logger.success).not.toHaveBeenCalled();
  });

  it.each([undefined, 'false', 'TRUE', ['true'], true])('retains affiliation lookup for discovery when registeredOnly=%j', async (raw) => {
    const req = buildReq({ isPast: 'false', registeredOnly: raw });
    const next = vi.fn();

    await controller.getMyEvents(req, buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(getAffiliatedProjectSlugs).toHaveBeenCalledExactlyOnceWith(req);
    expect(getMyEvents.mock.calls[0][2]).toMatchObject({ isPast: false, registeredOnly: false, affiliatedProjectSlugs: ['alpha'] });
  });

  it.each(['true', undefined])('does not consult affiliations when isPast=%j', async (isPast) => {
    const next = vi.fn();

    await controller.getMyEvents(buildReq({ isPast, registeredOnly: 'true' }), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(getAffiliatedProjectSlugs).not.toHaveBeenCalled();
    expect(getMyEvents.mock.calls[0][2]).toMatchObject({ isPast: isPast === 'true' ? true : undefined, affiliatedProjectSlugs: undefined });
  });
});

describe('EventsController pagination', () => {
  const controller = new EventsController();

  beforeEach(() => {
    vi.clearAllMocks();
    for (const [, serviceMethod] of endpoints) serviceMethod.mockResolvedValue({ data: [], total: 0 });
  });

  it.each(endpoints)('%s: caps an oversized offset and truncates a fractional one before the service', async (_name, serviceMethod, optionsIndex, handler) => {
    const next = vi.fn();

    await handler(controller, buildReq({ offset: '9999999999999999999999999', pageSize: String(MAX_EVENTS_PAGE_SIZE) }), buildRes(), next);
    await handler(controller, buildReq({ offset: '0.5', pageSize: String(MAX_EVENTS_PAGE_SIZE) }), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(serviceMethod.mock.calls[0][optionsIndex]).toMatchObject({
      offset: MAX_SNOWFLAKE_PAGINATION_PAGE * MAX_EVENTS_PAGE_SIZE,
      pageSize: MAX_EVENTS_PAGE_SIZE,
    });
    expect(serviceMethod.mock.calls[1][optionsIndex]).toMatchObject({ offset: 0, pageSize: MAX_EVENTS_PAGE_SIZE });
  });
});

describe('EventsController.getEvents Type filter', () => {
  const controller = new EventsController();

  beforeEach(() => {
    vi.clearAllMocks();
    getEvents.mockResolvedValue({ data: [], total: 0 });
  });

  it('passes a known category through to the service', async () => {
    await controller.getEvents(buildReq({ category: 'Project Event' }), buildRes(), vi.fn());

    expect(getEvents.mock.calls[0][1]).toMatchObject({ category: 'Project Event' });
  });

  it('drops a category it does not know, so it never reaches the query', async () => {
    await controller.getEvents(buildReq({ category: "Conference' OR 1=1" }), buildRes(), vi.fn());

    expect(getEvents.mock.calls[0][1].category).toBeUndefined();
  });
});

describe('EventsController.getEvents workspace availability', () => {
  const controller = new EventsController();
  const rows = [
    { id: 'lfjF2pAJZ9AeKwPl9i', name: 'AGNTCon + MCPCon North America 2027' },
    { id: '-5', name: 'AGNTCon + MCPCon China 2026' },
    { id: 'gatewaze_d2c287cc-1b99-48e8-9b', name: 'AGNTSummit Sydney' },
  ];
  const run = async (query: Record<string, unknown>) => {
    const res = buildRes();
    const next = vi.fn();
    await controller.getEvents(buildReq(query), res, next);
    expect(next).not.toHaveBeenCalled();
    return (res.json as Mock).mock.calls[0][0].data as { id: string; hasWorkspace: boolean }[];
  };

  beforeEach(() => {
    vi.clearAllMocks();
    getEvents.mockImplementation(async () => ({ data: rows.map((row) => ({ ...row, hasWorkspace: false })), total: 3, pageSize: 10, offset: 0 }));
    isFlagEnabled.mockResolvedValue(true);
    getPersonas.mockResolvedValue({ personas: ['executive-director'] });
    getDashboardAccessReason.mockResolvedValue('executive-director');
    listWorkspaceEventIds.mockResolvedValue(new Set(['lfjF2pAJZ9AeKwPl9i', '-5']));
  });

  it('marks a row true only when the Health Metrics record exists for its id, whatever the id looks like', async () => {
    const data = await run({ foundationSlug: 'agentic-ai-foundation' });

    expect(data.map((row) => [row.id, row.hasWorkspace])).toEqual([
      ['lfjF2pAJZ9AeKwPl9i', true],
      ['-5', true],
      ['gatewaze_d2c287cc-1b99-48e8-9b', false],
    ]);
  });

  it('looks the ids up once for the whole page, not once per row', async () => {
    await run({ foundationSlug: 'agentic-ai-foundation' });

    expect(listWorkspaceEventIds).toHaveBeenCalledTimes(1);
    expect(listWorkspaceEventIds.mock.calls[0][1]).toBe('agentic-ai-foundation');
  });

  it.each([
    ['no foundation is named', {}, (): void => undefined],
    ['the slug is malformed', { foundationSlug: "x'; DROP" }, (): void => undefined],
    [
      'the flag is off',
      { foundationSlug: 'agentic-ai-foundation' },
      (): void => {
        isFlagEnabled.mockResolvedValue(false);
      },
    ],
    [
      'the caller has no dashboard access',
      { foundationSlug: 'agentic-ai-foundation' },
      (): void => {
        getDashboardAccessReason.mockResolvedValue('none');
      },
    ],
    [
      'the flag cannot be evaluated',
      { foundationSlug: 'agentic-ai-foundation' },
      (): void => {
        isFlagEnabled.mockRejectedValue(new Error('ld down'));
      },
    ],
  ])('marks no row, and reads no Health Metrics ids, when %s', async (_label, query, arrange) => {
    arrange();

    const data = await run(query);

    expect(data.every((row) => row.hasWorkspace === false)).toBe(true);
    expect(listWorkspaceEventIds).not.toHaveBeenCalled();
  });
});

describe('EventsController.getVisaLetter', () => {
  const controller = new EventsController();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects a missing eventId before calling the service', async () => {
    const next = vi.fn();

    await controller.getVisaLetter(buildReq({}), buildRes(), next);

    expect(generateVisaLetter).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('sends the PDF as an uncached attachment', async () => {
    const pdf = Buffer.from('pdf');
    generateVisaLetter.mockResolvedValue({ pdf, fileName: 'visa-letter-test.pdf' });
    const req = buildReq({ eventId: 'evt-1' });
    const res = buildRes();
    const next = vi.fn();

    await controller.getVisaLetter(req, res, next);

    expect(generateVisaLetter).toHaveBeenCalledWith(req, 'evt-1');
    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', expect.stringContaining('visa-letter-test.pdf'));
    expect(res.setHeader).toHaveBeenCalledWith('Content-Length', pdf.length);
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.send).toHaveBeenCalledWith(pdf);
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards service errors to the error handler', async () => {
    const error = new Error('manual');
    generateVisaLetter.mockRejectedValue(error);
    const next = vi.fn();

    await controller.getVisaLetter(buildReq({ eventId: 'evt-1' }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(error);
  });
});

describe('EventsController registrant identity', () => {
  const controller = new EventsController();
  const registrant = { email: 'user@example.com', userId: 'sfid-1' };

  beforeEach(() => {
    vi.clearAllMocks();
    getEventOrganizations.mockResolvedValue({ data: [] });
    getVisaRequests.mockResolvedValue({ data: [], total: 0 });
    getTravelFundRequests.mockResolvedValue({ data: [], total: 0 });
  });

  it('matches Past foundations on the resolved Salesforce ID and email', async () => {
    const req = buildReq({ isPast: 'true' });

    await controller.getEventOrganizations(req, buildRes(), vi.fn());

    expect(resolveEventRegistrant).toHaveBeenCalledWith(req, expect.anything(), 'user@example.com');
    expect(getEventOrganizations.mock.calls[0][1]).toEqual(registrant);
  });

  it.each([
    ['getVisaRequests', getVisaRequests],
    ['getTravelFundRequests', getTravelFundRequests],
  ] as const)('%s matches on the resolved Salesforce ID and email', async (method, serviceMethod) => {
    await controller[method](buildReq({}), buildRes(), vi.fn());

    expect(serviceMethod.mock.calls[0][1]).toEqual(registrant);
  });

  it('does not resolve an identity without an authenticated email', async () => {
    getEffectiveEmail.mockReturnValueOnce(null as unknown as string);
    const next = vi.fn();

    await controller.getEventOrganizations(buildReq({ isPast: 'true' }), buildRes(), next);

    expect(resolveEventRegistrant).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });
});

describe('EventsController recommended events affiliation failure', () => {
  const controller = new EventsController();

  beforeEach(() => {
    vi.clearAllMocks();
    getRecommendedEvents.mockResolvedValue({ data: [], total: 0 });
  });

  it('passes a failed affiliation lookup to the error handler instead of answering with an empty list', async () => {
    const failure = new Error('Affiliations unavailable');
    getAffiliatedProjectSlugsOrThrow.mockReset().mockRejectedValueOnce(failure);
    const res = buildRes();
    const next = vi.fn();

    await controller.getRecommendedEvents(buildReq({}), res, next);

    expect(next).toHaveBeenCalledWith(failure);
    expect(getRecommendedEvents).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('EventsController.getEvents event-service rows (#7626)', () => {
  const controller = new EventsController();
  const query = { foundationSlug: 'acme', projectName: 'Acme', isPast: 'false' };

  async function run(extra: Record<string, unknown> = {}): Promise<{ data: { id: string; hasWorkspace: boolean }[]; total: number }> {
    const res = buildRes();
    await controller.getEvents(buildReq({ ...query, ...extra }), res, vi.fn());
    return (res.json as Mock).mock.calls[0]?.[0];
  }

  beforeEach(() => {
    vi.clearAllMocks();
    getEvents.mockResolvedValue({ data: [{ id: 'w1' }], total: 1, pageSize: 10, offset: 0 });
    listWorkspaceEventIds.mockResolvedValue(new Set());
    getPersonas.mockResolvedValue({});
    getDashboardAccessReason.mockResolvedValue('staff');
    isFlagEnabled.mockResolvedValue(true);
    foundationRows.mockResolvedValue([{ id: 's1', servedOnly: true, hasWorkspace: false }]);
  });

  it('puts them on the first page with the workspace, and leaves the total alone', async () => {
    const body = await run();
    expect(body.data.map((row) => [row.id, row.hasWorkspace])).toEqual([
      ['s1', true],
      ['w1', false],
    ]);
    expect(body.total).toBe(1);
  });

  it('does not call the event service with the company codes flag off', async () => {
    isFlagEnabled.mockImplementation(async (_req: unknown, flag: string) => flag !== 'event-company-codes');
    const body = await run();
    expect(foundationRows).not.toHaveBeenCalled();
    expect(body.data.map((row) => row.id)).toEqual(['w1']);
  });

  it.each([{ offset: '10' }, { status: 'Active' }, { eventId: 'w1' }])('adds none for %j', async (extra) => {
    await run(extra);
    expect(foundationRows).not.toHaveBeenCalled();
  });
});
