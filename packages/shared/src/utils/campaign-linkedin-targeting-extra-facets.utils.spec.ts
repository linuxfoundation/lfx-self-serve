// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { linkedInTargetingRefusal } from './campaign-linkedin-targeting.utils';
import {
  emptyLinkedInTargetingDraft,
  linkedInTargetingDraftFromStored,
  linkedInTargetingDraftRefusal,
  linkedInTargetingExtraFacetNotice,
  linkedInTargetingFacetsToAdd,
  linkedInTargetingForCreate,
  linkedInTargetingPicksWith,
  linkedInTargetingStaticChoices,
} from './campaign-linkedin-targeting-form.utils';

// The create-only facets (campaign-service#975): age ranges, genders and years of experience.

const withTargeting = (include: Record<string, string[]>[], exclude?: Record<string, string[]>) => ({
  targeting: exclude ? { include, exclude } : { include },
});

describe('linkedInTargetingRefusal with the extra facets', () => {
  it.each([
    [
      'every age range',
      [{ ageRanges: ['urn:li:ageRange:(18,24)', 'urn:li:ageRange:(25,34)', 'urn:li:ageRange:(35,54)', 'urn:li:ageRange:(55,2147483647)'] }],
      undefined,
    ],
    ['both genders', [{ genders: ['urn:li:gender:FEMALE', 'urn:li:gender:MALE'] }], undefined],
    ['a years range', [{ yearsOfExperienceRanges: ['urn:li:yearsOfExperience:3', 'urn:li:yearsOfExperience:12'] }], undefined],
    ['years excluded', [{ skills: ['urn:li:skill:1'] }], { yearsOfExperienceRanges: ['urn:li:yearsOfExperience:1'] }],
  ])('accepts %s while on', (_name, include, exclude) => {
    expect(linkedInTargetingRefusal(withTargeting(include, exclude), true, [], true)).toBeNull();
  });

  it.each([
    ['an age range LinkedIn does not have', [{ ageRanges: ['urn:li:ageRange:(18,30)'] }], undefined, 'not a LinkedIn ageRanges value'],
    [
      'three years values',
      [{ yearsOfExperienceRanges: ['urn:li:yearsOfExperience:1', 'urn:li:yearsOfExperience:2', 'urn:li:yearsOfExperience:3'] }],
      undefined,
      'at most 2 values',
    ],
    ['years past 12', [{ yearsOfExperienceRanges: ['urn:li:yearsOfExperience:13'] }], undefined, 'not a LinkedIn yearsOfExperienceRanges value'],
    ['a gender excluded', [{ skills: ['urn:li:skill:1'] }], { genders: ['urn:li:gender:MALE'] }, 'only as included targeting'],
  ])('refuses %s while on', (_name, include, exclude, message) => {
    expect(linkedInTargetingRefusal(withTargeting(include, exclude), true, [], true)?.message).toContain(message);
  });

  it('refuses them as unknown facets while off, and does not offer them', () => {
    const refusal = linkedInTargetingRefusal(withTargeting([{ genders: ['urn:li:gender:MALE'] }]), true, []);
    expect(refusal?.message).toContain('does not take here');
    expect(refusal?.message).not.toContain('genders');
  });
});

describe('the targeting editor with the extra facets', () => {
  it('offers them only when on, and never age or gender under exclude', () => {
    expect(linkedInTargetingFacetsToAdd('include', {}).map((facet) => facet.key)).not.toContain('genders');
    expect(linkedInTargetingFacetsToAdd('include', {}, true).map((facet) => facet.key)).toEqual(
      expect.arrayContaining(['ageRanges', 'genders', 'yearsOfExperienceRanges'])
    );
    const excluded = linkedInTargetingFacetsToAdd('exclude', {}, true).map((facet) => facet.key);
    expect(excluded).toContain('yearsOfExperienceRanges');
    expect(excluded).not.toContain('ageRanges');
    expect(excluded).not.toContain('genders');
  });

  it('stops offering years of experience at two values', () => {
    const [first, second, third] = linkedInTargetingStaticChoices('yearsOfExperienceRanges', {});
    let picks = linkedInTargetingPicksWith({}, 'yearsOfExperienceRanges', first);
    picks = linkedInTargetingPicksWith(picks, 'yearsOfExperienceRanges', second);
    expect(linkedInTargetingPicksWith(picks, 'yearsOfExperienceRanges', third)).toBe(picks);
    expect(linkedInTargetingFacetsToAdd('include', picks, true).map((facet) => facet.key)).not.toContain('yearsOfExperienceRanges');
  });

  it('names the non-discrimination notice for the extra facets only', () => {
    expect(linkedInTargetingExtraFacetNotice('genders')).toContain('may not be used to discriminate');
    expect(linkedInTargetingExtraFacetNotice('yearsOfExperienceRanges')).not.toBeNull();
    expect(linkedInTargetingExtraFacetNotice('skills')).toBeNull();
    expect(linkedInTargetingExtraFacetNotice(null)).toBeNull();
  });

  it('sends years of experience lowest first, whatever the pick order', () => {
    const draft = {
      ...emptyLinkedInTargetingDraft(),
      clauses: [
        {
          yearsOfExperienceRanges: [
            { urn: 'urn:li:yearsOfExperience:10', name: '10 years' },
            { urn: 'urn:li:yearsOfExperience:3', name: '3 years' },
          ],
        },
      ],
    };
    expect(linkedInTargetingForCreate(draft)?.include[0]['yearsOfExperienceRanges']).toEqual(['urn:li:yearsOfExperience:3', 'urn:li:yearsOfExperience:10']);
  });

  it('holds a draft naming one while off, sends it while on, and keeps it through storage', () => {
    const draft = { ...emptyLinkedInTargetingDraft(), clauses: [{ ageRanges: [{ urn: 'urn:li:ageRange:(25,34)', name: '25–34' }] }] };
    expect(linkedInTargetingDraftRefusal(draft)).not.toBeNull();
    expect(linkedInTargetingDraftRefusal(draft, true)).toBeNull();
    expect(linkedInTargetingDraftFromStored(JSON.parse(JSON.stringify(draft)))?.clauses[0]).toEqual(draft.clauses[0]);
  });
});
