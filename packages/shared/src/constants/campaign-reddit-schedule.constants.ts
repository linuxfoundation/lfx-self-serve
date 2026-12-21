// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// Reddit end-date change on Optimize (#7515): the Reddit arm of campaign-service's `update-campaign-schedule`
// (linuxfoundation/lfx-v2-campaign-service#903), behind its own `REDDIT_SCHEDULE_UPDATE_ENABLED` and this app's
// `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_SCHEDULE_UPDATE`.
//
// Reddit counts the end date differently from LinkedIn: campaign-service sends `end_time` as 00:00 UTC OF `end_date`,
// as at create, so the end date itself is not served. The panel keeps the date the user picks as the date sent and
// recorded, and says plainly that the campaign stops at the START of that day (UTC).
// ---------------------------------------------------------------------------

/** The Reddit platform id whose end date the Optimize tab can change after launch. */
export const REDDIT_SCHEDULE_UPDATE_PLATFORM = 'reddit-ads';

/** campaign-service's deployment gate for Reddit, which its 400 names while it is off. */
export const REDDIT_SCHEDULE_UPDATE_CS_FLAG = 'REDDIT_SCHEDULE_UPDATE_ENABLED';

/** The field's label: the day the campaign stops, at its very start in UTC. */
export const REDDIT_SCHEDULE_UPDATE_FIELD_LABEL = 'Stops at 00:00 UTC on';

/** What the Optimize panel says before anything is sent. */
export const REDDIT_SCHEDULE_UPDATE_NOTE =
  'Reddit stops the campaign at 00:00 UTC at the start of this day, so the day before is the last day it serves. The campaign and every ad group created with it get the new end. Its start, status, budget, bid and targeting are not changed.';

/** The end date is today (UTC) or earlier: its 00:00 UTC has already passed. */
export const REDDIT_SCHEDULE_UPDATE_PAST_MESSAGE =
  'Choose tomorrow or a later date. Reddit stops the campaign at 00:00 UTC of this day, and that time has already passed for today in UTC.';

/** Why a Reddit row cannot change its end date: it does not exist on Reddit yet. */
export const REDDIT_SCHEDULE_UPDATE_UNPROVISIONED_REASON = 'This campaign has not been created on Reddit, so its end date cannot be changed.';

/** Why a Reddit row cannot change its end date: campaign-service records no ad group for an adopted campaign. */
export const REDDIT_SCHEDULE_UPDATE_ADOPTED_REASON = 'This campaign was adopted, so its end date is changed in Reddit Ads Manager.';

/** The advice every unconfirmed Reddit end-date outcome ends with: some of the campaign's ad groups may have the new end. */
export const REDDIT_SCHEDULE_UPDATE_VERIFY_ADVICE = 'Verify the end date of the campaign and its ad groups in Reddit Ads Manager before retrying.';

/**
 * What a Reddit end-date change answered with 412 tells the operator. As on LinkedIn, campaign-service can answer 412
 * after Reddit took the new end, so the operator verifies first.
 */
export const REDDIT_SCHEDULE_UPDATE_CONFLICT_MESSAGE =
  'Someone else changed this campaign while you were viewing it, so this end date change was not confirmed. Refresh the campaign list and verify the end date in Reddit Ads Manager before changing it again.';

/** The BFF's wording for a Reddit end-date change nobody answered: it may already be live on Reddit, perhaps in part. */
export const REDDIT_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED =
  'The end date change could not be confirmed and may already have been applied, possibly to only some of the campaign and its ad groups. Verify the end date of the campaign and its ad groups in Reddit Ads Manager before retrying.';

/** campaign-service's 400 while `REDDIT_SCHEDULE_UPDATE_ENABLED` is off, in plain words. */
export const REDDIT_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE =
  'Changing a Reddit end date is not turned on in campaign-service yet. Change the end date in Reddit Ads Manager, or ask an operator to turn it on.';
