// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_LENS_MEMBERSHIP_AVAILABLE, ORG_LENS_MEMBERSHIP_NO_LINKED_ACCOUNT } from '@lfx-one/shared/constants';
import type { OrgLensFoundationsRawRow } from '@lfx-one/shared/interfaces';
import { describe, expect, it } from 'vitest';

import { emptyOrgLensFoundationsResponse, shapeOrgLensFoundationsResponse } from './org-lens-foundations-shape.helper';

function raw(overrides: Partial<OrgLensFoundationsRawRow>): OrgLensFoundationsRawRow {
  return {
    ACCOUNT_ID: 'key',
    ACCOUNT_NAME: 'Acme',
    FOUNDATION_ID: 'f1',
    FOUNDATION_SLUG: 'f-one',
    FOUNDATION_NAME: 'Foundation One',
    FOUNDATION_LOGO_URL: null,
    IS_MEMBER: false,
    IS_OUTSIDE_LF: false,
    MEMBERSHIP_TIER_CLASS: null,
    MEMBERSHIP_TIER_DISPLAY_NAME: null,
    TIER_RANK: null,
    PROJECT_COUNT_LF: 1,
    INFLUENCE_LEADING_COUNT: 0,
    INFLUENCE_CONTRIBUTING_COUNT: 1,
    INFLUENCE_PARTICIPATING_COUNT: 0,
    INFLUENCE_SILENT_COUNT: 0,
    BOARD_MEMBER_SEAT_COUNT: 0,
    COMMITTEE_MEMBER_SEAT_COUNT: 0,
    MEETINGS_THIS_WEEK_TOTAL: 0,
    MEETINGS_THIS_WEEK_BOARD: 0,
    MEETINGS_THIS_WEEK_TECHNICAL: 0,
    MEETINGS_THIS_WEEK_MARKETING: 0,
    MEETINGS_THIS_WEEK_WORKING_GROUP: 0,
    MEETINGS_THIS_WEEK_OTHER: 0,
    GOVERNANCE_ATTENDANCE_PCT: 0.5,
    GOVERNANCE_PARTICIPATION_BUCKET: 'Partial',
    ORG_ROLE: 'Non-Member',
    VOTING_STATUS: '—',
    ROW_KIND: 'non_member',
    PROJECT_ID: 'p1',
    PROJECT_SLUG: 'proj',
    PROJECT_NAME: 'Project',
    PROJECT_IS_LF_PROJECT: true,
    PROJECT_INFLUENCE_MAX_BUCKET: 'Contributing',
    PROJECT_TECHNICAL_INFLUENCE: 'Participating',
    PROJECT_CONTRIBUTORS_COUNT: 3,
    PROJECT_COLLABORATORS_COUNT: 1,
    PROJECT_COMMITS_COUNT: 10,
    ...overrides,
  };
}

describe('shapeOrgLensFoundationsResponse', () => {
  it('an account response keeps its membership figures and says they are available', () => {
    const response = shapeOrgLensFoundationsResponse(
      'acct',
      [raw({ IS_MEMBER: true, ROW_KIND: 'member', MEMBERSHIP_TIER_CLASS: 'Gold', ORG_ROLE: 'Member', VOTING_STATUS: 'Observer' })],
      new Map([['p1', 2]]),
      ORG_LENS_MEMBERSHIP_AVAILABLE,
      new Set()
    );

    expect(response.membership).toEqual({ available: true });
    expect(response.statStrip.foundations).toEqual({ total: 1, breakdown: { Gold: 1 } });
    expect(response.rows[0].badges).toMatchObject({ orgRole: 'Member', votingStatus: 'Observer' });
    expect(response.rows[0].projects[0].maintainers).toBe(2);
  });

  it('a company with no linked account never gets a value that reads as "not a member"', () => {
    const response = shapeOrgLensFoundationsResponse(
      'cdp',
      [raw({ IS_MEMBER: null, ROW_KIND: 'lf_membership_unknown', ORG_ROLE: null, VOTING_STATUS: null })],
      null,
      ORG_LENS_MEMBERSHIP_NO_LINKED_ACCOUNT,
      new Set()
    );

    expect(response.membership).toEqual({ available: false, reason: 'no-linked-account' });
    expect(response.statStrip.foundations.total).toBeNull();
    expect(response.rows[0].rowKind).toBe('lf_membership_unknown');
    expect(response.rows[0].badges.orgRole).toBeNull();
    expect(response.rows[0].badges.votingStatus).toBeNull();
    expect(JSON.stringify(response)).not.toMatch(/Non-Member|Non-member/);
    // The roles table not built yet: an LF project's roles are unavailable, never zero.
    expect(response.rows[0].projects[0].maintainers).toBeNull();
  });

  it('nulls the membership figures even when the rows carry values', () => {
    const response = shapeOrgLensFoundationsResponse(
      'cdp',
      [raw({ ORG_ROLE: 'Member', VOTING_STATUS: 'Voting' })],
      new Map(),
      ORG_LENS_MEMBERSHIP_NO_LINKED_ACCOUNT,
      new Set()
    );

    expect(response.rows[0].badges.orgRole).toBeNull();
    expect(response.rows[0].badges.votingStatus).toBeNull();
  });

  it('marks a TAC/TOC seat only on the foundations named as holding one', () => {
    const response = shapeOrgLensFoundationsResponse(
      'acct',
      [raw({ FOUNDATION_ID: 'f1' }), raw({ FOUNDATION_ID: 'f2' })],
      null,
      ORG_LENS_MEMBERSHIP_AVAILABLE,
      new Set(['f2'])
    );

    expect(response.rows.map((row) => row.governanceSeats.tacTocMember)).toEqual([false, true]);
  });

  it('an empty response is a 200 with no rows; its membership total is null when unknown', () => {
    expect(emptyOrgLensFoundationsResponse('cdp', ORG_LENS_MEMBERSHIP_NO_LINKED_ACCOUNT).statStrip.foundations.total).toBeNull();
    expect(emptyOrgLensFoundationsResponse('acct', ORG_LENS_MEMBERSHIP_AVAILABLE).statStrip.foundations.total).toBe(0);
  });

  it("carries each foundation's meetings this week, which add up to the tile, and none for Outside LF", () => {
    const rows = [
      raw({ FOUNDATION_ID: 'f1', MEETINGS_THIS_WEEK_BOARD: 2, MEETINGS_THIS_WEEK_OTHER: 1 }),
      raw({ FOUNDATION_ID: 'f2', MEETINGS_THIS_WEEK_TECHNICAL: 4 }),
      raw({ FOUNDATION_ID: 'out', ROW_KIND: 'outside_lf', MEETINGS_THIS_WEEK_BOARD: 9 }),
    ];
    const result = shapeOrgLensFoundationsResponse('key', rows, null, ORG_LENS_MEMBERSHIP_AVAILABLE, new Set());
    expect(result.rows.map((r) => r.meetingsThisWeek?.total)).toEqual([3, 4, 0]);
    expect(result.statStrip.meetingsThisWeek.total).toBe(7);
  });

  it('carries the technical influence on its own, while the Projects tile still counts the combined level', () => {
    const rows = [raw({ PROJECT_INFLUENCE_MAX_BUCKET: 'Leading', PROJECT_TECHNICAL_INFLUENCE: 'Participating' })];
    const result = shapeOrgLensFoundationsResponse('key', rows, null, ORG_LENS_MEMBERSHIP_AVAILABLE, new Set());

    expect(result.rows[0].projects[0]).toMatchObject({ influence: 'Leading', technicalInfluence: 'Participating' });
    expect(result.statStrip.projects).toMatchObject({ leading: 1, participating: 0 });
  });

  it('reads a missing technical level as Silent, as lf-dbt does for an unknown one', () => {
    const rows = [raw({ PROJECT_TECHNICAL_INFLUENCE: null })];
    const result = shapeOrgLensFoundationsResponse('key', rows, null, ORG_LENS_MEMBERSHIP_AVAILABLE, new Set());

    expect(result.rows[0].projects[0].technicalInfluence).toBe('Silent');
  });
});
