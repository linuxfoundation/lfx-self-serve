// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_UNAVAILABLE_REASONS, RESUMABLE_CAMPAIGN_STATUSES } from '../constants/campaign.constants';
import {
  REDDIT_ENTITIES_ADOPTED_REASON,
  REDDIT_ENTITIES_BLOCKED_BUSY_REASON,
  REDDIT_ENTITIES_BLOCKED_STALE_REASON,
  REDDIT_ENTITIES_UNPROVISIONED_REASON,
  REDDIT_ENTITY_CHANGE_BLOCKED_CAMPAIGN_STATE_REASON,
  REDDIT_ENTITY_DISABLED_MARKER,
  REDDIT_ENTITY_ID_PATTERN,
  REDDIT_ENTITY_MESSAGES,
  REDDIT_ENTITY_PARTIAL_CONFLICT_MARKER,
  REDDIT_ENTITY_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
  REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE,
  REDDIT_ENTITY_RESUME_BLOCKED_DEGRADED_REASON,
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
  RedditEntityCampaignEligibility,
  RedditEntityChangeOutcome,
  RedditEntityDisplayRow,
  RedditEntityKind,
  RedditEntityPanelRequest,
  RedditEntityRequestedStatus,
  RedditEntityValidatorEffect,
} from '../interfaces/campaign-reddit-entity-status.interface';

// Rules for pausing or resuming one Reddit ad group or ad from Optimize (#7524).
// Deep-imported by convention, not re-exported from the utils barrel (historical; see package-architecture.md § "Shared files have no import-time side effects").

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
 * Which directions campaign-service accepts for a Reddit campaign in `campaignStatus`, mirroring
 * `ToggleRedditEntityStatus` (internal/service/reddit_entity_status.go):
 *
 *   allowed = CampaignStatusToggleable(status) || (status == created_degraded && direction == PAUSED)
 *
 * Toggleable (`created`, `active`, `paused`, as `RESUMABLE_CAMPAIGN_STATUSES`): both. `created_degraded`: PAUSE only.
 * Anything else, an unknown status included: neither (fails closed). Compared case-insensitively.
 */
export function redditEntityCampaignEligibility(campaignStatus: unknown): RedditEntityCampaignEligibility {
  const status = typeof campaignStatus === 'string' ? campaignStatus.toLowerCase() : '';
  if (RESUMABLE_CAMPAIGN_STATUSES.has(status)) {
    return { pause: true, resume: true, reason: '' };
  }
  if (status === 'created_degraded') {
    return { pause: true, resume: false, reason: REDDIT_ENTITY_RESUME_BLOCKED_DEGRADED_REASON };
  }
  return { pause: false, resume: false, reason: REDDIT_ENTITY_CHANGE_BLOCKED_CAMPAIGN_STATE_REASON };
}

/** Whether `eligibility` allows sending `status` (Clear LFX pause sends ACTIVE, so it is a resume here). */
export function redditEntityDirectionAllowed(eligibility: RedditEntityCampaignEligibility, status: RedditEntityRequestedStatus): boolean {
  return status === 'PAUSED' ? eligibility.pause : eligibility.resume;
}

/**
 * What one entity offers. Only an entity campaign-service READ from Reddit can be changed: an `unknown` or `conflict`
 * entry is read-only with its reason, and an archived or deleted one cannot change. ACTIVE offers **Pause**, PAUSED
 * **Resume**. An ACTIVE entity LFX still holds paused (campaign-service refuses a campaign resume until it is settled)
 * also offers **Clear LFX pause**, which sends ACTIVE: campaign-service clears the record, and changes Reddit only if
 * the entity was paused there after the read.
 * A direction the campaign's state refuses (`eligibility`) is still shown, disabled, with the reason.
 */
export function redditEntityActions(
  entity: CampaignServiceRedditEntity,
  eligibility: RedditEntityCampaignEligibility
): { actions: RedditEntityAction[]; note: string } {
  const noun = KIND_NOUN[entity.kind] ?? 'entity';
  const action = (status: RedditEntityRequestedStatus, label: string, recordOnly = false): RedditEntityAction => ({
    status,
    label,
    blockedReason: redditEntityDirectionAllowed(eligibility, status) ? '' : eligibility.reason,
    recordOnly,
  });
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
          actions: [action('PAUSED', 'Pause'), action('ACTIVE', 'Clear LFX pause', true)],
          note: `LFX holds this ${noun} paused, but Reddit reports it active. Pause it again, or clear the pause, before resuming the campaign.`,
        };
      }
      return { actions: [action('PAUSED', 'Pause')], note: '' };
    case 'PAUSED':
      // Paused on Reddit with no LFX record (an unconfirmed pause, or paused in Reddit Ads Manager): a campaign resume
      // would switch it back on. Hold paused re-sends PAUSED, which campaign-service records (and writes to Reddit only if
      // it was resumed there after the read). An ABSENT `deliberately_paused` is unknown, not false, so nothing is offered on it.
      if (entity.deliberately_paused === false) {
        return {
          actions: [action('ACTIVE', 'Resume'), action('PAUSED', 'Hold paused', true)],
          note: `Reddit reports this ${noun} paused, but LFX does not hold it paused: resuming the campaign would switch it back on. Hold it paused to keep it off.`,
        };
      }
      return { actions: [action('ACTIVE', 'Resume')], note: '' };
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
export function toRedditEntityRows(data: CampaignServiceRedditEntities | null, eligibility: RedditEntityCampaignEligibility): RedditEntityDisplayRow[] {
  const entities = Array.isArray(data?.entities) ? data.entities.filter((entity) => entity && typeof entity.id === 'string') : [];
  const groups = entities.filter((entity) => entity.kind === 'ad_group');
  const ads = entities.filter((entity) => entity.kind === 'ad');
  const groupIds = new Set(groups.map((group) => group.id));
  const toRow = (entity: CampaignServiceRedditEntity, nested: boolean): RedditEntityDisplayRow => ({
    entity,
    name: typeof entity.name === 'string' && entity.name.trim() !== '' ? entity.name : entity.id,
    nested,
    statusLabel: redditEntityStatusLabel(entity),
    ...redditEntityActions(entity, eligibility),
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
  recordOnly: boolean
): { question: string; confirmLabel: string } {
  const noun = KIND_NOUN[kind] ?? 'entity';
  if (recordOnly && status === 'ACTIVE') {
    return {
      question: `Clear LFX's pause hold on the ${noun} ${name}? Reddit reported it active when this list was read. If it has been paused in Reddit since, this will also resume it on Reddit.`,
      confirmLabel: 'Clear pause',
    };
  }
  if (recordOnly) {
    return {
      question: `Hold the ${noun} ${name} paused? LFX records a pause hold, so resuming the campaign leaves it paused. Reddit reported it paused when this list was read. If it has been resumed in Reddit since, this will also pause it on Reddit.`,
      confirmLabel: 'Hold paused',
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

/** The confirmation for one action on one row, carrying Reddit's status in the read it was built on. */
export function redditEntityPanelRequest(row: RedditEntityDisplayRow, action: RedditEntityAction): RedditEntityPanelRequest {
  const readStatus = typeof row.entity.configured_status === 'string' ? row.entity.configured_status : '';
  return {
    id: row.entity.id,
    kind: row.entity.kind,
    name: row.name,
    status: action.status,
    recordOnly: action.recordOnly,
    readStatus,
    ...redditEntityConfirmCopy(row.entity.kind, row.name, action.status, action.recordOnly),
  };
}

/**
 * Whether a confirmation still describes the entity in the latest read: listed, read from Reddit, and in the status it
 * was built on. A Clear LFX pause confirmed against an entity Reddit now reports PAUSED would send ACTIVE and resume it,
 * so a moved status drops the confirmation rather than sending it.
 */
export function redditEntityRequestStillCurrent(request: RedditEntityPanelRequest, data: CampaignServiceRedditEntities | null): boolean {
  const entities = Array.isArray(data?.entities) ? data.entities : [];
  const entity = entities.find((candidate) => candidate && candidate.kind === request.kind && candidate.id === request.id);
  return entity !== undefined && entity.read_state === 'read' && request.readStatus !== '' && entity.configured_status === request.readStatus;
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
 * - 412: the campaign changed since the read; nothing was changed.
 * - 428: If-Match never reached campaign-service, so the version need not have moved: a definite failure, not a conflict
 *   (a conflict holds the row until Refresh campaigns sees a newer version, which may never come).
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
  if (status === 412) {
    return { state: 'conflict', message: REDDIT_ENTITY_MESSAGES.stale };
  }
  if (status === 428) {
    return { state: 'failed', message: REDDIT_ENTITY_MESSAGES.versionMissing };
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

/** The outcome's text colour: green when it took, red when it definitely did not, amber when it needs a look. */
export function redditEntityOutcomeTone(state: RedditEntityChangeOutcome['state']): string {
  if (state === 'applied' || state === 'already') {
    return 'text-emerald-700';
  }
  return state === 'failed' ? 'text-red-600' : 'text-amber-700';
}

/**
 * What a settled change means for the campaign row's validator, so the row's other writes never send a dead one:
 * - `adopt`: a confirmed change; the answer's ETag is the row's version now.
 * - `conflict`: a 412; nothing changed, but this view's validator is refused, so the row waits for a refresh.
 * - `hold`: unconfirmed, partially applied, or any 5xx; the version may have moved, so the row is held until
 *   campaign-service's own row is read (`holdUnknownValidator`).
 * - `keep`: a definite refusal; nothing changed and the validator still holds.
 */
export function redditEntityValidatorAfter(state: RedditEntityChangeOutcome['state'], httpStatus: number): RedditEntityValidatorEffect {
  if (state === 'applied' || state === 'already') {
    return 'adopt';
  }
  if (state === 'conflict') {
    return 'conflict';
  }
  if (state === 'unconfirmed' || state === 'partial' || httpStatus >= 500) {
    return 'hold';
  }
  return 'keep';
}

/** campaign-service's lower-case clause as a sentence. */
function sentence(text: string): string {
  const capitalised = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`;
}
