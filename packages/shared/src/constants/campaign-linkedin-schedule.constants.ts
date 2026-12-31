// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// LinkedIn end-date change on Optimize (LinkedIn brief row L20, #7462): campaign-service's
// `update-campaign-schedule` (linuxfoundation/lfx-v2-campaign-service#877), behind its own
// `LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED` and this app's `LFX_CUTOVER_CAMPAIGN_SERVICE_LINKEDIN_SCHEDULE_UPDATE`.
// ---------------------------------------------------------------------------

/** The platform whose end date the Optimize tab can change after launch. campaign-service refuses every other one. */
export const LINKEDIN_SCHEDULE_UPDATE_PLATFORM = 'linkedin-ads';

/** campaign-service's `end_date` pattern: `YYYY-MM-DD`. A calendar check follows it. */
export const LINKEDIN_SCHEDULE_UPDATE_DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/** campaign-service's deployment gate, which its 400 names while it is off. */
export const LINKEDIN_SCHEDULE_UPDATE_CS_FLAG = 'LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED';

/** What the Optimize panel says before anything is sent. */
export const LINKEDIN_SCHEDULE_UPDATE_NOTE =
  'The campaign runs through the end of this day in UTC. Its start, status, budget, bid and targeting are not changed. If the campaign group ends earlier, LinkedIn moves the group end too.';

/** The end date is empty. */
export const LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE = 'Choose the new end date.';

/** The end date is not a `YYYY-MM-DD` calendar date. */
export const LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE = 'Enter the end date as a real date (YYYY-MM-DD).';

/** The end date is before today in UTC, so its last moment has already passed. */
export const LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE = 'Choose today or a later date. The end date is counted in UTC, so it may already be tomorrow there.';

/** Why a LinkedIn row cannot change its end date: it does not exist on LinkedIn yet. */
export const LINKEDIN_SCHEDULE_UPDATE_UNPROVISIONED_REASON = 'This campaign has not been created on LinkedIn, so its end date cannot be changed.';

/** Why a LinkedIn row cannot change its end date: campaign-service refuses an adopted campaign's schedule. */
export const LINKEDIN_SCHEDULE_UPDATE_ADOPTED_REASON = 'This campaign was adopted, so its end date is changed in LinkedIn Campaign Manager.';

/**
 * What an end-date change answered with 412 tells the operator. Usually nothing was changed, but campaign-service also
 * answers 412 when its row write loses a version race AFTER LinkedIn took the new end, so the operator verifies first.
 */
export const LINKEDIN_SCHEDULE_UPDATE_CONFLICT_MESSAGE =
  'Someone else changed this campaign while you were viewing it, so this end date change was not confirmed. Refresh the campaign list and verify the end date in LinkedIn Campaign Manager before changing it again.';

/** Why the end-date panel cannot submit while a 412 has proved the row's validator stale. */
export const LINKEDIN_SCHEDULE_UPDATE_BLOCKED_STALE_REASON =
  'This campaign changed since the list was read. Refresh the campaign list before changing its end date.';

/** Why the end-date panel cannot submit while another change of the row is in flight. */
export const LINKEDIN_SCHEDULE_UPDATE_BLOCKED_BUSY_REASON = 'Another change to this campaign is still in progress. Change the end date once it finishes.';

/** Why a LinkedIn row's end-date panel refuses a save once the row no longer offers the change (the flag went off). */
export const LINKEDIN_SCHEDULE_UPDATE_NOT_OFFERED_MESSAGE = 'Changing the end date is not available for this campaign right now.';

/** The advice every unconfirmed end-date outcome ends with, so the toast carries it when the panel is gone. */
export const LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE = 'Verify the end date in LinkedIn Campaign Manager before retrying.';

/** The BFF's wording for an end-date change nobody answered: it may already be live on LinkedIn. */
export const LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED =
  'The end date change could not be confirmed and may already have been applied. Verify the end date in LinkedIn Campaign Manager before retrying.';

/** Why the row cannot be changed: the campaign list carried no ETag for it. */
export const LINKEDIN_SCHEDULE_UPDATE_NOT_INDEXED_MESSAGE = 'This campaign cannot be changed until it is re-indexed.';

/**
 * campaign-service's 500 for a fault found before the platform was written (the LF system connection, stored
 * credentials): a definite failure, unlike its 500 after the platform confirmed. Lower case; it says "dates" since
 * linuxfoundation/lfx-v2-campaign-service#925.
 */
export const LINKEDIN_SCHEDULE_UPDATE_CS_DEFINITE_500S: readonly string[] = [
  'the campaign end date could not be changed',
  'the campaign dates could not be changed',
];

/** Shown for an end-date refusal whose response carried no readable message. */
export const LINKEDIN_SCHEDULE_UPDATE_FAILURE_FALLBACK = 'The end date could not be changed.';

/** campaign-service's 400 while `LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED` is off, in plain words. */
export const LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE =
  'Changing a LinkedIn end date is not turned on in campaign-service yet. Change the end date in LinkedIn Campaign Manager, or ask an operator to turn it on.';

/**
 * The lead-ins campaign-service puts before its own reason (`scheduleWriteError`, internal/service/brief_schedule.go).
 * They repeat what the panel's heading already says, so the readable message drops them and keeps the reason.
 */
export const LINKEDIN_SCHEDULE_UPDATE_CS_PREFIXES: readonly string[] = [
  'the requested end date is not accepted: ',
  "this campaign's end date cannot be changed here: ",
  // campaign-service's lead-ins since it learned to move a Google Ads start (#925): the same, naming "dates".
  'the requested dates are not accepted: ',
  "this campaign's dates cannot be changed here: ",
];
