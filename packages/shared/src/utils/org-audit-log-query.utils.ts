// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MS_PER_DAY } from '../constants/event-payments.constants';
import {
  ORG_AUDIT_LOG_ACTOR_TYPES,
  ORG_AUDIT_LOG_DEFAULT_PAGE_SIZE,
  ORG_AUDIT_LOG_DEFAULT_RANGE_DAYS,
  ORG_AUDIT_LOG_DEFAULT_SORT,
  ORG_AUDIT_LOG_DEFAULT_SORT_DIRECTION,
  ORG_AUDIT_LOG_GROUP_TYPES,
  ORG_AUDIT_LOG_MAX_PAGE,
  ORG_AUDIT_LOG_PAGE_SIZES,
  ORG_AUDIT_LOG_QUERY_PARAMS,
  ORG_AUDIT_LOG_SEARCH_MAX_LENGTH,
  ORG_AUDIT_LOG_SORT_DIRECTIONS,
  ORG_AUDIT_LOG_SORT_FIELDS,
} from '../constants/org-audit-log.constants';
import { ISO_DATE_REGEX } from '../constants/regex.constants';
import type {
  OrgAuditLogActorType,
  OrgAuditLogGroupType,
  OrgAuditLogPageRange,
  OrgAuditLogPageSize,
  OrgAuditLogQuery,
  OrgAuditLogQueryParseResult,
  OrgAuditLogSortDirection,
  OrgAuditLogSortField,
} from '../interfaces/org-audit-log.interface';

class OrgAuditLogQueryFieldError extends Error {
  public readonly field: string;

  public constructor(field: string, message: string) {
    super(message);
    this.field = field;
  }
}

export function orgAuditLogDefaultQuery(today: Date): OrgAuditLogQuery {
  const to = isoDay(today);
  return {
    from: shiftDay(to, -ORG_AUDIT_LOG_DEFAULT_RANGE_DAYS),
    to,
    performedBy: null,
    types: [],
    highImpactOnly: false,
    search: '',
    sort: ORG_AUDIT_LOG_DEFAULT_SORT,
    direction: ORG_AUDIT_LOG_DEFAULT_SORT_DIRECTION,
    page: 1,
    pageSize: ORG_AUDIT_LOG_DEFAULT_PAGE_SIZE,
  };
}

export function parseOrgAuditLogQuery(raw: Readonly<Record<string, unknown>>, today: Date): OrgAuditLogQueryParseResult {
  try {
    return { query: readQuery(raw, today), error: null };
  } catch (error) {
    if (error instanceof OrgAuditLogQueryFieldError) {
      return { query: null, error: { field: error.field, message: error.message } };
    }
    throw error;
  }
}

export function orgAuditLogQueryParams(query: OrgAuditLogQuery): Record<string, string> {
  const params: Record<string, string> = {
    [ORG_AUDIT_LOG_QUERY_PARAMS.from]: query.from,
    [ORG_AUDIT_LOG_QUERY_PARAMS.to]: query.to,
    [ORG_AUDIT_LOG_QUERY_PARAMS.sort]: query.sort,
    [ORG_AUDIT_LOG_QUERY_PARAMS.direction]: query.direction,
    [ORG_AUDIT_LOG_QUERY_PARAMS.page]: String(query.page),
    [ORG_AUDIT_LOG_QUERY_PARAMS.pageSize]: String(query.pageSize),
  };
  if (query.performedBy) params[ORG_AUDIT_LOG_QUERY_PARAMS.performedBy] = query.performedBy;
  if (query.types.length > 0) params[ORG_AUDIT_LOG_QUERY_PARAMS.types] = query.types.join(',');
  if (query.highImpactOnly) params[ORG_AUDIT_LOG_QUERY_PARAMS.highImpact] = 'true';
  const search = query.search.trim();
  if (search) params[ORG_AUDIT_LOG_QUERY_PARAMS.search] = search;
  return params;
}

export function orgAuditLogPageRange(page: number, pageSize: number, total: number): OrgAuditLogPageRange {
  const safeTotal = Math.max(0, total);
  const first = Math.min(safeTotal, (page - 1) * pageSize + 1);
  const last = Math.min(safeTotal, page * pageSize);
  return { first, last, total: safeTotal, hasPrevious: page > 1, hasNext: page * pageSize < safeTotal };
}

export function orgAuditLogLastPage(pageSize: number, total: number): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / pageSize));
}

function readQuery(raw: Readonly<Record<string, unknown>>, today: Date): OrgAuditLogQuery {
  const defaults = orgAuditLogDefaultQuery(today);
  const fromValue = readDay(raw, ORG_AUDIT_LOG_QUERY_PARAMS.from);
  const toValue = readDay(raw, ORG_AUDIT_LOG_QUERY_PARAMS.to);
  const to = toValue ?? defaults.to;
  const from = fromValue ?? shiftDay(to, -ORG_AUDIT_LOG_DEFAULT_RANGE_DAYS);
  if (!isCalendarDay(from)) {
    throw new OrgAuditLogQueryFieldError(ORG_AUDIT_LOG_QUERY_PARAMS.to, 'to is too early to start a default range from');
  }
  if (from > to) {
    throw new OrgAuditLogQueryFieldError(ORG_AUDIT_LOG_QUERY_PARAMS.from, 'from must be on or before to');
  }

  return {
    from,
    to,
    performedBy: readEnum<OrgAuditLogActorType>(raw, ORG_AUDIT_LOG_QUERY_PARAMS.performedBy, ORG_AUDIT_LOG_ACTOR_TYPES) ?? null,
    types: readTypes(raw),
    highImpactOnly: readBoolean(raw, ORG_AUDIT_LOG_QUERY_PARAMS.highImpact),
    search: readSearch(raw),
    sort: readEnum<OrgAuditLogSortField>(raw, ORG_AUDIT_LOG_QUERY_PARAMS.sort, ORG_AUDIT_LOG_SORT_FIELDS) ?? defaults.sort,
    direction: readEnum<OrgAuditLogSortDirection>(raw, ORG_AUDIT_LOG_QUERY_PARAMS.direction, ORG_AUDIT_LOG_SORT_DIRECTIONS) ?? defaults.direction,
    page: readPage(raw),
    pageSize: readPageSize(raw) ?? defaults.pageSize,
  };
}

function readString(raw: Readonly<Record<string, unknown>>, name: string): string | undefined {
  const value = raw[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new OrgAuditLogQueryFieldError(name, `${name} must be provided once, as a single string value`);
  }
  return value;
}

function readEnum<T extends string>(raw: Readonly<Record<string, unknown>>, name: string, allowed: readonly T[]): T | undefined {
  const value = readString(raw, name);
  if (value === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(value)) {
    throw new OrgAuditLogQueryFieldError(name, `${name} must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

function readDay(raw: Readonly<Record<string, unknown>>, name: string): string | undefined {
  const value = readString(raw, name);
  if (value === undefined) return undefined;
  if (!isCalendarDay(value)) {
    throw new OrgAuditLogQueryFieldError(name, `${name} must be a calendar date (YYYY-MM-DD)`);
  }
  return value;
}

function readTypes(raw: Readonly<Record<string, unknown>>): OrgAuditLogGroupType[] {
  const value = readString(raw, ORG_AUDIT_LOG_QUERY_PARAMS.types);
  if (value === undefined) return [];
  const types = value.split(',').map((part) => part.trim());
  if (types.some((type) => !(ORG_AUDIT_LOG_GROUP_TYPES as readonly string[]).includes(type))) {
    throw new OrgAuditLogQueryFieldError(ORG_AUDIT_LOG_QUERY_PARAMS.types, `types must be a comma-separated list of: ${ORG_AUDIT_LOG_GROUP_TYPES.join(', ')}`);
  }
  return ORG_AUDIT_LOG_GROUP_TYPES.filter((type) => types.includes(type));
}

function readBoolean(raw: Readonly<Record<string, unknown>>, name: string): boolean {
  const value = readString(raw, name);
  if (value === undefined || value === 'false') return false;
  if (value === 'true') return true;
  throw new OrgAuditLogQueryFieldError(name, `${name} must be true or false`);
}

function readSearch(raw: Readonly<Record<string, unknown>>): string {
  const value = readString(raw, ORG_AUDIT_LOG_QUERY_PARAMS.search)?.trim() ?? '';
  if (value.length > ORG_AUDIT_LOG_SEARCH_MAX_LENGTH) {
    throw new OrgAuditLogQueryFieldError(ORG_AUDIT_LOG_QUERY_PARAMS.search, `search must be at most ${ORG_AUDIT_LOG_SEARCH_MAX_LENGTH} characters`);
  }
  return value;
}

function readPage(raw: Readonly<Record<string, unknown>>): number {
  const value = readString(raw, ORG_AUDIT_LOG_QUERY_PARAMS.page);
  if (value === undefined) return 1;
  const page = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(page) || page < 1 || page > ORG_AUDIT_LOG_MAX_PAGE) {
    throw new OrgAuditLogQueryFieldError(ORG_AUDIT_LOG_QUERY_PARAMS.page, `page must be a whole number from 1 to ${ORG_AUDIT_LOG_MAX_PAGE}`);
  }
  return page;
}

function readPageSize(raw: Readonly<Record<string, unknown>>): OrgAuditLogPageSize | undefined {
  const value = readString(raw, ORG_AUDIT_LOG_QUERY_PARAMS.pageSize);
  if (value === undefined) return undefined;
  const size = ORG_AUDIT_LOG_PAGE_SIZES.find((allowed) => String(allowed) === value);
  if (size === undefined) {
    throw new OrgAuditLogQueryFieldError(ORG_AUDIT_LOG_QUERY_PARAMS.pageSize, `pageSize must be one of: ${ORG_AUDIT_LOG_PAGE_SIZES.join(', ')}`);
  }
  return size;
}

function isCalendarDay(value: string): boolean {
  return ISO_DATE_REGEX.test(value) && isoDay(new Date(`${value}T00:00:00Z`)) === value;
}

function isoDay(date: Date): string {
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

function shiftDay(day: string, days: number): string {
  return isoDay(new Date(Date.parse(`${day}T00:00:00Z`) + days * MS_PER_DAY));
}
