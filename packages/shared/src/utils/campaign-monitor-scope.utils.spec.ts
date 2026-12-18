// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { MONITOR_NO_ENABLED_CAMPAIGNS_NOTE } from '../constants/campaign.constants';
import {
  campaignMonitorActionItemManagedElsewhere,
  campaignMonitorEmptyListNote,
  campaignMonitorGoogleAccountNote,
  campaignMonitorManagedElsewhere,
  campaignMonitorProvenance,
  campaignMonitorScope,
  campaignMonitorSystemAccountNote,
  googleMonitorReadsOwnConnection,
  hasAccountDelivery,
  monitorAccountPickerOptions,
  monitorAccountPickerSelection,
  withAccountWideSystemAccountRead,
  withRecordedProjects,
} from './campaign-monitor-scope.utils';

describe('campaignMonitorScope', () => {
  // No role argument: every campaign manager may read the account-wide view (#7076).
  it.each([
    [true, true, 'account'],
    [true, false, undefined],
    [false, true, undefined],
  ] as const)('flag %s, opted in %s -> %s', (flagOn, requested, want) => {
    expect(campaignMonitorScope(flagOn, requested)).toBe(want);
  });
});

describe('monitorAccountPickerOptions', () => {
  const own = { key: '111', label: 'Own' };
  it.each([
    {
      name: 'own account first, then the listed ones once each',
      own,
      listed: [
        { key: '222', label: 'B' },
        { key: '111', label: 'dup' },
      ],
      withDefault: false,
      want: ['111:Own', '222:B'],
    },
    {
      name: 'blank ids dropped, blank labels show the id',
      own: null,
      listed: [
        { key: ' ', label: 'x' },
        { key: '333', label: ' ' },
      ],
      withDefault: false,
      want: ['333:333'],
    },
    { name: 'a default entry first when asked', own: null, listed: [{ key: '222', label: 'B' }], withDefault: true, want: [':Default account', '222:B'] },
    { name: 'no list read yet', own, listed: null, withDefault: false, want: ['111:Own'] },
  ])('$name', ({ own: o, listed, withDefault, want }) => {
    expect(monitorAccountPickerOptions(o, listed, withDefault).map((a) => `${a.key}:${a.label}`)).toEqual(want);
  });
});

describe('monitorAccountPickerSelection', () => {
  const options = [
    { key: '', label: 'Default account' },
    { key: '222', label: 'B' },
  ];
  it.each([
    ['keeps an offered selection', '222', '222'],
    ['falls back to the first entry', '999', ''],
  ])('%s', (_name, current, want) => {
    expect(monitorAccountPickerSelection(options, current)).toBe(want);
  });
  it('is empty with nothing offered', () => {
    expect(monitorAccountPickerSelection([], '222')).toBe('');
  });
});

describe('campaignMonitorActionItemManagedElsewhere', () => {
  const rows = [
    { name: 'kc-search', recordedProjectId: 'cncf' },
    { name: 'outside', recordedProjectId: null },
    { name: 'mine', recordedProjectId: 'tlf' },
    { name: 'split', recordedProjectId: 'cncf' },
    { name: 'split', recordedProjectId: null },
  ];
  it.each([
    ['managed under another project', ['kc-search'], 'cncf'],
    ['created outside LFX keeps its item', ['outside'], null],
    ['this project keeps its item', ['mine'], null],
    ['rows of that name disagree', ['split'], null],
    ['several names, one other project', ['kc-search', 'split'], null],
    ['no row of that name', ['gone'], null],
  ])('%s', (_name, campaignNames, want) => {
    expect(campaignMonitorActionItemManagedElsewhere(campaignNames, rows, 'tlf')).toBe(want);
  });
});

describe('withRecordedProjects', () => {
  const payload = {
    campaigns: [
      { platform_campaign_id: 'a', recorded_project_id: 'cncf' },
      { platform_campaign_id: 'b' },
      { platform_campaign_id: 'c', recorded_project_id: ' ' },
    ],
  };

  it('labels each row by campaign id: the recording project, or null when none records it', () => {
    const got = withRecordedProjects<
      { campaignId: string; recordedProjectId?: string | null },
      { campaigns: { campaignId: string; recordedProjectId?: string | null }[] }
    >({ campaigns: [{ campaignId: 'b' }, { campaignId: 'a' }, { campaignId: 'c' }, { campaignId: 'z' }] }, payload);
    expect(got.campaigns.map((c) => c.recordedProjectId)).toEqual([null, 'cncf', null, null]);
  });
});

describe('campaignMonitorProvenance', () => {
  it.each([
    [undefined, null],
    [null, 'Created outside LFX'],
    ['cncf', 'LFX: cncf'],
  ] as const)('%s -> %s', (recorded, want) => {
    expect(campaignMonitorProvenance(recorded)).toBe(want);
  });
});

describe('campaignMonitorManagedElsewhere', () => {
  it.each([
    [undefined, 'tlf', null],
    [null, 'tlf', null],
    ['tlf', 'tlf', null],
    ['cncf', 'tlf', 'cncf'],
  ] as const)('recorded %s, selected %s -> %s', (recorded, selected, want) => {
    expect(campaignMonitorManagedElsewhere(recorded, selected)).toBe(want);
  });
});

describe('withAccountWideSystemAccountRead', () => {
  it('marks a system-account read account-wide and replaces its project-only empty state', () => {
    expect(withAccountWideSystemAccountRead({ systemAccountRead: { accountId: '1', emptyMessage: 'No campaigns for this project' } })).toEqual({
      systemAccountRead: { accountId: '1', emptyMessage: 'No active campaigns found on this account.', accountWide: true },
    });
  });

  it('leaves a response without one alone', () => {
    const response: { campaigns: string[]; systemAccountRead?: { accountId: string | null; emptyMessage: string } } = { campaigns: [] };
    expect(withAccountWideSystemAccountRead(response)).toBe(response);
  });
});

describe('campaignMonitorSystemAccountNote', () => {
  it.each([
    [undefined, null],
    [{ accountId: null, emptyMessage: '' }, null],
    [
      { accountId: '512', emptyMessage: '' },
      'Read from LinkedIn account 512 through the LF system account. This project has no LinkedIn account bound of its own, so only the campaigns created for it are shown.',
    ],
    [
      { accountId: '512', emptyMessage: '', accountWide: true },
      'Read from LinkedIn account 512 through the LF system account. Every campaign on the account is shown, tagged with the project that created it or as created outside LFX.',
    ],
  ])('%j -> %s', (read, want) => {
    expect(campaignMonitorSystemAccountNote('LinkedIn', read)).toBe(want);
  });
});

describe('campaignMonitorGoogleAccountNote', () => {
  it.each([
    ['connection', '1', false, null],
    ['recorded_campaigns', undefined, false, null],
    [
      'recorded_campaigns',
      '1',
      false,
      "Read from Google Ads account 1, the account this project's campaigns were created under. This project has no Google Ads account bound of its own.",
    ],
    [
      'recorded_campaigns',
      '1',
      true,
      "Read from Google Ads account 1, the account this project's campaigns were created under, shown account-wide. This project has no Google Ads account bound of its own.",
    ],
    [
      'shared_account',
      '1',
      true,
      'Read from Google Ads account 1, the LF shared account, shown account-wide. This project has no Google Ads account bound of its own.',
    ],
  ] as const)('%s, %s, account-wide %s -> %s', (origin, accountId, accountWide, want) => {
    expect(campaignMonitorGoogleAccountNote(origin, accountId, accountWide)).toBe(want);
  });
});

// An account-wide read lists only enabled campaigns while its totals cover every campaign that ran (#7189).
describe('hasAccountDelivery', () => {
  const none = { spend: 0, impressions: 0, clicks: 0 };
  it.each([
    ['no totals', null, false],
    ['missing totals', undefined, false],
    ['all zero', none, false],
    ['spend only', { ...none, spend: 969.81 }, true],
    ['impressions only', { ...none, impressions: 39806 }, true],
    ['clicks only', { ...none, clicks: 142 }, true],
  ] as const)('%s -> %s', (_name, totals, want) => {
    expect(hasAccountDelivery(totals)).toBe(want);
  });
});

describe('campaignMonitorEmptyListNote', () => {
  const delivered = { spend: 969.81, impressions: 39806, clicks: 142 };
  it.each([
    ['no campaigns, totals show delivery: the note', 0, delivered, MONITOR_NO_ENABLED_CAMPAIGNS_NOTE],
    ['no campaigns, zero totals: the empty state', 0, { spend: 0, impressions: 0, clicks: 0 }, null],
    ['no campaigns, no totals: the empty state', 0, null, null],
    ['campaigns listed: the table', 2, delivered, null],
  ] as const)('%s', (_name, count, totals, want) => {
    expect(campaignMonitorEmptyListNote(count, totals)).toBe(want);
  });
});

describe('googleMonitorReadsOwnConnection (#7380)', () => {
  it.each([
    { read: '1234567890', own: '1234567890', expected: true },
    { read: '123-456-7890', own: '1234567890', expected: true },
    { read: '1234567890', own: '9876543210', expected: false },
    { read: '1234567890', own: undefined, expected: false },
    { read: undefined, own: '1234567890', expected: false },
    { read: '', own: '', expected: false },
  ])('read $read against own $own is $expected', ({ read, own, expected }) => {
    expect(googleMonitorReadsOwnConnection(read, own)).toBe(expected);
  });
});
