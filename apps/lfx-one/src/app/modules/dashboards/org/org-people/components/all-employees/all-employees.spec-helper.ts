// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_ORG_COMMIT_FILTERS, EMPTY_ORG_ALL_EMPLOYEE_STATS } from '@lfx-one/shared/constants';
import type { OrgAllEmployeeRow, OrgAllEmployeesResponse, OrgCommitFilters } from '@lfx-one/shared/interfaces';
import { SYNTHETIC_ORG_ACCOUNT_ID } from '../../../../../../../../e2e/fixtures/mock-data/synthetic-org.mock';

export const ORG = SYNTHETIC_ORG_ACCOUNT_ID;

export const OTHER_ORG = 'other-org-account-id';

export const FILTERS: OrgCommitFilters = DEFAULT_ORG_COMMIT_FILTERS;

export function row(personKey: string, name: string, over: Partial<OrgAllEmployeeRow> = {}): OrgAllEmployeeRow {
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
    // Any picked code count is also a code activity unless a test says otherwise.
    codeActivitiesCount: over.commitsCount ?? 0,
    eventsCount: 0,
    coursesCount: 0,
    engagedFoundationIds: [],
    ...over,
  };
}

export function response(rows: OrgAllEmployeeRow[], activeInOss: number, accountId: string = ORG): OrgAllEmployeesResponse {
  return { accountId, rows, stats: { ...EMPTY_ORG_ALL_EMPLOYEE_STATS, activeInOss }, foundations: [] };
}
