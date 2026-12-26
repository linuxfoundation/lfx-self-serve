// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Generated with [Claude Code](https://claude.ai/code)

import { NextFunction, Request, Response } from 'express';

import { getDashboardAccessReason } from '../helpers/dashboard-access.helper';
import { EventServiceEventsService } from '../services/event-service-events.service';
import { EventWorkspaceService } from '../services/event-workspace.service';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';

import { AuthenticationError, MicroserviceError, ServiceValidationError } from '../errors';
import { contentDispositionAttachment } from '../helpers/content-disposition.helper';
import { resolveEventRegistrant } from '../helpers/event-registrant.helper';
import { resolveVerifiedUserEmails } from '../helpers/user-emails.helper';
import { getValidatedIsoDateQueryParam, parseOffsetPagination } from '../helpers/validation.helper';
import { logger } from '../services/logger.service';
import { CertificateService } from '../services/certificate.service';
import { EmailVerificationService } from '../services/email-verification.service';
import { VisaLetterService } from '../services/visa-letter.service';
import {
  DEFAULT_EVENTS_PAGE_SIZE,
  MAX_EVENTS_PAGE_SIZE,
  TRAVEL_FUND_COMMUNITY_EVENT_TEXT_FIELDS,
  EVENT_COMPANY_CODES_FLAG,
  EVENT_WORKSPACE_FLAG,
  HEALTH_METRICS_PROJECT_SLUG_PATTERN,
  ORG_SEARCH_COMPANY_NAME_MAX_LENGTH,
  ORG_SEARCH_COMPANY_NAME_MIN_LENGTH,
  TRAVEL_FUND_EMAIL_NOT_VERIFIED_ERROR,
  VALID_EVENT_SORT_ORDERS,
  VALID_EVENT_STATUS_VALUES,
  VALID_EVENT_TYPE_VALUES,
  VALID_MY_EVENT_STATUS_VALUES,
} from '@lfx-one/shared/constants';
import {
  EventRegistrantIdentity,
  EventSortOrder,
  EventStatusFilter,
  EventTypeFilter,
  FoundationEvent,
  ServedEventFilters,
  GetEventOrganizationsOptions,
  GetEventRequestsOptions,
  GetEventsOptions,
  GetUpcomingCountriesResponse,
  OrgCreateRequest,
  OrgSearchResponse,
  TravelFundApplication,
  TravelFundCommunityEvent,
  TravelFundEmails,
  TravelFundRequestsResponse,
  VisaRequestApplication,
  VisaRequestsResponse,
} from '@lfx-one/shared/interfaces';
import { isValidCompanyWebsite, parseIsoDateAsUtcMidnight } from '@lfx-one/shared/utils';
import { EventsService } from '../services/events.service';
import { PersonaDetectionService } from '../services/persona-detection.service';
import { UserService } from '../services/user.service';
import { getEffectiveEmail, getEffectiveName } from '../utils/auth-helper';

export class EventsController {
  private readonly eventsService = new EventsService();
  private readonly certificateService = new CertificateService();
  private readonly visaLetterService = new VisaLetterService();
  private readonly personaDetectionService = new PersonaDetectionService();
  private readonly userService = new UserService();
  private readonly eventWorkspaceService = new EventWorkspaceService();
  private readonly eventServiceEventsService = new EventServiceEventsService();
  private readonly emailVerificationService = new EmailVerificationService();

  /**
   * GET /api/events
   * Get paginated events for the authenticated user
   * Query params: isPast (bool), eventId (string), pageSize (number), offset (number), sortOrder (ASC|DESC)
   */
  public async getMyEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_my_events', {
      has_query: Object.keys(req.query).length > 0,
    });

    try {
      const userEmail = getEffectiveEmail(req);

      if (!userEmail) {
        throw new AuthenticationError('User authentication required', {
          operation: 'get_my_events',
        });
      }

      const { pageSize, offset } = parseOffsetPagination(req, { defaultPageSize: DEFAULT_EVENTS_PAGE_SIZE, maxPageSize: MAX_EVENTS_PAGE_SIZE });
      const rawSortOrder = String(req.query['sortOrder'] ?? 'ASC').toUpperCase() as EventSortOrder;
      const rawIsPast = req.query['isPast'];
      const eventId = req.query['eventId'] ? String(req.query['eventId']) : undefined;
      const projectName = req.query['projectName'] ? String(req.query['projectName']) : undefined;
      const searchQuery = req.query['searchQuery'] ? String(req.query['searchQuery']).trim() : undefined;
      const role = req.query['role'] ? String(req.query['role']) : undefined;
      const rawMyEventStatus = req.query['status'] ? String(req.query['status']) : undefined;
      const status = rawMyEventStatus && VALID_MY_EVENT_STATUS_VALUES.has(rawMyEventStatus) ? rawMyEventStatus : undefined;
      const sortField = req.query['sortField'] ? String(req.query['sortField']) : undefined;
      const registeredOnly = req.query['registeredOnly'] === 'true';
      const startDateFrom = getValidatedIsoDateQueryParam(req, 'startDateFrom', 'get_my_events');
      const startDateTo = getValidatedIsoDateQueryParam(req, 'startDateTo', 'get_my_events');
      const country = req.query['country'] ? String(req.query['country']) : undefined;
      const isVisaRequestAccepted = req.query['isVisaRequestAccepted'] === 'true' ? true : undefined;

      const sortOrder: EventSortOrder = VALID_EVENT_SORT_ORDERS.includes(rawSortOrder) ? rawSortOrder : 'ASC';
      let isPast: boolean | undefined;
      if (rawIsPast === 'true') {
        isPast = true;
      } else if (rawIsPast === 'false') {
        isPast = false;
      }

      // Only discovery needs affiliations; resolve slugs server-side rather than trusting client scope.
      const needsAffiliations = isPast === false && !registeredOnly;
      const [registrant, affiliatedProjectSlugs] = await Promise.all([
        resolveEventRegistrant(req, this.userService, userEmail),
        needsAffiliations ? this.personaDetectionService.getAffiliatedProjectSlugs(req) : Promise.resolve(undefined),
      ]);

      const response = await this.eventsService.getMyEvents(req, registrant, {
        isPast,
        eventId,
        projectName,
        searchQuery,
        role,
        status,
        sortField,
        pageSize,
        offset,
        sortOrder,
        registeredOnly,
        startDateFrom,
        startDateTo,
        country,
        affiliatedProjectSlugs,
        isVisaRequestAccepted,
      });

      logger.success(req, 'get_my_events', startTime, {
        result_count: response.data.length,
        total: response.total,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/recommended
   * The Me lens "Recommended for you" card (#6536): at most three upcoming events of projects the user contributes to.
   */
  public async getRecommendedEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_recommended_events');

    try {
      const userEmail = getEffectiveEmail(req);

      if (!userEmail) {
        throw new AuthenticationError('User authentication required', {
          operation: 'get_recommended_events',
        });
      }

      // An affiliation lookup failure propagates like a warehouse failure, so the card says "unavailable" instead of claiming there is nothing to recommend.
      const [registrant, affiliatedProjectSlugs] = await Promise.all([
        resolveEventRegistrant(req, this.userService, userEmail),
        this.personaDetectionService.getAffiliatedProjectSlugsOrThrow(req),
      ]);

      const response = await this.eventsService.getRecommendedEvents(req, registrant, affiliatedProjectSlugs);

      logger.success(req, 'get_recommended_events', startTime, { result_count: response.data.length });
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/all
   * Get paginated events from ANALYTICS.SILVER_DIM.EVENTS (not user-scoped). Behind `event-company-codes`, a foundation's
   * first page also gets the events only the event service knows, read with the caller's token; `total` and `pageSize`
   * count warehouse rows only.
   * Query params: isPast (bool), eventId (string), projectName (string|string[]), searchQuery (string),
   *               pageSize (number), offset (number), sortOrder (ASC|DESC), sortField (string)
   */
  public async getEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_events', {
      has_query: Object.keys(req.query).length > 0,
    });

    try {
      const { pageSize, offset } = parseOffsetPagination(req, { defaultPageSize: DEFAULT_EVENTS_PAGE_SIZE, maxPageSize: MAX_EVENTS_PAGE_SIZE });
      const rawSortOrder = String(req.query['sortOrder'] ?? 'ASC').toUpperCase() as EventSortOrder;
      const rawIsPast = req.query['isPast'];
      const eventId = req.query['eventId'] ? String(req.query['eventId']) : undefined;
      const rawProjectNames = req.query['projectName'];
      let projectNames: string[] | undefined;
      if (Array.isArray(rawProjectNames)) {
        projectNames = rawProjectNames.map(String).filter(Boolean);
      } else if (rawProjectNames) {
        projectNames = [String(rawProjectNames)];
      }
      const searchQuery = req.query['searchQuery'] ? String(req.query['searchQuery']).trim() : undefined;
      const rawStatus = req.query['status'] ? String(req.query['status']) : undefined;
      const status = rawStatus && VALID_EVENT_STATUS_VALUES.has(rawStatus) ? (rawStatus as EventStatusFilter) : undefined;
      const rawCategory = req.query['category'] ? String(req.query['category']) : undefined;
      const category = rawCategory && VALID_EVENT_TYPE_VALUES.has(rawCategory) ? (rawCategory as EventTypeFilter) : undefined;
      const rawFoundationSlug = req.query['foundationSlug'];
      const foundationSlug =
        typeof rawFoundationSlug === 'string' && HEALTH_METRICS_PROJECT_SLUG_PATTERN.test(rawFoundationSlug) ? rawFoundationSlug : undefined;
      const sortField = req.query['sortField'] ? String(req.query['sortField']) : undefined;

      const sortOrder: EventSortOrder = VALID_EVENT_SORT_ORDERS.includes(rawSortOrder) ? rawSortOrder : 'ASC';
      let isPast: boolean | undefined;
      if (rawIsPast === 'true') {
        isPast = true;
      } else if (rawIsPast === 'false') {
        isPast = false;
      }

      const options: GetEventsOptions = {
        isPast,
        eventId,
        projectNames,
        searchQuery,
        status,
        category,
        sortField,
        pageSize,
        offset,
        sortOrder,
      };

      // Event-service-only events (#7626) join the first page. They have no status or category, so a filter on either leaves
      // them out. Read beside the warehouse list, so a slow event service does not add to its time.
      const addsServedOnly = foundationSlug && projectNames && !eventId && !status && !category && offset === 0;
      const [response, servedOnly] = await Promise.all([
        this.eventsService.getEvents(req, options),
        addsServedOnly ? this.getServedOnlyRows(req, foundationSlug, { isPast, searchQuery, sortField, sortOrder }) : Promise.resolve([]),
      ]);
      const workspaceIds = await this.getWorkspaceEventIds(req, foundationSlug);
      response.data = response.data.map((event) => ({ ...event, hasWorkspace: workspaceIds.has(event.id) }));
      // The total, and so the tab counts and stat tiles, stays warehouse only.
      response.data = [...servedOnly, ...response.data];

      logger.success(req, 'get_events', startTime, {
        result_count: response.data.length,
        total: response.total,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/organizations
   * Get distinct organization names (ACCOUNT_NAME) for the authenticated user's events
   * Query params: projectName (string)
   */
  public async getEventOrganizations(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_event_organizations', {
      has_query: Object.keys(req.query).length > 0,
    });

    try {
      const userEmail = getEffectiveEmail(req);

      if (!userEmail) {
        throw new AuthenticationError('User authentication required', {
          operation: 'get_event_organizations',
        });
      }

      const rawIsPast = req.query['isPast'];
      let isPast: boolean | undefined;
      if (rawIsPast === 'true') {
        isPast = true;
      } else if (rawIsPast === 'false') {
        isPast = false;
      }

      const registeredOnly = req.query['registeredOnly'] === 'true';
      // Affiliated discovery is unnecessary for My Registrations and Past.
      const needsAffiliations = isPast === false && !registeredOnly;
      const [registrant, affiliatedProjectSlugs] = await Promise.all([
        resolveEventRegistrant(req, this.userService, userEmail),
        needsAffiliations ? this.personaDetectionService.getAffiliatedProjectSlugs(req) : Promise.resolve(undefined),
      ]);

      const options: GetEventOrganizationsOptions = {
        projectName: req.query['projectName'] ? String(req.query['projectName']) : undefined,
        isPast,
        registeredOnly,
        affiliatedProjectSlugs,
      };

      const response = await this.eventsService.getEventOrganizations(req, registrant, options);

      logger.success(req, 'get_event_organizations', startTime, {
        result_count: response.data.length,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/travel-fund-events
   * Get upcoming events accepting travel fund applications (the same list for every user)
   * Query params: eventId (string), searchQuery (string), startDateFrom (ISO), startDateTo (ISO), country (string),
   *               pageSize (number), offset (number)
   * Invalid date filters return 400 before querying events.
   */
  public async getTravelFundEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_travel_fund_events', {
      has_query: Object.keys(req.query).length > 0,
    });

    try {
      if (!getEffectiveEmail(req)) {
        throw new AuthenticationError('User authentication required', {
          operation: 'get_travel_fund_events',
        });
      }

      const { pageSize, offset } = parseOffsetPagination(req, { defaultPageSize: DEFAULT_EVENTS_PAGE_SIZE, maxPageSize: MAX_EVENTS_PAGE_SIZE });
      const startDateFrom = getValidatedIsoDateQueryParam(req, 'startDateFrom', 'get_travel_fund_events');
      const startDateTo = getValidatedIsoDateQueryParam(req, 'startDateTo', 'get_travel_fund_events');

      const response = await this.eventsService.getTravelFundEvents(req, {
        eventId: req.query['eventId'] ? String(req.query['eventId']) : undefined,
        searchQuery: req.query['searchQuery'] ? String(req.query['searchQuery']).trim() : undefined,
        startDateFrom,
        startDateTo,
        country: req.query['country'] ? String(req.query['country']) : undefined,
        pageSize,
        offset,
      });

      logger.success(req, 'get_travel_fund_events', startTime, {
        result_count: response.data.length,
        total: response.total,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/visa-requests
   * Get paginated visa letter requests for the authenticated user
   * Query params: eventId (string), projectName (string), searchQuery (string), status (string),
   *               sortField (string), pageSize (number), offset (number), sortOrder (ASC|DESC)
   */
  public async getVisaRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    return this.handleEventRequestsEndpoint(req, res, next, 'get_visa_requests', (r, registrant, opts) =>
      this.eventsService.getVisaRequests(r, registrant, opts)
    );
  }

  /**
   * GET /api/events/travel-fund-requests
   * Get paginated travel fund requests for the authenticated user
   * Query params: eventId (string), projectName (string), searchQuery (string), status (string),
   *               sortField (string), pageSize (number), offset (number), sortOrder (ASC|DESC)
   */
  public async getTravelFundRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    return this.handleEventRequestsEndpoint(req, res, next, 'get_travel_fund_requests', (r, registrant, opts) =>
      this.eventsService.getTravelFundRequests(r, registrant, opts)
    );
  }

  /**
   * GET /api/events/countries
   * Get distinct country names for upcoming events (for the location filter dropdown)
   * Query params: requestType ('travel-fund' limits the list to events open for travel funding)
   */
  public async getUpcomingCountries(req: Request, res: Response, next: NextFunction): Promise<void> {
    const requestType = req.query['requestType'] === 'travel-fund' ? 'travel-fund' : undefined;
    const startTime = logger.startOperation(req, 'get_upcoming_countries', { request_type: requestType });

    try {
      const response: GetUpcomingCountriesResponse = await this.eventsService.getUpcomingCountries(req, requestType);

      logger.success(req, 'get_upcoming_countries', startTime, { result_count: response.data.length });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/certificate
   * Download attendance certificate as a PDF for the authenticated user
   * Query params: eventId (string, required)
   */
  public async getCertificate(req: Request, res: Response, next: NextFunction): Promise<void> {
    const eventId = req.query['eventId'] ? String(req.query['eventId']) : undefined;

    const startTime = logger.startOperation(req, 'get_certificate', { event_id: eventId });

    try {
      const userEmail = getEffectiveEmail(req);

      if (!userEmail) {
        throw new AuthenticationError('User authentication required', {
          operation: 'get_certificate',
        });
      }

      if (!eventId) {
        throw ServiceValidationError.forField('eventId', 'eventId query parameter is required', {
          operation: 'get_certificate',
          service: 'events_controller',
          path: req.path,
        });
      }

      const userName = getEffectiveName(req) || userEmail;
      const registrant = await resolveEventRegistrant(req, this.userService, userEmail);

      const { pdf, fileName } = await this.certificateService.generateCertificate(req, {
        eventId,
        registrant,
        userName,
      });

      logger.success(req, 'get_certificate', startTime, { event_id: eventId });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', contentDispositionAttachment(fileName));
      res.setHeader('Content-Length', pdf.length);
      res.send(pdf);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/visa-letter
   * Download the authenticated user's issued visa support letter as a PDF
   * Query params: eventId (string, required)
   */
  public async getVisaLetter(req: Request, res: Response, next: NextFunction): Promise<void> {
    const eventId = req.query['eventId'] ? String(req.query['eventId']) : undefined;

    const startTime = logger.startOperation(req, 'get_visa_letter', { event_id: eventId });

    try {
      if (!eventId) {
        throw ServiceValidationError.forField('eventId', 'eventId query parameter is required', {
          operation: 'get_visa_letter',
          service: 'events_controller',
          path: req.path,
        });
      }

      const { pdf, fileName } = await this.visaLetterService.generateVisaLetter(req, eventId);

      logger.success(req, 'get_visa_letter', startTime, { event_id: eventId });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', contentDispositionAttachment(fileName));
      res.setHeader('Content-Length', pdf.length);
      // The letter carries passport details, so keep it out of shared and browser caches.
      res.setHeader('Cache-Control', 'no-store');
      res.send(pdf);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/search-organizations
   * Search organizations by name via the API Gateway organization-service.
   * Query params: name (string, required)
   */
  public async searchOrganizations(req: Request, res: Response, next: NextFunction): Promise<void> {
    const name = req.query['name'] ? String(req.query['name']).trim() : '';

    const startTime = logger.startOperation(req, 'search_organizations', { name });

    try {
      if (!name) {
        throw ServiceValidationError.forField('name', 'name query parameter is required', {
          operation: 'search_organizations',
          service: 'events_controller',
          path: req.path,
        });
      }

      const response: OrgSearchResponse = await this.eventsService.searchOrganizations(req, name);

      logger.success(req, 'search_organizations', startTime, { result_count: response.data.length });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/organizations-by-domain
   * Companies in organization-service whose website matches the given one, checked before a company is added.
   * Query params: website (string, required)
   */
  public async findOrganizationsByDomain(req: Request, res: Response, next: NextFunction): Promise<void> {
    const website = typeof req.query['website'] === 'string' ? req.query['website'].trim() : '';

    const startTime = logger.startOperation(req, 'find_organizations_by_domain', { website_length: website.length });

    try {
      assertValidCompanyWebsite(req, 'find_organizations_by_domain', website);

      const response: OrgSearchResponse = await this.eventsService.findOrganizationsByDomain(req, website);

      logger.success(req, 'find_organizations_by_domain', startTime, { result_count: response.data.length });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/events/create-organization
   * Creates a company in organization-service from the visa letter or travel fund Company field.
   * Body: { name, website }
   */
  public async createOrganization(req: Request, res: Response, next: NextFunction): Promise<void> {
    const body = (req.body ?? {}) as Partial<Record<keyof OrgCreateRequest, unknown>>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const website = typeof body.website === 'string' ? body.website.trim() : '';

    const startTime = logger.startOperation(req, 'create_organization', { website_length: website.length });

    try {
      if (name.length < ORG_SEARCH_COMPANY_NAME_MIN_LENGTH || name.length > ORG_SEARCH_COMPANY_NAME_MAX_LENGTH) {
        throw ServiceValidationError.forField(
          'name',
          `name must be ${ORG_SEARCH_COMPANY_NAME_MIN_LENGTH} to ${ORG_SEARCH_COMPANY_NAME_MAX_LENGTH} characters`,
          { operation: 'create_organization', service: 'events_controller', path: req.path }
        );
      }
      assertValidCompanyWebsite(req, 'create_organization', website);

      const created = await this.eventsService.createOrganization(req, { name, website });

      logger.success(req, 'create_organization', startTime, { organization_id: created.id });

      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/travel-fund-online-presence
   * The signed-in user's linked GitHub account and LinkedIn pre-fill for the travel fund About Me step
   */
  public async getTravelFundOnlinePresence(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_travel_fund_online_presence', {});

    try {
      if (!getEffectiveEmail(req)) {
        throw new AuthenticationError('User authentication required', { operation: 'get_travel_fund_online_presence' });
      }

      const response = await this.eventsService.getTravelFundOnlinePresence(req);
      logger.success(req, 'get_travel_fund_online_presence', startTime, { has_github_account: !!response.githubAccount });
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/travel-fund-emails
   * The emails a travel fund applicant can choose from: the same list submitTravelFundApplication accepts.
   */
  public async getTravelFundEmails(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_travel_fund_emails', {});

    try {
      if (!getEffectiveEmail(req)) {
        throw new AuthenticationError('User authentication required', { operation: 'get_travel_fund_emails' });
      }

      const response: TravelFundEmails = { emails: await resolveVerifiedUserEmails(req, this.emailVerificationService) };
      logger.success(req, 'get_travel_fund_emails', startTime, { email_count: response.emails.length });
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/events/visa-applications
   * Submit a visa letter application
   */
  public async submitVisaRequestApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'submit_visa_request_application', {});

    try {
      const userEmail = getEffectiveEmail(req);

      if (!userEmail) {
        throw new AuthenticationError('User authentication required', { operation: 'submit_visa_request_application' });
      }

      const payload = req.body as VisaRequestApplication;

      if (!payload?.eventId) {
        throw ServiceValidationError.forField('eventId', 'eventId is required', { operation: 'submit_visa_request_application' });
      }

      if (!payload?.applicantInfo) {
        throw ServiceValidationError.forField('applicantInfo', 'applicantInfo is required', { operation: 'submit_visa_request_application' });
      }

      if (!payload?.termsAccepted) {
        throw ServiceValidationError.forField('termsAccepted', 'termsAccepted must be true', { operation: 'submit_visa_request_application' });
      }

      // Enforce the step 1 event picker rules server-side and resolve the client ID to the one user-service looks events up by.
      const registrant = await resolveEventRegistrant(req, this.userService, userEmail);
      const userServiceEventId = await this.eventsService.getVisaRequestEventId(req, registrant, payload.eventId);
      if (!userServiceEventId) {
        throw ServiceValidationError.forField('eventId', 'You are not eligible to apply for a visa letter for this event', {
          operation: 'submit_visa_request_application',
        });
      }

      // Overwrite client-provided email with session email for data integrity
      payload.applicantInfo.email = userEmail;

      const result = await this.eventsService.submitVisaRequestApplication(req, payload, userServiceEventId);
      logger.success(req, 'submit_visa_request_application', startTime, { event_id: userServiceEventId });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/events/travel-fund-applications
   * Submit a travel fund application
   */
  public async submitTravelFundApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'submit_travel_fund_application', {});

    try {
      const userEmail = getEffectiveEmail(req);

      if (!userEmail) {
        throw new AuthenticationError('User authentication required', { operation: 'submit_travel_fund_application' });
      }

      const payload = req.body as TravelFundApplication;

      if (!payload?.eventId) {
        throw ServiceValidationError.forField('eventId', 'eventId is required', { operation: 'submit_travel_fund_application' });
      }

      if (!payload?.aboutMe) {
        throw ServiceValidationError.forField('aboutMe', 'aboutMe is required', { operation: 'submit_travel_fund_application' });
      }

      if (!payload?.termsAccepted) {
        throw ServiceValidationError.forField('termsAccepted', 'termsAccepted must be true', { operation: 'submit_travel_fund_application' });
      }

      if (!payload?.expenses) {
        throw ServiceValidationError.forField('expenses', 'expenses is required', { operation: 'submit_travel_fund_application' });
      }

      // Enforce the step 1 event picker rules server-side and resolve the client ID (platform or Salesforce) to the one user-service looks events up by.
      const travelFundEvent = await this.eventsService.getOpenTravelFundEvent(req, payload.eventId);
      if (!travelFundEvent) {
        throw ServiceValidationError.forField('eventId', 'You are not eligible to apply for travel funding for this event', {
          operation: 'submit_travel_fund_application',
        });
      }

      if (travelFundEvent.isCommunityEvent) {
        validateCommunityEvent(payload.communityEvent);
      }

      // The applicant picks one of their own verified emails; the address sent upstream is the server's copy of it.
      payload.aboutMe.email = await this.resolveTravelFundEmail(req, payload.aboutMe.email);

      const result = await this.eventsService.submitTravelFundApplication(req, payload, travelFundEvent);
      logger.success(req, 'submit_travel_fund_application', startTime, {
        event_id: travelFundEvent.userServiceEventId,
        is_community_event: travelFundEvent.isCommunityEvent,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The applicant's chosen email, if it is one of their verified emails (primary first, then verified
   * alternates; only the session email when the lookup fails), as getTravelFundEmails lists them. Anything else is a 422 with its own code,
   * so the application dialog can send the applicant back to About Me to choose again.
   */
  private async resolveTravelFundEmail(req: Request, chosenEmail: unknown): Promise<string> {
    const chosen = typeof chosenEmail === 'string' ? chosenEmail.trim().toLowerCase() : '';
    const verifiedEmails = chosen ? await resolveVerifiedUserEmails(req, this.emailVerificationService) : [];
    const email = verifiedEmails.find((verified) => verified === chosen);

    if (!email) {
      throw new MicroserviceError('The email is not one of your verified email addresses', 422, TRAVEL_FUND_EMAIL_NOT_VERIFIED_ERROR, {
        operation: 'submit_travel_fund_application',
      });
    }

    return email;
  }

  private async handleEventRequestsEndpoint(
    req: Request,
    res: Response,
    next: NextFunction,
    operationName: string,
    fetchFn: (req: Request, registrant: EventRegistrantIdentity, options: GetEventRequestsOptions) => Promise<VisaRequestsResponse | TravelFundRequestsResponse>
  ): Promise<void> {
    const startTime = logger.startOperation(req, operationName, {
      has_query: Object.keys(req.query).length > 0,
    });

    try {
      const userEmail = getEffectiveEmail(req);

      if (!userEmail) {
        throw new AuthenticationError('User authentication required', { operation: operationName });
      }

      const { pageSize, offset } = parseOffsetPagination(req, { defaultPageSize: DEFAULT_EVENTS_PAGE_SIZE, maxPageSize: MAX_EVENTS_PAGE_SIZE });
      const rawSortOrder = String(req.query['sortOrder'] ?? 'DESC').toUpperCase() as EventSortOrder;

      const sortOrder: EventSortOrder = VALID_EVENT_SORT_ORDERS.includes(rawSortOrder) ? rawSortOrder : 'DESC';

      const options: GetEventRequestsOptions = {
        eventId: req.query['eventId'] ? String(req.query['eventId']) : undefined,
        projectName: req.query['projectName'] ? String(req.query['projectName']) : undefined,
        searchQuery: req.query['searchQuery'] ? String(req.query['searchQuery']).trim() : undefined,
        status: req.query['status'] ? String(req.query['status']) : undefined,
        sortField: req.query['sortField'] ? String(req.query['sortField']) : undefined,
        pageSize,
        offset,
        sortOrder,
      };

      const registrant = await resolveEventRegistrant(req, this.userService, userEmail);
      const response = await fetchFn(req, registrant, options);

      logger.success(req, operationName, startTime, {
        result_count: response.data.length,
        total: response.total,
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * The event ids a workspace can open for, for the page's foundation. One lookup per list page, never per row, and
   * only when the workspace is on and the caller may see it (the guard Health Metrics uses, scoped to the foundation);
   * otherwise no row has a workspace. Any failure reads as none.
   */
  private async getWorkspaceEventIds(req: Request, foundationSlug: string | undefined): Promise<ReadonlySet<string>> {
    if (!foundationSlug) return new Set();

    try {
      if (!(await this.canOpenWorkspace(req, foundationSlug))) return new Set();

      return await this.eventWorkspaceService.listWorkspaceEventIds(req, foundationSlug);
    } catch (error) {
      logger.warning(req, 'get_events', 'Workspace availability could not be resolved; no row will link', { err: error });
      return new Set();
    }
  }

  private async canOpenWorkspace(req: Request, foundationSlug: string): Promise<boolean> {
    if (!(await LaunchDarklyServerService.getInstance().isFlagEnabled(req, EVENT_WORKSPACE_FLAG, false))) return false;
    const personas = await this.personaDetectionService.getPersonas(req);
    return (await getDashboardAccessReason(req, personas, foundationSlug.toLowerCase())) !== 'none';
  }

  /** Behind the `event-company-codes` flag: with it off the event service is not called. A failure adds no rows. */
  private async getServedOnlyRows(req: Request, foundationSlug: string, filters: ServedEventFilters): Promise<FoundationEvent[]> {
    try {
      if (!(await LaunchDarklyServerService.getInstance().isFlagEnabled(req, EVENT_COMPANY_CODES_FLAG, false))) return [];
      const rows = await this.eventServiceEventsService.foundationRows(req, foundationSlug, filters);
      if (rows.length === 0) return [];
      const hasWorkspace = await this.canOpenWorkspace(req, foundationSlug);
      return rows.map((row) => ({ ...row, hasWorkspace }));
    } catch (error) {
      logger.warning(req, 'get_events', 'Event service events could not be added to the list', { err: error });
      return [];
    }
  }
}

/**
 * Mirrors openprofile's community event rules: every field required, real YYYY-MM-DD dates, end not before start.
 * The form requires a start after the local today; here the start may not precede today in UTC, which no time zone's tomorrow does.
 */
function validateCommunityEvent(community: TravelFundCommunityEvent | undefined): void {
  const operation = 'submit_travel_fund_application';
  if (!community) {
    throw ServiceValidationError.forField('communityEvent', 'communityEvent is required for the community event', { operation });
  }

  for (const field of TRAVEL_FUND_COMMUNITY_EVENT_TEXT_FIELDS) {
    if (typeof community[field] !== 'string' || !community[field].trim()) {
      throw ServiceValidationError.forField(`communityEvent.${field}`, `communityEvent.${field} is required`, { operation });
    }
  }

  const start = typeof community.startDate === 'string' ? parseIsoDateAsUtcMidnight(community.startDate) : null;
  const end = typeof community.endDate === 'string' ? parseIsoDateAsUtcMidnight(community.endDate) : null;
  if (!start || !end) {
    throw ServiceValidationError.forField('communityEvent.startDate', 'communityEvent dates must be valid YYYY-MM-DD dates', { operation });
  }

  const now = new Date();
  if (start < new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))) {
    throw ServiceValidationError.forField('communityEvent.startDate', 'communityEvent.startDate must not be in the past', { operation });
  }

  if (end < start) {
    throw ServiceValidationError.forField('communityEvent.endDate', 'communityEvent.endDate must not be before startDate', { operation });
  }
}

/** Refuses a company website the Add Company dialog would not accept, before it reaches organization-service. */
function assertValidCompanyWebsite(req: Request, operation: string, website: string): void {
  if (!isValidCompanyWebsite(website)) {
    throw ServiceValidationError.forField('website', 'website must be a valid URL', { operation, service: 'events_controller', path: req.path });
  }
}
