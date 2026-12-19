// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_UNAVAILABLE_REASONS } from '../constants/campaign.constants';
import {
  REDDIT_ENTITIES_ADOPTED_REASON,
  REDDIT_ENTITIES_BLOCKED_BUSY_REASON,
  REDDIT_ENTITIES_BLOCKED_STALE_REASON,
  REDDIT_ENTITIES_UNPROVISIONED_REASON,
  REDDIT_ENTITY_DISABLED_MARKER,
  REDDIT_ENTITY_ID_PATTERN,
  REDDIT_ENTITY_MESSAGES,
  REDDIT_ENTITY_PARTIAL_CONFLICT_MARKER,
  REDDIT_ENTITY_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
  REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE,
  REDDIT_ENTITY_STATUS_OUTCOME_UNCONFIRMED,
  REDDIT_ENTITY_STATUS_PLATFORM,
  REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE,
  REDDIT_ENTITY_VERIFY_ADVICE,
} from '../constants/campaign-reddit-entity-status.constants';
import { IMPERSONATION_READ_ONLY_ERROR_CODE } from '../constants/newsletter-member-benefit.constants';
import type {
  CampaignServiceRedditEntities,
  CampaignServiceRedditEntity,
  CampaignServiceRedditEntityStatusChange,
  RedditEntityAction,
  RedditEntityChangeOutcome,
  RedditEntityDisplayRow,
  RedditEntityKind,
  RedditEntityRequestedStatus,
} from '../interfaces/campaign-reddit-entity-status.interface';

// Rules for pausing or resuming one Reddit ad group or ad from Optimize (#7524). Not re-exported from the utils
// barrel, which is on the eager path: the campaigns screens and the server deep-import this file.

const KIND_NOUN: Readonly<Record<RedditEntityKind, string>> = { ad_group: 'ad group', ad: 'ad' };

/** Whether a Reddit row offers the **Ad groups** disclosure at all: the flag on and a Reddit campaign. */
export function redditEntitiesOffered(enabled: boolean, platform: unknown): boolean {
  return enabled && platform === REDDIT_ENTITY_STATUS_PLATFORM;
}

/**
 * Why an offered row's **Ad groups** disclosure is unavailable, or `''`. Provisioning first (campaign-service has no
 * entities before the create finished), then an adopted campaign (it records none: changed in Reddit Ads Manager), then
 * a removed one.
 */
export function redditEntitiesUnavailableReason(campaign: { platform_campaign_id?: unknown; adopted?: unknown }, status: string): string {
  if (typeof campaign.platform_campaign_id !== 'string' || campaign.platform_campaign_id.trim() === '') {
    return REDDIT_ENTITIES_UNPROVISIONED_REASON;
  }
  if (campaign.adopted === true) {
    return REDDIT_ENTITIES_ADOPTED_REASON;
  }
  if (status === 'deleted') {
    return CAMPAIGN_UNAVAILABLE_REASONS['deleted'] ?? '';
  }
  return '';
}

/** Why an open panel cannot change anything right now, or `''`. The stale validator first. */
export function redditEntitiesBlockedReason(conflicted: boolean, otherWritePending: boolean): string {
  if (conflicted) {
    return REDDIT_ENTITIES_BLOCKED_STALE_REASON;
  }
  return otherWritePending ? REDDIT_ENTITIES_BLOCKED_BUSY_REASON : '';
}

/** The BFF path segment of a lever for one kind of entity. */
export function redditEntityStatusPathSegment(kind: RedditEntityKind): 'reddit-ad-groups' | 'reddit-ads' {
  return kind === 'ad_group' ? 'reddit-ad-groups' : 'reddit-ads';
}

/** Whether a value is a Reddit entity id the levers accept. */
export function isRedditEntityId(value: unknown): value is string {
  return typeof value === 'string' && REDDIT_ENTITY_ID_PATTERN.test(value);
}

/**
 * What one entity offers. Only an entity campaign-service READ from Reddit can be changed: an `unknown` or `conflict`
 * entry is read-only with its reason, and an archived or deleted one cannot change. ACTIVE offers **Pause**, PAUSED
 * **Resume**. An ACTIVE entity LFX still holds paused (campaign-service refuses a campaign resume until it is settled)
 * also offers **Clear LFX pause**, which sends ACTIVE: nothing is sent to Reddit, and the record is cleared.
 */
export function redditEntityActions(entity: CampaignServiceRedditEntity): { actions: RedditEntityAction[]; note: string } {
  const noun = KIND_NOUN[entity.kind] ?? 'entity';
  if (entity.read_state !== 'read') {
    const fallback =
      entity.read_state === 'conflict'
        ? `Reddit does not report this ${noun} as LFX recorded it, so it cannot be changed here.`
        : `This ${noun} could not be read from Reddit, so it cannot be changed here.`;
    return { actions: [], note: typeof entity.reason === 'string' && entity.reason.trim() !== '' ? entity.reason : fallback };
  }
  switch (entity.configured_status) {
    case 'ACTIVE':
      if (entity.deliberately_paused === true) {
        return {
          actions: [
            { status: 'PAUSED', label: 'Pause' },
            { status: 'ACTIVE', label: 'Clear LFX pause' },
          ],
          note: `LFX holds this ${noun} paused, but Reddit reports it active. Pause it again, or clear the pause, before resuming the campaign.`,
        };
      }
      return { actions: [{ status: 'PAUSED', label: 'Pause' }], note: '' };
    case 'PAUSED':
      return { actions: [{ status: 'ACTIVE', label: 'Resume' }], note: '' };
    case 'ARCHIVED':
    case 'DELETED':
      return { actions: [], note: `This ${noun} is ${entity.configured_status.toLowerCase()} on Reddit, so its status cannot be changed.` };
    default:
      return { actions: [], note: `Reddit did not report this ${noun}'s status, so it cannot be changed here.` };
  }
}

/**
 * The panel's rows: each ad group, then its ads nested under it, in the order listed. An ad whose ad group is not
 * listed comes last, nested under no group, so nothing the read returned is hidden.
 */
export function toRedditEntityRows(data: CampaignServiceRedditEntities | null): RedditEntityDisplayRow[] {
  const entities = Array.isArray(data?.entities) ? data.entities.filter((entity) => entity && typeof entity.id === 'string') : [];
  const groups = entities.filter((entity) => entity.kind === 'ad_group');
  const ads = entities.filter((entity) => entity.kind === 'ad');
  const groupIds = new Set(groups.map((group) => group.id));
  const toRow = (entity: CampaignServiceRedditEntity, nested: boolean): RedditEntityDisplayRow => ({
    entity,
    name: typeof entity.name === 'string' && entity.name.trim() !== '' ? entity.name : entity.id,
    nested,
    statusLabel: redditEntityStatusLabel(entity),
    ...redditEntityActions(entity),
  });
  const rows: RedditEntityDisplayRow[] = [];
  for (const group of groups) {
    rows.push(toRow(group, false));
    for (const ad of ads) {
      if (ad.parent_ad_group_id === group.id) {
        rows.push(toRow(ad, true));
      }
    }
  }
  for (const ad of ads) {
    if (typeof ad.parent_ad_group_id !== 'string' || !groupIds.has(ad.parent_ad_group_id)) {
      rows.push(toRow(ad, true));
    }
  }
  return rows;
}

/** Reddit's status in words, or `''` when it was not read. */
export function redditEntityStatusLabel(entity: CampaignServiceRedditEntity): string {
  if (entity.read_state !== 'read' || typeof entity.configured_status !== 'string') {
    return '';
  }
  const status = entity.configured_status.toLowerCase();
  return status.charAt(0).toUpperCase() + status.slice(1);
}

/** The confirmation step's question and its button label. */
export function redditEntityConfirmCopy(
  kind: RedditEntityKind,
  name: string,
  status: RedditEntityRequestedStatus,
  clearRecord: boolean
): { question: string; confirmLabel: string } {
  const noun = KIND_NOUN[kind] ?? 'entity';
  if (clearRecord) {
    return {
      question: `Clear LFX's pause of the ${noun} ${name}? Reddit already reports it active, so nothing is sent to Reddit.`,
      confirmLabel: 'Clear pause',
    };
  }
  if (status === 'PAUSED') {
    return {
      question: `Pause the ${noun} ${name}? It stops serving, and stays paused when the campaign is resumed until you resume it here.`,
      confirmLabel: `Pause ${noun}`,
    };
  }
  return { question: `Resume the ${noun} ${name}? It serves again while the campaign is active.`, confirmLabel: `Resume ${noun}` };
}

/**
 * A 200 counts as the change only when it answers THIS request: the same kind, id and status, and an outcome
 * campaign-service defines. Anything else proves nothing about Reddit, so it is reported as unconfirmed.
 */
export function redditEntitySuccessOutcome(
  request: { kind: RedditEntityKind; id: string; name: string; status: RedditEntityRequestedStatus },
  result: CampaignServiceRedditEntityStatusChange | null | undefined
): RedditEntityChangeOutcome {
  const answers =
    !!result &&
    result.entity === request.kind &&
    result.entity_id === request.id &&
    result.requested_status === request.status &&
    (result.outcome === 'APPLIED' || result.outcome === 'ALREADY_IN_STATE');
  if (!answers) {
    return { state: 'unconfirmed', message: `${REDDIT_ENTITY_MESSAGES.mismatch} ${REDDIT_ENTITY_STATUS_OUTCOME_UNCONFIRMED}` };
  }
  const noun = KIND_NOUN[request.kind];
  const verb = request.status === 'PAUSED' ? 'paused' : 'active';
  const held = result.deliberately_paused ? ' LFX holds it paused.' : '';
  if (result.outcome === 'ALREADY_IN_STATE') {
    return { state: 'already', message: `The ${noun} ${request.name} was already ${verb} on Reddit, so nothing was sent.${held}` };
  }
  return { state: 'applied', message: `The ${noun} ${request.name} is now ${verb} on Reddit.${held}` };
}

/**
 * A failed lever in the panel's words.
 * - Not the BFF's envelope (no answer, a gateway page), or `REDDIT_ENTITY_STATUS_UNCONFIRMED`: unconfirmed.
 * - `REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED`, or a 409 saying Reddit's status DID change: partially applied.
 * - 412/428: the campaign changed since the read; nothing was changed.
 * - Any other answer is definite, in campaign-service's own sentence where it gave one (its 409 reasons name the remedy).
 */
export function redditEntityFailureOutcome(failure: {
  status: number;
  code: string | null;
  message: string | null;
  enveloped: boolean;
}): RedditEntityChangeOutcome {
  const { status, code, enveloped } = failure;
  const message = typeof failure.message === 'string' && failure.message.trim() !== '' ? failure.message.trim() : null;
  if (!enveloped || code === REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE) {
    return { state: 'unconfirmed', message: REDDIT_ENTITY_STATUS_OUTCOME_UNCONFIRMED };
  }
  if (code === REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE) {
    return { state: 'partial', message: REDDIT_ENTITY_PAUSE_RECORD_OUTCOME_UNCONFIRMED };
  }
  if (status === 412 || status === 428) {
    return { state: 'conflict', message: REDDIT_ENTITY_MESSAGES.stale };
  }
  if (status === 409 && message !== null && REDDIT_ENTITY_PARTIAL_CONFLICT_MARKER.test(message)) {
    return { state: 'partial', message: `${sentence(message)} ${REDDIT_ENTITY_VERIFY_ADVICE}` };
  }
  if (status === 400 && message !== null && REDDIT_ENTITY_DISABLED_MARKER.test(message)) {
    return { state: 'failed', message: REDDIT_ENTITY_MESSAGES.disabled };
  }
  if (status === 404) {
    return { state: 'failed', message: REDDIT_ENTITY_MESSAGES.notFound };
  }
  if (code === IMPERSONATION_READ_ONLY_ERROR_CODE) {
    return { state: 'failed', message: REDDIT_ENTITY_MESSAGES.impersonating };
  }
  if (status === 401 || status === 403) {
    return { state: 'failed', message: REDDIT_ENTITY_MESSAGES.forbidden };
  }
  return { state: 'failed', message: message === null ? REDDIT_ENTITY_MESSAGES.failedFallback : sentence(message) };
}

/** campaign-service's lower-case clause as a sentence. */
function sentence(text: string): string {
  const capitalised = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`;
}
