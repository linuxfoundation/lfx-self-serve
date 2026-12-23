// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { ORG_CONTRIBUTIONS_ROLL_UP_COUNT_DEFINITION } from '@lfx-one/shared/constants';
import type { OrgCommitFilters, OrgContributionCommitRow, OrgContributionRepoRow, OrgScopeFilter } from '@lfx-one/shared/interfaces';

import {
  decorateCommitFeedRow,
  decorateRepoRow,
  describeContributionsCaption,
  describeContributionsWindow,
  describeContributorsTooltip,
  describeRollUpScopeNote,
} from './org-contributions.util';

describe('describeRollUpScopeNote (#6368)', () => {
  const company = (name: string) => ({ accountId: `id-${name}`, name });

  it('is null when every company has an LFX Insights page', () => {
    expect(describeRollUpScopeNote([])).toBeNull();
    expect(describeRollUpScopeNote(undefined)).toBeNull();
  });

  it('names one, two or three companies', () => {
    expect(describeRollUpScopeNote([company('Acme')])).toBe('Acme has no LFX Insights page, so it counts all its related companies.');
    expect(describeRollUpScopeNote([company('Acme'), company('Beta')])).toBe(
      'Acme and Beta have no LFX Insights page, so they count all their related companies.'
    );
    expect(describeRollUpScopeNote([company('Acme'), company('Beta'), company('Gamma')])).toBe(
      'Acme, Beta and Gamma have no LFX Insights page, so they count all their related companies.'
    );
  });

  it('names none past three', () => {
    expect(describeRollUpScopeNote(['A', 'B', 'C', 'D'].map(company))).toBe('Companies with no LFX Insights page count all their related companies.');
  });
});

describe('describeContributionsCaption in a roll-up (#6368)', () => {
  const window = 'from Oct 21, 2025 to Oct 21, 2026 (UTC)';

  it('words the scope for each company, follows it with the note, and ends with the count definition under commits', () => {
    expect(
      describeContributionsCaption({ projectScope: 'all', commitScope: 'all', metric: 'commits', orgScope: 'insights' }, 'your companies', window, {
        family: true,
        scopeNote: 'Beta has no LFX Insights page, so it counts all its related companies.',
      })
    ).toBe(
      'Commits authored by contributors affiliated with your companies, on any branch (including pull-request commits not yet merged) in LF and non-LF projects, counted once each, from Oct 21, 2025 to Oct 21, 2026 (UTC). ' +
        "Only each company's LFX Insights page, in repositories LFX Insights counts. Beta has no LFX Insights page, so it counts all its related companies. Bots excluded. " +
        'A commit credited to more than one company is counted once in the totals. Repositories and projects count for each company.'
    );
  });

  it('has no count definition under code contributions, and the single-company scope wording for a picked company', () => {
    expect(
      describeContributionsCaption({ projectScope: 'all', commitScope: 'all', metric: 'code', orgScope: 'all' }, 'Beta', window, {
        family: false,
        scopeNote: null,
      })
    ).toBe(
      'Code contributions (commits, pull requests, reviews and comments) by contributors affiliated with Beta in LF and non-LF projects, from Oct 21, 2025 to Oct 21, 2026 (UTC). Every company related to this one, in every repository. Bots excluded.'
    );
  });

  it('has no count definition under commits when one company is picked', () => {
    expect(
      describeContributionsCaption({ projectScope: 'all', commitScope: 'all', metric: 'commits', orgScope: 'all' }, 'Beta', window, {
        family: false,
        scopeNote: null,
      })
    ).not.toContain(ORG_CONTRIBUTIONS_ROLL_UP_COUNT_DEFINITION);
  });
});

describe('row keys', () => {
  const organization = { accountId: '0014100000AcmeAAAA', name: 'Acme' };
  const repo: OrgContributionRepoRow = {
    repositoryId: 'https://github.com/acme/widgets',
    repositoryPath: 'acme/widgets',
    projectId: 'p-1',
    projectName: 'Widgets',
    projectSlug: 'widgets',
    projectLogoUrl: null,
    source: 'github',
    upstreamUrl: null,
    commits: 1,
    firstCommitTs: null,
    lastCommitTs: null,
  };
  const commit: OrgContributionCommitRow = {
    commitSha: 'abc123',
    contributorId: null,
    personKey: null,
    projectName: 'Widgets',
    committerName: 'Ada',
    committerAvatarUrl: null,
    committerTitle: null,
    username: null,
    source: 'git',
    committedTs: '2026-10-01T00:00:00Z',
    message: 'Fix',
    commitUrl: null,
  };

  it('keys a roll-up row by item and company, and carries the company', () => {
    expect(decorateRepoRow({ ...repo, organization })).toMatchObject({ rowKey: 'https://github.com/acme/widgets-0014100000AcmeAAAA', organization });
    expect(decorateCommitFeedRow({ ...commit, organization })).toMatchObject({ rowKey: 'abc123-0014100000AcmeAAAA', organization });
  });

  it('keys a single-organization row by its item alone, with no company', () => {
    expect(decorateRepoRow(repo).rowKey).toBe('https://github.com/acme/widgets');
    expect(decorateRepoRow(repo)).not.toHaveProperty('organization');
    expect(decorateCommitFeedRow(commit).rowKey).toBe('abc123');
  });
});

describe('describeContributionsWindow', () => {
  const now = new Date('2026-10-21T23:26:00.000Z');

  it.each([
    ['730d', 'from Oct 21, 2024 to Oct 21, 2026 (UTC)'],
    ['365d', 'from Oct 21, 2025 to Oct 21, 2026 (UTC)'],
    ['90d', 'from Jul 23, 2026 to Oct 21, 2026 (UTC)'],
    ['30d', 'from Sep 21, 2026 to Oct 21, 2026 (UTC)'],
    ['all', 'across all recorded history'],
  ] as const)('describes %s', (range, expected) => {
    expect(describeContributionsWindow(range, now)).toBe(expected);
  });

  // 365 days, not 12 months: across a leap day the window starts a day later than the same date last year,
  // matching `DATEADD(day, -365, ...)` in the BFF.
  it('counts 365 days back across a leap day, not twelve months', () => {
    expect(describeContributionsWindow('365d', new Date('2028-03-15T12:00:00.000Z'))).toBe('from Mar 16, 2027 to Mar 15, 2028 (UTC)');
  });
});

describe('describeContributionsCaption', () => {
  const window = 'from Oct 21, 2025 to Oct 21, 2026 (UTC)';
  // Every caption here is for commits on any branch in LF projects unless the case overrides it.
  const caption = (filters: Partial<OrgCommitFilters & { orgScope: OrgScopeFilter }>) =>
    describeContributionsCaption({ projectScope: 'lf', commitScope: 'all', metric: 'commits', orgScope: 'insights', ...filters }, 'Acme', window);

  it('describes commits on any branch in LF projects', () => {
    expect(caption({})).toBe(
      "Commits authored by contributors affiliated with Acme, on any branch (including pull-request commits not yet merged) in LF projects, counted once each, from Oct 21, 2025 to Oct 21, 2026 (UTC). Only the company's LFX Insights page, in repositories LFX Insights counts. Bots excluded."
    );
  });

  it('names LF and non-LF projects, the scope Insights counts', () => {
    expect(caption({ projectScope: 'all' })).toContain('not yet merged) in LF and non-LF projects, counted once each,');
  });

  it('describes only main branch commits in LF projects', () => {
    expect(caption({ commitScope: 'merged', projectScope: 'lf' })).toBe(
      "Commits authored by contributors affiliated with Acme, only commits on the main branch in LF projects, counted once each, from Oct 21, 2025 to Oct 21, 2026 (UTC). Only the company's LFX Insights page, in repositories LFX Insights counts. Bots excluded."
    );
  });

  it('describes commits outside LF projects', () => {
    expect(caption({ projectScope: 'non_lf' })).toContain('not yet merged) outside LF projects, counted once each,');
  });

  it.each([
    ['all', ' in LF and non-LF projects'],
    ['lf', ' in LF projects'],
    ['non_lf', ' outside LF projects'],
  ] as const)('describes code contributions with projectScope=%s, ignoring the commit scope', (projectScope, phrase) => {
    expect(caption({ metric: 'code', projectScope, commitScope: 'merged' })).toBe(
      `Code contributions (commits, pull requests, reviews and comments) by contributors affiliated with Acme${phrase}, from Oct 21, 2025 to Oct 21, 2026 (UTC). Only the company's LFX Insights page, in repositories LFX Insights counts. Bots excluded.`
    );
  });

  // lfx-self-serve-ops#1219 — the caption says which organizations' code the figures count.
  it('names every related organization under orgScope=all', () => {
    expect(caption({ orgScope: 'all' })).toContain('(UTC). Every company related to this one, in every repository. Bots excluded.');
  });
});

describe('describeContributorsTooltip', () => {
  it('says only maintainers are counted under the Maintainers filter (lfx-self-serve#7359)', () => {
    const text = describeContributorsTooltip('lf', 'Acme', 'across all recorded history', 'all', 'insights', 'only');
    expect(text).toContain('Only people who hold a maintainer role are counted.');
    expect(text).not.toContain('Maintainers with code are counted here too.');
  });

  it('names the scope and window and credits the employer at the time, people who left included under All employees', () => {
    expect(describeContributorsTooltip('lf', 'Acme', 'across all recorded history', 'all', 'insights')).toBe(
      'People with at least one code contribution (commit, pull request, review or comment) credited to Acme in LF projects, across all recorded history. ' +
        'Each contribution is credited to the employer the person had at the time, so people who have since left are included. ' +
        "Only the company's LFX Insights page, in repositories LFX Insights counts. Maintainers with code are counted here too. Bots excluded."
    );
  });

  it('names LF and non-LF projects', () => {
    expect(describeContributorsTooltip('all', 'Acme', 'from Oct 21, 2025 to Oct 21, 2026 (UTC)', 'all', 'all')).toContain(
      'credited to Acme in LF and non-LF projects, from Oct 21, 2025 to Oct 21, 2026 (UTC).'
    );
  });

  it('names every related organization under orgScope=all', () => {
    expect(describeContributorsTooltip('lf', 'Acme', 'across all recorded history', 'all', 'all')).toContain(
      'Every company related to this one, in every repository. Maintainers with code'
    );
  });

  // lfx-self-serve#4627 — the Employment filter narrows who is counted.
  it.each([
    ['current', 'Each contribution is credited to the employer the person had at the time, and only people who still work at Acme are counted. '],
    ['former', 'Each contribution is credited to the employer the person had at the time, and only people who have since left Acme are counted. '],
  ] as const)('says who is counted under %s employees', (employment, sentence) => {
    const tooltip = describeContributorsTooltip('lf', 'Acme', 'across all recorded history', employment, 'insights');

    expect(tooltip).toContain(sentence);
    expect(tooltip).not.toContain('people who have since left are included');
  });
});
