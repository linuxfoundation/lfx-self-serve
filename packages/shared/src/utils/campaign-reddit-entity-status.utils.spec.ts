// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  REDDIT_ENTITIES_ADOPTED_REASON,
  REDDIT_ENTITIES_BLOCKED_BUSY_REASON,
  REDDIT_ENTITIES_BLOCKED_STALE_REASON,
  REDDIT_ENTITIES_UNPROVISIONED_REASON,
  REDDIT_ENTITY_CHANGE_BLOCKED_CAMPAIGN_STATE_REASON,
  REDDIT_ENTITY_MESSAGES,
  REDDIT_ENTITY_PAUSE_RECORD_MARKER,
  REDDIT_ENTITY_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
  REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE,
  REDDIT_ENTITY_RESUME_BLOCKED_DEGRADED_REASON,
  REDDIT_ENTITY_STATUS_OUTCOME_UNCONFIRMED,
  REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE,
  REDDIT_ENTITY_STATUS_UNCONFIRMED_OUTCOME,
} from '../constants/campaign-reddit-entity-status.constants';
import type {
  CampaignServiceRedditEntities,
  CampaignServiceRedditEntity,
  RedditEntityCampaignEligibility,
  RedditEntityPanelRequest,
} from '../interfaces/campaign-reddit-entity-status.interface';
import {
  isRedditEntityId,
  redditEntitiesBlockedReason,
  redditEntitiesOffered,
  redditEntitiesUnavailableReason,
  redditEntityActions,
  redditEntityCampaignEligibility,
  redditEntityConfirmCopy,
  redditEntityDirectionAllowed,
  redditEntityFailureOutcome,
  redditEntityOutcomeTone,
  redditEntityPanelRequest,
  redditEntityRequestStillCurrent,
  redditEntityStatusPathSegment,
  redditEntitySuccessOutcome,
  redditEntityValidatorAfter,
  toRedditEntityRows,
} from './campaign-reddit-entity-status.utils';

const entity = (over: Partial<CampaignServiceRedditEntity> = {}): CampaignServiceRedditEntity => ({
  id: 'g1',
  kind: 'ad_group',
  name: 'Group one',
  read_state: 'read',
  configured_status: 'ACTIVE',
  deliberately_paused: false,
  ...over,
});

describe('redditEntitiesOffered / redditEntitiesUnavailableReason / redditEntitiesBlockedReason', () => {
  it.each([
    [true, 'reddit-ads', true],
    [false, 'reddit-ads', false],
    [true, 'meta-ads', false],
    [true, undefined, false],
  ])('offered(%s, %s) is %s', (enabled, platform, expected) => {
    expect(redditEntitiesOffered(enabled, platform)).toBe(expected);
  });

  it.each([
    [{ platform_campaign_id: '' }, 'active', REDDIT_ENTITIES_UNPROVISIONED_REASON],
    [{}, 'active', REDDIT_ENTITIES_UNPROVISIONED_REASON],
    [{ platform_campaign_id: 't2_1', adopted: true }, 'active', REDDIT_ENTITIES_ADOPTED_REASON],
    [{ platform_campaign_id: 't2_1' }, 'deleted', expect.any(String)],
    [{ platform_campaign_id: 't2_1' }, 'paused', ''],
  ])('unavailable reason for %o in %s', (campaign, status, expected) => {
    expect(redditEntitiesUnavailableReason(campaign, status)).toEqual(expected);
  });

  it.each([
    [true, true, REDDIT_ENTITIES_BLOCKED_STALE_REASON],
    [false, true, REDDIT_ENTITIES_BLOCKED_BUSY_REASON],
    [false, false, ''],
  ])('blocked reason (conflicted %s, busy %s)', (conflicted, busy, expected) => {
    expect(redditEntitiesBlockedReason(conflicted, busy)).toBe(expected);
  });
});

describe('isRedditEntityId / redditEntityStatusPathSegment', () => {
  it.each([
    ['2054937812345678901', true],
    ['t2_abc', true],
    ['a'.repeat(64), true],
    ['a'.repeat(65), false],
    ['../x', false],
    ['', false],
    [42, false],
  ])('isRedditEntityId(%s) is %s', (value, expected) => {
    expect(isRedditEntityId(value)).toBe(expected);
  });

  it('maps each kind to its lever path', () => {
    expect([redditEntityStatusPathSegment('ad_group'), redditEntityStatusPathSegment('ad')]).toEqual(['reddit-ad-groups', 'reddit-ads']);
  });
});

const BOTH: RedditEntityCampaignEligibility = { pause: true, resume: true, reason: '' };

describe('redditEntityCampaignEligibility / redditEntityDirectionAllowed', () => {
  it.each([
    ['active', 'active', true, true, ''],
    ['paused, any case', 'PAUSED', true, true, ''],
    ['created', 'created', true, true, ''],
    ['created_degraded: pause only', 'created_degraded', true, false, REDDIT_ENTITY_RESUME_BLOCKED_DEGRADED_REASON],
    ['pending', 'pending', false, false, REDDIT_ENTITY_CHANGE_BLOCKED_CAMPAIGN_STATE_REASON],
    ['unconfirmed', 'unconfirmed', false, false, REDDIT_ENTITY_CHANGE_BLOCKED_CAMPAIGN_STATE_REASON],
    ['not a string', 7, false, false, REDDIT_ENTITY_CHANGE_BLOCKED_CAMPAIGN_STATE_REASON],
  ])('%s', (_label, status, pause, resume, reason) => {
    const eligibility = redditEntityCampaignEligibility(status);
    expect(eligibility).toEqual({ pause, resume, reason });
    expect([redditEntityDirectionAllowed(eligibility, 'PAUSED'), redditEntityDirectionAllowed(eligibility, 'ACTIVE')]).toEqual([pause, resume]);
  });
});

describe('redditEntityActions', () => {
  it.each([
    ['active', entity(), ['PAUSED'], false],
    ['paused', entity({ configured_status: 'PAUSED', deliberately_paused: true }), ['ACTIVE'], false],
    ['active but held by LFX', entity({ deliberately_paused: true }), ['PAUSED', 'ACTIVE'], true],
    ['paused with no LFX record: Hold paused', entity({ configured_status: 'PAUSED', deliberately_paused: false }), ['ACTIVE', 'PAUSED'], true],
    ['paused, record unknown', entity({ configured_status: 'PAUSED', deliberately_paused: undefined }), ['ACTIVE'], false],
    ['archived', entity({ configured_status: 'ARCHIVED' }), [], true],
    ['deleted', entity({ configured_status: 'DELETED' }), [], true],
    ['status not reported', entity({ configured_status: undefined }), [], true],
    ['unknown', entity({ read_state: 'unknown' }), [], true],
    ['conflict', entity({ read_state: 'conflict' }), [], true],
  ])('%s', (_label, input, statuses, hasNote) => {
    const { actions, note } = redditEntityActions(input, BOTH);
    expect(actions.map((action) => action.status)).toEqual(statuses);
    expect(actions.every((action) => action.blockedReason === '')).toBe(true);
    expect(note !== '').toBe(hasNote);
  });

  // created_degraded: campaign-service accepts PAUSED only, so Resume and Clear LFX pause are disabled with its reason.
  it.each([
    ['active', entity(), [['PAUSED', '']]],
    ['paused and held', entity({ configured_status: 'PAUSED', deliberately_paused: true }), [['ACTIVE', REDDIT_ENTITY_RESUME_BLOCKED_DEGRADED_REASON]]],
    [
      'paused with no record: Hold paused stays',
      entity({ configured_status: 'PAUSED' }),
      [
        ['ACTIVE', REDDIT_ENTITY_RESUME_BLOCKED_DEGRADED_REASON],
        ['PAUSED', ''],
      ],
    ],
    [
      'active but held by LFX',
      entity({ deliberately_paused: true }),
      [
        ['PAUSED', ''],
        ['ACTIVE', REDDIT_ENTITY_RESUME_BLOCKED_DEGRADED_REASON],
      ],
    ],
  ])('created_degraded, %s', (_label, input, expected) => {
    const { actions } = redditEntityActions(input, redditEntityCampaignEligibility('created_degraded'));
    expect(actions.map((action) => [action.status, action.blockedReason])).toEqual(expected);
  });

  it.each([
    ['Pause', entity(), 'PAUSED', false],
    ['Clear LFX pause', entity({ deliberately_paused: true }), 'ACTIVE', true],
    ['Resume', entity({ configured_status: 'PAUSED' }), 'ACTIVE', false],
    ['Hold paused', entity({ configured_status: 'PAUSED' }), 'PAUSED', true],
  ])('%s is record-only: %s', (label, input, status, recordOnly) => {
    const action = redditEntityActions(input, BOTH).actions.find((candidate) => candidate.label === label);
    expect(action).toEqual(expect.objectContaining({ status, recordOnly }));
  });

  it("shows campaign-service's own reason for an entry it could not read", () => {
    expect(redditEntityActions(entity({ read_state: 'unknown', reason: 'Reddit did not answer.' }), BOTH).note).toBe('Reddit did not answer.');
  });
});

describe('toRedditEntityRows', () => {
  it('nests each ad under its ad group and puts an ad of an unlisted group last', () => {
    const data: CampaignServiceRedditEntities = {
      campaign_id: 'c',
      read_at: '2026-12-20T00:00:00Z',
      entity_count: 5,
      truncated: false,
      entities: [
        entity({ id: 'a3', kind: 'ad', parent_ad_group_id: 'gone', name: '' }),
        entity({ id: 'g1' }),
        entity({ id: 'a1', kind: 'ad', parent_ad_group_id: 'g1' }),
        entity({ id: 'g2', configured_status: 'PAUSED' }),
        entity({ id: 'a2', kind: 'ad', parent_ad_group_id: 'g2' }),
      ],
    };
    const rows = toRedditEntityRows(data, BOTH);
    expect(rows.map((row) => [row.entity.id, row.nested])).toEqual([
      ['g1', false],
      ['a1', true],
      ['g2', false],
      ['a2', true],
      ['a3', true],
    ]);
    expect(rows[4].name).toBe('a3');
    expect(rows[2].statusLabel).toBe('Paused');
  });

  it('reads nothing from no answer, or from one whose entities are not a list', () => {
    expect(toRedditEntityRows(null, BOTH)).toEqual([]);
    // @ts-expect-error -- a malformed wire answer: `entities` is not an array
    expect(toRedditEntityRows({ campaign_id: 'c', read_at: '', entity_count: 0, truncated: false, entities: 'x' }, BOTH)).toEqual([]);
  });
});

describe('redditEntityConfirmCopy', () => {
  it.each([
    ['ad_group', 'PAUSED', false, 'Pause ad group', ''],
    ['ad', 'ACTIVE', false, 'Resume ad', ''],
    // Record-only changes say honestly that they write to Reddit if the status moved there after the read.
    ['ad', 'ACTIVE', true, 'Clear pause', 'this will also resume it on Reddit'],
    ['ad_group', 'PAUSED', true, 'Hold paused', 'this will also pause it on Reddit'],
  ] as const)('%s %s (record only %s) confirms with %s', (kind, status, recordOnly, label, caveat) => {
    const copy = redditEntityConfirmCopy(kind, 'X', status, recordOnly);
    expect(copy.confirmLabel).toBe(label);
    expect(copy.question).toContain('X');
    expect(copy.question.includes('will also')).toBe(caveat !== '');
    expect(copy.question).toContain(caveat);
  });
});

describe('redditEntityPanelRequest / redditEntityRequestStillCurrent', () => {
  const list = (...entities: CampaignServiceRedditEntity[]): CampaignServiceRedditEntities => ({
    campaign_id: 'c',
    read_at: '',
    entity_count: entities.length,
    truncated: false,
    entities,
  });
  const clear = (): RedditEntityPanelRequest => {
    const [row] = toRedditEntityRows(list(entity({ deliberately_paused: true })), BOTH);
    return redditEntityPanelRequest(row, row.actions[1]);
  };

  it('carries the status the confirmation was built on', () => {
    expect(clear()).toEqual(
      expect.objectContaining({ id: 'g1', kind: 'ad_group', status: 'ACTIVE', recordOnly: true, readStatus: 'ACTIVE', confirmLabel: 'Clear pause' })
    );
  });

  it.each([
    ['unchanged', list(entity({ deliberately_paused: true })), true],
    ['Reddit now reports it paused: a Clear LFX pause would resume it', list(entity({ configured_status: 'PAUSED', deliberately_paused: true })), false],
    ['no longer read', list(entity({ read_state: 'unknown' })), false],
    ['no longer listed', list(entity({ id: 'g2' })), false],
    ['another kind with the same id', list(entity({ kind: 'ad' })), false],
    ['no list', null, false],
  ])('%s', (_label, data, current) => {
    expect(redditEntityRequestStillCurrent(clear(), data)).toBe(current);
  });
});

describe('redditEntitySuccessOutcome', () => {
  const request = { kind: 'ad' as const, id: 'a1', name: 'Ad one', status: 'PAUSED' as const };
  const result = {
    campaign_id: 'c',
    entity: 'ad' as const,
    entity_id: 'a1',
    requested_status: 'PAUSED' as const,
    outcome: 'APPLIED' as const,
    deliberately_paused: true,
  };

  it.each([
    ['applied', result, 'applied'],
    ['already in state', { ...result, outcome: 'ALREADY_IN_STATE' as const }, 'already'],
    ['another entity', { ...result, entity_id: 'a2' }, 'unconfirmed'],
    ['another kind', { ...result, entity: 'ad_group' as const }, 'unconfirmed'],
    ['another status', { ...result, requested_status: 'ACTIVE' as const }, 'unconfirmed'],
    ['no body', null, 'unconfirmed'],
  ])('%s', (_label, answer, state) => {
    expect(redditEntitySuccessOutcome(request, answer).state).toBe(state);
  });

  it('says when LFX holds the entity paused', () => {
    expect(redditEntitySuccessOutcome(request, result).message).toContain('LFX holds it paused');
  });
});

describe('redditEntityFailureOutcome', () => {
  const env = (status: number, code: string | null, message: string | null = null) => ({ status, code, message, enveloped: true });

  it.each([
    ['no answer', { status: 0, code: null, message: null, enveloped: false }, 'unconfirmed', REDDIT_ENTITY_STATUS_OUTCOME_UNCONFIRMED],
    ['unconfirmed code', env(503, REDDIT_ENTITY_STATUS_UNCONFIRMED_CODE), 'unconfirmed', REDDIT_ENTITY_STATUS_OUTCOME_UNCONFIRMED],
    ['record unconfirmed', env(503, REDDIT_ENTITY_PAUSE_RECORD_UNCONFIRMED_CODE), 'partial', REDDIT_ENTITY_PAUSE_RECORD_OUTCOME_UNCONFIRMED],
    ['stale etag', env(412, 'CAMPAIGN_ETAG_STALE'), 'conflict', REDDIT_ENTITY_MESSAGES.stale],
    ['missing etag', env(428, 'CAMPAIGN_ETAG_REQUIRED'), 'failed', REDDIT_ENTITY_MESSAGES.versionMissing],
    ['flag off upstream', env(400, 'BAD_REQUEST', 'per-ad status changes are disabled on this deployment'), 'failed', REDDIT_ENTITY_MESSAGES.disabled],
    ['not found', env(404, 'NOT_FOUND', 'no connection'), 'failed', REDDIT_ENTITY_MESSAGES.notFound],
    ['impersonating', env(403, 'IMPERSONATION_READ_ONLY'), 'failed', REDDIT_ENTITY_MESSAGES.impersonating],
    ['forbidden', env(403, 'FORBIDDEN'), 'failed', REDDIT_ENTITY_MESSAGES.forbidden],
    ['definite 503 with no text', env(503, 'SERVICE_UNAVAILABLE'), 'failed', REDDIT_ENTITY_MESSAGES.failedFallback],
  ])('%s', (_label, failure, state, message) => {
    expect(redditEntityFailureOutcome(failure)).toEqual({ state, message });
  });

  it.each([
    ["the ad group's status was changed on Reddit, but this campaign was modified or deleted by another request meanwhile", 'partial'],
    ['the ad WAS paused on Reddit, but this campaign was modified or deleted by another request meanwhile', 'partial'],
    ['the ad group is archived or deleted on Reddit, so its status cannot be changed — nothing was changed', 'failed'],
  ])('a 409 saying %j is %s, in its own words', (message, state) => {
    const outcome = redditEntityFailureOutcome(env(409, 'CONFLICT', message));
    expect(outcome.state).toBe(state);
    expect(outcome.message.toLowerCase()).toContain(message.slice(4, 30).toLowerCase());
  });
});

describe('redditEntityValidatorAfter / redditEntityOutcomeTone', () => {
  it.each([
    ['applied', 200, 'adopt', 'text-emerald-700'],
    ['already', 200, 'adopt', 'text-emerald-700'],
    ['conflict', 412, 'conflict', 'text-amber-700'],
    ['unconfirmed', 0, 'hold', 'text-amber-700'],
    ['partial', 409, 'hold', 'text-amber-700'],
    ['failed', 500, 'hold', 'text-red-600'],
    ['failed', 409, 'keep', 'text-red-600'],
    ['failed', 400, 'keep', 'text-red-600'],
    ['failed', 428, 'keep', 'text-red-600'],
  ] as const)('%s (%s)', (state, httpStatus, effect, tone) => {
    expect(redditEntityValidatorAfter(state, httpStatus)).toBe(effect);
    expect(redditEntityOutcomeTone(state)).toBe(tone);
  });
});

describe('BFF markers', () => {
  it.each([
    ['the ad group status change is unconfirmed — it may or may not have been applied on Reddit; read the campaign', 'status'],
    ["the ad's status was changed on Reddit, but verifying the campaign row failed; read the campaign", 'status'],
    ["the campaign's write lock was lost ...; whether the pause is recorded on the campaign, and the ad's status, are unconfirmed", 'status'],
    ['the ad WAS paused on Reddit, but whether that was recorded on the campaign could not be confirmed: pause it again', 'record'],
    ['the ad is already paused on Reddit (nothing was sent), but recording it on the campaign failed: pause it again', 'record'],
    ["the ad group's status could not be changed; nothing was changed on Reddit", 'definite'],
  ])('%j is %s', (message, kind) => {
    const status = REDDIT_ENTITY_STATUS_UNCONFIRMED_OUTCOME.marker.test(message);
    const record = !status && REDDIT_ENTITY_PAUSE_RECORD_MARKER.test(message);
    expect(status ? 'status' : record ? 'record' : 'definite').toBe(kind);
  });
});
