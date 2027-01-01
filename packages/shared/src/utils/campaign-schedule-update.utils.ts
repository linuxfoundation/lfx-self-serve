// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_STATUS_DELETED, CAMPAIGN_UNAVAILABLE_REASONS } from '../constants/campaign.constants';
import { LINKEDIN_SCHEDULE_UPDATE_PLATFORM } from '../constants/campaign-linkedin-schedule.constants';
import { REDDIT_SCHEDULE_UPDATE_PLATFORM } from '../constants/campaign-reddit-schedule.constants';
import {
  GOOGLE_SCHEDULE_UPDATE_END_BEFORE_START_MESSAGE,
  GOOGLE_SCHEDULE_UPDATE_PLATFORM,
  GOOGLE_SCHEDULE_UPDATE_START_INVALID_MESSAGE,
  GOOGLE_SCHEDULE_UPDATE_START_PAST_MESSAGE,
} from '../constants/campaign-google-schedule.constants';
import { META_SCHEDULE_UPDATE_PLATFORM } from '../constants/campaign-meta-schedule.constants';
import { CAMPAIGN_SCHEDULE_UPDATE_COPY } from '../constants/campaign-schedule-update.constants';
import type { CampaignIndexDoc } from '../interfaces/campaign.interface';
import type { CampaignSchedulePlatform, CampaignScheduleUpdateCopy, CampaignScheduleUpdateFlags } from '../interfaces/campaign-schedule-update.interface';
import { linkedInScheduleEndDateShapeRefusal, linkedInScheduleUpdateReadableMessage } from './campaign-linkedin-schedule-update.utils';

// End-date change on Optimize, per platform (#7462 LinkedIn, #7515 Reddit, #7548 Google Ads, #7952 Meta). The LinkedIn-only helpers in
// `campaign-linkedin-schedule-update.utils.ts` are left as they are; these take the platform and keep LinkedIn's answers.

/** Whether `value` names a platform whose end date the Optimize tab can change. */
export function isCampaignSchedulePlatform(value: unknown): value is CampaignSchedulePlatform {
  return typeof value === 'string' && Object.hasOwn(CAMPAIGN_SCHEDULE_UPDATE_COPY, value);
}

/** The end-date platform a row offers **Change end date** for, or `null`: LinkedIn, Reddit, Google Ads or Meta, each while its flag is on. */
export function campaignScheduleUpdatePlatform(platform: unknown, flags: CampaignScheduleUpdateFlags): CampaignSchedulePlatform | null {
  if (platform === LINKEDIN_SCHEDULE_UPDATE_PLATFORM && flags.linkedIn) return LINKEDIN_SCHEDULE_UPDATE_PLATFORM;
  if (platform === REDDIT_SCHEDULE_UPDATE_PLATFORM && flags.reddit) return REDDIT_SCHEDULE_UPDATE_PLATFORM;
  if (platform === GOOGLE_SCHEDULE_UPDATE_PLATFORM && flags.google) return GOOGLE_SCHEDULE_UPDATE_PLATFORM;
  if (platform === META_SCHEDULE_UPDATE_PLATFORM && flags.meta) return META_SCHEDULE_UPDATE_PLATFORM;
  return null;
}

/** The panel's wording and date rule for `platform`. */
export function campaignScheduleUpdateCopy(platform: CampaignSchedulePlatform): CampaignScheduleUpdateCopy {
  return CAMPAIGN_SCHEDULE_UPDATE_COPY[platform];
}

/**
 * The earliest end date `platform` accepts, `YYYY-MM-DD`, given today in UTC: today on LinkedIn and Meta, which run the
 * campaign through the end of its end date in UTC; tomorrow on Reddit, which stops it at 00:00 UTC of its end date (today's
 * 00:00 has passed, and campaign-service refuses an end that is not in the future).
 */
export function campaignScheduleEarliestEndDate(platform: CampaignSchedulePlatform, todayUtc: string): string {
  const offset = CAMPAIGN_SCHEDULE_UPDATE_COPY[platform].earliestOffsetDays;
  if (offset === 0) return todayUtc;
  const [year, month, day] = todayUtc.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
}

/**
 * Why `raw` would be refused as `platform`'s new end date before campaign-service reads the campaign, or `null`: not a
 * `YYYY-MM-DD` calendar date, or before the platform's earliest (`campaignScheduleEarliestEndDate`). `retryOf` is the date
 * of an UNCONFIRMED change being retried: it is let through even once past, since campaign-service records an end the
 * platform already holds without writing (every platform).
 */
export function campaignScheduleEndDateRefusal(
  platform: CampaignSchedulePlatform,
  raw: unknown,
  todayUtc: string,
  retryOf: string | null = null
): string | null {
  const shapeRefusal = linkedInScheduleEndDateShapeRefusal(raw);
  if (shapeRefusal !== null) return shapeRefusal;
  const endDate = (raw as string).trim();
  // Both are YYYY-MM-DD, so string order is date order.
  if (endDate < campaignScheduleEarliestEndDate(platform, todayUtc) && endDate !== retryOf) return CAMPAIGN_SCHEDULE_UPDATE_COPY[platform].pastMessage;
  return null;
}

/** Why a row cannot change its end date at all (not on the platform yet, adopted, removed), or `''`. */
export function campaignScheduleUpdateUnavailableReason(
  platform: CampaignSchedulePlatform,
  campaign: Pick<CampaignIndexDoc, 'platform_campaign_id' | 'adopted'>,
  status: string
): string {
  const copy = CAMPAIGN_SCHEDULE_UPDATE_COPY[platform];
  if (typeof campaign.platform_campaign_id !== 'string' || campaign.platform_campaign_id.trim() === '') return copy.unprovisionedReason;
  // Google Ads moves an adopted campaign's dates (no recorded ad group needed), so its adoptedReason is '' and an adopted
  // row falls through to the removed check below.
  if (campaign.adopted === true && copy.adoptedReason !== '') return copy.adoptedReason;
  if (status === CAMPAIGN_STATUS_DELETED) return CAMPAIGN_UNAVAILABLE_REASONS[CAMPAIGN_STATUS_DELETED];
  return '';
}

/**
 * campaign-service's refusal as a sentence for `platform`'s panel: its gate-off 400 for that platform in plain words,
 * otherwise as `linkedInScheduleUpdateReadableMessage` reads it (lead-in dropped, `end_date` in words, a capital and a
 * full stop). campaign-service's lead-ins are the same for every platform.
 */
export function campaignScheduleUpdateReadableMessage(platform: CampaignSchedulePlatform, message: string): string {
  const copy = CAMPAIGN_SCHEDULE_UPDATE_COPY[platform];
  if (message.includes(copy.csFlag)) return copy.csDisabledMessage;
  return linkedInScheduleUpdateReadableMessage(message);
}

/** An unconfirmed message with `platform`'s verify advice, added once, so the toast says it when the panel is gone. */
export function campaignScheduleUpdateWithVerifyAdvice(platform: CampaignSchedulePlatform, message: string): string {
  return message.toLowerCase().includes('verify') ? message : `${message} ${CAMPAIGN_SCHEDULE_UPDATE_COPY[platform].verifyAdvice}`;
}

/**
 * Why `raw` would be refused as a Google Ads campaign's new START date (#7548), or `null`. Empty means "keep the start"
 * and is never refused. Otherwise: not a `YYYY-MM-DD` calendar date, before Google's earliest day (yesterday in UTC, the
 * earliest any account's today can be), or after `endDate`. Whether the day has passed in the ad account's time zone, and
 * whether the campaign has already started, are campaign-service's to say (it reads both); its answer shows as the outcome.
 */
export function campaignScheduleStartDateRefusal(raw: unknown, todayUtc: string, endDate: string): string | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  // The end date's shape rule, with the start's own wording.
  if (linkedInScheduleEndDateShapeRefusal(raw) !== null) return GOOGLE_SCHEDULE_UPDATE_START_INVALID_MESSAGE;
  const startDate = raw.trim();
  // All are YYYY-MM-DD, so string order is date order.
  if (startDate < campaignScheduleEarliestEndDate(GOOGLE_SCHEDULE_UPDATE_PLATFORM, todayUtc)) return GOOGLE_SCHEDULE_UPDATE_START_PAST_MESSAGE;
  if (endDate.trim() !== '' && endDate.trim() < startDate) return GOOGLE_SCHEDULE_UPDATE_END_BEFORE_START_MESSAGE;
  return null;
}
