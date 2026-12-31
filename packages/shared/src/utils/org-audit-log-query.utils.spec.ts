// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { OrgAuditLogQuery } from '../interfaces/org-audit-log.interface';
import {
  formatOrgAuditLogDay,
  orgAuditLogClearedFilterParams,
  orgAuditLogDateRange,
  orgAuditLogDateRangeParams,
  orgAuditLogDateToDay,
  orgAuditLogDateWindowParams,
  orgAuditLogDayToDate,
  orgAuditLogDefaultQuery,
  orgAuditLogLastPage,
  orgAuditLogPageRange,
  orgAuditLogQueryParams,
  parseOrgAuditLogQuery,
} from './org-audit-log-query.utils';

const TODAY = new Date('2026-12-29T15:30:00Z');

function parse(raw: Record<string, unknown>) {
  return parseOrgAuditLogQuery(raw, TODAY);
}

describe('orgAuditLogDefaultQuery', () => {
  it('covers the past 30 days, newest first, 50 rows', () => {
    expect(orgAuditLogDefaultQuery(TODAY)).toEqual({
      from: '2026-11-29',
      to: '2026-12-29',
      performedBy: null,
      types: [],
      highImpactOnly: false,
      search: '',
      sort: 'date',
      direction: 'desc',
      page: 1,
      pageSize: 50,
    });
  });
});

describe('parseOrgAuditLogQuery', () => {
  it('answers the default query when nothing is given', () => {
    expect(parse({})).toEqual({ query: orgAuditLogDefaultQuery(TODAY), error: null });
  });

  it('reads every parameter', () => {
    expect(
      parse({
        from: '2026-01-01',
        to: '2026-02-01',
        performedBy: 'lf_staff',
        types: 'committee,board',
        highImpact: 'true',
        search: '  board seat  ',
        sort: 'performedBy',
        direction: 'asc',
        page: '3',
        pageSize: '100',
      }).query
    ).toEqual({
      from: '2026-01-01',
      to: '2026-02-01',
      performedBy: 'lf_staff',
      types: ['board', 'committee'],
      highImpactOnly: true,
      search: 'board seat',
      sort: 'performedBy',
      direction: 'asc',
      page: 3,
      pageSize: 100,
    });
  });

  it.each([
    ['only from', { from: '2026-12-01' }, { from: '2026-12-01', to: '2026-12-29' }],
    ['only to', { to: '2026-06-30' }, { from: '2026-05-31', to: '2026-06-30' }],
    ['one day', { from: '2026-06-30', to: '2026-06-30' }, { from: '2026-06-30', to: '2026-06-30' }],
  ])('fills the other end of the range when given %s', (_label, raw, expected) => {
    expect(parse(raw).query).toMatchObject(expected);
  });

  it.each(['company_employee', 'lf_staff', 'automated'])('accepts performedBy=%s', (performedBy) => {
    expect(parse({ performedBy }).query?.performedBy).toBe(performedBy);
  });

  it.each(['date', 'change', 'type', 'performedBy'])('accepts sort=%s', (sort) => {
    expect(parse({ sort }).query?.sort).toBe(sort);
  });

  it.each(['25', '50', '100'])('accepts pageSize=%s', (pageSize) => {
    expect(parse({ pageSize }).query?.pageSize).toBe(Number(pageSize));
  });

  it('removes duplicate types', () => {
    expect(parse({ types: 'board,board' }).query?.types).toEqual(['board']);
  });

  it('reads highImpact=false as off', () => {
    expect(parse({ highImpact: 'false' }).query?.highImpactOnly).toBe(false);
  });

  it.each([
    ['from', { from: '2026-02-30' }],
    ['from', { from: '29-12-2026' }],
    ['to', { to: 'yesterday' }],
    ['to', { to: '0000-01-15' }],
    ['from', { from: '2026-12-02', to: '2026-12-01' }],
    ['performedBy', { performedBy: 'anyone' }],
    ['types', { types: 'board,key_contacts' }],
    ['types', { types: '' }],
    ['highImpact', { highImpact: 'yes' }],
    ['search', { search: 'x'.repeat(201) }],
    ['sort', { sort: 'actor_name' }],
    ['direction', { direction: 'up' }],
    ['page', { page: '0' }],
    ['page', { page: '1.5' }],
    ['page', { page: '100001' }],
    ['pageSize', { pageSize: '10' }],
    ['sort', { sort: ['date', 'type'] }],
    ['search', { search: { nested: 'x' } }],
  ])('rejects a bad %s', (field, raw) => {
    const result = parse(raw);
    expect(result.query).toBeNull();
    expect(result.error?.field).toBe(field);
  });
});

describe('orgAuditLogQueryParams', () => {
  it('writes only the parameters that differ from "no filter"', () => {
    expect(orgAuditLogQueryParams(orgAuditLogDefaultQuery(TODAY))).toEqual({
      from: '2026-11-29',
      to: '2026-12-29',
      sort: 'date',
      direction: 'desc',
      page: '1',
      pageSize: '50',
    });
  });

  it('round-trips through the parser', () => {
    const query: OrgAuditLogQuery = {
      from: '2026-03-01',
      to: '2026-03-31',
      performedBy: 'automated',
      types: ['board', 'committee'],
      highImpactOnly: true,
      search: 'voting',
      sort: 'type',
      direction: 'asc',
      page: 2,
      pageSize: 25,
    };
    expect(parse(orgAuditLogQueryParams(query)).query).toEqual(query);
  });
});

describe('orgAuditLogPageRange', () => {
  it.each([
    ['one short page', 1, 50, 12, { first: 1, last: 12, total: 12, hasPrevious: false, hasNext: false }],
    ['the first of several pages', 1, 25, 60, { first: 1, last: 25, total: 60, hasPrevious: false, hasNext: true }],
    ['a middle page', 2, 25, 60, { first: 26, last: 50, total: 60, hasPrevious: true, hasNext: true }],
    ['the last, partial page', 3, 25, 60, { first: 51, last: 60, total: 60, hasPrevious: true, hasNext: false }],
    ['a page that ends exactly on the total', 2, 25, 50, { first: 26, last: 50, total: 50, hasPrevious: true, hasNext: false }],
    ['an empty log', 1, 50, 0, { first: 0, last: 0, total: 0, hasPrevious: false, hasNext: false }],
  ])('covers %s', (_label, page, pageSize, total, range) => {
    expect(orgAuditLogPageRange(page, pageSize, total)).toEqual(range);
  });
});

describe('orgAuditLogLastPage', () => {
  it.each([
    [50, 0, 1],
    [50, 12, 1],
    [25, 50, 2],
    [25, 51, 3],
  ])('with %i rows per page and %i rows is page %i', (pageSize, total, lastPage) => {
    expect(orgAuditLogLastPage(pageSize, total)).toBe(lastPage);
  });
});

describe('orgAuditLogDateRange', () => {
  it.each([
    [{ from: '2026-12-22', to: '2026-12-29' }, 'past_7_days'],
    [{ from: '2026-11-29', to: '2026-12-29' }, 'past_30_days'],
    [{ from: '2026-09-30', to: '2026-12-29' }, 'past_90_days'],
    [{ from: '2026-12-01', to: '2026-12-29' }, 'custom'],
    [{ from: '2026-12-21', to: '2026-12-28' }, 'custom'],
  ] as const)('reads %o as %s', (dateWindow, range) => {
    expect(orgAuditLogDateRange(dateWindow, TODAY)).toBe(range);
  });
});

describe('orgAuditLogDateRangeParams', () => {
  it('writes explicit dates ending today for a preset other than the default', () => {
    expect(orgAuditLogDateRangeParams('past_7_days', TODAY)).toEqual({ from: '2026-12-22', to: '2026-12-29' });
    expect(orgAuditLogDateRangeParams('past_90_days', TODAY)).toEqual({ from: '2026-09-30', to: '2026-12-29' });
  });

  it('drops both dates for the default range', () => {
    expect(orgAuditLogDateRangeParams('past_30_days', TODAY)).toEqual({ from: null, to: null });
  });
});

describe('orgAuditLogDateWindowParams', () => {
  it('writes a custom window as it is', () => {
    expect(orgAuditLogDateWindowParams({ from: '2026-12-01', to: '2026-12-15' }, TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-15' });
  });

  it('drops both dates when the window is the default one', () => {
    expect(orgAuditLogDateWindowParams({ from: '2026-11-29', to: '2026-12-29' }, TODAY)).toEqual({ from: null, to: null });
  });
});

describe('orgAuditLogClearedFilterParams', () => {
  it('drops every filter key and nothing else', () => {
    expect(orgAuditLogClearedFilterParams()).toEqual({ from: null, to: null, performedBy: null, types: null, highImpact: null, search: null });
  });
});

describe('formatOrgAuditLogDay', () => {
  it('shows a calendar day the way the table shows dates, whatever the local timezone', () => {
    expect(formatOrgAuditLogDay('2026-12-01')).toBe('Dec 01, 2026');
  });

  it('shows nothing for a value that is not a calendar day', () => {
    expect(formatOrgAuditLogDay('2026-02-30')).toBe('');
  });
});

describe('orgAuditLogDayToDate and orgAuditLogDateToDay', () => {
  it('round-trip a calendar day through a local midnight date', () => {
    const date = orgAuditLogDayToDate('2026-03-08');
    expect(date?.getHours()).toBe(0);
    expect(orgAuditLogDateToDay(date as Date)).toBe('2026-03-08');
  });

  it('answers null for a value that is not a calendar day', () => {
    expect(orgAuditLogDayToDate('soon')).toBeNull();
  });
});
