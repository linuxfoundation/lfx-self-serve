// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS,
  GOOGLE_BRIEF_CALLOUT_COUNT,
  GOOGLE_BRIEF_SNIPPET_COUNT,
  MAX_GOOGLE_CREATIVE_NESTED_LIST_ENTRIES,
} from '../constants/campaign.constants';
import {
  carriesBriefExtensionEdits,
  googleBriefFillSitelinkCandidates,
  googleStructuredSnippetFromInput,
  isOffGoalSitelinkUrl,
  restoreGoogleStructuredSnippets,
  sameGoogleStructuredSnippets,
  shapeGoogleCallouts,
  shapeGoogleStructuredSnippets,
} from './campaign-google-extensions.utils';

describe('isOffGoalSitelinkUrl (B7)', () => {
  it.each([
    ['https://events.example/kubecon/sponsor/', true],
    ['https://events.example/kubecon/sponsors', true],
    ['https://events.example/kubecon/sponsorship-opportunities/', true],
    ['https://events.example/kubecon/sponsorships/', true],
    ['https://events.example/kubecon/call_for_papers/', true],
    ['https://events.example/kubecon/program/cfp/', true],
    ['https://events.example/kubecon/call-for-proposals/', true],
    ['https://events.example/kubecon/submit-a-talk', true],
    ['https://events.example/kubecon/volunteer/', true],
    ['https://events.example/kubecon/attend/scholarships-travel-funding/', true],
    ['https://events.example/kubecon/attend/scholarship/', true],
    ['https://events.example/kubecon/attend/financial-aid/', true],
    ['https://events.example/kubecon/attend/travel-funding/', true],
    ['https://events.example/kubecon/program/schedule/', false],
    ['https://events.example/kubecon/attend/venue-travel/', false],
    ['https://events.example/kubecon/program/keynote-speakers/', false],
    ['https://events.example/kubecon/?ref=sponsor', false],
    ['https://events.example/kubecon/sponsor%ZZ', true],
    ['https://events.example/kubecon/sponsoring/', true],
    ['https://events.example/kubecon/program/talk-submission/', true],
    ['https://events.example/kubecon/program/talk_submissions/', true],
    ['https://events.example/kubecon/#sponsor', true],
    ['https://events.example/kubecon/#cfp', true],
    ['https://events.example/kubecon/#schedule', false],
    ['https://events.example/kubecon/attend/sponsor-hosted-co-located-events/', false],
    ['not a url', false],
  ])('%s → %s', (url, expected) => {
    expect(isOffGoalSitelinkUrl(url)).toBe(expected);
  });
});

describe('shapeGoogleCallouts (C3)', () => {
  const candidates = [
    'Free Workshops',
    'Hands-On Labs',
    'Expert-Led Talks',
    'Network With Peers',
    'Keynotes Daily',
    'Meet Maintainers',
    'Career Fair',
    'Recorded Sessions',
  ];

  it(`keeps up to ${GOOGLE_BRIEF_CALLOUT_COUNT} of the candidates`, () => {
    expect(shapeGoogleCallouts(candidates)).toEqual(candidates.slice(0, GOOGLE_BRIEF_CALLOUT_COUNT));
  });

  it('fills the list past over-long, blank and repeated candidates', () => {
    const raw = ['Free Workshops', 'A callout far longer than twenty-five runes', '  ', 'free workshops', 42, ...candidates.slice(1)];
    expect(shapeGoogleCallouts({ callouts: raw })).toEqual(candidates.slice(0, GOOGLE_BRIEF_CALLOUT_COUNT));
  });

  it('honours a larger cap and returns nothing for a non-list', () => {
    expect(shapeGoogleCallouts(candidates, 20)).toHaveLength(candidates.length);
    expect(shapeGoogleCallouts('Free Workshops')).toEqual([]);
  });
});

describe('googleStructuredSnippetFromInput (B9)', () => {
  const held = [{ header: 'Types', values: ['Keynotes', 'Workshops', 'Labs'] }];
  const full = Array.from({ length: GOOGLE_ADS_MAX_STRUCTURED_SNIPPETS }, (_, i) => ({ header: `H${i}`, values: ['a', 'b', 'c'] }));

  it.each([
    [
      'a valid snippet, trimmed and blank lines dropped',
      ' Courses ',
      ['CKA Prep', '', ' CKAD Prep ', 'KCNA Prep'],
      held,
      { header: 'Courses', values: ['CKA Prep', 'CKAD Prep', 'KCNA Prep'] },
    ],
    ['repeats kept once three distinct values remain', 'Courses', ['A', 'a', 'B', 'C'], held, { header: 'Courses', values: ['A', 'a', 'B', 'C'] }],
    ['a full list', 'Courses', ['A', 'B', 'C'], full, null],
    ['a blank header', '  ', ['A', 'B', 'C'], [], null],
    ['an over-long header', 'H'.repeat(26), ['A', 'B', 'C'], [], null],
    ['a header already held, in any case', 'types', ['A', 'B', 'C'], held, null],
    ['an over-long value, even a repeat', 'Courses', ['A', 'B', 'C', 'V'.repeat(26)], [], null],
    ['two distinct values', 'Courses', ['Go', 'go', 'Rust'], [], null],
    ['eleven distinct values', 'Courses', Array.from({ length: 11 }, (_, i) => `v${i}`), [], null],
  ])('%s', (_label, header, values, existing, expected) => {
    expect(googleStructuredSnippetFromInput(header, values, existing)).toEqual(expected);
  });
});

describe('shapeGoogleStructuredSnippets (B9)', () => {
  const types = { header: 'Types', values: ['Keynotes', 'Workshops', 'Lightning Talks'] };
  const courses = { header: 'Courses', values: ['CKA Prep', 'CKAD Prep', 'KCNA Prep'] };
  const amenities = { header: 'Amenities', values: ['Lunch Included', 'Wi-Fi', 'Lounge'] };

  it('keeps entries under the brief headers, in the wrapped or bare form', () => {
    expect(shapeGoogleStructuredSnippets({ structured_snippets: [types, courses] })).toEqual([types, courses]);
    expect(shapeGoogleStructuredSnippets([amenities])).toEqual([amenities]);
  });

  it("stores the header in Google's spelling and drops a header Google does not serve", () => {
    const raw = [
      { header: 'Speakers', values: ['A', 'B', 'C'] },
      { header: ' types ', values: types.values },
      { header: 'Topics', values: ['A', 'B', 'C'] },
    ];
    expect(shapeGoogleStructuredSnippets(raw)).toEqual([types]);
  });

  it('drops over-long, blank, repeated and non-string values, and caps the values at ten', () => {
    const values = ['Keynotes', 'A value far longer than twenty-five runes', ' ', 'keynotes', 7, ...Array.from({ length: 12 }, (_, i) => `Track ${i}`)];
    const [snippet] = shapeGoogleStructuredSnippets([{ header: 'Types', values }]);
    expect(snippet.values).toEqual(['Keynotes', ...Array.from({ length: 9 }, (_, i) => `Track ${i}`)]);
  });

  it('drops an entry left with fewer than three values, a repeated header and anything malformed', () => {
    const raw = [
      { header: 'Types', values: ['Keynotes', 'keynotes', 'A value far longer than twenty-five runes', 'Labs'] },
      courses,
      { ...courses },
      'Types',
      null,
      { header: 'Amenities' },
    ];
    expect(shapeGoogleStructuredSnippets(raw)).toEqual([courses]);
  });

  it(`stops at ${GOOGLE_BRIEF_SNIPPET_COUNT} and returns nothing for a non-list`, () => {
    expect(shapeGoogleStructuredSnippets([types, courses, amenities], 2)).toEqual([types, courses]);
    expect(shapeGoogleStructuredSnippets({ callouts: [types] })).toEqual([]);
    expect(shapeGoogleStructuredSnippets('Types')).toEqual([]);
  });
});

describe('restoreGoogleStructuredSnippets (B9)', () => {
  it('reads absent as undefined and an emptied list as []', () => {
    expect(restoreGoogleStructuredSnippets(undefined)).toBeUndefined();
    expect(restoreGoogleStructuredSnippets(null)).toBeUndefined();
    expect(restoreGoogleStructuredSnippets([])).toEqual([]);
  });

  it("keeps the operator's own headers and drops only the entries the editor would refuse", () => {
    const stored = [
      { header: 'Styles', values: ['Hybrid', 'In Person', 'Virtual'] },
      { header: 'styles', values: ['A', 'B', 'C'] },
      { header: 'Brands', values: ['A', 'a'] },
      { header: 'Models', values: ['A', 'B', 'C', 4] },
      { header: 'Shows', values: Array.from({ length: MAX_GOOGLE_CREATIVE_NESTED_LIST_ENTRIES + 1 }, (_, i) => ['A', 'B', 'C'][i % 3]) },
      'Types',
    ];
    expect(restoreGoogleStructuredSnippets(stored)).toEqual([
      { header: 'Styles', values: ['Hybrid', 'In Person', 'Virtual'] },
      { header: 'Models', values: ['A', 'B', 'C'] },
    ]);
  });
});

describe('sameGoogleStructuredSnippets (B9)', () => {
  const list = [{ header: 'Types', values: ['Keynotes', 'Workshops', 'Labs'] }];
  it.each([
    ['both absent', undefined, undefined, true],
    ['absent and empty', undefined, [], false],
    ['equal lists', list, [{ header: 'Types', values: ['Keynotes', 'Workshops', 'Labs'] }], true],
    ['a changed header', list, [{ header: 'Courses', values: ['Keynotes', 'Workshops', 'Labs'] }], false],
    ['reordered values', list, [{ header: 'Types', values: ['Workshops', 'Keynotes', 'Labs'] }], false],
    ['an added value', list, [{ header: 'Types', values: ['Keynotes', 'Workshops', 'Labs', 'Demos'] }], false],
  ])('%s', (_label, a, b, expected) => {
    expect(sameGoogleStructuredSnippets(a, b)).toBe(expected);
  });
});

describe('carriesBriefExtensionEdits (B9)', () => {
  const same = (a: string[] | undefined, b: string[] | undefined) => JSON.stringify(a) === JSON.stringify(b);
  it.each([
    ['an unchanged baseline', ['Gen'], ['Gen'], ['Edited'], true],
    ['absent on both sides, hand-typed entries', undefined, undefined, ['Typed'], true],
    ['an emptied list over a list the brief holds', ['Gen'], ['Gen'], [], true],
    ['a regenerated list', ['New'], ['Gen'], ['Edited'], false],
    ['a brief that lost its list', undefined, ['Gen'], ['Edited'], false],
    ['an empty draft for a brief that never had a list', undefined, undefined, [], false],
    ['no draft list', ['Gen'], ['Gen'], undefined, false],
  ])('%s', (_label, brief, generated, draft, expected) => {
    expect(carriesBriefExtensionEdits(brief, generated, draft, same)).toBe(expected);
  });
});

describe('googleBriefFillSitelinkCandidates (#6835, B7)', () => {
  const EVENT = 'https://events.example.com/kubecon-eu/';
  const at = (path: string): string => `${EVENT}${path}`;

  it('fills from the event page’s own links to the standard attendee pages, in the table’s order', () => {
    const hrefs = [
      at('attend/visa-request/'),
      at('attend/convince-your-boss/'),
      at('program/schedule-at-a-glance/'),
      at('attend/scholarships-travel-funding/'),
      at('co-located-events/about-co-located-events/'),
      at('register/'),
      at('sponsor/'),
    ];
    expect(googleBriefFillSitelinkCandidates(hrefs, EVENT)).toEqual([
      { text: 'View the Schedule', finalUrl: at('program/schedule-at-a-glance/') },
      { text: 'Co-located Events', finalUrl: at('co-located-events/about-co-located-events/') },
      { text: 'Convince Your Boss', finalUrl: at('attend/convince-your-boss/') },
      { text: 'Visa Letters', finalUrl: at('attend/visa-request/') },
    ]);
  });

  it.each([
    ['another event on the same host', 'https://events.example.com/kubecon-na/program/schedule/'],
    ['another host', 'https://other.example.com/kubecon-eu/program/schedule/'],
    ['one session of the schedule (a query)', at('program/schedule/?id=42')],
    ['a section of a page (a fragment)', at('program/schedule/#day-2')],
    ['a page not in the table', at('attend/code-of-conduct/')],
    ['a link that does not parse', 'not a url'],
  ])('leaves out %s', (_label, href) => {
    expect(googleBriefFillSitelinkCandidates([href], EVENT)).toEqual([]);
  });

  it('scopes to the event page’s path with or without its trailing slash, and offers nothing for a page that does not parse', () => {
    const schedule = at('program/schedule/');
    expect(googleBriefFillSitelinkCandidates([schedule], 'https://events.example.com/kubecon-eu')).toEqual([{ text: 'View the Schedule', finalUrl: schedule }]);
    expect(googleBriefFillSitelinkCandidates([schedule], 'not a url')).toEqual([]);
  });
});
