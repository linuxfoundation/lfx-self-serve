// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EXECUTIVE_DIRECTOR_PERSONA,
  PROJECT_ANCESTRY_MAX_DEPTH,
  PROJECT_PARTICIPATING_ORGS_SLUG_PATTERN,
  PROJECT_PARTICIPATING_ORGS_UNAVAILABLE_MESSAGE,
  ROOT_PROJECT_SLUG,
} from '@lfx-one/shared/constants';
import type { Project } from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { AuthorizationError, MicroserviceError, ServiceValidationError } from '../errors';
import { getDashboardAccessReason } from '../helpers/dashboard-access.helper';
import { personaDetectionService } from '../utils/persona-helper';
import { logger } from '../services/logger.service';
import { ProjectService } from '../services/project.service';

// Dashboard access admits the same callers as the client-side dashboardAccessGuard: EDs and LF Staff,
// via server-verified personas (never the spoofable cookie); see getDashboardAccessReason for the
// per-foundation ED and root-writer scoping.
export async function requireDashboardAccess(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await personaDetectionService.getPersonas(req);
    // The foundation travels as a body field on POST, a path param on `/api/foundations/:foundationSlug/...`, else the query.
    const rawSlug = req.method === 'POST' ? req.body?.['foundationSlug'] : (req.params?.['foundationSlug'] ?? req.query['foundationSlug']);
    const requestedSlug = typeof rawSlug === 'string' ? rawSlug.toLowerCase() : '';

    if ((await getDashboardAccessReason(req, result, requestedSlug)) !== 'none') {
      next();
      return;
    }

    logger.warning(req, 'require_dashboard_access', 'User without dashboard access attempted an executive-dashboard endpoint', {
      path: req.path,
      personas: result.personas,
      requested_slug: requestedSlug || undefined,
      scoped_slugs: (result.personaProjects?.[EXECUTIVE_DIRECTOR_PERSONA] ?? []).map((project) => project.projectSlug),
    });

    next(
      new AuthorizationError('Executive dashboard access required for this resource', {
        operation: 'require_dashboard_access',
        service: 'authorization',
        path: req.path,
        code: 'DASHBOARD_ACCESS_REQUIRED',
      })
    );
  } catch (error) {
    next(error);
  }
}

// Variant for routes keyed by a *project* slug (e.g. `/api/projects/:slug/participating-orgs*`), where
// `foundationSlug` is absent so `requireDashboardAccess` would skip scoping. LF Staff pass outright. An executive
// director passes only for a project that is, or sits under, a foundation they direct: the project's parent chain
// is read server-side (metadata only, fails closed) and matched against the ED's scoped projects. Everyone else
// gets 403 — including a root writer with no ED scopes: the page is view-only, so write grants play no part.
// The route's own `requireProjectParticipatingOrgsAccess` (project `viewer`) still runs after this gate.
const projectService = new ProjectService();

export async function requireExecutiveOrLFStaff(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const operation = 'require_executive_or_lf_staff';

  try {
    const slug = req.params['slug'];
    if (typeof slug !== 'string' || !PROJECT_PARTICIPATING_ORGS_SLUG_PATTERN.test(slug)) {
      throw ServiceValidationError.forField('slug', 'Invalid project slug format', { operation });
    }

    const result = await personaDetectionService.getPersonas(req);

    if (result.isLFStaff) {
      next();
      return;
    }

    if (!result.personas.includes(EXECUTIVE_DIRECTOR_PERSONA)) {
      logger.warning(req, operation, 'User without dashboard access attempted an executive-only project endpoint', {
        path: req.path,
        personas: result.personas,
      });
      next(denied(req, operation));
      return;
    }

    const edProjects = result.personaProjects?.[EXECUTIVE_DIRECTOR_PERSONA] ?? [];
    if (edProjects.length === 0) {
      // The ED persona without any scoped foundation (e.g. a root writer): nothing to match against.
      logger.warning(req, operation, 'ED persona without a scoped foundation attempted an executive-only project endpoint', { path: req.path });
      next(denied(req, operation));
      return;
    }
    const edUids = new Set(edProjects.map((project) => project.projectUid));
    const edSlugs = new Set(edProjects.map((project) => project.projectSlug.toLowerCase()));

    // The requested project. A lookup outage is a 503 and an unknown slug a 404, both answered here so the
    // scope decision never depends on a second, separate lookup in the viewer gate agreeing with this one.
    let uid: string;
    let exists: boolean;
    try {
      ({ uid, exists } = await projectService.getProjectIdBySlug(req, slug, { unavailableAsMissing: false }));
    } catch (error) {
      // Same outage contract as `requireProjectParticipatingOrgsAccess`: "couldn't check" is a 503, never a 500.
      throw unavailable(req, operation, '/project-slug-to-uid', error);
    }
    if (!exists) {
      throw new MicroserviceError('Project not found', 404, 'NOT_FOUND', { operation });
    }

    // Climb project -> parent -> ... until an ED-scoped project is found. Ancestor reads are metadata-only
    // (`access: false`); an unreadable ancestor (or the hidden ROOT) simply ends the climb as "not in scope".
    let project: Project;
    try {
      project = await projectService.getProjectById(req, uid, false);
    } catch (error) {
      // A definite upstream answer (e.g. 403/404) passes through; anything else is "couldn't check" -> 503.
      const status = (error as { statusCode?: unknown }).statusCode;
      if (typeof status === 'number' && status < 500) {
        throw error;
      }
      throw unavailable(req, operation, '/projects/:uid', error);
    }
    for (let depth = 0; depth < PROJECT_ANCESTRY_MAX_DEPTH; depth++) {
      if (edUids.has(project.uid) || edSlugs.has((project.slug ?? '').toLowerCase())) {
        next();
        return;
      }
      if (!project.parent_uid) {
        break;
      }
      if (edUids.has(project.parent_uid)) {
        next();
        return;
      }

      let parent: Project;
      try {
        parent = await projectService.getProjectById(req, project.parent_uid, false);
      } catch (error) {
        // Caller-reachable (an unreadable ancestor), so DEBUG rather than a floodable WARN.
        logger.debug(req, operation, 'Project ancestry lookup ended before an ED-scoped foundation was found', { slug, err: error });
        break;
      }
      if (parent.slug === ROOT_PROJECT_SLUG) {
        break;
      }
      project = parent;
    }

    logger.warning(req, operation, 'ED requested a project outside their foundation scope', { path: req.path, requested_slug: slug });
    next(denied(req, operation));
  } catch (error) {
    next(error);
  }
}

function denied(req: Request, operation: string): AuthorizationError {
  return new AuthorizationError('Executive dashboard access required for this resource', {
    operation,
    service: 'authorization',
    path: req.path,
    code: 'DASHBOARD_ACCESS_REQUIRED',
  });
}

function unavailable(req: Request, operation: string, path: string, error: unknown): MicroserviceError {
  logger.warning(req, operation, 'Upstream lookup failed; cannot verify foundation scope', { path, err: error });
  return new MicroserviceError(PROJECT_PARTICIPATING_ORGS_UNAVAILABLE_MESSAGE, 503, 'ACCESS_CHECK_UNAVAILABLE', {
    operation,
    service: 'LFX_V2_SERVICE',
    path,
    clientMessage: PROJECT_PARTICIPATING_ORGS_UNAVAILABLE_MESSAGE,
    originalError: error instanceof Error ? error : undefined,
  });
}
