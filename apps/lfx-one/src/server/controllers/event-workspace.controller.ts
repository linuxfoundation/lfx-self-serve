// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_COMPANY_CODES_FLAG,
  EVENT_WORKSPACE_EVENT_ID_PATTERN,
  EVENT_WORKSPACE_FLAG,
  HEALTH_METRICS_PROJECT_SLUG_PATTERN,
} from '@lfx-one/shared/constants';
import { NextFunction, Request, Response } from 'express';

import { ResourceNotFoundError, ServiceValidationError } from '../errors';
import { EventWorkspaceService } from '../services/event-workspace.service';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { logger } from '../services/logger.service';
import { isImpersonating } from '../utils/auth-helper';

/**
 * Foundation lens event workspace (#6720): `GET /api/foundations/:foundationSlug/events/:eventId/workspace`.
 * The router runs `requireDashboardAccess` first (the guard Health Metrics uses, scoped to the path's foundation);
 * the flag is checked here, server-side, and any evaluation failure reads as off, which answers 404.
 */
export class EventWorkspaceController {
  public constructor(
    private readonly eventWorkspaceService: EventWorkspaceService = new EventWorkspaceService(),
    private readonly flags: LaunchDarklyServerService = LaunchDarklyServerService.getInstance()
  ) {}

  public async getWorkspace(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_event_workspace';
    const startTime = logger.startOperation(req, operation);

    try {
      // Responses depend on the caller's grant and the flag, so no shared cache may keep them.
      res.setHeader('Cache-Control', 'private, no-store');

      const enabled = await this.flags.isFlagEnabled(req, EVENT_WORKSPACE_FLAG, false);
      if (!enabled) {
        // The answer reads like a missing event, so the log says it was the flag, and whose evaluation it was (#7893).
        logger.info(req, operation, 'Event workspace not offered: the flag is off for this request', {
          flag: EVENT_WORKSPACE_FLAG,
          impersonating: isImpersonating(req),
          flags_ready: this.flags.isReady?.(),
        });
        throw new ResourceNotFoundError('Event workspace', undefined, { operation, service: 'event_workspace_controller', path: req.path });
      }

      const foundationSlug = req.params['foundationSlug'] ?? '';
      const eventId = req.params['eventId'] ?? '';
      if (!HEALTH_METRICS_PROJECT_SLUG_PATTERN.test(foundationSlug)) {
        throw ServiceValidationError.forField('foundationSlug', 'Invalid foundationSlug format', { operation });
      }
      if (!EVENT_WORKSPACE_EVENT_ID_PATTERN.test(eventId)) {
        throw ServiceValidationError.forField('eventId', 'Invalid eventId format', { operation });
      }

      // Event-service-only events are listed behind the company codes flag, so their workspace opens behind it too.
      const servedOnly = await this.flags.isFlagEnabled(req, EVENT_COMPANY_CODES_FLAG, false);
      const workspace = await this.eventWorkspaceService.getWorkspace(req, { foundationSlug, eventId }, { servedOnly });

      logger.success(req, operation, startTime, {
        foundation_slug: foundationSlug,
        event_id: eventId,
        is_past_event: workspace.event.isPastEvent,
        // Blocks that failed or have no measurement; "not applicable" and not-yet-built panels are expected gaps, not problems.
        unread_blocks: Object.values(workspace).filter((block) => block?.reason === 'source-unavailable' || block?.reason === 'not-measured').length,
      });

      res.json(workspace);
    } catch (error) {
      next(error);
    }
  }
}
