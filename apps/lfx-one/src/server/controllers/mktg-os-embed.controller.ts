// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MKTG_OS_EMBED_ERROR_CODES, MKTG_OS_EMBED_SLUG_PATTERN } from '@lfx-one/shared/constants';
import type { MktgOsEmbedAccessResponse, MktgOsEmbedMembershipAnswer, MktgOsEmbedOrg } from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { AuthorizationError, ResourceNotFoundError } from '../errors';
import { logger } from '../services/logger.service';
import { MktgOsEmbedService } from '../services/mktg-os-embed.service';
import { isImpersonating } from '../utils/auth-helper';

/** Sign-in for the embedded Marketing OS app. See `MktgOsEmbedService`. */
export class MktgOsEmbedController {
  private readonly service = new MktgOsEmbedService();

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
