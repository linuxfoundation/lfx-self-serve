// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  REDDIT_EVENT_TRACKER_TYPES,
  REDDIT_EVENT_TRACKER_URL_MAX_LENGTH,
  REDDIT_EVENT_TRACKERS_FIELD,
  REDDIT_MAX_EVENT_TRACKERS,
} from '../constants/campaign.constants';
import type { RedditConfigRefusal, RedditEventTracker, RedditEventTrackerType } from '../interfaces/campaign.interface';
import { googleAdsToUpperCode } from './campaign-google-assets.utils';
import { foldKey } from './campaign-linkedin-config.utils';
import { goTrimSpace } from './campaign-linkedin.utils';
import { goDestinationUrlParts } from './campaign-reddit-utm.utils';

/**
 * Reddit third-party trackers on create (D14): `redditConfig.eventTrackers`, sent on every ad the create makes. Held to
 * campaign-service's `checkRedditEventTrackers` (`internal/dispatch/reddit_event_trackers.go`) and `ValidateEventTrackers`
 * (`internal/platform/reddit/event_trackers.go`, #861), so a create campaign-service would refuse from the config alone
 * is refused here first. Whether Reddit accepts each URL's domain is campaign-service's own read (GET
 * /third_party_trackers), so its refusal for that passes through. A repeated tracker is not refused, as campaign-service
 * does not refuse it. Messages name trackers by position and never echo a URL, which can carry a measurement provider's
 * account parameters.
 */

const KEY = 'eventTrackers';
const SHAPE = 'Send the trackers as a list of {"type": "CLICK" or "VIEW", "url": an https URL}.';

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** A different spelling of `key` in `record`: campaign-service decodes keys ignoring case, Unicode folds included. */
function hasCaseVariant(record: Record<string, unknown>, key: string): boolean {
  return Object.keys(record).some((other) => other !== key && foldKey(other) === foldKey(key));
}

function isTrackerType(value: string): value is RedditEventTrackerType {
  return (REDDIT_EVENT_TRACKER_TYPES as readonly string[]).includes(value);
}

/**
 * A text field as campaign-service decodes it into a struct, or `null` where that decode fails. campaign-service
 * re-marshals the config first, which sorts each object's keys, then `encoding/json` matches keys ignoring case: each
 * spelling is applied in sorted order, so the last one wins. A `null` value leaves the field as it was, and a value that is
 * not text fails the decode, whichever spelling carries it. `''` when no spelling sets it.
 */
function goDecodedText(entry: Record<string, unknown>, key: string): string | null {
  let decoded = '';
  for (const spelling of Object.keys(entry)
    .filter((other) => foldKey(other) === foldKey(key))
    .sort()) {
    const value = entry[spelling];
    if (value === null) continue;
    if (typeof value !== 'string') return null;
    decoded = value;
  }
  return decoded;
}

/**
 * An entry as campaign-service's decode into `[]EventTracker` reads it ({@link goDecodedText}), or `null` where that
 * decode fails. A `null` entry reads as a blank tracker.
 */
function decodedEntry(value: unknown): { type: string; url: string } | null {
  if (value === null) return { type: '', url: '' };
  const entry = plainRecord(value);
  if (!entry) return null;
  const type = goDecodedText(entry, 'type');
  const url = goDecodedText(entry, 'url');
  return type === null || url === null ? null : { type, url };
}

/**
 * Why a tracker URL is refused, or `null`, as `ValidateEventTrackers` checks it: trimmed, not blank, at most
 * `REDDIT_EVENT_TRACKER_URL_MAX_LENGTH` characters, read by Go's `url.Parse` as `https` with a host, and with no user
 * info (even an empty one, as in `https://@host`).
 */
export function redditEventTrackerUrlRefusal(value: string): string | null {
  const url = goTrimSpace(value);
  if (url === '') return "Enter the tracker's URL.";
  if ([...url].length > REDDIT_EVENT_TRACKER_URL_MAX_LENGTH) return `The tracker URL is longer than ${REDDIT_EVENT_TRACKER_URL_MAX_LENGTH} characters.`;
  const parts = goDestinationUrlParts(url);
  if (parts === null || parts.scheme !== 'https' || parts.hostname === '') return 'The tracker URL must be a full https:// address.';
  if (parts.hasUser) return 'The tracker URL must not contain a user name or password.';
  return null;
}

/**
 * Why the create route refuses `raw`'s third-party trackers, or `null`. Typed runtime checks, since the route forwards
 * `redditConfig` as it comes. In campaign-service's order: a case variant of the key, whatever the flag; a value that is
 * not a list of `{type, url}` (each entry's keys read as campaign-service decodes them, any case, the last in sorted order winning; `null`
 * included, since a field that is sent must mean something); an empty list; the
 * field while this deployment cannot send it (`enabled`), refused, never dropped; more than 10 trackers; then each
 * tracker's type (CLICK or VIEW, any case) and URL ({@link redditEventTrackerUrlRefusal}). Absent, nothing is checked.
 */
export function redditEventTrackersRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  const config = plainRecord(raw);
  if (!config) return null;
  const field = REDDIT_EVENT_TRACKERS_FIELD;
  if (hasCaseVariant(config, KEY)) return { field, message: `Send the trackers as "${KEY}", spelled exactly.` };
  if (!(KEY in config) || config[KEY] === undefined) return null;
  const value = config[KEY];
  if (!Array.isArray(value)) return { field, message: SHAPE };
  const entries = value.map(decodedEntry);
  if (entries.includes(null)) return { field, message: SHAPE };
  if (entries.length === 0) return { field, message: 'An empty tracker list is refused. Omit it to send no trackers.' };
  if (!enabled) return { field, message: 'Reddit third-party trackers are not enabled on this deployment. Remove them and create again.' };
  if (entries.length > REDDIT_MAX_EVENT_TRACKERS) return { field, message: `Add at most ${REDDIT_MAX_EVENT_TRACKERS} trackers.` };
  for (const [i, entry] of entries.entries()) {
    const { type, url } = entry as { type: string; url: string };
    if (!isTrackerType(googleAdsToUpperCode(goTrimSpace(type)))) return { field, message: `Tracker ${i + 1}'s type must be CLICK or VIEW.` };
    const refusal = redditEventTrackerUrlRefusal(url);
    if (refusal !== null) return { field, message: `Tracker ${i + 1}: ${refusal}` };
  }
  return null;
}

// === The Implement tab's tracker editor (D14) ===

/** The `redditConfig` key a create carries: only on an explicit yes from `redditEventTrackersEnabled` and with a tracker, each URL trimmed. */
export function redditEventTrackersField(trackers: readonly RedditEventTracker[], enabled: boolean | null): { eventTrackers?: RedditEventTracker[] } {
  return enabled === true && trackers.length > 0 ? { eventTrackers: trackers.map((tracker) => ({ type: tracker.type, url: goTrimSpace(tracker.url) })) } : {};
}

/** Why Create is held for the trackers, or `null`: {@link redditEventTrackersRefusal} with the flag on, run only when the list is sent. */
export function redditEventTrackersDraftRefusal(trackers: readonly RedditEventTracker[], enabled: boolean | null): string | null {
  const field = redditEventTrackersField(trackers, enabled);
  return field.eventTrackers === undefined ? null : (redditEventTrackersRefusal(field, true)?.message ?? null);
}

/** A stored draft list as the editor holds it: each entry with a known type and a text URL, else `undefined` (the empty list stands). */
export function redditEventTrackersFromDraft(value: unknown): RedditEventTracker[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const trackers = value.flatMap((entry) => {
    const record = plainRecord(entry);
    const type = record?.['type'];
    const url = record?.['url'];
    return typeof type === 'string' && isTrackerType(type) && typeof url === 'string' ? [{ type, url }] : [];
  });
  return trackers.slice(0, REDDIT_MAX_EVENT_TRACKERS);
}
