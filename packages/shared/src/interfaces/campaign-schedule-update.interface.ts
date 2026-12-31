// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// End-date change on Optimize, per platform: LinkedIn (#7462), Reddit (#7515), Google Ads (#7548, which can also move a
// start that has not come) and Meta (#7952). All are campaign-service's `update-campaign-schedule`; the platforms differ in how the end
// date is counted and in their wording.
// ---------------------------------------------------------------------------

/** The platforms whose end date the Optimize tab can change after launch. campaign-service refuses every other one. */
export type CampaignSchedulePlatform = 'linkedin-ads' | 'reddit-ads' | 'google-ads' | 'meta-ads';

/** Which platforms' end-date change this deployment turns on (`CampaignListResult` flags). */
export interface CampaignScheduleUpdateFlags {
  linkedIn: boolean;
  reddit: boolean;
  google: boolean;
  meta: boolean;
}

/** The per-platform wording and date rule of the end-date panel and its outcomes. */
export interface CampaignScheduleUpdateCopy {
  /** The platform's own name, as in "The campaign's end date on Reddit". */
  platformName: string;
  /** The field's visible label. */
  fieldLabel: string;
  /** What the panel says before anything is sent: how the platform counts the date and what is left alone. */
  note: string;
  /**
   * Days after today (UTC) of the earliest date the panel accepts: 0 where the platform runs the campaign through the
   * end date (LinkedIn, Meta), 1 where it stops at 00:00 UTC of it (Reddit), so today's has already passed, and -1 where it
   * counts in the ad account's own time zone (Google Ads): yesterday in UTC is still today somewhere west of UTC, so the
   * panel lets it through and campaign-service, which reads the account's zone, refuses a day that has passed there.
   */
  earliestOffsetDays: number;
  /** The refusal of a date before the earliest. */
  pastMessage: string;
  /** Why a row not yet on the platform cannot change its end date. */
  unprovisionedReason: string;
  /** Why an adopted row cannot change its end date, or `''` where an adopted row can (Google Ads). */
  adoptedReason: string;
  /** The optional start-date field's label where the platform can move a start that has not come (Google Ads), else `''`. */
  startFieldLabel: string;
  /** campaign-service's deployment gate for this platform, which its gate-off 400 names. */
  csFlag: string;
  /** That gate-off 400, in plain words. */
  csDisabledMessage: string;
  /** What a 412 tells the operator. */
  conflictMessage: string;
  /** The advice every unconfirmed outcome ends with. */
  verifyAdvice: string;
  /** The time zone the platform counts its dates in, as the success toast names it. */
  dateZone: string;
  /** The wording for a change nobody answered. */
  outcomeUnconfirmed: string;
  /** The short key in the panel's DOM ids and `data-testid`s (`li` keeps LinkedIn's existing ones). */
  domKey: string;
}
