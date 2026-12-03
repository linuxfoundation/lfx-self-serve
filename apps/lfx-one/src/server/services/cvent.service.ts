// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CVENT_CONTACT_SOURCE_ID_SESSION_FIELD,
  CVENT_DEFAULT_API_BASE_URL,
  CVENT_ID_PATTERN,
  CVENT_DEFAULT_TOKEN_URL,
  CVENT_MAX_PAGES,
  CVENT_MAX_REQUESTS_PER_SECOND,
  CVENT_MAX_RETRY_DELAY_MS,
  CVENT_RATE_LIMIT_MAX_RETRIES,
  CVENT_RETRY_BASE_DELAY_MS,
  CVENT_READ_CACHE_TTL_MS,
  CVENT_REQUEST_TIMEOUT_MS,
  CVENT_SERVER_ERROR_MAX_RETRIES,
  CVENT_TOKEN_EXPIRY_BUFFER_MS,
} from '@lfx-one/shared/constants';
import {
  CventAdmissionItem,
  CventAttendee,
  CventAttendeeCreate,
  CventContactPickRule,
  CventCredentialProfile,
  CventEvent,
  CventFeeItem,
  CventQuestion,
  CventQuestionChoice,
  CventReadOptions,
  CventReadResult,
  CventRequestOptions,
  RegistrantIdentity,
  CventRegistrationType,
  CventUnavailableReason,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { singleFlight } from '../utils/single-flight';
import { TokenBucket } from '../utils/token-bucket';
import { logger } from './logger.service';

type RawRecord = Record<string, unknown>;

interface CachedToken {
  token: string;
  expiresAt: number;
}

interface CachedRead {
  expiresAt: number;
  value: unknown;
}

export interface CventServiceDeps {
  bucket?: TokenBucket;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const OPERATION = 'cvent_read';

/**
 * Client for the Cvent REST API (epic #6524, #6527, #6529). Reads use the read-only pair and are cached. The few write
 * methods (contact and attendee create, #6529) use the separate write pair (`CVENT_WRITE_CLIENT_ID/SECRET`) and are never
 * cached or replayed after a possibly-processed POST; every other call is a GET.
 *
 * Every read returns data or the reason it is unavailable and never throws, so callers cannot leak an
 * upstream failure into a user-facing error. Logs carry only the operation, path template, status and reason:
 * never tokens, the client secret, response bodies or attendee/contact details.
 *
 * Config comes from the environment and is resolved lazily, after `process.loadEnvFile` has run: `CVENT_CLIENT_ID` and
 * `CVENT_CLIENT_SECRET` (the read-only pair; required), plus optional `CVENT_API_BASE_URL` and `CVENT_TOKEN_URL`, which
 * default to the values confirmed by live reads (#6525). The write pair is read only by the write methods.
 */
export class CventService {
  private readonly cachedTokens: Record<CventCredentialProfile, CachedToken | null> = { read: null, write: null };
  private readonly cache = new Map<string, CachedRead>();
  private readonly unauthorizedLogged: Record<CventCredentialProfile, boolean> = { read: false, write: false };
  private readonly notConfiguredLogged: Record<CventCredentialProfile, boolean> = { read: false, write: false };

  private readonly bucket: TokenBucket;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  public constructor(deps: CventServiceDeps = {}) {
    this.now = deps.now ?? Date.now;
    this.sleep = deps.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    this.bucket = deps.bucket ?? new TokenBucket({ ratePerSecond: CVENT_MAX_REQUESTS_PER_SECOND, now: this.now, sleep: this.sleep });
  }

  /** GET /events/{id}: name, code, dates, status. Capacity and open-for-registration live on registration types, not the event. */
  public getEvent(req: Request | undefined, eventId: string, options: CventReadOptions = {}): Promise<CventReadResult<CventEvent>> {
    return this.cached(req, 'event', eventId, options, async () => {
      const raw = await this.getObject(req, `/events/${this.segment(eventId)}`);
      return this.mapOrBad(raw, mapEvent);
    });
  }

  /** GET /events/{id}/registration-types: id, name, code, path id, open for registration. Includes the all-zero default type; callers skip it. */
  public getRegistrationTypes(req: Request | undefined, eventId: string, options: CventReadOptions = {}): Promise<CventReadResult<CventRegistrationType[]>> {
    return this.cached(req, 'registration-types', eventId, options, async () => {
      const items = await this.getList(req, `/events/${this.segment(eventId)}/registration-types`, { limit: '100' });
      return this.mapListOrBad(items, mapRegistrationType);
    });
  }

  /** GET /admission-items?filter=event.id eq '{id}' (the per-event path answers 403): id, name. */
  public getAdmissionItems(req: Request | undefined, eventId: string, options: CventReadOptions = {}): Promise<CventReadResult<CventAdmissionItem[]>> {
    return this.cached(req, 'admission-items', eventId, options, async () => {
      const items = await this.getList(req, '/admission-items', { filter: `event.id eq '${this.segment(eventId)}'` });
      return this.mapListOrBad(items, mapAdmissionItem);
    });
  }

  /** GET /events/{id}/fee-items: the price (amount, currency) of each product, here the admission item. */
  public getFeeItems(req: Request | undefined, eventId: string, options: CventReadOptions = {}): Promise<CventReadResult<CventFeeItem[]>> {
    return this.cached(req, 'fee-items', eventId, options, async () => {
      const items = await this.getList(req, `/events/${this.segment(eventId)}/fee-items`);
      return this.mapListOrBad(items, mapFeeItem);
    });
  }

  /** GET /event-questions?filter=event.id eq '{id}', then GET /event-questions/{id}/choices for each: id, code (optional), text, type, choices. */
  public getQuestions(req: Request | undefined, eventId: string, options: CventReadOptions = {}): Promise<CventReadResult<CventQuestion[]>> {
    return this.cached(req, 'questions', eventId, options, async () => {
      const items = await this.getList(req, '/event-questions', { filter: `event.id eq '${this.segment(eventId)}'` });
      if (items.status === 'unavailable') {
        return items;
      }

      const bases: CventQuestion[] = [];
      for (const item of items.data) {
        const base = mapQuestion(item);
        if (!base) {
          return unavailable('bad_response');
        }
        bases.push(base);
      }

      // One choices read per question, issued together: the token bucket keeps the outbound rate within budget.
      const choiceReads = await Promise.all(bases.map((base) => this.getList(req, `/event-questions/${this.segment(base.id)}/choices`)));

      const questions: CventQuestion[] = [];
      for (const [index, base] of bases.entries()) {
        const choices = choiceReads[index];
        if (choices.status === 'unavailable') {
          // A question type without choices may answer 404; that is "no choices", not a failed read.
          if (choices.reason === 'not_found') {
            questions.push(base);
            continue;
          }
          return choices;
        }
        const mapped: CventQuestionChoice[] = [];
        for (const choice of choices.data) {
          const parsed = mapChoice(choice);
          if (!parsed) {
            return unavailable('bad_response');
          }
          mapped.push(parsed);
        }
        questions.push({ ...base, choices: mapped });
      }
      return { status: 'ok', data: questions };
    });
  }

  // ---- Writes (#6529). Write pair only; never cached; a POST is never replayed after a network failure or 5xx. ----

  /**
   * Finds the contact by email, or creates it. Cvent returns ids in a different letter case than sent, so any id comparison
   * is case-insensitive. Returns the contact id.
   */
  public async findOrCreateContact(req: Request | undefined, contact: RegistrantIdentity): Promise<CventReadResult<string>> {
    const found = await this.findContactByEmail(req, contact.email, contact.username);
    if (found.status === 'unavailable' || found.data) {
      return found.status === 'unavailable' ? found : { status: 'ok', data: found.data as string };
    }

    const created = await this.request(req, '/contacts', {
      method: 'POST',
      profile: 'write',
      body: [{ email: contact.email, firstName: contact.firstName, lastName: contact.lastName }],
    });
    if (created.status === 'unavailable') {
      // The POST may have been processed before it failed: look again before giving up.
      const again = await this.findContactByEmail(req, contact.email, contact.username);
      return again.status === 'ok' && again.data ? { status: 'ok', data: again.data } : created;
    }
    const id = firstItemId(created.data);
    if (id) {
      return { status: 'ok', data: id };
    }
    this.logItemFailure(req, '/contacts', created.data, [contact.firstName, contact.lastName]);
    // A 2xx without a readable id: the contact may exist now, so look again before reporting a failure.
    const again = await this.findContactByEmail(req, contact.email, contact.username);
    return again.status === 'ok' && again.data ? { status: 'ok', data: again.data } : unavailable('bad_response');
  }

  /** POST /attendees (array, 207). Returns the attendee id, or unavailable when the per-item status is not a success. */
  public async createAttendee(req: Request | undefined, attendee: CventAttendeeCreate): Promise<CventReadResult<string>> {
    const result = await this.request(req, '/attendees', {
      method: 'POST',
      profile: 'write',
      body: [
        {
          event: { id: attendee.eventId },
          contact: { id: attendee.contactId },
          status: 'Accepted',
          admissionItem: { id: attendee.admissionItemId },
          registrationType: { id: attendee.registrationTypeId },
          registrationPath: { id: attendee.pathId },
          answers: attendee.answers.map(toCventAnswer),
          sendEmail: false,
          referenceId: attendee.referenceId,
        },
      ],
    });
    if (result.status === 'unavailable') {
      return result;
    }
    const id = firstItemId(result.data);
    if (id) {
      return { status: 'ok', data: id };
    }
    this.logItemFailure(
      req,
      '/attendees',
      result.data,
      attendee.answers.flatMap((answer) => answer.values)
    );
    return unavailable('bad_response');
  }

  /** GET /attendees/{id}: confirmation number, contact id, referenceId. Answers can lag a few seconds and are not read. */
  public async getAttendee(req: Request | undefined, attendeeId: string): Promise<CventReadResult<CventAttendee>> {
    if (!CVENT_ID_PATTERN.test(attendeeId)) {
      return unavailable('not_found');
    }
    const result = await this.request(req, `/attendees/${encodeURIComponent(attendeeId)}`, { profile: 'write' });
    if (result.status === 'unavailable') {
      return result;
    }
    return isRecord(result.data) ? this.mapOrBad({ status: 'ok', data: result.data }, mapAttendee) : unavailable('bad_response');
  }

  /**
   * The idempotency lookup (#6533): the attendee already registered for this event and contact, whatever its referenceId (which only
   * carries attribution and changes with the campaign link). Every page is read and the contact id is compared case-insensitively
   * here, so a filter that Cvent ignores still cannot match the wrong person. Never cached.
   */
  public async findAttendeeForContact(req: Request | undefined, eventId: string, contactId: string): Promise<CventReadResult<CventAttendee | null>> {
    if (!CVENT_ID_PATTERN.test(eventId) || !CVENT_ID_PATTERN.test(contactId)) {
      return unavailable('bad_response');
    }
    const items = await this.getList(req, '/attendees', { filter: `event.id eq ${odataQuote(eventId)} and contact.id eq ${odataQuote(contactId)}` }, 'write');
    if (items.status === 'unavailable') {
      return items;
    }
    for (const item of items.data) {
      const mapped = mapAttendee(item);
      if (mapped && mapped.contactId?.toLowerCase() === contactId.toLowerCase()) {
        return { status: 'ok', data: mapped };
      }
    }
    return { status: 'ok', data: null };
  }

  /**
   * The idempotency lookup across every contact that shares the email (#6533): the first attendee already registered for this event
   * under any of them. Several contacts per email exist in practice, and which one is picked for a new attendee can change, so
   * looking under the picked contact alone could miss an existing registration and create a duplicate.
   */
  public async findAttendeeForEmail(req: Request | undefined, eventId: string, email: string): Promise<CventReadResult<CventAttendee | null>> {
    const contacts = await this.listContactsByEmail(req, email);
    if (contacts.status === 'unavailable') {
      return contacts;
    }
    let searched = 0;
    for (const contact of contacts.data) {
      searched++;
      const found = await this.findAttendeeForContact(req, eventId, str(contact['id']) as string);
      if (found.status === 'ok' && found.data) {
        logger.info(req, OPERATION, 'Cvent existing attendee found', { event_id: eventId, attendee_id: found.data.id, contacts_searched: searched });
      }
      if (found.status === 'unavailable' || found.data) {
        return found;
      }
    }
    return { status: 'ok', data: null };
  }

  /** Drops cached reads (for tests and the on-demand refresh path). */
  public clearCache(): void {
    this.cache.clear();
  }

  // ---- internals ----

  /** GET /contacts?filter=email eq '{email}' (write pair: the read app has no contacts scope). Every contact that shares the email, matched case-insensitively. */
  private async listContactsByEmail(req: Request | undefined, email: string): Promise<CventReadResult<RawRecord[]>> {
    if (hasControlCharacter(email)) {
      return unavailable('bad_response');
    }
    const result = await this.request(req, `/contacts?filter=${encodeURIComponent(`email eq ${odataQuote(email)}`)}`, { profile: 'write' });
    if (result.status === 'unavailable') {
      return result;
    }
    const body = result.data;
    if (!isRecord(body) || !Array.isArray(body['data']) || !body['data'].every(isRecord)) {
      return unavailable('bad_response');
    }
    const wanted = email.toLowerCase();
    const candidates = (body['data'] as RawRecord[]).filter(
      (item) => typeof item['email'] === 'string' && item['email'].toLowerCase() === wanted && str(item['id'])
    );
    return { status: 'ok', data: candidates };
  }

  /** The contact to use for a new attendee: see `pickContact`. Null data means no such contact. */
  private async findContactByEmail(req: Request | undefined, email: string, username?: string | null): Promise<CventReadResult<string | null>> {
    const listed = await this.listContactsByEmail(req, email);
    if (listed.status === 'unavailable') {
      return listed;
    }
    const candidates = listed.data;
    const pick = pickContact(candidates, username);
    if (!pick) {
      return { status: 'ok', data: null };
    }
    // Names and counts only, never the username or any sourceId value.
    logger.info(req, OPERATION, 'Cvent contact selected', {
      candidates: candidates.length,
      rule: pick.rule,
      compared_session_field: CVENT_CONTACT_SOURCE_ID_SESSION_FIELD,
      username_present: Boolean(username?.trim()),
      candidates_with_source_id: candidates.filter((c) => typeof c['sourceId'] === 'string' && c['sourceId'] !== '').length,
    });
    return { status: 'ok', data: pick.id };
  }

  /**
   * Logs why a write item failed: the item status and a truncated message, never the body. Emails and any submitted value
   * (`redact`: names, answer texts) are masked, so the line carries no PII and no answers. A write that fails without a
   * recorded reason is not acceptable (#6529).
   */
  private logItemFailure(req: Request | undefined, path: string, body: unknown, redact: string[]): void {
    const first = Array.isArray(body) ? body[0] : null;
    const item = isRecord(first) ? first : null;
    const status = item && typeof item['status'] === 'number' ? item['status'] : null;
    const message = item && typeof item['message'] === 'string' ? sanitizeMessage(item['message'], redact) : null;
    logger.warning(req, OPERATION, 'Cvent write item failed', {
      path: pathTemplate(path),
      item_status: status,
      item_message: message,
      item_shape: item ? Object.keys(item).join(',') : 'not_an_array_item',
    });
  }

  /** Read pair (`CVENT_CLIENT_*`) or write pair (`CVENT_WRITE_CLIENT_*`, #6529). The write pair is only ever used by write methods. */
  private clientId(profile: CventCredentialProfile): string {
    return (profile === 'write' ? process.env['CVENT_WRITE_CLIENT_ID'] : process.env['CVENT_CLIENT_ID']) || '';
  }

  private clientSecret(profile: CventCredentialProfile): string {
    return (profile === 'write' ? process.env['CVENT_WRITE_CLIENT_SECRET'] : process.env['CVENT_CLIENT_SECRET']) || '';
  }

  /** Both URLs must be https: client credentials and bearer tokens never travel over cleartext. An overridden http URL reads as empty. */
  private get apiBaseUrl(): string {
    return httpsOrEmpty((process.env['CVENT_API_BASE_URL'] || CVENT_DEFAULT_API_BASE_URL).replace(/\/+$/, ''));
  }

  private get tokenUrl(): string {
    return httpsOrEmpty(process.env['CVENT_TOKEN_URL'] || CVENT_DEFAULT_TOKEN_URL);
  }

  private isConfigured(profile: CventCredentialProfile): boolean {
    return Boolean(this.clientId(profile) && this.clientSecret(profile) && this.apiBaseUrl && this.tokenUrl);
  }

  private segment(id: string): string {
    if (!CVENT_ID_PATTERN.test(id)) {
      throw new InvalidCventIdError();
    }
    return encodeURIComponent(id);
  }

  private async cached<T>(
    req: Request | undefined,
    kind: string,
    eventId: string,
    options: CventReadOptions,
    load: () => Promise<CventReadResult<T>>
  ): Promise<CventReadResult<T>> {
    // Cvent ids come back in either letter case; one event must not get two cache entries.
    const key = `${kind}:${eventId.toLowerCase()}`;
    if (!options.refresh) {
      const hit = this.cache.get(key);
      if (hit && hit.expiresAt > this.now()) {
        return { status: 'ok', data: hit.value as T };
      }
    }

    try {
      const result = await singleFlight(`cvent:${key}`, () => load());
      if (result.status === 'ok') {
        this.cache.set(key, { value: result.data, expiresAt: this.now() + CVENT_READ_CACHE_TTL_MS });
      }
      return result;
    } catch (error) {
      if (!(error instanceof InvalidCventIdError)) {
        logger.warning(req, OPERATION, 'Unexpected Cvent read failure', { reason: 'network', error_type: error instanceof Error ? error.name : 'unknown' });
        return unavailable('network');
      }
      return unavailable('not_found');
    }
  }

  private async getObject(req: Request | undefined, path: string): Promise<CventReadResult<RawRecord>> {
    const result = await this.request(req, path);
    if (result.status === 'unavailable') {
      return result;
    }
    return isRecord(result.data) ? { status: 'ok', data: result.data } : unavailable('bad_response');
  }

  /** Reads every page of a list response (`data` array, `paging.nextToken`), bounded by CVENT_MAX_PAGES. */
  private async getList(
    req: Request | undefined,
    path: string,
    query: Record<string, string> = {},
    profile: CventCredentialProfile = 'read'
  ): Promise<CventReadResult<RawRecord[]>> {
    const items: RawRecord[] = [];
    let token: string | undefined;

    for (let page = 0; page < CVENT_MAX_PAGES; page++) {
      // encodeURIComponent (%20 for spaces), the encoding the live runs used; URLSearchParams would send '+'.
      const pairs = Object.entries(token ? { ...query, token } : query);
      const suffix = pairs.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');
      const result = await this.request(req, suffix ? `${path}?${suffix}` : path, { profile });
      if (result.status === 'unavailable') {
        return result;
      }

      const body = result.data;
      if (!isRecord(body) || !Array.isArray(body['data']) || !body['data'].every(isRecord)) {
        return unavailable('bad_response');
      }
      items.push(...(body['data'] as RawRecord[]));

      const paging = body['paging'];
      const next = isRecord(paging) && typeof paging['nextToken'] === 'string' && paging['nextToken'] ? paging['nextToken'] : undefined;
      if (!next) {
        return { status: 'ok', data: items };
      }
      token = next;
    }

    logger.warning(req, OPERATION, 'Cvent list exceeded the page bound; reporting unavailable', { path: pathTemplate(path), pages: CVENT_MAX_PAGES });
    return unavailable('bad_response');
  }

  /** One Cvent call (a GET, or a POST that is never replayed) with throttling, per-profile token handling and the #6527 retry rules for GETs. */
  private async request(req: Request | undefined, path: string, options: CventRequestOptions = {}): Promise<CventReadResult<unknown>> {
    const profile = options.profile ?? 'read';
    const method = options.method ?? 'GET';
    // A POST that may have been processed is never replayed on a network failure or 5xx: callers look up by referenceId first.
    const retryServerErrors = method === 'GET';
    if (!this.isConfigured(profile)) {
      if (!this.notConfiguredLogged[profile]) {
        this.notConfiguredLogged[profile] = true;
        logger.warning(req, OPERATION, 'Cvent credentials or URLs are not configured; Cvent calls are unavailable', { profile });
      }
      return unavailable('not_configured');
    }

    let rateLimitRetries = 0;
    let serverErrorRetries = 0;

    for (;;) {
      const token = await this.getToken(req, profile);
      if (token.status === 'unavailable') {
        return token;
      }

      await this.bucket.take();

      let response: Response;
      try {
        response = await fetch(`${this.apiBaseUrl}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${token.data}`,
            Accept: 'application/json',
            ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          signal: AbortSignal.timeout(CVENT_REQUEST_TIMEOUT_MS),
        });
      } catch {
        if (retryServerErrors && serverErrorRetries < CVENT_SERVER_ERROR_MAX_RETRIES) {
          await this.sleep(retryDelay(serverErrorRetries++));
          continue;
        }
        logger.warning(req, OPERATION, 'Cvent request failed after retries', { path: pathTemplate(path), reason: 'network' });
        return unavailable('network');
      }

      if (response.ok) {
        try {
          return { status: 'ok', data: await response.json() };
        } catch {
          logger.warning(req, OPERATION, 'Cvent returned a body that is not JSON', { path: pathTemplate(path) });
          return unavailable('bad_response');
        }
      }

      const status = response.status;
      await discard(response);

      if (status === 401 || status === 403) {
        // The token may have been revoked; drop it so the next call fetches a fresh one. Logged once per process.
        this.cachedTokens[profile] = null;
        this.logUnauthorizedOnce(req, status, path, profile);
        return unavailable('unauthorized');
      }
      if (status === 404) {
        return unavailable('not_found');
      }
      if (status === 429) {
        if (rateLimitRetries < CVENT_RATE_LIMIT_MAX_RETRIES) {
          await this.sleep(parseRetryAfter(response.headers.get('retry-after')) ?? retryDelay(rateLimitRetries));
          rateLimitRetries++;
          continue;
        }
        logger.warning(req, OPERATION, 'Cvent rate limit retries exhausted', { path: pathTemplate(path), status });
        return unavailable('rate_limited');
      }
      if (status >= 500) {
        if (retryServerErrors && serverErrorRetries < CVENT_SERVER_ERROR_MAX_RETRIES) {
          await this.sleep(retryDelay(serverErrorRetries++));
          continue;
        }
        logger.warning(req, OPERATION, 'Cvent server error retries exhausted', { path: pathTemplate(path), status });
        return unavailable('server_error');
      }

      logger.warning(req, OPERATION, 'Cvent returned an unexpected status', { path: pathTemplate(path), status });
      return unavailable('bad_response');
    }
  }

  private logUnauthorizedOnce(req: Request | undefined, status: number, path: string, profile: CventCredentialProfile): void {
    if (this.unauthorizedLogged[profile]) {
      return;
    }
    this.unauthorizedLogged[profile] = true;
    logger.warning(req, OPERATION, 'Cvent rejected the credentials; Cvent calls are unavailable', { status, path: pathTemplate(path), profile });
  }

  /** OAuth2 client credentials, cached until shortly before expiry; concurrent callers share one token request. */
  private async getToken(req: Request | undefined, profile: CventCredentialProfile): Promise<CventReadResult<string>> {
    const cached = this.cachedTokens[profile];
    if (cached && cached.expiresAt > this.now()) {
      return { status: 'ok', data: cached.token };
    }
    try {
      return await singleFlight(profile === 'write' ? 'cvent:token:write' : 'cvent:token', () => this.fetchToken(req, profile));
    } catch {
      return unavailable('network');
    }
  }

  private async fetchToken(req: Request | undefined, profile: CventCredentialProfile): Promise<CventReadResult<string>> {
    const basic = Buffer.from(`${this.clientId(profile)}:${this.clientSecret(profile)}`).toString('base64');
    let response: Response;
    try {
      response = await fetch(this.tokenUrl, {
        method: 'POST',
        headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ grant_type: 'client_credentials' }).toString(),
        signal: AbortSignal.timeout(CVENT_REQUEST_TIMEOUT_MS),
      });
    } catch {
      logger.warning(req, 'cvent_token', 'Cvent token request failed', { reason: 'network' });
      return unavailable('network');
    }

    if (!response.ok) {
      const status = response.status;
      await discard(response);
      if (status === 401 || status === 403) {
        this.logUnauthorizedOnce(req, status, '/token', profile);
        return unavailable('unauthorized');
      }
      logger.warning(req, 'cvent_token', 'Cvent token request returned an error status', { status });
      return unavailable(status >= 500 ? 'server_error' : 'bad_response');
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return unavailable('bad_response');
    }
    if (!isRecord(body) || typeof body['access_token'] !== 'string' || !body['access_token']) {
      return unavailable('bad_response');
    }

    const expiresIn = typeof body['expires_in'] === 'number' && body['expires_in'] > 0 ? body['expires_in'] : 300;
    const lifetimeMs = Math.max(0, expiresIn * 1000 - CVENT_TOKEN_EXPIRY_BUFFER_MS);
    this.cachedTokens[profile] = { token: body['access_token'], expiresAt: this.now() + lifetimeMs };
    return { status: 'ok', data: body['access_token'] };
  }

  private mapOrBad<T>(raw: CventReadResult<RawRecord>, map: (value: RawRecord) => T | null): CventReadResult<T> {
    if (raw.status === 'unavailable') {
      return raw;
    }
    const mapped = map(raw.data);
    return mapped ? { status: 'ok', data: mapped } : unavailable('bad_response');
  }

  private mapListOrBad<T>(raw: CventReadResult<RawRecord[]>, map: (value: RawRecord) => T | null): CventReadResult<T[]> {
    if (raw.status === 'unavailable') {
      return raw;
    }
    const mapped: T[] = [];
    for (const item of raw.data) {
      const value = map(item);
      if (!value) {
        return unavailable('bad_response');
      }
      mapped.push(value);
    }
    return { status: 'ok', data: mapped };
  }
}

class InvalidCventIdError extends Error {}

function unavailable(reason: CventUnavailableReason): { status: 'unavailable'; reason: CventUnavailableReason } {
  return { status: 'unavailable', reason };
}

function isRecord(value: unknown): value is RawRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Path with ids replaced by `{id}` and no query, for logs. Only UUID segments are replaced, so the resource name stays visible. */
function pathTemplate(path: string): string {
  return path.split('?')[0].replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, '/{id}');
}

/** The URL when it is https, otherwise an empty string (treated as not configured). */
function httpsOrEmpty(url: string): string {
  try {
    return new URL(url).protocol === 'https:' ? url : '';
  } catch {
    return '';
  }
}

function retryDelay(attempt: number): number {
  return Math.min(CVENT_MAX_RETRY_DELAY_MS, CVENT_RETRY_BASE_DELAY_MS * 2 ** attempt);
}

/** `Retry-After` as seconds, capped to the retry budget. HTTP-date values are ignored in favour of the backoff. */
function parseRetryAfter(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  return Math.min(CVENT_MAX_RETRY_DELAY_MS, Math.ceil(seconds * 1000));
}

/** Drains an error response without reading or logging it. */
async function discard(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Nothing to release.
  }
}

/** Id of the first item of a 207 write response (proven live, #6525): a bare array of `{ status, data: { id }, message }`. Null when the item failed or has no id. */
function firstItemId(body: unknown): string | null {
  const first = Array.isArray(body) ? body[0] : null;
  if (!isRecord(first)) {
    return null;
  }
  const status = first['status'];
  if (typeof status !== 'number' || status < 200 || status >= 300) {
    return null;
  }
  const data = first['data'];
  return isRecord(data) ? str(data['id']) : null;
}

/** Masks emails and every submitted value in an upstream message, then truncates it, so a logged message cannot carry PII or answers. */
function sanitizeMessage(message: string, redact: string[]): string {
  let out = message.replace(/[^\s@]+@[^\s@]+/g, '[email]');
  for (const value of redact) {
    if (value.trim().length >= 3) {
      out = out.split(value).join('[value]');
    }
  }
  return out.replace(/\s+/g, ' ').slice(0, 200);
}

/**
 * Chooses between the Cvent contacts that share an email: the one whose `sourceId` equals the registrant's LFID username, else the
 * most recently modified; `single` when there is only one. Returns the rule so the caller can log it.
 */
function pickContact(candidates: RawRecord[], username?: string | null): { id: string; rule: CventContactPickRule } | null {
  if (candidates.length === 0) {
    return null;
  }
  if (candidates.length === 1) {
    return { id: str(candidates[0]['id']) as string, rule: 'single' };
  }
  const wanted = username?.trim().toLowerCase();
  const bySource = wanted ? candidates.find((c) => typeof c['sourceId'] === 'string' && c['sourceId'].toLowerCase() === wanted) : undefined;
  if (bySource) {
    return { id: str(bySource['id']) as string, rule: 'source_id' };
  }
  const time = (c: RawRecord): number => (typeof c['lastModified'] === 'string' ? Date.parse(c['lastModified']) || 0 : 0);
  const newest = [...candidates].sort((a, b) => time(b) - time(a))[0];
  return { id: str(newest['id']) as string, rule: 'most_recent' };
}

/** Quotes a value for an OData filter literal: single quotes are doubled, so an apostrophe in an email cannot end the literal. */
function odataQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** Control characters never belong in a filter value, an email or a referenceId. */
function hasControlCharacter(value: string): boolean {
  return [...value].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f);
}

/** One answer as proven live for text (#6525, dev-cvent-validate-6525.mjs): `{ question: { id }, value: [string] }`. Choice answers send the choice text(s) in `value`, which Cvent's docs describe as strings matching a choice; that variant is not proven live yet. */
function toCventAnswer(answer: CventAttendeeCreate['answers'][number]): RawRecord {
  return { question: { id: answer.questionId }, value: answer.values };
}

function mapAttendee(raw: RawRecord): CventAttendee | null {
  const id = str(raw['id']);
  if (!id) {
    return null;
  }
  const contact = raw['contact'];
  return {
    id,
    confirmationNumber: str(raw['confirmationNumber']),
    contactId: isRecord(contact) ? str(contact['id']) : null,
    referenceId: str(raw['referenceId']),
    status: str(raw['status']),
  };
}

// ---- Response mapping ----
// Field names follow the live responses recorded in #6525. A mapper that cannot find a required field returns null, which
// surfaces as `bad_response` rather than a guess. Staff fields such as `createdBy` are never read.

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function mapEvent(raw: RawRecord): CventEvent | null {
  const id = str(raw['id']);
  const name = str(raw['title']);
  if (!id || !name) {
    return null;
  }
  return { id, name, code: str(raw['code']), startDate: str(raw['start']), endDate: str(raw['end']), status: str(raw['status']) };
}

/** The default type has an empty code and name, so only `id` is required; callers skip the all-zero id. */
function mapRegistrationType(raw: RawRecord): CventRegistrationType | null {
  const id = str(raw['id']);
  if (!id) {
    return null;
  }
  const path = raw['registrationPath'];
  return {
    id,
    name: typeof raw['name'] === 'string' ? raw['name'] : '',
    code: typeof raw['code'] === 'string' ? raw['code'] : '',
    pathId: isRecord(path) ? str(path['id']) : null,
    openForRegistration: raw['openForRegistration'] === true,
  };
}

function mapAdmissionItem(raw: RawRecord): CventAdmissionItem | null {
  const id = str(raw['id']);
  const name = str(raw['name']);
  return id && name ? { id, name } : null;
}

/** An amount that is not a non-negative number is a bad response: a price must never default to free. */
function mapFeeItem(raw: RawRecord): CventFeeItem | null {
  const id = str(raw['id']);
  const name = str(raw['name']);
  const amount = raw['amount'];
  const product = raw['product'];
  const productId = isRecord(product) ? str(product['id']) : null;
  if (!id || !name || typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || !productId) {
    return null;
  }
  return {
    id,
    name,
    amount,
    currency: str(raw['currency']) ?? 'USD',
    productId,
    active: raw['active'] !== false,
    isDefault: raw['default'] === true,
  };
}

function mapQuestion(raw: RawRecord): CventQuestion | null {
  const id = str(raw['id']);
  const text = str(raw['text']);
  const type = str(raw['type']);
  if (!id || !text || !type) {
    return null;
  }
  return { id, code: str(raw['code']), text, type, choices: [] };
}

/** The "Other" choice has no id. */
function mapChoice(raw: RawRecord): CventQuestionChoice | null {
  const text = str(raw['text']);
  return text ? { id: str(raw['id']), text } : null;
}
