// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENTS_REGISTER_FALLBACK_PATH, SHARE_KIT_SLUG_PATTERN } from '@lfx-one/shared/constants';
import { NextFunction, Request, Response } from 'express';

import { EventsService } from '../services/events.service';
import { logger } from '../services/logger.service';
import { EventServiceNativeGate } from '../services/event-service-native-gate.service';
import { getRegistrationModeResolver, RegistrationModeResolver } from '../services/registration-mode-resolver.service';

/**
 * `GET /events/:slug/register` (#6530 D4). Mounted after `authMiddleware`, so a signed-out visitor signs in first and returns to this exact
 * URL, query included. native/mixed fall through to the Angular register route; cvent/other get a 302 to the resolved URL with utm_*, `ref`
 * and click ids kept; none goes to the events page. The event service's `native_registration` setting is asked first.
 */
export function createEventsRegisterHandler(
  deps: {
    resolver?: Pick<RegistrationModeResolver, 'resolve' | 'getNativeStatus'>;
    events?: Pick<EventsService, 'getEventLinksBySlug'>;
    nativeGate?: Pick<EventServiceNativeGate, 'isNative'>;
  } = {}
) {
  const resolver = deps.resolver ?? getRegistrationModeResolver();
  const events = deps.events ?? new EventsService();
  const nativeGate = deps.nativeGate ?? new EventServiceNativeGate();

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const slug = (req.params['slug'] ?? '').toLowerCase();
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) {
      next();
      return;
    }

    try {
      // The event service answers first (EventUidResolver + /settings native_registration): it needs only LFX_V2_EVENT_SERVICE, so the page
      // opens without the legacy LaunchDarkly setup or BFF Cvent reads. Anything else falls through to the rules below, unchanged.
      if (await nativeGate.isNative(req, slug)) {
        next();
        return;
      }

      // The registration config answers next: an entry for this slug (by key or by its `slug` field) that resolves native or mixed needs
      // no warehouse lookup. Anything else falls back to the Snowflake lookup for the Cvent / other link.
      const status = await resolver.getNativeStatus(req, slug);
      if (status === 'native' || status === 'mixed') {
        next();
        return;
      }

      const links = await events.getEventLinksBySlug(req, slug);
      const incoming = new URL(req.originalUrl, 'http://localhost').searchParams;
      const registration = await resolver.resolve(
        req,
        { slug, eventUrl: links?.eventUrl ?? null, registrationUrl: links?.registrationUrl ?? null },
        incoming,
        status
      );

      res.redirect(302, registration.url ?? EVENTS_REGISTER_FALLBACK_PATH);
    } catch (error) {
      logger.warning(req, 'events_register_redirect', 'Register deep link failed, sending to the events page', {
        error: error instanceof Error ? error.message : String(error),
      });
      res.redirect(302, EVENTS_REGISTER_FALLBACK_PATH);
    }
  };
}
