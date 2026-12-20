// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_CHAR_LIMITS,
  GOOGLE_ADS_MAX_SEARCH_HEADLINES,
  GOOGLE_COUNTDOWN_DEFAULT_DAYS_BEFORE,
  GOOGLE_COUNTDOWN_DEFAULT_TEXT,
  GOOGLE_COUNTDOWN_MARKER,
  GOOGLE_COUNTDOWN_RENDERED_WIDTH,
  GOOGLE_RSA_HEADLINE_PIN_FIELDS,
  googleAdsDecodedText,
  googleAdsEchoed,
  googleAdsTrimSpace,
} from '../constants/campaign.constants';
import type { GoogleHeadlineCountdown } from '../interfaces/campaign.interface';
import { googleAdsTextWeight } from './campaign-google-search-ads.utils';

/**
 * The countdown-to-the-event headline on a Google Search create (G12, lfx-v2-campaign-service#916): one
 * extra, unpinned responsive search ad headline carrying Google's `{COUNTDOWN(yyyy-MM-dd 00:00:00,N)}`
 * ad customizer, which campaign-service builds from `headlineCountdown.eventStartDate` and puts where the
 * text has `{COUNTDOWN}`.
 *
 * The refusal mirrors `resolveHeadlineCountdown` and `applyHeadlineCountdown` (`ad_countdown.go`), in
 * their order, ad by ad. It is stricter in one place: an explicit `daysBefore` of 0, which campaign-service
 * reads as its default of 5, is refused, so the tab never shows a number it does not send. One judge for the Implement tab, which holds Create on it, and the BFF, which refuses the
 * create with the same sentence.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Whether a body's `headlineCountdown` asks for anything: absent, `null`, an empty string, `false` and an empty
 * list do not, as the other cutover-only create fields treat them (`unservedGoogleCriteriaField`).
 */
function countdownAsked(countdown: unknown): boolean {
  return countdown !== undefined && countdown !== null && countdown !== '' && countdown !== false && !(Array.isArray(countdown) && countdown.length === 0);
}

/**
 * The width Google counts the countdown headline at, the number the counter beside it shows: the text
 * around `{COUNTDOWN}` by Google's display width (CJK and full-width count double), plus the 8 characters
 * Google's help page says a countdown can render as. The customizer tag itself does not count. A blank
 * text counts as the default campaign-service sends in its place.
 */
export function googleCountdownHeadlineWidth(text: string): number {
  const trimmed = googleAdsTrimSpace(text) || GOOGLE_COUNTDOWN_DEFAULT_TEXT;
  const marker = trimmed.includes(GOOGLE_COUNTDOWN_MARKER);
  const rest = marker ? trimmed.replace(GOOGLE_COUNTDOWN_MARKER, '') : trimmed;
  return googleAdsTextWeight(rest) + (marker ? GOOGLE_COUNTDOWN_RENDERED_WIDTH : 0);
}

/**
 * The `headlineCountdown` the request carries, or `null` when the toggle is off. A blank text or a
 * days-before of Google's default is left out, so campaign-service applies the same defaults.
 */
export function googleCountdownPayload(enabled: boolean, eventStartDate: string, text: string, daysBefore: number | null): GoogleHeadlineCountdown | null {
  if (!enabled) return null;
  const out: GoogleHeadlineCountdown = { eventStartDate: eventStartDate.trim() };
  const trimmed = googleAdsTrimSpace(text);
  if (trimmed !== '' && trimmed !== GOOGLE_COUNTDOWN_DEFAULT_TEXT) out.text = trimmed;
  if (daysBefore !== null && daysBefore !== GOOGLE_COUNTDOWN_DEFAULT_DAYS_BEFORE) out.daysBefore = daysBefore;
  return out;
}

/**
 * Why campaign-service would refuse this countdown, or `null`. `today` is the UTC date (`YYYY-MM-DD`);
 * campaign-service refuses a start date that is not after it. `adHeadlines` holds every responsive
 * search ad's headlines as sent, the first ad first: the countdown is added to each, and an ad already at
 * Google's 15 headlines has no room for it. `adHeadlinePins` holds each ad's headline pins, parallel to
 * `adHeadlines`: an ad whose pins fill every headline position would never show the unpinned countdown,
 * because Google serves only pinned lines in a pinned position. `countdown` is the raw value, so a
 * malformed body is named.
 */
export function googleCountdownRefusal(
  countdown: unknown,
  today: string,
  adHeadlines: readonly (readonly unknown[])[],
  adHeadlinePins: readonly unknown[] = []
): string | null {
  if (!countdownAsked(countdown)) return null;
  if (typeof countdown !== 'object' || Array.isArray(countdown)) return 'The Google Ads countdown headline must be an object.';
  const c = countdown as Record<string, unknown>;
  if ((c['text'] !== undefined && typeof c['text'] !== 'string') || (c['eventStartDate'] !== undefined && typeof c['eventStartDate'] !== 'string')) {
    return 'The Google Ads countdown headline text and event start date must be text.';
  }
  if (c['daysBefore'] !== undefined && !Number.isSafeInteger(c['daysBefore'])) return 'The Google Ads countdown days before the event must be a whole number.';
  if (c['global'] !== undefined && typeof c['global'] !== 'boolean') return 'The Google Ads countdown global setting must be true or false.';

  const date = googleAdsTrimSpace((c['eventStartDate'] as string | undefined) ?? '');
  if (date === '') return 'The Google Ads countdown needs the event start date to count down to. Set it and create again.';
  if (!ISO_DATE.test(date) || !isCalendarDate(date))
    return `The Google Ads countdown event start date (${googleAdsEchoed(date)}) is not a valid YYYY-MM-DD date.`;
  if (date <= today) {
    return `The Google Ads countdown event start date ${date} is not after today (${today} UTC). A countdown to a date already reached never shows, so turn the countdown off.`;
  }
  if (c['daysBefore'] !== undefined && (c['daysBefore'] as number) < 1) return 'The Google Ads countdown days before the event must be 1 or more.';

  const text = googleAdsTrimSpace((c['text'] as string | undefined) ?? '') || GOOGLE_COUNTDOWN_DEFAULT_TEXT;
  const markers = text.split(GOOGLE_COUNTDOWN_MARKER).length - 1;
  if (markers !== 1) return `The Google Ads countdown headline must hold ${GOOGLE_COUNTDOWN_MARKER} exactly once, where the countdown goes.`;
  if (/[{}]/.test(text.replace(GOOGLE_COUNTDOWN_MARKER, ''))) {
    return `The Google Ads countdown headline has a { or } outside ${GOOGLE_COUNTDOWN_MARKER}. Google Ads reads braces as an ad customizer, so remove them.`;
  }
  const width = googleCountdownHeadlineWidth(text);
  if (width > CAMPAIGN_CHAR_LIMITS.searchHeadline) {
    return `The Google Ads countdown headline is ${width} characters with the countdown counted as ${GOOGLE_COUNTDOWN_RENDERED_WIDTH}, over the ${CAMPAIGN_CHAR_LIMITS.searchHeadline} Google Ads allows; CJK and full-width characters count double. Shorten it and create again.`;
  }

  const label = (i: number): string => (adHeadlines.length > 1 ? `Ad ${i + 1}` : 'The ad');
  // Ad by ad, pins before the count, as `applyHeadlineCountdown` judges each ad in turn.
  for (const [i, lines] of adHeadlines.entries()) {
    if (pinsFillEveryHeadlinePosition(adHeadlinePins[i])) {
      return `${label(i)} pins a headline to each of positions 1, 2 and 3, so Google Ads would never show the countdown headline. Unpin a position or turn the countdown off.`;
    }
    if (sentHeadlineCount(lines) >= GOOGLE_ADS_MAX_SEARCH_HEADLINES) {
      return `${label(i)} already has ${GOOGLE_ADS_MAX_SEARCH_HEADLINES} headlines, the most Google Ads allows, so the countdown headline does not fit. Remove a headline or turn the countdown off.`;
    }
  }
  return null;
}

/** How many headlines campaign-service keeps from these (`callerCopy`): decoded, trimmed, blanks and exact duplicates dropped, capped at 15. */
function sentHeadlineCount(lines: readonly unknown[]): number {
  const seen = new Set<string>();
  for (const line of lines) {
    const text = googleAdsDecodedText(typeof line === 'string' ? line : '');
    if (text !== '') seen.add(text);
  }
  return Math.min(seen.size, GOOGLE_ADS_MAX_SEARCH_HEADLINES);
}

/** Whether these headline pins (`[{text, pinnedField}]`) name each of `HEADLINE_1`..`3` (cs `pinsCoverEveryHeadlinePosition`). */
function pinsFillEveryHeadlinePosition(pins: unknown): boolean {
  if (!Array.isArray(pins)) return false;
  const fields = new Set(pins.map((p) => (typeof p?.pinnedField === 'string' ? p.pinnedField.trim().toUpperCase() : '')));
  return GOOGLE_RSA_HEADLINE_PIN_FIELDS.every((field) => fields.has(field));
}

function isCalendarDate(iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * The refusal for a countdown this deployment cannot send (`CampaignListResult.googleCountdownEnabled` is
 * not `true`), or `null`. Refused, never dropped: dropping it would create the campaign without the
 * headline the operator turned on.
 */
export function googleCountdownDisabledRefusal(countdown: unknown, enabled: boolean): string | null {
  if (!countdownAsked(countdown) || enabled) return null;
  return 'This deployment cannot add a Google Ads countdown headline yet. Turn the countdown off and create again.';
}

/**
 * The `headlineCountdown` the BFF forwards, from a body `googleCountdownRefusal` already accepted: the date
 * and text trimmed as campaign-service trims them, and each optional key only when it asks for something
 * other than campaign-service's default. `null` when the body has none.
 */
export function googleCountdownWire(countdown: unknown): GoogleHeadlineCountdown | null {
  if (countdown === undefined || countdown === null || typeof countdown !== 'object' || Array.isArray(countdown)) return null;
  const c = countdown as Record<string, unknown>;
  const out: GoogleHeadlineCountdown = { eventStartDate: googleAdsTrimSpace(typeof c['eventStartDate'] === 'string' ? c['eventStartDate'] : '') };
  const text = googleAdsTrimSpace(typeof c['text'] === 'string' ? c['text'] : '');
  if (text !== '' && text !== GOOGLE_COUNTDOWN_DEFAULT_TEXT) out.text = text;
  if (Number.isSafeInteger(c['daysBefore']) && c['daysBefore'] !== 0 && c['daysBefore'] !== GOOGLE_COUNTDOWN_DEFAULT_DAYS_BEFORE)
    out.daysBefore = c['daysBefore'] as number;
  if (c['global'] === true) out.global = true;
  return out;
}

/**
 * A non-blocking note when the campaign never runs while the countdown shows, or `null`. Google Ads shows the countdown
 * headline from `daysBefore` days before the event (default 5) until the event starts, so a campaign that ends before
 * that window or starts on or after the event (`YYYY-MM-DD` dates) may not serve it; the note says "may" because
 * Google's docs disagree on the countdown's time zone. A date that is not valid, a lead
 * that is not a whole number of days, or a window too far back to be a date gives no note: `googleCountdownRefusal`
 * names the first two, and the third cannot end before any campaign.
 */
export function googleCountdownWindowWarning(
  eventStartDate: string,
  daysBefore: number | null,
  campaignStartDate: string,
  campaignEndDate: string
): string | null {
  const event = googleAdsTrimSpace(eventStartDate);
  if (!ISO_DATE.test(event) || !isCalendarDate(event)) return null;
  const valid = (d: string): boolean => ISO_DATE.test(d) && isCalendarDate(d);
  const start = googleAdsTrimSpace(campaignStartDate);
  if (valid(start) && start >= event) {
    return `The campaign starts on ${start}, on or after the event starts (${event}), so Google Ads may not show the countdown headline (its time zone for the countdown is not settled). Turn the countdown off or start the campaign earlier.`;
  }
  const end = googleAdsTrimSpace(campaignEndDate);
  const days = daysBefore ?? GOOGLE_COUNTDOWN_DEFAULT_DAYS_BEFORE;
  if (!valid(end) || !Number.isSafeInteger(days) || days < 1) return null;
  const [y, m, d] = event.split('-').map(Number);
  const firstShownAt = new Date(Date.UTC(y, m - 1, d - days));
  // A lead so long the date leaves JavaScript's range: the window opens before any campaign could end.
  if (!Number.isFinite(firstShownAt.getTime()) || firstShownAt.getUTCFullYear() < 1000) return null;
  const firstShown = firstShownAt.toISOString().slice(0, 10);
  if (end >= firstShown) return null;
  return `The campaign ends on ${end}, before the countdown first shows on ${firstShown} (${days} days before ${event}), so Google Ads may not show the countdown headline (its time zone for the countdown is not settled). Extend the campaign or show the countdown earlier.`;
}
