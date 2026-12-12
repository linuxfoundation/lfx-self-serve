// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_SERVICE_REGISTRATION_OPERATION, EVENT_SERVICE_REGISTRATION_SERVICE } from '@lfx-one/shared/constants';
import {
  EventRegisterPageState,
  EventRegisterSubmitRequest,
  EventServiceRegisterRequest,
  EventServiceRegistrationForm,
  EventServiceRegistrationResponse,
  EventServiceRegistrationStatus,
  EventServiceSettingsResponse,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { takeAcceptedRegistration } from './accepted-registration-handoff';
import { EventUidResolver } from './event-uid-resolver.service';
import type { EventsService } from './events.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * Native registration through lfx-v2-event-service (epic #6524, D3). Every call carries the signed-in person's token through the shared
 * microservice proxy; there is no Cvent access and no fallback in LFX. `event_uid` comes only from `EventUidResolver`.
 * Nothing in here logs answers, contact details or the confirmation number: only the operation, the HTTP status and flags.
 */
export class EventServiceRegistrationService {
  public constructor(
    private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService(),
    private readonly resolver: Pick<EventUidResolver, 'resolve'> = new EventUidResolver(),
    private readonly events?: Pick<EventsService, 'getEventLinksBySlug'>
  ) {}

  /**
   * What the register page shows. Order matters: settings (no Cvent, no personal data) decide whether to offer native registration at all;
   * the person's own registration is asked only when the lookup is on; the form is read last. Errors that mean "not for this person right
   * now" (impersonation, rate limit, outage) propagate so the page never says "not registered" for a read that did not happen.
   */
  public async getPageState(req: Request, slug: string): Promise<EventRegisterPageState> {
    let eventUid: string;
    try {
      eventUid = await this.eventUid(req, slug);
    } catch (error) {
      // The event service has no key for this slug (not in the warehouse, no lfxEventId in the config): it is not open in LFX, which is an
      // answer. A warehouse or service failure is not, and keeps propagating (the page says "temporarily unavailable" for those only).
      if (error instanceof ResourceNotFoundError) {
        return this.unavailable(req, slug, undefined, error);
      }
      throw error;
    }
    const base = `/events/${encodeURIComponent(eventUid)}`;

    const settings = await this.orNull(this.call<EventServiceSettingsResponse>(req, `${base}/settings`, 'GET'));
    if (!settings) {
      return this.unavailable(req, slug);
    }

    // The two settings are independent: a person can hold an accepted registration (and need its QR) while native registration is off.
    if (settings.registration_lookup === true) {
      const existing =
        takeAcceptedRegistration(req, eventUid) ?? (await this.orNull(this.call<EventServiceRegistrationResponse>(req, `${base}/registration`, 'GET')));
      if (existing?.status === 'Accepted' && existing.confirmation_number) {
        return {
          kind: 'registered',
          ticketName: existing.ticket_name,
          eventName: existing.event_name ?? '',
          confirmationNumber: existing.confirmation_number,
        };
      }
    }

    if (settings.native_registration !== true) {
      return this.unavailable(req, slug);
    }

    try {
      const form = await this.call<EventServiceRegistrationForm>(req, `${base}/registration-form`, 'GET');
      return { kind: 'form', form };
    } catch (error) {
      // 404: the event does not offer native registration (anymore). 409 registration_unavailable: closed or no eligible ticket;
      // `fallback_url` (the event's Cvent page, supplied by the service) is passed through when present.
      if (statusOf(error) === 404) {
        return this.unavailable(req, slug);
      }
      if (statusOf(error) === 409) {
        const fallbackUrl = (error as MicroserviceError).errorBody?.fallback_url;
        return this.unavailable(req, slug, typeof fallbackUrl === 'string' ? fallbackUrl : undefined);
      }
      throw error;
    }
  }

  public async register(req: Request, slug: string, idempotencyKey: string, input: EventRegisterSubmitRequest): Promise<EventServiceRegistrationStatus> {
    const eventUid = await this.eventUid(req, slug);
    const body: EventServiceRegisterRequest = {
      registration_type_id: input.registrationTypeId,
      admission_item_id: input.admissionItemId,
      form_revision: input.formRevision,
      answers: input.answers,
      ...(input.contact ? { contact: input.contact } : {}),
      ...(input.attribution ? { attribution: input.attribution } : {}),
    };
    return this.call<EventServiceRegistrationStatus>(req, `/events/${encodeURIComponent(eventUid)}/registrations`, 'POST', body, {
      'Idempotency-Key': idempotencyKey,
    });
  }

  public async getStatus(req: Request, registrationUid: string): Promise<EventServiceRegistrationStatus> {
    return this.call<EventServiceRegistrationStatus>(req, `/registrations/${encodeURIComponent(registrationUid)}/status`, 'GET');
  }

  /**
   * "Not open in LFX". The link is the service's `fallback_url` when it sent one, else the event's own registration (Cvent) page from the
   * warehouse. Best effort: with no link the page still says it is not open. With nothing to show for an unknown event (`notFound`), the 404 stands.
   */
  private async unavailable(req: Request, slug: string, fallbackUrl?: string, notFound?: Error): Promise<EventRegisterPageState> {
    let url = fallbackUrl;
    if (!url) {
      try {
        // Loaded on first use: only this "not open" path needs the warehouse-backed events service.
        const events = this.events ?? new (await import('./events.service')).EventsService();
        const links = await events.getEventLinksBySlug(req, slug);
        url = links?.registrationUrl ?? links?.eventUrl ?? undefined;
      } catch {
        url = undefined;
      }
    }
    if (!url && notFound) {
      throw notFound;
    }
    return { kind: 'unavailable', ...(url ? { fallbackUrl: url } : {}) };
  }

  /** A 404 is an answer ("not configured" / "not registered"); every other failure propagates. */
  private async orNull<T>(pending: Promise<T>): Promise<T | null> {
    try {
      return await pending;
    } catch (error) {
      if (statusOf(error) === 404) {
        return null;
      }
      throw error;
    }
  }

  private async eventUid(req: Request, slug: string): Promise<string> {
    const resolved = await this.resolver.resolve(req, slug);
    if (!resolved) {
      throw new ResourceNotFoundError('Event', slug, { operation: EVENT_SERVICE_REGISTRATION_OPERATION });
    }
    return resolved.eventUid;
  }

  private async call<T>(req: Request, path: string, method: 'GET' | 'POST', data?: unknown, headers?: Record<string, string>): Promise<T> {
    try {
      return await this.proxy.proxyRequest<T>(req, EVENT_SERVICE_REGISTRATION_SERVICE, path, method, undefined, data, headers);
    } catch (error) {
      logger.warning(req, EVENT_SERVICE_REGISTRATION_OPERATION, 'Event service call failed', { method, status: statusOf(error) });
      throw error;
    }
  }
}

function statusOf(error: unknown): number | null {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === 'number' ? status : null;
}
