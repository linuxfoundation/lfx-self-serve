// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  SOCIAL_AUTH_CANCELLED_ERROR,
  SOCIAL_CONNECT_ALREADY_LINKED_ERROR,
  SOCIAL_CONNECT_LINKED_STATUSES,
  TRAVEL_FUND_GITHUB_CONNECT_RETURN_PATH,
  TRAVEL_FUND_PENDING_APPLICATION_KEY,
  TRAVEL_FUND_PENDING_APPLICATION_TTL_MS,
  TRAVEL_FUND_PENDING_OMITTED_FIELDS,
  TRAVEL_FUND_STEP_ORDER,
} from '@lfx-one/shared/constants';
import { TravelFundAboutMe, TravelFundGithubConnectOutcome, TravelFundPendingApplication } from '@lfx-one/shared/interfaces';

/**
 * The browser's sessionStorage, or null when the browser refuses it: reading `window.sessionStorage` itself
 * throws when site storage is blocked, so a caller can't reach the helpers' own guards without this. Browser only.
 */
export function browserSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Where Connect GitHub sends the browser: the existing social linking flow, back to My Events. */
export function buildTravelFundGithubConnectUrl(): string {
  return `/api/profile/identities/social/connect?provider=github&returnTo=${encodeURIComponent(TRAVEL_FUND_GITHUB_CONNECT_RETURN_PATH)}`;
}

/** The About Me answers worth keeping across the redirect: everything but the omitted fields. */
export function toPendingAboutMe(aboutMe: TravelFundAboutMe): Partial<TravelFundAboutMe> {
  return Object.fromEntries(
    Object.entries(aboutMe).filter(([field]) => !(TRAVEL_FUND_PENDING_OMITTED_FIELDS as readonly string[]).includes(field))
  ) as Partial<TravelFundAboutMe>;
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
 * Reads and clears the saved application. One past the TTL, saved by anyone other than `ownerSub`, or
 * that doesn't parse into the expected shape is dropped, so an abandoned connect never reopens a stale
 * form, nor another person's answers in a shared tab.
 */
export function takePendingTravelFundApplication(
  storage: Storage,
  ownerSub: string | null | undefined,
  now: number = Date.now()
): TravelFundPendingApplication | null {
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
    if (!ownerSub || parsed.ownerSub !== ownerSub) return null;
    if (typeof savedAt !== 'number' || now - savedAt > TRAVEL_FUND_PENDING_APPLICATION_TTL_MS || now < savedAt) return null;
    if (typeof eventId !== 'string' || !eventId) return null;
    if (!step || !TRAVEL_FUND_STEP_ORDER.includes(step)) return null;
    if (!aboutMe || typeof aboutMe !== 'object') return null;
    return parsed as TravelFundPendingApplication;
  } catch {
    return null;
  }
}

/**
 * How the GitHub connect ended, read from the callback's query params. A cancelled sign-in is not a failure, and a
 * GitHub account that belongs to another LFX account gets its own outcome, since trying again can't fix it.
 */
export function githubConnectOutcomeFrom(error: string | null, success: string | null): TravelFundGithubConnectOutcome {
  if (error === SOCIAL_AUTH_CANCELLED_ERROR) return 'none';
  if (error === SOCIAL_CONNECT_ALREADY_LINKED_ERROR) return 'already-linked';
  if (error) return 'failed';
  if (success && SOCIAL_CONNECT_LINKED_STATUSES.has(success)) return 'linked';
  return 'none';
}
