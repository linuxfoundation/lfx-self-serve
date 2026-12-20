// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  REDDIT_AD_CREATIVE_ERROR_SUMMARY_PREFIX,
  REDDIT_AD_CREATIVE_FIELD_MESSAGES,
  REDDIT_AD_CREATIVE_MESSAGES,
  REDDIT_AD_CREATIVE_OUTCOME_UNCONFIRMED,
  REDDIT_AD_CREATIVE_UNCONFIRMED_CODE,
  REDDIT_AD_CREATIVE_UNCONFIRMED_OUTCOME,
} from '../constants/campaign-reddit-ad-creative.constants';
import type { RedditAdCreativeDraft } from '../interfaces/campaign-reddit-ad-creative.interface';
import type { CampaignServiceRedditEntity, RedditEntityDisplayRow } from '../interfaces/campaign-reddit-entity-status.interface';
import type { StoredCreativeAsset } from '../interfaces/campaign.interface';
import {
  emptyRedditAdCreativeDraft,
  parseRedditAdCreativeChange,
  redditAdCreativeAllowed,
  redditAdCreativeAssetOptions,
  redditAdCreativeBlockedReason,
  redditAdCreativeChangeFromDraft,
  redditAdCreativeDraftErrors,
  redditAdCreativeErrorSummary,
  redditAdCreativeFailureOutcome,
  redditAdCreativeOffered,
  redditAdCreativePanelRequest,
  redditAdCreativeSuccessOutcome,
  toCampaignServiceRedditAdCreativeBody,
} from './campaign-reddit-ad-creative.utils';

const ASSET_ID = '0b7f6a7e-2c43-4a8e-9a3e-5c1d7f9b2e11';

const draft = (overrides: Partial<RedditAdCreativeDraft> = {}): RedditAdCreativeDraft => ({
  ...emptyRedditAdCreativeDraft(),
  headline: 'KubeCon Europe: register now',
  imageUrl: 'https://events.example.org/banner.png',
  ...overrides,
});

const ad = (overrides: Partial<CampaignServiceRedditEntity> = {}): CampaignServiceRedditEntity => ({
  id: 'a_1',
  kind: 'ad',
  read_state: 'read',
  configured_status: 'ACTIVE',
  deliberately_paused: false,
  ...overrides,
});

describe('redditAdCreativeOffered', () => {
  it.each([
    ['an active ad', true, ad(), true],
    ['a paused ad', true, ad({ configured_status: 'PAUSED' }), true],
    ['the flag off', false, ad(), false],
    ['an ad group', true, ad({ kind: 'ad_group' }), false],
    ['an unread ad', true, ad({ read_state: 'unknown' }), false],
    ['a conflicting ad', true, ad({ read_state: 'conflict' }), false],
    ['an archived ad', true, ad({ configured_status: 'ARCHIVED' }), false],
    ['a deleted ad', true, ad({ configured_status: 'DELETED' }), false],
    ['an ad with no status', true, ad({ configured_status: undefined }), false],
  ])('%s', (_name, enabled, entity, expected) => {
    expect(redditAdCreativeOffered(enabled, entity)).toBe(expected);
  });
});

describe('redditAdCreativeAllowed', () => {
  it.each([
    [{ pause: true, resume: true, reason: '' }, true, ''],
    [{ pause: true, resume: false, reason: 'degraded' }, true, ''],
    [{ pause: false, resume: false, reason: 'provisioning' }, false, 'provisioning'],
  ])('%o', (eligibility, allowed, reason) => {
    expect(redditAdCreativeAllowed(eligibility)).toBe(allowed);
    expect(redditAdCreativeBlockedReason(eligibility)).toBe(reason);
  });
});

describe('redditAdCreativeDraftErrors', () => {
  it.each<[string, Partial<RedditAdCreativeDraft>, Record<string, string>]>([
    ['a valid URL draft', {}, {}],
    ['a valid stored-image draft', { imageSource: 'asset', imageUrl: '', imageAssetId: ASSET_ID }, {}],
    ['an empty headline', { headline: '   ' }, { headline: REDDIT_AD_CREATIVE_FIELD_MESSAGES.headlineRequired }],
    ['a 300-code-point headline', { headline: '😀'.repeat(300) }, {}],
    ['a 301-character headline', { headline: 'a'.repeat(301) }, { headline: REDDIT_AD_CREATIVE_FIELD_MESSAGES.headlineTooLong }],
    ['a CTA in other case', { callToAction: 'sign up' }, {}],
    ['an unknown CTA', { callToAction: 'Click here' }, { callToAction: REDDIT_AD_CREATIVE_FIELD_MESSAGES.callToAction }],
    ['no image URL', { imageUrl: '' }, { imageUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageUrlRequired }],
    ['a relative image URL', { imageUrl: '/banner.png' }, { imageUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageUrlInvalid }],
    ['an ftp image URL', { imageUrl: 'ftp://example.org/a.png' }, { imageUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageUrlInvalid }],
    ['an image URL without the // after the scheme', { imageUrl: 'https:example.org/a.png' }, { imageUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageUrlInvalid }],
    ['credentials in the image URL', { imageUrl: 'https://u:p@example.org/a.png' }, { imageUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageUrlInvalid }],
    ['a 2049-character image URL', { imageUrl: `https://example.org/${'a'.repeat(2029)}` }, { imageUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.urlTooLong }],
    ['no stored image picked', { imageSource: 'asset', imageAssetId: '' }, { imageAssetId: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageAssetRequired }],
    ['a valid destination', { clickUrl: 'https://events.example.org/register?utm_source=reddit' }, {}],
    ['a bad destination', { clickUrl: 'events.example.org' }, { clickUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.clickUrlInvalid }],
    ['a destination with a malformed query', { clickUrl: 'https://events.example.org/?t=%zz' }, { clickUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.clickUrlQuery }],
    [
      'a literal semicolon in the destination query',
      { clickUrl: 'https://events.example.org/?a=1;b=2' },
      { clickUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.clickUrlQuery },
    ],
    ['an encoded semicolon in the destination query', { clickUrl: 'https://events.example.org/?sig=a%3Bb' }, {}],
    ['a non-UTF-8 escape in the destination query, which Go accepts', { clickUrl: 'https://events.example.org/?q=%E9' }, {}],
    [
      'a truncated escape in the destination query',
      { clickUrl: 'https://events.example.org/?q=%E' },
      { clickUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.clickUrlQuery },
    ],
    [
      'a malformed escape in the destination path',
      { clickUrl: 'https://events.example.org/%zz' },
      { clickUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.clickUrlInvalid },
    ],
    [
      'a malformed escape in the destination fragment',
      { clickUrl: 'https://events.example.org/#a%zz' },
      { clickUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.clickUrlInvalid },
    ],
    ['a malformed escape in the image path', { imageUrl: 'https://example.org/%zz.png' }, { imageUrl: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageUrlInvalid }],
    ['a malformed escape in the image query, which url.Parse does not check', { imageUrl: 'https://example.org/a.png?x=%zz' }, {}],
    ['a semicolon in the destination path', { clickUrl: 'https://events.example.org/a;b?x=1' }, {}],
    ['a semicolon in the destination fragment', { clickUrl: 'https://events.example.org/?x=1#a;b' }, {}],
  ])('%s', (_name, overrides, expected) => {
    expect(redditAdCreativeDraftErrors(draft(overrides))).toEqual(expected);
  });
});

describe('redditAdCreativeChangeFromDraft and toCampaignServiceRedditAdCreativeBody', () => {
  it('trims, spells the CTA as Reddit does, sends the image URL only, and leaves the destination out when empty', () => {
    const change = redditAdCreativeChangeFromDraft(draft({ headline: '  Hello  ', callToAction: 'sign up', imageAssetId: ASSET_ID }));
    expect(change).toEqual({ headline: 'Hello', callToAction: 'Sign Up', imageUrl: 'https://events.example.org/banner.png' });
    expect(toCampaignServiceRedditAdCreativeBody(change!)).toEqual({
      headline: 'Hello',
      call_to_action: 'Sign Up',
      image_url: 'https://events.example.org/banner.png',
    });
  });

  it('sends the stored image and the new destination', () => {
    const change = redditAdCreativeChangeFromDraft(draft({ imageSource: 'asset', imageAssetId: ASSET_ID, clickUrl: ' https://e.example.org/r ' }));
    expect(toCampaignServiceRedditAdCreativeBody(change!)).toEqual({
      headline: 'KubeCon Europe: register now',
      call_to_action: 'Learn More',
      image_asset_id: ASSET_ID,
      click_url: 'https://e.example.org/r',
    });
  });

  it('is null for an invalid draft', () => {
    expect(redditAdCreativeChangeFromDraft(draft({ headline: '' }))).toBeNull();
  });
});

describe('parseRedditAdCreativeChange', () => {
  const base = { headline: 'Hi', imageUrl: 'https://example.org/a.png' };
  it.each<[string, unknown, unknown]>([
    ['a URL body, CTA defaulted', base, { change: { headline: 'Hi', callToAction: 'Learn More', imageUrl: 'https://example.org/a.png' } }],
    [
      'an asset body',
      { headline: 'Hi', imageAssetId: ASSET_ID, callToAction: 'Buy Tickets' },
      { change: { headline: 'Hi', callToAction: 'Buy Tickets', imageAssetId: ASSET_ID } },
    ],
    ['both image sources', { ...base, imageAssetId: ASSET_ID }, { field: 'imageUrl', message: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageSource }],
    ['no image source', { headline: 'Hi' }, { field: 'imageUrl', message: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageSource }],
    ['a non-string headline', { ...base, headline: 5 }, { field: 'headline', message: 'headline must be a string' }],
    ['no body', null, { field: 'imageUrl', message: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageSource }],
    ['a missing headline', { imageUrl: 'https://example.org/a.png' }, { field: 'headline', message: REDDIT_AD_CREATIVE_FIELD_MESSAGES.headlineRequired }],
    ['a bad asset id', { headline: 'Hi', imageAssetId: 'nope' }, { field: 'imageAssetId', message: REDDIT_AD_CREATIVE_FIELD_MESSAGES.imageAssetRequired }],
    ['a bad destination', { ...base, clickUrl: 'javascript:alert(1)' }, { field: 'clickUrl', message: REDDIT_AD_CREATIVE_FIELD_MESSAGES.clickUrlInvalid }],
  ])('%s', (_name, body, expected) => {
    expect(parseRedditAdCreativeChange(body)).toEqual(expected);
  });
});

describe('redditAdCreativeAssetOptions', () => {
  it('offers PNG and JPEG images only, with their size when recorded', () => {
    const asset = (id: string, mimeType: StoredCreativeAsset['mimeType'], size?: [number, number]): StoredCreativeAsset => ({
      id,
      projectId: 'p',
      briefId: 'b',
      mimeType,
      byteSize: 1,
      checksum: 'c',
      width: size?.[0],
      height: size?.[1],
    });
    // A type campaign-service may list but Reddit cannot take: outside the interface on purpose.
    // @ts-expect-error -- 'image/gif' is not a CreativeAssetMimeType
    const gif = asset('33333333-cccc', 'image/gif');
    expect(redditAdCreativeAssetOptions([asset('11111111-aaaa', 'image/png', [1080, 1080]), asset('22222222-bbbb', 'image/jpeg'), gif])).toEqual([
      { value: '11111111-aaaa', label: 'PNG 1080×1080 (11111111)' },
      { value: '22222222-bbbb', label: 'JPEG (22222222)' },
    ]);
    expect(redditAdCreativeAssetOptions(null)).toEqual([]);
  });
});

describe('redditAdCreativePanelRequest', () => {
  it("carries the change and the ad's read status, which a status lever would never send", () => {
    const row: RedditEntityDisplayRow = {
      entity: ad({ configured_status: 'PAUSED' }),
      name: 'Ad one',
      nested: true,
      statusLabel: 'Paused',
      actions: [],
      note: '',
    };
    const change = { headline: 'Hi', callToAction: 'Learn More', imageUrl: 'https://example.org/a.png' };
    const request = redditAdCreativePanelRequest(row, change);
    expect(request).toMatchObject({ id: 'a_1', kind: 'ad', status: 'PAUSED', readStatus: 'PAUSED', recordOnly: false, creative: change });
    expect(request.question).toContain('comments turned off and no display URL');
  });
});

describe('redditAdCreativeSuccessOutcome', () => {
  const request = { id: 'a_1', name: 'Ad one' };
  it.each([
    ['the new post', { campaign_id: 'c', ad_id: 'a_1', post_id: 't3_new', click_url_changed: false }, 'applied', 'now shows the new post t3_new.'],
    ['a new destination too', { campaign_id: 'c', ad_id: 'a_1', post_id: 't3_new', click_url_changed: true }, 'applied', 'and its new destination'],
    ['another ad', { campaign_id: 'c', ad_id: 'a_2', post_id: 't3_new', click_url_changed: false }, 'unconfirmed', REDDIT_AD_CREATIVE_MESSAGES.mismatch],
    ['no post', { campaign_id: 'c', ad_id: 'a_1', post_id: '', click_url_changed: false }, 'unconfirmed', REDDIT_AD_CREATIVE_MESSAGES.mismatch],
    ['no answer', null, 'unconfirmed', REDDIT_AD_CREATIVE_MESSAGES.mismatch],
  ])('%s', (_name, result, state, text) => {
    const outcome = redditAdCreativeSuccessOutcome(request, result);
    expect(outcome.state).toBe(state);
    expect(outcome.message).toContain(text);
  });
});

describe('redditAdCreativeFailureOutcome', () => {
  const failure = (status: number, message: string | null, code: string | null = null, enveloped = true) => ({ status, code, message, enveloped });
  it.each([
    ['a gateway page', failure(502, null, null, false), 'unconfirmed', REDDIT_AD_CREATIVE_OUTCOME_UNCONFIRMED],
    ['the BFF unconfirmed code', failure(503, 'x', REDDIT_AD_CREATIVE_UNCONFIRMED_CODE), 'unconfirmed', REDDIT_AD_CREATIVE_OUTCOME_UNCONFIRMED],
    [
      'a 503 whose record write is unknown',
      failure(503, "the ad's creative WAS changed on Reddit (it now shows post t3_n), but whether the campaign's record was updated is unknown"),
      'partial',
      REDDIT_AD_CREATIVE_MESSAGES.partialAdvice,
    ],
    [
      'a 409 after the change',
      failure(409, "the ad's creative WAS changed on Reddit (it now shows post t3_n), but this campaign was modified"),
      'partial',
      'WAS changed',
    ],
    [
      'a refused PATCH',
      failure(503, 'the new promoted post t3_n was created, but Reddit refused to point the ad at it, so the ad STILL SHOWS ITS OLD POST'),
      'failed',
      'STILL SHOWS ITS OLD POST.',
    ],
    ['a stale ETag', failure(412, 'x'), 'conflict', REDDIT_AD_CREATIVE_MESSAGES.stale],
    ['a missing ETag', failure(428, 'x'), 'failed', REDDIT_AD_CREATIVE_MESSAGES.versionMissing],
    [
      'the flag off upstream',
      failure(400, 'ad creative changes are disabled on this deployment (X is not "true")'),
      'failed',
      REDDIT_AD_CREATIVE_MESSAGES.disabled,
    ],
    ['an invalid creative', failure(400, 'the headline is too long — nothing was changed'), 'failed', 'The headline is too long — nothing was changed.'],
    ['no connection', failure(404, 'x'), 'failed', REDDIT_AD_CREATIVE_MESSAGES.notFound],
    ['impersonating', failure(403, 'x', 'IMPERSONATION_READ_ONLY'), 'failed', REDDIT_AD_CREATIVE_MESSAGES.impersonating],
    ['forbidden', failure(403, 'x'), 'failed', REDDIT_AD_CREATIVE_MESSAGES.forbidden],
    ['a 409 refusal', failure(409, 'the ad is archived or deleted on Reddit, so its creative cannot be changed'), 'failed', 'The ad is archived'],
    ['no message', failure(500, null), 'failed', REDDIT_AD_CREATIVE_MESSAGES.failedFallback],
  ])('%s', (_name, input, state, text) => {
    const outcome = redditAdCreativeFailureOutcome(input);
    expect(outcome.state).toBe(state);
    expect(outcome.message).toContain(text);
  });

  it("classifies campaign-service's unconfirmed 503s by its own words", () => {
    const marker = REDDIT_AD_CREATIVE_UNCONFIRMED_OUTCOME.marker;
    expect(marker.test('the new promoted post t3_n was created, but whether the ad now shows it is UNCONFIRMED')).toBe(true);
    expect(marker.test('creating the new promoted post is UNCONFIRMED — a post may exist')).toBe(true);
    expect(marker.test("the ad's creative could not be changed; nothing was changed on Reddit")).toBe(false);
    expect(marker.test('the new promoted post t3_n was created, but Reddit refused to point the ad at it')).toBe(false);
  });
});

describe('redditAdCreativeErrorSummary', () => {
  it.each([
    ['no errors', {}, ''],
    [
      'errors listed in the order the fields are shown',
      { clickUrl: 'C.', headline: 'H.', imageUrl: 'I.' },
      `${REDDIT_AD_CREATIVE_ERROR_SUMMARY_PREFIX} H. I. C.`,
    ],
  ])('%s', (_name, errors, expected) => {
    expect(redditAdCreativeErrorSummary(errors)).toBe(expected);
  });
});
