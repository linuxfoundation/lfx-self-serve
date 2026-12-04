// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { WALLET_PASS_ENV, WALLET_PASS_GOOGLE_LINK_TTL_SECONDS, WALLET_PASS_ORGANIZATION_NAME } from '@lfx-one/shared/constants';
import { WalletPassRegistration, WalletPassSigningConfig } from '@lfx-one/shared/interfaces';
import { createHash, createSign } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { PKPass } from 'passkit-generator';

const GOOGLE_SAVE_URL = 'https://pay.google.com/gp/v/save/';
const PASS_BACKGROUND = 'rgb(0, 20, 137)';
const PASS_FOREGROUND = 'rgb(255, 255, 255)';

/** Reads signing material by config name. A platform with any required value missing is null (feature degrades to the in-app QR). */
export function readWalletPassSigningConfig(env: NodeJS.ProcessEnv = process.env): WalletPassSigningConfig {
  const read = (name: string): string | undefined => env[name]?.replace(/\\n/g, '\n') || undefined;
  const typeId = read(WALLET_PASS_ENV.appleTypeId);
  const teamId = read(WALLET_PASS_ENV.appleTeamId);
  const wwdr = read(WALLET_PASS_ENV.appleWwdr);
  const signerCert = read(WALLET_PASS_ENV.appleSignerCert);
  const signerKey = read(WALLET_PASS_ENV.appleSignerKey);
  const issuerId = read(WALLET_PASS_ENV.googleIssuerId);
  const serviceAccountEmail = read(WALLET_PASS_ENV.googleServiceAccountEmail);
  const privateKey = read(WALLET_PASS_ENV.googlePrivateKey);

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
    google: issuerId && serviceAccountEmail && privateKey ? { issuerId, serviceAccountEmail, privateKey } : null,
  };
}

/**
 * Builds the signed wallet passes. A pass carries the event name, dates, venue, attendee name and ticket name; the QR (barcode) carries the
 * confirmation number and nothing else. No answers, no other PII, no staff fields (#6561 D1).
 */
export class WalletPassService {
  public constructor(private readonly getConfig: () => WalletPassSigningConfig = () => readWalletPassSigningConfig()) {}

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

    const icon = solidPng(0, 20, 137);
    const pass = new PKPass(
      { 'icon.png': icon, 'icon@2x.png': icon },
      { wwdr: apple.wwdr, signerCert: apple.signerCert, signerKey: apple.signerKey, signerKeyPassphrase: apple.signerKeyPassphrase },
      {
        formatVersion: 1,
        passTypeIdentifier: apple.passTypeIdentifier,
        teamIdentifier: apple.teamIdentifier,
        organizationName: WALLET_PASS_ORGANIZATION_NAME,
        description: 'Event ticket',
        serialNumber: passSerial(slug, registration.confirmationNumber),
        backgroundColor: PASS_BACKGROUND,
        foregroundColor: PASS_FOREGROUND,
        labelColor: PASS_FOREGROUND,
      }
    );
    pass.type = 'eventTicket';
    pass.primaryFields.push({ key: 'event', label: 'EVENT', value: registration.eventName });
    pass.secondaryFields.push(
      { key: 'attendee', label: 'ATTENDEE', value: registration.attendeeName },
      { key: 'ticket', label: 'TICKET', value: registration.ticketName }
    );
    pass.auxiliaryFields.push(
      { key: 'starts', label: 'STARTS', value: registration.startDate, dateStyle: 'PKDateStyleMedium' },
      { key: 'ends', label: 'ENDS', value: registration.endDate, dateStyle: 'PKDateStyleMedium' }
    );
    pass.backFields.push({ key: 'venue', label: 'Venue', value: registration.venue });
    pass.setBarcodes({ format: 'PKBarcodeFormatQR', message: registration.confirmationNumber, messageEncoding: 'iso-8859-1' });
    return pass.getAsBuffer();
  }

  /** The "Save to Google Wallet" link, or null when Google signing is not configured. */
  public buildGoogleSaveUrl(registration: WalletPassRegistration, slug: string, now: number = Date.now()): string | null {
    const google = this.getConfig().google;
    if (!google) {
      return null;
    }

    const suffix = passSerial(slug, registration.confirmationNumber);
    const classId = `${google.issuerId}.${createHash('sha256').update(slug).digest('hex').slice(0, 24)}`;
    const claims = {
      iss: google.serviceAccountEmail,
      aud: 'google',
      typ: 'savetowallet',
      iat: Math.floor(now / 1000),
      exp: Math.floor(now / 1000) + WALLET_PASS_GOOGLE_LINK_TTL_SECONDS,
      origins: [],
      payload: {
        eventTicketClasses: [
          {
            id: classId,
            issuerName: WALLET_PASS_ORGANIZATION_NAME,
            reviewStatus: 'UNDER_REVIEW',
            eventName: { defaultValue: { language: 'en-US', value: registration.eventName } },
            venue: { name: { defaultValue: { language: 'en-US', value: registration.venue } } },
            dateTime: { start: registration.startDate, end: registration.endDate },
          },
        ],
        eventTicketObjects: [
          {
            id: `${google.issuerId}.${suffix}`,
            classId,
            state: 'ACTIVE',
            ticketHolderName: registration.attendeeName,
            ticketType: { defaultValue: { language: 'en-US', value: registration.ticketName } },
            barcode: { type: 'QR_CODE', value: registration.confirmationNumber },
          },
        ],
      },
    };

    return `${GOOGLE_SAVE_URL}${signJwtRs256(claims, google.privateKey)}`;
  }
}

/** Stable, opaque pass serial: derived from the event and confirmation, so the number itself never appears in it. */
function passSerial(slug: string, confirmationNumber: string): string {
  return createHash('sha256').update(`${slug}:${confirmationNumber}`).digest('hex').slice(0, 32);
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
