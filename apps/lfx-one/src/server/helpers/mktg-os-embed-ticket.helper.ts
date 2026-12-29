// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { createPrivateKey, KeyObject, randomUUID, sign } from 'node:crypto';

import {
  MKTG_OS_DASHBOARD_PROOF_TTL_SECONDS,
  MKTG_OS_EMBED_TICKET_ISSUER,
  MKTG_OS_EMBED_TICKET_TTL_SECONDS,
  MKTG_OS_EMBED_TICKET_VERSION,
  MKTG_OS_SUMMARY_ORIGINS,
} from '@lfx-one/shared/constants';
import type {
  MktgOsDashboardRequest,
  MktgOsEmbedTicketClaims,
  MktgOsEmbedTicketRefusal,
  MktgOsEmbedTicketResult,
  MktgOsEmbedTicketUse,
  MktgOsMemberEngagement,
  MktgOsMemberSummary,
} from '@lfx-one/shared/interfaces';
import { normalizeMktgOsEmbedLegacySub, normalizeMktgOsEmbedUsername, normalizeMktgOsPlatformEmail, parseMktgOsEmbedInstances } from '@lfx-one/shared/utils';
import type { Request } from 'express';

import { logger } from '../services/logger.service';

/** The signing key, parsed once per distinct `MKTG_OS_EMBED_TICKET_KEY` value. */
let cachedKey: { raw: string; key: KeyObject | null } | undefined;

/**
 * `MKTG_OS_EMBED_INSTANCES` as project slug to instance origin, read on every call so a test or a
 * reload sees the current value. The only source of an address LFX One ever sends a ticket to.
 */
export function configuredMktgOsEmbedInstances(): Record<string, string> {
  return parseMktgOsEmbedInstances(process.env['MKTG_OS_EMBED_INSTANCES']);
}

/** Whether an origin is one `MKTG_OS_EMBED_INSTANCES` lists, exactly. */
export function isConfiguredMktgOsEmbedOrigin(origin: unknown): origin is string {
  return typeof origin === 'string' && origin.length > 0 && Object.values(configuredMktgOsEmbedInstances()).includes(origin);
}

/** Whether a signing key is configured, so a caller can skip work that would sign nothing. */
export function canSignMktgOsEmbedTickets(): boolean {
  return ticketKey() !== null;
}

/**
 * Sign one version 2 ticket of one kind (`use`) for one instance (`audience`), good for
 * `MKTG_OS_EMBED_TICKET_TTL_SECONDS`: a compact JWS (RFC 7515) signed with EdDSA (RFC 8037).
 *
 * Every kind of ticket LFX One signs comes from here, so every one of them holds to the same rules:
 * - `ver` is 2, `iss` is `lfx-one`, `jti` is new, and `use`, `aud`, `iat` and `exp` are the
 *   signer's. A claim of one of these names in `claims` is never signed.
 * - `audience` must be an origin `MKTG_OS_EMBED_INSTANCES` lists, so no ticket is ever signed for an
 *   address that came from anywhere else.
 * - `sub` is signed trimmed and lower-cased, and only when it is an LFID username an instance
 *   accepts; `legacy_sub` is signed exactly as given, and is required.
 * - Only display, identity and scoped project claims are signed.
 * - A claim whose value is `undefined` is left out.
 *
 * Nothing is signed (with the reason) when no key is configured or any of those does not hold.
 */
export function signMktgOsEmbedTicket(use: MktgOsEmbedTicketUse, audience: string, claims: MktgOsEmbedTicketClaims): MktgOsEmbedTicketResult {
  const key = ticketKey();
  if (!key) {
    return { ok: false, reason: 'no-key' };
  }

  if (!isConfiguredMktgOsEmbedOrigin(audience)) {
    return { ok: false, reason: 'audience' };
  }

  const sub = normalizeMktgOsEmbedUsername(claims.sub);
  if (!sub) {
    return { ok: false, reason: 'username' };
  }

  const legacySub = normalizeMktgOsEmbedLegacySub(claims.legacy_sub);
  if (!legacySub) {
    return { ok: false, reason: 'legacy-sub' };
  }

  const email = normalizeMktgOsPlatformEmail(claims['email']);
  if (claims['email'] !== undefined && !email) return { ok: false, reason: 'email' };
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + MKTG_OS_EMBED_TICKET_TTL_SECONDS;
  const jti = randomUUID();
  const payload = {
    ...(email ? { email } : {}),
    name: claims['name'],
    org: claims['org'],
    project: claims['project'],
    sub,
    legacy_sub: legacySub,
    ver: MKTG_OS_EMBED_TICKET_VERSION,
    use,
    iss: MKTG_OS_EMBED_TICKET_ISSUER,
    aud: audience,
    jti,
    iat,
    exp,
  };

  const header = base64Url(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
  const body = base64Url(JSON.stringify(payload));
  const signature = sign(null, Buffer.from(`${header}.${body}`), key).toString('base64url');
  return { ok: true, ticket: `${header}.${body}.${signature}`, audience, jti, iat, exp };
}

/**
 * Log that a caller signed nothing. A missing or unusable key (`no-key`) is a deployment setting,
 * not something about this call: it is logged at WARN once per value of `MKTG_OS_EMBED_TICKET_KEY`
 * (by `ticketKey`), so each call that meets it logs at DEBUG. Every other reason is about the call
 * and logs at WARN.
 */
export function logUnsignedMktgOsEmbedTicket(
  req: Request | undefined,
  operation: string,
  message: string,
  reason: MktgOsEmbedTicketRefusal,
  metadata: Record<string, unknown> = {}
): void {
  if (reason === 'no-key') {
    logger.debug(req, operation, message, { ...metadata, reason });
    return;
  }

  logger.warning(req, operation, message, { ...metadata, reason });
}

function base64Url(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64url');
}

/**
 * `MKTG_OS_EMBED_TICKET_KEY` as a signing key: an Ed25519 private key in PEM, or that PEM in
 * base64 (which survives an env file and a Helm value on one line). `null` when unset or not an
 * Ed25519 private key, which turns ticket signing off rather than signing with something weaker.
 *
 * Parsed once per distinct value, and a value that gives no key is logged at WARN that once, so a
 * deployment without a key says so once rather than on every call that would have signed.
 */
function ticketKey(): KeyObject | null {
  const raw = process.env['MKTG_OS_EMBED_TICKET_KEY'] || '';
  if (cachedKey?.raw === raw) {
    return cachedKey.key;
  }

  let key: KeyObject | null = null;
  if (raw) {
    try {
      const pem = raw.includes('-----BEGIN') ? raw.replace(/\\n/g, '\n') : Buffer.from(raw, 'base64').toString('utf8');
      // Throws for a public key, so only a private key gets this far.
      const parsed = createPrivateKey(pem);
      key = parsed.asymmetricKeyType === 'ed25519' ? parsed : null;
    } catch {
      key = null;
    }

    if (!key) {
      logger.warning(undefined, 'mktg_os_embed_ticket_key', 'MKTG_OS_EMBED_TICKET_KEY is not an Ed25519 private key; embed sign-in is off');
    }
  } else {
    logger.warning(undefined, 'mktg_os_embed_ticket_key', 'MKTG_OS_EMBED_TICKET_KEY is not set; no Marketing OS ticket is signed');
  }

  cachedKey = { raw, key };
  return key;
}

/** A single snapshot, never an embed login. MOS consumes the private channel challenge once. */
export function signDashboardProof(sub: string, request: MktgOsDashboardRequest, summary: MktgOsMemberSummary | MktgOsMemberEngagement): string | null {
  const key = ticketKey();
  const { project, challenge, type: use } = request;
  const aud = configuredMktgOsEmbedInstances()[project];
  if (
    !key ||
    !aud ||
    aud !== MKTG_OS_SUMMARY_ORIGINS[project] ||
    sub !== request.username ||
    normalizeMktgOsEmbedUsername(sub) !== sub ||
    summary.project !== project ||
    (use === 'lfx-member-summary' ? summary.visibility !== 'caller' || summary.days !== request.days : summary.visibility !== 'staff')
  ) {
    return null;
  }
  const iat = Math.floor(Date.now() / 1000);
  const payload = {
    ver: MKTG_OS_EMBED_TICKET_VERSION,
    iss: MKTG_OS_EMBED_TICKET_ISSUER,
    aud,
    sub,
    org: project,
    use,
    iat,
    exp: iat + MKTG_OS_DASHBOARD_PROOF_TTL_SECONDS,
    jti: randomUUID(),
    challenge,
    summary,
  };
  const data = base64Url(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' })) + '.' + base64Url(JSON.stringify(payload));
  return data + '.' + sign(null, Buffer.from(data), key).toString('base64url');
}
