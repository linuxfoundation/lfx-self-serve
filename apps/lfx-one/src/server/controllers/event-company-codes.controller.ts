// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_COMPANY_CODE_REASON_MESSAGES,
  EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE,
  EVENT_COMPANY_CODE_ERROR_MESSAGES,
  EVENT_COMPANY_CODE_EXISTS_ERROR,
  EVENT_COMPANY_CODE_MAX_NAME_LENGTH,
  EVENT_COMPANY_CODE_ERROR_SOURCES,
  EVENT_REGISTER_IDEMPOTENCY_KEY_PATTERN,
  EVENT_WORKSPACE_EVENT_ID_PATTERN,
  HEALTH_METRICS_PROJECT_SLUG_PATTERN,
  ORG_ACCOUNT_ID_PATTERN,
  UUID_REGEX,
} from '@lfx-one/shared/constants';
import type { EventCompanyCodeList, EventCompanyCodeRequest, EventWorkspaceQuery } from '@lfx-one/shared/interfaces';
import { isLocalDateOnlyString } from '@lfx-one/shared/utils/date-time.utils';
import { isCompanyCodeCapacity, isCompanyCodeValue } from '@lfx-one/shared/utils/event-company-codes.utils';
import { NextFunction, Request, Response } from 'express';

import { MicroserviceError, ServiceValidationError } from '../errors';
import { requireCompanyCodesOffered } from '../middleware/require-company-codes-offered.middleware';
import { EventCompanyCodesService } from '../services/event-company-codes.service';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { logger } from '../services/logger.service';

/**
 * Company codes in the event workspace (#7720): `/api/foundations/:foundationSlug/events/:eventId/company-codes`.
 * A code is never logged: log lines carry the operation and status only, and an upstream error is never logged whole.
 */
export class EventCompanyCodesController {
  public constructor(
    private readonly service: Pick<EventCompanyCodesService, 'list' | 'create' | 'addUses' | 'extendExpiry'> = new EventCompanyCodesService(),
    private readonly flags: Pick<LaunchDarklyServerService, 'isFlagEnabled'> = LaunchDarklyServerService.getInstance()
  ) {}

  /** Runs before the access guard; see {@link requireCompanyCodesOffered}. */
  public requireOffered(req: Request, res: Response, next: NextFunction): Promise<void> {
    return requireCompanyCodesOffered(this.flags, req, res, next);
  }

  public async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_event_company_codes';
    const startTime = logger.startOperation(req, operation);
    try {
      const body: EventCompanyCodeList = await this.service.list(req, this.query(req, operation));
      res.json(body);
      logger.success(req, operation, startTime, { count: body.codes.length });
    } catch (error) {
      this.fail(req, res, next, error, operation);
    }
  }

  public async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'create_event_company_code';
    const startTime = logger.startOperation(req, operation);
    try {
      const query = this.query(req, operation);
      const key = req.header('Idempotency-Key') ?? '';
      if (!EVENT_REGISTER_IDEMPOTENCY_KEY_PATTERN.test(key)) {
        throw ServiceValidationError.forField('Idempotency-Key', 'A valid Idempotency-Key header is required', { operation });
      }
      const input = this.input(req, operation);
      const issued = await this.service.create(req, query, key, input);
      res.status(201).json(issued);
      // What was issued, never the code.
      logger.success(req, operation, startTime, {
        event_id: query.eventId,
        company_uid: input.companyUid,
        method: input.method,
        value: input.value,
        capacity: input.capacity,
      });
    } catch (error) {
      this.fail(req, res, next, error, operation);
    }
  }

  public async addUses(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'add_event_company_code_uses';
    const startTime = logger.startOperation(req, operation);
    try {
      const { query, codeUid, key } = this.change(req, operation);
      const { capacity } = (req.body ?? {}) as { capacity?: unknown };
      if (!isCompanyCodeCapacity(capacity)) {
        throw ServiceValidationError.forField('capacity', 'A valid number of uses is required', { operation });
      }
      res.json(await this.service.addUses(req, query, codeUid, key, capacity));
      logger.success(req, operation, startTime, { event_id: query.eventId, code_uid: codeUid, capacity });
    } catch (error) {
      this.fail(req, res, next, error, operation);
    }
  }

  public async extendExpiry(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'extend_event_company_code_expiry';
    const startTime = logger.startOperation(req, operation);
    try {
      const { query, codeUid, key } = this.change(req, operation);
      const { expiresOn } = (req.body ?? {}) as { expiresOn?: unknown };
      if (!isLocalDateOnlyString(expiresOn)) {
        throw ServiceValidationError.forField('expiresOn', 'A valid expiry date is required', { operation });
      }
      res.json(await this.service.extendExpiry(req, query, codeUid, key, expiresOn));
      logger.success(req, operation, startTime, { event_id: query.eventId, code_uid: codeUid, expires_on: expiresOn });
    } catch (error) {
      this.fail(req, res, next, error, operation);
    }
  }

  /** What every change to an issued code names: the event, the code and the request's key. */
  private change(req: Request, operation: string): { query: EventWorkspaceQuery; codeUid: string; key: string } {
    const query = this.query(req, operation);
    const codeUid = String(req.params['codeUid'] ?? '');
    if (!UUID_REGEX.test(codeUid)) {
      throw ServiceValidationError.forField('codeUid', 'Invalid codeUid format', { operation });
    }
    const key = req.header('Idempotency-Key') ?? '';
    if (!EVENT_REGISTER_IDEMPOTENCY_KEY_PATTERN.test(key)) {
      throw ServiceValidationError.forField('Idempotency-Key', 'A valid Idempotency-Key header is required', { operation });
    }
    return { query, codeUid, key };
  }

  private query(req: Request, operation: string): EventWorkspaceQuery {
    const foundationSlug = String(req.params['foundationSlug'] ?? '');
    const eventId = String(req.params['eventId'] ?? '');
    if (!HEALTH_METRICS_PROJECT_SLUG_PATTERN.test(foundationSlug)) {
      throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', { operation });
    }
    if (!EVENT_WORKSPACE_EVENT_ID_PATTERN.test(eventId)) {
      throw ServiceValidationError.forField('eventId', 'Invalid eventId format', { operation });
    }
    return { foundationSlug, eventId };
  }

  /** Only the fields named here go on: the event's slug and name are the server's, never the caller's. */
  private input(req: Request, operation: string): EventCompanyCodeRequest {
    const body = (req.body ?? {}) as Partial<Record<keyof EventCompanyCodeRequest, unknown>>;
    const { companyUid, method, value, capacity, expiresOn } = body;
    const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : '';
    if (typeof companyUid !== 'string' || !ORG_ACCOUNT_ID_PATTERN.test(companyUid)) {
      throw ServiceValidationError.forField('companyUid', 'A company is required', { operation });
    }
    if (!companyName || companyName.length > EVENT_COMPANY_CODE_MAX_NAME_LENGTH) {
      throw ServiceValidationError.forField('companyName', 'A company name is required', { operation });
    }
    if ((method !== 'percent' && method !== 'amount') || !isCompanyCodeValue(method, value)) {
      throw ServiceValidationError.forField('value', 'A valid discount is required', { operation });
    }
    if (!isCompanyCodeCapacity(capacity)) {
      throw ServiceValidationError.forField('capacity', 'A valid number of uses is required', { operation });
    }
    if (!isLocalDateOnlyString(expiresOn)) {
      throw ServiceValidationError.forField('expiresOn', 'A valid expiry date is required', { operation });
    }
    return { companyUid, companyName, method, value, capacity, expiresOn };
  }

  /**
   * The event service's status with our own copy; its error object is not logged or passed on. Anything else, a
   * warehouse failure included, goes to the error handler.
   */
  private fail(req: Request, res: Response, next: NextFunction, error: unknown, operation: string): void {
    if (
      !(error instanceof MicroserviceError) ||
      !EVENT_COMPANY_CODE_ERROR_SOURCES.includes(error.service ?? '') ||
      error.statusCode < 400 ||
      error.statusCode >= 600
    ) {
      next(error);
      return;
    }
    const code = typeof error.errorBody?.code === 'string' ? error.errorBody.code : undefined;
    logger.warning(req, operation, 'A company code request to the event service failed', { status: error.statusCode, code, error_code: error.code });
    // The first code's UID, so the dialog can switch to it (#7866).
    const existingUid = code === EVENT_COMPANY_CODE_EXISTS_ERROR ? error.errorBody?.uid : undefined;
    const codeUid = typeof existingUid === 'string' && UUID_REGEX.test(existingUid) ? existingUid : undefined;
    if (error.statusCode === 429 && error.retryAfter) {
      res.setHeader('Retry-After', error.retryAfter);
    }
    res.status(error.statusCode).json({
      error:
        (code ? EVENT_COMPANY_CODE_REASON_MESSAGES[code] : undefined) ??
        EVENT_COMPANY_CODE_ERROR_MESSAGES[error.statusCode] ??
        EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE,
      ...(code ? { code } : {}),
      ...(codeUid ? { codeUid } : {}),
    });
  }
}
