// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  IDENTITY_ALREADY_CONNECTED_STATUS,
  SOCIAL_AUTH_CANCELLED_ERROR,
  TRAVEL_FUND_PENDING_APPLICATION_KEY,
  TRAVEL_FUND_PENDING_APPLICATION_TTL_MS,
  TRAVEL_FUND_STEP_ORDER,
} from '@lfx-one/shared/constants';
import { TravelFundGithubConnectOutcome, TravelFundPendingApplication } from '@lfx-one/shared/interfaces';

/** The page the social connect returns to; only its pathname survives the round trip. */
const TRAVEL_FUND_RETURN_PATH = '/events';
/** Success markers the social callback returns once the GitHub account is linked to this account. */
const GITHUB_LINKED_SUCCESS_MARKERS: ReadonlySet<string> = new Set(['identity_linked', IDENTITY_ALREADY_CONNECTED_STATUS]);

/** Where Connect GitHub sends the browser: the existing social linking flow, back to My Events. */
export function buildTravelFundGithubConnectUrl(): string {
  return `/api/profile/identities/social/connect?provider=github&returnTo=${encodeURIComponent(TRAVEL_FUND_RETURN_PATH)}`;
}

/** Saves the in-progress application before the page leaves. False when the browser refuses storage. */
export function savePendingTravelFundApplication(storage: Storage, application: TravelFundPendingApplication): boolean {
  try {
    storage.setItem(TRAVEL_FUND_PENDING_APPLICATION_KEY, JSON.stringify(application));
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads and clears the saved application. A saved application past the TTL, or one that doesn't
 * parse into the expected shape, is dropped, so an abandoned connect never reopens a stale form.
 */
export function takePendingTravelFundApplication(storage: Storage, now: number = Date.now()): TravelFundPendingApplication | null {
  let raw: string | null;
  try {
    raw = storage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY);
    storage.removeItem(TRAVEL_FUND_PENDING_APPLICATION_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<TravelFundPendingApplication> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const { savedAt, eventId, step, aboutMe } = parsed;
    if (typeof savedAt !== 'number' || now - savedAt > TRAVEL_FUND_PENDING_APPLICATION_TTL_MS || now < savedAt) return null;
    if (typeof eventId !== 'string' || !eventId) return null;
    if (!step || !TRAVEL_FUND_STEP_ORDER.includes(step)) return null;
    if (!aboutMe || typeof aboutMe !== 'object') return null;
    return parsed as TravelFundPendingApplication;
  } catch {
    return null;
  }
}

/** How the GitHub connect ended, read from the callback's query params. A cancelled sign-in is not a failure. */
export function githubConnectOutcomeFrom(error: string | null, success: string | null): TravelFundGithubConnectOutcome {
  if (error) return error === SOCIAL_AUTH_CANCELLED_ERROR ? 'none' : 'failed';
  if (success && GITHUB_LINKED_SUCCESS_MARKERS.has(success)) return 'linked';
  return 'none';
}
