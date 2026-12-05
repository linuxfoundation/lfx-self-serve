// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { WalletPassRegistration, WalletPassSigningConfig } from '@lfx-one/shared/interfaces';
import JSZip from 'jszip';
import forge from 'node-forge';
import { createPublicKey, createVerify, generateKeyPairSync } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

import { formatEventDateRange, readWalletPassSigningConfig, resolveWalletPassBrand, WalletPassService } from './wallet-pass.service';

const registration: WalletPassRegistration = {
  confirmationNumber: 'CONF-12345',
  attendeeName: 'Jane Doe',
  ticketName: 'General Admission',
  status: 'Accepted',
  eventName: 'Test Summit 2027',
  startDate: '2027-03-01T09:00:00.000Z',
  endDate: '2027-03-03T17:00:00.000Z',
  venue: 'Test Hall, Test City',
};

/** A throwaway self-signed certificate and key, for unit tests only. */
function throwawayCertificate(): { cert: string; key: string } {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const subject = [{ name: 'commonName', value: 'wallet-pass-unit-test' }];
  cert.setSubject(subject);
  cert.setIssuer(subject);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { cert: forge.pki.certificateToPem(cert), key: forge.pki.privateKeyToPem(keys.privateKey) };
}

describe('WalletPassService', () => {
  let config: WalletPassSigningConfig;
  let googlePublicKey: string;

  beforeAll(() => {
    const { cert, key } = throwawayCertificate();
    const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
    googlePublicKey = google.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    config = {
      apple: { passTypeIdentifier: 'pass.test.example', teamIdentifier: 'TESTTEAM01', wwdr: cert, signerCert: cert, signerKey: key },
      google: {
        issuerId: '3388000000000000001',
        serviceAccountEmail: 'wallet@test.iam.example',
        privateKey: google.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      },
    };
  }, 30000);

  describe('Apple pass', () => {
    const detailed: WalletPassRegistration = {
      ...registration,
      eventShortName: 'Test Summit',
      venueCity: 'Test City',
      venueAddress: '1 Test Street',
      startDate: '2027-04-28T09:00:00.000Z',
      endDate: '2027-04-29T17:00:00.000Z',
    };

    async function readPass(reg: WalletPassRegistration) {
      const buffer = new WalletPassService(() => config).buildApplePass(reg, 'test-summit');
      expect(buffer).not.toBeNull();
      const zip = await JSZip.loadAsync(buffer as Buffer);
      const pass = JSON.parse(await (zip.file('pass.json') as JSZip.JSZipObject).async('string'));
      return { zip, pass };
    }

    it('builds a signed .pkpass laid out as the design: date header, attendee, city and ticket, QR = confirmation number only', async () => {
      const { zip, pass } = await readPass(detailed);
      expect(Object.keys(zip.files).sort()).toEqual(['icon.png', 'icon@2x.png', 'logo.png', 'logo@2x.png', 'manifest.json', 'pass.json', 'signature']);

      const values = (fields: { value: string }[]) => fields.map((f) => f.value);
      expect(pass.logoText).toBe('Test Summit');
      expect(pass.organizationName).toBe('Agentic AI Foundation');
      expect(values(pass.eventTicket.headerFields)).toEqual(['Apr 28\u201329, 2027']);
      expect(values(pass.eventTicket.primaryFields)).toEqual([detailed.attendeeName]);
      expect(values(pass.eventTicket.secondaryFields)).toEqual(['Test City', detailed.ticketName]);
      expect(pass.eventTicket.auxiliaryFields ?? []).toEqual([]);
      expect(pass.description).toBe(`${detailed.eventName} \u00b7 ${detailed.ticketName}`);
      expect(pass.barcodes).toEqual([
        { format: 'PKBarcodeFormatQR', message: detailed.confirmationNumber, messageEncoding: 'iso-8859-1', altText: detailed.confirmationNumber },
      ]);
      expect(pass.serialNumber).not.toContain(detailed.confirmationNumber);
    });

    it('uses the AAIF brand colors by default and a foundation brand when one is configured', async () => {
      const { pass } = await readPass(detailed);
      expect(pass).toMatchObject({ backgroundColor: 'rgb(29, 58, 137)', labelColor: 'rgb(188, 199, 229)', foregroundColor: 'rgb(255, 255, 255)' });
      expect(resolveWalletPassBrand('some-unknown-foundation')).toBe(resolveWalletPassBrand(undefined));
    });

    it('puts venue, code of conduct and a Manage in LFX link on the back', async () => {
      const { pass } = await readPass(detailed);
      const back = Object.fromEntries(pass.eventTicket.backFields.map((f: { key: string; value: string; attributedValue?: string }) => [f.key, f]));
      expect(back['venue'].value).toBe('Test Hall, Test City, 1 Test Street');
      expect(back['conduct'].attributedValue).toContain('href="https://events.linuxfoundation.org/about/code-of-conduct/"');
      expect(back['manage'].attributedValue).toContain('Manage in LFX');
    });

    it('leaves out city when the source has none, and never carries the confirmation number outside the QR', async () => {
      const { pass } = await readPass(registration);
      expect(pass.eventTicket.secondaryFields.map((f: { label: string }) => f.label)).toEqual(['TICKET']);
      const withoutAlt = JSON.stringify({ ...pass, barcodes: undefined });
      expect(withoutAlt).not.toContain(registration.confirmationNumber);
    });

    it('lists every manifest entry with a hash', async () => {
      const { zip } = await readPass(detailed);
      const manifest = JSON.parse(await (zip.file('manifest.json') as JSZip.JSZipObject).async('string'));
      expect(Object.keys(manifest).sort()).toEqual(['icon.png', 'icon@2x.png', 'logo.png', 'logo@2x.png', 'pass.json']);
    });

    it('returns null when Apple signing is not configured', () => {
      const service = new WalletPassService(() => ({ ...config, apple: null }));
      expect(service.isAppleConfigured()).toBe(false);
      expect(service.buildApplePass(registration, 'test-summit')).toBeNull();
    });
  });

  describe('Google Wallet link', () => {
    it('builds a Save to Google Wallet link with a verifiable RS256 JWT carrying the right claims', () => {
      const url = new WalletPassService(() => config).buildGoogleSaveUrl(registration, 'test-summit', Date.UTC(2026, 11, 4)) as string;
      expect(url.startsWith('https://pay.google.com/gp/v/save/')).toBe(true);

      const jwt = url.slice('https://pay.google.com/gp/v/save/'.length);
      const [header, payload, signature] = jwt.split('.');
      const verifier = createVerify('RSA-SHA256').update(`${header}.${payload}`);
      expect(verifier.verify(createPublicKey(googlePublicKey), Buffer.from(signature, 'base64url'))).toBe(true);
      expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' });

      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
      expect(claims).toMatchObject({ iss: 'wallet@test.iam.example', aud: 'google', typ: 'savetowallet' });
      expect(claims.exp - claims.iat).toBe(60 * 60);

      const ticket = claims.payload.eventTicketObjects[0];
      expect(ticket.barcode).toEqual({ type: 'QR_CODE', value: registration.confirmationNumber });
      expect(ticket.ticketHolderName).toBe(registration.attendeeName);
      expect(ticket.id).not.toContain(registration.confirmationNumber);
      expect(ticket.classId).toBe(claims.payload.eventTicketClasses[0].id);
      expect(claims.payload.eventTicketClasses[0].eventName.defaultValue.value).toBe(registration.eventName);
    });

    it('returns null when Google signing is not configured', () => {
      const service = new WalletPassService(() => ({ ...config, google: null }));
      expect(service.isGoogleConfigured()).toBe(false);
      expect(service.buildGoogleSaveUrl(registration, 'test-summit')).toBeNull();
    });
  });

  describe('formatEventDateRange', () => {
  it.each([
    ['2027-04-28T09:00:00Z', '2027-04-29T17:00:00Z', 'Apr 28\u201329, 2027'],
    ['2027-04-28T09:00:00Z', '2027-04-28T17:00:00Z', 'Apr 28, 2027'],
    ['2027-04-30T09:00:00Z', '2027-05-02T17:00:00Z', 'Apr 30 \u2013 May 2, 2027'],
    ['2027-12-30T09:00:00Z', '2028-01-02T17:00:00Z', 'Dec 30, 2027 \u2013 Jan 2, 2028'],
    ['not a date', '2027-04-28T09:00:00Z', ''],
  ])('%s to %s is "%s"', (start, end, expected) => {
    expect(formatEventDateRange(start, end)).toBe(expected);
  });
});

describe('readWalletPassSigningConfig', () => {
    it('is empty for both platforms when nothing is configured', () => {
      expect(readWalletPassSigningConfig({})).toEqual({ apple: null, google: null });
    });

    it('reads values by config name and restores escaped newlines in PEM values', () => {
      const result = readWalletPassSigningConfig({
        WALLET_GOOGLE_ISSUER_ID: 'issuer',
        WALLET_GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sa@example.test',
        WALLET_GOOGLE_PRIVATE_KEY: 'line1\\nline2',
      });
      expect(result.google).toEqual({ issuerId: 'issuer', serviceAccountEmail: 'sa@example.test', privateKey: 'line1\nline2' });
      expect(result.apple).toBeNull();
    });
  });
});
