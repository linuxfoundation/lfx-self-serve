// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { GoogleAdsUserListOption } from '../interfaces/campaign.interface';
import {
  displayPickerChoicesAfterGroupRemoved,
  googleAdsCanonicalPositiveId,
  googleAudienceListsHeldLabel,
  googleCampaignAudienceSegmentFault,
  googleCampaignAudienceSegmentsRefusal,
  googleUnpickedUserLists,
  googleUserListLabel,
  googleUserListsOfType,
  googleUserListTypeFilterInEffect,
  googleUserListTypeFilterOptions,
  googleUserListTypeFilterView,
  googleUserListTypeGroup,
  googleSearchExcludedUserListsRefusal,
} from './campaign-google-user-lists.utils';

const list = (overrides: Partial<GoogleAdsUserListOption> = {}): GoogleAdsUserListOption => ({
  resourceName: 'customers/8666746580/userLists/1',
  id: '1',
  name: 'KubeCon NA 2025 registrants',
  type: 'CRM_BASED',
  eligibleForSearch: true,
  ...overrides,
});

describe('googleUserListLabel', () => {
  it('names the list and its type in words', () => {
    expect(googleUserListLabel(list())).toBe('KubeCon NA 2025 registrants · Customer list');
  });

  it('warns when Google reports the list cannot serve on Search', () => {
    expect(googleUserListLabel(list({ type: 'RULE_BASED', eligibleForSearch: false }))).toBe(
      'KubeCon NA 2025 registrants · Website visitors · not eligible for Search'
    );
  });

  it('shows a type it does not know in sentence case', () => {
    expect(googleUserListLabel(list({ type: 'EXTERNAL_REMARKETING' }))).toBe('KubeCon NA 2025 registrants · External remarketing');
  });

  it('adds no warning when Google reported no eligibility, and no type when there is none', () => {
    expect(googleUserListLabel(list({ type: '', eligibleForSearch: null }))).toBe('KubeCon NA 2025 registrants');
  });
});

describe('googleUnpickedUserLists', () => {
  it('drops the lists already picked, keeping list order', () => {
    const lists = [
      list(),
      list({ resourceName: 'customers/8666746580/userLists/2', id: '2', name: 'B' }),
      list({ resourceName: 'customers/8666746580/userLists/3', id: '3', name: 'C' }),
    ];
    expect(googleUnpickedUserLists(lists, ['customers/8666746580/userLists/2']).map((l) => l.id)).toEqual(['1', '3']);
  });

  it('offers every list when nothing is picked', () => {
    expect(googleUnpickedUserLists([list()], [])).toHaveLength(1);
  });
});

/** The audience segment picker's type filter (#6558): a view choice that narrows the rows offered, never the request. */
describe('googleUserListTypeGroup', () => {
  it.each([
    ['CRM_BASED', 'crm'],
    ['RULE_BASED', 'rule'],
    ['BASIC', 'rule'],
    ['LOGICAL', 'combined'],
    ['SIMILAR', 'other'],
    ['EXTERNAL_REMARKETING', 'other'],
    ['LOOKALIKE', 'other'],
    ['UNKNOWN', 'other'],
    ['', 'other'],
  ])('puts %s in %s', (type, group) => {
    expect(googleUserListTypeGroup(type)).toBe(group);
  });
});

describe('googleUserListTypeFilterOptions', () => {
  it.each([
    ['no lists', [], []],
    ['lists of one group', ['CRM_BASED', 'CRM_BASED'], []],
    ['two types of one group', ['RULE_BASED', 'BASIC'], []],
    ['two groups, in group order', ['RULE_BASED', 'CRM_BASED'], ['all', 'crm', 'rule']],
    ['every group', ['UNKNOWN', 'LOGICAL', 'RULE_BASED', 'CRM_BASED'], ['all', 'crm', 'rule', 'combined', 'other']],
  ])('offers %s', (_label, types, values) => {
    const options = googleUserListTypeFilterOptions(types.map((type, i) => list({ id: String(i), type })));
    expect(options.map((option) => option.value)).toEqual(values);
  });

  it('labels each row in words', () => {
    expect(googleUserListTypeFilterOptions([list(), list({ type: 'RULE_BASED' })]).map((option) => option.label)).toEqual([
      'All types',
      'Customer lists (CRM, HubSpot)',
      'Website and app visitors',
    ]);
  });
});

describe('googleUserListTypeFilterInEffect', () => {
  const options = googleUserListTypeFilterOptions([list(), list({ type: 'RULE_BASED' })]);

  it.each([
    ['an offered group', 'crm', options, 'crm'],
    ['all', 'all', options, 'all'],
    ['a group the lists no longer hold', 'combined', options, 'all'],
    ['any group once the filter is hidden', 'crm', [], 'all'],
  ] as const)('keeps %s, or falls back to all', (_label, chosen, offered, expected) => {
    expect(googleUserListTypeFilterInEffect(chosen, offered)).toBe(expected);
  });
});

describe('googleUserListsOfType', () => {
  const lists = [list({ id: 'a' }), list({ id: 'b', type: 'RULE_BASED' }), list({ id: 'c', type: 'SIMILAR' }), list({ id: 'd' })];

  it.each([
    ['all', ['a', 'b', 'c', 'd']],
    ['crm', ['a', 'd']],
    ['rule', ['b']],
    ['other', ['c']],
    ['combined', []],
  ] as const)('keeps the %s lists in list order', (filter, ids) => {
    expect(googleUserListsOfType(lists, filter).map((l) => l.id)).toEqual(ids);
  });
});

/** The Display user list pickers' filter (#6591): each picker's options, choice in effect and rows in one view. */
describe('googleUserListTypeFilterView', () => {
  const lists = [list({ id: 'a' }), list({ id: 'b', type: 'RULE_BASED' }), list({ id: 'c' })];

  it.each([
    ['all', 'all', ['a', 'b', 'c']],
    ['crm', 'crm', ['a', 'c']],
    ['a group the lists do not hold', 'combined', ['a', 'b', 'c']],
  ] as const)('narrows to %s', (_label, chosen, ids) => {
    const view = googleUserListTypeFilterView(lists, chosen);
    expect(view.options.map((option) => option.value)).toEqual(['all', 'crm', 'rule']);
    expect(view.lists.map((l) => l.id)).toEqual(ids);
  });

  it('offers no filter and keeps every row for entries with no list type, such as custom audiences', () => {
    const entries = [{ resourceName: 'x', type: undefined }, { resourceName: 'y' }];
    expect(googleUserListTypeFilterView(entries, 'crm')).toEqual({ options: [], inEffect: 'all', lists: entries });
  });

  it('puts an entry with no list type under other beside typed lists', () => {
    const view = googleUserListTypeFilterView([list({ id: 'a' }), { ...list({ id: 'z' }), type: undefined }], 'other');
    expect(view.options.map((option) => option.value)).toEqual(['all', 'crm', 'other']);
    expect(view.lists.map((l) => l.id)).toEqual(['z']);
  });
});

/**
 * One test per branch of upstream's `validateCampaignAudienceSegments` per-entry checks
 * (`search_campaign_audiences.go:88-104` at v1.0.33), the account match excepted, plus the accept-cases.
 */
describe('googleCampaignAudienceSegmentFault', () => {
  it('accepts a canonical user list', () => {
    expect(googleCampaignAudienceSegmentFault('customers/8666746580/userLists/111')).toBeNull();
  });

  it('refuses a blank entry', () => {
    expect(googleCampaignAudienceSegmentFault('')).toBe('blank');
  });

  it.each([
    ['a bare id', '111'],
    ['a customer id with dashes', 'customers/866-674-6580/userLists/111'],
    ['a trailing segment', 'customers/1/userLists/111/x'],
    ['a non-numeric list id', 'customers/1/userLists/abc'],
    ['another prefix', 'accounts/1/userLists/111'],
    ['a signed id', 'customers/1/userLists/+111'],
  ])('refuses %s as not a resource name', (_label, value) => {
    expect(googleCampaignAudienceSegmentFault(value)).toBe('shape');
  });

  it.each([
    ['a custom audience', 'customers/1/customAudiences/2'],
    ['an Audience', 'customers/1/audiences/2'],
  ])('refuses %s as not a user list', (_label, value) => {
    expect(googleCampaignAudienceSegmentFault(value)).toBe('notUserList');
  });

  it.each([
    ['a leading zero', 'customers/1/userLists/0111'],
    ['zero', 'customers/1/userLists/0'],
    ['an id past int64', 'customers/1/userLists/9223372036854775808'],
  ])('refuses %s as a non-canonical id', (_label, value) => {
    expect(googleCampaignAudienceSegmentFault(value)).toBe('id');
  });
});

describe('googleAdsCanonicalPositiveId', () => {
  it('accepts the largest int64 and refuses one more, as ParseInt does', () => {
    expect(googleAdsCanonicalPositiveId('9223372036854775807')).toBe(true);
    expect(googleAdsCanonicalPositiveId('9223372036854775808')).toBe(false);
    expect(googleAdsCanonicalPositiveId('10000000000000000000')).toBe(false);
  });
});

/** The list-level branches (`search_campaign_audiences.go:82-112`), in upstream's order. */
describe('googleCampaignAudienceSegmentsRefusal', () => {
  const lists = (n: number): string[] => Array.from({ length: n }, (_, i) => `customers/1/userLists/${i + 1}`);

  it('accepts an empty list and 20 distinct lists', () => {
    expect(googleCampaignAudienceSegmentsRefusal([])).toBeNull();
    expect(googleCampaignAudienceSegmentsRefusal(lists(20))).toBeNull();
  });

  it('accepts 80 raw entries that collapse to 20 lists, because the cap is on the distinct lists', () => {
    const twenty = lists(20);
    expect(googleCampaignAudienceSegmentsRefusal([...twenty, ...twenty, ...twenty, ...twenty])).toBeNull();
  });

  it('refuses more than 80 raw entries before judging any entry', () => {
    expect(googleCampaignAudienceSegmentsRefusal([...Array.from({ length: 81 }, () => 'customers/1/userLists/1'), ''])).toEqual({
      rule: 'entries',
      count: 82,
    });
  });

  it('refuses the first bad entry, by position', () => {
    expect(googleCampaignAudienceSegmentsRefusal(['customers/1/userLists/1', 'customers/1/customAudiences/2', ''])).toEqual({
      rule: 'entry',
      position: 2,
      fault: 'notUserList',
    });
  });

  it('refuses 21 distinct lists', () => {
    expect(googleCampaignAudienceSegmentsRefusal(lists(21))).toEqual({ rule: 'lists', count: 21 });
  });

  it('judges the entries before the distinct cap', () => {
    expect(googleCampaignAudienceSegmentsRefusal([...lists(21), 'nope'])).toEqual({ rule: 'entry', position: 22, fault: 'shape' });
  });
});

describe('displayPickerChoicesAfterGroupRemoved', () => {
  const choices = {
    'single-audienceSegments': 'rule',
    excluded: 'crm',
    '0-audienceSegments': 'crm',
    '1-audienceSegments': 'visitors',
    '2-userInterests': 'rule',
  };
  it.each<[string, number, Record<string, string>]>([
    [
      'removing the first moves the later groups down',
      0,
      { 'single-audienceSegments': 'rule', excluded: 'crm', '0-audienceSegments': 'visitors', '1-userInterests': 'rule' },
    ],
    [
      'removing a middle group keeps the earlier one',
      1,
      { 'single-audienceSegments': 'rule', excluded: 'crm', '0-audienceSegments': 'crm', '1-userInterests': 'rule' },
    ],
    [
      'removing the last drops only its keys',
      2,
      { 'single-audienceSegments': 'rule', excluded: 'crm', '0-audienceSegments': 'crm', '1-audienceSegments': 'visitors' },
    ],
  ])('%s', (_name, removed, want) => {
    expect(displayPickerChoicesAfterGroupRemoved(choices, removed)).toEqual(want);
  });
});

describe('googleSearchExcludedUserListsRefusal (#7134)', () => {
  const list = 'customers/1234567890/userLists/42';
  it.each([
    ['a valid list', [list], [], null],
    ['a list padded with spaces', [` ${list} `], [], null],
    ['nothing', [], [list], null],
    ['not a list', 'x', [], 'Google Ads excluded user lists must be a list of user list resource names.'],
    ['a non-string entry', [42], [], 'Google Ads excluded user lists must be a list of user list resource names.'],
    ['a custom audience', ['customers/1234567890/customAudiences/7'], [], /^Excluded user list 1 is not a user list/],
    ['a leading-zero id', [list, 'customers/1234567890/userLists/042'], [], /^Excluded user list 2 is not a user list/],
    ['a list the campaign observes', [list], [` ${list}`], /^Excluded user list 1 is also an audience segment/],
    ['20 lists', Array.from({ length: 20 }, (_, i) => `customers/1234567890/userLists/${i + 1}`), [], null],
    [
      '21 lists',
      Array.from({ length: 21 }, (_, i) => `customers/1234567890/userLists/${i + 1}`),
      [],
      'Google Ads takes at most 20 excluded user lists; 21 were sent.',
    ],
  ] as const)('%s', (_label, raw, observed, expected) => {
    const refusal = googleSearchExcludedUserListsRefusal(raw, observed);
    if (expected === null || typeof expected === 'string') expect(refusal).toBe(expected);
    else expect(refusal).toMatch(expected);
  });
});

describe('googleAudienceListsHeldLabel (#7134)', () => {
  it.each([
    [0, 0, ''],
    [1, 0, '1 audience segment'],
    [2, 0, '2 audience segments'],
    [0, 1, '1 excluded user list'],
    [3, 2, '3 audience segments and 2 excluded user lists'],
  ])('%i observed and %i excluded', (observed, excluded, expected) => {
    expect(googleAudienceListsHeldLabel(observed, excluded)).toBe(expected);
  });
});
