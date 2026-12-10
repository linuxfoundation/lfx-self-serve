// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { OrgAllEmployeeRow } from '../interfaces';
import { computeOrgAllEmployeeStats, orgAllEmployeeCountKey } from './org-people-stats.utils';

function row(personKey: string, over: Partial<OrgAllEmployeeRow> = {}): OrgAllEmployeeRow {
  return {
    personKey,
    lfid: null,
    lfUsername: null,
    cdpMemberId: null,
    name: personKey,
    firstName: null,
    lastName: null,
    title: null,
    email: null,
    avatarUrl: null,
    sources: ['snowflake'],
    seatsCount: 0,
    boardSeatsCount: 0,
    committeeSeatsCount: 0,
    keyContactRoles: [],
    commitsCount: 0,
    codeActivitiesCount: 0,
    eventsCount: 0,
    coursesCount: 0,
    engagedFoundationIds: [],
    ...over,
  };
}

const ACME = { accountId: '001000000000000AAA', name: 'Acme' };
const ACME_LABS = { accountId: '001000000000000BBB', name: 'Acme Labs' };

describe('computeOrgAllEmployeeStats', () => {
  // lfx-self-serve#4160 — the code tile counts Code Contributors whatever count the table shows.
  it('counts people with any code contribution on the code tile, not only the ones with a commit', () => {
    const stats = computeOrgAllEmployeeStats([
      row('committer', { commitsCount: 3, codeActivitiesCount: 5 }),
      // Reviews only: the commits measure shows 0 for them, yet they are a code contributor.
      row('reviewer', { commitsCount: 0, codeActivitiesCount: 2 }),
      row('attendee', { eventsCount: 1 }),
    ]);

    expect(stats).toEqual({ activeInOss: 3, inGovernance: 0, codeContributors: 2, eventAttendees: 1, trainees: 0 });
  });

  it('counts a person listed at two companies of a family once on every card', () => {
    const stats = computeOrgAllEmployeeStats([
      row('lfid-1', { organization: ACME, seatsCount: 1, codeActivitiesCount: 4 }),
      row('lfid-1', { organization: ACME_LABS, eventsCount: 2, coursesCount: 1 }),
      row('lfid-2', { organization: ACME_LABS, codeActivitiesCount: 1 }),
    ]);

    expect(stats).toEqual({ activeInOss: 2, inGovernance: 1, codeContributors: 2, eventAttendees: 1, trainees: 1 });
  });

  it('counts a live-only person keyed by their LF username once across companies', () => {
    const stats = computeOrgAllEmployeeStats([
      row('live-user', { organization: ACME, lfUsername: 'jdoe', sources: ['committee'], seatsCount: 1 }),
      row('live-user', { organization: ACME_LABS, lfUsername: 'jdoe', sources: ['board'], seatsCount: 1 }),
    ]);

    expect(stats.inGovernance).toBe(1);
  });

  it('counts a live-only person keyed by an address once per company', () => {
    const stats = computeOrgAllEmployeeStats([
      row('live-address', { organization: ACME, sources: ['committee'], seatsCount: 1 }),
      row('live-address', { organization: ACME_LABS, sources: ['committee'], seatsCount: 1 }),
    ]);

    expect(stats.inGovernance).toBe(2);
  });
});

describe('orgAllEmployeeCountKey', () => {
  it.each([
    ['a warehouse row in a roll-up', row('lfid-1', { organization: ACME }), 'lfid-1'],
    ['a live row with a username in a roll-up', row('live-user', { organization: ACME, lfUsername: 'jdoe' }), 'live-user'],
    ['a live row without a username in a roll-up', row('live-address', { organization: ACME }), `${ACME.accountId}:live-address`],
    ['a live row without a username on one company', row('live-address'), 'live-address'],
  ])('keys %s', (_label, input, expected) => {
    expect(orgAllEmployeeCountKey(input)).toBe(expected);
  });
});
