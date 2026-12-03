// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { SHARE_KIT_SLUG_PATTERN } from '@lfx-one/shared/constants';
import { NextFunction, Request, Response } from 'express';

import { EventsService } from '../services/events.service';
import { logger } from '../services/logger.service';
import { RegistrationModeResolver } from '../services/registration-mode-resolver.service';

/** Where an event with no usable registration link sends the visitor. */
const EVENTS_FALLBACK_PATH = '/events';

interface EventsRegisterDeps {
  resolver?: Pick<RegistrationModeResolver, 'resolve'>;
  events?: Pick<EventsService, 'getEventLinksBySlug'>;
}

/**
 * `GET /events/:slug/register` (#6530 D4). Mounted after `authMiddleware`, so a signed-out visitor signs in first and returns to this exact
 * URL, query included. native/mixed fall through to the Angular register route; cvent/other get a 302 to the resolved URL with utm_*, `ref`
 * and click ids kept; none goes to the events page.
 */
export function createEventsRegisterHandler(deps: EventsRegisterDeps = {}) {
  const resolver = deps.resolver ?? new RegistrationModeResolver();
  const events = deps.events ?? new EventsService();

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const slug = (req.params['slug'] ?? '').toLowerCase();
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) {
      next();
      return;
    }

    try {
      const links = await events.getEventLinksBySlug(req, slug);
      const incoming = new URL(req.originalUrl, 'http://localhost').searchParams;
      const registration = await resolver.resolve(req, { slug, eventUrl: links?.eventUrl ?? null, registrationUrl: links?.registrationUrl ?? null }, incoming);

      if (registration.mode === 'native' || registration.mode === 'mixed') {
        next();
        return;
      }
      res.redirect(302, registration.url ?? EVENTS_FALLBACK_PATH);
    } catch (error) {
      logger.warning(req, 'events_register_redirect', 'Register deep link failed, sending to the events page', {
        error: error instanceof Error ? error.message : String(error),
      });
      res.redirect(302, EVENTS_FALLBACK_PATH);
    }
  };
}
