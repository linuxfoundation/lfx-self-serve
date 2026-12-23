// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_REDDIT_CALL_TO_ACTION, MAX_REDDIT_HEADLINE_LENGTH, REDDIT_CALL_TO_ACTIONS } from '../constants/campaign.constants';
import {
  REDDIT_AD_CREATIVE_DISABLED_MARKER,
  REDDIT_AD_CREATIVE_ERROR_SUMMARY_PREFIX,
  REDDIT_AD_CREATIVE_FIELD_MESSAGES,
  REDDIT_AD_CREATIVE_MAX_URL_LENGTH,
  REDDIT_AD_CREATIVE_MESSAGES,
  REDDIT_AD_CREATIVE_OUTCOME_UNCONFIRMED,
  REDDIT_AD_CREATIVE_PARTIAL_MARKER,
  REDDIT_AD_CREATIVE_UNCONFIRMED_CODE,
} from '../constants/campaign-reddit-ad-creative.constants';
import { IMPERSONATION_READ_ONLY_ERROR_CODE } from '../constants/newsletter-member-benefit.constants';
import type {
  CampaignServiceRedditAdCreativeChange,
  CampaignServiceRedditAdCreativeChangeBody,
  RedditAdCreativeAssetOption,
  RedditAdCreativeChange,
  RedditAdCreativeDraft,
  RedditAdCreativeField,
  RedditAdCreativeFieldErrors,
} from '../interfaces/campaign-reddit-ad-creative.interface';
import type { StoredCreativeAsset } from '../interfaces/campaign.interface';
import type {
  CampaignServiceRedditEntity,
  RedditEntityCampaignEligibility,
  RedditEntityChangeOutcome,
  RedditEntityDisplayRow,
  RedditEntityPanelRequest,
} from '../interfaces/campaign-reddit-entity-status.interface';
import { codePointLength, isUuid } from './string.utils';

// Rules for changing one Reddit ad's creative from Optimize (#7566), mirroring campaign-service's
// `change-reddit-ad-creative` (linuxfoundation/lfx-v2-campaign-service#950). Re-exported from the utils barrel.

/** An empty form: the default call to action, an image URL, and the ad's destination kept. */
export function emptyRedditAdCreativeDraft(): RedditAdCreativeDraft {
  return { headline: '', callToAction: DEFAULT_REDDIT_CALL_TO_ACTION, imageSource: 'url', imageUrl: '', imageAssetId: '', clickUrl: '' };
}

/**
 * Whether an ad row of the panel offers **Change creative**: the flag on, and an ad campaign-service READ from Reddit
 * as active or paused. An archived or deleted ad, or one it could not read, is refused upstream with nothing sent.
 */
export function redditAdCreativeOffered(enabled: boolean, entity: CampaignServiceRedditEntity): boolean {
  return enabled && entity.kind === 'ad' && entity.read_state === 'read' && (entity.configured_status === 'ACTIVE' || entity.configured_status === 'PAUSED');
}

/**
 * Whether campaign-service accepts a creative change in the campaign's state: toggleable or `created_degraded`
 * (`ChangeRedditAdCreative`), which is exactly when the status levers accept a PAUSE.
 */
export function redditAdCreativeAllowed(eligibility: RedditEntityCampaignEligibility): boolean {
  return eligibility.pause;
}

/** Why a creative change is refused in the campaign's state, or `''`. */
export function redditAdCreativeBlockedReason(eligibility: RedditEntityCampaignEligibility): string {
  return redditAdCreativeAllowed(eligibility) ? '' : eligibility.reason;
}

/**
 * Whether `value` is an absolute http(s) URL with a host and no embedded user name or password, as campaign-service's
 * `validateImageURL` / `validateRegistrationURL` accept it. The raw text must start with `http://` or `https://`: the
 * WHATWG parser also accepts forms Go's `url.Parse` leaves host-less (`https:example.org`, `https:\\example.org`), and
 * the value is sent as typed. Outside the query, every `%` must start a two-digit hex escape: Go's `url.Parse`
 * refuses `%zz` in the path or fragment, which the WHATWG parser keeps. (`url.Parse` does not check the query.)
 */
export function isRedditAdCreativeUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) {
    return false;
  }
  const { beforeQuery, fragment } = splitRawUrl(value);
  if (hasMalformedEscape(beforeQuery) || hasMalformedEscape(fragment)) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname !== '' && parsed.username === '' && parsed.password === '';
}

/** The call-to-action label as Reddit spells it, matched case-insensitively, or `null` when it is not one of Reddit's. */
export function redditAdCreativeCallToAction(value: string): string | null {
  const wanted = value.trim().toLowerCase();
  return REDDIT_CALL_TO_ACTIONS.find((label) => label.toLowerCase() === wanted) ?? null;
}

/** What is wrong with each field of the form; empty when the draft can be sent. */
export function redditAdCreativeDraftErrors(draft: RedditAdCreativeDraft): RedditAdCreativeFieldErrors {
  const errors: RedditAdCreativeFieldErrors = {};
  const headline = draft.headline.trim();
  if (headline === '') {
    errors.headline = REDDIT_AD_CREATIVE_FIELD_MESSAGES.headlineRequired;
  } else if (codePointLength(headline) > MAX_REDDIT_HEADLINE_LENGTH) {
    errors.headline = REDDIT_AD_CREATIVE_FIELD_MESSAGES.headlineTooLong;
  }
  if (redditAdCreativeCallToAction(draft.callToAction) === null) {
    errors.callToAction = REDDIT_AD_CREATIVE_FIELD_MESSAGES.callToAction;
  }
  if (draft.imageSource === 'asset') {
    if (!isUuid(draft.imageAssetId.trim())) {
      errors.imageAssetId = REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageAssetRequired;
    }
  } else {
    const imageUrl = draft.imageUrl.trim();
    const urlError =
      imageUrl === '' ? REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageUrlRequired : urlFieldError(imageUrl, REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageUrlInvalid);
    if (urlError !== null) {
      errors.imageUrl = urlError;
    }
  }
  const clickUrl = draft.clickUrl.trim();
  if (clickUrl !== '') {
    const clickError =
      urlFieldError(clickUrl, REDDIT_AD_CREATIVE_FIELD_MESSAGES.clickUrlInvalid) ??
      (hasWellFormedQuery(clickUrl) ? null : REDDIT_AD_CREATIVE_FIELD_MESSAGES.clickUrlQuery);
    if (clickError !== null) {
      errors.clickUrl = clickError;
    }
  }
  return errors;
}

/** The form's fields in the order they are shown, so the error summary reads top to bottom. */
const REDDIT_AD_CREATIVE_FIELD_ORDER: readonly RedditAdCreativeField[] = ['headline', 'callToAction', 'imageUrl', 'imageAssetId', 'clickUrl'];

/**
 * The text of the form's live error summary: every field's reason, in the order the fields are shown, after
 * `REDDIT_AD_CREATIVE_ERROR_SUMMARY_PREFIX`; `''` when nothing is wrong, so the always-present live region stays empty.
 */
export function redditAdCreativeErrorSummary(errors: RedditAdCreativeFieldErrors): string {
  const messages = REDDIT_AD_CREATIVE_FIELD_ORDER.map((field) => errors[field]).filter((message): message is string => !!message);
  return messages.length === 0 ? '' : `${REDDIT_AD_CREATIVE_ERROR_SUMMARY_PREFIX} ${messages.join(' ')}`;
}

/** The change a valid draft makes (trimmed, one image source, `clickUrl` only when entered), or `null` when it is not valid. */
export function redditAdCreativeChangeFromDraft(draft: RedditAdCreativeDraft): RedditAdCreativeChange | null {
  if (Object.keys(redditAdCreativeDraftErrors(draft)).length > 0) {
    return null;
  }
  const change: RedditAdCreativeChange = {
    headline: draft.headline.trim(),
    callToAction: redditAdCreativeCallToAction(draft.callToAction) ?? draft.callToAction.trim(),
  };
  if (draft.imageSource === 'asset') {
    change.imageAssetId = draft.imageAssetId.trim();
  } else {
    change.imageUrl = draft.imageUrl.trim();
  }
  const clickUrl = draft.clickUrl.trim();
  if (clickUrl !== '') {
    change.clickUrl = clickUrl;
  }
  return change;
}

/**
 * The BFF's reading of a request body: the change it makes, or the first field it refuses with why. The same rules as
 * the form, plus exactly one image source (a body is not a form, so it can carry both or neither).
 */
export function parseRedditAdCreativeChange(body: unknown): { change: RedditAdCreativeChange } | { field: string; message: string } {
  const raw = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const text = (key: string): string | null => {
    const value = raw[key];
    if (value === undefined || value === null) {
      return '';
    }
    return typeof value === 'string' ? value : null;
  };
  const headline = text('headline');
  const callToAction = text('callToAction');
  const imageUrl = text('imageUrl');
  const imageAssetId = text('imageAssetId');
  const clickUrl = text('clickUrl');
  for (const [field, value] of [
    ['headline', headline],
    ['callToAction', callToAction],
    ['imageUrl', imageUrl],
    ['imageAssetId', imageAssetId],
    ['clickUrl', clickUrl],
  ] as const) {
    if (value === null) {
      return { field, message: `${field} must be a string` };
    }
  }
  const hasUrl = (imageUrl ?? '').trim() !== '';
  const hasAsset = (imageAssetId ?? '').trim() !== '';
  if (hasUrl === hasAsset) {
    return { field: 'imageUrl', message: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageSource };
  }
  const draft: RedditAdCreativeDraft = {
    headline: headline ?? '',
    // campaign-service defaults an absent call to action to Learn More.
    callToAction: (callToAction ?? '').trim() === '' ? DEFAULT_REDDIT_CALL_TO_ACTION : (callToAction ?? ''),
    imageSource: hasAsset ? 'asset' : 'url',
    imageUrl: imageUrl ?? '',
    imageAssetId: imageAssetId ?? '',
    clickUrl: clickUrl ?? '',
  };
  const errors = redditAdCreativeDraftErrors(draft);
  const first = (Object.keys(errors) as (keyof RedditAdCreativeFieldErrors)[])[0];
  if (first !== undefined) {
    return { field: first, message: errors[first] ?? '' };
  }
  const change = redditAdCreativeChangeFromDraft(draft);
  return change === null ? { field: 'headline', message: REDDIT_AD_CREATIVE_FIELD_MESSAGES.headlineRequired } : { change };
}

/** campaign-service's body for a change. */
export function toCampaignServiceRedditAdCreativeBody(change: RedditAdCreativeChange): CampaignServiceRedditAdCreativeChangeBody {
  const body: CampaignServiceRedditAdCreativeChangeBody = { headline: change.headline, call_to_action: change.callToAction };
  if (change.imageUrl !== undefined) {
    body.image_url = change.imageUrl;
  }
  if (change.imageAssetId !== undefined) {
    body.image_asset_id = change.imageAssetId;
  }
  if (change.clickUrl !== undefined) {
    body.click_url = change.clickUrl;
  }
  return body;
}

/** The brief's stored PNG and JPEG images as picker options, named by type, size and the start of their id. */
export function redditAdCreativeAssetOptions(assets: readonly StoredCreativeAsset[] | null | undefined): RedditAdCreativeAssetOption[] {
  return (assets ?? [])
    .filter((asset) => asset.mimeType === 'image/png' || asset.mimeType === 'image/jpeg')
    .map((asset) => {
      const kind = asset.mimeType === 'image/png' ? 'PNG' : 'JPEG';
      const size = typeof asset.width === 'number' && typeof asset.height === 'number' ? ` ${asset.width}×${asset.height}` : '';
      return { value: asset.id, label: `${kind}${size} (${asset.id.slice(0, 8)})` };
    });
}

/** The panel request for an ad's creative change: the row's read status rides along so a moved status drops it. */
export function redditAdCreativePanelRequest(row: RedditEntityDisplayRow, change: RedditAdCreativeChange): RedditEntityPanelRequest {
  const readStatus = typeof row.entity.configured_status === 'string' ? row.entity.configured_status : '';
  return {
    id: row.entity.id,
    kind: 'ad',
    name: row.name,
    status: readStatus === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
    recordOnly: false,
    readStatus,
    question: `Change the creative of the ad ${row.name}? Reddit gets a new image post with comments turned off and no display URL, and the ad shows it from now on.`,
    confirmLabel: 'Change creative',
    creative: change,
  };
}

/** A 200 counts as the change only when it names THIS ad and a new post; anything else proves nothing about Reddit. */
export function redditAdCreativeSuccessOutcome(
  request: { id: string; name: string },
  result: CampaignServiceRedditAdCreativeChange | null | undefined
): RedditEntityChangeOutcome {
  if (!result || result.ad_id !== request.id || typeof result.post_id !== 'string' || result.post_id.trim() === '') {
    return { state: 'unconfirmed', message: `${REDDIT_AD_CREATIVE_MESSAGES.mismatch} ${REDDIT_AD_CREATIVE_OUTCOME_UNCONFIRMED}` };
  }
  const destination = result.click_url_changed ? ' and its new destination' : '';
  return {
    state: 'applied',
    message: `The ad ${request.name} now shows the new post ${result.post_id}${destination}. The old post was not deleted.`,
  };
}

/**
 * A failed creative change in the panel's words. Nothing here offers a retry: every attempt authors another post.
 * - Not the BFF's envelope, or `REDDIT_AD_CREATIVE_UNCONFIRMED`: unconfirmed, check Reddit Ads Manager first.
 * - A 409 or 503 saying the creative WAS changed on Reddit: partially applied (the campaign's record lags).
 * - 412: the campaign changed since it was loaded. 428: the version never reached campaign-service.
 * - Any other answer is definite, in campaign-service's own sentence where it gave one (a 400 names the bad field, a
 *   503 that the ad still shows its old post).
 */
export function redditAdCreativeFailureOutcome(failure: {
  status: number;
  code: string | null;
  message: string | null;
  enveloped: boolean;
}): RedditEntityChangeOutcome {
  const { status, code, enveloped } = failure;
  const message = typeof failure.message === 'string' && failure.message.trim() !== '' ? failure.message.trim() : null;
  if (!enveloped || code === REDDIT_AD_CREATIVE_UNCONFIRMED_CODE) {
    return { state: 'unconfirmed', message: REDDIT_AD_CREATIVE_OUTCOME_UNCONFIRMED };
  }
  if ((status === 409 || status === 503) && message !== null && REDDIT_AD_CREATIVE_PARTIAL_MARKER.test(message)) {
    return { state: 'partial', message: `${sentence(message)} ${REDDIT_AD_CREATIVE_MESSAGES.partialAdvice}` };
  }
  if (status === 412) {
    return { state: 'conflict', message: REDDIT_AD_CREATIVE_MESSAGES.stale };
  }
  if (status === 428) {
    return { state: 'failed', message: REDDIT_AD_CREATIVE_MESSAGES.versionMissing };
  }
  if (status === 400 && message !== null && REDDIT_AD_CREATIVE_DISABLED_MARKER.test(message)) {
    return { state: 'failed', message: REDDIT_AD_CREATIVE_MESSAGES.disabled };
  }
  if (status === 404) {
    return { state: 'failed', message: REDDIT_AD_CREATIVE_MESSAGES.notFound };
  }
  if (code === IMPERSONATION_READ_ONLY_ERROR_CODE) {
    return { state: 'failed', message: REDDIT_AD_CREATIVE_MESSAGES.impersonating };
  }
  if (status === 401 || status === 403) {
    return { state: 'failed', message: REDDIT_AD_CREATIVE_MESSAGES.forbidden };
  }
  return { state: 'failed', message: message === null ? REDDIT_AD_CREATIVE_MESSAGES.failedFallback : sentence(message) };
}

/**
 * Whether the URL's query passes Go's `url.ParseQuery`, as campaign-service requires of a click URL: every `%` starts a
 * two-digit hex escape, and no pair holds a literal `;` (rejected since Go 1.17; `%3B` is fine). Escapes are checked for
 * syntax only, never decoded as UTF-8: Go accepts any escaped byte, such as `%E9`.
 */
function hasWellFormedQuery(value: string): boolean {
  const { query } = splitRawUrl(value);
  return !query.includes(';') && !hasMalformedEscape(query);
}

/**
 * The raw URL in the three parts Go's `url.Parse` reads: the fragment after the first `#`, the query after the first `?`
 * before it, and everything before that (scheme, authority and path).
 */
function splitRawUrl(value: string): { beforeQuery: string; query: string; fragment: string } {
  const hash = value.indexOf('#');
  const beforeFragment = hash === -1 ? value : value.slice(0, hash);
  const fragment = hash === -1 ? '' : value.slice(hash + 1);
  const start = beforeFragment.indexOf('?');
  return start === -1
    ? { beforeQuery: beforeFragment, query: '', fragment }
    : { beforeQuery: beforeFragment.slice(0, start), query: beforeFragment.slice(start + 1), fragment };
}

/** Whether some `%` in `text` does not start a two-digit hex escape (Go's "invalid URL escape"). */
function hasMalformedEscape(text: string): boolean {
  return /%(?![0-9A-Fa-f]{2})/.test(text);
}

function urlFieldError(value: string, invalid: string): string | null {
  if (value.length > REDDIT_AD_CREATIVE_MAX_URL_LENGTH) {
    return REDDIT_AD_CREATIVE_FIELD_MESSAGES.urlTooLong;
  }
  return isRedditAdCreativeUrl(value) ? null : invalid;
}

/** campaign-service's lower-case clause as a sentence. */
function sentence(text: string): string {
  const capitalised = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?)]$/.test(capitalised) ? capitalised : `${capitalised}.`;
}
