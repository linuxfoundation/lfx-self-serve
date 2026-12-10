// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CVENT_DEFAULT_API_BASE_URL,
  CVENT_ID_PATTERN,
  CVENT_DEFAULT_TOKEN_URL,
  CVENT_MAX_PAGES,
  CVENT_MAX_REQUESTS_PER_SECOND,
  CVENT_MAX_RETRY_DELAY_MS,
  CVENT_READ_OPERATION,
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
  CventCachedRead,
  CventCachedToken,
  CventContact,
  CventEvent,
  CventFeeItem,
  CventFeeItems,
  CventQuestion,
  CventQuestionChoice,
  CventRawRecord,
  CventReadOptions,
  CventReadResult,
  CventRegistrationType,
  CventServiceDeps,
  CventUnavailableReason,
  RateLimiter,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { singleFlight } from '../utils/single-flight';
import { SlidingWindowRateLimiter } from '../utils/rate-limiter';
import { logger } from './logger.service';

/**
 * Read-only client for the Cvent REST API (epic #6524, #6527). There is deliberately no write method: this
 * class only issues GET requests to Cvent, plus the OAuth2 client-credentials token request.
 *
 * Every read returns data or the reason it is unavailable and never throws, so callers cannot leak an
 * upstream failure into a user-facing error. Logs carry only the operation, path template, status and reason:
 * never tokens, the client secret, response bodies or attendee/contact details.
 *
 * Config comes from the environment and is resolved lazily, after `process.loadEnvFile` has run: `CVENT_CLIENT_ID` and
 * `CVENT_CLIENT_SECRET` (the read-only pair; required), plus optional `CVENT_API_BASE_URL` and `CVENT_TOKEN_URL`, which
 * default to the values confirmed by live reads (#6525). `new CventService({ credentials: 'write' })` uses the write pair (`CVENT_WRITE_CLIENT_ID` and
 * `CVENT_WRITE_CLIENT_SECRET`) instead, for the contacts and attendees GETs, whose scope the read app lacks; it still issues only GETs.
 */
export class CventService {
  private cachedToken: CventCachedToken | null = null;
  private readonly cache = new Map<string, CventCachedRead>();
  private unauthorizedLogged = false;
  private notConfiguredLogged = false;

  private readonly credentials: 'read' | 'write';
  private readonly limiter: RateLimiter;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  public constructor(deps: CventServiceDeps = {}) {
    this.credentials = deps.credentials ?? 'read';
    this.now = deps.now ?? Date.now;
    this.sleep = deps.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    this.limiter = deps.limiter ?? new SlidingWindowRateLimiter({ limit: CVENT_MAX_REQUESTS_PER_SECOND, now: this.now, sleep: this.sleep });
  }

  private get clientId(): string {
    return (this.credentials === 'write' ? process.env['CVENT_WRITE_CLIENT_ID'] : process.env['CVENT_CLIENT_ID']) || '';
  }

  private get clientSecret(): string {
    return (this.credentials === 'write' ? process.env['CVENT_WRITE_CLIENT_SECRET'] : process.env['CVENT_CLIENT_SECRET']) || '';
  }

  /** Both URLs must be https: client credentials and bearer tokens never travel over cleartext. An overridden http URL reads as empty. */
  private get apiBaseUrl(): string {
    return httpsOrEmpty((process.env['CVENT_API_BASE_URL'] || CVENT_DEFAULT_API_BASE_URL).replace(/\/+$/, ''));
  }

  private get tokenUrl(): string {
    return httpsOrEmpty(process.env['CVENT_TOKEN_URL'] || CVENT_DEFAULT_TOKEN_URL);
  }

  private get isConfigured(): boolean {
    return Boolean(this.clientId && this.clientSecret && this.apiBaseUrl && this.tokenUrl);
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

  /**
   * GET /events/{id}/fee-items: the price (amount, currency) of each product, here the admission item. One fee row that cannot be
   * mapped does not fail the read: it is skipped, counted in the log (no values), and, when it names its product, reported in
   * `unreadable` so that product's price stays unknown.
   */
  public getFeeItems(req: Request | undefined, eventId: string, options: CventReadOptions = {}): Promise<CventReadResult<CventFeeItems>> {
    return this.cached(req, 'fee-items', eventId, options, async () => {
      const rows = await this.getList(req, `/events/${this.segment(eventId)}/fee-items`);
      if (rows.status === 'unavailable') {
        return rows;
      }
      const items: CventFeeItem[] = [];
      const unreadable: CventFeeItems['unreadable'] = [];
      for (const row of rows.data) {
        const item = mapFeeItem(row);
        if (item) {
          items.push(item);
        } else {
          unreadable.push({ productId: feeRowProductId(row) });
        }
      }
      if (unreadable.length > 0) {
        logger.warning(req, CVENT_READ_OPERATION, 'Skipped unreadable fee items', { resource: 'fee-items', skipped: unreadable.length, kept: items.length });
      }
      return { status: 'ok', data: { items, unreadable } };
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

      // One choices read per question, issued together: the rate limiter keeps the outbound rate within budget.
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

  /**
   * GET /contacts?filter=email eq '{email}': every contact that shares the email (compared case-insensitively here, so a filter Cvent
   * ignores cannot return someone else). Needs the write pair (`credentials: 'write'`). Never cached: it holds personal data.
   */
  public async listContactsByEmail(req: Request | undefined, email: string): Promise<CventReadResult<CventContact[]>> {
    return this.listContacts(
      req,
      `email eq ${odataQuote(email)}`,
      (record) => typeof record['email'] === 'string' && record['email'].toLowerCase() === email.toLowerCase()
    );
  }

  /** GET /contacts?filter=sourceId eq '{sourceId}': contacts LFX created for an LFID username (compared case-insensitively here). Needs the write pair. */
  public async listContactsBySourceId(req: Request | undefined, sourceId: string): Promise<CventReadResult<CventContact[]>> {
    return this.listContacts(
      req,
      `sourceId eq ${odataQuote(sourceId)}`,
      (record) => typeof record['sourceId'] === 'string' && record['sourceId'].toLowerCase() === sourceId.toLowerCase()
    );
  }

  /** GET /attendees?filter=event.id eq .. and contact.id eq ..: the contact's registrations for the event, matched on the contact id here too. Needs the write pair. */
  public async listAttendeesForContact(req: Request | undefined, eventId: string, contactId: string): Promise<CventReadResult<CventAttendee[]>> {
    if (!CVENT_ID_PATTERN.test(eventId) || !CVENT_ID_PATTERN.test(contactId)) {
      return unavailable('bad_response');
    }
    const items = await this.getList(req, '/attendees', { filter: `event.id eq ${odataQuote(eventId)} and contact.id eq ${odataQuote(contactId)}` });
    if (items.status === 'unavailable') {
      return items;
    }
    const attendees = items.data.map(mapAttendee).filter((a): a is CventAttendee => a !== null && a.contactId?.toLowerCase() === contactId.toLowerCase());
    return { status: 'ok', data: attendees };
  }

  /** Drops cached reads (for tests and the on-demand refresh path). */
  public clearCache(): void {
    this.cache.clear();
  }

  // ---- internals ----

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
        logger.warning(req, CVENT_READ_OPERATION, 'Unexpected Cvent read failure', {
          reason: 'network',
          error_type: error instanceof Error ? error.name : 'unknown',
        });
        return unavailable('network');
      }
      return unavailable('not_found');
    }
  }

  private async listContacts(req: Request | undefined, filter: string, matches: (record: CventRawRecord) => boolean): Promise<CventReadResult<CventContact[]>> {
    if (hasControlCharacter(filter)) {
      return unavailable('bad_response');
    }
    const items = await this.getList(req, '/contacts', { filter });
    if (items.status === 'unavailable') {
      return items;
    }
    return {
      status: 'ok',
      data: items.data
        .filter(matches)
        .map(mapContact)
        .filter((c): c is CventContact => c !== null),
    };
  }

  private async getObject(req: Request | undefined, path: string): Promise<CventReadResult<CventRawRecord>> {
    const result = await this.request(req, path);
    if (result.status === 'unavailable') {
      return result;
    }
    return isRecord(result.data) ? { status: 'ok', data: result.data } : unavailable('bad_response');
  }

  /** Reads every page of a list response (`data` array, `paging.nextToken`), bounded by CVENT_MAX_PAGES. */
  private async getList(req: Request | undefined, path: string, query: Record<string, string> = {}): Promise<CventReadResult<CventRawRecord[]>> {
    const items: CventRawRecord[] = [];
    let token: string | undefined;

    for (let page = 0; page < CVENT_MAX_PAGES; page++) {
      // encodeURIComponent (%20 for spaces), the encoding the live runs used; URLSearchParams would send '+'.
      const pairs = Object.entries(token ? { ...query, token } : query);
      const suffix = pairs.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');
      const result = await this.request(req, suffix ? `${path}?${suffix}` : path);
      if (result.status === 'unavailable') {
        return result;
      }

      const body = result.data;
      if (!isRecord(body) || !Array.isArray(body['data']) || !body['data'].every(isRecord)) {
        return unavailable('bad_response');
      }
      items.push(...(body['data'] as CventRawRecord[]));

      const paging = body['paging'];
      const next = isRecord(paging) && typeof paging['nextToken'] === 'string' && paging['nextToken'] ? paging['nextToken'] : undefined;
      if (!next) {
        return { status: 'ok', data: items };
      }
      token = next;
    }

    logger.warning(req, CVENT_READ_OPERATION, 'Cvent list exceeded the page bound; reporting unavailable', {
      path: pathTemplate(path),
      pages: CVENT_MAX_PAGES,
    });
    return unavailable('bad_response');
  }

  /** One GET with throttling, token handling and the retry rules from #6527. */
  private async request(req: Request | undefined, path: string): Promise<CventReadResult<unknown>> {
    if (!this.isConfigured) {
      if (!this.notConfiguredLogged) {
        this.notConfiguredLogged = true;
        logger.warning(req, CVENT_READ_OPERATION, 'Cvent credentials or URLs are not configured; reads are unavailable');
      }
      return unavailable('not_configured');
    }

    let rateLimitRetries = 0;
    let serverErrorRetries = 0;

    for (;;) {
      const token = await this.getToken(req);
      if (token.status === 'unavailable') {
        return token;
      }

      await this.limiter.take();

      let response: Response;
      try {
        response = await fetch(`${this.apiBaseUrl}${path}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token.data}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(CVENT_REQUEST_TIMEOUT_MS),
        });
      } catch {
        if (serverErrorRetries < CVENT_SERVER_ERROR_MAX_RETRIES) {
          await this.sleep(retryDelay(serverErrorRetries++));
          continue;
        }
        logger.warning(req, CVENT_READ_OPERATION, 'Cvent request failed after retries', { path: pathTemplate(path), reason: 'network' });
        return unavailable('network');
      }

      if (response.ok) {
        try {
          return { status: 'ok', data: await response.json() };
        } catch {
          logger.warning(req, CVENT_READ_OPERATION, 'Cvent returned a body that is not JSON', { path: pathTemplate(path) });
          return unavailable('bad_response');
        }
      }

      const status = response.status;
      await discard(response);

      if (status === 401 || status === 403) {
        // The token may have been revoked; drop it so the next read fetches a fresh one. Logged once per process.
        this.cachedToken = null;
        this.logUnauthorizedOnce(req, status, path);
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
        logger.warning(req, CVENT_READ_OPERATION, 'Cvent rate limit retries exhausted', { path: pathTemplate(path), status });
        return unavailable('rate_limited');
      }
      if (status >= 500) {
        if (serverErrorRetries < CVENT_SERVER_ERROR_MAX_RETRIES) {
          await this.sleep(retryDelay(serverErrorRetries++));
          continue;
        }
        logger.warning(req, CVENT_READ_OPERATION, 'Cvent server error retries exhausted', { path: pathTemplate(path), status });
        return unavailable('server_error');
      }

      logger.warning(req, CVENT_READ_OPERATION, 'Cvent returned an unexpected status', { path: pathTemplate(path), status });
      return unavailable('bad_response');
    }
  }

  private logUnauthorizedOnce(req: Request | undefined, status: number, path: string): void {
    if (this.unauthorizedLogged) {
      return;
    }
    this.unauthorizedLogged = true;
    logger.warning(req, CVENT_READ_OPERATION, 'Cvent rejected the credentials; reads are unavailable', { status, path: pathTemplate(path) });
  }

  /** OAuth2 client credentials, cached until shortly before expiry; concurrent callers share one token request. */
  private async getToken(req: Request | undefined): Promise<CventReadResult<string>> {
    if (this.cachedToken && this.cachedToken.expiresAt > this.now()) {
      return { status: 'ok', data: this.cachedToken.token };
    }
    try {
      return await singleFlight(`cvent:token:${this.credentials}`, () => this.fetchToken(req));
    } catch {
      return unavailable('network');
    }
  }

  /**
   * One token request, with the same bounded retries as a read: 429 backs off (Retry-After, capped), 5xx and network failures
   * retry, 401/403 log once and stop. Concurrent callers share this one flight through `singleFlight`.
   */
  private async fetchToken(req: Request | undefined): Promise<CventReadResult<string>> {
    const basic = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    let rateLimitRetries = 0;
    let serverErrorRetries = 0;

    for (;;) {
      let response: Response;
      try {
        response = await fetch(this.tokenUrl, {
          method: 'POST',
          headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: new URLSearchParams({ grant_type: 'client_credentials' }).toString(),
          signal: AbortSignal.timeout(CVENT_REQUEST_TIMEOUT_MS),
        });
      } catch {
        if (serverErrorRetries < CVENT_SERVER_ERROR_MAX_RETRIES) {
          await this.sleep(retryDelay(serverErrorRetries++));
          continue;
        }
        logger.warning(req, 'cvent_token', 'Cvent token request failed after retries', { reason: 'network' });
        return unavailable('network');
      }

      if (response.ok) {
        return this.readToken(response);
      }

      const status = response.status;
      await discard(response);
      if (status === 401 || status === 403) {
        this.logUnauthorizedOnce(req, status, '/token');
        return unavailable('unauthorized');
      }
      if (status === 429) {
        if (rateLimitRetries < CVENT_RATE_LIMIT_MAX_RETRIES) {
          await this.sleep(parseRetryAfter(response.headers.get('retry-after')) ?? retryDelay(rateLimitRetries));
          rateLimitRetries++;
          continue;
        }
        logger.warning(req, 'cvent_token', 'Cvent token rate limit retries exhausted', { status });
        return unavailable('rate_limited');
      }
      if (status >= 500) {
        if (serverErrorRetries < CVENT_SERVER_ERROR_MAX_RETRIES) {
          await this.sleep(retryDelay(serverErrorRetries++));
          continue;
        }
        logger.warning(req, 'cvent_token', 'Cvent token server error retries exhausted', { status });
        return unavailable('server_error');
      }
      logger.warning(req, 'cvent_token', 'Cvent token request returned an unexpected status', { status });
      return unavailable('bad_response');
    }
  }

  private async readToken(response: Response): Promise<CventReadResult<string>> {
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
    this.cachedToken = { token: body['access_token'], expiresAt: this.now() + lifetimeMs };
    return { status: 'ok', data: body['access_token'] };
  }

  private mapOrBad<T>(raw: CventReadResult<CventRawRecord>, map: (value: CventRawRecord) => T | null): CventReadResult<T> {
    if (raw.status === 'unavailable') {
      return raw;
    }
    const mapped = map(raw.data);
    return mapped ? { status: 'ok', data: mapped } : unavailable('bad_response');
  }

  private mapListOrBad<T>(raw: CventReadResult<CventRawRecord[]>, map: (value: CventRawRecord) => T | null): CventReadResult<T[]> {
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

function isRecord(value: unknown): value is CventRawRecord {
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

// ---- Response mapping ----
// Field names follow the live responses recorded in #6525. A mapper that cannot find a required field returns null, which
// surfaces as `bad_response` rather than a guess. Staff fields such as `createdBy` are never read.

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Quotes a value for an OData filter literal: single quotes are doubled, so an apostrophe in an email cannot end the literal. */
function odataQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** Control characters never belong in a filter value. */
function hasControlCharacter(value: string): boolean {
  return [...value].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f);
}

function mapContact(raw: CventRawRecord): CventContact | null {
  const id = str(raw['id']);
  return id
    ? { id, firstName: str(raw['firstName']), lastName: str(raw['lastName']), sourceId: str(raw['sourceId']), lastModified: str(raw['lastModified']) }
    : null;
}

function mapAttendee(raw: CventRawRecord): CventAttendee | null {
  const id = str(raw['id']);
  if (!id) {
    return null;
  }
  const idOf = (value: unknown): string | null => (isRecord(value) ? str(value['id']) : null);
  return {
    id,
    status: str(raw['status']),
    confirmationNumber: str(raw['confirmationNumber']),
    contactId: idOf(raw['contact']),
    admissionItemId: idOf(raw['admissionItem']),
    registrationTypeId: idOf(raw['registrationType']),
  };
}

function mapEvent(raw: CventRawRecord): CventEvent | null {
  const id = str(raw['id']);
  const name = str(raw['title']);
  if (!id || !name) {
    return null;
  }
  return {
    id,
    name,
    code: str(raw['code']),
    startDate: str(raw['start']),
    endDate: str(raw['end']),
    status: str(raw['status']),
    timezone: str(raw['timezone']),
    ...mapVenue(raw),
  };
}

/** Cvent lists venues as an array (or a single object); the first one with a name wins. Every field is optional and read defensively. */
function mapVenue(raw: CventRawRecord): { venueName: string | null; venueCity: string | null } {
  const candidates = Array.isArray(raw['venues']) ? (raw['venues'] as unknown[]) : [raw['venue']];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') {
      continue;
    }
    const venue = candidate as CventRawRecord;
    const name = str(venue['name']);
    if (!name) {
      continue;
    }
    const address = venue['address'] && typeof venue['address'] === 'object' ? (venue['address'] as CventRawRecord) : {};
    return { venueName: name, venueCity: str(venue['city']) ?? str(address['city']) };
  }
  return { venueName: null, venueCity: null };
}

/** The default type has an empty code and name, so only `id` is required; callers skip the all-zero id. */
function mapRegistrationType(raw: CventRawRecord): CventRegistrationType | null {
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

function mapAdmissionItem(raw: CventRawRecord): CventAdmissionItem | null {
  const id = str(raw['id']);
  const name = str(raw['name']);
  return id && name ? { id, name } : null;
}

/** The product a fee row names, or null when it names none. */
function feeRowProductId(raw: CventRawRecord): string | null {
  const product = raw['product'];
  return isRecord(product) ? str(product['id']) : null;
}

/** A row without a readable amount or currency is unmappable: a price must never default to free or to a guessed denomination. */
function mapFeeItem(raw: CventRawRecord): CventFeeItem | null {
  const id = str(raw['id']);
  const name = str(raw['name']);
  const amount = raw['amount'];
  const product = raw['product'];
  const productId = isRecord(product) ? str(product['id']) : null;
  const currency = str(raw['currency']);
  // No currency is invented: a fee without a readable one is unreadable, so its product's price stays unknown.
  if (!id || !name || typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || !productId || !currency) {
    return null;
  }
  return {
    id,
    name,
    amount,
    currency,
    productId,
    active: raw['active'] !== false,
    isDefault: raw['default'] === true,
  };
}

function mapQuestion(raw: CventRawRecord): CventQuestion | null {
  const id = str(raw['id']);
  const text = str(raw['text']);
  const type = str(raw['type']);
  if (!id || !text || !type) {
    return null;
  }
  return { id, code: str(raw['code']), text, type, choices: [] };
}

/** The "Other" choice has no id. */
function mapChoice(raw: CventRawRecord): CventQuestionChoice | null {
  const text = str(raw['text']);
  return text ? { id: str(raw['id']), text } : null;
}
