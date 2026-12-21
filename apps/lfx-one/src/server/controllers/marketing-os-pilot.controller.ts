// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MARKETING_OS_PILOT_REQUEST_HEADER, MARKETING_OS_PILOT_REQUEST_VALUE } from '@lfx-one/shared/constants';
import { MarketingOsPilotKind, MarketingOsPilotOperation } from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { MARKETING_OS_PILOT_BRIEF_CSP, MARKETING_OS_PILOT_BRIEF_DISPOSITION, MARKETING_OS_PILOT_PAGE_CSP } from '../constants';
import { AuthorizationError, InvalidRequestError, ResourceNotFoundError } from '../errors';
import { matchMarketingOsPilotOperation } from '../helpers/marketing-os-pilot.helper';
import { logger } from '../services/logger.service';
import { MarketingOsPilotService } from '../services/marketing-os-pilot.service';
import { getEffectiveUsername, isImpersonating } from '../utils/auth-helper';

const SERVICE = 'marketing_os_pilot_controller';

/**
 * Marketing OS Site Health pilot: the frame document, its assets and six API operations, each relayed as the signed-in
 * user. `authorize` runs before the body is read, `relay` after it.
 */
export class MarketingOsPilotController {
  public constructor(private readonly pilot: MarketingOsPilotService = new MarketingOsPilotService()) {}

  /** Matches the operation, checks the browser boundary, then the pilot flag and the user's own access to TLF. */
  public async authorize(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'marketing_os_pilot_authorize';
    try {
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const matched = matchMarketingOsPilotOperation(req.method, req.originalUrl);
      if (!matched) {
        throw new ResourceNotFoundError('Site Health', undefined, { operation, service: SERVICE });
      }
      this.checkCaller(req, operation);
      this.checkBrowserBoundary(req, matched, operation);

      res.locals['marketingOsPilot'] = { matched, projectUid: await this.pilot.resolveProjectUid(req) };
      next();
    } catch (error) {
      next(error);
    }
  }

  public async relay(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { matched, projectUid } = res.locals['marketingOsPilot'] as { matched: MarketingOsPilotOperation; projectUid: string };
    const operation = 'marketing_os_pilot_relay';
    const startTime = logger.startOperation(req, operation, { kind: matched.kind, method: matched.method });

    const closed = new AbortController();
    res.on('close', () => closed.abort());

    try {
      const answer = await this.pilot.relay(req, projectUid, matched, req.body, closed.signal);
      // `suffix` is rebuilt from validated parts. It names the action, so an approval and a denial read differently.
      const outcome = { kind: matched.kind, upstream_path: matched.suffix, status_code: answer.status };
      if (answer.status < 400) {
        logger.success(req, operation, startTime, outcome);
        this.setSuccessHeaders(res, matched.kind);
      } else {
        logger.warning(req, operation, 'Marketing OS or its gateway refused the request', outcome);
      }
      res.status(answer.status).setHeader('Content-Type', answer.contentType);
      res.send(answer.body);
    } catch (error) {
      // The reader has gone, so there is nobody to answer and nothing went wrong on this side.
      if (closed.signal.aborted) {
        logger.debug(req, operation, 'Request closed before the answer arrived', { kind: matched.kind });
        return;
      }
      next(error);
    }
  }

  /** The pilot acts as the person who signed in. An impersonated session, or one without an LFID, is refused outright. */
  private checkCaller(req: Request, operation: string): void {
    if (isImpersonating(req)) {
      throw new AuthorizationError('Site Health is not available while impersonating a user', { operation, service: SERVICE, code: 'IMPERSONATION' });
    }
    if (!getEffectiveUsername(req)) {
      throw new AuthorizationError('No LFID on this session', { operation, service: SERVICE, code: 'FORBIDDEN' });
    }
  }

  private checkBrowserBoundary(req: Request, matched: MarketingOsPilotOperation, operation: string): void {
    const refuse = (): AuthorizationError => new AuthorizationError('Request refused', { operation, service: SERVICE, code: 'FORBIDDEN' });

    // The session cookie is the only credential a browser may bring here.
    if (req.headers.authorization !== undefined) {
      throw refuse();
    }

    // `none` is a person opening the address themselves. Browsers without fetch metadata send nothing.
    const site = req.get('Sec-Fetch-Site');
    if (site !== undefined && site !== 'same-origin' && !(site === 'none' && matched.kind === 'page')) {
      throw refuse();
    }

    if (matched.kind === 'page' || matched.kind === 'asset') {
      return;
    }
    if (req.get(MARKETING_OS_PILOT_REQUEST_HEADER) !== MARKETING_OS_PILOT_REQUEST_VALUE) {
      throw refuse();
    }
    if (matched.method === 'POST') {
      if (req.get('Origin') !== this.expectedOrigin()) {
        throw refuse();
      }
      if (!req.is('application/json')) {
        throw new InvalidRequestError('Send this request as JSON', 'INVALID_INPUT', { operation, service: SERVICE });
      }
    }
  }

  /** Same default as `authConfig.baseURL` in `server.ts`. */
  private expectedOrigin(): string {
    return new URL(process.env['PCC_BASE_URL'] || 'http://localhost:4000').origin;
  }

  private setSuccessHeaders(res: Response, kind: MarketingOsPilotKind): void {
    switch (kind) {
      case 'page':
        res.setHeader('Content-Security-Policy', MARKETING_OS_PILOT_PAGE_CSP);
        res.setHeader('Referrer-Policy', 'no-referrer');
        break;
      case 'asset':
        // The browser may keep the file, but asks again each time so access is checked before every reuse.
        res.setHeader('Cache-Control', 'private, no-cache');
        break;
      case 'brief':
        res.setHeader('Content-Security-Policy', MARKETING_OS_PILOT_BRIEF_CSP);
        res.setHeader('Content-Disposition', MARKETING_OS_PILOT_BRIEF_DISPOSITION);
        break;
    }
  }
}
