// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EventServiceRegistrationResponse } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { isImpersonating } from '../utils/auth-helper';

/** Long enough for the register deep link's redirect to reach the page's setup call, short enough that a stale answer never outlives the visit. */
const HANDOFF_TTL_MS = 30_000;
const HANDOFF_MAX_ENTRIES = 1000;

const entries = new Map<string, { expiresAt: number; registration: EventServiceRegistrationResponse }>();

/** No key for an impersonated request: the registration read belongs to the target person, and must not be stashed under (or taken by) the real user's session. */
const keyFor = (req: Request, eventUid: string): string | null => {
  if (isImpersonating(req)) {
    return null;
  }
  const sub = req.oidc?.user?.['sub'];
  return typeof sub === 'string' && sub !== '' ? `${sub}|${eventUid}` : null;
};

/**
 * Hands the register gate's Accepted-registration read to the setup call that follows it, so the personal Cvent-backed lookup runs once
 * (the event service shares a small burst of reads across lookups). Per pod and best effort: a miss only means setup reads it itself.
 */
export const putAcceptedRegistration = (req: Request, eventUid: string, registration: EventServiceRegistrationResponse): void => {
  const key = keyFor(req, eventUid);
  if (!key) {
    return;
  }
  const now = Date.now();
  if (entries.size >= HANDOFF_MAX_ENTRIES) {
    for (const [k, v] of entries) {
      if (v.expiresAt <= now) {
        entries.delete(k);
      }
    }
    if (entries.size >= HANDOFF_MAX_ENTRIES) {
      return;
    }
  }
  entries.set(key, { expiresAt: now + HANDOFF_TTL_MS, registration });
};

/** Single use: the entry is removed on read, so a later visit always re-reads the registration. */
export const takeAcceptedRegistration = (req: Request, eventUid: string): EventServiceRegistrationResponse | null => {
  const key = keyFor(req, eventUid);
  const entry = key ? entries.get(key) : undefined;
  if (!key || !entry) {
    return null;
  }
  entries.delete(key);
  return entry.expiresAt > Date.now() ? entry.registration : null;
};
