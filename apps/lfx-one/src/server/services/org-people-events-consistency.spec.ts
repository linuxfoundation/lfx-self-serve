// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * People event numbers agree on every surface (lfx-self-serve#5586). One list of registrations fills the warehouse tables by the
 * company-email rule; the services then run their real SQL over them, so a read that drifts to another column, attribution or
 * window fails here. lf-dbt tests that the production tables agree with each other.
 */

import { createRequire } from 'node:module';

import type { OrgAllEmployeesResponse, OrgLensTimeRange } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));

// The real `@lfx-one/shared/utils` barrel pulls Angular-only code this environment cannot load.
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/compact-cache.utils')),
  ...(await import('../../../../../packages/shared/src/utils/identity.utils')),
  ...(await import('../../../../../packages/shared/src/utils/object.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-commit-filters.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-events-filters.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-people-stats.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-selector.utils')),
  ...(await import('../../../../../packages/shared/src/utils/string.utils')),
  ...(await import('../../../../../packages/shared/src/utils/url.utils')),
}));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute }) } }));
vi.mock('./org-people-key-contacts.service', () => ({ OrgPeopleKeyContactsService: class {} }));
vi.mock('./org-lens-board-committee.service', () => ({ OrgLensBoardCommitteeService: class {} }));
vi.mock('./org-lens-access.service', () => ({ OrgLensAccessService: class {} }));
vi.mock('./org-people-directory.service', () => ({ OrgPeopleDirectoryService: class {} }));
vi.mock('../helpers/org-scope.helper', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../helpers/org-scope.helper')>()),
  resolveOrgScope: async () => 'all',
}));
vi.mock('../utils/shutdown', () => ({ addShutdownHook: vi.fn() }));
vi.mock('./logger.service', () => ({ logger: { info: vi.fn(), debug: vi.fn(), warning: vi.fn() } }));

import { DEFAULT_ORG_COMMIT_FILTERS } from '@lfx-one/shared/constants';

import { readEventAttendeesTotal, withEventAttendeesTotal } from '../helpers/org-people-request.helper';
import { OrgLensPeopleService } from './org-lens-people.service';
import { OrgPeopleEventAttendeesService } from './org-people-event-attendees.service';

interface SqlDatabase {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...values: (string | number | null)[]): unknown;
    all(...values: string[]): Record<string, unknown>[];
  };
  close(): void;
}

// node:sqlite needs Node >= 22.13; this app's Node typings predate the module, hence the local shape.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (path: string) => SqlDatabase };

const ACCOUNT = 'acct-a';
const REQ = {} as Request;
const PERSONAL_ONLY = 'personal-only';
const COMPANY_ONLY = 'company-only';
const BOTH_ADDRESSES = 'both-addresses';
const PEOPLE = [PERSONAL_ONLY, COMPANY_ONLY, BOTH_ADDRESSES];

interface Registration {
  person: string;
  eventId: string;
  daysAgo: number;
  companyEmail: boolean;
}

const REGISTRATIONS: Registration[] = [
  { person: PERSONAL_ONLY, eventId: 'recent', daysAgo: 5, companyEmail: false },
  { person: PERSONAL_ONLY, eventId: 'older', daysAgo: 400, companyEmail: false },
  { person: COMPANY_ONLY, eventId: 'recent', daysAgo: 5, companyEmail: true },
  { person: COMPANY_ONLY, eventId: 'older', daysAgo: 400, companyEmail: true },
  // Both addresses at one event, then only the personal one at the other.
  { person: BOTH_ADDRESSES, eventId: 'recent', daysAgo: 5, companyEmail: false },
  { person: BOTH_ADDRESSES, eventId: 'recent', daysAgo: 5, companyEmail: true },
  { person: BOTH_ADDRESSES, eventId: 'older', daysAgo: 400, companyEmail: false },
];

const RANGE_DAYS: [OrgLensTimeRange, number][] = [
  ['30d', 30],
  ['90d', 90],
  ['365d', 365],
  ['730d', 730],
  ['all', Number.POSITIVE_INFINITY],
];

const TABLES: Record<string, string[]> = {
  ORG_EVENT_PARTICIPATION: [
    'ACCOUNT_ID',
    'PARTICIPANT_REF',
    'PERSON_KEY',
    'DISPLAY_NAME',
    'JOB_TITLE',
    'EVENT_ID',
    'EVENT_NAME',
    'EVENT_LOCATION',
    'EVENT_CITY',
    'EVENT_COUNTRY',
    'EVENT_URL',
    'EVENT_START_DATE',
    'EVENT_END_DATE',
    'EVENT_DATE',
    'FOUNDATION_ID',
    'FOUNDATION_NAME',
    'IS_COUNTED_ALL_COMPANY_EMAIL',
    'IS_COUNTED_ALL_VERIFIED',
    'IS_COUNTED_SPEAKER_COMPANY_EMAIL',
  ],
  ORG_EVENT_PARTICIPATION_SUMMARY: [
    'ACCOUNT_ID',
    'TIME_RANGE',
    'ATTRIBUTION',
    'PARTICIPATION',
    'ATTENDEES_COUNT',
    'SPEAKERS_COUNT',
    'EVENTS_COUNT',
    'FOUNDATIONS_COUNT',
  ],
  ORG_PEOPLE_ALL_RANGES: [
    'ACCOUNT_ID',
    'PERSON_KEY',
    'TIME_RANGE',
    'PROJECT_SCOPE',
    'IS_FORMER',
    'LFID',
    'LF_USERNAME',
    'CDP_MEMBER_ID',
    'NAME',
    'TITLE',
    'EMAIL',
    'PHOTO',
    'SEATS_COUNT',
    'BOARD_SEATS_COUNT',
    'COMMITTEE_SEATS_COUNT',
    'EVENTS_COUNT',
    'COURSES_COUNT',
    'NON_CODE_ENGAGED_FOUNDATION_IDS',
  ],
  ORG_PEOPLE_EVENTS: ['ACCOUNT_ID', 'PERSON_KEY', 'EVENT_ID', 'EVENT_NAME', 'EVENT_END_DATE', 'IS_SPEAKER', 'FOUNDATION_ID', 'FOUNDATION_NAME'],
};

let database: SqlDatabase;
let peopleService: OrgLensPeopleService;
let attendeesService: OrgPeopleEventAttendeesService;

function insert(table: string, record: Record<string, string | number | null>): void {
  const columns = Object.keys(record);
  database.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(...Object.values(record));
}

/** The events a person has a company-email registration for, each once, within the last `days` days. */
function countedEvents(person: string, days = Number.POSITIVE_INFINITY): string[] {
  return [...new Set(REGISTRATIONS.filter((row) => row.person === person && row.companyEmail && row.daysAgo <= days).map((row) => row.eventId))].sort();
}

/** Fills each table from REGISTRATIONS the way its lf-dbt model does. */
function seedWarehouse(): void {
  const foundation = { FOUNDATION_ID: 'foundation-one', FOUNDATION_NAME: 'Foundation One' };
  PEOPLE.forEach((person, index) => {
    for (const eventId of new Set(REGISTRATIONS.filter((row) => row.person === person).map((row) => row.eventId))) {
      const { daysAgo } = REGISTRATIONS.find((row) => row.eventId === eventId)!;
      const date = new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
      const counted = countedEvents(person).includes(eventId);
      insert('ORG_EVENT_PARTICIPATION', {
        ACCOUNT_ID: ACCOUNT,
        PARTICIPANT_REF: index + 1,
        PERSON_KEY: person,
        DISPLAY_NAME: person,
        EVENT_ID: eventId,
        EVENT_NAME: eventId,
        EVENT_START_DATE: date,
        EVENT_END_DATE: date,
        EVENT_DATE: date,
        ...foundation,
        IS_COUNTED_ALL_COMPANY_EMAIL: counted ? 1 : 0,
        // All three people are on the roster, so the previous rule counts every registration.
        IS_COUNTED_ALL_VERIFIED: 1,
        IS_COUNTED_SPEAKER_COMPANY_EMAIL: 0,
      });
      if (counted) {
        insert('ORG_PEOPLE_EVENTS', {
          ACCOUNT_ID: ACCOUNT,
          PERSON_KEY: person,
          EVENT_ID: eventId,
          EVENT_NAME: eventId,
          EVENT_END_DATE: date,
          IS_SPEAKER: 0,
          ...foundation,
        });
      }
    }
  });

  for (const [range, days] of RANGE_DAYS) {
    const summary = { ACCOUNT_ID: ACCOUNT, TIME_RANGE: range, PARTICIPATION: 'all', SPEAKERS_COUNT: 0, FOUNDATIONS_COUNT: 1 };
    insert('ORG_EVENT_PARTICIPATION_SUMMARY', {
      ...summary,
      ATTRIBUTION: 'company_email',
      ATTENDEES_COUNT: PEOPLE.filter((person) => countedEvents(person, days).length > 0).length,
      EVENTS_COUNT: new Set(PEOPLE.flatMap((person) => countedEvents(person, days))).size,
    });
    insert('ORG_EVENT_PARTICIPATION_SUMMARY', { ...summary, ATTRIBUTION: 'verified', ATTENDEES_COUNT: PEOPLE.length, EVENTS_COUNT: 2 });
    for (const person of PEOPLE) {
      insert('ORG_PEOPLE_ALL_RANGES', {
        ACCOUNT_ID: ACCOUNT,
        PERSON_KEY: person,
        TIME_RANGE: range,
        PROJECT_SCOPE: DEFAULT_ORG_COMMIT_FILTERS.projectScope,
        IS_FORMER: 0,
        NAME: person,
        // A committee seat keeps someone with no counted event on the list.
        SEATS_COUNT: 1,
        BOARD_SEATS_COUNT: 0,
        COMMITTEE_SEATS_COUNT: 1,
        EVENTS_COUNT: countedEvents(person, days).length,
        COURSES_COUNT: 0,
        NON_CODE_ENGAGED_FOUNDATION_IDS: '[]',
      });
    }
  }
}

/** The All Employees response as the controller builds it, tile included. */
async function readAllEmployees(range: OrgLensTimeRange): Promise<OrgAllEmployeesResponse> {
  const roster = await peopleService.getAllEmployees(ACCOUNT, range, DEFAULT_ORG_COMMIT_FILTERS);
  const total = await readEventAttendeesTotal(REQ, 'get_org_people_all', attendeesService, ACCOUNT, range, DEFAULT_ORG_COMMIT_FILTERS.projectScope);
  return withEventAttendeesTotal(roster, total);
}

/** Events per person on the Event Attendees tab, people with none left out. */
async function readTabEvents(range: OrgLensTimeRange): Promise<Record<string, string[]>> {
  const { details } = await attendeesService.getEventAttendees(ACCOUNT, { range, participation: 'all' });
  const events: Record<string, string[]> = {};
  for (const row of details) (events[row.personKey!] ??= []).push(row.eventId);
  for (const ids of Object.values(events)) ids.sort();
  return events;
}

beforeEach(() => {
  vi.stubEnv('VALKEY_URL', '');
  database = new DatabaseSync(':memory:');
  for (const [table, columns] of Object.entries(TABLES)) database.exec(`CREATE TABLE ${table} (${columns.join(', ')})`);
  seedWarehouse();
  execute.mockReset();
  execute.mockImplementation(async (query: string, binds: string[]) => {
    // Seats, code and training are not under test: a query over any other table finds nothing.
    const tables = [...query.matchAll(/ANALYTICS\.PLATINUM_LFX_ONE\.(\w+)/g)].map(([, table]) => table);
    if (tables.some((table) => !(table in TABLES))) return { rows: [] };
    const translated = query
      .replaceAll('ANALYTICS.PLATINUM_LFX_ONE.', '')
      .replace(/DATEADD\(day, -(\d+), CURRENT_DATE\(\)\)/g, "date('now', '-$1 days')")
      .replaceAll('CURRENT_DATE()', "date('now')");
    const rows = database
      .prepare(translated)
      .all(...binds)
      .map((row) => ('IS_SPEAKER' in row ? { ...row, IS_SPEAKER: row['IS_SPEAKER'] === 1 } : row));
    return { rows };
  });
  peopleService = new OrgLensPeopleService();
  attendeesService = new OrgPeopleEventAttendeesService();
});

afterEach(() => {
  database.close();
  vi.unstubAllEnvs();
});

describe('People event numbers agree on every surface (lfx-self-serve#5586)', () => {
  it.each([
    { range: '30d', expected: { [COMPANY_ONLY]: ['recent'], [BOTH_ADDRESSES]: ['recent'] } },
    { range: '90d', expected: { [COMPANY_ONLY]: ['recent'], [BOTH_ADDRESSES]: ['recent'] } },
    { range: '365d', expected: { [COMPANY_ONLY]: ['recent'], [BOTH_ADDRESSES]: ['recent'] } },
    { range: '730d', expected: { [COMPANY_ONLY]: ['older', 'recent'], [BOTH_ADDRESSES]: ['recent'] } },
    { range: 'all', expected: { [COMPANY_ONLY]: ['older', 'recent'], [BOTH_ADDRESSES]: ['recent'] } },
  ] as { range: OrgLensTimeRange; expected: Record<string, string[]> }[])(
    'gives the Event Attendees tab, the All Employees tile and the per-person counts the same numbers for $range',
    async ({ range, expected }) => {
      const [tabEvents, { summary }, employees] = await Promise.all([
        readTabEvents(range),
        attendeesService.getEventAttendees(ACCOUNT, { range, participation: 'all' }),
        readAllEmployees(range),
      ]);

      expect(tabEvents).toEqual(expected);
      expect(summary.attendeesCount).toBe(Object.keys(expected).length);
      expect(employees.eventAttendeesTotal).toBe(summary.attendeesCount);
      expect(employees.stats.eventAttendees).toBe(summary.attendeesCount);
      expect(Object.fromEntries(employees.rows.map((row) => [row.personKey, row.eventsCount]))).toEqual(
        Object.fromEntries(PEOPLE.map((person) => [person, expected[person]?.length ?? 0]))
      );
    }
  );

  it('lists in the person drawer exactly the events the all-time tab and count show', async () => {
    const [tabEvents, employees] = await Promise.all([readTabEvents('all'), readAllEmployees('all')]);

    for (const person of PEOPLE) {
      const { events } = await peopleService.getEmployeeDetail(REQ, ACCOUNT, person);
      expect(events.map((event) => event.eventId).sort()).toEqual(tabEvents[person] ?? []);
      expect(events).toHaveLength(employees.rows.find((row) => row.personKey === person)!.eventsCount);
    }
  });
});
