// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MAX_REDDIT_CUSTOM_AUDIENCE_IDS, REDDIT_CUSTOM_AUDIENCE_ID_PATTERN } from '../constants/campaign.constants';
import {
  MAX_REDDIT_RETARGETING_AUDIENCE_NAME_LENGTH,
  MAX_REDDIT_RETARGETING_CAMPAIGN_IDS,
  MAX_REDDIT_RETARGETING_LOOKBACK_DAYS,
  REDDIT_RETARGETING_AUDIENCE_CREATE_FAILURE_FALLBACK,
  REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED,
  REDDIT_RETARGETING_AUDIENCE_TYPES,
  REDDIT_RETARGETING_CAMPAIGN_ID_PATTERN,
  REDDIT_RETARGETING_CONVERSION_EVENTS,
  REDDIT_RETARGETING_TRACKING_TYPES,
} from '../constants/campaign-reddit-retargeting-audience.constants';
import type {
  CampaignServiceRedditRetargetingAudienceCreate,
  RedditRetargetingAudienceCheck,
  RedditRetargetingAudienceCreateFailure,
  RedditCustomAudiencePickerMemory,
  RedditCustomAudienceListRead,
  RedditRetargetingAudienceCreateLock,
  RedditRetargetingAudienceCreateLockOutcome,
  RedditRetargetingAudienceCreateRequest,
  RedditRetargetingAudienceDraft,
  RedditRetargetingAudienceResult,
  RedditRetargetingAudienceType,
} from '../interfaces/campaign-reddit-retargeting-audience.interface';
import type { RedditCustomAudienceOption, RedditCustomAudiencePickerState, RedditCustomAudiencesDraft } from '../interfaces/campaign.interface';
import { redditCustomAudienceAddRefusal } from './campaign-reddit-custom-audiences.utils';

/**
 * Creating a Reddit retargeting audience from the custom-audience picker (#7567), through campaign-service's
 * `create-reddit-ads-retargeting-audience` (linuxfoundation/lfx-v2-campaign-service#951). The form and the BFF route run
 * the same check, `redditRetargetingAudienceCheck`, which mirrors campaign-service's `reddit.NormalizeRetargetingAudience`
 * rule for rule and in its order, so a create that would be refused is never sent. A refusal names the field and, for a
 * list, the position, never the value.
 */

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function refuse(field: string, error: string): RedditRetargetingAudienceCheck {
  return { request: null, field, error };
}

/** Whether `value` holds a control character: Go's `unicode.IsControl`, the C0 and C1 ranges and DEL. */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

/** Whether `value` holds a lone UTF-16 surrogate, which is not valid UTF-8 on the wire (Go's `utf8.ValidString`). */
function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function isAudienceType(value: unknown): value is RedditRetargetingAudienceType {
  return typeof value === 'string' && (REDDIT_RETARGETING_AUDIENCE_TYPES as readonly string[]).includes(value);
}

/** A list field as sent: absent is empty; anything but an array of strings is refused with `null`. */
function stringList(value: unknown): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) return null;
  return value as string[];
}

/** `checkEnumList`: one or more distinct values, each one of `allowed`; `null` when it passes. */
function enumListRefusal(label: string, values: string[], allowed: readonly string[]): string | null {
  if (values.length === 0) return `Choose at least one ${label}.`;
  const seen = new Set<string>();
  for (let i = 0; i < values.length; i++) {
    if (!allowed.includes(values[i])) return `The ${label} in position ${i + 1} is not one Reddit offers.`;
    if (seen.has(values[i])) return `The ${label} in position ${i + 1} repeats an earlier one.`;
    seen.add(values[i]);
  }
  return null;
}

function lookbackRefusal(type: RedditRetargetingAudienceType, days: unknown): string | null {
  const max = MAX_REDDIT_RETARGETING_LOOKBACK_DAYS[type];
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > max) return `Enter a lookback of 1 to ${max} days.`;
  return null;
}

/**
 * A create body (the BFF route's `req.body`, or what `redditRetargetingAudienceDraftCheck` builds) checked against every
 * rule campaign-service applies before it contacts Reddit: the name 1–100 characters after trimming with no control
 * character; the type; for PIXEL_RETARGETING no engagement fields, a lookback of 1–90 days and 1+ distinct conversion
 * events; for ENGAGEMENT_RETARGETING no conversion events, a lookback of 1–180 days, 1+ distinct tracking types and 1–500
 * distinct campaign ids. Returns the request to send, with the name trimmed and only the type's own lists, or the field
 * that fails and why. Lists are compared exactly, never trimmed or case-folded.
 */
export function redditRetargetingAudienceCheck(body: unknown): RedditRetargetingAudienceCheck {
  const raw = plainRecord(body);
  if (!raw) return refuse('body', 'Send the audience as a JSON object.');
  const name = raw['name'];
  if (typeof name !== 'string') return refuse('name', 'Enter an audience name.');
  if (hasLoneSurrogate(name)) return refuse('name', 'The audience name holds a character Reddit cannot store.');
  if (hasControlCharacter(name)) return refuse('name', 'The audience name cannot hold tabs, line breaks or other control characters.');
  const trimmed = name.trim();
  if (trimmed === '' || [...trimmed].length > MAX_REDDIT_RETARGETING_AUDIENCE_NAME_LENGTH) {
    return refuse('name', `Enter an audience name of 1 to ${MAX_REDDIT_RETARGETING_AUDIENCE_NAME_LENGTH} characters.`);
  }
  const type = raw['type'];
  if (!isAudienceType(type)) return refuse('type', `Choose the audience type: ${REDDIT_RETARGETING_AUDIENCE_TYPES.join(' or ')}.`);
  const conversionEvents = stringList(raw['conversionEvents']);
  if (conversionEvents === null) return refuse('conversionEvents', 'Send the conversion events as a list.');
  const trackingTypes = stringList(raw['trackingTypes']);
  if (trackingTypes === null) return refuse('trackingTypes', 'Send the engagement types as a list.');
  const campaignIds = stringList(raw['campaignIds']);
  if (campaignIds === null) return refuse('campaignIds', 'Send the campaign ids as a list.');
  const days = raw['lookbackWindowDays'];

  if (type === 'PIXEL_RETARGETING') {
    if (trackingTypes.length > 0 || campaignIds.length > 0) {
      return refuse(trackingTypes.length > 0 ? 'trackingTypes' : 'campaignIds', 'Engagement types and campaign ids belong to an engagement audience only.');
    }
    const lookback = lookbackRefusal(type, days);
    if (lookback) return refuse('lookbackWindowDays', lookback);
    const events = enumListRefusal('conversion event', conversionEvents, REDDIT_RETARGETING_CONVERSION_EVENTS);
    if (events) return refuse('conversionEvents', events);
    return {
      request: {
        name: trimmed,
        type,
        lookbackWindowDays: days as number,
        conversionEvents: conversionEvents as RedditRetargetingAudienceCreateRequest['conversionEvents'],
      },
      field: null,
      error: null,
    };
  }

  if (conversionEvents.length > 0) return refuse('conversionEvents', 'Conversion events belong to a website-visitor audience only.');
  const lookback = lookbackRefusal(type, days);
  if (lookback) return refuse('lookbackWindowDays', lookback);
  const tracking = enumListRefusal('engagement type', trackingTypes, REDDIT_RETARGETING_TRACKING_TYPES);
  if (tracking) return refuse('trackingTypes', tracking);
  if (campaignIds.length === 0 || campaignIds.length > MAX_REDDIT_RETARGETING_CAMPAIGN_IDS) {
    return refuse('campaignIds', `Enter 1 to ${MAX_REDDIT_RETARGETING_CAMPAIGN_IDS} Reddit campaign ids.`);
  }
  const seen = new Set<string>();
  for (let i = 0; i < campaignIds.length; i++) {
    if (!REDDIT_RETARGETING_CAMPAIGN_ID_PATTERN.test(campaignIds[i])) {
      return refuse('campaignIds', `Campaign id ${i + 1} is not a Reddit campaign id (1 to 64 letters, digits or underscores).`);
    }
    if (seen.has(campaignIds[i])) return refuse('campaignIds', `Campaign id ${i + 1} repeats an earlier one.`);
    seen.add(campaignIds[i]);
  }
  return {
    request: {
      name: trimmed,
      type,
      lookbackWindowDays: days as number,
      trackingTypes: trackingTypes as RedditRetargetingAudienceCreateRequest['trackingTypes'],
      campaignIds,
    },
    field: null,
    error: null,
  };
}

/**
 * The form checked as `redditRetargetingAudienceCheck` checks the BFF body. Only the chosen type's fields are read, so a
 * choice made under the other type is kept on screen but never sent. The lookback must be whole digits; campaign ids are
 * split on commas, spaces and line breaks.
 */
export function redditRetargetingAudienceDraftCheck(draft: RedditRetargetingAudienceDraft): RedditRetargetingAudienceCheck {
  const typed = draft.lookbackWindowDays.trim();
  const lookbackWindowDays = /^\d{1,4}$/.test(typed) ? Number(typed) : Number.NaN;
  const base = { name: draft.name, type: draft.type, lookbackWindowDays };
  if (draft.type === 'PIXEL_RETARGETING') return redditRetargetingAudienceCheck({ ...base, conversionEvents: draft.conversionEvents });
  const campaignIds = draft.campaignIds.split(/[\s,]+/).filter((id) => id !== '');
  return redditRetargetingAudienceCheck({ ...base, trackingTypes: draft.trackingTypes, campaignIds });
}

/** A checked request as campaign-service's payload, snake-cased, carrying only the type's own lists. */
export function redditRetargetingAudienceCreatePayload(request: RedditRetargetingAudienceCreateRequest): CampaignServiceRedditRetargetingAudienceCreate {
  const payload: CampaignServiceRedditRetargetingAudienceCreate = {
    name: request.name,
    type: request.type,
    lookback_window_days: request.lookbackWindowDays,
  };
  if (request.type === 'PIXEL_RETARGETING') return { ...payload, conversion_events: request.conversionEvents ?? [] };
  return { ...payload, tracking_types: request.trackingTypes ?? [], campaign_ids: request.campaignIds ?? [] };
}

/**
 * campaign-service's 201 answer camel-cased, or `null` when it cannot be read: no object, an id outside the form
 * `customAudienceIds` takes, or no name or type. A `null` after a 201 means the audience may exist, so the route answers
 * it as unconfirmed rather than as a refusal. A blank or absent status is `null`.
 */
export function redditRetargetingAudienceFromPayload(payload: unknown): RedditRetargetingAudienceResult | null {
  const body = plainRecord(payload);
  if (!body) return null;
  const { account_id: accountId, id, name, type, status } = body;
  if (typeof id !== 'string' || !REDDIT_CUSTOM_AUDIENCE_ID_PATTERN.test(id) || typeof name !== 'string' || typeof type !== 'string') return null;
  return {
    accountId: typeof accountId === 'string' ? accountId : '',
    id,
    name,
    type,
    status: typeof status === 'string' && status.trim() !== '' ? status.trim() : null,
  };
}

/** The created audience as a picker row, so it is labelled before the list is read again. Reddit has not sized it yet. */
export function redditRetargetingAudienceOption(result: RedditRetargetingAudienceResult): RedditCustomAudienceOption {
  return { id: result.id, name: result.name, type: result.type, status: result.status ?? '', sizeLower: null, sizeUpper: null };
}

/**
 * What a failed create tells the operator, from its HTTP status (0 when no answer came), whether the body is the BFF's
 * own error envelope, and the server's message, if one could be read. Only a definite refusal (a 4xx other than a 408
 * timeout or a 429, in the BFF's envelope) proves nothing was created: its message is shown and the form can be fixed
 * and sent again. Anything else (a 408, a 429, a 5xx including campaign-service's 503 and the BFF's 502 for an unreadable
 * 201, a 4xx a proxy wrote, or no answer) means Reddit may have made it: the fixed unconfirmed message, and no retry.
 */
export function redditRetargetingAudienceCreateFailure(status: number, envelope: boolean, message: string | null): RedditRetargetingAudienceCreateFailure {
  if (envelope && status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return { state: 'failed', message: message?.trim() || REDDIT_RETARGETING_AUDIENCE_CREATE_FAILURE_FALLBACK };
  }
  return { state: 'unconfirmed', message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED };
}

/**
 * Why "Create audience" is held, or `null`. A created audience is added to the targeted list, so while that list holds
 * `MAX_REDDIT_CUSTOM_AUDIENCE_IDS` a create would leave the new audience on Reddit but outside the campaign. Checked
 * before the create is sent.
 */
export function redditRetargetingAudienceCreateCapacityRefusal(audiences: RedditCustomAudiencesDraft): string | null {
  if (audiences.customAudienceIds.length < MAX_REDDIT_CUSTOM_AUDIENCE_IDS) return null;
  return `The targeted audiences already hold ${MAX_REDDIT_CUSTOM_AUDIENCE_IDS}. Remove one before you create an audience, so it can be added.`;
}

/**
 * Why a created audience could not be added to the targeted list, or `null` when it can (`redditCustomAudienceAddRefusal`),
 * for example when the list filled while the create was in flight. The audience exists on Reddit, so the message names
 * it and says how to add it, rather than dropping it silently.
 */
export function redditCreatedAudienceAddRefusal(audiences: RedditCustomAudiencesDraft, audience: RedditRetargetingAudienceResult): string | null {
  const refusal = redditCustomAudienceAddRefusal(audiences, 'customAudienceIds', audience.id);
  if (refusal === null) return null;
  return `Reddit created ${audience.name} (${audience.id}), but it was not added to the targeted audiences. ${refusal} Make room, then pick it or enter ${audience.id}.`;
}

/**
 * The picker's memory of its last successful read, given the project the current read is for. A read that is loading or
 * failed keeps the previous audiences of the same project, so picks already held keep their labels across a reload; a
 * read for another project starts empty, so no chip carries the previous project's names.
 */
export function redditCustomAudiencePickerMemory(
  projectSlug: string,
  picker: RedditCustomAudiencePickerState,
  previous: RedditCustomAudiencePickerMemory | undefined
): RedditCustomAudiencePickerMemory {
  if (picker.status === 'loaded') return { projectSlug, audiences: picker.audiences };
  return previous?.projectSlug === projectSlug ? previous : { projectSlug, audiences: [] };
}

/**
 * What a successful read of a project's audience list does to that project's create lock. Only the read serving the
 * reload the lock asked for counts, and only a reload requested after the create settled: a read started while the
 * create was still pending (or before Reload audiences was selected, or on a first read, project switch or remount,
 * which all read as reload `0`) could miss the audience. A complete read releases the lock. A truncated read cannot prove
 * the audience absent, even when it lists one with the same name (names are not unique), so it is `incomplete`: only the
 * operator's "I've checked Reddit Ads" releases the lock then.
 */
export function redditRetargetingAudienceCreateLockOutcome(
  lock: RedditRetargetingAudienceCreateLock | null,
  read: RedditCustomAudienceListRead
): RedditRetargetingAudienceCreateLockOutcome {
  if (lock === null || lock.state === 'pending' || lock.settledAfterReload === null || lock.awaitedReload === null) return 'keep';
  if (read.reload !== lock.awaitedReload || read.reload <= lock.settledAfterReload) return 'keep';
  return read.truncated ? 'incomplete' : 'release';
}

/**
 * What a form says when it shows a create that another form started (the one that sent it was gone when it settled): the
 * audience exists but was not selected, because this form may be for another brief.
 */
export function redditRetargetingAudienceCreatedNote(result: RedditRetargetingAudienceResult): string {
  return `Audience ${result.name.trim()} (${result.id}) was created. Add it from the list if this brief should target it.`;
}

/** What the form says when the reloaded list was cut short and does not list the audience: check Reddit Ads first. */
export function redditRetargetingAudienceListIncompleteMessage(name: string): string {
  return `The audience list is incomplete, so LFX cannot tell whether ${name.trim()} was created. Check Reddit Ads for an audience with that name before you create it again.`;
}
