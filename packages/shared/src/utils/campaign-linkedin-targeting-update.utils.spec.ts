// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  CAMPAIGN_UNAVAILABLE_REASONS,
  LINKEDIN_TARGETING_UPDATE_ADOPTED_REASON,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_BUSY_REASON,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_STALE_REASON,
  LINKEDIN_TARGETING_UPDATE_UNPROVISIONED_REASON,
} from '../constants/campaign.constants';
import type { LinkedInTargetingUpdateChange } from '../interfaces/campaign.interface';
import {
  emptyLinkedInTargetingUpdateChange,
  linkedInTargetingUpdateBlockedReason,
  linkedInTargetingUpdateChangeRefusal,
  linkedInTargetingUpdateGeoRefusal,
  linkedInTargetingUpdatePayload,
  linkedInTargetingUpdatePrefill,
  linkedInTargetingUpdateRefusal,
  linkedInTargetingUpdateUnavailableReason,
} from './campaign-linkedin-targeting-update.utils';

const US = 'urn:li:geo:103644278';
const DE = 'urn:li:geo:101282230';
const SKILL = { skills: ['urn:li:skill:17'] };
const LOCALE = { interfaceLocales: ['urn:li:locale:en_US'] };
const tenClauses = (withLocale: boolean): Record<string, string[]>[] =>
  Array.from({ length: 10 }, (_, i) => (withLocale && i === 0 ? LOCALE : { skills: [`urn:li:skill:${i + 1}`] }));
const geos = (count: number): string[] => Array.from({ length: count }, (_, i) => `urn:li:geo:${i + 1}`);

describe('linkedInTargetingUpdateGeoRefusal', () => {
  it.each<[string, unknown, string | null]>([
    ['one location', [US], null],
    ['duplicates counted once', [US, US, DE], null],
    ['exactly 100', geos(100), null],
    ['100 distinct plus a duplicate', [...geos(100), US.replace(/\d+$/, '1')], null],
    ['not a list', US, 'Locations must be a list of LinkedIn location URNs.'],
    ['a non-text entry', [US, 7], 'Locations must be a list of LinkedIn location URNs.'],
    ['empty', [], 'Add at least one location.'],
    ['101 distinct', geos(101), 'Choose at most 100 locations.'],
    ['a leading zero, which campaign-service refuses', ['urn:li:geo:0123'], 'A location is not a LinkedIn location URN.'],
    ['another URN type', ['urn:li:skill:17'], 'A location is not a LinkedIn location URN.'],
  ])('%s', (_label, raw, expected) => {
    expect(linkedInTargetingUpdateGeoRefusal(raw)).toBe(expected);
  });
});

describe('linkedInTargetingUpdateRefusal', () => {
  it.each<[string, { targeting?: unknown; geoTargets?: unknown }, { field: string; message: string } | null]>([
    ['a valid body', { targeting: { include: [SKILL] }, geoTargets: [US] }, null],
    ['ten clauses, one naming a locale', { targeting: { include: tenClauses(true) }, geoTargets: [US] }, null],
    ['no targeting', { geoTargets: [US] }, { field: 'targeting', message: 'Targeting is required.' }],
    [
      'ten clauses, none naming a locale',
      { targeting: { include: tenClauses(false) }, geoTargets: [US] },
      { field: 'targeting.include', message: expect.stringContaining('interface language') },
    ],
    ['no location', { targeting: { include: [SKILL] }, geoTargets: [] }, { field: 'geoTargets', message: 'Add at least one location.' }],
    [
      "the create's own rule, under the update's field name",
      { targeting: { include: [{ groups: ['urn:li:group:1'] }], exclude: { groups: ['urn:li:group:2'] } }, geoTargets: [US] },
      { field: 'targeting.exclude.groups', message: 'LinkedIn takes groups only as included targeting.' },
    ],
    [
      'a misspelled exclude',
      { targeting: { include: [SKILL], Exclude: {} }, geoTargets: [US] },
      { field: 'targeting.exclude', message: expect.stringContaining('spelled exactly') },
    ],
  ])('%s', (_label, body, expected) => {
    expect(linkedInTargetingUpdateRefusal(body)).toEqual(expected);
  });
});

describe('linkedInTargetingUpdateChangeRefusal and linkedInTargetingUpdatePayload', () => {
  const skillPick = { skills: [{ urn: 'urn:li:skill:17', name: 'Kubernetes' }] };
  const change = (clauses: LinkedInTargetingUpdateChange['draft']['clauses'], geoUrns: string[]): LinkedInTargetingUpdateChange => ({
    draft: { clauses, exclude: {}, segmentsAccountId: null },
    geoTargets: geoUrns.map((urn) => ({ urn, label: urn })),
  });

  it.each<[string, LinkedInTargetingUpdateChange, string | null]>([
    ['the empty panel', emptyLinkedInTargetingUpdateChange(), 'Add at least one included targeting clause.'],
    ['a clause but no location', change([skillPick], []), 'Add at least one location.'],
    [
      'ten clauses without a locale',
      change(
        Array.from({ length: 10 }, (_, i) => ({ skills: [{ urn: `urn:li:skill:${i + 1}`, name: `S${i}` }] })),
        [US]
      ),
      expect.stringContaining('interface language'),
    ],
    ['a clause and a location', change([skillPick], [US]), null],
  ])('%s', (_label, value, expected) => {
    expect(linkedInTargetingUpdateChangeRefusal(value)).toEqual(expected);
  });

  it('sends the targeting as a create does and each location once', () => {
    expect(linkedInTargetingUpdatePayload(change([skillPick, {}], [US, DE, US]))).toEqual({
      targeting: { include: [{ skills: ['urn:li:skill:17'] }] },
      geoTargets: [US, DE],
    });
  });

  it('sends nothing while the change is refused', () => {
    expect(linkedInTargetingUpdatePayload(change([skillPick], []))).toBeNull();
  });
});

describe('linkedInTargetingUpdateUnavailableReason', () => {
  it.each<[string, { platform_campaign_id?: string; adopted?: boolean }, string, string]>([
    ['a live campaign', { platform_campaign_id: '123' }, 'active', ''],
    ['not on LinkedIn yet', {}, 'pending', LINKEDIN_TARGETING_UPDATE_UNPROVISIONED_REASON],
    ['a blank platform id', { platform_campaign_id: '  ' }, 'active', LINKEDIN_TARGETING_UPDATE_UNPROVISIONED_REASON],
    ['adopted', { platform_campaign_id: '123', adopted: true }, 'active', LINKEDIN_TARGETING_UPDATE_ADOPTED_REASON],
    ['deleted', { platform_campaign_id: '123' }, 'deleted', CAMPAIGN_UNAVAILABLE_REASONS['deleted']],
  ])('%s', (_label, campaign, status, expected) => {
    expect(linkedInTargetingUpdateUnavailableReason(campaign, status)).toBe(expected);
  });
});

describe('linkedInTargetingUpdateBlockedReason', () => {
  it.each<[boolean, boolean, boolean, string]>([
    [false, false, false, ''],
    [true, true, true, LINKEDIN_TARGETING_UPDATE_BLOCKED_STALE_REASON],
    [false, true, true, LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON],
    [false, false, true, LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON],
    [false, true, false, LINKEDIN_TARGETING_UPDATE_BLOCKED_BUSY_REASON],
  ])('conflicted %s, busy %s, prefill stale %s', (conflicted, busy, prefillStale, expected) => {
    expect(linkedInTargetingUpdateBlockedReason(conflicted, busy, prefillStale)).toBe(expected);
  });
});

describe('linkedInTargetingUpdatePrefill', () => {
  const change = emptyLinkedInTargetingUpdateChange();
  it.each<[string, { change: LinkedInTargetingUpdateChange; version: number | null } | undefined, string | undefined, LinkedInTargetingUpdateChange | null]>([
    ['nothing confirmed', undefined, '"4"', null],
    ['the row is still at the confirmed version', { change, version: 4 }, '"4"', change],
    ['the index still lags behind the confirmed version', { change, version: 4 }, '"3"', change],
    ['someone wrote the row since', { change, version: 4 }, '"5"', null],
    ['the confirmed version is unreadable', { change, version: null }, '"4"', null],
    ['the row version is unreadable', { change, version: 4 }, undefined, null],
  ])('%s', (_label, confirmed, latestEtag, expected) => {
    expect(linkedInTargetingUpdatePrefill(confirmed, latestEtag)).toBe(expected);
  });
});
