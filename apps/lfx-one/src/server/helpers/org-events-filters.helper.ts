// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  DEFAULT_EVENTS_PAGE_SIZE,
  DEFAULT_ORG_EVENTS_PARTICIPATION,
  DEFAULT_ORG_EVENTS_SCOPE,
  EVENT_WORKSPACE_EVENT_ID_PATTERN,
  MAX_EVENTS_PAGE_SIZE,
  ORG_EVENTS_CODE_EVENTS_QUERY_PARAM,
  ORG_EVENTS_MAX_CODE_EVENTS,
  ORG_EVENTS_ONLY_CODE_EVENTS_QUERY_PARAM,
  ORG_EVENTS_COUNTED_COLUMN_SUFFIX,
  ORG_EVENTS_FOUNDATION_ID_MAX_LENGTH,
  ORG_EVENTS_FOUNDATION_QUERY_PARAM,
  ORG_EVENTS_PARTICIPATION_COLUMN_SEGMENT,
  ORG_EVENTS_PARTICIPATION_OPTIONS,
  ORG_EVENTS_PARTICIPATION_QUERY_PARAM,
  ORG_EVENTS_SCOPE_OPTIONS,
  ORG_EVENTS_SCOPE_QUERY_PARAM,
  ORG_LENS_DEFAULT_TIME_RANGE,
  ORG_LENS_TIME_RANGES,
  VALID_ORG_EVENT_STATUS_VALUES,
} from '@lfx-one/shared/constants';
import type {
  EventAttendeeFoundationOptionRow,
  GetOrgEventsOptions,
  OrgEventsFilters,
  OrgEventsParticipation,
  OrgLensTimeRange,
  OrgPeopleSource,
} from '@lfx-one/shared/interfaces';
import {
  isOrgLensTimeRange,
  normalizeLegacyOrgLensTimeRange,
  orgLensTimeRangeDays,
  parseOrgEventsParticipation,
  parseOrgEventsScope,
} from '@lfx-one/shared/utils';
import type { Request } from 'express';

import { ServiceValidationError } from '../errors';
import { getStringQueryParam, parseOffsetPagination } from './validation.helper';

/**
 * Validate the Org Lens Events filters (`participation`, `eventScope`, `foundation`, `range`; lfx-self-serve#4598). Events count
 * company-email registrations and speaker records only, so there is no attribution filter: a legacy `?attribution=` is ignored and never reaches SQL.
 * A missing param is its default, an unknown value is a 400 before any SQL is built.
 */
export function parseOrgEventsFilters(req: Request, operation: string): OrgEventsFilters {
  const codeEventIds = parseCodeEventIds(req, operation);
  return {
    ...(codeEventIds.length > 0 ? { codeEventIds } : {}),
    participation: parseEnumParam(
      req,
      ORG_EVENTS_PARTICIPATION_QUERY_PARAM,
      parseOrgEventsParticipation,
      ORG_EVENTS_PARTICIPATION_OPTIONS,
      DEFAULT_ORG_EVENTS_PARTICIPATION,
      operation
    ),
    scope: parseEnumParam(req, ORG_EVENTS_SCOPE_QUERY_PARAM, parseOrgEventsScope, ORG_EVENTS_SCOPE_OPTIONS, DEFAULT_ORG_EVENTS_SCOPE, operation),
    foundation: parseFoundation(req, operation),
    range: parseRange(req, operation),
  };
}

/** `GET …/lens/events`: tab, search, status, page and sort, plus the Events filters. An unknown status is no status. */
export function parseOrgEventsListOptions(req: Request, operation: string): GetOrgEventsOptions {
  const { pageSize, offset } = parseOffsetPagination(req, { defaultPageSize: DEFAULT_EVENTS_PAGE_SIZE, maxPageSize: MAX_EVENTS_PAGE_SIZE });
  const rawStatus = getStringQueryParam(req, 'status');
  const filters = parseOrgEventsFilters(req, operation);
  return {
    isPast: req.query['isPast'] === 'true',
    searchQuery: getStringQueryParam(req, 'searchQuery'),
    status: rawStatus && VALID_ORG_EVENT_STATUS_VALUES.has(rawStatus) ? rawStatus : null,
    pageSize,
    offset,
    sortField: getStringQueryParam(req, 'sortField') ?? 'EVENT_START_DATE',
    sortOrder: String(req.query['sortOrder'] ?? 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC',
    participation: filters.participation,
    eventScope: filters.scope,
    foundation: filters.foundation,
    range: filters.range,
    ...(filters.codeEventIds ? { codeEventIds: filters.codeEventIds } : {}),
    ...(req.query[ORG_EVENTS_ONLY_CODE_EVENTS_QUERY_PARAM] === 'true' ? { onlyCodeEvents: true } : {}),
  };
}

/**
 * `ALL_COUNT_COMPANY_EMAIL`, `REGISTERED_COUNT_COMPANY_EMAIL` or `ATTENDED_COUNT_COMPANY_EMAIL` of `ORG_EVENTS` — the per-event
 * distinct-people count of a participation. Every column helper takes the source, since a CDP company's twin tables carry `_VERIFIED` columns only.
 */
export function orgEventsCountColumn(participation: OrgEventsParticipation, source: OrgPeopleSource = 'account'): string {
  return `${ORG_EVENTS_PARTICIPATION_COLUMN_SEGMENT[participation]}_COUNT_${ORG_EVENTS_COUNTED_COLUMN_SUFFIX[source]}`;
}

/** `HAS_FOOTPRINT_COMPANY_EMAIL` of `ORG_EVENTS` — whether the company has company-email activity at the event. */
export function orgEventsFootprintColumn(source: OrgPeopleSource = 'account'): string {
  return `HAS_FOOTPRINT_${ORG_EVENTS_COUNTED_COLUMN_SUFFIX[source]}`;
}

/** The accepted and submitted speaker counts of `ORG_EVENTS`: company-email speakers. A CDP company's submitted talks are not measured (NULL). */
export function orgEventsSpeakerCountColumns(source: OrgPeopleSource = 'account'): { accepted: string; submitted: string } {
  return source === 'account'
    ? { accepted: 'SPEAKER_ACCEPTED_COUNT_COMPANY_EMAIL', submitted: 'SPEAKER_SUBMITTED_COUNT_COMPANY_EMAIL' }
    : { accepted: 'ORG_SPEAKER_ACCEPTED_COUNT', submitted: 'ORG_SPEAKER_SUBMITTED_COUNT' };
}

/**
 * `ORG_EVENT_PARTICIPATION` predicate selecting the company-email attendees a participation counts (no leading `AND`):
 * the row-level conjunction flag dbt computes for the pair (`IS_COUNTED_REGISTERED_COMPANY_EMAIL`, `IS_COUNTED_ATTENDED_COMPANY_EMAIL`, ...).
 */
export function orgEventsAttendeePredicate(participation: OrgEventsParticipation, source: OrgPeopleSource = 'account'): string {
  return `IS_COUNTED_${ORG_EVENTS_PARTICIPATION_COLUMN_SEGMENT[participation]}_${ORG_EVENTS_COUNTED_COLUMN_SUFFIX[source]} = TRUE`;
}

/** Predicate for the accepted speakers whose own speaker record carries a company email (no leading `AND`): `IS_COUNTED_SPEAKER_COMPANY_EMAIL`. */
export function orgEventsSpeakerPredicate(source: OrgPeopleSource = 'account'): string {
  return `IS_COUNTED_SPEAKER_${ORG_EVENTS_COUNTED_COLUMN_SUFFIX[source]} = TRUE`;
}

/**
 * `ORG_EVENT_PARTICIPATION` predicate for a speaker of any status whose own speaker record carries a company email (no leading `AND`):
 * the one dbt flag `SPEAKER_SUBMITTED_COUNT_COMPANY_EMAIL` counts. Account tables only; a CDP company has accepted speakers alone.
 */
export function orgEventsSubmittedSpeakerPredicate(): string {
  return 'IS_SPK_COMPANY_EMAIL = TRUE';
}

/**
 * The range window on an event-date column: events on or after N days before today; empty for `all`. Inline, not bound —
 * the day count comes from the allow-listed range. Begins with `AND`, like the other Org Lens window predicates.
 */
export function orgEventsRangeWindow(column: string, range: OrgLensTimeRange): string {
  return range === 'all' ? '' : `AND ${column} >= DATEADD(day, -${orgLensTimeRangeDays(range)}, CURRENT_DATE())`;
}

/**
 * The foundation dropdown rows, one per foundation id. Names are normalized here, not in SQL, because `TRIM` in Snowflake strips
 * only spaces and a name padded with a tab, newline or no-break space would still split one foundation in two. A blank name
 * is skipped, and when one id carries several spellings the first in name order wins.
 */
export function distinctFoundationOptions(rows: EventAttendeeFoundationOptionRow[]): EventAttendeeFoundationOptionRow[] {
  const byId = new Map<string, EventAttendeeFoundationOptionRow>();
  const named = rows
    .map((row) => ({ FOUNDATION_ID: row.FOUNDATION_ID, FOUNDATION_NAME: (row.FOUNDATION_NAME ?? '').trim() }))
    .filter((row) => row.FOUNDATION_ID && row.FOUNDATION_NAME)
    .sort((a, b) => a.FOUNDATION_NAME.localeCompare(b.FOUNDATION_NAME) || a.FOUNDATION_ID.localeCompare(b.FOUNDATION_ID));
  for (const row of named) {
    if (!byId.has(row.FOUNDATION_ID)) byId.set(row.FOUNDATION_ID, row);
  }
  return [...byId.values()].sort((a, b) => a.FOUNDATION_NAME.localeCompare(b.FOUNDATION_NAME) || a.FOUNDATION_ID.localeCompare(b.FOUNDATION_ID));
}

function parseEnumParam<T extends string>(
  req: Request,
  field: string,
  parse: (value: string | undefined) => T | null,
  options: readonly { value: T }[],
  fallback: T,
  operation: string
): T {
  const raw = getStringQueryParam(req, field);
  if (!raw) {
    return fallback;
  }
  const value = parse(raw);
  if (value === null) {
    throw ServiceValidationError.forField(field, `Invalid ${field} value. Allowed: ${options.map((option) => option.value).join(', ')}`, { operation });
  }
  return value;
}

/** Missing → All Foundations (`''`); the id is only ever bound, so any short string is safe. */
function parseFoundation(req: Request, operation: string): string {
  const raw = getStringQueryParam(req, ORG_EVENTS_FOUNDATION_QUERY_PARAM);
  if (!raw) {
    return '';
  }
  if (raw.length > ORG_EVENTS_FOUNDATION_ID_MAX_LENGTH) {
    throw ServiceValidationError.forField(ORG_EVENTS_FOUNDATION_QUERY_PARAM, 'Invalid foundation value', { operation });
  }
  return raw;
}

/** The events the company holds codes for. Only ever bound, and only matched within the company's own rows. */
function parseCodeEventIds(req: Request, operation: string): string[] {
  const raw = getStringQueryParam(req, ORG_EVENTS_CODE_EVENTS_QUERY_PARAM);
  if (!raw) {
    return [];
  }
  const ids = [...new Set(raw.split(',').filter(Boolean))].sort();
  if (ids.length > ORG_EVENTS_MAX_CODE_EVENTS || !ids.every((id) => EVENT_WORKSPACE_EVENT_ID_PATTERN.test(id))) {
    throw ServiceValidationError.forField(ORG_EVENTS_CODE_EVENTS_QUERY_PARAM, 'Invalid event IDs', { operation });
  }
  return ids;
}

/** Missing → the default; the legacy `12mo` → `365d`; any other unknown value → 400. */
function parseRange(req: Request, operation: string): OrgLensTimeRange {
  const raw = getStringQueryParam(req, 'range');
  if (!raw) {
    return ORG_LENS_DEFAULT_TIME_RANGE;
  }
  const range = normalizeLegacyOrgLensTimeRange(raw);
  if (!isOrgLensTimeRange(range)) {
    throw ServiceValidationError.forField('range', `Invalid range value. Allowed: ${ORG_LENS_TIME_RANGES.join(', ')}`, { operation });
  }
  return range;
}
