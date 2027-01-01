// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// Meta end-date change on Optimize (#7952): the Meta arm of campaign-service's `update-campaign-schedule`
// (linuxfoundation/lfx-v2-campaign-service#979), behind its own `META_SCHEDULE_UPDATE_ENABLED` and this app's
// `LFX_CUTOVER_CAMPAIGN_SERVICE_META_SCHEDULE_UPDATE`.
//
// Meta keeps the flight on the AD SETS, not the campaign: campaign-service moves the end of each ad set it created to
// 23:59:59 UTC of `end_date`, as at create. With several ad sets a change can stop part way; its message then names each
// ad set's state, and sending the same date again finishes it (once any ad set
// Meta refused is fixed).
// ---------------------------------------------------------------------------

/** The Meta platform id whose end date the Optimize tab can change after launch. */
export const META_SCHEDULE_UPDATE_PLATFORM = 'meta-ads';

/** campaign-service's deployment gate for Meta, which its 400 names while it is off. */
export const META_SCHEDULE_UPDATE_CS_FLAG = 'META_SCHEDULE_UPDATE_ENABLED';

/** The field's label: the last day the campaign runs, in UTC. */
export const META_SCHEDULE_UPDATE_FIELD_LABEL = 'New end date (UTC)';

/** What the Optimize panel says before anything is sent. */
export const META_SCHEDULE_UPDATE_NOTE =
  'Meta runs the campaign through the end of this day in UTC. Every ad set LFX created for the campaign gets the new end; an ad set added in Meta Ads Manager keeps its own. The start, status, budget, bid and targeting are not changed.';

/** The end date is before today (UTC). */
export const META_SCHEDULE_UPDATE_PAST_MESSAGE = 'Choose today or a later date. Meta runs the campaign through the end of this day in UTC.';

/** Why a Meta row cannot change its end date: it does not exist on Meta yet. */
export const META_SCHEDULE_UPDATE_UNPROVISIONED_REASON = 'This campaign has not been created on Meta, so its end date cannot be changed.';

/** Why a Meta row cannot change its end date: campaign-service records no ad set for an adopted campaign. */
export const META_SCHEDULE_UPDATE_ADOPTED_REASON = 'This campaign was adopted, so its end date is changed in Meta Ads Manager.';

/** The advice every unconfirmed Meta end-date outcome ends with: some of the campaign's ad sets may have the new end. */
export const META_SCHEDULE_UPDATE_VERIFY_ADVICE = "Verify the end date of the campaign's ad sets in Meta Ads Manager before retrying.";

/**
 * What a Meta end-date change answered with 412 tells the operator. As on LinkedIn, campaign-service can answer 412 after
 * Meta took the new end, so the operator verifies first.
 */
export const META_SCHEDULE_UPDATE_CONFLICT_MESSAGE =
  "Someone else changed this campaign while you were viewing it, so this end date change was not confirmed. Refresh the campaign list and verify the end date of the campaign's ad sets in Meta Ads Manager before changing it again.";

/** The BFF's wording for a Meta end-date change nobody answered: it may already be live on Meta, perhaps in part. */
export const META_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED =
  "The end date change could not be confirmed and may already have been applied, possibly to only some of the campaign's ad sets. Verify the end date of the campaign's ad sets in Meta Ads Manager before retrying.";

/**
 * How campaign-service's 503 starts when only some of a Meta campaign's ad sets took the new end
 * (linuxfoundation/lfx-v2-campaign-service#1163). The rest names them and says what to do. Lower case.
 */
export const META_SCHEDULE_UPDATE_CS_PARTIAL_LEAD_IN = 'the campaign end date change is not complete:';

/** campaign-service's 400 while `META_SCHEDULE_UPDATE_ENABLED` is off, in plain words. */
export const META_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE =
  'Changing a Meta end date is not turned on in campaign-service yet. Change the end date in Meta Ads Manager, or ask an operator to turn it on.';
