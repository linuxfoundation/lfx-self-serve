// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgAllEmployeeRow, OrgAllEmployeesResponse, OrgLensRollUpScope } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getAllEmployees, getFormerEmployees, getCompanyEmailKeys, readLive, readFamilyAttendeesCount, logger } = vi.hoisted(() => ({
  getAllEmployees: vi.fn(),
  getFormerEmployees: vi.fn(),
  getCompanyEmailKeys: vi.fn(),
  readLive: vi.fn(),
  readFamilyAttendeesCount: vi.fn(),
  logger: { debug: vi.fn(), warning: vi.fn() },
}));

vi.mock('@lfx-one/shared/constants', () => ({ DEFAULT_ORG_EVENTS_PARTICIPATION: 'all', ORG_PEOPLE_FAMILY_READ_CONCURRENCY: 2 }));
vi.mock('@lfx-one/shared/utils', async () => vi.importActual<object>('@lfx-one/shared/utils/org-people-stats.utils'));
vi.mock('./logger.service', () => ({ logger }));
vi.mock('./org-people-wire.mapper', () => ({ withCompanyEmailStatus: vi.fn((roster: OrgAllEmployeesResponse) => roster) }));
vi.mock('../helpers/org-people-company-email.helper', () => ({
  withResolvedCompanyEmailStatus: vi.fn(async (_req: unknown, _service: unknown, _accountId: string, roster: OrgAllEmployeesResponse) => ({
    response: roster,
    uncoveredUsernames: 0,
    uncoveredKeyContacts: 0,
  })),
}));

import { MicroserviceError } from '../errors';
import type { OrgLensPeopleService } from './org-lens-people.service';
import type { OrgPeopleDirectoryService } from './org-people-directory.service';
import type { OrgPeopleEventAttendeesService } from './org-people-event-attendees.service';
import { OrgPeopleFamilyService } from './org-people-family.service';

const ACME = { uid: '001000000000000AAA', accountId: '001000000000000AAA', name: 'Acme', logoUrl: null };
const LABS = { uid: '001000000000000BBB', accountId: '001000000000000BBB', name: 'Acme Labs', logoUrl: null };
const ROLL_UP: OrgLensRollUpScope = { rollUpKey: 'family-001000000000000AAA', rootUid: ACME.uid, members: [LABS, ACME], complete: false, excludedCount: 1 };
const QUERY = {
  range: '365d' as const,
  filters: { projectScope: 'all' as const, commitScope: 'all' as const, metric: 'code' as const },
  teamMembers: 'exclude' as const,
  orgScope: 'insights' as const,
};
const req = {} as Request;

function row(personKey: string, name: string, over: Partial<OrgAllEmployeeRow> = {}): OrgAllEmployeeRow {
  return {
    personKey,
    lfid: null,
    lfUsername: null,
    cdpMemberId: null,
    name,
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

function roster(accountId: string, rows: OrgAllEmployeeRow[], over: Partial<OrgAllEmployeesResponse> = {}): OrgAllEmployeesResponse {
  return {
    accountId,
    rows,
    stats: { activeInOss: 0, inGovernance: 0, codeContributors: 0, eventAttendees: 0, trainees: 0 },
    foundations: [],
    ...over,
  };
}

const byAccount = (responses: Record<string, OrgAllEmployeesResponse>) => async (accountId: string) => {
  const response = responses[accountId];
  if (!response) throw new Error(`unexpected account ${accountId}`);
  return response;
};

describe('OrgPeopleFamilyService', () => {
  let service: OrgPeopleFamilyService;

  beforeEach(() => {
    vi.clearAllMocks();
    getCompanyEmailKeys.mockResolvedValue(null);
    readFamilyAttendeesCount.mockResolvedValue(7);
    service = new OrgPeopleFamilyService(
      { getAllEmployees, getFormerEmployees, getCompanyEmailKeys } as unknown as OrgLensPeopleService,
      { readLive } as unknown as OrgPeopleDirectoryService,
      { readFamilyAttendeesCount } as unknown as OrgPeopleEventAttendeesService
    );
  });

  describe('familyScope', () => {
    it('serves every verified organization alphabetically and reports the coverage', () => {
      const scope = service.familyScope(ROLL_UP);

      expect(scope.members.map((member) => member.name)).toEqual(['Acme', 'Acme Labs']);
      expect(scope.organizations).toEqual(scope.members);
      expect(scope.coverage).toEqual({ complete: false, excludedCount: 1 });
    });

    it('narrows the served organizations to the Company filter and still offers them all', () => {
      const scope = service.familyScope(ROLL_UP, LABS.accountId);

      expect(scope.members).toEqual([LABS]);
      expect(scope.organizations.map((member) => member.accountId)).toEqual([ACME.accountId, LABS.accountId]);
    });
  });

  describe('getAllEmployees', () => {
    it('lists a person at two companies once per company, each row carrying its company and its own counts', async () => {
      getAllEmployees.mockImplementation(
        byAccount({
          [ACME.accountId]: roster(ACME.accountId, [row('lfid-1', 'Dana', { seatsCount: 1 }), row('lfid-2', 'Ezra', { codeActivitiesCount: 3 })]),
          [LABS.accountId]: roster(LABS.accountId, [row('lfid-1', 'Dana', { coursesCount: 2 })]),
        })
      );

      const response = await service.getAllEmployees(req, service.familyScope(ROLL_UP), false, QUERY);

      expect(response.rows.map((r) => [r.personKey, r.organization?.name, r.seatsCount, r.coursesCount])).toEqual([
        ['lfid-1', 'Acme', 1, 0],
        ['lfid-1', 'Acme Labs', 0, 2],
        ['lfid-2', 'Acme', 0, 0],
      ]);
      expect(response.stats).toEqual({ activeInOss: 2, inGovernance: 1, codeContributors: 1, eventAttendees: 7, trainees: 1 });
      expect(response.accountId).toBe(ROLL_UP.rollUpKey);
      expect(response.organizations).toEqual([
        { accountId: ACME.accountId, name: 'Acme' },
        { accountId: LABS.accountId, name: 'Acme Labs' },
      ]);
      expect(response.rollUp).toEqual({ complete: false, excludedCount: 1 });
    });

    it('reads each company with the request query, so its own range and scope rules apply', async () => {
      getAllEmployees.mockResolvedValue(roster(ACME.accountId, []));

      await service.getAllEmployees(req, service.familyScope(ROLL_UP), false, QUERY);

      expect(getAllEmployees).toHaveBeenCalledWith(ACME.accountId, '365d', QUERY.filters, 'exclude', 'insights');
      expect(getAllEmployees).toHaveBeenCalledWith(LABS.accountId, '365d', QUERY.filters, 'exclude', 'insights');
      expect(readFamilyAttendeesCount).toHaveBeenCalledWith(ROLL_UP.rollUpKey, [ACME.accountId, LABS.accountId], '365d', 'all');
    });

    it('counts event attendees over the Company filter organization only', async () => {
      getAllEmployees.mockResolvedValue(roster(LABS.accountId, [row('lfid-1', 'Dana')]));

      const response = await service.getAllEmployees(req, service.familyScope(ROLL_UP, LABS.accountId), false, QUERY);

      expect(getAllEmployees).toHaveBeenCalledTimes(1);
      expect(readFamilyAttendeesCount).toHaveBeenCalledWith(ROLL_UP.rollUpKey, [LABS.accountId], '365d', 'all');
      expect(response.rows.every((r) => r.organization?.accountId === LABS.accountId)).toBe(true);
    });

    it("equals one readable organization's own response, rows tagged with it", async () => {
      const own = roster(ACME.accountId, [row('lfid-2', 'Ezra', { codeActivitiesCount: 1 }), row('lfid-1', 'Ezra', { seatsCount: 1 })], {
        foundations: [
          { foundationId: 'f-2', foundationName: 'zeta' },
          { foundationId: 'f-1', foundationName: 'Alpha' },
        ],
        stats: { activeInOss: 2, inGovernance: 1, codeContributors: 1, eventAttendees: 0, trainees: 0 },
      });
      getAllEmployees.mockResolvedValue(own);
      readFamilyAttendeesCount.mockResolvedValue(0);
      const single = { ...ROLL_UP, members: [ACME] };

      const response = await service.getAllEmployees(req, service.familyScope(single), false, QUERY);

      expect(response.rows).toEqual(own.rows.map((row) => ({ ...row, organization: expect.any(Object) })));
      expect(response.stats).toEqual(own.stats);
      expect(response.foundations).toEqual(own.foundations);
    });

    it('offers every foundation any company has, once', async () => {
      getAllEmployees.mockImplementation(
        byAccount({
          [ACME.accountId]: roster(ACME.accountId, [], { foundations: [{ foundationId: 'f-2', foundationName: 'CNCF' }] }),
          [LABS.accountId]: roster(LABS.accountId, [], {
            foundations: [
              { foundationId: 'f-2', foundationName: 'CNCF' },
              { foundationId: 'f-1', foundationName: 'AAIF' },
            ],
          }),
        })
      );

      const response = await service.getAllEmployees(req, service.familyScope(ROLL_UP), false, QUERY);

      expect(response.foundations.map((f) => f.foundationId)).toEqual(['f-1', 'f-2']);
    });

    it('fails the whole read when one company read fails, never serving part of the family', async () => {
      getAllEmployees.mockImplementation(async (accountId: string) => {
        if (accountId === LABS.accountId) throw new Error('warehouse down');
        return roster(accountId, [row('lfid-1', 'Dana')]);
      });

      await expect(service.getAllEmployees(req, service.familyScope(ROLL_UP), false, QUERY)).rejects.toThrow('warehouse down');
      expect(logger.warning).toHaveBeenCalled();
    });

    it('refuses a live read when a company was served from its live sources only', async () => {
      readLive.mockImplementation(async (_req: Request, accountId: string) => ({ response: roster(accountId, []), complete: accountId !== LABS.accountId }));

      await expect(service.getAllEmployees(req, service.familyScope(ROLL_UP), true, QUERY)).rejects.toBeInstanceOf(MicroserviceError);
      expect(getAllEmployees).not.toHaveBeenCalled();
    });

    it('serves a live read from each company directory when every company is complete', async () => {
      readLive.mockImplementation(async (_req: Request, accountId: string) => ({
        response: roster(accountId, [row(`lfid-${accountId}`, 'Dana')]),
        complete: true,
      }));

      const response = await service.getAllEmployees(req, service.familyScope(ROLL_UP), true, QUERY);

      expect(readLive).toHaveBeenCalledWith(req, ACME.accountId, '365d', QUERY.filters, 'exclude', 'insights');
      expect(response.rows).toHaveLength(2);
    });

    it('marks the tile unavailable when the family count cannot be read, and skips it where one company would', async () => {
      getAllEmployees.mockResolvedValue(roster(ACME.accountId, [row('lfid-1', 'Dana', { eventsCount: 1 })]));
      readFamilyAttendeesCount.mockRejectedValueOnce(new Error('warehouse down'));

      const failed = await service.getAllEmployees(req, service.familyScope(ROLL_UP), false, QUERY);
      const unranged = await service.getAllEmployees(req, service.familyScope(ROLL_UP), false, { ...QUERY, range: null });
      const nonLf = await service.getAllEmployees(req, service.familyScope(ROLL_UP), false, {
        ...QUERY,
        filters: { ...QUERY.filters, projectScope: 'non_lf' },
      });

      expect(failed.eventAttendeesTotal).toBeNull();
      expect(failed.stats.eventAttendees).toBe(1);
      expect(unranged.eventAttendeesTotal).toBeUndefined();
      expect(nonLf.eventAttendeesTotal).toBeUndefined();
      expect(readFamilyAttendeesCount).toHaveBeenCalledTimes(1);
    });

    it('says the counts include team members when any company could not exclude them', async () => {
      getAllEmployees.mockImplementation(
        byAccount({
          [ACME.accountId]: roster(ACME.accountId, []),
          [LABS.accountId]: roster(LABS.accountId, [], { teamMembersUnavailable: true }),
        })
      );

      expect((await service.getAllEmployees(req, service.familyScope(ROLL_UP), false, QUERY)).teamMembersUnavailable).toBe(true);
    });
  });

  describe('getFormerEmployees', () => {
    it("tags each company's former rows and keeps its off-roster usernames under its own account id", async () => {
      getFormerEmployees.mockImplementation(
        byAccount({
          [ACME.accountId]: roster(ACME.accountId, [row('lfid-1', 'Dana', { isFormer: true })], { unclassifiedUsernames: ['jdoe'] }),
          [LABS.accountId]: roster(LABS.accountId, [row('lfid-1', 'Dana', { isFormer: true })]),
        })
      );

      const response = await service.getFormerEmployees(req, service.familyScope(ROLL_UP), { ...QUERY, range: '730d' });

      expect(getFormerEmployees).toHaveBeenCalledWith(LABS.accountId, '730d', QUERY.filters, 'exclude', 'insights');
      expect(response.rows.map((r) => r.organization?.name)).toEqual(['Acme', 'Acme Labs']);
      expect(response.unclassifiedUsernamesByAccount).toEqual({ [ACME.accountId]: ['jdoe'] });
      expect(response.unclassifiedUsernames).toBeUndefined();
      expect(response.rollUp).toEqual({ complete: false, excludedCount: 1 });
    });

    it('fails the whole read when one company read fails', async () => {
      getFormerEmployees.mockRejectedValue(new Error('warehouse down'));

      await expect(service.getFormerEmployees(req, service.familyScope(ROLL_UP), { ...QUERY, range: '730d' })).rejects.toThrow('warehouse down');
    });
  });
});
