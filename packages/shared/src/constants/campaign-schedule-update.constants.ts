// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignSchedulePlatform, CampaignScheduleUpdateCopy } from '../interfaces/campaign-schedule-update.interface';
import {
  LINKEDIN_SCHEDULE_UPDATE_ADOPTED_REASON,
  LINKEDIN_SCHEDULE_UPDATE_CONFLICT_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_CS_FLAG,
  LINKEDIN_SCHEDULE_UPDATE_NOTE,
  LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
  LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_PLATFORM,
  LINKEDIN_SCHEDULE_UPDATE_UNPROVISIONED_REASON,
  LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE,
} from './campaign-linkedin-schedule.constants';
import {
  REDDIT_SCHEDULE_UPDATE_ADOPTED_REASON,
  REDDIT_SCHEDULE_UPDATE_CONFLICT_MESSAGE,
  REDDIT_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  REDDIT_SCHEDULE_UPDATE_CS_FLAG,
  REDDIT_SCHEDULE_UPDATE_FIELD_LABEL,
  REDDIT_SCHEDULE_UPDATE_NOTE,
  REDDIT_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
  REDDIT_SCHEDULE_UPDATE_PAST_MESSAGE,
  REDDIT_SCHEDULE_UPDATE_PLATFORM,
  REDDIT_SCHEDULE_UPDATE_UNPROVISIONED_REASON,
  REDDIT_SCHEDULE_UPDATE_VERIFY_ADVICE,
} from './campaign-reddit-schedule.constants';
import {
  GOOGLE_SCHEDULE_UPDATE_ADOPTED_REASON,
  GOOGLE_SCHEDULE_UPDATE_CONFLICT_MESSAGE,
  GOOGLE_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  GOOGLE_SCHEDULE_UPDATE_CS_FLAG,
  GOOGLE_SCHEDULE_UPDATE_FIELD_LABEL,
  GOOGLE_SCHEDULE_UPDATE_NOTE,
  GOOGLE_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
  GOOGLE_SCHEDULE_UPDATE_PAST_MESSAGE,
  GOOGLE_SCHEDULE_UPDATE_PLATFORM,
  GOOGLE_SCHEDULE_UPDATE_START_FIELD_LABEL,
  GOOGLE_SCHEDULE_UPDATE_UNPROVISIONED_REASON,
  GOOGLE_SCHEDULE_UPDATE_VERIFY_ADVICE,
} from './campaign-google-schedule.constants';

/** The LinkedIn end-date field's label: LinkedIn runs the campaign through the end of this day in UTC. */
export const LINKEDIN_SCHEDULE_UPDATE_FIELD_LABEL = 'New end date (UTC)';

/**
 * The end-date panel's wording and date rule per platform (#7462, #7515). LinkedIn runs a campaign THROUGH its end date,
 * so today (UTC) is the earliest; Reddit stops it at 00:00 UTC OF its end date, so tomorrow (UTC) is the earliest. Google
 * Ads (#7548) runs it through its end date in the ad account's time zone, so today (UTC) is the earliest offered and
 * campaign-service holds the date against the account's own day; Google alone offers a start date.
 */
export const CAMPAIGN_SCHEDULE_UPDATE_COPY: Readonly<Record<CampaignSchedulePlatform, CampaignScheduleUpdateCopy>> = {
  [LINKEDIN_SCHEDULE_UPDATE_PLATFORM]: {
    platformName: 'LinkedIn',
    fieldLabel: LINKEDIN_SCHEDULE_UPDATE_FIELD_LABEL,
    note: LINKEDIN_SCHEDULE_UPDATE_NOTE,
    earliestOffsetDays: 0,
    pastMessage: LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE,
    unprovisionedReason: LINKEDIN_SCHEDULE_UPDATE_UNPROVISIONED_REASON,
    adoptedReason: LINKEDIN_SCHEDULE_UPDATE_ADOPTED_REASON,
    startFieldLabel: '',
    csFlag: LINKEDIN_SCHEDULE_UPDATE_CS_FLAG,
    csDisabledMessage: LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
    conflictMessage: LINKEDIN_SCHEDULE_UPDATE_CONFLICT_MESSAGE,
    verifyAdvice: LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE,
    dateZone: 'UTC',
    outcomeUnconfirmed: LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
    domKey: 'li',
  },
  [REDDIT_SCHEDULE_UPDATE_PLATFORM]: {
    platformName: 'Reddit',
    fieldLabel: REDDIT_SCHEDULE_UPDATE_FIELD_LABEL,
    note: REDDIT_SCHEDULE_UPDATE_NOTE,
    earliestOffsetDays: 1,
    pastMessage: REDDIT_SCHEDULE_UPDATE_PAST_MESSAGE,
    unprovisionedReason: REDDIT_SCHEDULE_UPDATE_UNPROVISIONED_REASON,
    adoptedReason: REDDIT_SCHEDULE_UPDATE_ADOPTED_REASON,
    startFieldLabel: '',
    csFlag: REDDIT_SCHEDULE_UPDATE_CS_FLAG,
    csDisabledMessage: REDDIT_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
    conflictMessage: REDDIT_SCHEDULE_UPDATE_CONFLICT_MESSAGE,
    verifyAdvice: REDDIT_SCHEDULE_UPDATE_VERIFY_ADVICE,
    dateZone: 'UTC',
    outcomeUnconfirmed: REDDIT_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
    domKey: 'rd',
  },
  [GOOGLE_SCHEDULE_UPDATE_PLATFORM]: {
    platformName: 'Google Ads',
    fieldLabel: GOOGLE_SCHEDULE_UPDATE_FIELD_LABEL,
    note: GOOGLE_SCHEDULE_UPDATE_NOTE,
    // The account's today can be UTC's yesterday; campaign-service checks the account's own day.
    earliestOffsetDays: -1,
    pastMessage: GOOGLE_SCHEDULE_UPDATE_PAST_MESSAGE,
    unprovisionedReason: GOOGLE_SCHEDULE_UPDATE_UNPROVISIONED_REASON,
    adoptedReason: GOOGLE_SCHEDULE_UPDATE_ADOPTED_REASON,
    startFieldLabel: GOOGLE_SCHEDULE_UPDATE_START_FIELD_LABEL,
    csFlag: GOOGLE_SCHEDULE_UPDATE_CS_FLAG,
    csDisabledMessage: GOOGLE_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
    conflictMessage: GOOGLE_SCHEDULE_UPDATE_CONFLICT_MESSAGE,
    verifyAdvice: GOOGLE_SCHEDULE_UPDATE_VERIFY_ADVICE,
    dateZone: "ad account's time zone",
    outcomeUnconfirmed: GOOGLE_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
    domKey: 'gg',
  },
};
