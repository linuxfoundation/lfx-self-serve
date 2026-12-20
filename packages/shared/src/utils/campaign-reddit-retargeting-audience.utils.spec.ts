// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_REDDIT_RETARGETING_AUDIENCE_DRAFT,
  REDDIT_RETARGETING_AUDIENCE_CREATE_FAILURE_FALLBACK,
  REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED,
} from '../constants/campaign-reddit-retargeting-audience.constants';
import type {
  RedditCustomAudienceListRead,
  RedditRetargetingAudienceCreateLock,
  RedditRetargetingAudienceCreateLockOutcome,
  RedditRetargetingAudienceDraft,
} from '../interfaces/campaign-reddit-retargeting-audience.interface';
import { DEFAULT_REDDIT_CUSTOM_AUDIENCES, MAX_REDDIT_CUSTOM_AUDIENCE_IDS } from '../constants/campaign.constants';
import type { RedditCustomAudienceOption, RedditCustomAudiencePickerState } from '../interfaces/campaign.interface';
import {
  redditCreatedAudienceAddRefusal,
  redditCustomAudiencePickerMemory,
  redditRetargetingAudienceCheck,
  redditRetargetingAudienceCreateCapacityRefusal,
  redditRetargetingAudienceCreateFailure,
  redditRetargetingAudienceCreatePayload,
  redditRetargetingAudienceDraftCheck,
  redditRetargetingAudienceFromPayload,
  redditRetargetingAudienceOption,
  redditRetargetingAudienceCreatedNote,
  redditRetargetingAudienceCreateLockOutcome,
  redditRetargetingAudienceListIncompleteMessage,
} from './campaign-reddit-retargeting-audience.utils';

const PIXEL = { name: 'KubeCon site visitors 30d', type: 'PIXEL_RETARGETING', lookbackWindowDays: 30, conversionEvents: ['PAGE_VISIT', 'SIGN_UP'] };
const ENGAGEMENT = {
  name: 'Engaged 90d',
  type: 'ENGAGEMENT_RETARGETING',
  lookbackWindowDays: 90,
  trackingTypes: ['CLICKS'],
  campaignIds: ['1227626377556566459', 'c_2'],
};
const manyIds = (n: number): string[] => Array.from({ length: n }, (_, i) => `c${i}`);

describe('redditRetargetingAudienceCheck', () => {
  it.each<[string, unknown, string]>([
    ['not an object', [], 'body'],
    ['no name', { ...PIXEL, name: undefined }, 'name'],
    ['a blank name', { ...PIXEL, name: '   ' }, 'name'],
    ['a name over 100 characters', { ...PIXEL, name: 'a'.repeat(101) }, 'name'],
    ['a name with a tab', { ...PIXEL, name: 'a\tb' }, 'name'],
    ['a name with a trailing line break', { ...PIXEL, name: 'ab\n' }, 'name'],
    ['a name with a C1 control', { ...PIXEL, name: 'a\u0085b' }, 'name'],
    ['a name with a lone surrogate', { ...PIXEL, name: 'a\ud800b' }, 'name'],
    ['an unknown type', { ...PIXEL, type: 'CUSTOMER_LIST' }, 'type'],
    ['a lower-case type', { ...PIXEL, type: 'pixel_retargeting' }, 'type'],
    ['conversion events that are not a list', { ...PIXEL, conversionEvents: 'PAGE_VISIT' }, 'conversionEvents'],
    ['a pixel audience with tracking types', { ...PIXEL, trackingTypes: ['CLICKS'] }, 'trackingTypes'],
    ['a pixel audience with campaign ids', { ...PIXEL, campaignIds: ['c1'] }, 'campaignIds'],
    ['a pixel lookback of 0', { ...PIXEL, lookbackWindowDays: 0 }, 'lookbackWindowDays'],
    ['a pixel lookback of 91', { ...PIXEL, lookbackWindowDays: 91 }, 'lookbackWindowDays'],
    ['a fractional lookback', { ...PIXEL, lookbackWindowDays: 1.5 }, 'lookbackWindowDays'],
    ['a lookback as a string', { ...PIXEL, lookbackWindowDays: '30' }, 'lookbackWindowDays'],
    ['no conversion event', { ...PIXEL, conversionEvents: [] }, 'conversionEvents'],
    ['the CUSTOM conversion event', { ...PIXEL, conversionEvents: ['CUSTOM'] }, 'conversionEvents'],
    ['a repeated conversion event', { ...PIXEL, conversionEvents: ['LEAD', 'LEAD'] }, 'conversionEvents'],
    ['an engagement audience with conversion events', { ...ENGAGEMENT, conversionEvents: ['LEAD'] }, 'conversionEvents'],
    ['an engagement lookback of 181', { ...ENGAGEMENT, lookbackWindowDays: 181 }, 'lookbackWindowDays'],
    ['no tracking type', { ...ENGAGEMENT, trackingTypes: [] }, 'trackingTypes'],
    ['an unknown tracking type', { ...ENGAGEMENT, trackingTypes: ['SHARES'] }, 'trackingTypes'],
    ['a repeated tracking type', { ...ENGAGEMENT, trackingTypes: ['CLICKS', 'CLICKS'] }, 'trackingTypes'],
    ['no campaign id', { ...ENGAGEMENT, campaignIds: [] }, 'campaignIds'],
    ['501 campaign ids', { ...ENGAGEMENT, campaignIds: manyIds(501) }, 'campaignIds'],
    ['a campaign id with a dash', { ...ENGAGEMENT, campaignIds: ['c-1'] }, 'campaignIds'],
    ['a campaign id over 64 characters', { ...ENGAGEMENT, campaignIds: ['a'.repeat(65)] }, 'campaignIds'],
    ['a padded campaign id', { ...ENGAGEMENT, campaignIds: [' c1'] }, 'campaignIds'],
    ['a repeated campaign id', { ...ENGAGEMENT, campaignIds: ['c1', 'c1'] }, 'campaignIds'],
    ['a campaign id that is not a string', { ...ENGAGEMENT, campaignIds: [1] }, 'campaignIds'],
  ])('refuses %s', (_name, body, field) => {
    const checked = redditRetargetingAudienceCheck(body);
    expect(checked.request).toBeNull();
    expect(checked.field).toBe(field);
    expect(checked.error).toEqual(expect.any(String));
  });

  it('names the position, never the value, of a bad list entry', () => {
    expect(redditRetargetingAudienceCheck({ ...ENGAGEMENT, campaignIds: ['c1', 'bad-id'] }).error).toBe(
      'Campaign id 2 is not a Reddit campaign id (1 to 64 letters, digits or underscores).'
    );
  });

  it.each<[string, unknown, unknown]>([
    [
      'a pixel audience, the name trimmed',
      { ...PIXEL, name: '  KubeCon site visitors 30d  ', trackingTypes: [], campaignIds: [] },
      { name: 'KubeCon site visitors 30d', type: 'PIXEL_RETARGETING', lookbackWindowDays: 30, conversionEvents: ['PAGE_VISIT', 'SIGN_UP'] },
    ],
    [
      'a pixel lookback of 90 and a 100-character name',
      { ...PIXEL, name: 'é'.repeat(100), lookbackWindowDays: 90 },
      expect.objectContaining({ lookbackWindowDays: 90 }),
    ],
    [
      'an engagement audience of 500 campaigns over 180 days',
      { ...ENGAGEMENT, lookbackWindowDays: 180, campaignIds: manyIds(500), conversionEvents: null },
      expect.objectContaining({ type: 'ENGAGEMENT_RETARGETING', lookbackWindowDays: 180, campaignIds: manyIds(500) }),
    ],
  ])('accepts %s', (_name, body, request) => {
    expect(redditRetargetingAudienceCheck(body)).toEqual({ request, field: null, error: null });
  });
});

describe('redditRetargetingAudienceDraftCheck', () => {
  const draft = (patch: Partial<RedditRetargetingAudienceDraft>): RedditRetargetingAudienceDraft => ({
    ...DEFAULT_REDDIT_RETARGETING_AUDIENCE_DRAFT,
    name: 'Visitors',
    ...patch,
  });

  it.each<[string, Partial<RedditRetargetingAudienceDraft>, unknown]>([
    ['the default form, named', {}, { name: 'Visitors', type: 'PIXEL_RETARGETING', lookbackWindowDays: 30, conversionEvents: ['PAGE_VISIT'] }],
    [
      'an engagement form, ids split on commas, spaces and line breaks, pixel choices left out',
      { type: 'ENGAGEMENT_RETARGETING', lookbackWindowDays: ' 120 ', campaignIds: 'c1, c2\nc3  c4,' },
      { name: 'Visitors', type: 'ENGAGEMENT_RETARGETING', lookbackWindowDays: 120, trackingTypes: ['CLICKS'], campaignIds: ['c1', 'c2', 'c3', 'c4'] },
    ],
  ])('builds the request for %s', (_name, patch, request) => {
    expect(redditRetargetingAudienceDraftCheck(draft(patch)).request).toEqual(request);
  });

  it.each<[string, Partial<RedditRetargetingAudienceDraft>, string]>([
    ['a lookback that is not whole digits', { lookbackWindowDays: '30.5' }, 'lookbackWindowDays'],
    ['an empty lookback', { lookbackWindowDays: '' }, 'lookbackWindowDays'],
    ['an engagement form with no campaign id', { type: 'ENGAGEMENT_RETARGETING', campaignIds: ' , ' }, 'campaignIds'],
  ])('refuses %s', (_name, patch, field) => {
    expect(redditRetargetingAudienceDraftCheck(draft(patch)).field).toBe(field);
  });
});

describe('redditRetargetingAudienceCreatePayload', () => {
  it.each<[string, Parameters<typeof redditRetargetingAudienceCreatePayload>[0], unknown]>([
    [
      'a pixel audience',
      { name: 'V', type: 'PIXEL_RETARGETING', lookbackWindowDays: 30, conversionEvents: ['PAGE_VISIT'] },
      { name: 'V', type: 'PIXEL_RETARGETING', lookback_window_days: 30, conversion_events: ['PAGE_VISIT'] },
    ],
    [
      'an engagement audience',
      { name: 'E', type: 'ENGAGEMENT_RETARGETING', lookbackWindowDays: 7, trackingTypes: ['UPVOTES'], campaignIds: ['c1'] },
      { name: 'E', type: 'ENGAGEMENT_RETARGETING', lookback_window_days: 7, tracking_types: ['UPVOTES'], campaign_ids: ['c1'] },
    ],
  ])('snake-cases %s with only its own lists', (_name, request, payload) => {
    expect(redditRetargetingAudienceCreatePayload(request)).toEqual(payload);
  });
});

describe('redditRetargetingAudienceFromPayload', () => {
  it.each<[string, unknown]>([
    ['not an object', 'ca.1'],
    ['no id', { account_id: 't2_a', name: 'V', type: 'PIXEL_RETARGETING' }],
    ['an id outside the customAudienceIds form', { account_id: 't2_a', id: 'ca..1', name: 'V', type: 'PIXEL_RETARGETING' }],
    ['no name', { account_id: 't2_a', id: 'ca.1', type: 'PIXEL_RETARGETING' }],
    ['no type', { account_id: 't2_a', id: 'ca.1', name: 'V' }],
  ])('reads %s as unreadable', (_name, payload) => {
    expect(redditRetargetingAudienceFromPayload(payload)).toBeNull();
  });

  it.each<[string, unknown, unknown]>([
    [
      'a pending audience',
      { account_id: 't2_a', id: 'ca.129482487242828', name: 'V', type: 'PIXEL_RETARGETING', status: ' PENDING ' },
      { accountId: 't2_a', id: 'ca.129482487242828', name: 'V', type: 'PIXEL_RETARGETING', status: 'PENDING' },
    ],
    ['no status', { account_id: 't2_a', id: 'ca_1', name: 'V', type: 'X', status: '' }, { accountId: 't2_a', id: 'ca_1', name: 'V', type: 'X', status: null }],
  ])('camel-cases %s', (_name, payload, result) => {
    expect(redditRetargetingAudienceFromPayload(payload)).toEqual(result);
  });

  it('makes a picker row with no size yet', () => {
    expect(redditRetargetingAudienceOption({ accountId: 't2_a', id: 'ca.1', name: 'V', type: 'PIXEL_RETARGETING', status: null })).toEqual({
      id: 'ca.1',
      name: 'V',
      type: 'PIXEL_RETARGETING',
      status: '',
      sizeLower: null,
      sizeUpper: null,
    });
  });
});

describe('redditRetargetingAudienceCreateFailure', () => {
  it.each<[string, number, boolean, string | null, unknown]>([
    ["a 400 with campaign-service's reason", 400, true, 'reddit refused: INVALID_PIXEL', { state: 'failed', message: 'reddit refused: INVALID_PIXEL' }],
    ['a 403 without a reason', 403, true, '  ', { state: 'failed', message: REDDIT_RETARGETING_AUDIENCE_CREATE_FAILURE_FALLBACK }],
    [
      'a 408 timeout after the request went out',
      408,
      true,
      'Request timeout',
      { state: 'unconfirmed', message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED },
    ],
    ['a 429', 429, true, 'Too many requests', { state: 'unconfirmed', message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED }],
    [
      "a 400 a proxy wrote, not the BFF's envelope",
      400,
      false,
      'Bad Request',
      { state: 'unconfirmed', message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED },
    ],
    ["campaign-service's 503", 503, true, 'may have been created', { state: 'unconfirmed', message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED }],
    ['an unreadable 201 (502)', 502, true, null, { state: 'unconfirmed', message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED }],
    ['no answer', 0, false, null, { state: 'unconfirmed', message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED }],
  ])('reads %s', (_name, status, envelope, message, failure) => {
    expect(redditRetargetingAudienceCreateFailure(status, envelope, message)).toEqual(failure);
  });
});

const targeted = (n: number): typeof DEFAULT_REDDIT_CUSTOM_AUDIENCES => ({
  ...DEFAULT_REDDIT_CUSTOM_AUDIENCES,
  customAudienceIds: Array.from({ length: n }, (_, i) => `aud_${i}`),
});
const RESULT = { accountId: 't2_acct', id: 'ca.1001', name: 'Site visitors', type: 'PIXEL_RETARGETING', status: 'PENDING' };

describe('redditRetargetingAudienceCreateCapacityRefusal', () => {
  const FULL = 'The targeted audiences already hold 100. Remove one before you create an audience, so it can be added.';
  it.each<[string, number, string | null]>([
    ['an empty targeted list', 0, null],
    ['one short of the cap', MAX_REDDIT_CUSTOM_AUDIENCE_IDS - 1, null],
    ['a full targeted list', MAX_REDDIT_CUSTOM_AUDIENCE_IDS, FULL],
  ])('reads %s', (_name, held, refusal) => {
    expect(redditRetargetingAudienceCreateCapacityRefusal(targeted(held))).toBe(refusal);
  });
});

describe('redditCreatedAudienceAddRefusal', () => {
  const NAMED =
    'Reddit created Site visitors (ca.1001), but it was not added to the targeted audiences. At most 100 audiences per list. Make room, then pick it or enter ca.1001.';
  const fullWithIt = { ...DEFAULT_REDDIT_CUSTOM_AUDIENCES, customAudienceIds: [...targeted(MAX_REDDIT_CUSTOM_AUDIENCE_IDS - 1).customAudienceIds, 'ca.1001'] };
  it.each<[string, typeof DEFAULT_REDDIT_CUSTOM_AUDIENCES, string | null]>([
    ['room in the targeted list', targeted(1), null],
    ['a full list that already holds it', fullWithIt, null],
    ['a list that filled while the create was in flight', targeted(MAX_REDDIT_CUSTOM_AUDIENCE_IDS), NAMED],
  ])('reads %s', (_name, held, refusal) => {
    expect(redditCreatedAudienceAddRefusal(held, RESULT)).toBe(refusal);
  });
});

describe('redditCustomAudiencePickerMemory', () => {
  const OPTION: RedditCustomAudienceOption = { id: 'aud_1', name: 'Registrants', type: 'CUSTOMER_LIST', status: 'VALID', sizeLower: null, sizeUpper: null };
  const picker = (status: RedditCustomAudiencePickerState['status'], audiences: RedditCustomAudienceOption[] = []): RedditCustomAudiencePickerState => ({
    status,
    audiences,
    truncated: false,
    reason: null,
  });
  const HELD = { projectSlug: 'tlf', audiences: [OPTION] };
  const EMPTY_CNCF = { projectSlug: 'cncf', audiences: [] };

  it.each<[string, string, RedditCustomAudiencePickerState, typeof HELD | undefined, typeof HELD]>([
    ['the first state, before any read', 'tlf', picker('idle'), undefined, { projectSlug: 'tlf', audiences: [] }],
    ['a reload that is loading', 'tlf', picker('loading'), HELD, HELD],
    ['a reload that failed', 'tlf', picker('unavailable'), HELD, HELD],
    ['a successful read, even an empty one', 'tlf', picker('loaded'), HELD, { projectSlug: 'tlf', audiences: [] }],
    ["another project's read that is loading", 'cncf', picker('loading'), HELD, EMPTY_CNCF],
    ["another project's read that failed", 'cncf', picker('unavailable'), HELD, EMPTY_CNCF],
  ])('reads %s', (_name, projectSlug, state, previous, memory) => {
    expect(redditCustomAudiencePickerMemory(projectSlug, state, previous)).toEqual(memory);
  });
});

describe('redditRetargetingAudienceCreateLockOutcome', () => {
  const failure = { state: 'unconfirmed' as const, message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED };
  const lock = (overrides: Partial<RedditRetargetingAudienceCreateLock> = {}): RedditRetargetingAudienceCreateLock => ({
    state: 'unconfirmed',
    name: 'Site visitors',
    failure,
    settledAfterReload: 2,
    awaitedReload: 3,
    incompleteRead: false,
    ...overrides,
  });
  const read = (reload: number, truncated = false, names: string[] = []): RedditCustomAudienceListRead => ({
    reload,
    truncated,
    audiences: names.map((name, i) => ({ id: `aud_${i}`, name })),
  });

  it.each<[string, RedditRetargetingAudienceCreateLock | null, RedditCustomAudienceListRead, RedditRetargetingAudienceCreateLockOutcome]>([
    ['no lock', null, read(3), 'keep'],
    ['a create still pending, even on its requested reload', lock({ state: 'pending', failure: null, settledAfterReload: null }), read(3), 'keep'],
    ['a lock before Reload audiences', lock({ awaitedReload: null }), read(3), 'keep'],
    ['the first read, a project switch or a remount (reload 0)', lock(), read(0), 'keep'],
    ['an older reload', lock(), read(1), 'keep'],
    ['a reload requested before the create settled', lock({ awaitedReload: 2 }), read(2), 'keep'],
    ['a complete read of the requested reload', lock(), read(3), 'release'],
    ['a truncated read, even one listing the name sent', lock(), read(3, true, ['Other', 'Site visitors']), 'incomplete'],
    ['a truncated read without it', lock(), read(3, true, ['Other']), 'incomplete'],
  ])('reads %s', (_name, held, listRead, outcome) => {
    expect(redditRetargetingAudienceCreateLockOutcome(held, listRead)).toBe(outcome);
  });

  it('names the audience another form created, without claiming it was added', () => {
    expect(redditRetargetingAudienceCreatedNote({ ...RESULT, name: ' Site visitors ' })).toBe(
      'Audience Site visitors (ca.1001) was created. Add it from the list if this brief should target it.'
    );
  });

  it('names the audience to look for on Reddit Ads when the list is incomplete', () => {
    expect(redditRetargetingAudienceListIncompleteMessage(' Site visitors ')).toBe(
      'The audience list is incomplete, so LFX cannot tell whether Site visitors was created. Check Reddit Ads for an audience with that name before you create it again.'
    );
  });
});
