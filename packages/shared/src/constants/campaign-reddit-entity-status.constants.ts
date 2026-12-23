// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignLeverUnconfirmedOutcome } from '../interfaces/campaign-optimize.interface';

// Pausing or resuming one Reddit ad group or ad from Optimize (#7524), through campaign-service's
// `toggle-reddit-ad-group-status` / `toggle-reddit-ad-status` (linuxfoundation/lfx-v2-campaign-service#908) and its list
// read `GET .../reddit-entities` (#911). Behind campaign-service's `REDDIT_ENTITY_STATUS_ENABLED` and this app's
// `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ENTITY_STATUS`.
//
// Deep-imported by convention, not re-exported from the constants barrel (historical; see package-architecture.md § "Shared files have no import-time side effects").

/** The only platform these levers serve. */
export const REDDIT_ENTITY_STATUS_PLATFORM = 'reddit-ads';

/** A Reddit ad group or ad id as campaign-service's levers accept it (`^[A-Za-z0-9_]+$`, at most 64). */
export const REDDIT_ENTITY_ID_PATTERN = /^[A-Za-z0-9_]{1,64}$/;

/** What Reddit Ads Manager is called in every "verify" sentence. */
export const REDDIT_ENTITY_VERIFY_ADVICE = 'Verify it in Reddit Ads Manager before retrying.';

/** The `code` the BFF answers when a change may or may not have reached Reddit. */
export const REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE = 'REDDIT_ENTITY_STATUS_UNCONFIRMED';

/** What the BFF says alongside `REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE`. */
export const REDDIT_ENTITY_STATUS_OUTCOME_UNCONFIRMED = `The status change could not be confirmed and may or may not have been applied on Reddit. ${REDDIT_ENTITY_VERIFY_ADVICE}`;

/**
 * How the BFF classifies a failed Reddit lever. campaign-service's words for a change that may have reached Reddit are
 * "status change is unconfirmed", "... are unconfirmed" (a lost write lock) and "status was changed on Reddit, but
 * verifying the campaign row failed"; its definite 503s say "nothing was changed".
 */
export const REDDIT_ENTITY_STATUS_UNCONFIRMED_OUTCOME: CampaignLeverUnconfirmedOutcome = {
  code: REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE,
  message: REDDIT_ENTITY_STATUS_OUTCOME_UNCONFIRMED,
  marker: /\bunconfirmed\b|\bstatus was changed\b/i,
};

/**
 * The `code` the BFF answers when Reddit holds the requested status but campaign-service could not record (or confirm
 * recording) LFX's deliberate pause: a partially applied change.
 */
export const REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE = 'REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED';

/** What the BFF says alongside `REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE`. */
export const REDDIT_ENTITY_PAUSE_RECORD_OUTCOME_UNCONFIRMED =
  "The status on Reddit is as requested, but whether LFX's pause record was updated (set after a pause, cleared after a resume) could not be confirmed. Check Paused by LFX after the reload, and verify the status in Reddit Ads Manager before resuming the campaign.";

/**
 * Matched against an answered 503 after the unconfirmed marker missed: campaign-service's `pauseRecordErr` says the
 * entity "WAS paused" / "is already paused" on Reddit, "but ... could not be confirmed" or "recording it ... failed".
 */
export const REDDIT_ENTITY_PAUSE_RECORD_MARKER = /\bcould not be confirmed\b|\brecording it on the campaign failed\b/i;

/** A 409 that says Reddit's status DID change (or already held), though the campaign row moved: partially applied. */
export const REDDIT_ENTITY_PARTIAL_CONFLICT_MARKER =
  /\bstatus was changed on Reddit\b|\bWAS (?:paused|resumed) on Reddit\b|\bis already (?:paused|resumed) on Reddit\b/i;

/** Fixed sentences for the panel, by outcome. */
export const REDDIT_ENTITY_MESSAGES = {
  stale: 'This campaign changed since it was loaded, so nothing was changed. Select Refresh campaigns, then try again.',
  versionMissing: 'Nothing was changed because the campaign version did not reach the service. Try again in a moment.',
  disabled: 'Pausing or resuming one Reddit ad group or ad is not turned on for this deployment yet.',
  forbidden: 'You do not have permission to change this campaign. Nothing was changed.',
  impersonating: 'Changes are unavailable while impersonating another user. Nothing was changed.',
  notFound: 'This campaign or its Reddit connection was not found. Nothing was changed.',
  failedFallback: 'The status could not be changed. Nothing was changed on Reddit.',
  readFailed: "This campaign's ad groups and ads could not be read.",
  mismatch: 'The answer did not match the change that was asked for.',
} as const;

/** The `code` and fixed sentence the BFF answers for a failed list read, by campaign-service's answered status. */
export const REDDIT_ENTITIES_READ_FAILURES = {
  disabled: { code: 'REDDIT_ENTITIES_NOT_ENABLED', message: REDDIT_ENTITY_MESSAGES.disabled },
  refused: { code: 'REDDIT_ENTITIES_REFUSED', message: 'Ad groups and ads are listed here for Reddit campaigns only.' },
  notFound: {
    code: 'REDDIT_ENTITIES_NOT_FOUND',
    message: "The campaign or its Reddit connection could not be found. Refresh campaigns; if it persists, check the project's Reddit connection.",
  },
  conflict: {
    code: 'REDDIT_ENTITIES_CONFLICT',
    message:
      "This campaign's ad groups and ads cannot be read now: it is not fully created on Reddit, or the project's Reddit connection or ad account does not match it.",
  },
  failed: { code: '', message: REDDIT_ENTITY_MESSAGES.readFailed },
} as const;

/** campaign-service's 400 while `REDDIT_ENTITY_STATUS_ENABLED` is off, on the read and on both levers. */
export const REDDIT_ENTITY_DISABLED_MARKER = /disabled on this deployment/i;

/** Unavailable reasons for the row's **Ad groups** disclosure. */
export const REDDIT_ENTITIES_UNPROVISIONED_REASON = 'This campaign has not been created on Reddit, so its ad groups cannot be changed here.';
export const REDDIT_ENTITIES_ADOPTED_REASON = 'This campaign was adopted, so its ad groups and ads are changed in Reddit Ads Manager.';

/** Why an open panel cannot change anything right now. */
export const REDDIT_ENTITIES_BLOCKED_BUSY_REASON = 'Another change to this campaign is in progress. Wait for it to finish.';
export const REDDIT_ENTITIES_BLOCKED_STALE_REASON = 'This campaign changed since it was loaded. Select Refresh campaigns before changing an ad group or ad.';

/** Why a direction is refused in the campaign's state, mirroring campaign-service's 409s (`reddit_entity_status.go`). */
export const REDDIT_ENTITY_RESUME_BLOCKED_DEGRADED_REASON =
  "This campaign still needs reconciliation, so its ad groups and ads can't be resumed here. They can still be paused to stop any spend.";
export const REDDIT_ENTITY_CHANGE_BLOCKED_CAMPAIGN_STATE_REASON =
  "This campaign is still provisioning or needs reconciliation, so its ad groups and ads can't be changed here until its status is resolved.";

/** The marker beside an entity LFX holds paused on purpose, and what it means. */
export const REDDIT_ENTITY_HELD_LABEL = 'Paused by LFX';
export const REDDIT_ENTITY_HELD_TOOLTIP = 'Paused here on purpose: resuming the campaign leaves it paused until it is resumed here.';
