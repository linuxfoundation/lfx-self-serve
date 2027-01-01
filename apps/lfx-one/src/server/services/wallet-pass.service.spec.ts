// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { WalletPassRegistration, WalletPassSigningConfig } from '@lfx-one/shared/interfaces';
import JSZip from 'jszip';
import forge from 'node-forge';
import { createPublicKey, createVerify, generateKeyPairSync } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';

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

// The pass images, 1x and 2x (the 2x suffix is built, not spelled out, so the fixture-email guard does not read a filename as an address).
const RETINA = '@2x';
const PASS_IMAGES = ['icon', 'logo'].flatMap((name) => [`${name}.png`, `${name}${RETINA}.png`]);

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
      expect(Object.keys(zip.files).sort()).toEqual([...PASS_IMAGES, 'manifest.json', 'pass.json', 'signature'].sort());

      const values = (fields: { value: string }[]) => fields.map((f) => f.value);
      expect(pass.logoText).toBe('Test Summit');
      expect(pass.organizationName).toBe('The Linux Foundation');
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

    it('shows the date as calendar days in the event time zone and sets the relevant date to the start instant', async () => {
      // 02:00 UTC on the 29th is still the evening of the 28th in Pacific time.
      const local = { ...detailed, startDate: '2027-04-28T16:00:00.000Z', endDate: '2027-04-29T02:00:00.000Z', timezone: 'America/Los_Angeles' };
      const { pass } = await readPass(local);
      expect(pass.eventTicket.headerFields[0].value).toBe('Apr 28, 2027');
      expect(Date.parse(pass.relevantDate)).toBe(Date.parse(local.startDate));

      const { pass: utcPass } = await readPass({ ...local, timezone: undefined });
      expect(utcPass.eventTicket.headerFields[0].value).toBe('Apr 28\u201329, 2027');
    });

    it('falls back to a generic Linux Foundation brand, never AAIF, when there is no foundation or no palette for it', async () => {
      const { pass } = await readPass({ ...detailed, foundation: undefined });
      expect(pass).toMatchObject({
        organizationName: 'The Linux Foundation',
        backgroundColor: 'rgb(0, 55, 120)',
        labelColor: 'rgb(179, 199, 224)',
        foregroundColor: 'rgb(255, 255, 255)',
      });
      const { pass: unknown } = await readPass({ ...detailed, foundation: 'no-such-foundation' });
      expect(unknown.organizationName).toBe('The Linux Foundation');
      expect(JSON.stringify(unknown)).not.toMatch(/agentic|aaif/i);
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

    it('leaves the venue out of the back when the source returns none', async () => {
      const { pass } = await readPass({ ...detailed, venue: '', venueAddress: undefined });
      expect(pass.eventTicket.backFields.map((f: { key: string }) => f.key)).toEqual(['conduct', 'manage']);
    });

    it('serial numbers follow the event_uid, not the request slug, and fall back to the slug when there is none', async () => {
      const serial = async (reg: WalletPassRegistration, slug: string) => {
        const buffer = new WalletPassService(() => config).buildApplePass(reg, slug) as Buffer;
        return JSON.parse(await (await JSZip.loadAsync(buffer)).file('pass.json')!.async('string')).serialNumber;
      };
      const a = await serial({ ...detailed, eventUid: 'lfEventA00000000000' }, 'sczbp3');
      expect(await serial({ ...detailed, eventUid: 'lfEventB00000000000' }, 'sczbp3')).not.toBe(a);
      expect(await serial({ ...detailed, eventUid: 'lfEventA00000000000' }, 'other-slug')).toBe(a);
      expect(await serial(detailed, 'sczbp3')).not.toBe(a);
    });

    it('lists every manifest entry with a hash', async () => {
      const { zip } = await readPass(detailed);
      const manifest = JSON.parse(await (zip.file('manifest.json') as JSZip.JSZipObject).async('string'));
      expect(Object.keys(manifest).sort()).toEqual([...PASS_IMAGES, 'pass.json'].sort());
    });

    it('returns null when Apple signing is not configured', () => {
      const service = new WalletPassService(() => ({ ...config, apple: null }));
      expect(service.isAppleConfigured()).toBe(false);
      expect(service.buildApplePass(registration, 'test-summit')).toBeNull();
    });
  });

  describe('Google Wallet link', () => {
    const NOW = Date.UTC(2026, 11, 4);
    const detailed: WalletPassRegistration = { ...registration, venueCity: 'Test City', venueAddress: '1 Test Street', foundation: 'unknown' };

    interface Call {
      method: string;
      url: string;
      body: Record<string, unknown> | null;
      form: URLSearchParams | null;
    }

    /** A fake Google: token endpoint, plus class and object stores keyed by id (a store entry holds the body Google would return). */
    function fakeGoogle(
      options: {
        knownClasses?: string[];
        storedClasses?: Record<string, unknown>;
        storedObjects?: Record<string, unknown>;
        failOn?: string;
        objectExists?: boolean;
      } = {}
    ) {
      const calls: Call[] = [];
      const classes = new Map<string, unknown>([
        ...(options.knownClasses ?? []).map((id): [string, unknown] => [id, {}]),
        ...Object.entries(options.storedClasses ?? {}),
      ]);
      const objects = new Map<string, unknown>(Object.entries(options.storedObjects ?? {}));
      const idOf = (url: string, marker: string) => decodeURIComponent(url.split(marker)[1]);
      const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        const raw = init?.body;
        calls.push({
          method,
          url,
          body: typeof raw === 'string' ? JSON.parse(raw) : null,
          form: raw instanceof URLSearchParams ? raw : null,
        });
        if (options.failOn && url.includes(options.failOn)) return new Response('upstream detail that must never be logged', { status: 500 });
        if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'test-access-token', expires_in: 3600 });
        if (method === 'GET' && url.includes('/eventTicketClass/')) {
          const stored = classes.get(idOf(url, '/eventTicketClass/'));
          return stored === undefined ? new Response('{}', { status: 404 }) : Response.json(stored);
        }
        if (method === 'PATCH' && url.includes('/eventTicketClass/')) {
          // Merge-patch semantics: a null clears the field, an omitted one leaves it alone.
          const merged = { ...(classes.get(idOf(url, '/eventTicketClass/')) as Record<string, unknown>), ...JSON.parse(raw as string) };
          for (const key of Object.keys(merged)) if (merged[key] === null) delete merged[key];
          classes.set(idOf(url, '/eventTicketClass/'), merged);
          return new Response('{}', { status: 200 });
        }
        if (method === 'POST' && url.endsWith('/eventTicketClass')) {
          const body = JSON.parse(raw as string) as { id: string };
          classes.set(body.id, body);
          return new Response('{}', { status: 200 });
        }
        if (method === 'GET' && url.includes('/eventTicketObject/')) {
          const stored = objects.get(idOf(url, '/eventTicketObject/'));
          return stored === undefined ? new Response('{}', { status: 404 }) : Response.json(stored);
        }
        if (method === 'PATCH' && url.includes('/eventTicketObject/')) return new Response('{}', { status: 200 });
        if (method === 'POST' && url.endsWith('/eventTicketObject')) return new Response('{}', { status: options.objectExists ? 409 : 200 });
        return new Response('{}', { status: 400 });
      });
      return { calls, fetchImpl: fetchImpl as unknown as typeof fetch };
    }

    const decodeJwt = (jwt: string) => {
      const [header, payload, signature] = jwt.split('.');
      return { header, payload, signature, claims: JSON.parse(Buffer.from(payload, 'base64url').toString()) };
    };

    it("keys the class and object on the event_uid the registration was read for, not on the request slug, so one event can never rewrite another's class", async () => {
      const classIdFor = async (eventUid: string | undefined, slug: string) => {
        const google = fakeGoogle();
        await new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(undefined, { ...detailed, eventUid }, slug, NOW);
        const classCall = google.calls.find((c) => c.method === 'POST' && c.url.endsWith('/eventTicketClass')) as Call;
        const objectCall = google.calls.find((c) => c.method === 'POST' && c.url.endsWith('/eventTicketObject')) as Call;
        return { classId: classCall.body?.['id'], objectId: objectCall.body?.['id'] };
      };
      const eventA = await classIdFor('lfEventA00000000000', 'sczbp3');
      // Another event reached through the same slug (a client-picked slug, or two Cvent links sharing one) gets its own class and object.
      expect((await classIdFor('lfEventB00000000000', 'sczbp3')).classId).not.toBe(eventA.classId);
      expect((await classIdFor('lfEventB00000000000', 'sczbp3')).objectId).not.toBe(eventA.objectId);
      // The same event under a different slug is the same class.
      expect((await classIdFor('lfEventA00000000000', 'other-slug')).classId).toBe(eventA.classId);
      // A source with no event_uid still keys on the slug.
      expect((await classIdFor(undefined, 'sczbp3')).classId).not.toBe(eventA.classId);
    });

    it('creates the event class and the attendee object, then returns a skinny JWT that only references the object id', async () => {
      const google = fakeGoogle();
      const url = (await new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW)) as string;
      expect(url.startsWith('https://pay.google.com/gp/v/save/')).toBe(true);

      const { header, payload, signature, claims } = decodeJwt(url.slice('https://pay.google.com/gp/v/save/'.length));
      expect(createVerify('RSA-SHA256').update(`${header}.${payload}`).verify(createPublicKey(googlePublicKey), Buffer.from(signature, 'base64url'))).toBe(
        true
      );
      expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' });
      expect(claims).toMatchObject({ iss: 'wallet@test.iam.example', aud: 'google', typ: 'savetowallet' });
      expect(claims.exp - claims.iat).toBe(60 * 60);

      const objectCall = google.calls.find((c) => c.method === 'POST' && c.url.endsWith('/eventTicketObject')) as Call;
      expect(claims.payload).toEqual({ eventTicketObjects: [{ id: objectCall.body?.['id'] }] });
      // The link carries neither the name nor the confirmation number.
      expect(payload).not.toContain(Buffer.from(registration.attendeeName).toString('base64url'));
      expect(JSON.stringify(claims)).not.toContain(registration.confirmationNumber);
      expect(JSON.stringify(claims)).not.toContain(registration.attendeeName);
    });

    it('exchanges a service-account assertion for the access token with the wallet scope', async () => {
      const google = fakeGoogle();
      await new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);

      const tokenCall = google.calls[0];
      expect(tokenCall.form?.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
      const assertion = decodeJwt(tokenCall.form?.get('assertion') as string);
      expect(assertion.claims).toMatchObject({
        iss: 'wallet@test.iam.example',
        scope: 'https://www.googleapis.com/auth/wallet_object.issuer',
        aud: 'https://oauth2.googleapis.com/token',
      });
      expect(
        createVerify('RSA-SHA256')
          .update(`${assertion.header}.${assertion.payload}`)
          .verify(createPublicKey(googlePublicKey), Buffer.from(assertion.signature, 'base64url'))
      ).toBe(true);
    });

    it('creates one class per event with name, dates, venue, logo, color and issuer name from the brand', async () => {
      const google = fakeGoogle();
      await new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);

      const created = google.calls.find((c) => c.method === 'POST' && c.url.endsWith('/eventTicketClass'))?.body as Record<string, unknown>;
      expect(created).toMatchObject({
        issuerName: 'The Linux Foundation',
        hexBackgroundColor: '#003778',
        eventName: { defaultValue: { value: 'Test Summit 2027' } },
        venue: { name: { defaultValue: { value: 'Test Hall, Test City' } }, address: { defaultValue: { value: '1 Test Street, Test City' } } },
        dateTime: { start: detailed.startDate, end: detailed.endDate },
        logo: { sourceUri: { uri: expect.stringMatching(/^https:\/\//) } },
      });
      expect(String(created['id'])).toMatch(/^3388000000000000001\.[0-9a-f]{24}$/);
      expect(JSON.stringify(created)).not.toContain(registration.attendeeName);
      expect(JSON.stringify(created)).not.toContain(registration.confirmationNumber);
    });

    it('sends the class dates with the event local offset, and keeps UTC without throwing when there is no time zone', async () => {
      const pacific = fakeGoogle();
      await new WalletPassService(() => config, pacific.fetchImpl).buildGoogleSaveUrl(
        undefined,
        { ...detailed, startDate: '2027-04-28T16:00:00.000Z', endDate: '2027-04-29T00:00:00.000Z', timezone: 'America/Los_Angeles' },
        'test-summit',
        NOW
      );
      const local = pacific.calls.find((c) => c.method === 'POST' && c.url.endsWith('/eventTicketClass'))?.body as { dateTime: { start: string; end: string } };
      expect(local.dateTime).toEqual({ start: '2027-04-28T09:00:00-07:00', end: '2027-04-28T17:00:00-07:00' });

      const unknown = fakeGoogle();
      await new WalletPassService(() => config, unknown.fetchImpl).buildGoogleSaveUrl(
        undefined,
        { ...detailed, startDate: '2027-04-28T16:00:00.000Z', endDate: '2027-04-29T00:00:00.000Z' },
        'test-summit',
        NOW
      );
      const utc = unknown.calls.find((c) => c.method === 'POST' && c.url.endsWith('/eventTicketClass'))?.body as { dateTime: { start: string; end: string } };
      expect(utc.dateTime).toEqual({ start: '2027-04-28T16:00:00.000Z', end: '2027-04-29T00:00:00.000Z' });
    });

    it('leaves venue and dates out of the class when the source returns none', async () => {
      const google = fakeGoogle();
      await new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(
        undefined,
        { ...detailed, venue: '', startDate: '', endDate: '' },
        'test-summit',
        NOW
      );
      const created = google.calls.find((c) => c.method === 'POST' && c.url.endsWith('/eventTicketClass'))?.body as Record<string, unknown>;
      expect(created).not.toHaveProperty('venue');
      expect(created).not.toHaveProperty('dateTime');
    });

    it('creates the attendee object under the class with the name, ticket and QR (confirmation number only)', async () => {
      const google = fakeGoogle();
      await new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);

      const cls = google.calls.find((c) => c.url.endsWith('/eventTicketClass') && c.method === 'POST')?.body as { id: string };
      const object = google.calls.find((c) => c.url.endsWith('/eventTicketObject'))?.body as Record<string, unknown>;
      expect(object).toMatchObject({
        classId: cls.id,
        state: 'ACTIVE',
        ticketHolderName: registration.attendeeName,
        ticketType: { defaultValue: { value: registration.ticketName } },
        barcode: { type: 'QR_CODE', value: registration.confirmationNumber, alternateText: registration.confirmationNumber },
      });
      expect(String(object['id'])).not.toContain(registration.confirmationNumber);
    });

    const classCall = (google: { calls: Call[] }, method: string) => google.calls.find((c) => c.method === method && /\/eventTicketClass(\/|$)/.test(c.url));

    it('does not recreate or patch a class Google already has with the same fields, and reuses an object that already exists', async () => {
      const probe = fakeGoogle();
      await new WalletPassService(() => config, probe.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);
      const stored = classCall(probe, 'POST')?.body as { id: string };

      // The object exists (409); its stored fields match, so nothing is patched either. Extra fields Google adds are ignored.
      const objectBody = probe.calls.find((c) => c.method === 'POST' && c.url.endsWith('/eventTicketObject'))?.body as { id: string };
      const withObject = fakeGoogle({
        storedClasses: { [stored.id]: { ...stored, extraFieldGoogleAdds: true } },
        objectExists: true,
        storedObjects: { [objectBody.id]: objectBody },
      });
      const url = await new WalletPassService(() => config, withObject.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);
      expect(url).not.toBeNull();
      expect(classCall(withObject, 'POST')).toBeUndefined();
      expect(withObject.calls.some((c) => c.method === 'PATCH')).toBe(false);
    });

    it('PATCHes an existing class that still has the old issuer name and UTC dates, with the LF brand and offset dates', async () => {
      const staleClass = {
        id: 'x',
        issuerName: '[TEST ONLY] Agentic AI Foundation',
        hexBackgroundColor: '#1D3A89',
        eventName: { defaultValue: { language: 'en-US', value: detailed.eventName } },
        dateTime: { start: '2027-04-28T16:00:00.000Z', end: '2027-04-29T00:00:00.000Z' },
      };
      const probe = fakeGoogle();
      await new WalletPassService(() => config, probe.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);
      const classId = (classCall(probe, 'POST')?.body as { id: string }).id;

      const google = fakeGoogle({ storedClasses: { [classId]: staleClass } });
      await new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(
        undefined,
        { ...detailed, startDate: '2027-04-28T16:00:00Z', endDate: '2027-04-29T00:00:00Z', timezone: 'America/Los_Angeles', look: {} },
        'test-summit',
        NOW
      );
      const patch = classCall(google, 'PATCH');
      expect(patch?.url.endsWith(`/eventTicketClass/${classId}`)).toBe(true);
      expect(patch?.body).toMatchObject({
        issuerName: 'The Linux Foundation',
        hexBackgroundColor: '#003778',
        dateTime: { start: '2027-04-28T09:00:00-07:00', end: '2027-04-28T17:00:00-07:00' },
      });
      expect(classCall(google, 'POST')).toBeUndefined();
    });

    describe('event look (#8049)', () => {
      const cover = 'https://events.linuxfoundation.org/wp-content/uploads/cover.jpg';
      const created = async (look: WalletPassRegistration['look']) => {
        const google = fakeGoogle();
        await new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(undefined, { ...detailed, look }, 'test-summit', NOW);
        return { google, body: classCall(google, 'POST')?.body as Record<string, unknown> };
      };

      it("puts the event's banner and colour on the class, and keeps the LF logo", async () => {
        const { body } = await created({ coverUrl: cover, color: '#112d48' });
        expect(body).toMatchObject({
          heroImage: { sourceUri: { uri: cover }, contentDescription: { defaultValue: { value: detailed.eventName } } },
          hexBackgroundColor: '#112d48',
          logo: { sourceUri: { uri: 'https://app.lfx.dev/images/logo_lf_icon.png' } },
        });
      });

      it('keeps the LF colour when the pass text would not meet AA on the event colour, or there is none', async () => {
        // White passes on #6a6a6a (5.4:1); the label colour does not (3.1:1).
        for (const color of ['#fad2e3', '#6a6a6a', 'red', undefined]) {
          expect((await created({ coverUrl: cover, color })).body['hexBackgroundColor']).toBe('#003778');
        }
      });

      it('has no banner without one, and leaves the QR as the confirmation number alone', async () => {
        const { google, body } = await created(undefined);
        expect(body).not.toHaveProperty('heroImage');
        expect(body['hexBackgroundColor']).toBe('#003778');
        const object = google.calls.find((c) => c.method === 'POST' && c.url.endsWith('/eventTicketObject'))?.body;
        expect(object?.['barcode']).toEqual({ type: 'QR_CODE', value: detailed.confirmationNumber, alternateText: detailed.confirmationNumber });
      });

      it('updates a saved class with the look, asking for review again, and never takes the look off when it cannot be read', async () => {
        const google = fakeGoogle();
        const first = new WalletPassService(() => config, google.fetchImpl);
        await first.buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);
        await first.buildGoogleSaveUrl(undefined, { ...detailed, look: { coverUrl: cover, color: '#112d48' } }, 'test-summit', NOW + 1000);
        const patch = classCall(google, 'PATCH');
        expect(patch?.body).toMatchObject({ reviewStatus: 'UNDER_REVIEW', hexBackgroundColor: '#112d48', heroImage: { sourceUri: { uri: cover } } });

        const patches = google.calls.filter((c) => c.method === 'PATCH').length;
        await new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW + 2000);
        expect(google.calls.filter((c) => c.method === 'PATCH')).toHaveLength(patches);
      });
    });

    describe('a stored event look (#8049)', () => {
      const cover = 'https://events.linuxfoundation.org/wp-content/uploads/cover.jpg';
      const build = (google: ReturnType<typeof fakeGoogle>, look: WalletPassRegistration['look']) =>
        new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(undefined, { ...detailed, look }, 'test-summit', NOW);
      const patches = (google: ReturnType<typeof fakeGoogle>) => google.calls.filter((c) => c.method === 'PATCH' && c.url.includes('/eventTicketClass/'));

      it('keeps a colour with no banner when the look is not known', async () => {
        const google = fakeGoogle();
        await build(google, { color: '#112d48' });
        await build(google, undefined);
        expect(patches(google)).toHaveLength(0);
      });

      it('takes the banner off an event that now has a colour and no banner, and not off one read with neither', async () => {
        const google = fakeGoogle();
        await build(google, { coverUrl: cover, color: '#112d48' });
        await build(google, {});
        expect(patches(google)).toHaveLength(0);
        await build(google, { color: '#112d48' });
        expect(patches(google)[0].body).toMatchObject({ heroImage: null });
      });

      it('checks the class again once the look can be read, after a pass built without it', async () => {
        const google = fakeGoogle();
        await build(google, { coverUrl: cover, color: '#112d48' });
        const service = new WalletPassService(() => config, google.fetchImpl);
        await service.buildGoogleSaveUrl(undefined, { ...detailed, look: undefined }, 'test-summit', NOW);
        // Read now: no banner, and a colour the pass text cannot be read on, so the class fields match the unread pass.
        await service.buildGoogleSaveUrl(undefined, { ...detailed, look: { color: '#fad2e3' } }, 'test-summit', NOW + 1000);
        expect(patches(google)[0]?.body).toMatchObject({ heroImage: null });
      });

      it('does not record a class another request created as synced, so the next pass brings it up to date', async () => {
        const google = fakeGoogle();
        let raced = false;
        const racing = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
          if (!raced && init?.method === 'POST' && String(input).endsWith('/eventTicketClass')) {
            raced = true;
            // The winner, which could not read the look, writes its class first.
            await build(google, undefined);
            return new Response('{}', { status: 409 });
          }
          return google.fetchImpl(input, init);
        }) as unknown as typeof fetch;
        const service = new WalletPassService(() => config, racing);
        const pass = { ...detailed, look: { coverUrl: cover } };
        await service.buildGoogleSaveUrl(undefined, pass, 'test-summit', NOW);
        await service.buildGoogleSaveUrl(undefined, pass, 'test-summit', NOW + 1000);
        expect(patches(google)[0]?.body).toMatchObject({ heroImage: { sourceUri: { uri: cover } } });
      });

      it('gives the pass without the banner when Google refuses it', async () => {
        const google = fakeGoogle();
        const refusing = vi.fn(async (input: string | URL | Request, init?: RequestInit) =>
          typeof init?.body === 'string' && init.body.includes('heroImage') ? new Response('{}', { status: 400 }) : google.fetchImpl(input, init)
        ) as unknown as typeof fetch;
        const url = await new WalletPassService(() => config, refusing).buildGoogleSaveUrl(
          undefined,
          { ...detailed, look: { coverUrl: cover } },
          'test-summit',
          NOW
        );
        expect(url).toContain('https://pay.google.com/gp/v/save/');
        expect(classCall(google, 'POST')?.body).not.toHaveProperty('heroImage');
      });
    });

    it('re-syncs a class within a running process when the event changes, and leaves an unchanged one alone', async () => {
      const google = fakeGoogle();
      const service = new WalletPassService(() => config, google.fetchImpl);
      await service.buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);
      await service.buildGoogleSaveUrl(undefined, { ...detailed, confirmationNumber: 'CONF-67890' }, 'test-summit', NOW + 1000);
      expect(google.calls.some((c) => c.method === 'PATCH' && c.url.includes('/eventTicketClass/'))).toBe(false);

      await service.buildGoogleSaveUrl(undefined, { ...detailed, venue: 'A New Venue' }, 'test-summit', NOW + 2000);
      const patch = classCall(google, 'PATCH');
      expect(patch?.body).toMatchObject({ venue: { name: { defaultValue: { value: 'A New Venue' } } } });
    });

    it('clears a venue and dates that became empty on an existing class with an explicit null, and does not keep patching afterwards', async () => {
      const google = fakeGoogle();
      const service = new WalletPassService(() => config, google.fetchImpl);
      await service.buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);
      const classId = (classCall(google, 'POST')?.body as { id: string }).id;

      const emptied = { ...detailed, venue: '', venueCity: undefined, venueAddress: undefined, startDate: '', endDate: '' };
      await service.buildGoogleSaveUrl(undefined, emptied, 'test-summit', NOW + 1000);
      const patch = classCall(google, 'PATCH');
      expect(patch?.url.endsWith(`/eventTicketClass/${classId}`)).toBe(true);
      expect(patch?.body).toMatchObject({ venue: null, dateTime: null });

      // The stored class no longer has them, so the same data again is a no-op.
      const patches = google.calls.filter((c) => c.method === 'PATCH' && c.url.includes('/eventTicketClass/')).length;
      await new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(undefined, emptied, 'test-summit', NOW + 2000);
      expect(google.calls.filter((c) => c.method === 'PATCH' && c.url.includes('/eventTicketClass/'))).toHaveLength(patches);
    });

    it('does not record a class as synced when its PATCH fails, so the next pass retries it', async () => {
      const probe = fakeGoogle();
      await new WalletPassService(() => config, probe.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);
      const stored = classCall(probe, 'POST')?.body as { id: string };

      const failing = fakeGoogle({ storedClasses: { [stored.id]: { ...stored, issuerName: 'Old' } }, failOn: '/eventTicketClass/' });
      const service = new WalletPassService(() => config, failing.fetchImpl);
      await expect(service.buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW)).rejects.toMatchObject({ statusCode: 503 });
      await expect(service.buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW + 1000)).rejects.toMatchObject({ statusCode: 503 });

      // Each attempt read the class again instead of trusting a cache entry from the failed one.
      expect(failing.calls.filter((c) => c.method === 'GET' && c.url.includes('/eventTicketClass/'))).toHaveLength(2);
    });

    it('PATCHes an existing object whose ticket or attendee name drifted, and leaves a matching one alone', async () => {
      const probe = fakeGoogle();
      await new WalletPassService(() => config, probe.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);
      const created = probe.calls.find((c) => c.method === 'POST' && c.url.endsWith('/eventTicketObject'))?.body as { id: string; classId: string };

      const drifted = fakeGoogle({
        objectExists: true,
        storedObjects: { [created.id]: { ...created, ticketHolderName: 'Old Name', ticketType: { defaultValue: { language: 'en-US', value: 'Old Ticket' } } } },
      });
      await new WalletPassService(() => config, drifted.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);
      const patch = drifted.calls.find((c) => c.method === 'PATCH' && c.url.includes('/eventTicketObject/'));
      expect(patch?.body).toMatchObject({ ticketHolderName: detailed.attendeeName, ticketType: { defaultValue: { value: detailed.ticketName } } });
    });

    it('asks Google about a class once per process, and reuses the access token', async () => {
      const google = fakeGoogle();
      const service = new WalletPassService(() => config, google.fetchImpl);
      await service.buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW);
      await service.buildGoogleSaveUrl(undefined, { ...detailed, confirmationNumber: 'CONF-67890' }, 'test-summit', NOW + 1000);

      expect(google.calls.filter((c) => c.url === 'https://oauth2.googleapis.com/token')).toHaveLength(1);
      expect(google.calls.filter((c) => c.url.includes('/eventTicketClass'))).toHaveLength(2); // one GET and one POST, for the first pass only (unchanged fields: no re-check, no patch)
      expect(google.calls.filter((c) => c.url.endsWith('/eventTicketObject'))).toHaveLength(2);
    });

    it('rejects with a 503 and exposes nothing from the Google response when Google fails', async () => {
      const google = fakeGoogle({ failOn: '/eventTicketObject' });
      await expect(new WalletPassService(() => config, google.fetchImpl).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW)).rejects.toMatchObject({
        statusCode: 503,
        code: 'WALLET_PASS_GOOGLE_UNAVAILABLE',
      });
    });

    it('rejects with a 503 when the network fails', async () => {
      const failing = vi.fn(async () => {
        throw new Error('connect ECONNREFUSED');
      }) as unknown as typeof fetch;
      await expect(new WalletPassService(() => config, failing).buildGoogleSaveUrl(undefined, detailed, 'test-summit', NOW)).rejects.toMatchObject({
        statusCode: 503,
      });
    });

    it('returns null, and calls nothing, when Google is not configured', async () => {
      const google = fakeGoogle();
      const service = new WalletPassService(() => ({ ...config, google: null }), google.fetchImpl);
      expect(service.isGoogleConfigured()).toBe(false);
      expect(await service.buildGoogleSaveUrl(undefined, detailed, 'test-summit')).toBeNull();
      expect(google.calls).toEqual([]);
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

    it('reads Apple values by config name and restores escaped newlines in PEM values', () => {
      const result = readWalletPassSigningConfig({
        WALLET_APPLE_PASS_TYPE_ID: 'pass.test.example',
        WALLET_APPLE_TEAM_ID: 'TEAM',
        WALLET_APPLE_WWDR_CERT: 'wwdr\\nline',
        WALLET_APPLE_SIGNER_CERT: 'cert\\nline',
        WALLET_APPLE_SIGNER_KEY: 'key\\nline',
      });
      expect(result.apple).toMatchObject({ wwdr: 'wwdr\nline', signerCert: 'cert\nline', signerKey: 'key\nline' });
      expect(result.google).toBeNull();
    });

    it('reads the Google service-account key as JSON or base64 and defaults the issuer id', () => {
      const key = JSON.stringify({ client_email: 'sa@example.test', private_key: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n' });
      const expected = {
        issuerId: '3388000000023255302',
        serviceAccountEmail: 'sa@example.test',
        privateKey: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n',
      };
      expect(readWalletPassSigningConfig({ WALLET_GOOGLE_SERVICE_ACCOUNT_KEY: key }).google).toEqual(expected);
      expect(readWalletPassSigningConfig({ WALLET_GOOGLE_SERVICE_ACCOUNT_KEY: Buffer.from(key).toString('base64') }).google).toEqual(expected);
      expect(readWalletPassSigningConfig({ WALLET_GOOGLE_SERVICE_ACCOUNT_KEY: key, WALLET_GOOGLE_ISSUER_ID: 'other' }).google?.issuerId).toBe('other');
    });

    it.each([[undefined], [''], ['not json'], ['{}'], [JSON.stringify({ client_email: 'a@b.c' })], [JSON.stringify({ private_key: 'k' })]])(
      'treats an absent or unusable Google key (%j) as not configured',
      (value) => {
        expect(readWalletPassSigningConfig({ WALLET_GOOGLE_SERVICE_ACCOUNT_KEY: value }).google).toBeNull();
      }
    );
  });
});
