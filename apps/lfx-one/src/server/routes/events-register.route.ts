// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_REGISTER_DISCOUNT_CODE_PARAM, EVENTS_REGISTER_FALLBACK_PATH, SHARE_KIT_SLUG_PATTERN } from '@lfx-one/shared/constants';
import { NextFunction, Request, Response } from 'express';

import { EventPageSlugService } from '../services/event-page-slug.service';
import { EventUidResolver } from '../services/event-uid-resolver.service';
import { EventsService } from '../services/events.service';
import { logger } from '../services/logger.service';
import { getRegistrationModeResolver, RegistrationModeResolver } from '../services/registration-mode-resolver.service';

/**
 * `GET /events/:slug/register` (#6530 D4). Mounted after `authMiddleware`, so a signed-out visitor signs in first and returns to this exact
 * URL, query included. native/mixed fall through to the Angular register route; cvent/other get a 302 to the resolved URL with utm_*, `ref`
 * and click ids kept; none goes to the events page. The `event-registration` user flag alone decides who reaches the register page (#7136): the
 * page asks the event service whether the event is served and says so when it is not.
 *
 * `:slug` may also be an LFX event ID the event service serves (#7822): it is redirected to the event's page slug with the query kept, or, when
 * no slug is found, the register page is served under the ID. When the service cannot be asked, the page is served at the address as written.
 *
 * A key the service serves that is not a page slug, with capitals or `_`, keeps its case, as on the public event page (#8001).
 */
export function createEventsRegisterHandler(
  deps: {
    resolver?: Pick<RegistrationModeResolver, 'resolve' | 'getNativeStatus'>;
    events?: Pick<EventsService, 'getEventLinksBySlug'>;
    eventIds?: Pick<EventUidResolver, 'lookUpEventId' | 'isServedKey'>;
    pageSlugs?: Pick<EventPageSlugService, 'forEventId'>;
  } = {}
) {
  const resolver = deps.resolver ?? getRegistrationModeResolver();
  const events = deps.events ?? new EventsService();
  const eventIds = deps.eventIds ?? new EventUidResolver();
  const pageSlugs = deps.pageSlugs ?? new EventPageSlugService();

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const requested = req.params['slug'] ?? '';
    const lookup = await eventIds.lookUpEventId(req, requested);
    // A key the service serves that is not a page slug (#8001): kept as written, and never searched for in the warehouse.
    const servedKey = lookup === 'not_id' && (await eventIds.isServedKey(req, requested));
    const slug = lookup === 'not_id' && !servedKey ? requested.toLowerCase() : requested;
    if (lookup === 'not_id' && !servedKey && !SHARE_KIT_SLUG_PATTERN.test(slug)) {
      next();
      return;
    }

    // The requests the register page makes before it takes `?code=` out of the address bar send no query in their Referer (#7722).
    const incoming = new URL(req.originalUrl, 'http://localhost').searchParams;
    if ([...incoming.keys()].some((key) => key.toLowerCase() === EVENT_REGISTER_DISCOUNT_CODE_PARAM)) {
      res.setHeader('Referrer-Policy', 'strict-origin');
    }

    // The ID could not be checked: lowercasing it or redirecting would lose it, so the page asks again from this address.
    if (lookup === 'unknown') {
      next();
      return;
    }

    try {
      const pageSlug = lookup === 'served' ? await pageSlugs.forEventId(req, requested) : undefined;
      if (pageSlug) {
        const query = req.originalUrl.indexOf('?');
        res.redirect(302, `/events/${pageSlug}/register${query === -1 ? '' : req.originalUrl.slice(query)}`);
        return;
      }

      // A person with the `event-registration` flag always opens the register page: it asks the event service about this event and shows the
      // "not available in LFX yet" fallback (with the Cvent link) when the event is not served. Everyone else gets the redirect rules below.
      const status = await resolver.getNativeStatus(req, slug);
      if (status === 'native' || status === 'mixed') {
        next();
        return;
      }

      const links = servedKey ? null : await events.getEventLinksBySlug(req, slug);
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
