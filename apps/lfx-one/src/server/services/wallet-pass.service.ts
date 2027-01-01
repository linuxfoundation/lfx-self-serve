// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  WALLET_GOOGLE_API_BASE_URL,
  WALLET_GOOGLE_DEFAULT_ISSUER_ID,
  WALLET_GOOGLE_REQUEST_TIMEOUT_MS,
  WALLET_GOOGLE_SAVE_URL,
  WALLET_GOOGLE_TOKEN_URL,
  WALLET_GOOGLE_WALLET_SCOPE,
  WALLET_PASS_BRANDS,
  WALLET_PASS_DEFAULT_APP_URL,
  WALLET_PASS_DEFAULT_BRAND,
  WALLET_PASS_ENV,
  WALLET_PASS_GOOGLE_LINK_TTL_SECONDS,
  WALLET_PASS_MIN_CONTRAST,
} from '@lfx-one/shared/constants';
import { WalletPassBrand, WalletPassRegistration, WalletPassSigningConfig } from '@lfx-one/shared/interfaces';
import { shareKitContrastRatio } from '@lfx-one/shared/utils/share-kit.utils';
import { Request } from 'express';
import { createHash, createSign } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { PKPass } from 'passkit-generator';

import { MicroserviceError } from '../errors';
import { toLocalIso, zonedParts } from '../utils/wallet-pass-time.util';
import { logger } from './logger.service';

/** Reads signing material by config name. A platform with any required value missing is null (feature degrades to the in-app QR). */
export function readWalletPassSigningConfig(env: NodeJS.ProcessEnv = process.env): WalletPassSigningConfig {
  const read = (name: string): string | undefined => env[name]?.replace(/\\n/g, '\n') || undefined;
  const typeId = read(WALLET_PASS_ENV.appleTypeId);
  const teamId = read(WALLET_PASS_ENV.appleTeamId);
  const wwdr = read(WALLET_PASS_ENV.appleWwdr);
  const signerCert = read(WALLET_PASS_ENV.appleSignerCert);
  const signerKey = read(WALLET_PASS_ENV.appleSignerKey);
  const issuerId = read(WALLET_PASS_ENV.googleIssuerId) ?? WALLET_GOOGLE_DEFAULT_ISSUER_ID;
  const serviceAccount = parseServiceAccountKey(env[WALLET_PASS_ENV.googleServiceAccountKey]);

  return {
    apple:
      typeId && teamId && wwdr && signerCert && signerKey
        ? {
            passTypeIdentifier: typeId,
            teamIdentifier: teamId,
            wwdr,
            signerCert,
            signerKey,
            signerKeyPassphrase: read(WALLET_PASS_ENV.appleSignerKeyPassphrase),
          }
        : null,
    google: serviceAccount ? { issuerId, serviceAccountEmail: serviceAccount.email, privateKey: serviceAccount.privateKey } : null,
  };
}

/** The service-account key JSON, raw or base64. Null when absent or not a usable key; nothing from it is ever logged. */
function parseServiceAccountKey(raw: string | undefined): { email: string; privateKey: string } | null {
  const value = raw?.trim();
  if (!value) {
    return null;
  }
  try {
    const json = value.startsWith('{') ? value : Buffer.from(value, 'base64').toString('utf8');
    const parsed = JSON.parse(json) as { client_email?: unknown; private_key?: unknown };
    return typeof parsed.client_email === 'string' && typeof parsed.private_key === 'string' && parsed.client_email && parsed.private_key
      ? { email: parsed.client_email, privateKey: parsed.private_key }
      : null;
  } catch {
    return null;
  }
}

/**
 * Builds the signed wallet passes. A pass carries the event name, dates, venue, attendee name and ticket name; the QR (barcode) carries the
 * confirmation number and nothing else. No answers, no other PII, no staff fields (#6561 D1).
 */
export class WalletPassService {
  private googleToken: { value: string; expiresAt: number } | null = null;
  /** Class id -> fingerprint of the fields last synced to Google, so a changed event reaches Google within a running process. */
  private readonly syncedGoogleClasses = new Map<string, string>();

  public constructor(
    private readonly getConfig: () => WalletPassSigningConfig = () => readWalletPassSigningConfig(),
    private readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init)
  ) {}

  public isAppleConfigured(): boolean {
    return this.getConfig().apple !== null;
  }

  public isGoogleConfigured(): boolean {
    return this.getConfig().google !== null;
  }

  /** The signed .pkpass bytes, or null when Apple signing is not configured. */
  public buildApplePass(registration: WalletPassRegistration, slug: string): Buffer | null {
    const apple = this.getConfig().apple;
    if (!apple) {
      return null;
    }

    const brand = resolveWalletPassBrand(registration.foundation);
    const [r, g, b] = hexToRgb(brand.backgroundColor);
    const icon = solidPng(r, g, b);
    const logo = solidPng(255, 255, 255, 50);
    const logo2x = solidPng(255, 255, 255, 100);
    const pass = new PKPass(
      { 'icon.png': icon, 'icon@2x.png': icon, 'logo.png': logo, 'logo@2x.png': logo2x },
      { wwdr: apple.wwdr, signerCert: apple.signerCert, signerKey: apple.signerKey, signerKeyPassphrase: apple.signerKeyPassphrase },
      {
        formatVersion: 1,
        passTypeIdentifier: apple.passTypeIdentifier,
        teamIdentifier: apple.teamIdentifier,
        organizationName: brand.issuerName,
        description: `${registration.eventName} · ${registration.ticketName}`,
        logoText: registration.eventShortName ?? registration.eventName,
        serialNumber: passSerial(passEventKey(registration, slug), registration.confirmationNumber),
        backgroundColor: toRgbString(brand.backgroundColor),
        foregroundColor: toRgbString(brand.valueColor),
        labelColor: toRgbString(brand.labelColor),
      }
    );
    pass.type = 'eventTicket';
    pass.headerFields.push({
      key: 'date',
      label: 'DATE',
      value: formatEventDateRange(registration.startDate, registration.endDate, registration.timezone),
      textAlignment: 'PKTextAlignmentRight',
    });
    pass.primaryFields.push({ key: 'attendee', label: 'ATTENDEE', value: registration.attendeeName });
    if (registration.venueCity) {
      pass.secondaryFields.push({ key: 'city', label: 'CITY', value: registration.venueCity });
    }
    pass.secondaryFields.push({ key: 'ticket', label: 'TICKET', value: registration.ticketName, textAlignment: 'PKTextAlignmentRight' });

    const venueText = [registration.venue, registration.venueAddress].filter(Boolean).join(', ');
    const appUrl = (process.env['PCC_BASE_URL'] || WALLET_PASS_DEFAULT_APP_URL).replace(/\/+$/, '');
    if (venueText) {
      pass.backFields.push({ key: 'venue', label: 'VENUE', value: venueText });
    }
    pass.backFields.push(
      {
        key: 'conduct',
        label: 'CODE OF CONDUCT',
        value: brand.codeOfConductUrl,
        attributedValue: `<a href="${brand.codeOfConductUrl}">Read the code of conduct</a>`,
      },
      { key: 'manage', label: 'YOUR REGISTRATION', value: `${appUrl}/events`, attributedValue: `<a href="${appUrl}/events">Manage in LFX</a>` }
    );
    // An absolute instant, so the lock screen surfaces the pass around the start whatever zone the phone is in.
    const relevant = new Date(registration.startDate);
    if (!Number.isNaN(relevant.getTime())) {
      pass.setRelevantDate(relevant);
    }
    pass.setBarcodes({
      format: 'PKBarcodeFormatQR',
      message: registration.confirmationNumber,
      messageEncoding: 'iso-8859-1',
      altText: registration.confirmationNumber,
    });
    return pass.getAsBuffer();
  }

  /**
   * The "Save to Google Wallet" link, or null when Google is not configured. Makes sure the event's EventTicketClass and this attendee's
   * EventTicketObject exist (Google REST API, service account), then signs a skinny JWT that only references the object id, so the link carries
   * neither the attendee name nor the confirmation number. The link expires after an hour. Rejects with a 503 when Google cannot be reached.
   */
  public async buildGoogleSaveUrl(
    req: Request | undefined,
    registration: WalletPassRegistration,
    slug: string,
    now: number = Date.now()
  ): Promise<string | null> {
    const google = this.getConfig().google;
    if (!google) {
      return null;
    }

    const brand = resolveWalletPassBrand(registration.foundation);
    const eventKey = passEventKey(registration, slug);
    const classId = `${google.issuerId}.${createHash('sha256').update(eventKey).digest('hex').slice(0, 24)}`;
    const objectId = `${google.issuerId}.${passSerial(eventKey, registration.confirmationNumber)}`;

    try {
      const token = await this.getGoogleAccessToken(google, now);
      await this.ensureGoogleClass(token, classId, registration, brand).catch((error: unknown) => {
        if (!(error instanceof GoogleWalletError && error.status === 400 && registration.look?.coverUrl)) {
          throw error;
        }
        logger.warning(req, 'wallet_pass_google', 'Google Wallet refused the event banner', { status: error.status });
        return this.ensureGoogleClass(token, classId, { ...registration, look: undefined }, brand);
      });
      await this.ensureGoogleObject(token, objectId, classId, registration);
    } catch (error) {
      // The status only: never a response body, a token or the pass contents.
      logger.warning(req, 'wallet_pass_google', 'Google Wallet request failed', { reason: error instanceof GoogleWalletError ? error.status : 'network' });
      throw new MicroserviceError('Google Wallet is unavailable', 503, 'WALLET_PASS_GOOGLE_UNAVAILABLE', {
        operation: 'wallet_pass_google',
        service: 'google_wallet',
        clientMessage: 'Google Wallet is temporarily unavailable. Please try again later.',
      });
    }

    const claims = {
      iss: google.serviceAccountEmail,
      aud: 'google',
      typ: 'savetowallet',
      iat: Math.floor(now / 1000),
      exp: Math.floor(now / 1000) + WALLET_PASS_GOOGLE_LINK_TTL_SECONDS,
      origins: [],
      payload: { eventTicketObjects: [{ id: objectId }] },
    };
    return `${WALLET_GOOGLE_SAVE_URL}${signJwtRs256(claims, google.privateKey)}`;
  }

  /** OAuth2 access token for the Wallet API: a service-account JWT assertion exchanged at Google's token endpoint, cached until just before it expires. */
  private async getGoogleAccessToken(google: NonNullable<WalletPassSigningConfig['google']>, now: number): Promise<string> {
    if (this.googleToken && this.googleToken.expiresAt > now + 60_000) {
      return this.googleToken.value;
    }

    const assertion = signJwtRs256(
      {
        iss: google.serviceAccountEmail,
        scope: WALLET_GOOGLE_WALLET_SCOPE,
        aud: WALLET_GOOGLE_TOKEN_URL,
        iat: Math.floor(now / 1000),
        exp: Math.floor(now / 1000) + 3600,
      },
      google.privateKey
    );
    const response = await this.fetchImpl(WALLET_GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      signal: AbortSignal.timeout(WALLET_GOOGLE_REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new GoogleWalletError(response.status);
    }
    const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof body.access_token !== 'string') {
      throw new GoogleWalletError(response.status);
    }
    this.googleToken = { value: body.access_token, expiresAt: now + (typeof body.expires_in === 'number' ? body.expires_in : 3600) * 1000 };
    return body.access_token;
  }

  /**
   * One EventTicketClass per event. Created on the first pass for the event; when it already exists, the fields this service owns (issuer
   * name, event name, dates with offset, venue, logo, banner, colour, links) are compared and the class is PATCHed when they differ, so a class
   * created before a branding, time-zone or Cvent change does not keep the old values. Passes already saved change with it.
   *
   * A pass built without the event's look (its public page could not be read) leaves a stored banner and colour as they are. A banner
   * Google refuses is left off, so that it does not stop the passes of the whole event.
   */
  private async ensureGoogleClass(token: string, classId: string, registration: WalletPassRegistration, brand: WalletPassBrand): Promise<void> {
    const owned = this.googleClassFields(registration, brand);
    // The look is part of the key: the same fields can ask for different things of a stored class (a banner to keep, or to take off).
    const fingerprint = JSON.stringify([owned, registration.look ?? null]);
    if (this.syncedGoogleClasses.get(classId) === fingerprint) {
      return;
    }

    const existing = await this.googleRequest(token, 'GET', `eventTicketClass/${encodeURIComponent(classId)}`);
    if (existing.status === 404) {
      const created = await this.googleRequest(token, 'POST', 'eventTicketClass', { id: classId, reviewStatus: 'UNDER_REVIEW', ...owned });
      // 409: another request created it between our read and write.
      if (created.status === 409) {
        // The other request may have had another look: not recorded, so the next pass compares.
        return;
      }
      if (!created.ok) {
        throw new GoogleWalletError(created.status);
      }
    } else if (!existing.ok) {
      throw new GoogleWalletError(existing.status);
    } else {
      const stored = await readJsonBody(existing);
      const { look } = registration;
      // Not known: what is stored stays. Known to have neither: a stored banner may only not have been read yet, so its colour stays with it.
      const keepColor = look ? !look.coverUrl && !look.color && hasValue(stored, 'heroImage') : hasValue(stored, 'hexBackgroundColor');
      const wanted = keepColor ? Object.fromEntries(Object.entries(owned).filter(([field]) => field !== 'hexBackgroundColor')) : owned;
      // An owned field that is absent from the new data but still on the stored class (a venue or dates that became empty) is cleared with an
      // explicit null: a PATCH that merely omits it leaves the old value in place.
      const cleared: Record<string, null> = Object.fromEntries(
        GOOGLE_CLEARABLE_CLASS_FIELDS.filter((field) => !(field in owned) && hasValue(stored, field)).map((field) => [field, null])
      );
      // An event with a colour and no banner has been read from the website: its old banner is gone.
      if (look?.color && !look.coverUrl && hasValue(stored, 'heroImage')) {
        cleared['heroImage'] = null;
      }
      if (!isSubset(wanted, stored) || Object.keys(cleared).length > 0) {
        // Google asks that a change to an approved class is sent for review again, which it does itself.
        const patched = await this.googleRequest(token, 'PATCH', `eventTicketClass/${encodeURIComponent(classId)}`, {
          ...wanted,
          ...cleared,
          reviewStatus: 'UNDER_REVIEW',
        });
        if (!patched.ok) {
          throw new GoogleWalletError(patched.status);
        }
      }
    }
    // Recorded as synced only here, after the create or PATCH succeeded: a failure throws above, so the next pass retries it.
    this.syncedGoogleClasses.set(classId, fingerprint);
  }

  /** The class fields this service owns, in the shape Google stores them. */
  private googleClassFields(registration: WalletPassRegistration, brand: WalletPassBrand): Record<string, unknown> {
    const appUrl = (process.env['PCC_BASE_URL'] || WALLET_PASS_DEFAULT_APP_URL).replace(/\/+$/, '');
    const text = (value: string) => ({ defaultValue: { language: 'en-US', value } });
    const venueAddress = [registration.venueAddress, registration.venueCity].filter(Boolean).join(', ');
    return {
      issuerName: brand.issuerName,
      eventName: text(registration.eventName),
      ...(registration.venue ? { venue: { name: text(registration.venue), ...(venueAddress ? { address: text(venueAddress) } : {}) } } : {}),
      ...(registration.startDate
        ? { dateTime: { start: toLocalIso(registration.startDate, registration.timezone), end: toLocalIso(registration.endDate, registration.timezone) } }
        : {}),
      logo: { sourceUri: { uri: brand.logoUrl }, contentDescription: text(brand.issuerName) },
      ...(registration.look?.coverUrl
        ? { heroImage: { sourceUri: { uri: registration.look.coverUrl }, contentDescription: text(registration.eventName) } }
        : {}),
      hexBackgroundColor: passColor(brand, registration.look?.color),
      linksModuleData: {
        uris: [
          { uri: brand.codeOfConductUrl, description: 'Code of conduct' },
          { uri: `${appUrl}/events`, description: 'Manage in LFX' },
        ],
      },
    };
  }

  /** One object per attendee under the event's class. An existing object (409) is the same attendee's pass: reused, and PATCHed if its fields drifted. */
  private async ensureGoogleObject(token: string, objectId: string, classId: string, registration: WalletPassRegistration): Promise<void> {
    const owned = {
      ticketHolderName: registration.attendeeName,
      ticketType: { defaultValue: { language: 'en-US', value: registration.ticketName } },
      barcode: { type: 'QR_CODE', value: registration.confirmationNumber, alternateText: registration.confirmationNumber },
    };
    const created = await this.googleRequest(token, 'POST', 'eventTicketObject', { id: objectId, classId, state: 'ACTIVE', ...owned });
    if (created.ok) {
      return;
    }
    if (created.status !== 409) {
      throw new GoogleWalletError(created.status);
    }
    const existing = await this.googleRequest(token, 'GET', `eventTicketObject/${encodeURIComponent(objectId)}`);
    if (!existing.ok) {
      throw new GoogleWalletError(existing.status);
    }
    if (!isSubset(owned, await readJsonBody(existing))) {
      const patched = await this.googleRequest(token, 'PATCH', `eventTicketObject/${encodeURIComponent(objectId)}`, owned);
      if (!patched.ok) {
        throw new GoogleWalletError(patched.status);
      }
    }
  }

  private googleRequest(token: string, method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<Response> {
    return this.fetchImpl(`${WALLET_GOOGLE_API_BASE_URL}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(WALLET_GOOGLE_REQUEST_TIMEOUT_MS),
    });
  }
}

/**
 * Class fields that are optional in the data this service owns, so a source that stops providing them must clear them at Google. The banner
 * is cleared apart from these, only when the event's look is known.
 */
const GOOGLE_CLEARABLE_CLASS_FIELDS = ['venue', 'dateTime'] as const;

/** True when `body` is an object holding a non-null value under `field`. */
function hasValue(body: unknown, field: string): boolean {
  return !!body && typeof body === 'object' && (body as Record<string, unknown>)[field] != null;
}

/** True when every field in `wanted` is present with the same value in `actual` (extra fields Google adds are ignored). */
function isSubset(wanted: unknown, actual: unknown): boolean {
  if (Array.isArray(wanted)) {
    return Array.isArray(actual) && actual.length === wanted.length && wanted.every((item, index) => isSubset(item, actual[index]));
  }
  if (wanted && typeof wanted === 'object') {
    return !!actual && typeof actual === 'object' && Object.entries(wanted).every(([key, value]) => isSubset(value, (actual as Record<string, unknown>)[key]));
  }
  return wanted === actual;
}

/** The JSON body of a Google response, or null when it is not JSON (treated as "differs", so the PATCH repairs it). Never logged. */
async function readJsonBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** A failed Google call: the HTTP status and nothing else, so nothing from a response body can reach a log or an error. */
class GoogleWalletError extends Error {
  public constructor(public readonly status: number) {
    super(`Google Wallet request failed with status ${status}`);
  }
}

/** The brand for a foundation slug, or the default (AAIF) brand when the foundation is unknown or not given. */
export function resolveWalletPassBrand(foundation?: string): WalletPassBrand {
  return (foundation && WALLET_PASS_BRANDS[foundation.toLowerCase()]) || WALLET_PASS_DEFAULT_BRAND;
}

/** The event's colour when the pass text meets AA on it, else the brand's. */
function passColor(brand: WalletPassBrand, color: string | undefined): string {
  const readable = !!color && [brand.labelColor, brand.valueColor].every((text) => shareKitContrastRatio(text, color) >= WALLET_PASS_MIN_CONTRAST);
  return readable ? color : brand.backgroundColor;
}

/** "Apr 28\u201329, 2027", "Apr 30 \u2013 May 2, 2027", "Dec 30, 2027 \u2013 Jan 2, 2028" or a single day, as calendar days in `timeZone` (UTC when none). */
export function formatEventDateRange(startIso: string, endIso: string, timeZone: string = 'UTC'): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return '';
  }
  const month = (d: Date) => d.toLocaleString('en-US', { month: 'short', timeZone });
  const { year: sy, month: sm, day: sd } = zonedParts(start, timeZone);
  const { year: ey, month: em, day: ed } = zonedParts(end, timeZone);
  if (sy === ey && sm === em && sd === ed) {
    return `${month(start)} ${sd}, ${sy}`;
  }
  if (sy === ey && sm === em) {
    return `${month(start)} ${sd}\u2013${ed}, ${sy}`;
  }
  if (sy === ey) {
    return `${month(start)} ${sd} \u2013 ${month(end)} ${ed}, ${sy}`;
  }
  return `${month(start)} ${sd}, ${sy} \u2013 ${month(end)} ${ed}, ${ey}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}

function toRgbString(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgb(${r}, ${g}, ${b})`;
}

/** Stable, opaque pass serial: derived from the event and confirmation, so the number itself never appears in it. */
/** What identifies the event in pass ids: the event_uid the registration was read for, else the slug (sources that have no event_uid). */
function passEventKey(registration: WalletPassRegistration, slug: string): string {
  return registration.eventUid ?? slug;
}

function passSerial(eventKey: string, confirmationNumber: string): string {
  return createHash('sha256').update(`${eventKey}:${confirmationNumber}`).digest('hex').slice(0, 32);
}

function signJwtRs256(claims: Record<string, unknown>, privateKeyPem: string): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
  const signingInput = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}`;
  const signature = createSign('RSA-SHA256').update(signingInput).sign(privateKeyPem).toString('base64url');
  return `${signingInput}.${signature}`;
}

/** A solid-colour square PNG, a placeholder until the pass artwork (PassFront design export) lands. */
function solidPng(r: number, g: number, b: number, size = 58): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
