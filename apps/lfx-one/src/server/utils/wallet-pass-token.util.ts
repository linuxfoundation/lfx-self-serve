// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { WALLET_PASS_SIGNING_KEY_INFO, WALLET_PASS_TOKEN_MAX_LENGTH, WALLET_PASS_TOKEN_PURPOSE, WALLET_PASS_TOKEN_TTL_MS } from '@lfx-one/shared/constants';
import { WalletPassTokenPayload } from '@lfx-one/shared/interfaces';
import { createHmac, hkdfSync } from 'node:crypto';

import { MicroserviceError } from '../errors';
import { constantTimeEquals } from './security.util';

// Short-lived, user- and event-bound token behind the Apple pass download URL: `base64url(JSON).HMAC-SHA256(purpose.payload)`. The key is
// HKDF-derived from the session secret with its own info label and there is no fallback key, so a missing secret fails closed.

function signingKey(): Buffer {
  const secret = process.env['PCC_AUTH0_SECRET'];
  if (!secret) {
    throw new MicroserviceError('Wallet pass signing secret is not configured', 503, 'WALLET_PASS_SIGNING_UNAVAILABLE', {
      operation: 'wallet_pass_signing_key',
      service: 'wallet_pass',
      clientMessage: 'Wallet passes are temporarily unavailable. Please try again later.',
    });
  }
  return Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.alloc(0), WALLET_PASS_SIGNING_KEY_INFO, 32));
}

// The email is bound into the MAC but never placed in the token, so the URL carries no PII.
function signature(email: string, body: string): string {
  return createHmac('sha256', signingKey()).update(`${WALLET_PASS_TOKEN_PURPOSE}.${email.toLowerCase()}.${body}`).digest('base64url');
}

/** Issues a token for `email` and an event valid for WALLET_PASS_TOKEN_TTL_MS. `slug` is the event key the caller binds (the slug, plus the event id when known). */
export function signWalletPassToken(email: string, slug: string, now: number = Date.now()): string {
  const payload: WalletPassTokenPayload = { slug, exp: now + WALLET_PASS_TOKEN_TTL_MS };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${body}.${signature(email, body)}`;
}

/** True only when the signature is valid, the token is unexpired, and it was issued to this exact user and event. */
export function verifyWalletPassToken(token: unknown, email: string, slug: string, now: number = Date.now()): boolean {
  if (typeof token !== 'string' || token.length === 0 || token.length > WALLET_PASS_TOKEN_MAX_LENGTH) {
    return false;
  }
  const [body, sig, ...rest] = token.split('.');
  if (!body || !sig || rest.length > 0 || !constantTimeEquals(sig, signature(email, body))) {
    return false;
  }
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<WalletPassTokenPayload>;
    return payload.slug === slug && typeof payload.exp === 'number' && payload.exp > now;
  } catch {
    return false;
  }
}
