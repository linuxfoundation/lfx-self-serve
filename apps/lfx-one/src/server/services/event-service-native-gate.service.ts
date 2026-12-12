// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EventServiceRegistrationResponse, EventServiceSettingsResponse } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { putAcceptedRegistration } from './accepted-registration-handoff';
import { EventUidResolver } from './event-uid-resolver.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * The register deep link's gate: does lfx-v2-event-service offer native registration for this event? `event_uid` comes only from
 * `EventUidResolver`; `GET /events/{event_uid}/settings` reads the service's configuration (no Cvent, no personal data). It needs only
 * `LFX_V2_EVENT_SERVICE`: no LaunchDarkly setup and no BFF Cvent read. Any miss or failure is `false`, so the caller falls back to its
 * existing redirect rules rather than opening a page that cannot work.
 */
export class EventServiceNativeGate {
  public constructor(
    private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService(),
    private readonly resolver: Pick<EventUidResolver, 'resolve'> = new EventUidResolver()
  ) {}

  public async isNative(req: Request, slug: string): Promise<boolean> {
    try {
      const resolved = await this.resolver.resolve(req, slug);
      if (!resolved) {
        return false;
      }
      const settings = await this.proxy.proxyRequest<EventServiceSettingsResponse>(
        req,
        'LFX_V2_EVENT_SERVICE',
        `/events/${encodeURIComponent(resolved.eventUid)}/settings`,
        'GET'
      );
      if (settings?.native_registration === true) {
        return true;
      }
      if (settings?.registration_lookup === true) {
        // Registration lookup is independent of native_registration: an already-registered person still gets the Done page.
        const registration = await this.proxy.proxyRequest<EventServiceRegistrationResponse>(
          req,
          'LFX_V2_EVENT_SERVICE',
          `/events/${encodeURIComponent(resolved.eventUid)}/registration`,
          'GET'
        );
        if (registration?.status === 'Accepted') {
          // Setup runs next and needs this same read; hand it over rather than spending a second burst token on it.
          putAcceptedRegistration(req, resolved.eventUid, registration);
          return true;
        }
        return false;
      }
      return false;
    } catch (error) {
      const status = (error as { statusCode?: unknown } | null)?.statusCode;
      logger.warning(req, 'events_register_native_gate', 'Event service settings unavailable; using the existing redirect rules', {
        status: typeof status === 'number' ? status : null,
      });
      return false;
    }
  }
}
