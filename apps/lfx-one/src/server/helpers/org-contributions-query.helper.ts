// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CONTRIBUTIONS_DEFAULT_PAGE_SIZE,
  CONTRIBUTIONS_MAX_FILTER_VALUES,
  CONTRIBUTIONS_MAX_PAGE_SIZE,
  CONTRIBUTIONS_PAGE_SIZE_OPTIONS,
  MAX_SNOWFLAKE_PAGINATION_PAGE,
  ORG_CONTRIBUTIONS_COMPANY_SORT,
  ORG_LENS_DEFAULT_TIME_RANGE,
  ORG_LENS_TIME_RANGES,
} from '@lfx-one/shared/constants';
import type {
  ContributionsCommitSortColumn,
  ContributionsCompanySortColumn,
  ContributionsSortColumn,
  ContributionsView,
  OrgContributionsQuery,
  OrgLensTimeRange,
} from '@lfx-one/shared/interfaces';
import { isOrgLensTimeRange, normalizeLegacyOrgLensTimeRange } from '@lfx-one/shared/utils';
import type { Request } from 'express';

import { ServiceValidationError } from '../errors';
import { parseOrgCommitFilters, parseOrgScope, parseOrgTeamMembers } from './org-commit-filters.helper';
import { clampInteger, getStringQueryParam } from './validation.helper';

const VALID_SORT_COLUMNS: ReadonlySet<ContributionsSortColumn | ContributionsCompanySortColumn> = new Set([
  'commits',
  'firstCommit',
  'lastCommit',
  ORG_CONTRIBUTIONS_COMPANY_SORT,
]);
const VALID_VIEWS: ReadonlySet<ContributionsView> = new Set(['repositories', 'commits']);
const VALID_COMMIT_SORT_COLUMNS: ReadonlySet<ContributionsCommitSortColumn | ContributionsCompanySortColumn> = new Set([
  'project',
  'committer',
  'username',
  'date',
  ORG_CONTRIBUTIONS_COMPANY_SORT,
]);
/** A foundation id is a short project id; anything longer is not one and would only bloat the bind and the cache key. */
const MAX_FOUNDATION_LENGTH = 255;

/** Parse + validate the composed filter/pagination query: invalid range/sort/commit filters or oversized filter lists → 400; missing values fall back to defaults. */
export function parseContributionsQuery(req: Request, operation: string): OrgContributionsQuery {
  const rawRange = getStringQueryParam(req, 'range');
  const dateRange = parseDateRange(rawRange, operation);

  const rawSort = getStringQueryParam(req, 'sort');
  const sort = parseSortColumn(rawSort, operation);

  const rawCommitSort = getStringQueryParam(req, 'commitSort');
  const commitSort = parseCommitSortColumn(rawCommitSort, operation);

  const dir = getStringQueryParam(req, 'dir') === 'asc' ? 1 : -1;
  const commitDir = getStringQueryParam(req, 'commitDir') === 'asc' ? 1 : -1;

  return {
    ...parseOrgCommitFilters(req, operation),
    view: parseView(getStringQueryParam(req, 'view'), operation),
    dateRange,
    search: getStringQueryParam(req, 'q')?.trim() ?? '',
    foundation: parseFoundation(getStringQueryParam(req, 'foundation'), operation),
    projects: parseCsvParam(getStringQueryParam(req, 'projects'), 'projects', operation),
    employees: parseCsvParam(getStringQueryParam(req, 'employees'), 'employees', operation),
    teamMembers: parseOrgTeamMembers(req, operation),
    orgScope: parseOrgScope(req, operation),
    sort,
    dir,
    commitSort,
    commitDir,
    page: clampInteger(Number.parseInt(getStringQueryParam(req, 'page') ?? '', 10), 1, MAX_SNOWFLAKE_PAGINATION_PAGE, 1),
    size: parsePageSize(getStringQueryParam(req, 'size')),
  };
}

/** One foundation id, matched exactly like People → Contributors; missing or blank is any foundation, over 255 chars → 400. */
function parseFoundation(raw: string | undefined, operation: string): string {
  const foundation = raw?.trim() ?? '';
  if (foundation.length > MAX_FOUNDATION_LENGTH) {
    throw ServiceValidationError.forField('foundation', `Invalid foundation value. Maximum length: ${MAX_FOUNDATION_LENGTH}`, { operation });
  }
  return foundation;
}

function parseView(raw: string | undefined, operation: string): ContributionsView {
  if (!raw) {
    return 'repositories';
  }
  if (!VALID_VIEWS.has(raw as ContributionsView)) {
    throw ServiceValidationError.forField('view', `Invalid view value. Allowed: ${[...VALID_VIEWS].join(', ')}`, { operation });
  }
  return raw as ContributionsView;
}

function parseCommitSortColumn(raw: string | undefined, operation: string): ContributionsCommitSortColumn | ContributionsCompanySortColumn {
  if (!raw) {
    return 'date';
  }
  if (!VALID_COMMIT_SORT_COLUMNS.has(raw as ContributionsCommitSortColumn)) {
    throw ServiceValidationError.forField('commitSort', `Invalid commitSort value. Allowed: ${[...VALID_COMMIT_SORT_COLUMNS].join(', ')}`, { operation });
  }
  return raw as ContributionsCommitSortColumn | ContributionsCompanySortColumn;
}

/** Missing → the default; the legacy `12mo` → `365d`; any other unknown value → 400. */
function parseDateRange(raw: string | undefined, operation: string): OrgLensTimeRange {
  if (!raw) {
    return ORG_LENS_DEFAULT_TIME_RANGE;
  }
  const range = normalizeLegacyOrgLensTimeRange(raw);
  if (!isOrgLensTimeRange(range)) {
    throw ServiceValidationError.forField('range', `Invalid range value. Allowed: ${ORG_LENS_TIME_RANGES.join(', ')}`, { operation });
  }
  return range;
}

function parseSortColumn(raw: string | undefined, operation: string): ContributionsSortColumn | ContributionsCompanySortColumn {
  if (!raw) {
    return 'commits';
  }
  if (!VALID_SORT_COLUMNS.has(raw as ContributionsSortColumn)) {
    throw ServiceValidationError.forField('sort', `Invalid sort value. Allowed: ${[...VALID_SORT_COLUMNS].join(', ')}`, { operation });
  }
  return raw as ContributionsSortColumn | ContributionsCompanySortColumn;
}

/** Split a CSV filter into distinct values; more than CONTRIBUTIONS_MAX_FILTER_VALUES → 400 before any SQL is built. */
function parseCsvParam(raw: string | undefined, field: string, operation: string): string[] {
  if (!raw) {
    return [];
  }
  const values = [
    ...new Set(
      raw
        .split(',')
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
    ),
  ];
  if (values.length > CONTRIBUTIONS_MAX_FILTER_VALUES) {
    throw ServiceValidationError.forField(field, `Too many ${field} values. Maximum: ${CONTRIBUTIONS_MAX_FILTER_VALUES}`, { operation });
  }
  return values;
}

function parsePageSize(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (CONTRIBUTIONS_PAGE_SIZE_OPTIONS.includes(parsed)) {
    return parsed;
  }
  if (Number.isFinite(parsed) && parsed > 0 && parsed <= CONTRIBUTIONS_MAX_PAGE_SIZE) {
    return parsed;
  }
  return CONTRIBUTIONS_DEFAULT_PAGE_SIZE;
}
