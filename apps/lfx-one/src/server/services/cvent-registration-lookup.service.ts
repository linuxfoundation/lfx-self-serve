// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CVENT_ID_PATTERN,
  EVENT_REGISTRATION_CONFIG_FLAG,
  SHARE_KIT_SLUG_PATTERN,
  WALLET_PASS_FLAG,
  WALLET_PASS_INTERIM_CVENT_EVENT_ID,
} from '@lfx-one/shared/constants';
import {
  CventAttendee,
  CventContact,
  CventReadResult,
  RegistrationLookup,
  RegistrationLookupContext,
  WalletPassRegistration,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { MicroserviceError } from '../errors';
import { resolveEventTimeZone } from '../utils/wallet-pass-time.util';
import { CventService } from './cvent.service';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';

const OPERATION = 'wallet_pass_cvent_lookup';
/** Contacts that share an email are rare; this bounds the attendee reads a single pass request triggers. Past it the lookup reports unavailable, never "not registered". */
const MAX_CONTACTS_CHECKED = 5;

/** What the interim lookup reads from Cvent, declared structurally so a spec can replace it. */
export interface InterimCventReads {
  events: Pick<CventService, 'getEvent' | 'getAdmissionItems' | 'getRegistrationTypes'>;
  /** Contacts and attendees need the write pair (the read app has no scope for them); only GETs are issued. */
  people: Pick<CventService, 'listContactsByEmail' | 'listContactsBySourceId' | 'listAttendeesForContact'>;
}

export interface InterimCventLookupDeps extends Partial<InterimCventReads> {
  flags?: Pick<LaunchDarklyServerService, 'isFlagEnabled' | 'getJsonFlag'>;
}

/**
 * INTERIM registration lookup (#6561), to be replaced by the lfx-v2-event-service endpoint (owner: Nirav, Lewis). It reads Cvent through the existing
 * BFF Cvent client, GET only, and serves exactly one event, the Cvent test event, and only while the testers flag is on. Every other event goes to
 * the fallback, which is the unavailable lookup.
 *
 * A person is matched by LFID username on the Cvent contact's Source ID first, then by the verified email (every contact that shares it). Only an
 * Accepted attendee with a confirmation number counts. Nothing identifying is logged: counts and the matching rule only.
 */
export class CventRegistrationLookup implements RegistrationLookup {
  private readonly events: InterimCventReads['events'];
  private readonly people: InterimCventReads['people'];
  private readonly flags: NonNullable<InterimCventLookupDeps['flags']>;

  /** `fallback` answers for every event this lookup does not serve: the factory passes the unavailable lookup. */
  public constructor(
    private readonly fallback: RegistrationLookup,
    deps: InterimCventLookupDeps = {}
  ) {
    this.events = deps.events ?? new CventService();
    this.people = deps.people ?? new CventService({ credentials: 'write' });
    this.flags = deps.flags ?? LaunchDarklyServerService.getInstance();
  }

  /** Serves exactly the Cvent test event, while the testers flag is on. Reads no personal data. */
  public async canServe(slug: string, context?: Pick<RegistrationLookupContext, 'req'>): Promise<boolean> {
    return (await this.cventEventIdFor(context?.req as Request | undefined, slug)) === WALLET_PASS_INTERIM_CVENT_EVENT_ID;
  }

  public async findAcceptedRegistration(slug: string, verifiedEmail: string, context?: RegistrationLookupContext): Promise<WalletPassRegistration | null> {
    const req = context?.req as Request | undefined;
    if ((await this.cventEventIdFor(req, slug)) !== WALLET_PASS_INTERIM_CVENT_EVENT_ID) {
      return this.fallback.findAcceptedRegistration(slug, verifiedEmail, context);
    }

    const { contacts, rule, incomplete } = await this.candidateContacts(req, verifiedEmail, context?.username ?? null);
    for (const contact of contacts.slice(0, MAX_CONTACTS_CHECKED)) {
      const attendees = unwrap(await this.people.listAttendeesForContact(req, WALLET_PASS_INTERIM_CVENT_EVENT_ID, contact.id));
      const accepted = attendees.find((attendee) => attendee.status?.toLowerCase() === 'accepted' && attendee.confirmationNumber);
      if (accepted) {
        logger.info(req, OPERATION, 'Accepted registration matched', { rule: rule.get(contact.id), contacts_found: contacts.length });
        return this.buildRegistration(req, contact, accepted);
      }
    }

    // A lookup branch failed (Source ID or email) and nothing was found in the other: the failed branch may hold the registration.
    if (incomplete) {
      logger.warning(req, OPERATION, 'A contact lookup failed and no accepted registration was found; reporting unavailable', {
        contacts_found: contacts.length,
      });
      throw unavailableError();
    }

    // The cap stopped the search before every matching contact was checked: an unchecked suffix cannot establish "not registered".
    if (contacts.length > MAX_CONTACTS_CHECKED) {
      logger.warning(req, OPERATION, 'Contact cap reached before every contact was checked; reporting unavailable', {
        contacts_found: contacts.length,
        contacts_checked: MAX_CONTACTS_CHECKED,
      });
      throw unavailableError();
    }

    logger.info(req, OPERATION, 'No accepted registration', { contacts_found: contacts.length });
    return null;
  }

  /** The Cvent event id configured for the slug in `event-registration-config`, only while the testers flag is on. */
  private async cventEventIdFor(req: Request | undefined, slug: string): Promise<string | null> {
    if (!SHARE_KIT_SLUG_PATTERN.test(slug) || !(await this.flags.isFlagEnabled(req as Request, WALLET_PASS_FLAG, false))) {
      return null;
    }
    const config = await this.flags.getJsonFlag<unknown>(req as Request, EVENT_REGISTRATION_CONFIG_FLAG, {});
    if (typeof config !== 'object' || config === null || Array.isArray(config)) {
      return null;
    }
    const entries = config as Record<string, unknown>;
    // Same lookup registration setup uses: the flag key is the slug, or the entry names its `slug`.
    const raw = Object.hasOwn(entries, slug) ? entries[slug] : Object.values(entries).find((entry) => (entry as { slug?: unknown } | null)?.slug === slug);
    const eventId = (raw as { cventEventId?: unknown } | null | undefined)?.cventEventId;
    return typeof eventId === 'string' && CVENT_ID_PATTERN.test(eventId) ? eventId : null;
  }

  /** Contacts whose Source ID is the LFID username first, then the contacts that share the email, newest first. */
  private async candidateContacts(
    req: Request | undefined,
    email: string,
    username: string | null
  ): Promise<{ contacts: CventContact[]; rule: Map<string, string>; incomplete: boolean }> {
    const rule = new Map<string, string>();
    const contacts: CventContact[] = [];
    const add = (list: CventContact[], why: string) => {
      for (const contact of list) {
        if (!rule.has(contact.id)) {
          rule.set(contact.id, why);
          contacts.push(contact);
        }
      }
    };

    const wanted = username?.trim();
    // A failed branch does not stop the other one: a registration found through the branch that worked is still returned. Without one, the
    // failure is remembered (`incomplete`) so the caller answers unavailable, never "not registered".
    const bySource = wanted ? await this.people.listContactsBySourceId(req, wanted) : null;
    if (bySource?.status === 'ok') {
      add(bySource.data, 'source_id');
    }
    let incomplete = bySource?.status === 'unavailable';

    const byEmail = await this.people.listContactsByEmail(req, email);
    if (byEmail.status === 'unavailable') {
      if (contacts.length === 0) {
        throw unavailableError();
      }
      incomplete = true;
    }
    if (byEmail.status === 'ok') {
      add(
        [...byEmail.data].sort((a, b) => Date.parse(b.lastModified ?? '') - Date.parse(a.lastModified ?? '') || 0),
        'email'
      );
    }
    return { contacts, rule, incomplete };
  }

  private async buildRegistration(req: Request | undefined, contact: CventContact, attendee: CventAttendee): Promise<WalletPassRegistration> {
    const event = unwrap(await this.events.getEvent(req, WALLET_PASS_INTERIM_CVENT_EVENT_ID));
    const [admissionItems, registrationTypes] = await Promise.all([
      this.events.getAdmissionItems(req, WALLET_PASS_INTERIM_CVENT_EVENT_ID),
      this.events.getRegistrationTypes(req, WALLET_PASS_INTERIM_CVENT_EVENT_ID),
    ]);
    // A missing ticket name is not worth failing the pass for.
    const admission = admissionItems.status === 'ok' ? admissionItems.data.find((item) => item.id === attendee.admissionItemId)?.name : undefined;
    const registrationType =
      registrationTypes.status === 'ok' ? registrationTypes.data.find((type) => type.id === attendee.registrationTypeId)?.name : undefined;

    const timezone = resolveEventTimeZone(event.timezone);
    if (!timezone) {
      // The event id and the raw value say nothing about a person. The pass keeps UTC.
      logger.warning(req, OPERATION, 'Cvent event has no usable time zone; the pass shows UTC', { has_timezone: Boolean(event.timezone) });
    }

    return {
      confirmationNumber: attendee.confirmationNumber as string,
      attendeeName: [contact.firstName, contact.lastName].filter(Boolean).join(' ') || 'Attendee',
      ticketName: admission ?? registrationType ?? 'Attendee',
      status: 'Accepted',
      eventName: event.name,
      startDate: event.startDate ?? '',
      endDate: event.endDate ?? event.startDate ?? '',
      // Blank when Cvent lists no venue: the pass then leaves the venue and city out instead of printing a placeholder.
      venue: event.venueName ?? '',
      ...(event.venueCity ? { venueCity: event.venueCity } : {}),
      ...(timezone ? { timezone } : {}),
    };
  }
}

function unwrap<T>(result: CventReadResult<T>): T {
  if (result.status === 'unavailable') {
    throw unavailableError();
  }
  return result.data;
}

function unavailableError(): MicroserviceError {
  return new MicroserviceError('Registration lookup is unavailable', 503, 'REGISTRATION_LOOKUP_UNAVAILABLE', {
    operation: OPERATION,
    service: 'registration_lookup',
    clientMessage: 'Wallet passes are temporarily unavailable. Please try again later.',
  });
}
