// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// Google Ads flight-date change on Optimize (#7548): the Google Ads arm of campaign-service's `update-campaign-schedule`
// (linuxfoundation/lfx-v2-campaign-service#925), behind its own `GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED` and this app's
// `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_SCHEDULE_UPDATE`.
//
// Google counts both dates in the AD ACCOUNT's time zone, as at create: the campaign runs through 23:59:59 of its end
// date and starts at 00:00 of its start date. Google lets the start move only before the campaign starts, so the start
// is optional and campaign-service refuses it (409) once the campaign has started.
// ---------------------------------------------------------------------------

/** The Google Ads platform id whose flight dates the Optimize tab can change after launch. */
export const GOOGLE_SCHEDULE_UPDATE_PLATFORM = 'google-ads';

/** campaign-service's deployment gate for Google Ads, which its 400 names while it is off. */
export const GOOGLE_SCHEDULE_UPDATE_CS_FLAG = 'GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED';

/** The end-date field's label: the last day the campaign runs, in the ad account's time zone. */
export const GOOGLE_SCHEDULE_UPDATE_FIELD_LABEL = 'New end date (ad account time zone)';

/** The start-date field's label: optional, and only for a campaign that has not started. */
export const GOOGLE_SCHEDULE_UPDATE_START_FIELD_LABEL = 'New start date (optional, only before the campaign starts)';

/** What the Optimize panel says before anything is sent. */
export const GOOGLE_SCHEDULE_UPDATE_NOTE =
  "Google Ads runs the campaign through the end of the end date and starts it at the start of the start date, both in the ad account's time zone. Leave the start empty to keep it; Google Ads does not allow it to change once the campaign has started. Status, budget, bid and targeting are not changed.";

/** The end date is before today (UTC). The ad account's own day may differ by a day; campaign-service checks that. */
export const GOOGLE_SCHEDULE_UPDATE_PAST_MESSAGE =
  "Choose today or a later date. Google Ads runs the campaign through the end of this day in the ad account's time zone.";

/** The start date is not a calendar date. */
export const GOOGLE_SCHEDULE_UPDATE_START_INVALID_MESSAGE = 'Enter the start date as a real date (YYYY-MM-DD), or leave it empty.';

/** The start date is before today (UTC). */
export const GOOGLE_SCHEDULE_UPDATE_START_PAST_MESSAGE = 'Choose today or a later start date, or leave the start empty to keep it.';

/** The end date is before the requested start. */
export const GOOGLE_SCHEDULE_UPDATE_END_BEFORE_START_MESSAGE = 'The end date must not be before the start date.';

/** Why a Google Ads row cannot change its dates: it does not exist on Google Ads yet. */
export const GOOGLE_SCHEDULE_UPDATE_UNPROVISIONED_REASON = 'This campaign has not been created on Google Ads, so its dates cannot be changed.';

/** An adopted Google Ads campaign's dates CAN be changed: campaign-service needs no recorded ad group for them. */
export const GOOGLE_SCHEDULE_UPDATE_ADOPTED_REASON = '';

/** The advice every unconfirmed Google Ads date outcome ends with. */
export const GOOGLE_SCHEDULE_UPDATE_VERIFY_ADVICE = 'Verify the start and end dates in Google Ads before retrying.';

/** What a Google Ads date change answered with 412 tells the operator: Google may already hold the new dates. */
export const GOOGLE_SCHEDULE_UPDATE_CONFLICT_MESSAGE =
  'Someone else changed this campaign while you were viewing it, so this date change was not confirmed. Refresh the campaign list and verify the dates in Google Ads before changing them again.';

/** The BFF's wording for a Google Ads date change nobody answered: it may already be live on Google Ads. */
export const GOOGLE_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED =
  'The date change could not be confirmed and may already have been applied. Verify the start and end dates in Google Ads before retrying.';

/** campaign-service's 400 while `GOOGLE_ADS_SCHEDULE_UPDATE_ENABLED` is off, in plain words. */
export const GOOGLE_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE =
  'Changing Google Ads dates is not turned on in campaign-service yet. Ask an operator to turn it on, or change the dates in Google Ads.';
