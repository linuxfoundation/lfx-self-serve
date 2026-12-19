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
import type { CampaignSchedulePlatform, CampaignScheduleUpdateFlags } from '../interfaces/campaign-schedule-update.interface';
import {
  campaignScheduleEarliestEndDate,
  campaignScheduleEndDateRefusal,
  campaignScheduleUpdatePlatform,
  campaignScheduleUpdateReadableMessage,
  campaignScheduleUpdateUnavailableReason,
  campaignScheduleUpdateWithVerifyAdvice,
  isCampaignSchedulePlatform,
} from './campaign-schedule-update.utils';

const TODAY = '2026-12-18';
const LI: CampaignSchedulePlatform = 'linkedin-ads';
const RD: CampaignSchedulePlatform = 'reddit-ads';

describe('campaignScheduleUpdatePlatform', () => {
  it.each<[string, unknown, CampaignScheduleUpdateFlags, CampaignSchedulePlatform | null]>([
    ['LinkedIn, its flag on', 'linkedin-ads', { linkedIn: true, reddit: false }, LI],
    ['LinkedIn, only the Reddit flag on', 'linkedin-ads', { linkedIn: false, reddit: true }, null],
    ['Reddit, its flag on', 'reddit-ads', { linkedIn: false, reddit: true }, RD],
    ['Reddit, only the LinkedIn flag on', 'reddit-ads', { linkedIn: true, reddit: false }, null],
    ['another platform, both flags on', 'meta-ads', { linkedIn: true, reddit: true }, null],
    ['no platform', undefined, { linkedIn: true, reddit: true }, null],
  ])('%s', (_label, platform, flags, expected) => {
    expect(campaignScheduleUpdatePlatform(platform, flags)).toBe(expected);
  });
});

describe('isCampaignSchedulePlatform', () => {
  it.each<[unknown, boolean]>([
    ['linkedin-ads', true],
    ['reddit-ads', true],
    ['meta-ads', false],
    [undefined, false],
  ])('%s', (value, expected) => {
    expect(isCampaignSchedulePlatform(value)).toBe(expected);
  });
});

describe('campaignScheduleEarliestEndDate', () => {
  it.each<[string, CampaignSchedulePlatform, string, string]>([
    ['LinkedIn runs through the end date, so today', LI, TODAY, TODAY],
    ['Reddit stops at 00:00 UTC of it, so tomorrow', RD, TODAY, '2026-12-19'],
    ['Reddit across a month end', RD, '2027-01-31', '2027-02-01'],
    ['Reddit across a year end', RD, '2026-12-31', '2027-01-01'],
    ['Reddit across a leap day', RD, '2028-02-28', '2028-02-29'],
  ])('%s', (_label, platform, today, expected) => {
    expect(campaignScheduleEarliestEndDate(platform, today)).toBe(expected);
  });
});

describe('campaignScheduleEndDateRefusal', () => {
  it.each<[string, CampaignSchedulePlatform, unknown, string | null, string | null]>([
    ['LinkedIn: today', LI, TODAY, null, null],
    ['LinkedIn: yesterday', LI, '2026-12-17', null, LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE],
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
  ])('%s', (_label, platform, message, expected) => {
    expect(campaignScheduleUpdateReadableMessage(platform, message)).toBe(expected);
  });
});

describe('campaignScheduleUpdateWithVerifyAdvice', () => {
  it.each<[CampaignSchedulePlatform, string, string]>([
    [RD, 'Internal server error.', `Internal server error. ${REDDIT_SCHEDULE_UPDATE_VERIFY_ADVICE}`],
    [LI, 'Internal server error.', `Internal server error. ${LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE}`],
    [RD, 'Verify it first.', 'Verify it first.'],
  ])('%s: %s', (platform, message, expected) => {
    expect(campaignScheduleUpdateWithVerifyAdvice(platform, message)).toBe(expected);
  });
});
