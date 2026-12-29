// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isDeepStrictEqual } from 'node:util';

import { MKTG_OS_EMBED_ERROR_CODES, MKTG_OS_EMBED_FRAME_SOURCE, MKTG_OS_EMBED_SLUG_PATTERN, MKTG_OS_SUMMARY_ORIGINS } from '@lfx-one/shared/constants';
import type {
  MktgOsDashboardRequest,
  MktgOsEmbedAccessResponse,
  MktgOsEmbedMembershipAnswer,
  MktgOsEmbedOrg,
  MktgOsEmbedPerson,
  MktgOsMemberSearch,
} from '@lfx-one/shared/interfaces';
import { isMktgOsMemberPilot, parseMktgOsEmbedFrameMessage } from '@lfx-one/shared/utils';
import { NextFunction, Request, Response } from 'express';

import { AuthorizationError, ResourceNotFoundError } from '../errors';
import { DashboardDiagnostic } from '../helpers/mktg-os-dashboard-diagnostic.helper';
import { signDashboardProof } from '../helpers/mktg-os-embed-ticket.helper';
import { logger } from '../services/logger.service';
import { MktgOsEmbedService } from '../services/mktg-os-embed.service';
import { MktgOsMemberService } from '../services/mktg-os-member.service';
import { isImpersonating } from '../utils/auth-helper';

/** Sign-in for the embedded Marketing OS app. See `MktgOsEmbedService`. */
export class MktgOsEmbedController {
  private readonly service = new MktgOsEmbedService();
  private readonly memberService = new MktgOsMemberService();

  public async members(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'search_mktg_os_members';
    const dashboard = req.body?.type === 'lfx-member-summary' || req.body?.type === 'lfx-member-engagement';
    const diagnostic = dashboard ? new DashboardDiagnostic() : undefined;
    const startTime = diagnostic ? 0 : logger.startOperation(req, operation);
    if (!this.memberService.enabled() || !this.service.hasInstances()) {
      diagnostic?.finish('disabled');
      next(this.notFound(req, operation));
      return;
    }
    const { origin, ...payload } = req.body ?? {};
    const message = parseMktgOsEmbedFrameMessage({ ...payload, source: MKTG_OS_EMBED_FRAME_SOURCE });
    if (
      (message?.type !== 'lfx-member-search' && message?.type !== 'lfx-member-summary' && message?.type !== 'lfx-member-engagement') ||
      typeof origin !== 'string' ||
      (message.type !== 'lfx-member-search' && Object.hasOwn(payload, 'source'))
    ) {
      diagnostic?.finish('invalid');
      res.status(400).json({ ok: false });
      return;
    }
    const cancellation = new AbortController();
    const abort = () => cancellation.abort();
    const { signal } = cancellation;
    const disconnected = () => {
      diagnostic?.finish('disconnect');
      abort();
    };
    res.once('close', disconnected);
    const timer = setTimeout(
      () => {
        diagnostic?.finish('timeout');
        if (!diagnostic && !signal.aborted) logger.warning(req, operation, 'Delegated member search timed out', { project: message.project });
        abort();
        if (!res.destroyed && !res.headersSent) res.status(503).json({ ok: false });
      },
      dashboard ? 28_000 : 22_000
    );
    try {
      diagnostic?.at('binding');
      const person = this.service.person(req);
      const bearer = req.bearerToken;
      if (!person || !this.isMemberRequestBound(req, message, person, origin, bearer)) {
        diagnostic?.finish('denied');
        res.status(403).json({ ok: false });
        return;
      }
      const refresh = req.appSession?.['refresh_token'];
      const current = () => {
        const actor = this.service.person(req);
        return (
          !signal.aborted &&
          this.isMemberRequestBound(req, message, person, origin, bearer) &&
          this.memberService.enabled() &&
          actor?.legacySub === person.legacySub &&
          actor.username === person.username &&
          !!refresh &&
          req.appSession?.['refresh_token'] === refresh
        );
      };
      diagnostic?.at('membership');
      const org = await this.service.resolveOrg(req, message.project);
      signal.throwIfAborted();
      const allowed =
        current() &&
        org?.slug === message.project &&
        org.origin === req.body.origin &&
        (await this.service.membership(req, org, person, message.project)) === 'active';
      signal.throwIfAborted();
      if (!org || !allowed || !current()) {
        diagnostic?.finish('denied');
        res.status(403).json({ ok: false });
        return;
      }
      const result =
        message.type !== 'lfx-member-search'
          ? await this.memberService.summary(req, person, message, signal, diagnostic)
          : await this.memberService.search(req, person, message.project, message.searchName, signal);
      signal.throwIfAborted();
      if (result.ok) diagnostic?.at('access-recheck');
      if (result.ok && current() && (await this.service.membership(req, org, person, message.project)) === 'active' && current()) {
        signal.throwIfAborted();
        if (message.type !== 'lfx-member-search') {
          diagnostic?.at('signing');
          if (!('visibility' in result)) throw new Error('Missing summary');
          const ticket = signDashboardProof(person.username, message, result);
          if (!ticket) throw new Error('Missing proof');
          diagnostic?.at('delivery');
          res.json({ ok: true, ticket });
          diagnostic?.finish('success');
        } else {
          res.json(result);
          logger.success(req, operation, startTime, { project: message.project });
        }
        return;
      }
      diagnostic?.finish(result.ok ? 'denied' : 'unavailable');
    } catch (error) {
      diagnostic?.fail(error);
      // The deadline and disconnect handlers may already have ended the request.
      if (!signal.aborted && !res.destroyed && !res.headersSent) {
        if (!diagnostic) logger.warning(req, operation, 'Delegated member search unavailable', { project: message.project });
        res.status(503).json({ ok: false });
      }
      abort();
      // Do not include tokens, tool output, user input, or upstream exception text in logs.
    } finally {
      clearTimeout(timer);
      res.off('close', disconnected);
    }
    if (signal.aborted) return;
    if (!diagnostic) logger.warning(req, operation, 'Delegated member search unavailable', { project: message.project });
    res.status(503).json({ ok: false });
  }

  /** Membership is verified on the instance for every request, including renewals. */
  public async access(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_mktg_os_embed_access';
    const startTime = logger.startOperation(req, operation);
    try {
      const projectSlug = this.requestedProject(req, operation);
      const org = await this.service.resolveOrg(req, projectSlug);
      // `person` is null while impersonating, so nobody is shown as a member as somebody else.
      const person = org ? this.service.person(req) : null;
      const answer: MktgOsEmbedMembershipAnswer = org && person ? await this.service.membership(req, org, person, projectSlug) : 'none';
      const body: MktgOsEmbedAccessResponse = {
        member: answer === 'active',
        reachable: answer !== 'unavailable',
        org: org?.slug ?? null,
        origin: org?.origin ?? null,
      };
      logger.success(req, operation, startTime, { project: projectSlug, org: body.org, member: body.member, reachable: body.reachable });
      res.json(body);
    } catch (error) {
      next(error);
    }
  }

  /**
   * `GET /api/mktg-os-embed/ticket?project=<slug>`: a signed ticket the embedded app exchanges for
   * its own session, for the instance of the foundation that serves the project.
   *
   * Recheck the signed-in user against both LFX project access and live instance membership.
   * Impersonation must never create a real Marketing OS session for the target user.
   */
  public async ticket(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_mktg_os_embed_ticket';
    const startTime = logger.startOperation(req, operation);
    try {
      const projectSlug = this.requestedProject(req, operation);
      if (isImpersonating(req)) {
        throw new AuthorizationError('Marketing OS is unavailable while impersonating another user', {
          operation,
          service: 'mktg_os_embed',
          path: req.path,
          code: MKTG_OS_EMBED_ERROR_CODES.IMPERSONATION_BLOCKED,
        });
      }

      const org = this.served(await this.service.resolveOrg(req, projectSlug), req, operation);
      const person = this.service.person(req);
      if (!person) {
        throw new AuthorizationError('A verified LFID username is required to open Marketing OS', {
          operation,
          service: 'mktg_os_embed',
          path: req.path,
          code: MKTG_OS_EMBED_ERROR_CODES.IDENTITY_REQUIRED,
        });
      }

      const answer = await this.service.membership(req, org, person, projectSlug);
      // The audience is the instance configured for this project; `project` stays the project the person selected.
      const ticket = answer === 'active' ? await this.service.mintTicket(req, person, org, projectSlug) : null;
      if (!ticket) {
        throw new AuthorizationError('Marketing OS access is required for this project', {
          operation,
          service: 'mktg_os_embed',
          path: req.path,
          code: MKTG_OS_EMBED_ERROR_CODES.ACCESS_REQUIRED,
        });
      }

      // Never the ticket itself: it signs somebody in.
      logger.success(req, operation, startTime, { project: projectSlug, org: org.slug });
      res.json(ticket);
    } catch (error) {
      next(error);
    }
  }

  /** Verifies that the caller identity, pilot origin, and (for dashboards) token and instance map still match. */
  private isMemberRequestBound(
    req: Request,
    message: MktgOsMemberSearch | MktgOsDashboardRequest,
    person: MktgOsEmbedPerson,
    origin: string,
    bearer: string | undefined
  ): boolean {
    if (person.username !== message.username || isImpersonating(req) || req.oidc?.user?.['sub'] !== person.legacySub) {
      return false;
    }
    if (message.type === 'lfx-member-search') {
      return isMktgOsMemberPilot(message.project, origin);
    }
    return (
      MKTG_OS_SUMMARY_ORIGINS[message.project] === origin &&
      !!bearer &&
      bearer === req.bearerToken &&
      req.oidc?.isAuthenticated() === true &&
      isDeepStrictEqual(JSON.parse(process.env['MKTG_OS_EMBED_INSTANCES'] ?? '{}'), MKTG_OS_SUMMARY_ORIGINS)
    );
  }

  /** The project the request names; a 404 when it is not a slug or this deployment lists no instance. */
  private requestedProject(req: Request, operation: string): string {
    const project = req.query['project'];
    const asciiLower = typeof project === 'string' ? project.replace(/[A-Z]/g, (letter) => letter.toLowerCase()) : '';
    if (typeof project !== 'string' || !MKTG_OS_EMBED_SLUG_PATTERN.test(asciiLower) || !this.service.hasInstances()) {
      throw this.notFound(req, operation);
    }

    return project;
  }

  /** The foundation `resolveOrg` answered; a 404 when no instance serves the project. */
  private served(org: MktgOsEmbedOrg | null, req: Request, operation: string): MktgOsEmbedOrg {
    if (!org) {
      throw this.notFound(req, operation);
    }

    return org;
  }

  private notFound(req: Request, operation: string): ResourceNotFoundError {
    return new ResourceNotFoundError('Marketing OS', undefined, { operation, service: 'mktg_os_embed', path: req.path });
  }
}
