// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));

vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
  ...(await import('../../../../../packages/shared/src/utils/identity.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-selector.utils')),
  ...(await import('../../../../../packages/shared/src/utils/string.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-people-stats.utils')),
  ...(await import('../../../../../packages/shared/src/utils/compact-cache.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-commit-filters.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-scope.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-training-view-state.utils')),
  ...(await import('../../../../../packages/shared/src/utils/object.utils')),
  ...(await import('../../../../../packages/shared/src/utils/url.utils')),
  ...(await import('../../../../../packages/shared/src/utils/avatar.utils')),
}));
vi.mock('../services/snowflake.service', () => ({
  SnowflakeService: { getInstance: () => ({ execute }) },
}));
// No cache: every read reaches the warehouse, so every statement is seen.
vi.mock('../services/valkey.service', () => ({
  withOrgCache: <T>(_key: string, _sub: string, _ttl: number, fetcher: () => Promise<T>) => fetcher(),
  withOrgCompactCache: <T>(_key: string, _sub: string, _ttl: number, fetcher: () => Promise<T>) => fetcher(),
}));
vi.mock('../services/logger.service', () => ({
  logger: { info: vi.fn(), debug: vi.fn(), warning: vi.fn() },
}));

import type { SnowflakeQueryOptions } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { ServiceValidationError } from '../errors';
import { OrgLensPeopleService } from '../services/org-lens-people.service';
import { OrgLensTrainingService } from '../services/org-lens-training.service';
import { OrgPeopleCdpSeatsService } from '../services/org-people-cdp-seats.service';
import { OrgPeopleContributorsService } from '../services/org-people-contributors.service';
import { OrgPeopleEventAttendeesService } from '../services/org-people-event-attendees.service';
import { OrgPeopleTraineesService } from '../services/org-people-trainees.service';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const ACCOUNT_ID = '0014100000AcmeAAAA';
const CDP_TABLE = /[A-Z_]+\.[A-Z_]+\.(CDP_[A-Z_]+)/g;
const FILTERS = { projectScope: 'all', commitScope: 'all', metric: 'commits' } as const;
const ALL_TIME_QUERY = { range: 'all', foundation: null, project: null, course: null, level: null, format: null } as const;

describe('CDP company People reads', () => {
  const statements = (): string[] => execute.mock.calls.map(([sql]) => sql as string);

  beforeEach(() => {
    execute.mockResolvedValue({ rows: [] });
  });

  afterEach(() => {
    vi.clearAllMocks();
    delete process.env['LFX_ONE_PLATINUM_SCHEMA'];
  });

  it('read only the CDP company tables, keyed by its CDP id, never an account table or key', async () => {
    process.env['LFX_ONE_PLATINUM_SCHEMA'] = 'ANALYTICS_DEV.REVIEW_SCHEMA';
    const people = new OrgLensPeopleService('cdp');

    await people.getAllEmployees(CDP_ID, '730d', FILTERS, 'exclude', 'insights');
    await people.getFormerEmployees(CDP_ID, '730d', FILTERS, 'exclude', 'insights');
    await people.getEmployeeDetail({} as Request, CDP_ID, 'person-1', '730d', FILTERS, 'exclude', 'insights');
    await people.getEmployeeDetail({} as Request, CDP_ID, 'person-1');
    await new OrgPeopleContributorsService('cdp').getContributors(CDP_ID, '730d', FILTERS, 'current', 'exclude', 'insights');
    await new OrgPeopleEventAttendeesService('cdp').getEventAttendees(CDP_ID, { range: '730d', participation: 'all' });
    await new OrgPeopleTraineesService('cdp').getCdpTrainees(CDP_ID, '90d');
    await new OrgLensTrainingService().getCdpTrainingStats(CDP_ID, ALL_TIME_QUERY);
    await new OrgLensTrainingService().getCdpFilterOptions(CDP_ID, '730d');
    await new OrgPeopleCdpSeatsService().getBoardMembers(CDP_ID);

    expect(statements().length).toBeGreaterThan(10);
    for (const sql of statements()) {
      expect(sql).not.toMatch(/PLATINUM_LFX_ONE\.ORG_/);
      expect(sql).not.toMatch(/\bACCOUNT_ID\s*(=|IN\b)|\baccount_id\s*=/);
      expect(sql).toMatch(/\bCDP_ID\b|\bcdp_id\b/);
      for (const table of sql.match(/[A-Z_]+\.[A-Z_]+\.CDP_[A-Z_]+/g) ?? []) {
        expect(table.startsWith('ANALYTICS_DEV.REVIEW_SCHEMA.CDP_')).toBe(true);
      }
    }
    // Every bound company key is the CDP id.
    for (const [, binds] of execute.mock.calls) {
      expect((binds as unknown[]).filter((bind) => typeof bind === 'string' && /^(001|0014)/.test(bind))).toEqual([]);
    }
    // Every CDP table a statement reads is named as possibly missing, so one not built yet never counts toward the circuit breaker.
    for (const [sql, , options] of execute.mock.calls as [string, unknown[], SnowflakeQueryOptions | undefined][]) {
      const expected = [options?.expectMissingObject].flat();
      for (const [, table] of sql.matchAll(CDP_TABLE)) expect(expected).toContain(table);
    }
  });

  it('serve a CDP company no unranged roster', async () => {
    await expect(new OrgLensPeopleService('cdp').getAllEmployeesInternal(CDP_ID, null, 'all')).rejects.toBeInstanceOf(ServiceValidationError);
    expect(execute).not.toHaveBeenCalled();
  });

  it('resolve the CDP schema on every read, so a schema loaded after the services are built is honored', async () => {
    const trainees = new OrgPeopleTraineesService('cdp');
    const people = new OrgLensPeopleService('cdp');
    process.env['LFX_ONE_PLATINUM_SCHEMA'] = 'ANALYTICS_DEV.LATE_SCHEMA';

    await trainees.getCdpTrainees(CDP_ID, '90d');
    await people.getEmployeeDetail({} as Request, CDP_ID, 'person-1');

    const tables = statements().flatMap((sql) => [...sql.matchAll(CDP_TABLE)].map(([qualified]) => qualified));
    expect(tables).toContain('ANALYTICS_DEV.LATE_SCHEMA.CDP_PEOPLE_TRAINING_PAIRS');
    for (const table of tables) expect(table.startsWith('ANALYTICS_DEV.LATE_SCHEMA.')).toBe(true);
  });

  it("read a CDP person's trailing-year code from CDP_PEOPLE_CODE_CONTRIBUTIONS, the account table's twin", async () => {
    process.env['LFX_ONE_PLATINUM_SCHEMA'] = 'ANALYTICS_DEV.REVIEW_SCHEMA';
    const codeRow = {
      ACCOUNT_ID: CDP_ID,
      PERSON_KEY: 'person-1',
      PROJECT_ID: 'p-1',
      PROJECT_NAME: 'Synthetic Project',
      FOUNDATION_ID: 'f-1',
      FOUNDATION_NAME: 'Synthetic Foundation',
      TOTAL_COMMITS: 5,
      PROJECT_COMMITS: 4,
      LAST_ACTIVITY_DATE: '2026-11-30',
    };
    execute.mockImplementation(async (sql: string) => ({ rows: sql.includes('CODE_CONTRIBUTIONS') ? [codeRow] : [] }));

    const detail = await new OrgLensPeopleService('cdp').getEmployeeDetail({} as Request, CDP_ID, 'person-1');

    const [sql, binds, options] = (execute.mock.calls as [string, unknown[], SnowflakeQueryOptions | undefined][]).find(([query]) =>
      query.includes('CODE_CONTRIBUTIONS')
    )!;
    expect(sql).toContain('FROM ANALYTICS_DEV.REVIEW_SCHEMA.CDP_PEOPLE_CODE_CONTRIBUTIONS');
    expect(sql).toContain('CDP_ID AS ACCOUNT_ID');
    expect(sql).toMatch(/WHERE CDP_ID = \? AND PERSON_KEY = \?/);
    expect(sql).not.toMatch(/SUM\(|HAVING|DAILY_/);
    expect(binds).toEqual([CDP_ID, 'person-1']);
    expect(options).toEqual({ expectMissingObject: ['CDP_PEOPLE_CODE_CONTRIBUTIONS'] });
    expect(detail.code).toEqual([expect.objectContaining({ projectId: 'p-1', projectName: 'Synthetic Project', commits: 4, isMaintainer: false })]);
    expect(detail.totalCommits).toBe(5);

    execute.mockClear();
    await new OrgLensPeopleService('account').getEmployeeDetail({} as Request, ACCOUNT_ID, 'person-1');
    const [accountSql, accountBinds, accountOptions] = (execute.mock.calls as [string, unknown[], unknown][]).find(([query]) =>
      query.includes('CODE_CONTRIBUTIONS')
    )!;
    expect(accountSql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_PEOPLE_CODE_CONTRIBUTIONS');
    expect(accountSql).toMatch(/WHERE ACCOUNT_ID = \? AND PERSON_KEY = \?/);
    expect(accountBinds).toEqual([ACCOUNT_ID, 'person-1']);
    expect(accountOptions).toBeUndefined();
  });

  describe('contact data', () => {
    const EMAIL = 'ada@example.com';
    const TITLE = 'Synthetic Title';
    const PHOTO = 'https://example.com/ada.png';

    // Answers like the warehouse would if the table held contact data: a column comes back unless the statement selects NULL for it.
    beforeEach(() => {
      execute.mockImplementation(async (sql: string) => ({
        rows: [
          {
            ACCOUNT_ID: CDP_ID,
            PERSON_KEY: 'person-1',
            LFID: null,
            LF_USERNAME: null,
            CDP_MEMBER_ID: 'member-1',
            NAME: '',
            DISPLAY_NAME: 'Ada Lovelace',
            EMAIL: /NULL AS EMAIL/.test(sql) ? null : EMAIL,
            TITLE: /NULL AS TITLE/.test(sql) ? null : TITLE,
            JOB_TITLE: /NULL AS JOB_TITLE/.test(sql) ? null : TITLE,
            PHOTO: /NULL AS PHOTO/.test(sql) ? null : PHOTO,
            SEATS_COUNT: 1,
            BOARD_SEATS_COUNT: 0,
            COMMITTEE_SEATS_COUNT: 1,
            EVENTS_COUNT: 0,
            COURSES_COUNT: 0,
            ENGAGED_FOUNDATION_IDS: [],
            PROJECT_ID: 'p-1',
            PROJECT_NAME: 'Synthetic Project',
            COMMITS: 3,
            MERGED_COMMITS: 3,
            CODE_ACTIVITIES: 3,
            LAST_ACTIVE_DATE: '2026-11-30',
            COURSE_KEY: 'course-1',
            IS_CERTIFIED: true,
          },
        ],
      }));
    });

    const expectNoContact = (response: unknown) => {
      const wire = JSON.stringify(response);
      expect(wire).not.toContain(EMAIL);
      expect(wire).not.toContain(TITLE);
      expect(wire).not.toContain(PHOTO);
    };

    it('serve CDP All Employees, Trainees and Contributors with no email, title or photo, and no address for a blank name', async () => {
      const roster = await new OrgLensPeopleService('cdp').getAllEmployees(CDP_ID, '730d', FILTERS, 'include', 'all');
      const trainees = await new OrgPeopleTraineesService('cdp').getCdpTrainees(CDP_ID, '90d');
      const contributors = await new OrgPeopleContributorsService('cdp').getContributors(CDP_ID, '730d', FILTERS, 'all', 'include', 'all');

      expect(roster.rows).toHaveLength(1);
      expect(trainees.trainees).toHaveLength(1);
      expect(contributors.contributors).toHaveLength(1);
      expectNoContact(roster);
      expectNoContact(trainees);
      expectNoContact(contributors);
    });

    it('still serve an account its people’s contact data', async () => {
      const trainees = await new OrgPeopleTraineesService().getTrainees(ACCOUNT_ID, '90d', 'org-grant');

      expect(trainees.trainees).toEqual([expect.objectContaining({ email: EMAIL, title: TITLE })]);
    });
  });
});

describe('OrgPeopleCdpSeatsService', () => {
  const seat = (overrides: Record<string, unknown>) => ({
    PERSON_KEY: 'person-1',
    MEMBER_NAME: 'Ada Lovelace',
    SEAT_KEY: 'seat-1',
    COMMITTEE_ID: 'c-1',
    COMMITTEE_UID: 'c-uid-1',
    COMMITTEE_NAME: 'Technical Steering Committee',
    COMMITTEE_TYPE: 'Technical Steering Committee',
    IS_BOARD: false,
    COMMITTEE_ROLE: 'Member',
    VOTING_STATUS: 'Voting Rep',
    FOUNDATION_ID: 'f-1',
    FOUNDATION_NAME: 'CNCF',
    FOUNDATION_SLUG: 'cncf',
    ...overrides,
  });

  beforeEach(() => {
    execute.mockResolvedValue({
      rows: [
        seat({}),
        seat({ SEAT_KEY: 'seat-2', COMMITTEE_ID: 'c-2', COMMITTEE_UID: 'c-uid-2', COMMITTEE_NAME: 'Outreach WG', COMMITTEE_TYPE: 'Working Group' }),
        seat({ PERSON_KEY: 'person-2', MEMBER_NAME: 'Grace Hopper', SEAT_KEY: 'seat-3', IS_BOARD: true, COMMITTEE_ID: 'b-1', COMMITTEE_UID: 'b-uid-1' }),
        seat({ PERSON_KEY: 'person-3', MEMBER_NAME: 'someone@example.com', SEAT_KEY: 'seat-4' }),
      ],
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('splits current seats into Board and Committee, never editable, with no address, grouped and counted by person key', async () => {
    const service = new OrgPeopleCdpSeatsService();

    const committee = await service.getCommitteeMembers(CDP_ID);
    const board = await service.getBoardMembers(CDP_ID);

    expect(committee.assignments.map((a) => a.seatId)).toEqual(['seat-1', 'seat-2', 'seat-4']);
    expect(board.assignments.map((a) => a.seatId)).toEqual(['seat-3']);
    expect(committee.stats).toEqual({ individualCount: 2, committeeCount: 2, foundationsCovered: 1 });
    expect(board.stats).toEqual({ totalBoardMembers: 1, votingCount: 1, nonVotingCount: 0, foundationsCovered: 1 });
    for (const assignment of [...committee.assignments, ...board.assignments]) {
      expect(assignment.person.email).toBe('');
      expect(assignment.person.username).toBeNull();
      expect(assignment.isOrgEditable).toBe(false);
      expect(assignment.foundationName).toBe('CNCF');
    }
    // A stored name that is an address is not shown as a name.
    expect(committee.assignments.find((a) => a.seatId === 'seat-4')?.person.fullName).toBe('');
    expect(committee.assignments.find((a) => a.seatId === 'seat-1')?.person.personKey).toBe('person-1');
    expect(execute.mock.calls[0][0]).toMatch(/WHERE CDP_ID = \? AND IS_SEAT_CURRENT/);
  });
});
