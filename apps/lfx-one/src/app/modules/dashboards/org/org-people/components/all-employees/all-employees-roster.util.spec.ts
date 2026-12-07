// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgAllEmployeeRow, OrgLensRowOrganization } from '@lfx-one/shared/interfaces';
import { describe, expect, it } from 'vitest';

import { allEmployeeRowKey, reconcileAllEmployeeRows, reconcileAllEmployeeRowsByCompany } from './all-employees-roster.util';

const ACME: OrgLensRowOrganization = { accountId: '001000000000000AAA', name: 'Acme' };
const ACME_LABS: OrgLensRowOrganization = { accountId: '001000000000000BBB', name: 'Acme Labs' };
const ALL_VIEW = { showCurrent: true, showFormer: true, showUnclassified: true };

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

const summary = (rows: OrgAllEmployeeRow[]): string[] =>
  rows.map((r) => `${r.organization?.name ?? '-'}:${r.personKey}:${r.isFormer ? 'former' : 'current'}`).sort();

describe('allEmployeeRowKey', () => {
  it('is the person key for a single organization, so its row ids are unchanged', () => {
    expect(allEmployeeRowKey(row('lfid-1'))).toBe('lfid-1');
  });

  it("prefixes the person key with the row's organization in a family roll-up", () => {
    expect(allEmployeeRowKey(row('lfid-1', { organization: ACME }))).toBe(`${ACME.accountId}:lfid-1`);
    expect(allEmployeeRowKey(row('lfid-1', { organization: ACME }))).not.toBe(allEmployeeRowKey(row('lfid-1', { organization: ACME_LABS })));
  });
});

describe('reconcileAllEmployeeRows', () => {
  it('rejoins a former employee who holds a live seat again, keeping their stored activity', () => {
    const rows = reconcileAllEmployeeRows(
      [row('live-ada', { sources: ['board'], lfUsername: 'ada', seatsCount: 1, boardSeatsCount: 1 })],
      [row('lfid-ada', { lfUsername: 'Ada', isFormer: true, commitsCount: 4 })],
      [],
      ALL_VIEW
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ personKey: 'lfid-ada', isFormer: false, seatsCount: 1, commitsCount: 4, sources: ['snowflake', 'board'] });
  });
});

describe('reconcileAllEmployeeRowsByCompany', () => {
  it('lists someone current at one company and former at another at both', () => {
    const live = [row('lfid-1', { organization: ACME, lfUsername: 'jdoe' })];
    const former = [row('lfid-1', { organization: ACME_LABS, lfUsername: 'jdoe', isFormer: true })];

    expect(summary(reconcileAllEmployeeRowsByCompany(live, former, undefined, ALL_VIEW))).toEqual(['Acme Labs:lfid-1:former', 'Acme:lfid-1:current']);
    // Reconciled across the family, the stored current row would hide the other company's former row.
    expect(summary(reconcileAllEmployeeRows(live, former, [], ALL_VIEW))).toEqual(['Acme:lfid-1:current']);
  });

  it("rejoins a returning employee at their own company only, leaving another company's former row former", () => {
    const live = [row('live-jdoe', { organization: ACME, sources: ['committee'], lfUsername: 'jdoe', seatsCount: 1, committeeSeatsCount: 1 })];
    const former = [
      row('lfid-1', { organization: ACME, lfUsername: 'jdoe', isFormer: true, commitsCount: 2 }),
      row('lfid-1', { organization: ACME_LABS, lfUsername: 'jdoe', isFormer: true, commitsCount: 7 }),
    ];

    const rows = reconcileAllEmployeeRowsByCompany(live, former, undefined, ALL_VIEW);

    expect(summary(rows)).toEqual(['Acme Labs:lfid-1:former', 'Acme:lfid-1:current']);
    expect(rows.find((r) => r.organization === ACME)).toMatchObject({ seatsCount: 1, commitsCount: 2 });
    expect(rows.find((r) => r.organization === ACME_LABS)).toMatchObject({ seatsCount: 0, commitsCount: 7 });
  });

  it("applies each company's off-roster usernames to its own rows only", () => {
    const live = [
      row('live-a', { organization: ACME, sources: ['access'], lfUsername: 'jdoe' }),
      row('live-b', { organization: ACME_LABS, sources: ['access'], lfUsername: 'jdoe' }),
    ];

    const rows = reconcileAllEmployeeRowsByCompany(live, [], { [ACME.accountId]: ['jdoe'] }, ALL_VIEW);

    expect(summary(rows)).toEqual(['Acme Labs:live-b:current']);
  });

  it('keeps the employment view within each company', () => {
    const live = [row('lfid-1', { organization: ACME }), row('lfid-2', { organization: ACME_LABS })];
    const former = [
      row('lfid-3', { organization: ACME_LABS, isFormer: true }),
      row('lfid-4', { organization: ACME_LABS, isFormer: true, isUnclassified: true }),
    ];

    expect(summary(reconcileAllEmployeeRowsByCompany(live, former, undefined, { showCurrent: false, showFormer: true, showUnclassified: false }))).toEqual([
      'Acme Labs:lfid-3:former',
    ]);
    expect(summary(reconcileAllEmployeeRowsByCompany(live, former, undefined, { showCurrent: true, showFormer: false, showUnclassified: false }))).toEqual([
      'Acme Labs:lfid-2:current',
      'Acme:lfid-1:current',
    ]);
  });
});
