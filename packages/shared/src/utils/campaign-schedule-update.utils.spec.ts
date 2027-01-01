// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CAMPAIGN_UNAVAILABLE_REASONS } from '../constants/campaign.constants';
import {
  LINKEDIN_SCHEDULE_UPDATE_ADOPTED_REASON,
  LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE,
} from '../constants/campaign-linkedin-schedule.constants';
import {
  REDDIT_SCHEDULE_UPDATE_ADOPTED_REASON,
  REDDIT_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  REDDIT_SCHEDULE_UPDATE_PAST_MESSAGE,
  REDDIT_SCHEDULE_UPDATE_UNPROVISIONED_REASON,
  REDDIT_SCHEDULE_UPDATE_VERIFY_ADVICE,
} from '../constants/campaign-reddit-schedule.constants';
import {
  GOOGLE_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  GOOGLE_SCHEDULE_UPDATE_END_BEFORE_START_MESSAGE,
  GOOGLE_SCHEDULE_UPDATE_START_INVALID_MESSAGE,
  GOOGLE_SCHEDULE_UPDATE_START_PAST_MESSAGE,
  GOOGLE_SCHEDULE_UPDATE_UNPROVISIONED_REASON,
} from '../constants/campaign-google-schedule.constants';
import {
  META_SCHEDULE_UPDATE_ADOPTED_REASON,
  META_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  META_SCHEDULE_UPDATE_PAST_MESSAGE,
  META_SCHEDULE_UPDATE_VERIFY_ADVICE,
} from '../constants/campaign-meta-schedule.constants';
import type { CampaignSchedulePlatform, CampaignScheduleUpdateFlags } from '../interfaces/campaign-schedule-update.interface';
import {
  campaignScheduleEarliestEndDate,
  campaignScheduleEndDateRefusal,
  campaignScheduleStartDateRefusal,
  campaignScheduleUpdatePlatform,
  campaignScheduleUpdateReadableMessage,
  campaignScheduleUpdateUnavailableReason,
  campaignScheduleUpdateWithVerifyAdvice,
  isCampaignSchedulePlatform,
} from './campaign-schedule-update.utils';

const TODAY = '2026-12-18';
const LI: CampaignSchedulePlatform = 'linkedin-ads';
const RD: CampaignSchedulePlatform = 'reddit-ads';
const GG: CampaignSchedulePlatform = 'google-ads';
const MT: CampaignSchedulePlatform = 'meta-ads';

describe('campaignScheduleUpdatePlatform', () => {
  it.each<[string, unknown, CampaignScheduleUpdateFlags, CampaignSchedulePlatform | null]>([
    ['LinkedIn, its flag on', 'linkedin-ads', { linkedIn: true, reddit: false, google: false, meta: false }, LI],
    ['LinkedIn, only the Reddit flag on', 'linkedin-ads', { linkedIn: false, reddit: true, google: false, meta: false }, null],
    ['Reddit, its flag on', 'reddit-ads', { linkedIn: false, reddit: true, google: false, meta: false }, RD],
    ['Reddit, only the LinkedIn flag on', 'reddit-ads', { linkedIn: true, reddit: false, google: false, meta: false }, null],
    ['Meta, its flag on', 'meta-ads', { linkedIn: false, reddit: false, google: false, meta: true }, MT],
    ['Meta, only the other flags on', 'meta-ads', { linkedIn: true, reddit: true, google: true, meta: false }, null],
    ['another platform, every flag on', 'microsoft-ads', { linkedIn: true, reddit: true, google: true, meta: true }, null],
    ['Google Ads, its flag on', 'google-ads', { linkedIn: false, reddit: false, google: true, meta: false }, GG],
    ['Google Ads, only the other flags on', 'google-ads', { linkedIn: true, reddit: true, google: false, meta: false }, null],
    ['no platform', undefined, { linkedIn: true, reddit: true, google: false, meta: false }, null],
  ])('%s', (_label, platform, flags, expected) => {
    expect(campaignScheduleUpdatePlatform(platform, flags)).toBe(expected);
  });
});

describe('isCampaignSchedulePlatform', () => {
  it.each<[unknown, boolean]>([
    ['linkedin-ads', true],
    ['reddit-ads', true],
    ['google-ads', true],
    ['meta-ads', true],
    ['microsoft-ads', false],
    ['toString', false],
    [undefined, false],
  ])('%s', (value, expected) => {
    expect(isCampaignSchedulePlatform(value)).toBe(expected);
  });
});

describe('campaignScheduleEarliestEndDate', () => {
  it.each<[string, CampaignSchedulePlatform, string, string]>([
    ['LinkedIn runs through the end date, so today', LI, TODAY, TODAY],
    ['Meta runs through the end date in UTC, so today', MT, TODAY, TODAY],
    ['Reddit stops at 00:00 UTC of it, so tomorrow', RD, TODAY, '2026-12-19'],
    ['Reddit across a month end', RD, '2027-01-31', '2027-02-01'],
    ['Reddit across a year end', RD, '2026-12-31', '2027-01-01'],
    ['Reddit across a leap day', RD, '2028-02-28', '2028-02-29'],
    ['Google Ads counts in the account zone, so yesterday in UTC', GG, TODAY, '2026-12-17'],
  ])('%s', (_label, platform, today, expected) => {
    expect(campaignScheduleEarliestEndDate(platform, today)).toBe(expected);
  });
});

describe('campaignScheduleEndDateRefusal', () => {
  it.each<[string, CampaignSchedulePlatform, unknown, string | null, string | null]>([
    ['LinkedIn: today', LI, TODAY, null, null],
    ['LinkedIn: yesterday', LI, '2026-12-17', null, LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE],
    ['Meta: today', MT, TODAY, null, null],
    ['Meta: yesterday', MT, '2026-12-17', null, META_SCHEDULE_UPDATE_PAST_MESSAGE],
    ['Reddit: tomorrow', RD, '2026-12-19', null, null],
    ['Reddit: today has already started in UTC', RD, TODAY, null, REDDIT_SCHEDULE_UPDATE_PAST_MESSAGE],
    ['Reddit: yesterday', RD, '2026-12-17', null, REDDIT_SCHEDULE_UPDATE_PAST_MESSAGE],
    ['Reddit: the retried date, though past', RD, TODAY, TODAY, null],
    ['Reddit: another past date while retrying', RD, '2026-12-16', TODAY, REDDIT_SCHEDULE_UPDATE_PAST_MESSAGE],
    ['Reddit: empty', RD, '', null, LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE],
    ['Reddit: a day that does not exist', RD, '2027-02-30', null, LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE],
  ])('%s', (_label, platform, raw, retryOf, expected) => {
    expect(campaignScheduleEndDateRefusal(platform, raw, TODAY, retryOf)).toBe(expected);
  });
});

describe('campaignScheduleUpdateUnavailableReason', () => {
  it.each<[string, CampaignSchedulePlatform, { platform_campaign_id?: string; adopted?: boolean }, string, string]>([
    ['a live Reddit campaign', RD, { platform_campaign_id: 't3_abc' }, 'active', ''],
    ['Reddit, not on Reddit yet', RD, {}, 'active', REDDIT_SCHEDULE_UPDATE_UNPROVISIONED_REASON],
    ['Reddit, adopted', RD, { platform_campaign_id: 't3_abc', adopted: true }, 'active', REDDIT_SCHEDULE_UPDATE_ADOPTED_REASON],
    ['Reddit, removed', RD, { platform_campaign_id: 't3_abc' }, 'deleted', CAMPAIGN_UNAVAILABLE_REASONS['deleted']],
    ['Meta, adopted', MT, { platform_campaign_id: '120', adopted: true }, 'active', META_SCHEDULE_UPDATE_ADOPTED_REASON],
    ['Google Ads, adopted: its dates can still change', GG, { platform_campaign_id: '777', adopted: true }, 'active', ''],
    ['Google Ads, adopted and removed', GG, { platform_campaign_id: '777', adopted: true }, 'deleted', CAMPAIGN_UNAVAILABLE_REASONS['deleted']],
    ['Google Ads, not on Google Ads yet', GG, {}, 'active', GOOGLE_SCHEDULE_UPDATE_UNPROVISIONED_REASON],
    ['LinkedIn keeps its own wording', LI, { platform_campaign_id: '1', adopted: true }, 'active', LINKEDIN_SCHEDULE_UPDATE_ADOPTED_REASON],
  ])('%s', (_label, platform, campaign, status, expected) => {
    expect(campaignScheduleUpdateUnavailableReason(platform, campaign, status)).toBe(expected);
  });
});

describe('campaignScheduleUpdateReadableMessage', () => {
  it.each<[string, CampaignSchedulePlatform, string, string]>([
    [
      "Reddit's gate off",
      RD,
      'the requested end date is not accepted: Reddit end-date updates are disabled on this deployment (REDDIT_SCHEDULE_UPDATE_ENABLED is not "true"); ask an operator to set it, or change the end date in Reddit Ads Manager',
      REDDIT_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
    ],
    [
      "LinkedIn's gate off",
      LI,
      'the requested end date is not accepted: LinkedIn end-date updates are disabled on this deployment (LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED is not "true")',
      LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
    ],
    [
      "Reddit's $5-a-day 400, without its lead-in",
      RD,
      "the requested end date is not accepted: the longer flight puts the lifetime budget under Reddit's $5-a-day minimum",
      "The longer flight puts the lifetime budget under Reddit's $5-a-day minimum.",
    ],
    [
      "Reddit's adopted 409, without its lead-in",
      RD,
      "this campaign's end date cannot be changed here: this campaign records no ad group created by this service (it was adopted, or never fully provisioned), so its ad groups' end dates cannot be moved with it; change the end date in Reddit Ads Manager",
      "This campaign records no ad group created by this service (it was adopted, or never fully provisioned), so its ad groups' end dates cannot be moved with it; change the end date in Reddit Ads Manager.",
    ],
    [
      "Google's gate off",
      GG,
      'the requested dates are not accepted: Google Ads flight-date updates are disabled on this deployment (GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED is not "true"); ask an operator to set it',
      GOOGLE_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
    ],
    [
      "Meta's gate off",
      MT,
      'the requested dates are not accepted: Meta end-date updates are disabled on this deployment (META_SCHEDULE_UPDATE_ENABLED is not "true"); ask an operator to set it',
      META_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
    ],
    [
      "campaign-service's newer 409 lead-in, dropped (#925)",
      GG,
      "this campaign's dates cannot be changed here: the campaign has already started, so Google Ads does not allow its start date to change; send only the end date",
      'The campaign has already started, so Google Ads does not allow its start date to change; send only the end date.',
    ],
    [
      "campaign-service's start_date named in words",
      GG,
      'the requested dates are not accepted: start_date 2099-02-30 must be a calendar date, YYYY-MM-DD',
      'Start date 2099-02-30 must be a calendar date, YYYY-MM-DD.',
    ],
    [
      "campaign-service's newer 400 lead-in, dropped for Reddit too (#925)",
      RD,
      "the requested dates are not accepted: the longer flight puts the lifetime budget under Reddit's $5-a-day minimum",
      "The longer flight puts the lifetime budget under Reddit's $5-a-day minimum.",
    ],
  ])('%s', (_label, platform, message, expected) => {
    expect(campaignScheduleUpdateReadableMessage(platform, message)).toBe(expected);
  });
});

describe('campaignScheduleUpdateWithVerifyAdvice', () => {
  it.each<[CampaignSchedulePlatform, string, string]>([
    [RD, 'Internal server error.', `Internal server error. ${REDDIT_SCHEDULE_UPDATE_VERIFY_ADVICE}`],
    [LI, 'Internal server error.', `Internal server error. ${LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE}`],
    [MT, 'Internal server error.', `Internal server error. ${META_SCHEDULE_UPDATE_VERIFY_ADVICE}`],
    [RD, 'Verify it first.', 'Verify it first.'],
  ])('%s: %s', (platform, message, expected) => {
    expect(campaignScheduleUpdateWithVerifyAdvice(platform, message)).toBe(expected);
  });
});

describe('campaignScheduleStartDateRefusal', () => {
  it.each<[string, unknown, string, string | null]>([
    ['empty keeps the start', '', '2027-01-31', null],
    ['absent keeps the start', undefined, '2027-01-31', null],
    ['today', TODAY, '2027-01-31', null],
    ['the same day as the end', '2027-01-31', '2027-01-31', null],
    ['yesterday in UTC, still today west of UTC', '2026-12-17', '2027-01-31', null],
    ['two days ago', '2026-12-16', '2027-01-31', GOOGLE_SCHEDULE_UPDATE_START_PAST_MESSAGE],
    ['after the end', '2027-02-01', '2027-01-31', GOOGLE_SCHEDULE_UPDATE_END_BEFORE_START_MESSAGE],
    ['not a calendar day', '2027-02-30', '2027-03-31', GOOGLE_SCHEDULE_UPDATE_START_INVALID_MESSAGE],
    ['blank keeps the start', '  ', '2027-03-31', null],
  ])('%s', (_label, raw, endDate, expected) => {
    expect(campaignScheduleStartDateRefusal(raw, TODAY, endDate)).toBe(expected);
  });
});
