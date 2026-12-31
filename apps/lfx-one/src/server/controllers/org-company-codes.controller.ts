// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE,
  EVENT_COMPANY_CODE_ERROR_SOURCES,
  EVENT_COMPANY_CODES_OPERATION,
  EVENT_REGISTER_EMAIL_MAX_LENGTH,
  EVENT_REGISTER_EMAIL_PATTERN,
  EVENT_WORKSPACE_EVENT_ID_PATTERN,
  ORG_COMPANY_CODE_SHARE_ERROR_MESSAGES,
  ORG_COMPANY_CODE_SHARE_MAX_MESSAGE_LENGTH,
  ORG_COMPANY_CODE_SHARE_MAX_RECIPIENTS,
  ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE,
  ORG_EVENT_SHARE_ERROR_MESSAGES,
  UUID_REGEX,
} from '@lfx-one/shared/constants';
import type { OrgCompanyCodeList, OrgCompanyCodeShareRequest } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { AuthorizationError, MicroserviceError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { resolveOrgLensEdit } from '../helpers/org-lens-edit-access.helper';
import { assertOrgUid } from '../helpers/org-uid.helper';
import { requireCompanyCodesOffered } from '../middleware/require-company-codes-offered.middleware';
import { AccessCheckService } from '../services/access-check.service';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { logger } from '../services/logger.service';
import { EventUidResolver } from '../services/event-uid-resolver.service';
import { OrgCompanyCodesService } from '../services/org-company-codes.service';
import { OrgLensEventsService } from '../services/org-lens-events.service';
import { isImpersonating } from '../utils/auth-helper';

/**
 * A company's event codes for its admins and Viewers (#7721, #7814): `/api/orgs/:orgUid/lens/events/company-codes`. A code is never
 * logged: success lines carry ids only, and a failed reveal's upstream error is not logged whole.
 */
export class OrgCompanyCodesController {
  public constructor(
    private readonly service: Pick<
      OrgCompanyCodesService,
      'list' | 'reveal' | 'domains' | 'shares' | 'share' | 'eventShareSummary' | 'eventShares' | 'shareEvent'
    > = new OrgCompanyCodesService(),
    private readonly flags: Pick<LaunchDarklyServerService, 'isFlagEnabled'> = LaunchDarklyServerService.getInstance(),
    private readonly access: Pick<AccessCheckService, 'checkSingleAccessStrict'> = new AccessCheckService(),
    private readonly orgEvents: Pick<OrgLensEventsService, 'getRegisterSlug'> = new OrgLensEventsService(),
    private readonly resolver: Pick<EventUidResolver, 'resolveDetailed'> = new EventUidResolver()
  ) {}

  public requireOffered(req: Request, res: Response, next: NextFunction): Promise<void> {
    return requireCompanyCodesOffered(this.flags, req, res, next);
  }

  /** Company admins only (`b2b_org#writer`): revealing a code and sharing it. */
  public requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
    return this.guard(req, res, next, false);
  }

  /**
   * Company admins and `b2b_org#auditor` (#7814): the list and the share history. `auditor` is the relation the event
   * service reads these with; besides Company Admin Viewers it covers key contacts, LF staff and the parent cascade.
   * `res.locals['canShare']` says whether the caller is an admin.
   */
  public requireViewer(req: Request, res: Response, next: NextFunction): Promise<void> {
    return this.guard(req, res, next, true);
  }

  public async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_org_company_codes';
    const startTime = logger.startOperation(req, operation);
    try {
      const orgUid = req.params['orgUid'];
      assertOrgUid(orgUid, operation);
      const [codes, domains] = await Promise.all([this.service.list(req, orgUid), this.service.domains(req, orgUid)]);
      // A working code is a credential, so an impersonated session sees what a Viewer sees.
      const body: OrgCompanyCodeList = { codes, domains, canShare: res.locals['canShare'] === true && !isImpersonating(req) };
      res.json(body);
      logger.success(req, operation, startTime, { org_uid: orgUid, count: body.codes.length });
    } catch (error) {
      next(error);
    }
  }

  public async reveal(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'reveal_org_company_code';
    const startTime = logger.startOperation(req, operation);
    try {
      const { orgUid, codeUid } = this.ids(req, operation);
      res.json(await this.service.reveal(req, orgUid, codeUid));
      // Which code, never the code.
      logger.success(req, operation, startTime, { org_uid: orgUid, code_uid: codeUid });
    } catch (error) {
      this.fail(req, res, next, error, operation, (status) =>
        status === 403 || status === 404 ? ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE : EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE
      );
    }
  }

  /** The share history. It holds email addresses, so only counts are logged. */
  public async shares(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_org_company_code_shares';
    const startTime = logger.startOperation(req, operation);
    try {
      const { orgUid, codeUid } = this.ids(req, operation);
      const body = await this.service.shares(req, orgUid, codeUid);
      res.json(body);
      logger.success(req, operation, startTime, { org_uid: orgUid, code_uid: codeUid, count: body.shares.length });
    } catch (error) {
      this.fail(req, res, next, error, operation, (status) => ORG_COMPANY_CODE_SHARE_ERROR_MESSAGES[status] ?? EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE);
    }
  }

  public async share(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'share_org_company_code';
    const startTime = logger.startOperation(req, operation);
    try {
      const { orgUid, codeUid } = this.ids(req, operation);
      const idempotencyKey = req.get('Idempotency-Key') ?? '';
      if (!UUID_REGEX.test(idempotencyKey)) {
        throw ServiceValidationError.forField('Idempotency-Key', 'A UUID Idempotency-Key header is required', { operation });
      }
      const result = await this.service.share(req, orgUid, codeUid, idempotencyKey, this.shareRequest(req.body, operation));
      res.json(result);
      logger.success(req, operation, startTime, { org_uid: orgUid, code_uid: codeUid, sent: result.sent.length, refused: result.refused.length });
    } catch (error) {
      this.fail(req, res, next, error, operation, (status) => ORG_COMPANY_CODE_SHARE_ERROR_MESSAGES[status] ?? EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE);
    }
  }

  /** People each event was shared with without a code (#7832). */
  public async eventShareSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'summarize_org_event_shares';
    const startTime = logger.startOperation(req, operation);
    try {
      const orgUid = req.params['orgUid'];
      assertOrgUid(orgUid, operation);
      const body = await this.service.eventShareSummary(req, orgUid);
      res.json(body);
      logger.success(req, operation, startTime, { org_uid: orgUid, count: body.events.length });
    } catch (error) {
      this.fail(req, res, next, error, operation, (status) => ORG_EVENT_SHARE_ERROR_MESSAGES[status] ?? EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE);
    }
  }

  /** An event's share history. It holds email addresses, so only counts are logged. */
  public async eventShares(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_org_event_shares';
    const startTime = logger.startOperation(req, operation);
    try {
      const { orgUid, eventId } = this.eventIds(req, operation);
      const body = await this.service.eventShares(req, orgUid, eventId);
      res.json(body);
      logger.success(req, operation, startTime, { org_uid: orgUid, event_id: eventId, count: body.shares.length });
    } catch (error) {
      this.fail(req, res, next, error, operation, (status) => ORG_EVENT_SHARE_ERROR_MESSAGES[status] ?? EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE);
    }
  }

  /** Emails the register link of one of the company's own events. */
  public async shareEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'share_org_event';
    const startTime = logger.startOperation(req, operation);
    try {
      const { orgUid, eventId } = this.eventIds(req, operation);
      const idempotencyKey = req.get('Idempotency-Key') ?? '';
      if (!UUID_REGEX.test(idempotencyKey)) {
        throw ServiceValidationError.forField('Idempotency-Key', 'A UUID Idempotency-Key header is required', { operation });
      }
      const body = this.shareRequest(req.body, operation);
      const event = await this.orgEvents.getRegisterSlug(req, orgUid, eventId);
      if (!event) {
        throw new ResourceNotFoundError('Event', eventId, { operation, service: EVENT_COMPANY_CODES_OPERATION });
      }
      const slug = await this.ownSlug(req, event.slug, eventId);
      const result = await this.service.shareEvent(req, orgUid, eventId, idempotencyKey, body, slug);
      res.json(result);
      logger.success(req, operation, startTime, { org_uid: orgUid, event_id: eventId, sent: result.sent.length, refused: result.refused.length });
    } catch (error) {
      this.fail(req, res, next, error, operation, (status) => ORG_EVENT_SHARE_ERROR_MESSAGES[status] ?? EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE);
    }
  }

  /** A page slug is sent only when it opens this event: a reused one names another edition, and the event ID works too. */
  private async ownSlug(req: Request, slug: string | undefined, eventId: string): Promise<string | undefined> {
    if (!slug) return undefined;
    try {
      const resolution = await this.resolver.resolveDetailed(req, slug);
      return resolution.kind === 'found' && resolution.value.eventUid === eventId ? slug : undefined;
    } catch (error) {
      logger.warning(req, 'share_org_event', 'The page slug could not be checked; the link uses the event ID', { event_id: eventId, err: error });
      return undefined;
    }
  }

  private eventIds(req: Request, operation: string): { orgUid: string; eventId: string } {
    const orgUid = req.params['orgUid'];
    assertOrgUid(orgUid, operation);
    const eventId = String(req.params['eventId'] ?? '');
    if (!EVENT_WORKSPACE_EVENT_ID_PATTERN.test(eventId)) {
      throw ServiceValidationError.forField('eventId', 'Invalid eventId format', { operation });
    }
    return { orgUid, eventId };
  }

  private async guard(req: Request, res: Response, next: NextFunction, viewers: boolean): Promise<void> {
    const operation = 'require_company_codes_access';
    try {
      const orgUid = req.params['orgUid'];
      assertOrgUid(orgUid, operation);
      const decision = await resolveOrgLensEdit(req, orgUid, operation);
      if (decision.kind === 'allowed') {
        res.locals['canShare'] = true;
        next();
        return;
      }
      if (viewers && (await this.isAuditor(req, orgUid, operation))) {
        next();
        return;
      }
      if (decision.kind === 'unverifiable') {
        throw this.unverifiable(operation, decision.path);
      }
      throw new AuthorizationError('Only company admins can see event codes', { operation, service: EVENT_COMPANY_CODES_OPERATION });
    } catch (error) {
      next(error);
    }
  }

  private async isAuditor(req: Request, orgUid: string, operation: string): Promise<boolean> {
    try {
      return await this.access.checkSingleAccessStrict(req, { resource: 'b2b_org', id: orgUid, access: 'auditor' });
    } catch (error) {
      logger.warning(req, operation, 'Authorizer check failed; cannot verify Viewer access', { org_uid: orgUid, err: error });
      throw this.unverifiable(operation, '/access-check');
    }
  }

  private unverifiable(operation: string, path?: string): MicroserviceError {
    return new MicroserviceError("Couldn't verify your permissions right now. Please try again.", 503, 'ROLE_GRANTS_UNAVAILABLE', {
      operation,
      service: 'LFX_V2_SERVICE',
      ...(path ? { path } : {}),
    });
  }

  private ids(req: Request, operation: string): { orgUid: string; codeUid: string } {
    const orgUid = req.params['orgUid'];
    assertOrgUid(orgUid, operation);
    const codeUid = String(req.params['codeUid'] ?? '');
    if (!UUID_REGEX.test(codeUid)) {
      throw ServiceValidationError.forField('codeUid', 'Invalid codeUid format', { operation });
    }
    return { orgUid, codeUid };
  }

  /** Built field by field. The event service decides which addresses are the company's; no address is echoed in a refusal here. */
  private shareRequest(body: unknown, operation: string): OrgCompanyCodeShareRequest {
    const { emails, message } = (body ?? {}) as { emails?: unknown; message?: unknown };
    if (
      !Array.isArray(emails) ||
      emails.length === 0 ||
      emails.length > ORG_COMPANY_CODE_SHARE_MAX_RECIPIENTS ||
      !emails.every((email) => typeof email === 'string' && email.length <= EVENT_REGISTER_EMAIL_MAX_LENGTH && EVENT_REGISTER_EMAIL_PATTERN.test(email))
    ) {
      throw ServiceValidationError.forField('emails', `Enter 1 to ${ORG_COMPANY_CODE_SHARE_MAX_RECIPIENTS} email addresses`, { operation });
    }
    if (message !== undefined && (typeof message !== 'string' || message.length > ORG_COMPANY_CODE_SHARE_MAX_MESSAGE_LENGTH)) {
      throw ServiceValidationError.forField('message', `The message is up to ${ORG_COMPANY_CODE_SHARE_MAX_MESSAGE_LENGTH} characters`, { operation });
    }
    return { emails: emails as string[], ...(message?.trim() ? { message: message.trim() } : {}) };
  }

  /** The upstream status with our own copy; its error object is not logged or passed on. */
  private fail(req: Request, res: Response, next: NextFunction, error: unknown, operation: string, message: (status: number) => string): void {
    if (
      !(error instanceof MicroserviceError) ||
      !EVENT_COMPANY_CODE_ERROR_SOURCES.includes(error.service ?? '') ||
      error.statusCode < 400 ||
      error.statusCode >= 600
    ) {
      next(error);
      return;
    }
    logger.warning(req, operation, 'A company code request failed upstream', { status: error.statusCode, error_code: error.code });
    res.status(error.statusCode).json({ error: message(error.statusCode) });
  }
}
