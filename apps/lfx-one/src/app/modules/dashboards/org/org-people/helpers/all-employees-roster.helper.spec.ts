// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgAllEmployeeRow, OrgLensRowOrganization } from '@lfx-one/shared/interfaces';
import { describe, expect, it } from 'vitest';

import { allEmployeeRowKey, reconcileAllEmployeeRows, reconcileAllEmployeeRowsByCompany } from './all-employees-roster.helper';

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
  // lfx-self-serve#7061: a live seat is governance, not employment, so it no longer puts a former employee back
  // under "Current employees". The row keeps the seat, so "All" and "Former employees" still show their governance role.
  it('keeps a former employee who holds a live seat former, keeping the seat and their stored activity', () => {
    const live = [row('live-ada', { sources: ['board'], lfUsername: 'ada', seatsCount: 1, boardSeatsCount: 1 })];
    const former = [row('lfid-ada', { lfUsername: 'Ada', isFormer: true, commitsCount: 4 })];

    const rows = reconcileAllEmployeeRows(live, former, [], ALL_VIEW);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ personKey: 'lfid-ada', isFormer: true, seatsCount: 1, commitsCount: 4, sources: ['snowflake', 'board'] });
    expect(reconcileAllEmployeeRows(live, former, [], { showCurrent: true, showFormer: false, showUnclassified: false })).toEqual([]);
    expect(reconcileAllEmployeeRows(live, former, [], { showCurrent: false, showFormer: true, showUnclassified: false }).map((r) => r.personKey)).toEqual([
      'lfid-ada',
    ]);
  });

  // The seat-only former employee with no credited code has no off-roster row to ride on: the live row is the whole
  // record, so it is listed as former rather than dropped from every view.
  it('lists a server-tagged former live row with no off-roster row under "All" and "Former employees", never under "Current"', () => {
    const live = [row('live-ada', { sources: ['committee'], lfUsername: 'ada', isFormer: true, seatsCount: 1, committeeSeatsCount: 1 })];

    const rows = reconcileAllEmployeeRows(live, [], [], ALL_VIEW);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ personKey: 'live-ada', isFormer: true, seatsCount: 1 });
    expect(reconcileAllEmployeeRows(live, [], [], { showCurrent: true, showFormer: false, showUnclassified: false })).toEqual([]);
    expect(reconcileAllEmployeeRows(live, [], [], { showCurrent: false, showFormer: true, showUnclassified: false }).map((r) => r.personKey)).toEqual([
      'live-ada',
    ]);
  });

  it('does not list a person twice when the server tagged their live row and the off-roster read has them too', () => {
    const live = [row('live-ada', { sources: ['committee'], lfUsername: 'ada', isFormer: true, seatsCount: 1, committeeSeatsCount: 1 })];
    const former = [row('lfid-ada', { lfUsername: 'ada', isFormer: true, commitsCount: 4 })];

    const rows = reconcileAllEmployeeRows(live, former, [], ALL_VIEW);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ personKey: 'lfid-ada', isFormer: true, seatsCount: 1, commitsCount: 4 });
  });

  // Either side can carry the former signal: the server tags the seat, while the off-roster row for someone with no
  // employment record in this range and scope is unclassified. The fold must not reset the tag it was handed.
  it('keeps a server-tagged seat former when it folds into an off-roster row with no employment record', () => {
    const live = [row('live-ada', { sources: ['committee'], lfUsername: 'ada', isFormer: true, seatsCount: 1, committeeSeatsCount: 1 })];
    const former = [row('cdp:p-7', { lfUsername: 'ada', isUnclassified: true, commitsCount: 3 })];

    const merged = reconcileAllEmployeeRows(live, former, [], ALL_VIEW);

    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ personKey: 'cdp:p-7', isFormer: true, seatsCount: 1, commitsCount: 3 });
    expect(reconcileAllEmployeeRows(live, former, [], { showCurrent: true, showFormer: false, showUnclassified: false })).toEqual([]);
  });

  // Copilot review on #7071: an access-only former has no role to merge into. When an unclassified off-roster row
  // describes the same person, the server's tag must survive that fold, or All shows them unclassified and Former
  // omits them.
  it('keeps a server-tagged access-only former former when they fold into an unclassified off-roster row', () => {
    const live = [row('live-ada', { sources: ['access'], lfUsername: 'ada', isFormer: true, accessBadge: 'viewer' })];
    const former = [row('cdp:p-7', { lfUsername: 'ada', isUnclassified: true, commitsCount: 3 })];

    const rows = reconcileAllEmployeeRows(live, former, [], ALL_VIEW);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      personKey: 'cdp:p-7',
      isFormer: true,
      isUnclassified: false,
      commitsCount: 3,
      accessBadge: 'viewer',
      sources: ['snowflake', 'access'],
    });
    expect(reconcileAllEmployeeRows(live, former, [], { showCurrent: true, showFormer: false, showUnclassified: false })).toEqual([]);
    expect(reconcileAllEmployeeRows(live, former, [], { showCurrent: false, showFormer: true, showUnclassified: false }).map((r) => r.personKey)).toEqual([
      'cdp:p-7',
    ]);
  });

  // Key contacts are unchanged by #7061: a role on a currently active membership is the one live source that still
  // asserts employment, so a former employee who holds one is current again.
  it('still makes a former employee current again when their live row carries a key-contact role', () => {
    const rows = reconcileAllEmployeeRows(
      [row('live-ada', { sources: ['committee', 'keyContact'], lfUsername: 'ada', keyContactRoles: ['Legal Contact'] })],
      [row('lfid-ada', { lfUsername: 'ada', isFormer: true, commitsCount: 4 })],
      [],
      ALL_VIEW
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ personKey: 'lfid-ada', isFormer: false, keyContactRoles: ['Legal Contact'], commitsCount: 4 });
  });
});

describe('reconcileAllEmployeeRowsByCompany', () => {
  it('lists someone current at one company and former at another at both', () => {
    const live = [row('lfid-1', { organization: ACME, lfUsername: 'jdoe' })];
    const former = [row('lfid-1', { organization: ACME_LABS, lfUsername: 'jdoe', isFormer: true })];

    expect(summary(reconcileAllEmployeeRowsByCompany(live, former, undefined, ALL_VIEW))).toEqual(['Acme Labs:lfid-1:former', 'Acme:lfid-1:current']);
    expect(summary(reconcileAllEmployeeRows(live, former, [], ALL_VIEW))).toEqual(['Acme:lfid-1:current']);
  });

  it("keeps a former employee former at the company whose seat they still hold, and at another company's former row", () => {
    const live = [row('live-jdoe', { organization: ACME, sources: ['committee'], lfUsername: 'jdoe', seatsCount: 1, committeeSeatsCount: 1 })];
    const former = [
      row('lfid-1', { organization: ACME, lfUsername: 'jdoe', isFormer: true, commitsCount: 2 }),
      row('lfid-1', { organization: ACME_LABS, lfUsername: 'jdoe', isFormer: true, commitsCount: 7 }),
    ];

    const rows = reconcileAllEmployeeRowsByCompany(live, former, undefined, ALL_VIEW);

    expect(summary(rows)).toEqual(['Acme Labs:lfid-1:former', 'Acme:lfid-1:former']);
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
