// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  REDDIT_TARGETING_READ_FAILURE_FALLBACK,
  REDDIT_TARGETING_UPDATE_ADOPTED_REASON,
  REDDIT_TARGETING_UPDATE_GEO_DIFFER_WARNING,
  REDDIT_TARGETING_UPDATE_NO_CHANGE,
  REDDIT_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK,
  REDDIT_TARGETING_UPDATE_UNPROVISIONED_REASON,
} from '../constants/campaign-reddit-targeting-update.constants';
import type { RedditTargetingUpdateDraft } from '../interfaces/campaign-reddit-targeting-update.interface';
import {
  redditTargetingReadFailureState,
  redditTargetingUpdateBody,
  redditTargetingUpdateBodyFromRequest,
  redditTargetingUpdateChangedLabels,
  redditTargetingUpdateDraftRefusal,
  redditTargetingUpdateReadStale,
  redditTargetingUpdateStartFromRead,
  redditTargetingUpdateUnavailableReason,
  redditTargetingUpdateWithVerifyAdvice,
} from './campaign-reddit-targeting-update.utils';

const read = (overrides: Record<string, unknown> = {}, top: Record<string, unknown> = {}) => ({
  campaign_id: 'c1',
  platform_campaign_id: 't2_1',
  version: 7,
  editable: true,
  ...top,
  reddit_targeting: {
    communities: ['kubernetes', 'golang'],
    interests: ['technology_v3'],
    geolocations: ['US', 'CA'],
    excluded_geolocations: [],
    geolocations_differ: false,
    excluded_geolocations_differ: false,
    communities_editable: true,
    interests_editable: true,
    geolocations_editable: true,
    excluded_geolocations_editable: true,
    ...overrides,
  },
});

const start = (overrides: Record<string, unknown> = {}) => {
  const value = redditTargetingUpdateStartFromRead(read(overrides));
  if (value === null) throw new Error('fixture read refused');
  return value;
};

const draft = (patch: Partial<RedditTargetingUpdateDraft> = {}): RedditTargetingUpdateDraft => ({
  communities: ['kubernetes', 'golang'],
  interests: ['technology_v3'],
  geolocations: ['US', 'CA'],
  excludedGeolocations: [],
  ...patch,
});

describe('redditTargetingUpdateStartFromRead', () => {
  it.each([
    ['not an object', null],
    ['no reddit_targeting (a LinkedIn read)', { version: 1, editable: true, targeting: {} }],
    ['no version', { reddit_targeting: read().reddit_targeting }],
    ['a list that is not text', read({ communities: [1] })],
  ])('refuses %s', (_label, raw) => {
    expect(redditTargetingUpdateStartFromRead(raw)).toBeNull();
  });

  it.each([
    ['the header ETag when one came', { etag: 'W/"9"' }, 'W/"9"'],
    ['"<version>" without one', {}, '"7"'],
  ])('takes %s as If-Match', (_label, top, etag) => {
    expect(redditTargetingUpdateStartFromRead(read({}, top))?.etag).toBe(etag);
  });

  it.each([
    [
      'a non-editable member with its reason',
      { interests_editable: false, not_editable_reasons: { interests: 'no subreddit ad group' } },
      'interests',
      false,
      'no subreddit ad group',
      '',
    ],
    ['a non-editable member with no reason', { communities_editable: false }, 'communities', false, REDDIT_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK, ''],
    ['a differ warning on an editable location list', { geolocations_differ: true }, 'geolocations', true, '', REDDIT_TARGETING_UPDATE_GEO_DIFFER_WARNING],
  ] as const)('reads %s', (_label, overrides, member, editable, reason, warning) => {
    expect(start(overrides).members[member]).toMatchObject({ editable, reason, warning });
  });

  it('holds Save when no member is editable, with the top reason', () => {
    const none = { communities_editable: false, interests_editable: false, geolocations_editable: false, excluded_geolocations_editable: false };
    expect(redditTargetingUpdateStartFromRead(read(none, { not_editable_reason: 'archived' }))?.notEditableReason).toBe('archived');
  });
});

describe('redditTargetingUpdateBody', () => {
  it.each([
    ['nothing when nothing changed', {}, draft(), {}],
    ['nothing for a reorder or a case or r/ change', {}, draft({ communities: ['r/Golang', 'kubernetes'] }), {}],
    ['only the changed member', {}, draft({ geolocations: ['us', 'GB'] }), { geolocations: ['US', 'GB'] }],
    ['[] for a cleared interests list', {}, draft({ interests: [] }), { interests: [] }],
    ['[] for cleared excluded locations', { excluded_geolocations: ['FR'] }, draft(), { excluded_geolocations: [] }],
    ['never a non-editable member', { communities_editable: false }, draft({ communities: ['rust'] }), {}],
    ['interests deduplicated exactly, not by case', {}, draft({ interests: ['Tech_v3', 'tech_v3', 'tech_v3'] }), { interests: ['Tech_v3', 'tech_v3'] }],
    ['communities without r/ and repeats', {}, draft({ communities: ['r/rust', 'Rust', ' golang '] }), { communities: ['rust', 'golang'] }],
  ])('sends %s', (_label, overrides, edited, body) => {
    expect(redditTargetingUpdateBody(start(overrides), edited)).toEqual(body);
  });
});

describe('redditTargetingUpdateDraftRefusal', () => {
  it.each([
    ['nothing changed', draft(), REDDIT_TARGETING_UPDATE_NO_CHANGE],
    ['cleared communities', draft({ communities: [] }), 'Keep at least one community: Reddit cannot clear them.'],
    ['cleared locations', draft({ geolocations: [] }), 'Keep at least one location: Reddit cannot clear them.'],
    [
      'a bad subreddit name',
      draft({ communities: ['a b'] }),
      'A community is not a subreddit name: 2 to 21 letters, digits or underscores, optionally after r/.',
    ],
    ['an interest over 100 characters', draft({ interests: ['x'.repeat(101)] }), 'An interest is longer than 100 characters.'],
    ['too many communities', draft({ communities: Array.from({ length: 101 }, (_, i) => `sub_${i}`) }), 'Communities: at most 100.'],
    ['a location targeted and excluded', draft({ excludedGeolocations: ['ca'] }), 'A location cannot be both targeted and excluded.'],
    ['a valid change', draft({ interests: [] }), null],
  ])('%s', (_label, edited, refusal) => {
    expect(redditTargetingUpdateDraftRefusal(start(), edited)).toBe(refusal);
  });

  it.each([
    // The union of ad groups that target US/exclude CA and CA/exclude US: only a location edit is checked for overlap.
    ['a community-only edit on overlapping ad groups', draft({ communities: ['kubernetes'], excludedGeolocations: ['CA', 'US'] }), null],
    [
      'a location edit on overlapping ad groups',
      draft({ geolocations: ['US', 'CA', 'MX'], excludedGeolocations: ['CA', 'US'] }),
      'A location cannot be both targeted and excluded.',
    ],
  ])('%s', (_label, edited, refusal) => {
    const union = start({ excluded_geolocations: ['CA', 'US'], geolocations_differ: true, excluded_geolocations_differ: true });
    expect(redditTargetingUpdateDraftRefusal(union, edited)).toBe(refusal);
  });
});

describe('redditTargetingUpdateReadStale', () => {
  it.each([
    ['a row ETag past the read', '"7"', '"8"', true],
    ['the same version', '"7"', '"7"', false],
    ['no row ETag', '"7"', undefined, false],
    ['a read ETag without a version', 'W/"x"', '"8"', false],
  ])('%s', (_label, readEtag, rowEtag, stale) => {
    expect(redditTargetingUpdateReadStale(readEtag, rowEtag)).toBe(stale);
  });
});

describe('redditTargetingUpdateBodyFromRequest', () => {
  it.each([
    ['not an object', [], 'redditTargeting'],
    ['an unknown member', { subreddits: ['x'] }, 'redditTargeting'],
    ['a member that is not text', { interests: [3] }, 'redditTargeting.interests'],
    ['nothing to send', { communities: null }, 'redditTargeting'],
    ['cleared geolocations', { geolocations: [] }, 'redditTargeting.geolocations'],
    ['an overlap', { geolocations: ['US'], excluded_geolocations: ['us'] }, 'redditTargeting.excluded_geolocations'],
    ['a blank interest', { interests: ['   '] }, 'redditTargeting.interests'],
    ['a blank location', { geolocations: ['US', '   '] }, 'redditTargeting.geolocations'],
    ['a blank excluded location', { excluded_geolocations: ['   '] }, 'redditTargeting.excluded_geolocations'],
    ['a blank community', { communities: ['r/'] }, 'redditTargeting.communities'],
  ])('refuses %s', (_label, raw, field) => {
    const answer = redditTargetingUpdateBodyFromRequest(raw);
    expect('refusal' in answer && answer.refusal.field).toBe(field);
  });

  it('normalizes what it sends and drops a null member', () => {
    expect(redditTargetingUpdateBodyFromRequest({ communities: ['r/Rust'], interests: null, excluded_geolocations: [] })).toEqual({
      body: { communities: ['Rust'], excluded_geolocations: [] },
    });
  });
});

describe('redditTargetingUpdateUnavailableReason', () => {
  it.each([
    ['unprovisioned', { platform_campaign_id: '' }, 'active', REDDIT_TARGETING_UPDATE_UNPROVISIONED_REASON],
    ['adopted', { platform_campaign_id: 't2_1', adopted: true }, 'active', REDDIT_TARGETING_UPDATE_ADOPTED_REASON],
    ['live', { platform_campaign_id: 't2_1' }, 'paused', ''],
  ])('%s', (_label, campaign, status, reason) => {
    expect(redditTargetingUpdateUnavailableReason(campaign, status)).toBe(reason);
  });
});

describe('redditTargetingReadFailureState', () => {
  it.each([
    ["campaign-service's 409 as not editable", 409, 'campaign was adopted', { status: 'not-editable', message: 'campaign was adopted' }],
    ['a 409 with no message', 409, undefined, { status: 'not-editable', message: REDDIT_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK }],
    ['a definite refusal with its message', 400, 'flag off', { status: 'failed', message: 'flag off' }],
    ['a 503 as the retry fallback', 503, 'down', { status: 'failed', message: REDDIT_TARGETING_READ_FAILURE_FALLBACK }],
    ['no answer as the retry fallback', 0, undefined, { status: 'failed', message: REDDIT_TARGETING_READ_FAILURE_FALLBACK }],
  ])('%s', (_label, status, message, state) => {
    expect(redditTargetingReadFailureState(status, message)).toMatchObject(state);
  });
});

describe('copy helpers', () => {
  it('names the changed members', () => {
    expect(redditTargetingUpdateChangedLabels({ interests: [], geolocations: ['US'] })).toEqual(['Interests', 'Locations']);
  });

  it.each([
    ['adds the advice once', 'Not confirmed.', 'Not confirmed. Verify the targeting in Reddit Ads Manager before trying again.'],
    ['keeps a message that already says it', 'partially applied; verify in Reddit Ads Manager', 'partially applied; verify in Reddit Ads Manager'],
  ])('%s', (_label, message, out) => {
    expect(redditTargetingUpdateWithVerifyAdvice(message)).toBe(out);
  });
});
