// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MembershipTierClass,
  OrgLensFoundationProject,
  OrgLensFoundationRow,
  OrgLensFoundationsAndProjectsResponse,
  OrgLensFoundationsRawRow,
  OrgLensFoundationsStatStrip,
  OrgLensMeetingTypeCounts,
  OrgLensMembershipAvailability,
} from '@lfx-one/shared/interfaces';

/** A row's meetings this week by type; Outside LF rows count none, as the tile does. `total` is the sum of the types, as the tile's is. */
function toMeetingCounts(raw: OrgLensFoundationsRawRow, isLfRow: boolean): OrgLensMeetingTypeCounts {
  const board = isLfRow ? (raw.MEETINGS_THIS_WEEK_BOARD ?? 0) : 0;
  const technical = isLfRow ? (raw.MEETINGS_THIS_WEEK_TECHNICAL ?? 0) : 0;
  const marketing = isLfRow ? (raw.MEETINGS_THIS_WEEK_MARKETING ?? 0) : 0;
  const workingGroup = isLfRow ? (raw.MEETINGS_THIS_WEEK_WORKING_GROUP ?? 0) : 0;
  const other = isLfRow ? (raw.MEETINGS_THIS_WEEK_OTHER ?? 0) : 0;
  return { total: board + technical + marketing + workingGroup + other, board, technical, marketing, workingGroup, other };
}

/**
 * Shapes the joined foundations and projects rows of one company into the Overview response: the same shaping for an
 * account company and a CDP company, so the two differ only in their key, their source tables and `membership`.
 *
 * `maintainerRoles` is `null` when the roles table is missing: every LF project's count is then unavailable (`null`).
 * With `membership.available` false the membership figures are `null` on the wire (member-foundations total, Company
 * Role, Voting Status): never 0, "Non-Member" or a dash, which would read as a measured "not a member".
 */
export function shapeOrgLensFoundationsResponse(
  companyKey: string,
  rawRows: OrgLensFoundationsRawRow[],
  maintainerRoles: ReadonlyMap<string, number> | null,
  membership: OrgLensMembershipAvailability
): OrgLensFoundationsAndProjectsResponse {
  const accountName = rawRows[0].ACCOUNT_NAME ?? 'Unknown Account';

  // Group rows by foundation_id; the first raw row per foundation_id
  // carries the foundation-level columns. SQL ORDER BY preserves the
  // foundation sort + commits DESC inside each foundation.
  const rowsByFoundation = new Map<string, OrgLensFoundationRow>();

  // Stat-strip running totals.
  const tierBreakdown: Partial<Record<MembershipTierClass, number>> = {};
  let foundationsTotal = 0;
  let projectsLeading = 0;
  let projectsContributing = 0;
  let projectsParticipating = 0;
  let projectsSilent = 0;
  let boardMembers = 0;
  let committeeMembers = 0;
  let mtwBoard = 0;
  let mtwTechnical = 0;
  let mtwMarketing = 0;
  let mtwWorkingGroup = 0;
  let mtwOther = 0;

  for (const raw of rawRows) {
    let row = rowsByFoundation.get(raw.FOUNDATION_ID);
    if (!row) {
      // Normalize the Outside-LF umbrella row's slug at the wire boundary.
      // dbt emits FOUNDATION_ID='__outside_lf__' and FOUNDATION_SLUG also
      // equal to '__outside_lf__' (literal sentinel string, NOT null) for
      // the umbrella row. The wire value MUST be the kebab-case slug
      // 'outside-lf'. We force this for any row_kind='outside_lf'
      // regardless of what dbt sends — the sentinel is an internal
      // implementation detail and MUST NOT leak into testids, telemetry
      // payloads, or future routing keys.
      const foundationSlug = raw.ROW_KIND === 'outside_lf' ? 'outside-lf' : (raw.FOUNDATION_SLUG ?? raw.FOUNDATION_ID);
      row = {
        foundationId: raw.FOUNDATION_ID,
        foundationSlug,
        foundationName: raw.FOUNDATION_NAME,
        foundationLogoUrl: raw.FOUNDATION_LOGO_URL,
        rowKind: raw.ROW_KIND,
        membershipTierClass: raw.MEMBERSHIP_TIER_CLASS,
        membershipTierDisplayName: raw.MEMBERSHIP_TIER_DISPLAY_NAME,
        projectCount: raw.PROJECT_COUNT_LF ?? 0,
        badges: {
          orgRole: membership.available ? raw.ORG_ROLE : null,
          votingStatus: membership.available ? raw.VOTING_STATUS : null,
          // Outside LF emits NULL bucket → render em-dash.
          governanceParticipation: raw.GOVERNANCE_PARTICIPATION_BUCKET ?? '—',
          governanceAttendancePct: raw.GOVERNANCE_ATTENDANCE_PCT,
        },
        governanceSeats: {
          boardMember: (raw.BOARD_MEMBER_SEAT_COUNT ?? 0) > 0,
          committeeMember: (raw.COMMITTEE_MEMBER_SEAT_COUNT ?? 0) > 0,
        },
        meetingsThisWeek: toMeetingCounts(raw, raw.ROW_KIND !== 'outside_lf'),
        projects: [],
      };
      rowsByFoundation.set(raw.FOUNDATION_ID, row);

      // Foundations tile: count member foundations only.
      if (row.rowKind === 'member' && row.membershipTierClass) {
        foundationsTotal += 1;
        tierBreakdown[row.membershipTierClass] = (tierBreakdown[row.membershipTierClass] ?? 0) + 1;
      }

      // Governance + meetings tiles: LF foundations only.
      // Outside-LF emits zero from dbt, but skip to be explicit.
      if (row.rowKind !== 'outside_lf') {
        boardMembers += raw.BOARD_MEMBER_SEAT_COUNT ?? 0;
        committeeMembers += raw.COMMITTEE_MEMBER_SEAT_COUNT ?? 0;
        mtwBoard += raw.MEETINGS_THIS_WEEK_BOARD ?? 0;
        mtwTechnical += raw.MEETINGS_THIS_WEEK_TECHNICAL ?? 0;
        mtwMarketing += raw.MEETINGS_THIS_WEEK_MARKETING ?? 0;
        mtwWorkingGroup += raw.MEETINGS_THIS_WEEK_WORKING_GROUP ?? 0;
        mtwOther += raw.MEETINGS_THIS_WEEK_OTHER ?? 0;
      }
    }

    if (raw.PROJECT_ID && raw.PROJECT_INFLUENCE_MAX_BUCKET) {
      const projectRoles = maintainerRoles === null ? null : (maintainerRoles.get(raw.PROJECT_ID) ?? 0);
      const project: OrgLensFoundationProject = {
        projectId: raw.PROJECT_ID,
        projectSlug: raw.PROJECT_SLUG ?? raw.PROJECT_ID,
        projectName: raw.PROJECT_NAME ?? raw.PROJECT_ID,
        isLfProject: raw.PROJECT_IS_LF_PROJECT === true,
        influence: raw.PROJECT_INFLUENCE_MAX_BUCKET,
        maintainers: raw.PROJECT_IS_LF_PROJECT === true ? projectRoles : 0,
        contributors: raw.PROJECT_CONTRIBUTORS_COUNT ?? 0,
        collaborators: raw.PROJECT_COLLABORATORS_COUNT ?? 0,
        commits: raw.PROJECT_COMMITS_COUNT ?? 0,
      };
      row.projects.push(project);

      // Projects tile: count every project on every row (including
      // Outside-LF) per the influence bucket.
      switch (project.influence) {
        case 'Leading':
          projectsLeading += 1;
          break;
        case 'Contributing':
          projectsContributing += 1;
          break;
        case 'Participating':
          projectsParticipating += 1;
          break;
        case 'Silent':
          projectsSilent += 1;
          break;
      }
    }
  }

  const rows = Array.from(rowsByFoundation.values());

  const statStrip: OrgLensFoundationsStatStrip = {
    foundations: { total: membership.available ? foundationsTotal : null, breakdown: tierBreakdown },
    projects: {
      total: projectsLeading + projectsContributing + projectsParticipating + projectsSilent,
      leading: projectsLeading,
      contributing: projectsContributing,
      participating: projectsParticipating,
      silent: projectsSilent,
    },
    governanceRoles: { total: boardMembers + committeeMembers, boardMembers, committeeMembers },
    meetingsThisWeek: {
      total: mtwBoard + mtwTechnical + mtwMarketing + mtwWorkingGroup + mtwOther,
      board: mtwBoard,
      technical: mtwTechnical,
      marketing: mtwMarketing,
      workingGroup: mtwWorkingGroup,
      other: mtwOther,
    },
  };

  return { accountId: companyKey, accountName, membership, statStrip, rows };
}

/** The response of a company with no foundations or projects: 200 with empty rows, never a 404. */
export function emptyOrgLensFoundationsResponse(companyKey: string, membership: OrgLensMembershipAvailability): OrgLensFoundationsAndProjectsResponse {
  return {
    accountId: companyKey,
    accountName: '',
    membership,
    statStrip: {
      foundations: { total: membership.available ? 0 : null, breakdown: {} },
      projects: { total: 0, leading: 0, contributing: 0, participating: 0, silent: 0 },
      governanceRoles: { total: 0, boardMembers: 0, committeeMembers: 0 },
      meetingsThisWeek: { total: 0, board: 0, technical: 0, marketing: 0, workingGroup: 0, other: 0 },
    },
    rows: [],
  };
}
