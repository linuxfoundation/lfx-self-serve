// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { WALLET_PASS_TOKEN_TTL_MS } from '@lfx-one/shared/constants';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MicroserviceError } from '../errors';
import { signWalletPassToken, verifyWalletPassToken } from './wallet-pass-token.util';

describe('wallet pass token', () => {
  const now = Date.UTC(2026, 11, 4);
  let savedSecret: string | undefined;

  beforeEach(() => {
    savedSecret = process.env['PCC_AUTH0_SECRET'];
    process.env['PCC_AUTH0_SECRET'] = 'test-session-secret';
  });

  afterEach(() => {
    if (savedSecret === undefined) delete process.env['PCC_AUTH0_SECRET'];
    else process.env['PCC_AUTH0_SECRET'] = savedSecret;
  });

  it('verifies for the same user and event', () => {
    const token = signWalletPassToken('Jane@Acme.example', 'evt-one', now);
    expect(verifyWalletPassToken(token, 'jane@acme.example', 'evt-one', now + 1000)).toBe(true);
  });

  it('rejects another user, another event, and an expired token', () => {
    const token = signWalletPassToken('jane@acme.example', 'evt-one', now);
    expect(verifyWalletPassToken(token, 'bob@acme.example', 'evt-one', now)).toBe(false);
    expect(verifyWalletPassToken(token, 'jane@acme.example', 'evt-two', now)).toBe(false);
    expect(verifyWalletPassToken(token, 'jane@acme.example', 'evt-one', now + WALLET_PASS_TOKEN_TTL_MS + 1)).toBe(false);
  });

  it('rejects tampered, malformed and non-string tokens', () => {
    const token = signWalletPassToken('jane@acme.example', 'evt-one', now);
    const [body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ slug: 'evt-one', exp: now + 1e9 })).toString('base64url');
    expect(verifyWalletPassToken(`${forged}.${sig}`, 'jane@acme.example', 'evt-one', now)).toBe(false);
    expect(verifyWalletPassToken(`${body}.x${sig}`, 'jane@acme.example', 'evt-one', now)).toBe(false);
    expect(verifyWalletPassToken(`${token}.extra`, 'jane@acme.example', 'evt-one', now)).toBe(false);
    expect(verifyWalletPassToken(undefined, 'jane@acme.example', 'evt-one', now)).toBe(false);
    expect(verifyWalletPassToken('', 'jane@acme.example', 'evt-one', now)).toBe(false);
    expect(verifyWalletPassToken('a'.repeat(5000), 'jane@acme.example', 'evt-one', now)).toBe(false);
  });

  it('carries no email in the token', () => {
    const token = signWalletPassToken('jane@acme.example', 'evt-one', now);
    const decoded = Buffer.from(token.split('.')[0], 'base64url').toString('utf8');
    expect(decoded).not.toContain('jane');
    expect(decoded).not.toContain('@');
    expect(token).not.toContain('jane');
  });

  it('rejects tokens signed under another secret', () => {
    const token = signWalletPassToken('jane@acme.example', 'evt-one', now);
    process.env['PCC_AUTH0_SECRET'] = 'rotated-secret';
    expect(verifyWalletPassToken(token, 'jane@acme.example', 'evt-one', now)).toBe(false);
  });

  it('fails closed with a 503 when the signing secret is not configured', () => {
    delete process.env['PCC_AUTH0_SECRET'];
    expect(() => signWalletPassToken('jane@acme.example', 'evt-one', now)).toThrow(MicroserviceError);
  });
});
