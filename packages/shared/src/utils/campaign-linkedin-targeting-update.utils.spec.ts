// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  CAMPAIGN_UNAVAILABLE_REASONS,
  LINKEDIN_TARGETING_UPDATE_ADOPTED_REASON,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_BUSY_REASON,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_STALE_REASON,
  LINKEDIN_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK,
  LINKEDIN_TARGETING_UPDATE_UNPROVISIONED_REASON,
} from '../constants/campaign.constants';
import type { LinkedInTargetingUpdateChange } from '../interfaces/campaign.interface';
import {
  emptyLinkedInTargetingUpdateChange,
  linkedInTargetingReadSummary,
  linkedInTargetingUpdateBlockedReason,
  linkedInTargetingUpdateChangeRefusal,
  linkedInTargetingUpdateGeoRefusal,
  linkedInTargetingUpdatePayload,
  linkedInTargetingUpdateReadStale,
  linkedInTargetingUpdateRefusal,
  linkedInTargetingUpdateStartFromRead,
  linkedInTargetingUpdateUnavailableReason,
  linkedInTargetingValueName,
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
  it.each<[boolean, boolean, string]>([
    [false, false, ''],
    [true, true, LINKEDIN_TARGETING_UPDATE_BLOCKED_STALE_REASON],
    [false, true, LINKEDIN_TARGETING_UPDATE_BLOCKED_BUSY_REASON],
  ])('conflicted %s, busy %s', (conflicted, busy, expected) => {
    expect(linkedInTargetingUpdateBlockedReason(conflicted, busy)).toBe(expected);
  });
});

const READ = {
  campaign_id: 'c-1',
  platform_campaign_id: '777',
  version: 3,
  etag: '"3"',
  geo_targets: [US, 'urn:li:geo:999'],
  location_facet: 'profileLocations',
  targeting: {
    include: [{ skills: ['urn:li:skill:17'], seniorities: ['urn:li:seniority:4'] }, LOCALE],
    exclude: { audienceMatchingSegments: ['urn:li:adSegment:5'] },
  },
  employer_exclusions: ['urn:li:organization:208777'],
  editable: true,
};

describe('linkedInTargetingUpdateStartFromRead', () => {
  it('opens on the live clauses, exclusions and locations, named where known, with the read ETag and the staff exclusions', () => {
    expect(linkedInTargetingUpdateStartFromRead(READ, 'tlf|')).toEqual({
      change: {
        draft: {
          clauses: [
            { skills: [{ urn: 'urn:li:skill:17', name: 'Skill #17' }], seniorities: [{ urn: 'urn:li:seniority:4', name: 'Senior' }] },
            { interfaceLocales: [{ urn: 'urn:li:locale:en_US', name: 'English' }] },
          ],
          exclude: { audienceMatchingSegments: [{ urn: 'urn:li:adSegment:5', name: 'Matched audience #5' }] },
          segmentsAccountId: 'tlf|',
        },
        geoTargets: [
          { urn: US, label: 'United States' },
          { urn: 'urn:li:geo:999', label: 'Location #999' },
        ],
      },
      etag: '"3"',
      version: 3,
      locationFacet: 'profileLocations',
      staffExclusions: [{ urn: 'urn:li:organization:208777', name: 'Company #208777' }],
      summary: expect.any(Array),
      notEditableReason: '',
    });
  });

  it.each<[string, Record<string, unknown>, string]>([
    [
      "campaign-service's reason, as a sentence",
      { editable: false, not_editable_reason: 'LinkedIn targeting updates are disabled on this deployment' },
      'LinkedIn targeting updates are disabled on this deployment.',
    ],
    ['a fallback when it gives none', { editable: false }, LINKEDIN_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK],
    [
      'a facet the editor would drop',
      { targeting: { include: [SKILL, { degrees: ['urn:li:degree:1'] }] } },
      "This campaign also targets degrees, which this panel can't show. Change its targeting in LinkedIn Campaign Manager.",
    ],
  ])('holds Save with %s', (_label, over, reason) => {
    expect(linkedInTargetingUpdateStartFromRead({ ...READ, ...over }, 'tlf|')?.notEditableReason).toBe(reason);
  });

  it('takes the version as the ETag when the read carries none, and leaves a read without segments unowned', () => {
    const start = linkedInTargetingUpdateStartFromRead({ ...READ, etag: undefined, targeting: { include: [SKILL] } }, 'tlf|');
    expect(start?.etag).toBe('"3"');
    expect(start?.change.draft).toEqual({ clauses: [{ skills: [{ urn: 'urn:li:skill:17', name: 'Skill #17' }] }], exclude: {}, segmentsAccountId: null });
  });

  it.each<[string, unknown]>([
    ['not an object', null],
    ['no version', { ...READ, version: undefined }],
    ['no locations', { ...READ, geo_targets: undefined }],
    ['an unknown location facet', { ...READ, location_facet: 'nearby' }],
    ['no include clauses', { ...READ, targeting: { exclude: {} } }],
    ['a clause that is not an object', { ...READ, targeting: { include: [['urn:li:skill:17']] } }],
    [
      'an exclusion that is not a list, which the editor would drop',
      { ...READ, targeting: { include: [SKILL], exclude: { employers: 'urn:li:organization:1' } } },
    ],
    ['a clause value that is not a list', { ...READ, targeting: { include: [{ skills: 'urn:li:skill:17' }] } }],
  ])('refuses a read with %s, so no editor opens on it', (_label, read) => {
    expect(linkedInTargetingUpdateStartFromRead(read, 'tlf|')).toBeNull();
  });
});

describe('linkedInTargetingUpdateReadStale', () => {
  it.each<[string, string | undefined, boolean]>([
    ['the row is at the read version', '"3"', false],
    ['the index lags behind the read', '"2"', false],
    ['a write moved the row past the read', '"4"', true],
    ['the row version is unreadable', undefined, false],
  ])('%s', (_label, latestEtag, expected) => {
    expect(linkedInTargetingUpdateReadStale(3, latestEtag)).toBe(expected);
  });
});

describe('linkedInTargetingReadSummary', () => {
  it('lists each clause with a value, then the exclusions, keeping facets the editor does not offer', () => {
    expect(
      linkedInTargetingReadSummary([{}, { skills: ['urn:li:skill:17'], seniorities: ['urn:li:seniority:4'] }, { ageRanges: ['urn:li:ageRange:(25,34)'] }], {
        audienceMatchingSegments: ['urn:li:adSegment:5'],
      })
    ).toEqual([
      {
        heading: 'Must match clause 1',
        facets: [
          { label: 'Skills', values: 'Skill #17' },
          { label: 'Seniorities', values: 'Senior' },
        ],
      },
      { heading: 'Must match clause 2', facets: [{ label: 'ageRanges', values: 'urn:li:ageRange:(25,34)' }] },
      { heading: 'Excluded', facets: [{ label: 'Matched audiences', values: 'Matched audience #5' }] },
    ]);
  });
});

describe('linkedInTargetingValueName', () => {
  it.each<[Parameters<typeof linkedInTargetingValueName>, string]>([
    [['jobFunctions', 'urn:li:function:1'], 'Accounting'],
    [['titles', 'urn:li:title:9'], 'Job title #9'],
    [['skills', 'not-a-urn'], 'not-a-urn'],
  ])('%j reads %s', (args, expected) => {
    expect(linkedInTargetingValueName(...args)).toBe(expected);
  });
});
