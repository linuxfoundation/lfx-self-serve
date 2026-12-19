// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_STATUS_DELETED, CAMPAIGN_UNAVAILABLE_REASONS } from '../constants/campaign.constants';
import {
  REDDIT_TARGETING_READ_FAILURE_FALLBACK,
  REDDIT_TARGETING_UPDATE_ADOPTED_REASON,
  REDDIT_TARGETING_UPDATE_EXCLUDED_DIFFER_WARNING,
  REDDIT_TARGETING_UPDATE_GEO_DIFFER_WARNING,
  REDDIT_TARGETING_UPDATE_LIMITS,
  REDDIT_TARGETING_UPDATE_MEMBER_LABELS,
  REDDIT_TARGETING_UPDATE_MEMBERS,
  REDDIT_TARGETING_UPDATE_NO_CHANGE,
  REDDIT_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK,
  REDDIT_TARGETING_UPDATE_UNPROVISIONED_REASON,
  REDDIT_TARGETING_UPDATE_VERIFY_ADVICE,
} from '../constants/campaign-reddit-targeting-update.constants';
import type { CampaignIndexDoc } from '../interfaces/campaign.interface';
import type {
  RedditTargetingReadState,
  RedditTargetingUpdateBody,
  RedditTargetingUpdateDraft,
  RedditTargetingUpdateMember,
  RedditTargetingUpdateMemberState,
  RedditTargetingUpdateRefusal,
  RedditTargetingUpdateStart,
} from '../interfaces/campaign-reddit-targeting-update.interface';
import { campaignEtagVersion } from './campaign.utils';

/**
 * Changing a live Reddit campaign's targeting from the Optimize tab (#7525), through the Reddit arm of campaign-service's
 * `update-campaign-targeting` (linuxfoundation/lfx-v2-campaign-service#909), opened on its read (#912).
 *
 * The rules mirror campaign-service's `RedditTargetingUpdate`: communities 1 to 100 names (an `r/` prefix dropped),
 * interests 0 to 200 ids of at most 100 characters, at least one location and at most 300, at most 100 excluded
 * locations. A member left out is left as Reddit holds it; `[]` clears interests or excluded locations. Campaign-service
 * decides the rest (which locations its flags allow, values Reddit does not offer) and its message passes through.
 *
 * Campaign-only: NOT re-exported from the utils barrel, which is on the eager path (#7522). Deep-import
 * `@lfx-one/shared/utils/campaign-reddit-targeting-update.utils`.
 */

/** The body member each draft list fills. */
const DRAFT_KEYS: Record<RedditTargetingUpdateMember, keyof RedditTargetingUpdateDraft> = {
  communities: 'communities',
  interests: 'interests',
  geolocations: 'geolocations',
  excluded_geolocations: 'excludedGeolocations',
};

/** The members campaign-service lets a change clear with `[]`. */
const CLEARABLE: ReadonlySet<RedditTargetingUpdateMember> = new Set(['interests', 'excluded_geolocations']);

/** A community as campaign-service holds it: trimmed, any `r/` (or `/r/`) prefix dropped. */
export function redditTargetingCommunityEntry(raw: string): string {
  return raw
    .trim()
    .replace(/^\/?r\//i, '')
    .trim();
}

/** A location as campaign-service holds it: trimmed and upper-cased. */
export function redditTargetingLocationEntry(raw: string): string {
  return raw.trim().toUpperCase();
}

/** One entry of `member` as it is compared and sent. */
function entryOf(member: RedditTargetingUpdateMember, raw: string): string {
  if (member === 'communities') return redditTargetingCommunityEntry(raw);
  if (member === 'interests') return raw.trim();
  return redditTargetingLocationEntry(raw);
}

/**
 * The key two entries are the same by: communities ignore case, as campaign-service drops case-insensitive duplicates;
 * interests are compared exactly, since campaign-service drops exact duplicates only; locations are upper-cased already.
 */
function keyOf(member: RedditTargetingUpdateMember, raw: string): string {
  const entry = entryOf(member, raw);
  return member === 'communities' ? entry.toLowerCase() : entry;
}

/** `values` as `member` sends them: each normalized, blanks dropped, repeats ({@link keyOf}) dropped (first kept). */
export function redditTargetingMemberValues(member: RedditTargetingUpdateMember, values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const entry = entryOf(member, raw);
    const key = keyOf(member, entry);
    if (entry === '' || seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
}

/** Whether two lists of `member` hold the same entries, in any order. */
function sameEntries(member: RedditTargetingUpdateMember, a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(redditTargetingMemberValues(member, a).map((entry) => keyOf(member, entry)));
  const right = new Set(redditTargetingMemberValues(member, b).map((entry) => keyOf(member, entry)));
  return left.size === right.size && [...left].every((key) => right.has(key));
}

function stringList(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string') ? (value as string[]) : null;
}

/**
 * What the panel opens on from a `GET .../targeting` answer, or `null` when it is not a Reddit read (no
 * `reddit_targeting`, a list that is not text, a missing version). The ETag is the header's, else `"<version>"`.
 */
export function redditTargetingUpdateStartFromRead(raw: unknown): RedditTargetingUpdateStart | null {
  if (!raw || typeof raw !== 'object') return null;
  const read = raw as { version?: unknown; etag?: unknown; reddit_targeting?: unknown; not_editable_reason?: unknown };
  const targeting = read.reddit_targeting as Record<string, unknown> | undefined;
  if (!targeting || typeof targeting !== 'object' || typeof read.version !== 'number') return null;
  const lists: Partial<Record<RedditTargetingUpdateMember, string[]>> = {};
  for (const member of REDDIT_TARGETING_UPDATE_MEMBERS) {
    const list = stringList(targeting[member] ?? []);
    if (list === null) return null;
    lists[member] = list;
  }
  const reasons = (targeting['not_editable_reasons'] ?? {}) as Partial<Record<RedditTargetingUpdateMember, unknown>>;
  const members = {} as Record<RedditTargetingUpdateMember, RedditTargetingUpdateMemberState>;
  for (const member of REDDIT_TARGETING_UPDATE_MEMBERS) {
    const editable = targeting[`${member}_editable`] === true;
    const reason = typeof reasons[member] === 'string' && (reasons[member] as string).trim() !== '' ? (reasons[member] as string) : '';
    let warning = '';
    if (editable && member === 'geolocations' && targeting['geolocations_differ'] === true) warning = REDDIT_TARGETING_UPDATE_GEO_DIFFER_WARNING;
    if (editable && member === 'excluded_geolocations' && targeting['excluded_geolocations_differ'] === true) {
      warning = REDDIT_TARGETING_UPDATE_EXCLUDED_DIFFER_WARNING;
    }
    members[member] = {
      member,
      label: REDDIT_TARGETING_UPDATE_MEMBER_LABELS[member],
      editable,
      reason: editable ? '' : reason || REDDIT_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK,
      warning,
    };
  }
  const anyEditable = REDDIT_TARGETING_UPDATE_MEMBERS.some((member) => members[member].editable);
  const topReason = typeof read.not_editable_reason === 'string' && read.not_editable_reason.trim() !== '' ? read.not_editable_reason : '';
  return {
    etag: typeof read.etag === 'string' && read.etag !== '' ? read.etag : `"${read.version}"`,
    draft: {
      communities: [...(lists.communities ?? [])],
      interests: [...(lists.interests ?? [])],
      geolocations: [...(lists.geolocations ?? [])],
      excludedGeolocations: [...(lists.excluded_geolocations ?? [])],
    },
    members,
    notEditableReason: anyEditable ? '' : topReason || REDDIT_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK,
  };
}

/**
 * The `reddit_targeting` a save sends: only the editable members the operator changed, each normalized. A cleared
 * clearable member goes as `[]`; a non-editable member is never sent, whatever the draft holds.
 */
export function redditTargetingUpdateBody(start: RedditTargetingUpdateStart, draft: RedditTargetingUpdateDraft): RedditTargetingUpdateBody {
  const body: RedditTargetingUpdateBody = {};
  for (const member of REDDIT_TARGETING_UPDATE_MEMBERS) {
    if (!start.members[member].editable) continue;
    const key = DRAFT_KEYS[member];
    if (sameEntries(member, start.draft[key], draft[key])) continue;
    body[member] = redditTargetingMemberValues(member, draft[key]);
  }
  return body;
}

/** The members a body changes, by label, for the confirm step. */
export function redditTargetingUpdateChangedLabels(body: RedditTargetingUpdateBody): string[] {
  return REDDIT_TARGETING_UPDATE_MEMBERS.filter((member) => body[member] !== undefined).map((member) => REDDIT_TARGETING_UPDATE_MEMBER_LABELS[member]);
}

/** Why one member's list cannot go, or `null`. Messages never echo a value. */
function memberRefusal(member: RedditTargetingUpdateMember, values: string[]): string | null {
  const label = REDDIT_TARGETING_UPDATE_MEMBER_LABELS[member];
  const limits = REDDIT_TARGETING_UPDATE_LIMITS;
  if (values.length === 0 && !CLEARABLE.has(member)) {
    return member === 'communities' ? 'Keep at least one community: Reddit cannot clear them.' : 'Keep at least one location: Reddit cannot clear them.';
  }
  const max = {
    communities: limits.communities,
    interests: limits.interests,
    geolocations: limits.geolocations,
    excluded_geolocations: limits.excludedGeolocations,
  }[member];
  if (values.length > max) return `${label}: at most ${max}.`;
  if (member === 'communities' && values.some((value) => !/^[A-Za-z0-9_]{2,21}$/.test(value))) {
    return 'A community is not a subreddit name: 2 to 21 letters, digits or underscores, optionally after r/.';
  }
  if (member === 'interests' && values.some((value) => value.length > limits.interestLength)) {
    return `An interest is longer than ${limits.interestLength} characters.`;
  }
  if ((member === 'geolocations' || member === 'excluded_geolocations') && values.some((value) => value.length > limits.locationLength || /\s/.test(value))) {
    return `${label}: a location is not a country code or a Reddit location id.`;
  }
  return null;
}

/**
 * The `reddit_targeting` of a BFF request, normalized for sending, or a refusal: not an object, an unknown member, a
 * member that is not a list of text, a list the rules refuse, a location both targeted and excluded, or nothing to send.
 * A `null` member counts as absent, as campaign-service reads it.
 */
export function redditTargetingUpdateBodyFromRequest(raw: unknown): { body: RedditTargetingUpdateBody } | { refusal: RedditTargetingUpdateRefusal } {
  const field = 'redditTargeting';
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { refusal: { field, message: 'redditTargeting must be an object.' } };
  const source = raw as Record<string, unknown>;
  const unknown = Object.keys(source).find((key) => !(REDDIT_TARGETING_UPDATE_MEMBERS as readonly string[]).includes(key));
  if (unknown !== undefined) {
    return { refusal: { field, message: 'redditTargeting takes only communities, interests, geolocations and excluded_geolocations.' } };
  }
  const body: RedditTargetingUpdateBody = {};
  for (const member of REDDIT_TARGETING_UPDATE_MEMBERS) {
    const value = source[member];
    if (value === undefined || value === null) continue;
    const list = stringList(value);
    if (list === null) return { refusal: { field: `${field}.${member}`, message: `${member} must be a list of text.` } };
    // A blank entry is refused, not dropped: dropping it could turn `['   ']` into `[]`, which clears interests or exclusions.
    if (list.some((entry) => entryOf(member, entry) === '')) {
      return { refusal: { field: `${field}.${member}`, message: `${REDDIT_TARGETING_UPDATE_MEMBER_LABELS[member]}: an entry is blank.` } };
    }
    const values = redditTargetingMemberValues(member, list);
    const refusal = memberRefusal(member, values);
    if (refusal !== null) return { refusal: { field: `${field}.${member}`, message: refusal } };
    body[member] = values;
  }
  if (Object.keys(body).length === 0)
    return { refusal: { field, message: 'Change at least one of communities, interests, geolocations or excluded_geolocations.' } };
  const excluded = new Set(body.excluded_geolocations ?? []);
  if ((body.geolocations ?? []).some((code) => excluded.has(code))) {
    return { refusal: { field: `${field}.excluded_geolocations`, message: 'A location cannot be both targeted and excluded.' } };
  }
  return { body };
}

/**
 * Why the panel's draft cannot be saved, or `null`: nothing changed, a changed list the rules refuse, or a location both
 * targeted and excluded once the change is applied.
 */
export function redditTargetingUpdateDraftRefusal(start: RedditTargetingUpdateStart, draft: RedditTargetingUpdateDraft): string | null {
  const body = redditTargetingUpdateBody(start, draft);
  if (Object.keys(body).length === 0) return REDDIT_TARGETING_UPDATE_NO_CHANGE;
  for (const member of REDDIT_TARGETING_UPDATE_MEMBERS) {
    const values = body[member];
    if (values === undefined) continue;
    const refusal = memberRefusal(member, values);
    if (refusal !== null) return refusal;
  }
  // Only a change that sends a location list can make one overlap: campaign-service compares the lists sent, and an edit
  // of communities or interests alone leaves the locations (which may differ across ad groups) as they are.
  if (body.geolocations === undefined && body.excluded_geolocations === undefined) return null;
  const targeted = redditTargetingMemberValues('geolocations', body.geolocations ?? start.draft.geolocations);
  const excluded = new Set(redditTargetingMemberValues('excluded_geolocations', body.excluded_geolocations ?? start.draft.excludedGeolocations));
  if (targeted.some((code) => excluded.has(code))) return 'A location cannot be both targeted and excluded.';
  return null;
}

/**
 * Whether a write on the row since the panel's read moved the row's ETag past the read's, so Save would send lists made
 * against old targeting. An ETag without a version is never stale: campaign-service's If-Match still guards it.
 */
export function redditTargetingUpdateReadStale(readEtag: string, rowEtag: string | null | undefined): boolean {
  const read = campaignEtagVersion(readEtag);
  const latest = campaignEtagVersion(rowEtag);
  return read !== null && latest !== null && latest > read;
}

/**
 * Why a Reddit row offers no targeting change, or `''`: not created on Reddit yet, adopted (campaign-service answers 409:
 * it recorded no ad group), or deleted. Every other refusal is campaign-service's to make.
 */
export function redditTargetingUpdateUnavailableReason(campaign: Pick<CampaignIndexDoc, 'platform_campaign_id' | 'adopted'>, status: string): string {
  if (typeof campaign.platform_campaign_id !== 'string' || campaign.platform_campaign_id.trim() === '') return REDDIT_TARGETING_UPDATE_UNPROVISIONED_REASON;
  if (campaign.adopted === true) return REDDIT_TARGETING_UPDATE_ADOPTED_REASON;
  if (status === CAMPAIGN_STATUS_DELETED) return CAMPAIGN_UNAVAILABLE_REASONS[CAMPAIGN_STATUS_DELETED];
  return '';
}

/**
 * The panel's state after a failed read (#912): campaign-service's 409 (adopted, an ad group it cannot read) is a
 * not-editable state with its reason, not a crash; any other definite refusal shows its message; the rest (no answer,
 * a 5xx, a refusal with no message) is the retry fallback.
 */
export function redditTargetingReadFailureState(status: number, message: string | undefined): RedditTargetingReadState {
  const text = message?.trim() ? message.trim() : '';
  if (status === 409) return { status: 'not-editable', start: null, message: text || REDDIT_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK };
  const definite = status >= 400 && status < 500 && status !== 408;
  return { status: 'failed', start: null, message: definite && text ? text : REDDIT_TARGETING_READ_FAILURE_FALLBACK };
}

/** An unconfirmed message that says to verify in Reddit Ads Manager, adding the advice once. */
export function redditTargetingUpdateWithVerifyAdvice(message: string): string {
  return message.toLowerCase().includes('reddit ads manager') ? message : `${message} ${REDDIT_TARGETING_UPDATE_VERIFY_ADVICE}`;
}
