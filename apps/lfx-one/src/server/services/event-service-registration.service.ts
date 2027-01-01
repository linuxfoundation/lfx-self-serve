// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_SERVICE_REGISTRATION_OPERATION, EVENT_SERVICE_REGISTRATION_SERVICE, SHARE_KIT_SLUG_PATTERN } from '@lfx-one/shared/constants';
import {
  EventRegisterDiscountCheckRequest,
  EventRegisterOnBehalfRequest,
  EventRegisterPageState,
  EventRegisterSubmitRequest,
  EventServiceDiscountCheckRequest,
  EventServiceDiscountCheckResult,
  EventServiceRegisterOnBehalfRequest,
  EventServiceRegisterRequest,
  EventServiceRegistrationForm,
  EventServiceRegistrationResponse,
  EventServiceRegistrationStatus,
  EventServiceSettingsResponse,
} from '@lfx-one/shared/interfaces';
import { toSafeHttpsUrl } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { EventUidResolver } from './event-uid-resolver.service';
import type { EventsService } from './events.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { forgetRegistrationLookups } from './registration-lookup.service';
import { resolveEventTimeZone } from '../utils/wallet-pass-time.util';

/**
 * Native registration through lfx-v2-event-service (epic #6524, D3). Every call carries the signed-in person's token through the shared
 * microservice proxy; there is no Cvent access and no fallback in LFX. `event_uid` comes only from `EventUidResolver` (event service `/events/resolve` first, the warehouse as the fallback).
 * Nothing in here logs answers, contact details or the confirmation number: only the operation, the HTTP status and flags.
 */
export class EventServiceRegistrationService {
  public constructor(
    private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService(),
    private readonly resolver: Pick<EventUidResolver, 'resolveDetailed'> = new EventUidResolver(),
    private readonly events?: Pick<EventsService, 'getEventLinksBySlug'>,
    private readonly forgetPasses: (req: Request) => void = forgetRegistrationLookups
  ) {}

  /**
   * What the register page shows. Order matters: settings (no Cvent, no personal data) decide whether to offer native registration at all;
   * the person's own registration is asked only when the lookup is on; the form is read last. Errors that mean "not for this person right
   * now" (impersonation, rate limit, outage) propagate so the page never says "not registered" for a read that did not happen.
   */
  public async getPageState(req: Request, slug: string, forOther = false): Promise<EventRegisterPageState> {
    // No key for this slug is an answer ("not open in LFX"), never an error state; the event service's `not_served` also brings the event's Cvent
    // page for the fallback link. A warehouse failure is not an answer and keeps propagating (the page says "temporarily unavailable" for those only).
    const resolution = await this.resolver.resolveDetailed(req, slug);
    if (resolution.kind === 'not_served') {
      return this.unavailable(req, slug, resolution.registrationUrl);
    }
    if (resolution.kind === 'none') {
      return this.unavailable(req, slug);
    }
    const eventUid = resolution.value.eventUid;
    const base = `/events/${encodeURIComponent(eventUid)}`;

    const settings = await this.orNull(this.call<EventServiceSettingsResponse>(req, `${base}/settings`, 'GET'));
    if (!settings) {
      return this.unavailable(req, slug);
    }

    // The two settings are independent: a person can hold an accepted registration (and need its QR) while native registration is off.
    if (settings.registration_lookup === true && !forOther) {
      const existing = await this.orNull(this.call<EventServiceRegistrationResponse>(req, `${base}/registration`, 'GET'));
      if (existing?.status === 'Accepted' && existing.confirmation_number) {
        // Cvent may name the zone in words; the pass read resolves it the same way.
        const timezone = resolveEventTimeZone(existing.timezone);
        return {
          kind: 'registered',
          ticketName: existing.ticket_name,
          eventName: existing.event_name ?? '',
          ...(existing.start_date ? { startDate: existing.start_date } : {}),
          ...(existing.end_date ? { endDate: existing.end_date } : {}),
          ...(timezone ? { timezone } : {}),
          confirmationNumber: existing.confirmation_number,
          // Only a registration made in LFX has a uid; the service says whether cancelling it here is on.
          ...(existing.registration_uid ? { registrationUid: existing.registration_uid, canCancel: existing.can_cancel === true } : {}),
        };
      }
    }

    if (settings.native_registration !== true) {
      return this.unavailable(req, slug);
    }

    try {
      const form = await this.call<EventServiceRegistrationForm>(req, `${base}/registration-form`, 'GET');
      if (!forOther) {
        return { kind: 'form', form };
      }
      // The form's contact is the caller's own profile: it never leaves the BFF when the form is for someone else (#7006).
      const attendeeForm = { ...form };
      delete attendeeForm.contact;
      return { kind: 'form', form: attendeeForm };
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
      ...(input.discountCode ? { discount_code: input.discountCode } : {}),
    };
    return this.call<EventServiceRegistrationStatus>(req, `/events/${encodeURIComponent(eventUid)}/registrations`, 'POST', body, {
      'Idempotency-Key': idempotencyKey,
    });
  }

  /**
   * Registers someone else, named by email (#7006). The single seam to the event service's on-behalf create: the attendee owns the
   * registration. Its confirmation number is dropped here; the status read the caller polls afterwards has none either (the event service's rule).
   */
  public async registerOnBehalf(
    req: Request,
    slug: string,
    idempotencyKey: string,
    input: EventRegisterOnBehalfRequest
  ): Promise<EventServiceRegistrationStatus> {
    const eventUid = await this.eventUid(req, slug);
    const body: EventServiceRegisterOnBehalfRequest = {
      attendee_email: input.attendeeEmail,
      registration_type_id: input.registrationTypeId,
      admission_item_id: input.admissionItemId,
      form_revision: input.formRevision,
      answers: input.answers,
      contact: input.contact,
      ...(input.attribution ? { attribution: input.attribution } : {}),
      ...(input.discountCode ? { discount_code: input.discountCode } : {}),
    };
    const status = await this.call<EventServiceRegistrationStatus>(req, `/events/${encodeURIComponent(eventUid)}/registrations/on-behalf`, 'POST', body, {
      'Idempotency-Key': idempotencyKey,
    });
    const safe = { ...status };
    delete safe.confirmation_number;
    return safe;
  }

  /** Whether a code applies to a ticket, and its price. Writes nothing; the service rate limits it per person. */
  public async checkDiscount(req: Request, slug: string, input: EventRegisterDiscountCheckRequest): Promise<EventServiceDiscountCheckResult> {
    const eventUid = await this.eventUid(req, slug);
    const body: EventServiceDiscountCheckRequest = {
      registration_type_id: input.registrationTypeId,
      admission_item_id: input.admissionItemId,
      discount_code: input.discountCode,
    };
    return this.call<EventServiceDiscountCheckResult>(req, `/events/${encodeURIComponent(eventUid)}/registration-discount-check`, 'POST', body);
  }

  public async getStatus(req: Request, registrationUid: string): Promise<EventServiceRegistrationStatus> {
    return this.call<EventServiceRegistrationStatus>(req, `/registrations/${encodeURIComponent(registrationUid)}/status`, 'GET');
  }

  /**
   * Cancels the person's registration: the service answers the owner only, `cancelled` (200) or `confirmed` + `check_status` (202) while Cvent shows it.
   * Once the service has taken the cancellation, the person's cached wallet-pass lookups on this replica are dropped. Best effort: other replicas, and a
   * read made before Cvent settles a 202, may still serve the cached registration until its five-minute TTL ends, the same window as a cancellation
   * made on Cvent's own site (check-in reads Cvent).
   */
  public async cancel(req: Request, registrationUid: string): Promise<EventServiceRegistrationStatus> {
    const status = await this.call<EventServiceRegistrationStatus>(req, `/registrations/${encodeURIComponent(registrationUid)}`, 'DELETE');
    this.forgetPasses(req);
    return status;
  }

  /** The event's own registration (Cvent) page from the warehouse, else its event page: the first that is a usable https link. Best effort: undefined when there is none or the read fails. */
  public async eventSiteUrl(req: Request, slug: string): Promise<string | undefined> {
    // The warehouse is searched by page slug only; `_` in any other key would match as a wildcard.
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) return undefined;
    try {
      // Loaded on first use: only the "not open" and refused-cancel paths need the warehouse-backed events service.
      const events = this.events ?? new (await import('./events.service')).EventsService();
      const links = await events.getEventLinksBySlug(req, slug);
      // The page links https only, so an http registration URL must not hide an https event page.
      for (const candidate of [links?.registrationUrl, links?.eventUrl]) {
        const url = toSafeHttpsUrl(candidate);
        if (url) {
          return url.toString();
        }
      }
      return undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * "Not open in LFX". The link is the service's `fallback_url` when it sent one, else the event's own registration (Cvent) page from the
   * warehouse. Best effort: with no link the page still says it is not open. Never throws for an event the service does not know.
   */
  private async unavailable(req: Request, slug: string, fallbackUrl?: string): Promise<EventRegisterPageState> {
    const url = fallbackUrl || (await this.eventSiteUrl(req, slug));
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
    const resolution = await this.resolver.resolveDetailed(req, slug);
    if (resolution.kind !== 'found') {
      throw new ResourceNotFoundError('Event', slug, { operation: EVENT_SERVICE_REGISTRATION_OPERATION });
    }
    return resolution.value.eventUid;
  }

  private async call<T>(req: Request, path: string, method: 'GET' | 'POST' | 'DELETE', data?: unknown, headers?: Record<string, string>): Promise<T> {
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
