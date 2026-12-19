// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Changing a live Reddit campaign's targeting from the Optimize tab (#7525), through the Reddit arm of campaign-service's
 * `update-campaign-targeting` (linuxfoundation/lfx-v2-campaign-service#909) and the read it opens on (#912).
 *
 * Campaign-only: NOT re-exported from the constants barrel, which is on the eager path (#7522). Deep-import
 * `@lfx-one/shared/constants/campaign-reddit-targeting-update.constants`.
 */

/** The platform the Reddit targeting change is for, sent as the BFF route's `platform` (never upstream). */
export const REDDIT_TARGETING_UPDATE_PLATFORM = 'reddit-ads';

/** campaign-service's caps on `reddit_targeting` (`RedditTargetingUpdate` in its design). */
export const REDDIT_TARGETING_UPDATE_LIMITS = {
  communities: 100,
  interests: 200,
  interestLength: 100,
  geolocations: 300,
  excludedGeolocations: 100,
  /** The longest location id this side accepts; Reddit's region, city and DMA ids are far shorter. */
  locationLength: 64,
} as const;

/** The four members of `reddit_targeting`, in the order the panel shows them. */
export const REDDIT_TARGETING_UPDATE_MEMBERS = ['communities', 'interests', 'geolocations', 'excluded_geolocations'] as const;

/** Each member's label in the panel and its messages. */
export const REDDIT_TARGETING_UPDATE_MEMBER_LABELS = {
  communities: 'Communities',
  interests: 'Interests',
  geolocations: 'Locations',
  excluded_geolocations: 'Excluded locations',
} as const;

/** Shown when a member is not editable and campaign-service gave no reason. */
export const REDDIT_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK = 'This cannot be changed from LFX. Change it in Reddit Ads Manager.';

/** The warning when the ad groups disagree on locations (`geolocations_differ`): a save writes the union to all of them. */
export const REDDIT_TARGETING_UPDATE_GEO_DIFFER_WARNING =
  "The campaign's ad groups target different locations. These are all of them together: saving sends this list to every ad group.";

/** The warning when the ad groups disagree on excluded locations (`excluded_geolocations_differ`). */
export const REDDIT_TARGETING_UPDATE_EXCLUDED_DIFFER_WARNING =
  "The campaign's ad groups exclude different locations. These are all of them together: saving sends this list to every ad group.";

/** The panel's lead: what a change does. */
export const REDDIT_TARGETING_UPDATE_NOTE =
  'Each list you change replaces what the campaign targets on Reddit. Lists you leave as they are are not sent. Communities and interests go to the community ad group; locations go to every ad group.';

/** Under each location box: what the campaign holds shows and can be removed, but only countries can be added here. */
export const REDDIT_TARGETING_UPDATE_LOCATIONS_NOTE =
  'Regions, cities and DMAs already on the campaign show here and can be removed, but only countries can be added in this panel.';

/** The confirm step's warning. */
export const REDDIT_TARGETING_UPDATE_CONFIRM_WARNING = 'This changes a live campaign and can widen or narrow who sees its ads.';

/** Shown when nothing was changed and Save is pressed. */
export const REDDIT_TARGETING_UPDATE_NO_CHANGE = 'Nothing has changed. Change a list before saving.';

/** A 412: the campaign changed since it was loaded. Only Refresh campaigns re-reads its status and validator. */
export const REDDIT_TARGETING_UPDATE_CONFLICT_MESSAGE = 'This campaign changed since it was loaded. Select Refresh campaigns before changing its targeting.';

/** A 428: the change reached campaign-service without its version, so nothing was changed and the version need not have moved. */
export const REDDIT_TARGETING_UPDATE_VERSION_MISSING_MESSAGE =
  'The targeting was not changed because the campaign version did not reach the service. Try again in a moment.';

/** A keyword add or removal, or a negative keyword write, of the campaign is in flight: it holds the same ad-group lock. */
export const REDDIT_TARGETING_UPDATE_KEYWORD_BUSY_REASON = 'A keyword change to this campaign is still in progress. Change the targeting once it finishes.';

/** A change nobody confirmed (no answer, a 503, a partial write). */
export const REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED =
  "The targeting change was not confirmed, and part of it may have been applied. Check the campaign's targeting in Reddit Ads Manager before trying again.";

/** A definite refusal with no message of its own. */
export const REDDIT_TARGETING_UPDATE_FAILURE_FALLBACK = 'The targeting was not changed. Try again in a moment.';

/** The read failed with no usable reason. */
export const REDDIT_TARGETING_READ_FAILURE_FALLBACK = "The campaign's targeting could not be read. Try again in a moment.";

/** The advice added to an unconfirmed message that does not already say where to check. */
export const REDDIT_TARGETING_UPDATE_VERIFY_ADVICE = 'Verify the targeting in Reddit Ads Manager before trying again.';

/** Why a Reddit row offers no targeting change: not created on Reddit yet. */
export const REDDIT_TARGETING_UPDATE_UNPROVISIONED_REASON = 'The campaign is not on Reddit yet, so its targeting cannot be changed.';

/** Why a Reddit row offers no targeting change: adopted, so LFX recorded no ad group to write. */
export const REDDIT_TARGETING_UPDATE_ADOPTED_REASON = 'This campaign was adopted. Change its targeting in Reddit Ads Manager.';
