// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_PUBLIC_PAGE_FLAG,
  PUBLIC_EVENT_ANONYMOUS_FLAG_CONTEXT,
  PUBLIC_EVENT_SLUG_MAX_LENGTH,
  PUBLIC_EVENT_SLUG_PATTERN,
} from '@lfx-one/shared/constants';
import { NextFunction, Request, Response } from 'express';

import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { logger } from '../services/logger.service';
import { PublicEventService } from '../services/public-event.service';
import { getEffectiveUsername } from '../utils/auth-helper';

const OPERATION = 'get_public_event';

/** Controller for the public event page (#7936). Only the slug is logged. */
export class PublicEventController {
  public constructor(
    private readonly events: PublicEventService = new PublicEventService(),
    private readonly flags: LaunchDarklyServerService = LaunchDarklyServerService.getInstance()
  ) {}

  /**
   * GET /public/api/events/:eventSlug — 404 while `EVENT_PUBLIC_PAGE_FLAG` is off for the visitor or when the event service does not serve
   * the slug, 503 when it cannot be read.
   */
  public async getPublicEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
    const slug = req.params['eventSlug'] ?? '';
    const startTime = logger.startOperation(req, OPERATION, { event_slug: slug });
    const notFound = () => new ResourceNotFoundError('Event', slug, { operation: OPERATION, service: 'public_event_controller', path: req.path });

    try {
      // The answer depends on the session cookie (flag targeting), and a 404 must not outlive the moment the page is turned on.
      res.setHeader('Cache-Control', 'private, no-store');
      res.vary('Cookie');
      const signedIn = !!getEffectiveUsername(req);
      const enabled = await this.flags.isFlagEnabled(req, EVENT_PUBLIC_PAGE_FLAG, false, signedIn ? undefined : PUBLIC_EVENT_ANONYMOUS_FLAG_CONTEXT);
      if (!enabled || slug.length > PUBLIC_EVENT_SLUG_MAX_LENGTH || !PUBLIC_EVENT_SLUG_PATTERN.test(slug)) {
        throw notFound();
      }

      let event;
      try {
        event = await this.events.getPublicEvent(req, slug);
      } catch (error) {
        const status = (error as { statusCode?: unknown } | null)?.statusCode;
        logger.warning(req, OPERATION, 'Public event could not be read', { event_slug: slug, status: typeof status === 'number' ? status : null });
        // The upstream status and message stay here: an anonymous visitor is only told to try again.
        throw new MicroserviceError('This event is not available right now.', 503, 'SERVICE_UNAVAILABLE', {
          operation: OPERATION,
          service: 'public_event_controller',
          path: req.path,
        });
      }
      if (!event) {
        throw notFound();
      }

      logger.success(req, OPERATION, startTime, { event_slug: slug });
      res.json(event);
    } catch (error) {
      next(error);
    }
  }
}
