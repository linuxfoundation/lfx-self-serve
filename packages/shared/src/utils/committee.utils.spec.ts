// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Unit tests for committee.utils.ts — `yarn test` (this file runs under the packages/shared Vitest project).
// Includes the committee member permission resolver (LFXV2-2059), the All Groups
// foundation-grouping helper (LFXV2-1715), and the Groups dashboard engagement stat-card builder
// (LFXV2-1711). `apps/lfx-one` has no Angular component-test runner (no `ng test` target), so
// component-level logic that needs coverage lives here as a pure, dependency-free function and is
// tested by this package's own Vitest runner instead.
//
// All fixtures use synthetic placeholder identities — never real user data.

import { describe, expect, it } from 'vitest';

import { CommitteeMemberVisibility } from '../enums/committee.enum';
import { CommitteeMemberAppointedBy, CommitteeMemberVotingStatus } from '../enums/committee-member.enum';
import type {
  Committee,
  CommitteeInvite,
  CommitteeMember,
  CommitteeMemberEngagementRowView,
  CommitteeTableRow,
  CreateCommitteeMemberRequest,
  GroupsEngagementStats,
} from '../interfaces';
import { COMMITTEE_INHERITED_PERMISSION_TOOLTIP, FOUNDATION_LEVEL_GROUP_FALLBACK_LABEL, SSO_GROUP_NAME_PENDING_LABEL } from '../constants/committees.constants';
import { CommitteeMemberRole } from '../enums/committee-member.enum';
import {
  buildCommitteeCreateQueryParams,
  buildEngagementStatCards,
  buildGroupSettingsChanges,
  buildParentCommitteeOptions,
  buildSelfMemberRequest,
  buildStagedMemberBatches,
  canGroupGrantSocialListening,
  canManageCommitteeMembers,
  canViewCommitteeRoster,
  committeeRouteIdMatches,
  countVotingReps,
  getCommitteeMailingListLink,
  getCommitteeMemberPermissionLabel,
  getCommitteeMemberPermissionTooltip,
  getEditableCommitteeCategories,
  getGroupChannels,
  getGroupCommands,
  getGroupCreatedToast,
  getGroupEditLink,
  getGroupRoleLabel,
  getViewerGroupRoleLabel,
  seedGroupSettings,
  splitGroupName,
  withFollowedDisplayName,
  getMissingCommitteeMemberRequirements,
  getSelectableMeetingCommittees,
  getMissingStagedMemberDetails,
  getSelectableCommitteeCategories,
  groupCommitteesByFoundation,
  resolveCommitteeMemberPermission,
  resolveGroupsCardRoleSeverity,
  resolveJoinModeSeverity,
  resolveSsoGroupNameDisplay,
  resolveTypeDisplay,
  selfMemberNeedsDetails,
  sortCommitteeTableRows,
  toGroupRosterRow,
} from './committee.utils';

/** Minimal committee builder — only the fields the resolver reads. */
function committee(overrides: Partial<Committee> = {}): Committee {
  return {
    uid: 'cmte-1',
    name: 'Example Governing Board',
    category: 'Board',
    enable_voting: true,
    public: true,
    sso_group_enabled: false,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    total_members: 0,
    total_voting_repos: 0,
    project_uid: 'proj-1',
    ...overrides,
  } as Committee;
}

/** Minimal member builder — only the fields the matcher reads. */
function member(overrides: Partial<CommitteeMember> = {}): CommitteeMember {
  return {
    uid: 'mem-1',
    committee_uid: 'cmte-1',
    committee_name: 'Example Governing Board',
    email: 'jdoe@example.com',
    first_name: 'Jordan',
    last_name: 'Doe',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    ...overrides,
  } as CommitteeMember;
}

/** Synthetic grant entry that matches the default member by username and email. */
const grantee = { username: 'auth0|jdoe', email: 'jdoe@example.com', name: 'Jordan Doe' };

describe('resolveCommitteeMemberPermission', () => {
  it('returns manage for a committee-scoped writer (direct, not inherited)', () => {
    const result = resolveCommitteeMemberPermission(committee({ writers: [grantee] }), member());
    expect(result).toEqual({ level: 'manage', inherited: false });
  });

  it('returns review for a committee-scoped auditor (direct, not inherited)', () => {
    const result = resolveCommitteeMemberPermission(committee({ auditors: [grantee] }), member());
    expect(result).toEqual({ level: 'review', inherited: false });
  });

  it('returns manage (inherited) for a foundation-level writer with no committee role', () => {
    const result = resolveCommitteeMemberPermission(committee({ inherited_writers: [grantee] }), member());
    expect(result).toEqual({ level: 'manage', inherited: true });
  });

  it('returns review (inherited) for a foundation-level View grant with no committee role', () => {
    const result = resolveCommitteeMemberPermission(committee({ inherited_auditors: [grantee] }), member());
    expect(result).toEqual({ level: 'review', inherited: true });
  });

  it('returns member when the user has no committee-scoped or inherited grant', () => {
    const result = resolveCommitteeMemberPermission(committee(), member());
    expect(result).toEqual({ level: 'member', inherited: false });
  });

  it('shows a formation team manager as Manager (inherited) (#7742)', () => {
    const result = resolveCommitteeMemberPermission(committee(), member({ inherited_manager: true }));
    expect(result).toEqual({ level: 'manage', inherited: true, formationTeam: true });
    expect(getCommitteeMemberPermissionTooltip(result)).toContain('LF formation team');
    expect(getCommitteeMemberPermissionLabel(result.level, result.inherited)).toBe('Manager (inherited)');
  });

  it('keeps a direct writer as Manager and lifts a direct reviewer to Manager (inherited) on the formation team', () => {
    expect(resolveCommitteeMemberPermission(committee({ writers: [grantee] }), member({ inherited_manager: true }))).toEqual({
      level: 'manage',
      inherited: false,
    });
    expect(resolveCommitteeMemberPermission(committee({ auditors: [grantee] }), member({ inherited_manager: true }))).toEqual({
      level: 'manage',
      inherited: true,
      formationTeam: true,
    });
    const alsoOnProject = resolveCommitteeMemberPermission(committee({ inherited_writers: [grantee] }), member({ inherited_manager: true }));
    expect(alsoOnProject).toEqual({ level: 'manage', inherited: true });
  });

  it('matches by Auth0 username even when the member email differs from the grant email', () => {
    const result = resolveCommitteeMemberPermission(
      committee({ inherited_writers: [grantee] }),
      member({ username: 'auth0|jdoe', email: 'jordan-alt@example.com' })
    );
    expect(result).toEqual({ level: 'manage', inherited: true });
  });

  it('falls back to a case-insensitive email match when the member has no username', () => {
    const result = resolveCommitteeMemberPermission(
      committee({ inherited_writers: [{ username: '', email: 'JDOE@example.com', name: 'Jordan Doe' }] }),
      member({ username: undefined, email: 'jdoe@example.com' })
    );
    expect(result).toEqual({ level: 'manage', inherited: true });
  });

  it('prefers the committee-scoped role over an inherited grant (direct manage is not labelled inherited)', () => {
    const result = resolveCommitteeMemberPermission(committee({ writers: [grantee], inherited_writers: [grantee] }), member());
    expect(result).toEqual({ level: 'manage', inherited: false });
  });

  it('ranks manage above review when grants exist at both levels', () => {
    const result = resolveCommitteeMemberPermission(committee({ auditors: [grantee], inherited_writers: [grantee] }), member());
    // A direct auditor role makes hasDirectRole true, so inherited is false even though the
    // winning manage level comes from inherited_writers.
    expect(result).toEqual({ level: 'manage', inherited: false });
  });

  it('returns member for a null committee', () => {
    expect(resolveCommitteeMemberPermission(null, member())).toEqual({ level: 'member', inherited: false });
  });
});

describe('buildCommitteeCreateQueryParams', () => {
  it('includes the project slug when present', () => {
    expect(buildCommitteeCreateQueryParams(committee({ uid: 'cmte-9', project_slug: 'my-project' }))).toEqual({
      committee_uid: 'cmte-9',
      project: 'my-project',
    });
  });

  it('omits the project key when the committee has no project slug', () => {
    expect(buildCommitteeCreateQueryParams(committee({ uid: 'cmte-9' }))).toEqual({ committee_uid: 'cmte-9' });
  });
});

describe('getSelectableCommitteeCategories', () => {
  const values = (persona: Parameters<typeof getSelectableCommitteeCategories>[0]) => getSelectableCommitteeCategories(persona).map((c) => c.value);

  it('restricts Maintainers but still lets them create Newsletter groups', () => {
    expect(values('maintainer')).toContain('Newsletter');
    expect(values('maintainer')).not.toContain('Board');
  });

  it('offers every category to other personas', () => {
    expect(values('executive-director')).toEqual(expect.arrayContaining(['Board', 'Newsletter']));
  });
});

describe('committeeRouteIdMatches', () => {
  const uid = '7cad5a8d-19d0-41a4-81a6-043453daf9ee';

  it('matches the committee UID', () => {
    expect(committeeRouteIdMatches(uid, committee({ uid, sso_group_name: 'cncf-toc' }))).toBe(true);
  });

  it('matches a vanity sso_group_name slug case-insensitively', () => {
    expect(committeeRouteIdMatches('CNCF-TOC', committee({ uid, sso_group_name: 'cncf-toc' }))).toBe(true);
  });

  it('does not match a different committee slug or UID', () => {
    expect(committeeRouteIdMatches('other-group', committee({ uid, sso_group_name: 'cncf-toc' }))).toBe(false);
    expect(committeeRouteIdMatches('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', committee({ uid, sso_group_name: 'cncf-toc' }))).toBe(false);
  });

  it('is false when the route id or committee is missing', () => {
    expect(committeeRouteIdMatches(null, committee({ uid }))).toBe(false);
    expect(committeeRouteIdMatches(uid, null)).toBe(false);
    expect(committeeRouteIdMatches('cncf-toc', committee({ uid }))).toBe(false);
  });
});

describe('resolveSsoGroupNameDisplay', () => {
  it.each([
    ['public only', { public: true, sso_group_enabled: false }],
    ['SSO only', { public: false, sso_group_enabled: true }],
    ['both public and SSO', { public: true, sso_group_enabled: true }],
  ])('shows the saved name when %s', (_description, toggles) => {
    expect(resolveSsoGroupNameDisplay(toggles, 'example-wg')).toEqual({ value: 'example-wg', pending: false });
  });

  it.each([
    ['both toggles off', { public: false, sso_group_enabled: false }],
    ['both toggles null', { public: null, sso_group_enabled: null }],
    ['no toggles', {}],
  ])('hides the line when %s, even with a saved name', (_description, toggles) => {
    expect(resolveSsoGroupNameDisplay(toggles, 'example-wg')).toBeNull();
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['empty', ''],
    ['blank', '   '],
  ])('shows the pending label when the name is %s', (_description, name) => {
    expect(resolveSsoGroupNameDisplay({ public: true }, name)).toEqual({ value: SSO_GROUP_NAME_PENDING_LABEL, pending: true });
  });

  it('trims surrounding whitespace from a saved name', () => {
    expect(resolveSsoGroupNameDisplay({ sso_group_enabled: true }, '  example-wg  ')).toEqual({ value: 'example-wg', pending: false });
  });
});

// getGroupCommands has no dedicated spec block here: it delegates to getEntityCommands
// (entity-route.utils.spec.ts already covers the 'groups' segment and both null-tier cases), so
// duplicate route-building tests would test the delegation, not behavior.

describe('canManageCommitteeMembers', () => {
  it('is true when the effective writer flag is set (covers inherited foundation Manage)', () => {
    expect(canManageCommitteeMembers(committee({ writer: true }))).toBe(true);
  });

  it('is false when the effective writer flag is absent', () => {
    expect(canManageCommitteeMembers(committee({ writer: false }))).toBe(false);
    expect(canManageCommitteeMembers(committee())).toBe(false);
  });

  it('is false for a null committee', () => {
    expect(canManageCommitteeMembers(null)).toBe(false);
  });
});

describe('canViewCommitteeRoster', () => {
  it('is true for any caller when visibility is basic_profile', () => {
    expect(canViewCommitteeRoster(committee({ member_visibility: CommitteeMemberVisibility.BASIC_PROFILE }))).toBe(true);
  });

  it('is false for a non-manager when visibility is hidden or unset (fail-closed)', () => {
    expect(canViewCommitteeRoster(committee({ member_visibility: CommitteeMemberVisibility.HIDDEN }))).toBe(false);
    expect(canViewCommitteeRoster(committee())).toBe(false);
    expect(canViewCommitteeRoster(committee({ member_visibility: 'everyone' as CommitteeMemberVisibility }))).toBe(false);
  });

  it('is true for a writer or auditor when visibility is hidden', () => {
    expect(canViewCommitteeRoster(committee({ member_visibility: CommitteeMemberVisibility.HIDDEN, writer: true }))).toBe(true);
    expect(canViewCommitteeRoster(committee({ member_visibility: CommitteeMemberVisibility.HIDDEN, auditor: true }))).toBe(true);
  });

  it('is false for a null committee', () => {
    expect(canViewCommitteeRoster(null)).toBe(false);
    expect(canViewCommitteeRoster(undefined)).toBe(false);
  });
});

describe('resolveGroupsCardRoleSeverity', () => {
  it('maps Chair to info', () => {
    expect(resolveGroupsCardRoleSeverity(CommitteeMemberRole.CHAIR)).toBe('info');
  });

  it('maps Vice Chair to success', () => {
    expect(resolveGroupsCardRoleSeverity(CommitteeMemberRole.VICE_CHAIR)).toBe('success');
  });

  it('maps LF Staff to contrast', () => {
    expect(resolveGroupsCardRoleSeverity(CommitteeMemberRole.LF_STAFF)).toBe('contrast');
  });

  it('maps every other role, "Member", and undefined to secondary', () => {
    expect(resolveGroupsCardRoleSeverity(CommitteeMemberRole.SECRETARY)).toBe('secondary');
    expect(resolveGroupsCardRoleSeverity('Member')).toBe('secondary');
    expect(resolveGroupsCardRoleSeverity(undefined)).toBe('secondary');
  });
});

describe('resolveJoinModeSeverity', () => {
  it('maps open to success', () => {
    expect(resolveJoinModeSeverity('open')).toBe('success');
  });

  it('maps application to info', () => {
    expect(resolveJoinModeSeverity('application')).toBe('info');
  });

  it('maps invite_only to warn', () => {
    expect(resolveJoinModeSeverity('invite_only')).toBe('warn');
  });

  it('maps closed and undefined to secondary', () => {
    expect(resolveJoinModeSeverity('closed')).toBe('secondary');
    expect(resolveJoinModeSeverity(undefined)).toBe('secondary');
  });
});

describe('groupCommitteesByFoundation', () => {
  it('returns an empty array for an empty input', () => {
    expect(groupCommitteesByFoundation([])).toEqual([]);
  });

  it('groups committees under the same project_uid into one bucket, keyed by project_uid', () => {
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-alpha', project_name: 'Alpha Project' }),
      committee({ uid: 'c2', project_uid: 'proj-alpha', project_name: 'Alpha Project' }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: 'uid:proj-alpha', label: 'Alpha Project', testIdSlug: 'alpha-project' });
    expect(groups[0].committees.map((c) => c.uid)).toEqual(['c1', 'c2']);
  });

  it('keeps two distinct sub-projects separate even when they share a display label', () => {
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-a', project_name: 'Working Group' }),
      committee({ uid: 'c2', project_uid: 'proj-b', project_name: 'Working Group' }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups.map((g) => g.key).sort()).toEqual(['uid:proj-a', 'uid:proj-b']);
    // Same label, different project_uid: testid slugs must still be unique.
    expect(new Set(groups.map((g) => g.testIdSlug)).size).toBe(2);
  });

  it('merges committees with no project_name but a shared foundation_name into one bucket', () => {
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-a', project_name: undefined, foundation_name: 'CNCF' }),
      committee({ uid: 'c2', project_uid: 'proj-b', project_name: undefined, foundation_name: 'CNCF' }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: 'label:CNCF', label: 'CNCF' });
    expect(groups[0].committees.map((c) => c.uid).sort()).toEqual(['c1', 'c2']);
  });

  it('merges fully degraded (no project_name, no foundation_name) committees into one fallback bucket', () => {
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-a', project_name: undefined, foundation_name: undefined, is_foundation: false }),
      committee({ uid: 'c2', project_uid: 'proj-b', project_name: undefined, foundation_name: undefined, is_foundation: false }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe('Other Groups');
    expect(groups[0].committees).toHaveLength(2);
  });

  it('sorts the foundation-level bucket first regardless of alphabetical order', () => {
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-zeta', project_name: 'Zeta Project' }),
      committee({ uid: 'c2', project_uid: 'proj-root', project_name: 'Root Foundation', is_foundation: true }),
      committee({ uid: 'c3', project_uid: 'proj-alpha', project_name: 'Alpha Project' }),
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Root Foundation', 'Alpha Project', 'Zeta Project']);
  });

  it('sorts the "Other Groups" fallback bucket last', () => {
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-zeta', project_name: 'Zeta Project' }),
      committee({ uid: 'c2', project_uid: 'proj-degraded', project_name: undefined, foundation_name: undefined, is_foundation: false }),
      committee({ uid: 'c3', project_uid: 'proj-alpha', project_name: 'Alpha Project' }),
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Alpha Project', 'Zeta Project', 'Other Groups']);
  });

  it('disambiguates testid slugs that collide even though the labels differ', () => {
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-a', project_name: 'Alpha Project' }),
      committee({ uid: 'c2', project_uid: 'proj-b', project_name: 'Alpha-Project' }),
    ]);
    const slugs = groups.map((g) => g.testIdSlug).sort();
    expect(slugs).toEqual(['alpha-project', 'alpha-project-2']);
  });

  it('assigns colliding testid slugs by key order, independent of the (locale-aware) label display order', () => {
    // "Foo Bar" and "Foo-Bar" both slugify to "foo-bar" but are genuinely distinct labels/projects.
    // Slug numbering must follow key order (proj-a < proj-z), not whichever label sorts first for
    // display — otherwise the '-2' suffix would route through localeCompare and could flip between
    // server and client under differing ICU collation.
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-z', project_name: 'Foo Bar' }),
      committee({ uid: 'c2', project_uid: 'proj-a', project_name: 'Foo-Bar' }),
    ]);
    // Guards this test's discriminating power: display order puts 'Foo Bar' (proj-z) before
    // 'Foo-Bar' (proj-a) under the current ICU collation. If a future runtime's collation ever
    // flips that, this assertion goes red instead of the test silently stopping to prove anything —
    // a key-ordered slug pass is only provably correct when display order disagrees with key order.
    expect(groups.map((g) => g.key)).toEqual(['uid:proj-z', 'uid:proj-a']);
    expect(groups.find((g) => g.key === 'uid:proj-a')?.testIdSlug).toBe('foo-bar');
    expect(groups.find((g) => g.key === 'uid:proj-z')?.testIdSlug).toBe('foo-bar-2');
  });

  it("keeps testid slugs unique when a disambiguated suffix collides with another bucket's base slug", () => {
    // Two "Alpha Project" buckets claim alpha-project / alpha-project-2; a third bucket whose own
    // label is literally "Alpha Project 2" bases to alpha-project-2 too. A naive per-base-slug
    // counter would emit alpha-project-2 twice; walking candidates until one is free must not.
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-a', project_name: 'Alpha Project' }),
      committee({ uid: 'c2', project_uid: 'proj-b', project_name: 'Alpha Project' }),
      committee({ uid: 'c3', project_uid: 'proj-c', project_name: 'Alpha Project 2' }),
    ]);
    const slugs = groups.map((g) => g.testIdSlug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(groups.find((g) => g.key === 'uid:proj-a')?.testIdSlug).toBe('alpha-project');
    expect(groups.find((g) => g.key === 'uid:proj-b')?.testIdSlug).toBe('alpha-project-2');
    expect(groups.find((g) => g.key === 'uid:proj-c')?.testIdSlug).toBe('alpha-project-2-2');
  });

  it('merges a degraded committee into an existing named bucket that already carries the identical label', () => {
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-cncf', project_name: 'CNCF' }),
      committee({ uid: 'c2', project_uid: 'proj-degraded', project_name: undefined, foundation_name: 'CNCF' }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: 'uid:proj-cncf', label: 'CNCF' });
    expect(groups[0].committees.map((c) => c.uid).sort()).toEqual(['c1', 'c2']);
  });

  const ambiguousLabelFixture = [
    committee({ uid: 'c1', project_uid: 'proj-a', project_name: 'CNCF' }),
    committee({ uid: 'c2', project_uid: 'proj-b', project_name: 'CNCF' }),
    committee({ uid: 'c3', project_uid: 'proj-degraded', project_name: undefined, foundation_name: 'CNCF' }),
  ];

  it.each([
    ['as listed (named, named, degraded)', ambiguousLabelFixture],
    ['reversed (degraded, named, named)', [...ambiguousLabelFixture].reverse()],
    ['degraded first, named projects swapped', [ambiguousLabelFixture[2], ambiguousLabelFixture[0], ambiguousLabelFixture[1]]],
  ])('does not merge a degraded committee into either bucket when two distinct named projects share the label — input order: %s', (_description, input) => {
    const groups = groupCommitteesByFoundation(input);
    // Which of the two ambiguous "CNCF" projects the degraded committee belongs to can't be
    // determined, so it gets its own label-keyed bucket rather than merging into an arbitrary one.
    expect(groups).toHaveLength(3);
    expect(groups.filter((g) => g.label === 'CNCF')).toHaveLength(3);
    const degradedGroup = groups.find((g) => g.committees.some((c) => c.uid === 'c3'));
    expect(degradedGroup?.key).toBe('label:CNCF');
    expect(degradedGroup?.committees.map((c) => c.uid)).toEqual(['c3']);
    // Render order and testid-slug suffixes among same-labelled buckets must be stable — keyed by
    // bucket key, not input/insertion order — so they don't flip across refreshes.
    expect(groups.map((g) => g.key)).toEqual(['label:CNCF', 'uid:proj-a', 'uid:proj-b']);
    expect(groups.map((g) => g.testIdSlug)).toEqual(['cncf', 'cncf-2', 'cncf-3']);
  });

  it('a merged bucket is foundation-level if any of its committees is, regardless of arrival order', () => {
    const nonFoundationFirst = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-a', project_name: undefined, foundation_name: 'CNCF', is_foundation: false }),
      committee({ uid: 'c2', project_uid: 'proj-b', project_name: undefined, foundation_name: 'CNCF', is_foundation: true }),
    ]);
    expect(nonFoundationFirst).toHaveLength(1);
    expect(nonFoundationFirst[0].isFoundationLevel).toBe(true);

    const foundationFirst = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-b', project_name: undefined, foundation_name: 'CNCF', is_foundation: true }),
      committee({ uid: 'c2', project_uid: 'proj-a', project_name: undefined, foundation_name: 'CNCF', is_foundation: false }),
    ]);
    expect(foundationFirst).toHaveLength(1);
    expect(foundationFirst[0].isFoundationLevel).toBe(true);
  });

  it('treats a committee with a populated project_name but a falsy project_uid as degraded, not named', () => {
    // Upstream enrichment can leave project_uid '' alongside a populated passthrough project_name.
    // Two such committees must not collapse into a single ''-keyed bucket labeled with whichever
    // arrived first — they should merge only via the normal label-based degraded path.
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: '', project_name: 'Alpha Project' }),
      committee({ uid: 'c2', project_uid: '', project_name: 'Beta Project' }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups.map((g) => g.key).sort()).toEqual(['label:Alpha Project', 'label:Beta Project']);
  });

  it('merges a degraded (falsy project_uid) committee into a named bucket sharing its label', () => {
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-cncf', project_name: 'CNCF' }),
      committee({ uid: 'c2', project_uid: '', project_name: 'CNCF' }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: 'uid:proj-cncf', label: 'CNCF' });
    expect(groups[0].committees.map((c) => c.uid).sort()).toEqual(['c1', 'c2']);
  });

  it('keeps a named foundation bucket and the fallback foundation bucket separate, both sorted first', () => {
    // Two isFoundationLevel buckets can coexist: a named foundation project, and a separate committee
    // that IS the foundation but degrades all the way to the fallback label (no project_name, no
    // foundation_name). Neither should be dropped or merged, and both must sort ahead of every
    // non-foundation bucket.
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-alpha', project_name: 'Alpha Project' }),
      committee({ uid: 'c2', project_uid: 'proj-root', project_name: 'Root Foundation', is_foundation: true }),
      committee({ uid: 'c3', project_uid: 'proj-x', project_name: undefined, foundation_name: undefined, is_foundation: true }),
    ]);
    expect(groups.filter((g) => g.isFoundationLevel)).toHaveLength(2);
    expect(groups.slice(0, 2).every((g) => g.isFoundationLevel)).toBe(true);
    expect(groups.map((g) => g.label)).toEqual([FOUNDATION_LEVEL_GROUP_FALLBACK_LABEL, 'Root Foundation', 'Alpha Project']);
  });

  it('does not merge a degraded committee into an unrelated named bucket whose project_uid equals its label', () => {
    // project_uid and a resolved label are both arbitrary strings drawn from the same value space.
    // Without namespacing the two key domains, a degraded committee whose label happens to be
    // byte-identical to a *different*, unrelated project's raw project_uid would look up that
    // project's bucket in the Map and silently merge into it.
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'Beta Project', project_name: 'Unrelated Named Project' }),
      committee({ uid: 'c2', project_uid: 'proj-degraded', project_name: undefined, foundation_name: 'Beta Project' }),
    ]);
    expect(groups).toHaveLength(2);
    const namedGroup = groups.find((g) => g.label === 'Unrelated Named Project');
    const degradedGroup = groups.find((g) => g.label === 'Beta Project');
    expect(namedGroup?.key).toBe('uid:Beta Project');
    expect(degradedGroup?.key).toBe('label:Beta Project');
    expect(namedGroup?.committees.map((c) => c.uid)).toEqual(['c1']);
    expect(degradedGroup?.committees.map((c) => c.uid)).toEqual(['c2']);
  });

  it('falls back to a "group" testid slug (disambiguated) for labels with no ASCII alphanumerics', () => {
    const groups = groupCommitteesByFoundation([
      committee({ uid: 'c1', project_uid: 'proj-a', project_name: '日本語プロジェクト' }),
      committee({ uid: 'c2', project_uid: 'proj-b', project_name: '开放原子' }),
    ]);
    const slugs = groups.map((g) => g.testIdSlug).sort();
    expect(slugs).toEqual(['group', 'group-2']);
  });
});

describe('countVotingReps', () => {
  it('counts only members with voting.status VOTING_REP, excluding Alternate/Observer/no-voting-info', () => {
    const members = [
      member({ uid: 'm-1', voting: { status: CommitteeMemberVotingStatus.VOTING_REP } }),
      member({ uid: 'm-2', voting: { status: CommitteeMemberVotingStatus.VOTING_REP } }),
      member({ uid: 'm-3', voting: { status: CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP } }),
      member({ uid: 'm-4', voting: { status: CommitteeMemberVotingStatus.OBSERVER } }),
      member({ uid: 'm-5' }),
    ];
    expect(countVotingReps(members)).toBe(2);
  });

  it('is 0 for an empty member list', () => {
    expect(countVotingReps([])).toBe(0);
  });
});

describe('buildSelfMemberRequest', () => {
  const user = { email: 'self@example.com', given_name: 'Self', family_name: 'User' };

  it.each([
    ['a null user', null, null],
    ['an empty email', { ...user, email: '  ' }, null],
    [
      'the given and family names over the alternative fields',
      { ...user, first_name: 'Other', last_name: 'Name' },
      { email: 'self@example.com', first_name: 'Self', last_name: 'User' },
    ],
    [
      'the first and last name fallback',
      { ...user, given_name: '', family_name: '', first_name: 'Alt', last_name: 'Person' },
      { email: 'self@example.com', first_name: 'Alt', last_name: 'Person' },
    ],
    [
      'trimmed fallback names when the OIDC names are whitespace-only',
      { ...user, given_name: ' \t', family_name: '\u00a0 ', first_name: ' Alt ', last_name: ' Person ' },
      { email: 'self@example.com', first_name: 'Alt', last_name: 'Person' },
    ],
    [
      'empty names when neither source contains a usable name',
      { ...user, given_name: ' ', family_name: '\t', first_name: ' ', last_name: '' },
      { email: 'self@example.com', first_name: '', last_name: '' },
    ],
    [
      'trimmed whitespace',
      { email: ' self@example.com ', given_name: ' Self ', family_name: ' User ' },
      { email: 'self@example.com', first_name: 'Self', last_name: 'User' },
    ],
  ])('returns the expected request for %s', (_description, input, expected) => {
    expect(buildSelfMemberRequest(input)).toEqual(expected);
  });
});

describe('selfMemberNeedsDetails', () => {
  const names = { first_name: 'Self', last_name: 'User' };
  const none = { business_email_required: false, enable_voting: false };

  it.each([
    ['complete names and no requirements', names, none, false],
    ['a blank last name', { ...names, last_name: ' ' }, none, true],
    ['a business email requirement', names, { ...none, business_email_required: true }, true],
    ['voting enabled', names, { ...none, enable_voting: true }, true],
  ])('with %s returns the expected result', (_description, request, requirements, expected) => {
    expect(selfMemberNeedsDetails(request, requirements)).toBe(expected);
  });
});

describe('getMissingCommitteeMemberRequirements', () => {
  const business = { business_email_required: true, enable_voting: false };
  const voting = { business_email_required: false, enable_voting: true };
  const company = { name: 'Example Company', website: 'https://company.example' };
  const complete = { organization: company, role: { name: CommitteeMemberRole.CHAIR }, voting: { status: CommitteeMemberVotingStatus.OBSERVER } };
  const noCompanyVoter = { organization: { name: 'Individual - No Account' }, voting: { status: CommitteeMemberVotingStatus.VOTING_REP } };
  const membership = CommitteeMemberAppointedBy.MEMBERSHIP_ENTITLEMENT;

  it.each([
    ['no requirements', {}, { business_email_required: false, enable_voting: false }, []],
    ['missing company', {}, business, ['company name and HTTPS website']],
    ['blank company name', { organization: { ...company, name: ' ' } }, business, ['company name and HTTPS website']],
    ['missing company website', { organization: { name: company.name } }, business, ['company name and HTTPS website']],
    ['non-HTTPS company website', { organization: { ...company, website: 'http://company.example' } }, business, ['company name and HTTPS website']],
    ['complete business details', { organization: company }, business, []],
    ['an explicit no company', { organization: { name: 'Individual - No Account' } }, business, []],
    ['no company on a community voting seat', { ...complete, ...noCompanyVoter, appointed_by: CommitteeMemberAppointedBy.COMMUNITY }, voting, []],
    ['no company on a membership seat', { ...complete, ...noCompanyVoter, appointed_by: membership }, voting, ['company name and HTTPS website']],
    [
      'no company for a membership observer',
      { ...complete, organization: noCompanyVoter.organization, appointed_by: membership },
      voting,
      ['company name and HTTPS website'],
    ],
    [
      'no company on a membership seat with business email only',
      { organization: noCompanyVoter.organization, appointed_by: membership },
      business,
      ['company name and HTTPS website'],
    ],
    ['a company on a membership seat', { ...complete, voting: noCompanyVoter.voting, appointed_by: membership }, voting, []],
    ['missing voting details', {}, voting, ['company name and HTTPS website', 'role', 'voting status']],
    ['missing role', { ...complete, role: null }, voting, ['role']],
    ['missing voting status', { ...complete, voting: null }, voting, ['voting status']],
    ['legacy voting status', { ...complete, voting: { status: CommitteeMemberVotingStatus.NONE } }, voting, ['voting status']],
    ['complete voting details', complete, voting, []],
  ] as const)('reports %s', (_description, member, requirements, expected) => {
    expect(getMissingCommitteeMemberRequirements(member, requirements)).toEqual(expected);
  });

  it.each([
    CommitteeMemberVotingStatus.VOTING_REP,
    CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP,
    CommitteeMemberVotingStatus.OBSERVER,
    CommitteeMemberVotingStatus.EMERITUS,
  ])('accepts the existing member-form voting choice %s', (status) => {
    const member: CreateCommitteeMemberRequest = { email: 'self@example.com', ...complete, voting: { status } };
    expect(getMissingCommitteeMemberRequirements(member, voting)).toEqual([]);
  });
});

describe('buildEngagementStatCards', () => {
  const stats: GroupsEngagementStats = {
    active_members: 12,
    meetings_this_month: 3,
    computed_at: new Date().toISOString(),
    source: 'live',
    coverage: { covered: 3, total: 3 },
  };

  it('renders em-dash placeholders with no sub-line while loading, regardless of stats', () => {
    const cards = buildEngagementStatCards(stats, true);
    expect(cards).toHaveLength(2);
    expect(cards.map((c) => c.label)).toEqual(['Active Members', 'Meetings This Month']);
    cards.forEach((card) => {
      expect(card.value).toBe('—');
      expect(card.subLine).toBeUndefined();
    });
  });

  it('renders the real values with a freshness sub-line once live stats resolve', () => {
    const cards = buildEngagementStatCards(stats, false);
    expect(cards[0]).toMatchObject({ label: 'Active Members', value: 12 });
    expect(cards[1]).toMatchObject({ label: 'Meetings This Month', value: 3 });
    cards.forEach((card) => expect(card.subLine).toMatch(/^Updated /));
  });

  it('renders "Sample data" instead of a freshness label for mock-sourced values', () => {
    const mockStats: GroupsEngagementStats = { ...stats, source: 'mock' };
    const cards = buildEngagementStatCards(mockStats, false);
    expect(cards[0]).toMatchObject({ label: 'Active Members', value: 12, subLine: 'Sample data' });
    expect(cards[1]).toMatchObject({ label: 'Meetings This Month', value: 3, subLine: 'Sample data' });
  });

  it('degrades to "Unavailable" em-dash cards when stats is null (fetch failed)', () => {
    const cards = buildEngagementStatCards(null, false);
    cards.forEach((card) => {
      expect(card.value).toBe('—');
      expect(card.subLine).toBe('Unavailable');
    });
  });

  it('degrades to "Unavailable" em-dash cards when the live backend returns null engagement fields', () => {
    const liveStub: GroupsEngagementStats = {
      active_members: null,
      meetings_this_month: null,
      computed_at: new Date().toISOString(),
      source: 'live',
      coverage: { covered: 0, total: 0 },
    };
    const cards = buildEngagementStatCards(liveStub, false);
    cards.forEach((card) => {
      expect(card.value).toBe('—');
      expect(card.subLine).toBe('Unavailable');
    });
  });

  it('degrades each card independently — one null field does not blank the other', () => {
    const partial: GroupsEngagementStats = {
      active_members: 9,
      meetings_this_month: null,
      computed_at: new Date().toISOString(),
      source: 'live',
      coverage: { covered: 3, total: 3 },
    };
    const cards = buildEngagementStatCards(partial, false);
    expect(cards[0]).toMatchObject({ label: 'Active Members', value: 9 });
    expect(cards[0].subLine).toMatch(/^Updated /);
    expect(cards[1]).toMatchObject({ label: 'Meetings This Month', value: '—', subLine: 'Unavailable' });
  });

  it('appends a coverage qualifier to the Active Members sub-line only, when coverage is partial', () => {
    const partialCoverage: GroupsEngagementStats = { ...stats, coverage: { covered: 2, total: 3 } };
    const cards = buildEngagementStatCards(partialCoverage, false);
    expect(cards[0]).toMatchObject({ label: 'Active Members', value: 12 });
    expect(cards[0].subLine).toMatch(/^Updated .* · across 2 of 3 groups$/);
    expect(cards[1]).toMatchObject({ label: 'Meetings This Month', value: 3 });
    expect(cards[1].subLine).toMatch(/^Updated /);
    expect(cards[1].subLine).not.toContain('across');
  });

  it('renders no coverage qualifier when coverage is full', () => {
    const fullCoverage: GroupsEngagementStats = { ...stats, coverage: { covered: 3, total: 3 } };
    const cards = buildEngagementStatCards(fullCoverage, false);
    expect(cards[0].subLine).toMatch(/^Updated /);
    expect(cards[0].subLine).not.toContain('across');
  });

  it('keeps mock-sourced "Sample data" free of a coverage qualifier even with a (fabricated) full-coverage shape', () => {
    const mockStats: GroupsEngagementStats = { ...stats, source: 'mock', coverage: { covered: 3, total: 3 } };
    const cards = buildEngagementStatCards(mockStats, false);
    expect(cards[0]).toMatchObject({ subLine: 'Sample data' });
  });

  it('keeps the existing "Unavailable" state for a null active_members even when coverage reports partial totals', () => {
    // coverage.covered is always 0 whenever active_members is null (LFXV2-2978 contract), but this
    // proves the qualifier logic doesn't independently override the null-value branch even if that
    // invariant were ever violated upstream.
    const nullWithCoverage: GroupsEngagementStats = { ...stats, active_members: null, coverage: { covered: 0, total: 3 } };
    const cards = buildEngagementStatCards(nullWithCoverage, false);
    expect(cards[0]).toMatchObject({ value: '—', subLine: 'Unavailable' });
  });

  it('does not throw and degrades to the plain sub-line when `coverage` is absent from the response (pre-upgrade server during a rolling deploy)', () => {
    // Simulates a client bundle ahead of the server: a response shaped like the pre-LFXV2-2978
    // contract, with no `coverage` field at all. `stats` is deliberately typed loosely here (not
    // `GroupsEngagementStats`) since the whole point is that runtime shape can drift from the type.
    const staleShape = { active_members: 12, meetings_this_month: 3, computed_at: new Date().toISOString(), source: 'live' };
    expect(() => buildEngagementStatCards(staleShape as GroupsEngagementStats, false)).not.toThrow();
    const cards = buildEngagementStatCards(staleShape as GroupsEngagementStats, false);
    expect(cards[0]).toMatchObject({ label: 'Active Members', value: 12 });
    expect(cards[0].subLine).toMatch(/^Updated /);
    expect(cards[0].subLine).not.toContain('across');
  });
});

describe('resolveTypeDisplay', () => {
  it('returns "SIG | {category}" for a SIG with a category', () => {
    const result = resolveTypeDisplay({
      behavioralClass: 'special-interest-group',
      category: 'Marketing Mailing List',
      classDisplay: { label: 'Special Interest Group' },
    });
    expect(result).toBe('SIG | Marketing Mailing List');
  });

  it('falls back to the class label for a SIG without a category', () => {
    const result = resolveTypeDisplay({ behavioralClass: 'special-interest-group', classDisplay: { label: 'Special Interest Group' } });
    expect(result).toBe('Special Interest Group');
  });

  it('returns the class label for a non-SIG behavioral class', () => {
    const result = resolveTypeDisplay({ behavioralClass: 'working-group', category: 'Anything', classDisplay: { label: 'Working Groups' } });
    expect(result).toBe('Working Groups');
  });

  it('returns "Other" when classDisplay is absent', () => {
    const result = resolveTypeDisplay({ behavioralClass: 'working-group', category: 'Anything' });
    expect(result).toBe('Other');
  });
});

describe('getCommitteeMailingListLink', () => {
  const list = (uid: string, name: string) => ({ uid, group_name: name });

  it('is null when no mailing lists were enriched onto the committee', () => {
    expect(getCommitteeMailingListLink({ uid: 'c1', is_foundation: false })).toBeNull();
    expect(getCommitteeMailingListLink({ uid: 'c1', is_foundation: false, mailing_lists: [] })).toBeNull();
  });

  it("links a single list to its detail page using the committee's tier and project slug", () => {
    expect(getCommitteeMailingListLink({ uid: 'c1', is_foundation: false, project_slug: 'synthetic-proj', mailing_lists: [list('ml-1', 'dev')] })).toEqual({
      commands: ['/', 'project', 'mailing-lists', 'ml-1'],
      queryParams: { project: 'synthetic-proj' },
      target: 'list',
      label: 'dev',
    });
    expect(getCommitteeMailingListLink({ uid: 'c1', is_foundation: true, mailing_lists: [list('ml-1', 'dev')] })?.commands).toEqual([
      '/',
      'foundation',
      'mailing-lists',
      'ml-1',
    ]);
  });

  it('labels with the title, then group name, and is null when the name is unknown', () => {
    const label = (ml: { uid: string; group_name: string; title?: string }) =>
      getCommitteeMailingListLink({ uid: 'c1', is_foundation: false, mailing_lists: [ml] })?.label;
    expect(label({ uid: 'ml-1', group_name: 'dev', title: 'Developers' })).toBe('Developers');
    expect(label({ uid: 'ml-1', group_name: 'dev', title: '' })).toBe('dev');
    expect(label({ uid: 'ml-1', group_name: '' })).toBeNull();
  });

  it('links several lists to the group page', () => {
    expect(getCommitteeMailingListLink({ uid: 'c1', is_foundation: true, mailing_lists: [list('ml-1', 'a'), list('ml-2', 'b')] })).toEqual({
      commands: ['/', 'foundation', 'groups', 'c1'],
      queryParams: null,
      target: 'group',
      label: '2 mailing lists',
    });
  });

  it('falls back to the flat paths when the tier is unknown', () => {
    expect(getCommitteeMailingListLink({ uid: 'c1', mailing_lists: [list('ml-1', 'dev')] })?.commands).toEqual(['/mailing-lists', 'ml-1']);
    expect(getCommitteeMailingListLink({ uid: 'c1', mailing_lists: [list('a', 'a'), list('b', 'b')] })?.commands).toEqual(['/groups', 'c1']);
  });
});

describe('getEditableCommitteeCategories', () => {
  it('returns the persona set unchanged when the current category is already in it', () => {
    expect(getEditableCommitteeCategories('board-member', 'Board')).toEqual(getSelectableCommitteeCategories('board-member'));
  });

  it('prepends the current category when the persona set excludes it', () => {
    const options = getEditableCommitteeCategories('maintainer', 'Board');

    expect(options[0]).toEqual({ label: 'Board', value: 'Board' });
    expect(options).toHaveLength(getSelectableCommitteeCategories('maintainer').length + 1);
  });

  it('adds nothing when there is no current category', () => {
    expect(getEditableCommitteeCategories('maintainer', undefined)).toEqual(getSelectableCommitteeCategories('maintainer'));
  });
});

describe('buildParentCommitteeOptions', () => {
  const groups = [
    { uid: 'a', name: 'A' },
    { uid: 'b', name: 'B', parent_uid: 'a' },
    { uid: 'c', name: 'C' },
  ] as Committee[];

  it('leads with the null "No Parent" choice and keeps only top-level groups', () => {
    expect(buildParentCommitteeOptions(groups, undefined, 'Group')).toEqual([
      { label: 'No Parent Group', value: null },
      { label: 'A', value: 'a' },
      { label: 'C', value: 'c' },
    ]);
  });

  it('excludes the group being edited', () => {
    expect(buildParentCommitteeOptions(groups, 'a', 'Group').map((option) => option.value)).toEqual([null, 'c']);
  });
});

describe('getGroupEditLink', () => {
  it('uses the tier-aware route and carries the project slug', () => {
    const link = getGroupEditLink({ uid: 'g-1', is_foundation: false, project_slug: 'kubernetes' });

    expect(link.commands).toEqual(getGroupCommands({ uid: 'g-1', is_foundation: false }, 'edit'));
    expect(link.queryParams).toEqual({ project: 'kubernetes' });
  });

  it('falls back to the flat edit path with no query params for an unenriched payload', () => {
    expect(getGroupEditLink({ uid: 'g-1' })).toEqual({ commands: ['/groups', 'g-1', 'edit'], queryParams: {} });
  });
});

describe('getGroupChannels', () => {
  const base = { uid: 'c1', is_foundation: false };

  it('is empty without a mailing list or chat channel', () => {
    expect(getGroupChannels(base)).toEqual([]);
  });

  it('mails the address when the group has one, named by the address', () => {
    expect(getGroupChannels({ ...base, mailing_list: 'dev@lists.example.org' })).toEqual([
      expect.objectContaining({ kind: 'mailing-list', tooltip: 'dev@lists.example.org', href: 'mailto:dev@lists.example.org', newTab: false, link: null }),
    ]);
  });

  it('links the list in the app instead of mailing an address that is unsafe in a mailto link', () => {
    const [channel] = getGroupChannels({ ...base, mailing_list: 'dev?cc=x@lists.example.org', mailing_lists: [{ uid: 'ml-1', group_name: 'dev' }] });
    expect(channel).toEqual(expect.objectContaining({ href: '/project/mailing-lists/ml-1', tooltip: 'dev' }));
  });

  it('links an associated list in the app, named by the list', () => {
    const [channel] = getGroupChannels({ ...base, mailing_lists: [{ uid: 'ml-1', group_name: 'dev' }] });
    expect(channel).toEqual(
      expect.objectContaining({ kind: 'mailing-list', tooltip: 'dev', ariaLabel: 'Mailing list: dev', href: '/project/mailing-lists/ml-1' })
    );
    expect(channel.link?.commands).toEqual(['/', 'project', 'mailing-lists', 'ml-1']);
  });

  it('tells Slack, Discord and other chat apart by host, after the mailing list', () => {
    const kinds = (chat: string) => getGroupChannels({ ...base, mailing_list: 'a@lists.example.org', chat_channel: chat }).map((c) => c.kind);
    expect(kinds('https://acme.slack.com/archives/C1')).toEqual(['mailing-list', 'slack']);
    expect(kinds('https://discord.gg/abc')).toEqual(['mailing-list', 'discord']);
    expect(kinds('https://chat.example.org/room')).toEqual(['mailing-list', 'chat']);
  });

  it('shows no chat button for an invalid chat URL', () => {
    expect(getGroupChannels({ ...base, chat_channel: 'javascript:alert(1)' })).toEqual([]);
  });
});

describe('canGroupGrantSocialListening', () => {
  it('is true only for Board groups', () => {
    expect(canGroupGrantSocialListening('Board')).toBe(true);
    expect(canGroupGrantSocialListening('Working Group')).toBe(false);
    expect(canGroupGrantSocialListening(undefined)).toBe(false);
  });
});

describe('splitGroupName', () => {
  it.each([
    ['Docs', { nameLead: '', nameLast: 'Docs' }],
    ['Docs Working Group', { nameLead: 'Docs Working ', nameLast: 'Group' }],
    ['  Docs WG  ', { nameLead: 'Docs ', nameLast: 'WG' }],
  ])('splits %j before its last word', (name, parts) => {
    expect(splitGroupName(name)).toEqual(parts);
  });
});

describe('getViewerGroupRoleLabel (#7894)', () => {
  it.each([
    [{ viewer_is_formation_manager: true, my_role: 'Member' as const }, 'Manager'],
    [{ viewer_is_formation_manager: true }, 'Manager'],
    [{ my_role: 'Member' as const }, 'Member'],
    [{}, ''],
  ])('labels %o as %s', (group, label) => {
    expect(getViewerGroupRoleLabel(group)).toBe(label);
  });
});

describe('getGroupRoleLabel', () => {
  it.each([
    [CommitteeMemberRole.CHAIR, 'Chair'],
    ['Member' as const, 'Member'],
    [CommitteeMemberRole.NONE, 'Member'],
    [undefined, ''],
  ])('labels %s as "%s"', (role, label) => {
    expect(getGroupRoleLabel(role)).toBe(label);
  });
});

describe('getMissingStagedMemberDetails', () => {
  it.each([
    ['nothing for a named member of an open group', { first_name: 'Ada', last_name: 'Lovelace' }, false, []],
    ['the name when one part is missing', { first_name: 'Ada', last_name: ' ' }, false, ['first and last name']],
    [
      'the name, then the voting group requirements',
      { first_name: null, last_name: null },
      true,
      ['first and last name', 'company name and HTTPS website', 'role', 'voting status'],
    ],
  ])('returns %s', (_case, member, voting, expected) => {
    expect(getMissingStagedMemberDetails(member, { enable_voting: voting, business_email_required: false })).toEqual(expected);
  });
});

describe('buildStagedMemberBatches', () => {
  it('splits by notification choice and size, and drops staging fields', () => {
    const members = [
      { email: 'a@acme.example', createOptions: { skipNotification: true }, isSelfAddition: true },
      { email: 'b@acme.example' },
      { email: 'c@acme.example', importSource: 'csv' as const, pendingInviteUids: ['i-1'] },
      { email: 'd@acme.example' },
    ];

    expect(buildStagedMemberBatches(members, 2)).toEqual([
      { skipNotification: false, rows: [{ email: 'b@acme.example' }, { email: 'c@acme.example' }] },
      { skipNotification: false, rows: [{ email: 'd@acme.example' }] },
      { skipNotification: true, rows: [{ email: 'a@acme.example' }] },
    ]);
  });
});

describe('getGroupCreatedToast', () => {
  it.each([
    [0, true, 0, 'dark', '“TSC” · no members yet'],
    [1, true, 0, 'dark', '“TSC” · 1 member added'],
    [3, true, 1, 'warning', '“TSC” · 1 member couldn’t be added'],
    [2, false, 2, 'warning', '“TSC” · the mailing list couldn’t be linked · 2 members couldn’t be added'],
  ])('describes %i staged, linked %s, %i failed', (total, linked, failed, variant, description) => {
    expect(getGroupCreatedToast('TSC', total, linked, failed)).toMatchObject({ variant, description });
  });

  it('tells the user to link again when the list changed after it was picked', () => {
    expect(getGroupCreatedToast('TSC', 0, false, 0, true)).toMatchObject({
      variant: 'warning',
      description: '“TSC” · the mailing list changed after it was picked, so it wasn’t linked — link it again from the group settings',
    });
  });
});

describe('getSelectableMeetingCommittees', () => {
  const MANAGEABLE = { uid: 'committee-manageable', writer: true };
  const READ_ONLY = { uid: 'committee-read-only', writer: false };
  const NO_FLAG = { uid: 'committee-no-flag' };

  it.each([
    ['keeps manageable groups only', [MANAGEABLE, READ_ONLY], [], [MANAGEABLE.uid]],
    ['treats a missing writer flag as not manageable', [MANAGEABLE, NO_FLAG], [], [MANAGEABLE.uid]],
    ['keeps a group the caller cannot manage when it is kept', [MANAGEABLE, READ_ONLY], [READ_ONLY.uid], [MANAGEABLE.uid, READ_ONLY.uid]],
    ['keeps a kept group that has no writer flag', [NO_FLAG], [NO_FLAG.uid], [NO_FLAG.uid]],
    ['ignores kept uids that are not in the options', [MANAGEABLE], ['committee-elsewhere'], [MANAGEABLE.uid]],
    ['offers everything when every group is manageable', [MANAGEABLE], [], [MANAGEABLE.uid]],
    ['offers nothing for an empty project', [], [READ_ONLY.uid], []],
  ])('%s', (_name, options, kept, expected) => {
    expect(getSelectableMeetingCommittees(options, kept).map((committee) => committee.uid)).toEqual(expected);
  });

  it('keeps the options order', () => {
    const second = { uid: 'committee-second', writer: true };
    expect(getSelectableMeetingCommittees([second, READ_ONLY, MANAGEABLE], [READ_ONLY.uid]).map((committee) => committee.uid)).toEqual([
      second.uid,
      READ_ONLY.uid,
      MANAGEABLE.uid,
    ]);
  });
});

describe('getCommitteeMemberPermissionLabel', () => {
  it.each([
    ['manage', false, 'Manager'],
    ['manage', true, 'Manager (inherited)'],
    ['review', false, 'Reviewer'],
    ['review', true, 'Reviewer (inherited)'],
    ['member', false, 'Member'],
    ['member', true, 'Member'],
  ] as const)('labels %s (inherited: %s) as %s', (level, inherited, expected) => {
    expect(getCommitteeMemberPermissionLabel(level, inherited)).toBe(expected);
  });
});

describe('getCommitteeMemberPermissionTooltip', () => {
  it.each([
    ['manage', true, COMMITTEE_INHERITED_PERMISSION_TOOLTIP],
    ['review', true, COMMITTEE_INHERITED_PERMISSION_TOOLTIP],
    ['manage', false, ''],
    ['review', false, ''],
    ['member', false, ''],
  ] as const)('explains %s (inherited: %s) with %j', (level, inherited, expected) => {
    expect(getCommitteeMemberPermissionTooltip({ level, inherited })).toBe(expected);
  });

  it('explains that the permission comes from the project or foundation, not the group', () => {
    expect(COMMITTEE_INHERITED_PERMISSION_TOOLTIP).toContain('project or foundation permissions');
    expect(COMMITTEE_INHERITED_PERMISSION_TOOLTIP).toContain("doesn't grant a permission");
  });
});

describe('sortCommitteeTableRows', () => {
  const memberRow = (overrides: Partial<CommitteeMember>): CommitteeTableRow => ({ rowType: 'member', data: member(overrides) });
  const inviteRow = (overrides: Partial<CommitteeInvite>): CommitteeTableRow => ({
    rowType: 'invite',
    data: {
      uid: 'invite-1',
      committee_uid: 'cmte-1',
      invitee_email: 'invitee@example.com',
      status: 'pending',
      created_at: '2024-01-01T00:00:00Z',
      ...overrides,
    },
  });
  const uids = (rows: CommitteeTableRow[]): string[] => rows.map((row) => row.data.uid);

  const ada = memberRow({
    uid: 'ada',
    first_name: 'ada',
    last_name: 'Example',
    email: 'zed@example.com',
    username: 'auth0|ada',
    organization: { name: 'Example Org B' },
    role: { name: CommitteeMemberRole.LEAD },
    voting: { status: CommitteeMemberVotingStatus.VOTING_REP },
  } as Partial<CommitteeMember>);
  const ben = memberRow({
    uid: 'ben',
    first_name: 'Ben',
    last_name: 'Sample',
    email: 'amy@example.com',
    username: 'auth0|ben',
    organization: { name: 'example org a' },
    role: { name: CommitteeMemberRole.CHAIR },
    voting: { status: CommitteeMemberVotingStatus.OBSERVER },
  } as Partial<CommitteeMember>);
  const blank = memberRow({
    uid: 'blank',
    first_name: '',
    last_name: '',
    email: '',
    username: 'auth0|blank',
    organization: undefined,
    role: { name: CommitteeMemberRole.NONE },
    voting: { status: CommitteeMemberVotingStatus.NONE },
  } as Partial<CommitteeMember>);
  const rows = [blank, ada, ben];

  it('returns the rows unchanged when no sort is picked', () => {
    expect(sortCommitteeTableRows(rows, null, committee())).toBe(rows);
  });

  it.each([
    ['name', ['ada', 'ben', 'blank'], ['ben', 'ada', 'blank']],
    ['email', ['ben', 'ada', 'blank'], ['ada', 'ben', 'blank']],
    ['organization', ['ben', 'ada', 'blank'], ['ada', 'ben', 'blank']],
    ['role', ['ben', 'ada', 'blank'], ['ada', 'ben', 'blank']],
    ['votingStatus', ['ben', 'ada', 'blank'], ['ada', 'ben', 'blank']],
  ] as const)('sorts by %s case-insensitively, keeping empty values last in both directions', (field, asc, desc) => {
    expect(uids(sortCommitteeTableRows(rows, { field, direction: 'asc' }, committee()))).toEqual(asc);
    expect(uids(sortCommitteeTableRows(rows, { field, direction: 'desc' }, committee()))).toEqual(desc);
  });

  it('sorts by the permission label shown in the table', () => {
    const group = committee({
      writers: [{ username: 'auth0|ben', email: 'amy@example.com', name: 'Ben Sample' }],
      inherited_auditors: [{ username: 'auth0|ada', email: 'zed@example.com', name: 'Ada Example' }],
    } as Partial<Committee>);
    expect(uids(sortCommitteeTableRows(rows, { field: 'permission', direction: 'asc' }, group))).toEqual(['ben', 'blank', 'ada']);
    expect(uids(sortCommitteeTableRows(rows, { field: 'permission', direction: 'desc' }, group))).toEqual(['ada', 'blank', 'ben']);
  });

  it('keeps the incoming order for ties', () => {
    const first = memberRow({ uid: 'first', organization: { name: 'Same Org' } } as Partial<CommitteeMember>);
    const second = memberRow({ uid: 'second', organization: { name: 'same org' } } as Partial<CommitteeMember>);
    expect(uids(sortCommitteeTableRows([first, second], { field: 'organization', direction: 'desc' }, committee()))).toEqual(['first', 'second']);
  });

  it('keeps pending invitations after members and sorts them within their group', () => {
    const inviteB = inviteRow({ uid: 'invite-b', invitee_email: 'b@example.com', role: CommitteeMemberRole.CHAIR });
    const inviteA = inviteRow({ uid: 'invite-a', invitee_email: 'A@example.com', role: CommitteeMemberRole.NONE });
    const mixed = [inviteB, ada, inviteA, ben];

    expect(uids(sortCommitteeTableRows(mixed, { field: 'email', direction: 'asc' }, committee()))).toEqual(['ben', 'ada', 'invite-a', 'invite-b']);
    expect(uids(sortCommitteeTableRows(mixed, { field: 'email', direction: 'desc' }, committee()))).toEqual(['ada', 'ben', 'invite-b', 'invite-a']);
    expect(uids(sortCommitteeTableRows(mixed, { field: 'role', direction: 'desc' }, committee()))).toEqual(['ada', 'ben', 'invite-b', 'invite-a']);
    expect(uids(sortCommitteeTableRows(mixed, { field: 'name', direction: 'asc' }, committee()))).toEqual(['ada', 'ben', 'invite-b', 'invite-a']);
  });
});

describe('seedGroupSettings', () => {
  it('trims the name and description, and defaults visibility, join mode and toggles', () => {
    const seeded = seedGroupSettings({ uid: 'g1', name: ' Docs ', description: 'Notes\n', category: 'Working Group', enable_voting: true } as Committee);
    expect(seeded).toMatchObject({
      name: 'Docs',
      description: 'Notes',
      parent_uid: '',
      member_visibility: CommitteeMemberVisibility.HIDDEN,
      join_mode: 'invite_only',
      enable_voting: true,
      public: false,
      chat_channel: '',
      repository: '',
      website: '',
    });
  });
});

describe('buildGroupSettingsChanges', () => {
  const seeded = seedGroupSettings({ uid: 'g1', name: 'Docs', category: 'Working Group', parent_uid: 'p1', website: 'https://docs.example.org' } as Committee);
  const cases: [string, Record<string, unknown>, Record<string, unknown>][] = [
    ['nothing changed', {}, {}],
    ['a padded rename, trimmed', { name: '  Docs WG ' }, { name: 'Docs WG' }],
    ['whitespace-only description edits as no change', { description: '   ' }, {}],
    ['an empty parent detaches the group', { parent_uid: '' }, { parent_uid: null }],
    ['an empty type is never sent', { category: '' }, {}],
    ['a toggled feature', { enable_voting: true }, { enable_voting: true }],
    ['social listening is off for a non-Board type', { members_can_view_social_listening: true }, {}],
    ['a padded link, trimmed with a lowercase scheme', { chat_channel: ' HTTPS://chat.example.org/c ' }, { chat_channel: 'https://chat.example.org/c' }],
    ['an emptied link clears it', { website: ' ' }, { website: null }],
  ];

  it.each(cases)('%s', (_name, edits, expected) => {
    expect(buildGroupSettingsChanges({ ...seeded, ...edits }, seeded)).toEqual(expected);
  });

  it('keeps social listening for a Board group', () => {
    const board = seedGroupSettings({ uid: 'g1', name: 'Board', category: 'Board' } as Committee);
    expect(buildGroupSettingsChanges({ ...board, members_can_view_social_listening: true }, board)).toEqual({ members_can_view_social_listening: true });
  });
});

describe('withFollowedDisplayName', () => {
  const cases: [string, Partial<Committee>, Record<string, unknown>, Record<string, unknown>][] = [
    [
      'follows a rename when the display name mirrors the name',
      { name: 'Docs', display_name: 'Docs' },
      { name: 'Docs WG' },
      { name: 'Docs WG', display_name: 'Docs WG' },
    ],
    ['follows a rename when there is no display name', { name: 'Docs' }, { name: 'Docs WG' }, { name: 'Docs WG', display_name: 'Docs WG' }],
    ['keeps a distinct display name', { name: 'Docs', display_name: 'Documentation' }, { name: 'Docs WG' }, { name: 'Docs WG' }],
    ['leaves changes without a rename alone', { name: 'Docs', display_name: 'Docs' }, { public: true }, { public: true }],
  ];

  it.each(cases)('%s', (_name, current, changes, expected) => {
    expect(withFollowedDisplayName(changes, current as Committee)).toEqual(expected);
  });
});

describe('toGroupRosterRow', () => {
  const engagement: CommitteeMemberEngagementRowView = {
    row: { uid: 'mem-1', attended: 1, invited: 4, rate: 0.25, classification: 'Low', role: 'Chair', voting_status: 'Voting Rep', committee_meetings: 4 },
    meetingsLabel: '1/4',
    context: 'Chair — attended 1 of 4 invited meetings',
    severity: 'warn',
  };

  it('maps a voting rep with a company site, real engagement and a direct manager grant', () => {
    const row = toGroupRosterRow(
      committee({ writers: [grantee] }),
      member({
        organization: { name: 'Acme', website: 'https://acme.example' },
        role: { name: CommitteeMemberRole.CHAIR },
        voting: { status: CommitteeMemberVotingStatus.VOTING_REP },
      } as Partial<CommitteeMember>),
      engagement,
      true
    );
    expect(row).toMatchObject({
      name: 'Jordan Doe',
      email: 'jdoe@example.com',
      company: 'Acme',
      companyUrl: 'https://acme.example',
      role: 'Chair',
      votingStatus: 'Voting Rep',
      votingTone: 'success',
      meetings: '1/4',
      engagement: 'Low',
      engagementTone: 'warning',
      engagementContext: 'Chair — attended 1 of 4 invited meetings',
      permission: 'Manager',
      permissionTone: 'success',
      permissionTooltip: '',
    });
  });

  it('shows a member with no company as "Individual" with no link (#7730)', () => {
    const organization = { name: 'Individual - No Account', website: 'http://placeholder.example' };
    const row = toGroupRosterRow(committee(), member({ organization } as Partial<CommitteeMember>), engagement, true);
    expect(row).toMatchObject({ company: 'Individual', companyUrl: null });
  });

  it('explains an inherited manager grant in the permission tooltip (#7277)', () => {
    const row = toGroupRosterRow(committee({ inherited_writers: [grantee] }), member(), engagement, true);
    expect(row).toMatchObject({
      permission: 'Manager (inherited)',
      permissionTone: 'success',
      permissionTooltip: COMMITTEE_INHERITED_PERMISSION_TOOLTIP,
    });
  });

  it('blanks the None role, falls back for missing data and drops the tag when engagement is degraded', () => {
    const row = toGroupRosterRow(
      committee(),
      member({
        first_name: '',
        last_name: '',
        organization: { name: '', website: 'javascript:alert(1)' },
        role: { name: CommitteeMemberRole.NONE },
      } as Partial<CommitteeMember>),
      engagement,
      false
    );
    expect(row).toMatchObject({
      name: '-',
      company: '',
      companyUrl: null,
      role: '',
      votingStatus: '—',
      votingTone: 'neutral',
      engagement: null,
      engagementTone: 'neutral',
      permission: 'Member',
      permissionTone: 'neutral',
    });
  });
});
