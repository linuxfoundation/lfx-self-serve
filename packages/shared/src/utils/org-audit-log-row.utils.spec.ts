// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { OrgAuditLogEntry } from '../interfaces/org-audit-log.interface';
import { buildOrgAuditLogRow, formatOrgAuditLogTime, orgAuditLogChangeWording, orgAuditLogValueChanges } from './org-audit-log-row.utils';

function entry(overrides: Partial<OrgAuditLogEntry> = {}): OrgAuditLogEntry {
  return {
    id: 'row-1',
    historyEntryKey: 'history-1',
    accountId: 'account-1',
    occurredAt: '2026-12-09T15:42:00.000Z',
    changeKind: 'member_updated',
    changedFields: [],
    groupType: 'board',
    committeeUid: 'committee-1',
    committeeName: 'Example Governing Board',
    projectUid: 'project-1',
    beforeMemberName: null,
    afterMemberName: null,
    beforeRoleName: null,
    afterRoleName: null,
    beforeVotingStatus: null,
    afterVotingStatus: null,
    beforeOrganizationName: null,
    afterOrganizationName: null,
    isBeforeCompany: true,
    isAfterCompany: true,
    actorName: 'Pat Example',
    actorType: 'company_employee',
    isImpersonated: false,
    isHighImpact: true,
    highImpactReason: 'committee_change',
    ...overrides,
  };
}

describe('orgAuditLogChangeWording', () => {
  it.each([
    ['an addition with a role', entry({ changeKind: 'member_added', afterRoleName: 'Voting Rep' }), 'Added Voting Rep'],
    ['an addition with no role', entry({ changeKind: 'member_added' }), 'Added a member'],
    ['a removal with a role', entry({ changeKind: 'member_removed', beforeRoleName: 'Director' }), 'Removed Director'],
    ['a removal with a blank role', entry({ changeKind: 'member_removed', beforeRoleName: '  ' }), 'Removed a member'],
    ['a replacement', entry({ changedFields: ['member_name', 'role'], beforeRoleName: 'Chair', afterRoleName: 'Vice Chair' }), 'Replaced Vice Chair'],
    ['a replacement with no role', entry({ changedFields: ['member_name'] }), 'Replaced a member'],
    ['a role change', entry({ changedFields: ['role'] }), 'Changed role'],
    ['two fields, listed in a fixed order', entry({ changedFields: ['voting_status', 'role'] }), 'Changed role and voting status'],
    ['three fields', entry({ changedFields: ['company', 'voting_status', 'role'] }), 'Changed role, voting status and company'],
    ['an update with no changed field', entry({ changedFields: [] }), 'Updated a member'],
    ['an unknown change kind', entry({ changeKind: null }), 'Changed a member'],
  ])('words %s', (_label, row, wording) => {
    expect(orgAuditLogChangeWording(row)).toBe(wording);
  });

  it('keeps the role as the data spells it', () => {
    expect(orgAuditLogChangeWording(entry({ changeKind: 'member_added', afterRoleName: 'LF Staff' }))).toBe('Added LF Staff');
  });
});

describe('orgAuditLogValueChanges', () => {
  it.each([
    [
      'an addition as the new member',
      entry({ changeKind: 'member_added', afterMemberName: 'Sam Example' }),
      [{ kind: 'add', before: null, after: 'Sam Example' }],
    ],
    ['an addition with no member name as nothing', entry({ changeKind: 'member_added' }), []],
    [
      'a removal as the old member',
      entry({ changeKind: 'member_removed', beforeMemberName: 'Rob Example' }),
      [{ kind: 'remove', before: 'Rob Example', after: null }],
    ],
    [
      'a replacement as the two members',
      entry({ changedFields: ['member_name'], beforeMemberName: 'Old Person', afterMemberName: 'New Person' }),
      [{ kind: 'replace', before: 'Old Person', after: 'New Person' }],
    ],
    [
      'one pair per changed field, in a fixed order',
      entry({
        changedFields: ['voting_status', 'role'],
        beforeRoleName: 'Chair',
        afterRoleName: 'Director',
        beforeVotingStatus: 'Observer',
        afterVotingStatus: 'Voting Rep',
      }),
      [
        { kind: 'replace', before: 'Chair', after: 'Director' },
        { kind: 'replace', before: 'Observer', after: 'Voting Rep' },
      ],
    ],
    [
      'a company change as the two company names',
      entry({ changedFields: ['company'], beforeOrganizationName: 'Vendor Corp', afterOrganizationName: 'Acme Example' }),
      [{ kind: 'replace', before: 'Vendor Corp', after: 'Acme Example' }],
    ],
    ['a changed field with no values as nothing', entry({ changedFields: ['company'] }), []],
    ['a change with one known side', entry({ changedFields: ['role'], afterRoleName: 'Director' }), [{ kind: 'replace', before: null, after: 'Director' }]],
    ['an unknown change kind as nothing', entry({ changeKind: null, afterMemberName: 'Sam Example' }), []],
  ])('shows %s', (_label, row, changes) => {
    expect(orgAuditLogValueChanges(row)).toEqual(changes);
  });
});

describe('buildOrgAuditLogRow', () => {
  it('builds every column of a row', () => {
    expect(buildOrgAuditLogRow(entry({ changedFields: ['role'], beforeRoleName: 'Chair', afterRoleName: 'Director' }))).toEqual({
      id: 'row-1',
      occurredAt: '2026-12-09T15:42:00.000Z',
      change: 'Changed role',
      target: { label: 'Example Governing Board', committeeUid: 'committee-1' },
      type: { groupType: 'board', label: 'Boards', icon: 'fa-light fa-landmark' },
      valueChanges: [{ kind: 'replace', before: 'Chair', after: 'Director' }],
      actor: { name: 'Pat Example', label: 'Company employee', tone: 'accent' },
    });
  });

  it('labels committees', () => {
    expect(buildOrgAuditLogRow(entry({ groupType: 'committee' })).type).toEqual({ groupType: 'committee', label: 'Committees', icon: 'fa-light fa-users' });
  });

  it('leaves the type empty when the data has none', () => {
    expect(buildOrgAuditLogRow(entry({ groupType: null })).type).toBeNull();
  });

  it('shows no target when the committee has no name', () => {
    expect(buildOrgAuditLogRow(entry({ committeeName: ' ' })).target).toBeNull();
  });

  it('keeps a named target without a link when the committee id is missing', () => {
    expect(buildOrgAuditLogRow(entry({ committeeUid: null })).target).toEqual({ label: 'Example Governing Board', committeeUid: null });
  });

  it.each([
    ['LF staff', 'lf_staff', { name: 'Pat Example', label: 'LF staff', tone: 'warning' }],
    ['an automated process', 'automated', { name: 'Pat Example', label: 'Automated', tone: 'neutral' }],
  ] as const)('labels %s', (_label, actorType, actor) => {
    expect(buildOrgAuditLogRow(entry({ actorType })).actor).toEqual(actor);
  });

  it('shows the badge alone when the data names nobody', () => {
    expect(buildOrgAuditLogRow(entry({ actorName: null, actorType: 'automated' })).actor).toEqual({ name: null, label: 'Automated', tone: 'neutral' });
  });

  it('shows a name with no badge when the actor type is unknown', () => {
    expect(buildOrgAuditLogRow(entry({ actorType: null })).actor).toEqual({ name: 'Pat Example', label: null, tone: 'neutral' });
  });

  it('shows no actor when the data has neither', () => {
    expect(buildOrgAuditLogRow(entry({ actorName: null, actorType: null })).actor).toBeNull();
  });
});

describe('formatOrgAuditLogTime', () => {
  it('formats in the viewer timezone with the zone shown', () => {
    expect(formatOrgAuditLogTime('2026-12-09T15:42:00.000Z', 'America/New_York')).toEqual({ date: 'Dec 09, 2026', time: '10:42 AM EST' });
  });

  it('moves the date across midnight for the viewer', () => {
    expect(formatOrgAuditLogTime('2026-12-09T02:15:00.000Z', 'America/Los_Angeles')).toEqual({ date: 'Dec 08, 2026', time: '6:15 PM PST' });
  });

  it('honours daylight saving time', () => {
    expect(formatOrgAuditLogTime('2026-07-04T16:00:00.000Z', 'America/New_York').time).toBe('12:00 PM EDT');
  });

  it('falls back to UTC for an unknown zone', () => {
    expect(formatOrgAuditLogTime('2026-12-09T15:42:00.000Z', 'Not/A_Zone')).toEqual({ date: 'Dec 09, 2026', time: '3:42 PM UTC' });
  });

  it('answers empty text for an invalid instant', () => {
    expect(formatOrgAuditLogTime('not a date', 'UTC')).toEqual({ date: '', time: '' });
  });
});
