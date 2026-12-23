// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CAMPAIGN_UNAVAILABLE_REASONS } from '../constants/campaign.constants';
import {
  LINKEDIN_SCHEDULE_UPDATE_ADOPTED_REASON,
  LINKEDIN_SCHEDULE_UPDATE_BLOCKED_BUSY_REASON,
  LINKEDIN_SCHEDULE_UPDATE_BLOCKED_STALE_REASON,
  LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_UNPROVISIONED_REASON,
} from '../constants/campaign-linkedin-schedule.constants';
import {
  linkedInScheduleEndDateShapeRefusal,
  linkedInScheduleUpdateBlockedReason,
  linkedInScheduleUpdateReadableMessage,
  linkedInScheduleUpdateTodayUtc,
} from './campaign-linkedin-schedule-update.utils';
import { campaignScheduleEndDateRefusal, campaignScheduleUpdateUnavailableReason } from './campaign-schedule-update.utils';

// LinkedIn's date and availability rows, run through the per-platform helpers that now hold the rule (#7515).

const TODAY = '2026-12-18';

describe('linkedInScheduleUpdateTodayUtc', () => {
  it.each<[string, string, string]>([
    ['midday UTC', '2026-12-18T12:00:00Z', '2026-12-18'],
    ['evening in California is already tomorrow in UTC', '2026-12-18T17:30:00-08:00', '2026-12-19'],
    ['the last millisecond of the UTC day', '2026-12-18T23:59:59.999Z', '2026-12-18'],
  ])('%s', (_label, iso, expected) => {
    expect(linkedInScheduleUpdateTodayUtc(new Date(iso))).toBe(expected);
  });
});

describe('campaignScheduleEndDateRefusal (LinkedIn)', () => {
  it.each<[string, unknown, string | null]>([
    ['a later date', '2027-03-31', null],
    ['today (UTC): it runs to the end of the day', TODAY, null],
    ['surrounding blanks are ignored', ' 2027-01-05 ', null],
    ['a leap day that exists', '2028-02-29', null],
    ['empty', '', LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE],
    ['blank', '   ', LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE],
    ['not a string', 20270331, LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE],
    ['missing', undefined, LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE],
    ['another format', '03/31/2027', LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE],
    ['a timestamp', '2027-03-31T00:00:00Z', LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE],
    ['a day that does not exist', '2027-02-30', LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE],
    ['a leap day in a common year', '2027-02-29', LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE],
    ['month 13', '2027-13-01', LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE],
    ['yesterday', '2026-12-17', LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE],
    ['last year', '2025-12-31', LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE],
  ])('%s', (_label, raw, expected) => {
    expect(campaignScheduleEndDateRefusal('linkedin-ads', raw, TODAY)).toBe(expected);
  });

  it.each<[string, string, string | null, string | null]>([
    ['the retried date, though past: campaign-service repairs its record', '2026-12-17', '2026-12-17', null],
    ['another past date while retrying', '2026-12-16', '2026-12-17', LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE],
    ['a retried date that is not a date', '2026-02-30', '2026-02-30', LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE],
  ])('retry: %s', (_label, raw, retryOf, expected) => {
    expect(campaignScheduleEndDateRefusal('linkedin-ads', raw, TODAY, retryOf)).toBe(expected);
  });
});

describe('linkedInScheduleEndDateShapeRefusal', () => {
  it.each<[string, unknown, string | null]>([
    ['a past date is left to campaign-service', '2020-01-01', null],
    ['empty', '', LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE],
    ['a day that does not exist', '2027-02-30', LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE],
  ])('%s', (_label, raw, expected) => {
    expect(linkedInScheduleEndDateShapeRefusal(raw)).toBe(expected);
  });
});

describe('campaignScheduleUpdateUnavailableReason (LinkedIn)', () => {
  it.each<[string, { platform_campaign_id?: string; adopted?: boolean }, string, string]>([
    ['a live campaign', { platform_campaign_id: '123456' }, 'active', ''],
    ['a paused campaign', { platform_campaign_id: '123456' }, 'paused', ''],
    ['not on LinkedIn yet', {}, 'active', LINKEDIN_SCHEDULE_UPDATE_UNPROVISIONED_REASON],
    ['a blank platform id', { platform_campaign_id: ' ' }, 'active', LINKEDIN_SCHEDULE_UPDATE_UNPROVISIONED_REASON],
    ['adopted', { platform_campaign_id: '123456', adopted: true }, 'active', LINKEDIN_SCHEDULE_UPDATE_ADOPTED_REASON],
    ['removed', { platform_campaign_id: '123456' }, 'deleted', CAMPAIGN_UNAVAILABLE_REASONS['deleted']],
  ])('%s', (_label, campaign, status, expected) => {
    expect(campaignScheduleUpdateUnavailableReason('linkedin-ads', campaign, status)).toBe(expected);
  });
});

describe('linkedInScheduleUpdateBlockedReason', () => {
  it.each<[boolean, boolean, string]>([
    [false, false, ''],
    [true, false, LINKEDIN_SCHEDULE_UPDATE_BLOCKED_STALE_REASON],
    [true, true, LINKEDIN_SCHEDULE_UPDATE_BLOCKED_STALE_REASON],
    [false, true, LINKEDIN_SCHEDULE_UPDATE_BLOCKED_BUSY_REASON],
  ])('conflicted=%s busy=%s', (conflicted, busy, expected) => {
    expect(linkedInScheduleUpdateBlockedReason(conflicted, busy)).toBe(expected);
  });
});

describe('linkedInScheduleUpdateReadableMessage', () => {
  it.each<[string, string, string]>([
    [
      "campaign-service's gate off",
      'the requested end date is not accepted: LinkedIn end-date updates are disabled on this deployment (LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED is not "true"); ask an operator to set it, or change the end date in LinkedIn Campaign Manager',
      LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
    ],
    ['a 400 reason', 'the requested end date is not accepted: end_date 2026-12-01 is in the past', 'End date 2026-12-01 is in the past.'],
    [
      'a 409 reason',
      "this campaign's end date cannot be changed here: the campaign is ARCHIVED on LinkedIn; reactivate it in LinkedIn Campaign Manager to change its end date",
      'The campaign is ARCHIVED on LinkedIn; reactivate it in LinkedIn Campaign Manager to change its end date.',
    ],
    ['no lead-in', 'end date changes are supported for LinkedIn campaigns only', 'End date changes are supported for LinkedIn campaigns only.'],
    ['already a sentence', 'The end date could not be changed.', 'The end date could not be changed.'],
    ['empty', '', ''],
  ])('%s', (_label, message, expected) => {
    expect(linkedInScheduleUpdateReadableMessage(message)).toBe(expected);
  });
});
