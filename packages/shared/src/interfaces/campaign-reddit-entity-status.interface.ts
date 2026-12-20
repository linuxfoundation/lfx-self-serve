// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { RedditAdCreativeChange } from './campaign-reddit-ad-creative.interface';

// Pausing or resuming one Reddit ad group or ad from Optimize (#7524), through campaign-service's
// `toggle-reddit-ad-group-status` / `toggle-reddit-ad-status` (linuxfoundation/lfx-v2-campaign-service#908) and its
// list read `GET .../reddit-entities` (linuxfoundation/lfx-v2-campaign-service#911). Behind campaign-service's
// `REDDIT_ENTITY_STATUS_ENABLED` and this app's `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_ENTITY_STATUS`.

/** What a Reddit lever addresses: one ad group or one ad. */
export type RedditEntityKind = 'ad_group' | 'ad';

/** The status a Reddit lever can ask for, in Reddit's vocabulary. */
export type RedditEntityRequestedStatus = 'ACTIVE' | 'PAUSED';

/** Whether campaign-service could read the entity from Reddit (`read`), could not (`unknown`), or found it elsewhere (`conflict`). */
export type RedditEntityReadState = 'read' | 'unknown' | 'conflict';

/** One recorded ad group or ad, as `GET .../reddit-entities` lists it. */
export interface CampaignServiceRedditEntity {
  id: string;
  kind: RedditEntityKind;
  /** Absent when Reddit did not report it. */
  name?: string;
  /** For an ad: the ad group the campaign records it in. */
  parent_ad_group_id?: string;
  /** For an ad group: what it targets. */
  targeting?: 'communities' | 'keywords';
  read_state: RedditEntityReadState;
  /** Reddit's configured status, when read. */
  configured_status?: 'ACTIVE' | 'PAUSED' | 'ARCHIVED' | 'DELETED';
  /** campaign-service's record: LFX holds this entity paused on purpose, so a campaign resume leaves it paused. */
  deliberately_paused: boolean;
  /** campaign-service's sentence for an `unknown` or `conflict` entry. */
  reason?: string;
}

/** `GET .../reddit-entities`, with the response's ETag header carried as `etag` (the row's version at read time; never sent to a lever). */
export interface CampaignServiceRedditEntities {
  campaign_id: string;
  platform_campaign_id?: string;
  read_at: string;
  entities: CampaignServiceRedditEntity[];
  entity_count: number;
  truncated: boolean;
  /** Why the list is empty or partial (an adopted campaign records none). */
  reason?: string;
  /** The campaign row's ETag at the time of the read. */
  etag?: string;
}

/** The 200 of either lever (`reddit-entity-status-change`), with the ETag header carried as `etag`. */
export interface CampaignServiceRedditEntityStatusChange {
  campaign_id: string;
  entity: RedditEntityKind;
  entity_id: string;
  requested_status: RedditEntityRequestedStatus;
  previous_status?: string;
  outcome: 'APPLIED' | 'ALREADY_IN_STATE';
  deliberately_paused: boolean;
  etag?: string;
}

/** The BFF body of either lever: `POST /api/campaigns/:campaignId/reddit-{ad-groups|ads}/:entityId/status?project=`. */
export interface RedditEntityStatusRequest {
  briefId: string;
  status: RedditEntityRequestedStatus;
  etag: string;
}

/** One action an entity row offers. */
export interface RedditEntityAction {
  status: RedditEntityRequestedStatus;
  label: string;
  /** Why campaign-service refuses this direction while the CAMPAIGN is in its current state, or `''` (see `RedditEntityCampaignEligibility`). */
  blockedReason: string;
  /**
   * Reddit reported the entity in `status` when the list was read, so campaign-service is expected to answer
   * ALREADY_IN_STATE and only record the pause (Hold paused) or clear it (Clear LFX pause). If the status was changed in
   * Reddit Ads Manager since, the lever DOES write to Reddit, which the confirmation says.
   */
  recordOnly: boolean;
}

/**
 * Which directions campaign-service accepts for a Reddit campaign's ad groups and ads in its current state
 * (`redditEntityCampaignEligibility`): both while toggleable, PAUSE only under `created_degraded`, none otherwise.
 */
export interface RedditEntityCampaignEligibility {
  pause: boolean;
  resume: boolean;
  /** Why a refused direction is refused, or `''` when both are allowed. */
  reason: string;
}

/** What a settled change means for the campaign row's validator (`redditEntityValidatorAfter`). */
export type RedditEntityValidatorEffect = 'adopt' | 'conflict' | 'hold' | 'keep';

/** One row of the panel: an ad group, or an ad nested under one. */
export interface RedditEntityDisplayRow {
  entity: CampaignServiceRedditEntity;
  name: string;
  /** True for an ad (shown under its ad group). */
  nested: boolean;
  /** Reddit's status in words, or `''` when it was not read. */
  statusLabel: string;
  /** The actions offered (none for an unknown, conflict, archived or deleted entry). */
  actions: RedditEntityAction[];
  /** Why no action is offered, or a note on a mismatch; `''` when there is nothing to say. */
  note: string;
}

/** How one change ended, as the panel shows it. */
export interface RedditEntityChangeOutcome {
  state: 'applied' | 'already' | 'unconfirmed' | 'partial' | 'conflict' | 'failed';
  message: string;
}

/** A settled change, kept by the Optimize tab per campaign so it outlives the panel: its outcome and the entity it was for. */
export interface RedditEntityRowOutcome extends RedditEntityChangeOutcome {
  entityId: string;
  /** The text colour class for `state` (`redditEntityOutcomeTone`). */
  tone: string;
}

/** The change the operator picked on the panel and is confirming, or that is in flight. */
export interface RedditEntityPanelRequest {
  id: string;
  kind: RedditEntityKind;
  name: string;
  status: RedditEntityRequestedStatus;
  /** Hold paused or Clear LFX pause: `status` is what Reddit already reports, so only LFX's record changes. */
  recordOnly: boolean;
  /**
   * Reddit's status in the read this confirmation was built on. The change is sent only while the latest read still
   * reports it (`redditEntityRequestStillCurrent`): a record-only change against a status that moved since would be a
   * real pause or resume.
   */
  readStatus: string;
  question: string;
  confirmLabel: string;
  /**
   * Set on an ad's creative change (#7566, `redditAdCreativePanelRequest`) instead of a status change: the new post to
   * send. `status` then repeats `readStatus` and is never sent. It shares the row's pending change and outcome with the
   * status levers, so one write runs per row at a time.
   */
  creative?: RedditAdCreativeChange;
}
