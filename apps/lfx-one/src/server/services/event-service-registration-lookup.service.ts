// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { createHash } from 'node:crypto';

import {
  WALLET_PASS_EVENT_SERVICE_OPERATION,
  WALLET_PASS_REGISTRATION_CACHE_MAX_ENTRIES,
  WALLET_PASS_REGISTRATION_CACHE_TTL_MS,
  WALLET_PASS_SETTINGS_CACHE_TTL_MS,
} from '@lfx-one/shared/constants';
import {
  EventServiceRegistrationResponse,
  EventServiceSettingsResponse,
  RegistrationLookup,
  RegistrationLookupContext,
  ResolvedEventUid,
  WalletPassRegistration,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { MicroserviceError } from '../errors';
import { usableEventUid } from '../utils/wallet-pass-event-uid.util';
import { resolveEventTimeZone } from '../utils/wallet-pass-time.util';
import { EventUidResolver } from './event-uid-resolver.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * The real registration source: lfx-v2-event-service, called with the signed-in person's token through the shared microservice proxy.
 *
 * The event_uid is the `EVENT_ID` of the person's My Events registration row (`context.eventUid`) when that is an id the event service keys on (never a
 * `gatewaze_` one). Only when the caller has none does the slug go to `EventUidResolver`. No id from either place means no pass, never a guess.
 *
 * - `canServe` reads `/settings` (no personal data, never calls Cvent) and is true only when `registration_lookup` is true. Any failure or an
 *   unknown event is "no pass" (fail closed).
 * - `findAcceptedRegistration` reads `/registration`: 404 is "not registered" (null), 401/403 is not authorized (null, no pass), and 429, 5xx,
 *   a timeout or an unreadable answer is unavailable (503, never "not registered"). Only an Accepted registration with a confirmation number
 *   is returned. Accepted results are kept in server memory for a few minutes per person and event; a 404 or an error is never cached.
 *
 * Nothing personal is logged: only the operation, the HTTP status and flags.
 */
export class EventServiceRegistrationLookup implements RegistrationLookup {
  private readonly cache = new Map<string, { expires: number; value: WalletPassRegistration; subject: string }>();
  private readonly settingsCache = new Map<string, { expires: number; serves: boolean }>();
  /** Bumped by every `forget`: a read that started before one may not cache what it got, which may be the registration just cancelled. */
  private forgets = 0;

  public constructor(
    private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService(),
    private readonly resolver: Pick<EventUidResolver, 'resolve'> = new EventUidResolver(),
    private readonly now: () => number = Date.now
  ) {}

  public async canServe(slug: string, context?: Pick<RegistrationLookupContext, 'req' | 'eventUid'>): Promise<boolean> {
    const req = context?.req as Request | undefined;
    if (!req) {
      return false;
    }
    try {
      const resolved = await this.eventUidFor(req, slug, context?.eventUid);
      if (!resolved) {
        return false;
      }
      const cachedSettings = this.settingsCache.get(resolved.eventUid);
      if (cachedSettings && cachedSettings.expires > this.now()) {
        return cachedSettings.serves;
      }
      const settings = await this.proxy.proxyRequest<EventServiceSettingsResponse>(
        req,
        'LFX_V2_EVENT_SERVICE',
        `/events/${encodeURIComponent(resolved.eventUid)}/settings`,
        'GET'
      );
      const serves = settings?.registration_lookup === true;
      // Only an answer the service gave is kept (it says nothing about the caller); a 404 or an error is asked again next time.
      this.settingsCache.set(resolved.eventUid, { expires: this.now() + WALLET_PASS_SETTINGS_CACHE_TTL_MS, serves });
      return serves;
    } catch (error) {
      logger.warning(req, WALLET_PASS_EVENT_SERVICE_OPERATION, 'Settings check failed; offering no pass', { status: statusOf(error) });
      return false;
    }
  }

  public async findAcceptedRegistration(slug: string, verifiedEmail: string, context?: RegistrationLookupContext): Promise<WalletPassRegistration | null> {
    const req = context?.req as Request | undefined;
    if (!req) {
      throw unavailableError();
    }

    let resolved;
    try {
      resolved = await this.eventUidFor(req, slug, context?.eventUid);
    } catch {
      throw unavailableError();
    }
    if (!resolved) {
      return null;
    }

    // The key is scoped to the authenticated subject: two sessions that share a verified email (and may lack the username claim) must never be
    // handed each other's registration and check-in credential. Without a subject there is nothing to scope to, so nothing is read from or kept in the cache.
    const sub = req.oidc?.user?.['sub'];
    const key =
      typeof sub === 'string' && sub !== ''
        ? createHash('sha256')
            .update(`${sub}\u0000${context?.username?.trim() ?? ''}\u0000${verifiedEmail.trim().toLowerCase()}\u0000${resolved.eventUid}`)
            .digest('hex')
        : null;
    const cached = key ? this.cache.get(key) : undefined;
    if (cached && cached.expires > this.now()) {
      return { ...cached.value };
    }
    const forgetsAtStart = this.forgets;

    let body: EventServiceRegistrationResponse;
    try {
      body = await this.proxy.proxyRequest<EventServiceRegistrationResponse>(
        req,
        'LFX_V2_EVENT_SERVICE',
        `/events/${encodeURIComponent(resolved.eventUid)}/registration`,
        'GET'
      );
    } catch (error) {
      const status = statusOf(error);
      if (status === 404) {
        logger.info(req, WALLET_PASS_EVENT_SERVICE_OPERATION, 'No accepted registration', { status });
        return null;
      }
      if (status === 401 || status === 403) {
        logger.warning(req, WALLET_PASS_EVENT_SERVICE_OPERATION, 'Not authorized to read the registration; no pass', { status });
        return null;
      }
      logger.warning(req, WALLET_PASS_EVENT_SERVICE_OPERATION, 'Event service unavailable', { status });
      throw unavailableError();
    }

    const parsed = this.toRegistration(body, resolved.foundation);
    if (parsed === 'malformed') {
      logger.warning(req, WALLET_PASS_EVENT_SERVICE_OPERATION, 'Event service answered without the fields a pass needs', {});
      throw unavailableError();
    }
    if (!parsed) {
      logger.info(req, WALLET_PASS_EVENT_SERVICE_OPERATION, 'Registration is not an accepted one with a confirmation number', {});
      return null;
    }

    const registration: WalletPassRegistration = { ...parsed, eventUid: resolved.eventUid };
    if (key && this.forgets === forgetsAtStart) {
      this.remember(key, registration, subjectHash(req) ?? '');
    }
    return { ...registration };
  }

  /** Drops every cached registration of the signed-in subject, e.g. after they cancel one, so the next pass read asks the service again. */
  public forget(req: Request): void {
    this.forgets += 1;
    const subject = subjectHash(req);
    if (!subject) {
      return;
    }
    for (const [key, entry] of this.cache) {
      if (entry.subject === subject) {
        this.cache.delete(key);
      }
    }
  }

  /**
   * The registration row's id when the event service keys on it; otherwise the slug goes to the resolver. Null means no event_uid.
   * When a request carries both, the slug is resolved and must map to that same event_uid: the pass is then built from the slug's event (Apple serial,
   * Google event class), so a row id for event A with the slug of event B must never reach it. A mismatch, or a slug that resolves to nothing, is no pass.
   * An id without a slug is used as it is.
   */
  private async eventUidFor(req: Request, slug: string, rowEventUid: string | undefined): Promise<ResolvedEventUid | null> {
    const fromRow = usableEventUid(rowEventUid);
    if (!fromRow) {
      return this.resolver.resolve(req, slug);
    }
    if (!slug) {
      return { eventUid: fromRow };
    }
    const fromSlug = await this.resolver.resolve(req, slug);
    return fromSlug?.eventUid === fromRow ? { eventUid: fromRow } : null;
  }

  /** null: not an Accepted registration with a confirmation number. 'malformed': Accepted, but without what the pass cannot do without. */
  private toRegistration(body: EventServiceRegistrationResponse | null | undefined, foundation?: string): WalletPassRegistration | 'malformed' | null {
    if (typeof body !== 'object' || body === null || typeof body.status !== 'string') {
      // An empty body, `{}` or `[]` is not an answer the service gives; it is never "not registered".
      return 'malformed';
    }
    if (body.status !== 'Accepted' || typeof body.confirmation_number !== 'string' || body.confirmation_number.trim() === '') {
      return null;
    }
    if (typeof body.event_name !== 'string' || !body.event_name || typeof body.start_date !== 'string' || !body.start_date) {
      return 'malformed';
    }
    const timezone = resolveEventTimeZone(body.timezone);
    return {
      confirmationNumber: body.confirmation_number,
      attendeeName: nonBlank(body.attendee_name) ?? 'Attendee',
      ticketName: nonBlank(body.ticket_name) ?? 'Attendee',
      status: 'Accepted',
      eventName: body.event_name,
      startDate: body.start_date,
      endDate: nonBlank(body.end_date) ?? body.start_date,
      venue: nonBlank(body.venue) ?? '',
      ...(nonBlank(body.venue_city) ? { venueCity: nonBlank(body.venue_city) } : {}),
      ...(nonBlank(body.venue_address) ? { venueAddress: nonBlank(body.venue_address) } : {}),
      ...(timezone ? { timezone } : {}),
      ...(foundation ? { foundation } : {}),
    };
  }

  private remember(key: string, value: WalletPassRegistration, subject: string): void {
    const now = this.now();
    for (const [existing, entry] of this.cache) {
      if (entry.expires <= now) {
        this.cache.delete(existing);
      }
    }
    while (this.cache.size >= WALLET_PASS_REGISTRATION_CACHE_MAX_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      this.cache.delete(oldest);
    }
    this.cache.set(key, { expires: now + WALLET_PASS_REGISTRATION_CACHE_TTL_MS, value, subject });
  }
}

function nonBlank(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

function statusOf(error: unknown): number | null {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === 'number' ? status : null;
}

function unavailableError(): MicroserviceError {
  return new MicroserviceError('Registration lookup is unavailable', 503, 'REGISTRATION_LOOKUP_UNAVAILABLE', {
    operation: WALLET_PASS_EVENT_SERVICE_OPERATION,
    service: 'registration_lookup',
    clientMessage: 'Wallet passes are temporarily unavailable. Please try again later.',
  });
}

/** The signed-in subject, hashed: what `forget` matches cache entries on. Null without a subject (nothing is cached then). */
function subjectHash(req: Request): string | null {
  const sub = req.oidc?.user?.['sub'];
  return typeof sub === 'string' && sub !== '' ? createHash('sha256').update(sub).digest('hex') : null;
}
