// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_DAY_MS,
  CAMPAIGN_ISO_DATE_REGEX,
  DEFAULT_REDDIT_BUDGET_USD,
  REDDIT_CALL_TO_ACTIONS,
  REDDIT_MAX_BUDGET_USD,
  REDDIT_MIN_DAILY_SPEND_USD,
  REDDIT_SELECTABLE_OBJECTIVES,
  REDDIT_VIDEO_GOALS,
} from '../constants/campaign.constants';
import type {
  RedditBriefBudgetSeedInput,
  RedditBudgetType,
  RedditCreateRefusalInput,
  RedditObjective,
  RedditVideoGoal,
} from '../interfaces/campaign.interface';
import { formatBudgetUsd } from './campaign-social-budget.utils';

/**
 * The Implement tab's Reddit form rules (#5980): the budget, geo, subreddits, keywords, the Video Views goal and post,
 * stale objective and call to action, and why Create is held. One place for the rules, tested as table rows; the
 * component only wires its signals to them.
 */

/**
 * Reddit geo codes as a create sends them: trimmed, upper-cased, and only two-letter codes kept. An unassigned code like
 * "ZZ" still passes and is refused at dispatch (LFXV2-3316 covers a real ISO set).
 */
export function normaliseRedditGeoCodes(codes: readonly string[]): string[] {
  return codes.map((g) => g.trim().toUpperCase()).filter((g) => /^[A-Z]{2}$/.test(g));
}

/**
 * The geo targets a Reddit create carries: the brief's usable recommendation, else the form's country code. Normalised
 * FIRST, then the fallback chosen: a brief carrying an unusable `['USA']` is non-empty but filters to nothing, and must
 * not strand a valid country in the form.
 */
export function redditEffectiveGeoTargets(recommended: readonly string[], countryCode: string): string[] {
  const usable = normaliseRedditGeoCodes(recommended);
  return usable.length > 0 ? usable : normaliseRedditGeoCodes([countryCode]);
}

/** Subreddit names as they dispatch: an optional leading `r/` (or `/r/`) stripped, blanks dropped, so `r/k8s` previews as `r/k8s`, not `r/r/k8s`. */
export function redditEffectiveSubreddits(subreddits: readonly string[]): string[] {
  return subreddits.map((sub) => sub.trim().replace(/^\/?r\//i, '')).filter((sub) => sub.length > 0);
}

/** The keywords a Reddit create carries: its own, else the brief's generic keyword terms. */
export function redditEffectiveKeywords(redditKeywords: readonly string[], briefKeywordTerms: readonly string[]): string[] {
  return redditKeywords.length > 0 ? [...redditKeywords] : [...briefKeywordTerms];
}

/**
 * Whether the budget is one Reddit accepts. The ceiling and finiteness mirror the client's contract
 * (`internal/platform/reddit/client.go`: finite, within (0, 1e9]); creation is async, so an over-cap budget would be a job
 * that dies later. The 1 USD floor is deliberately stricter than upstream: a sub-dollar campaign buys nothing, so it is
 * far more likely a typo, and the siblings use the same floor. LFXV2-3315 covers bringing the siblings into line.
 */
export function redditBudgetIsUsable(budgetUsd: number): boolean {
  return Number.isFinite(budgetUsd) && budgetUsd >= 1 && budgetUsd <= REDDIT_MAX_BUDGET_USD;
}

/**
 * The warning under the Reddit budget when it is below Reddit's $5 daily minimum, else `null` (cs#703). A daily budget is
 * the per-day amount itself. A lifetime budget is spread over the flight as campaign-service sends it: from 00:00 UTC of
 * the start date (or now, once that has passed) to 00:00 UTC of the end date, so the end date is not a day of the flight.
 * Unusable budgets and dates are left to their own checks. `nowMs` is passed in so the rule stays a pure function.
 */
export function redditBudgetFloorWarning(budgetUsd: number, budgetType: RedditBudgetType, startDate: string, endDate: string, nowMs: number): string | null {
  if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) return null;
  if (budgetType === 'daily') {
    return budgetUsd < REDDIT_MIN_DAILY_SPEND_USD
      ? `Reddit needs at least $${REDDIT_MIN_DAILY_SPEND_USD} a day. Raise the daily budget to $${REDDIT_MIN_DAILY_SPEND_USD} or more.`
      : null;
  }
  const days = redditLifetimeFlightDays(startDate, endDate, nowMs);
  if (days === null || budgetUsd + 1e-9 >= REDDIT_MIN_DAILY_SPEND_USD * days) return null;
  const minimum = Math.ceil(REDDIT_MIN_DAILY_SPEND_USD * days * 100 - 1e-6) / 100;
  return `Reddit needs at least $${REDDIT_MIN_DAILY_SPEND_USD} a day: over this ${flightLengthLabel(days)} flight that's $${minimum.toFixed(2)}. Raise the budget or shorten the flight.`;
}

/**
 * The days a lifetime budget is spread over, as campaign-service sends the flight: from 00:00 UTC of the start date (or
 * now, once that has passed) to 00:00 UTC of the end date. `null` for unusable dates or a flight that has already ended.
 */
function redditLifetimeFlightDays(startDate: string, endDate: string, nowMs: number): number | null {
  if (!CAMPAIGN_ISO_DATE_REGEX.test(startDate) || !CAMPAIGN_ISO_DATE_REGEX.test(endDate)) return null;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  const flightStart = Math.max(start, nowMs);
  return end > flightStart ? (end - flightStart) / CAMPAIGN_DAY_MS : null;
}

/**
 * The lifetime budget a brief opens the Reddit section with (#6877, #6993). Reddit's share of the brief's total
 * (`campaignBriefBudgetSplit`) when the brief names one, capped at the most Reddit accepts and not raised to the floor:
 * a share under $5 a day over the flight shows `redditBudgetFloorWarning` and holds Create, so the operator sees the
 * plan does not fund Reddit. With no total, the $500 default, raised to $5 a day over the flight in whole dollars so
 * a fresh brief never opens refused.
 */
export function redditBriefBudgetSeed(input: RedditBriefBudgetSeedInput): number {
  if (input.share !== null) return Math.min(input.share, REDDIT_MAX_BUDGET_USD);
  const days = redditLifetimeFlightDays(input.startDate, input.endDate, input.nowMs);
  const floor = days === null ? 0 : Math.ceil(REDDIT_MIN_DAILY_SPEND_USD * days - 1e-6);
  return Math.min(Math.max(DEFAULT_REDDIT_BUDGET_USD, floor), REDDIT_MAX_BUDGET_USD);
}

/**
 * The line under the Reddit budget (#6993), counted over the flight as campaign-service sends it
 * (`redditLifetimeFlightDays`): "About $3.33 a day over 30 days." for a lifetime budget ("$100 over 12 hours." under a
 * day), "$10 a day over 30 days, about $300 in total." for a daily one. `null` for a budget that is not a positive number or a flight that cannot be counted.
 */
export function redditBudgetPerDayLine(budgetUsd: number, budgetType: RedditBudgetType, startDate: string, endDate: string, nowMs: number): string | null {
  if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) return null;
  const days = redditLifetimeFlightDays(startDate, endDate, nowMs);
  if (days === null) return null;
  const [count, unit] = flightLengthLabel(days).split('-');
  const over = `over ${count} ${unit}${count === '1' ? '' : 's'}`;
  if (budgetType === 'daily')
    return `$${formatBudgetUsd(budgetUsd)} a day ${over}, about $${formatBudgetUsd(Math.round(budgetUsd * days * 100) / 100)} in total.`;
  // Under a day there is no per-day rate to show: the whole budget spends over those hours.
  if (days < 1) return `$${formatBudgetUsd(budgetUsd)} ${over}.`;
  return `About $${formatBudgetUsd(Math.round((budgetUsd / days) * 100) / 100)} a day ${over}.`;
}

/**
 * The next UTC midnight strictly after `nowMs` (#6998 review): campaign-service sends a Reddit flight from 00:00 UTC of the
 * start date to 00:00 UTC of the end date, so that is where its counted days or its end can next change.
 */
export function redditNextFlightDayChangeMs(nowMs: number): number {
  return (Math.floor(nowMs / CAMPAIGN_DAY_MS) + 1) * CAMPAIGN_DAY_MS;
}

/**
 * A flight's length as the warning names it: hours under a day (a start nudged to now can leave less than one), else days
 * to one decimal, so a fractional flight is not rounded to a length that contradicts the minimum beside it.
 */
function flightLengthLabel(days: number): string {
  if (days < 1) return `${Math.max(1, Math.round(days * 24))}-hour`;
  const tenths = Math.round(days * 10) / 10;
  return `${Number.isInteger(tenths) ? tenths : tenths.toFixed(1)}-day`;
}

/** The video goal as the request carries it, or `null` when it is not one of `REDDIT_VIDEO_GOALS` (a restored draft is not type-checked). */
export function redditEffectiveVideoGoal(goal: string): RedditVideoGoal | null {
  return (REDDIT_VIDEO_GOALS as readonly string[]).includes(goal) ? (goal as RedditVideoGoal) : null;
}

/** The message under the goal picker while Video Views has no usable goal, else `null`. */
export function redditVideoGoalError(objective: RedditObjective, goal: string): string | null {
  return objective === 'video_views' && redditEffectiveVideoGoal(goal) === null ? 'Choose a video goal — Reddit needs one for a Video Views campaign.' : null;
}

/**
 * The message under the Post URL while Video Views has no post, else `null`. A Video Views campaign promotes an existing
 * video post, or authors one from a stored MP4 (`storedVideo`, #6108 row 8); neither creator checks the creative against
 * the objective, so this is the only place it is enforced.
 */
export function redditVideoPostError(objective: RedditObjective, postUrl: string, storedVideo = false): string | null {
  return objective === 'video_views' && !postUrl && !storedVideo ? 'Video Views promotes an existing Reddit video post — enter its Post URL.' : null;
}

/**
 * The objectives the picker offers: `REDDIT_SELECTABLE_OBJECTIVES`, then Lead Generation on an explicit yes from
 * `CampaignListResult.redditLeadGenerationEnabled` (#7563). While that is off or unanswered, the list is unchanged.
 */
export function redditObjectiveOptions(leadGenerationEnabled: boolean | null): readonly RedditObjective[] {
  return leadGenerationEnabled === true ? [...REDDIT_SELECTABLE_OBJECTIVES, 'lead_generation'] : REDDIT_SELECTABLE_OBJECTIVES;
}

/**
 * Whether a restored objective is not one the picker offers now ({@link redditObjectiveOptions}), so the control would
 * show another while sending it: a draft's Lead Generation while its flag is off or unanswered (#7563).
 */
export function redditObjectiveIsUnavailable(objective: RedditObjective, leadGenerationEnabled: boolean | null = null): boolean {
  return !redditObjectiveOptions(leadGenerationEnabled).includes(objective);
}

/** Whether a restored call to action is no longer a Reddit label. `''` is the real "let upstream default" choice, never unavailable. */
export function redditCallToActionIsUnavailable(callToAction: string): boolean {
  return callToAction !== '' && !(REDDIT_CALL_TO_ACTIONS as readonly string[]).includes(callToAction);
}

/** Why the Reddit section holds Create, or `null`. The first failing check wins; each message names its fix. */
export function redditCreateRefusal(input: RedditCreateRefusalInput): string | null {
  if (!redditBudgetIsUsable(input.budgetUsd)) return 'Reddit Ads: set a budget Reddit accepts.';
  // Below $5 a day over the flight: campaign-service refuses it (cs#703) after the job is queued, so it is held here (#6877).
  // The warning names the amount the flight needs, so the reason does too (#6993).
  if (input.budgetFloorWarning !== null) return `Reddit Ads: ${input.budgetFloorWarning}`;
  // No usable geo at all: the request would carry [''], which Reddit cannot target and the preview does not show.
  if (input.geoTargetCount === 0) return 'Reddit Ads: add a location, or a country code.';
  // An objective the picker does not offer now, such as a draft's Lead Generation with its flag off (#7563): the create
  // route refuses it, so it is held here rather than queued.
  if (input.objectiveUnavailable === true) return 'Reddit Ads: this objective is not available now. Choose another objective.';
  // Video Views with no usable goal: both creators refuse it before anything is created, which would arrive as a dead job.
  // A kept carousel first: on Video Views a goal or a post would not make it sendable (#7481).
  if (input.carouselRefusal) return `Reddit Ads: ${input.carouselRefusal}`;
  if (input.videoGoalError !== null) return 'Reddit Ads: fix the Video Views goal.';
  // Video Views without a post would build an image-post ad or no ad, never a video view.
  if (input.videoPostError !== null) return 'Reddit Ads: Video Views needs a video post.';
  // A stored video post that cannot go out (`redditVideoPostCreateRefusal`, #6108 row 8): an incomplete pair, a stale pick, or an image beside it.
  if (input.videoAssetRefusal !== null) return `Reddit Ads: ${input.videoAssetRefusal}`;
  // A carousel that cannot go out (`redditCarouselCreateRefusal`, #7481): a card without an image, headline or link, a stale pick, or a post beside it.
  // No post and no image: the campaign and ad group would be created with no ad, so nothing serves (#6877).
  // An image is named only where its control is offered, as `redditNoAdWarning` names it.
  if (input.noAdWarning !== null)
    return input.creativeAvailable ? 'Reddit Ads: add a post or an image, or the campaign has no ad.' : 'Reddit Ads: add a post, or the campaign has no ad.';
  // A pasted image in a shape Reddit image ads do not work in (`redditImageSizeRefusal`, #7304).
  if (input.imageSizeRefusal !== null) return `Reddit Ads: ${input.imageSizeRefusal}`;
  // A non-default conversion event this deployment has not confirmed: held, never dropped (`redditConversionEventBlock`).
  if (input.conversionEventBlock !== null) return `Reddit Ads: ${input.conversionEventBlock}`;
  // Custom audiences the deployment or the caller has not confirmed: held, never dropped (`redditCustomAudiencesBlock`).
  if (input.customAudiencesBlock !== null) return `Reddit Ads: ${input.customAudiencesBlock}`;
  // Lists campaign-service would refuse (`redditCustomAudiencesRefusal`).
  if (input.customAudiencesRefusal !== null) return `Reddit Ads: ${input.customAudiencesRefusal}`;
  // Exclusions the deployment has not confirmed: held, never dropped (`redditTargetingExclusionsBlock`).
  if (input.targetingExclusionsBlock !== null) return `Reddit Ads: ${input.targetingExclusionsBlock}`;
  // Exclusions campaign-service would refuse, including one the targeting now overlaps (`redditTargetingExclusionsDraftRefusal`).
  if (input.targetingExclusionsRefusal !== null) return `Reddit Ads: ${input.targetingExclusionsRefusal}`;
  // Regions, cities and DMAs campaign-service would refuse (`redditSubCountryGeoDraftRefusal`, #6108 row 7), in its order.
  if (input.subCountryGeoRefusal !== null) return `Reddit Ads: ${input.subCountryGeoRefusal}`;
  // Excluded regions, cities and DMAs campaign-service would refuse (`redditExcludedSubCountryGeoDraftRefusal`, D12).
  if (input.excludedSubCountryGeoRefusal !== null) return `Reddit Ads: ${input.excludedSubCountryGeoRefusal}`;
  // A target cost or cost cap that cannot be sent (`redditBidStrategyRefusal`, D11): held, never dropped.
  if (input.bidStrategyRefusal !== null) return `Reddit Ads: ${input.bidStrategyRefusal}`;
  // At least one placement and one device (`redditDeliveryRefusal`, #6108 row 5).
  if (input.deliveryRefusal !== null) return `Reddit Ads: ${input.deliveryRefusal}`;
  // Gender, languages or schedule the deployment has not confirmed: held, never dropped (`redditDemographicsBlock`).
  if (input.demographicsBlock !== null) return `Reddit Ads: ${input.demographicsBlock}`;
  // Gender, languages and schedule campaign-service would refuse (`redditDemographicsDraftRefusal`, #6108 row 9), after
  // the placements as campaign-service checks them.
  if (input.demographicsRefusal !== null) return `Reddit Ads: ${input.demographicsRefusal}`;
  // A display URL campaign-service would refuse, or one off the registration URL's domain (`redditPostOptionsDraftRefusal`, #7477).
  if (input.postOptionsRefusal !== null) return `Reddit Ads: ${input.postOptionsRefusal}`;
  // Third-party trackers campaign-service would refuse (`redditEventTrackersDraftRefusal`, D14).
  if (input.eventTrackersRefusal !== null) return `Reddit Ads: ${input.eventTrackersRefusal}`;
  // Negative keywords campaign-service would refuse, or held while this deployment cannot send them (cs#901).
  if (input.negativeKeywordsRefusal !== null) return `Reddit Ads: ${input.negativeKeywordsRefusal}`;
  // Per-ad-group budgets and the spend cap, likewise (cs#902).
  if (input.adGroupBudgetsRefusal !== null) return `Reddit Ads: ${input.adGroupBudgetsRefusal}`;
  if (input.spendCapRefusal !== null) return `Reddit Ads: ${input.spendCapRefusal}`;
  // Variants campaign-service would refuse while each becomes its own ad (`redditAdPerVariantRefusal`, #6108 row 6).
  if (input.variantsRefusal !== null) return `Reddit Ads: ${input.variantsRefusal}`;
  return null;
}
