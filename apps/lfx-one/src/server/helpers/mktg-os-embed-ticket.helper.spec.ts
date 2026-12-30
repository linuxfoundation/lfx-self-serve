// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The helper's import graph reaches Angular's partially-compiled @angular/common through the
// shared logging chain; under vitest that needs the JIT compiler loaded first.
import '@angular/compiler';

import { generateKeyPairSync, verify } from 'node:crypto';

import { MKTG_OS_EMBED_TICKET_USES } from '@lfx-one/shared/constants';
import type { MktgOsEmbedTicketResult } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { canSignMktgOsEmbedTickets, isConfiguredMktgOsEmbedOrigin, signMktgOsEmbedTicket } from './mktg-os-embed-ticket.helper';

const ORIGIN = 'https://aaif.marketing.example.org';
const OTHER = 'https://lf.marketing.example.org';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const PRIVATE_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const P256_PRIVATE_PEM = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const RSA_PRIVATE_PEM = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const PERSON = { sub: 'jdoe', legacy_sub: 'auth0|jdoe' };

/** Read a ticket the way an instance does: check the signature with the public key, then decode the claims. */
function readTicket(result: MktgOsEmbedTicketResult): Record<string, unknown> {
  expect(result.ok).toBe(true);
  const [header, payload, signature] = (result as { ticket: string }).ticket.split('.');
  expect(verify(null, Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
  expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ alg: 'EdDSA', typ: 'JWT' });
  return JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<string, unknown>;
}

describe('signMktgOsEmbedTicket', () => {
  beforeEach(() => {
    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', PRIVATE_PEM);
    vi.stubEnv('MKTG_OS_EMBED_INSTANCES', JSON.stringify({ aaif: ORIGIN, tlf: OTHER }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(MKTG_OS_EMBED_TICKET_USES)('signs a version 2 %s ticket for one instance, for one minute', (use) => {
    const before = Math.floor(Date.now() / 1000);
    const result = signMktgOsEmbedTicket(use, ORIGIN, PERSON);
    const claims = readTicket(result);

    expect(claims).toEqual({
      ver: 2,
      use,
      iss: 'lfx-one',
      aud: ORIGIN,
      sub: 'jdoe',
      legacy_sub: 'auth0|jdoe',
      jti: expect.any(String),
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect((claims['exp'] as number) - (claims['iat'] as number)).toBe(60);
    expect(claims['iat'] as number).toBeGreaterThanOrEqual(before);
    expect(result).toMatchObject({ ok: true, audience: ORIGIN, jti: claims['jti'], iat: claims['iat'], exp: claims['exp'] });
  });

  it('only signs allowlisted identity and project claims', () => {
    const claims = readTicket(
      signMktgOsEmbedTicket('sign-in', ORIGIN, { ...PERSON, name: 'Example', project: 'tlf', role: 'admin', command: 'write', target_legacy_sub: 'other' })
    );
    expect(claims).toMatchObject({ name: 'Example', project: 'tlf' });
    for (const field of ['role', 'command', 'target_legacy_sub']) expect(claims).not.toHaveProperty(field);
  });

  it('never signs a claim the signer sets itself from what the caller passes', () => {
    const claims = readTicket(
      signMktgOsEmbedTicket('check-access', ORIGIN, {
        ...PERSON,
        ver: 1,
        use: 'sign-in',
        iss: 'someone-else',
        aud: OTHER,
        jti: 'fixed',
        iat: 1,
        exp: 9_999_999_999,
      })
    );
    expect(claims).toMatchObject({ ver: 2, use: 'check-access', iss: 'lfx-one', aud: ORIGIN });
    expect(claims['jti']).not.toBe('fixed');
    expect((claims['exp'] as number) - (claims['iat'] as number)).toBe(60);
  });

  it('signs the username trimmed and lower-cased, and the old key exactly as given', () => {
    const claims = readTicket(signMktgOsEmbedTicket('sign-out', ORIGIN, { sub: '  JDoe ', legacy_sub: 'auth0|JDoe' }));
    expect(claims['sub']).toBe('jdoe');
    expect(claims['legacy_sub']).toBe('auth0|JDoe');
  });

  it.each(['sign-in', 'sign-out', 'check-access'] as const)('never signs platform_admin into a %s ticket, whatever the caller passes', (use) => {
    expect(readTicket(signMktgOsEmbedTicket(use, ORIGIN, { ...PERSON, platform_admin: true }))).not.toHaveProperty('platform_admin');
  });

  it('gives every ticket its own id', () => {
    const first = readTicket(signMktgOsEmbedTicket('check-access', ORIGIN, PERSON));
    const second = readTicket(signMktgOsEmbedTicket('check-access', ORIGIN, PERSON));
    expect(first['jti']).not.toBe(second['jti']);
  });

  it('signs a ticket that does not survive a changed claim', () => {
    const result = signMktgOsEmbedTicket('sign-in', ORIGIN, PERSON) as { ticket: string };
    const [header, payload, signature] = result.ticket.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), sub: 'someone-else' })).toString('base64url');
    expect(verify(null, Buffer.from(`${header}.${forged}`), publicKey, Buffer.from(signature, 'base64url'))).toBe(false);
  });

  it('accepts the key as base64 of the PEM', () => {
    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', Buffer.from(PRIVATE_PEM).toString('base64'));
    expect(signMktgOsEmbedTicket('sign-in', ORIGIN, PERSON).ok).toBe(true);
    expect(canSignMktgOsEmbedTickets()).toBe(true);
  });

  it.each([
    ['no key is configured', ''],
    ['the key is not a key', 'not-a-key'],
    ['the key is a public key', publicKey.export({ type: 'spki', format: 'pem' }).toString()],
    ['the key is a P-256 EC private key instead of Ed25519 (L-2 / T6)', P256_PRIVATE_PEM],
    ['the key is an RSA private key instead of Ed25519 (L-2 / T6)', RSA_PRIVATE_PEM],
  ])('signs nothing when %s', (_why, key) => {
    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', key);
    expect(signMktgOsEmbedTicket('sign-in', ORIGIN, PERSON)).toEqual({ ok: false, reason: 'no-key' });
    expect(canSignMktgOsEmbedTickets()).toBe(false);
  });

  it.each([
    ['no audience', ''],
    ['an origin no instance has', 'https://attacker.example.org'],
    ['a configured origin with a path', `${ORIGIN}/api`],
    ['a configured origin with a trailing slash', `${ORIGIN}/`],
    ['not text', undefined as unknown as string],
  ])('signs nothing for %s', (_why, audience) => {
    expect(signMktgOsEmbedTicket('check-access', audience, PERSON)).toEqual({ ok: false, reason: 'audience' });
  });

  it('signs nothing for any audience when no instance is configured', () => {
    vi.stubEnv('MKTG_OS_EMBED_INSTANCES', '');
    expect(signMktgOsEmbedTicket('check-access', ORIGIN, PERSON)).toEqual({ ok: false, reason: 'audience' });
    expect(isConfiguredMktgOsEmbedOrigin(ORIGIN)).toBe(false);
  });

  it.each(['', '   ', 'auth0|jdoe', 'j doe', '.jdoe', 'a'.repeat(256)])('signs nothing for the username %j', (sub) => {
    expect(signMktgOsEmbedTicket('sign-in', ORIGIN, { sub, legacy_sub: 'auth0|jdoe' })).toEqual({ ok: false, reason: 'username' });
  });

  it.each(['', '  ', 'a'.repeat(256)])('signs nothing for the old key %j, which every ticket must carry', (legacySub) => {
    expect(signMktgOsEmbedTicket('sign-in', ORIGIN, { sub: 'jdoe', legacy_sub: legacySub })).toEqual({ ok: false, reason: 'legacy-sub' });
  });

  it('folds ASCII email claims and refuses non-ASCII addresses before signing (M8)', () => {
    const signInClaims = readTicket(signMktgOsEmbedTicket('sign-in', ORIGIN, { ...PERSON, email: ' Jane@Example.ORG ' }));
    expect(signInClaims['email']).toBe('jane@example.org');

    expect(signMktgOsEmbedTicket('sign-in', ORIGIN, { ...PERSON, email: 'foo\u212A@example.org' })).toEqual({ ok: false, reason: 'email' });
  });
});

describe('logging a key that is not there', () => {
  /** A fresh copy of the helper, so no earlier test has already parsed the key, with the logger watched. */
  async function freshHelper() {
    vi.resetModules();
    const logger = { warning: vi.fn(), debug: vi.fn(), info: vi.fn(), error: vi.fn() };
    vi.doMock('../services/logger.service', () => ({ logger }));
    const helper = await import('./mktg-os-embed-ticket.helper');
    return { helper, logger };
  }

  beforeEach(() => {
    vi.stubEnv('MKTG_OS_EMBED_INSTANCES', JSON.stringify({ aaif: ORIGIN }));
  });

  afterEach(() => {
    vi.doUnmock('../services/logger.service');
    vi.unstubAllEnvs();
  });

  it.each([
    ['unset', ''],
    ['not an Ed25519 private key', 'not a key'],
  ])('warns once, not on every call, when the key is %s', async (_why, key) => {
    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', key);
    const { helper, logger } = await freshHelper();

    for (let attempt = 0; attempt < 3; attempt++) {
      expect(helper.signMktgOsEmbedTicket('sign-in', ORIGIN, PERSON)).toEqual({ ok: false, reason: 'no-key' });
      expect(helper.canSignMktgOsEmbedTickets()).toBe(false);
    }
    expect(logger.warning).toHaveBeenCalledTimes(1);
  });

  it('warns again when the key changes to another value that gives no key', async () => {
    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', '');
    const { helper, logger } = await freshHelper();
    helper.signMktgOsEmbedTicket('sign-in', ORIGIN, PERSON);

    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', 'not a key');
    helper.signMktgOsEmbedTicket('sign-in', ORIGIN, PERSON);
    helper.signMktgOsEmbedTicket('sign-in', ORIGIN, PERSON);
    expect(logger.warning).toHaveBeenCalledTimes(2);
  });

  it('logs a call that met no key at DEBUG, and any other reason it signed nothing at WARN', async () => {
    const { helper, logger } = await freshHelper();

    helper.logUnsignedMktgOsEmbedTicket(undefined, 'op', 'Cannot sign', 'no-key', { org: 'aaif' });
    expect(logger.debug).toHaveBeenCalledWith(undefined, 'op', 'Cannot sign', { org: 'aaif', reason: 'no-key' });
    expect(logger.warning).not.toHaveBeenCalled();

    helper.logUnsignedMktgOsEmbedTicket(undefined, 'op', 'Cannot sign', 'audience', { org: 'aaif' });
    expect(logger.warning).toHaveBeenCalledWith(undefined, 'op', 'Cannot sign', { org: 'aaif', reason: 'audience' });
  });
});
