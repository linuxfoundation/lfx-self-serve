// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { OrgAuditLogEntry } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { OrgAuditLogTableComponent } from './org-audit-log-table.component';

function entry(overrides: Partial<OrgAuditLogEntry> = {}): OrgAuditLogEntry {
  return {
    id: 'row-1',
    historyEntryKey: 'history-1',
    accountId: 'account-1',
    occurredAt: '2026-12-09T15:42:00.000Z',
    changeKind: 'member_updated',
    changedFields: ['member_name'],
    groupType: 'board',
    committeeUid: 'committee-1',
    committeeName: 'Example Governing Board',
    projectUid: null,
    beforeMemberName: 'Old Person',
    afterMemberName: 'New Person',
    beforeRoleName: 'Voting Rep',
    afterRoleName: 'Voting Rep',
    beforeVotingStatus: null,
    afterVotingStatus: null,
    beforeOrganizationName: null,
    afterOrganizationName: null,
    isBeforeCompany: true,
    isAfterCompany: true,
    actorName: 'Pat Example',
    actorType: 'company_employee',
    isImpersonated: false,
    isHighImpact: true,
    highImpactReason: 'committee_change',
    ...overrides,
  };
}

const ROWS: OrgAuditLogEntry[] = [
  entry(),
  entry({
    id: 'row-2',
    changeKind: 'member_added',
    changedFields: [],
    groupType: 'committee',
    committeeName: 'Example Marketing Committee',
    afterMemberName: 'Sam Example',
    afterRoleName: null,
    actorType: 'lf_staff',
  }),
  entry({ id: 'row-3', changeKind: 'member_removed', changedFields: [], beforeMemberName: 'Rob Example', committeeUid: null }),
  entry({
    id: 'row-4',
    changedFields: ['role'],
    beforeRoleName: 'Chair',
    afterRoleName: 'Director',
    actorName: null,
    actorType: 'automated',
    committeeName: null,
  }),
];

describe('OrgAuditLogTableComponent', () => {
  let fixture: ComponentFixture<OrgAuditLogTableComponent>;

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const all = (id: string): HTMLElement[] => Array.from(element().querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const one = (id: string): HTMLElement | null => element().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const text = (node: Element | null | undefined): string => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  const render = (inputs: Record<string, unknown> = {}): void => {
    fixture = TestBed.createComponent(OrgAuditLogTableComponent);
    fixture.componentRef.setInput('entries', ROWS);
    fixture.componentRef.setInput('total', ROWS.length);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: PLATFORM_ID, useValue: 'server' }] });
  });

  it('is a real table with five columns, the sorted header announcing its direction, and Before → After not sortable', () => {
    render();

    const headers = Array.from(element().querySelectorAll('thead th'));
    expect(headers.map((th) => text(th))).toEqual(['Date', 'Change', 'Type', 'Before → After', 'Performed by']);
    expect(headers.map((th) => th.getAttribute('aria-sort'))).toEqual(['descending', null, null, null, null]);
    expect(headers[3].querySelector('button')).toBeNull();
    expect(element().querySelector('table caption')?.textContent?.trim()).toBe('Audit log');
  });

  it('marks the sorted column from its inputs', () => {
    render({ sort: 'performedBy', direction: 'asc' });

    const headers = Array.from(element().querySelectorAll('thead th'));
    expect(headers[0].getAttribute('aria-sort')).toBeNull();
    expect(headers[4].getAttribute('aria-sort')).toBe('ascending');
  });

  it('shows the date with the time and timezone beneath', () => {
    render();

    const date = all('org-audit-log-table-date')[0];
    expect(text(date.firstElementChild)).toBe('Dec 09, 2026');
    expect(text(date.lastElementChild)).toBe('3:42 PM UTC');
  });

  it('words the change without the person and links the board or committee to its group page', () => {
    render();

    const [replace, add, remove, role] = all('org-audit-log-table-change');
    expect(text(replace)).toBe('Replaced Voting Rep · Example Governing Board');
    expect(replace.querySelector('a')?.getAttribute('href')).toBe('/groups/committee-1');
    expect(replace.querySelector('a')?.classList).toContain('text-blue-700');
    expect(text(add)).toBe('Added a member · Example Marketing Committee');
    expect(text(remove)).toBe('Removed Voting Rep · Example Governing Board');
    expect(remove.querySelector('a')).toBeNull();
    expect(text(role)).toBe('Changed role');
  });

  it('shows the type label beside its icon', () => {
    render();

    expect(all('org-audit-log-table-type').map((cell) => text(cell))).toEqual(['Boards', 'Committees', 'Boards', 'Boards']);
  });

  it('draws a replacement struck through then the new value, an addition as "+ Name" and a removal as "− Name" struck through', () => {
    render();

    const [replace, add, remove, role] = all('org-audit-log-table-values');
    expect(text(replace)).toBe('From Old Person to New Person');
    expect(replace.querySelector('.line-through')?.textContent).toContain('Old Person');
    expect(text(add)).toBe('Added + Sam Example');
    expect(add.querySelector('.text-emerald-700')).not.toBeNull();
    expect(text(remove)).toBe('Removed − Rob Example');
    expect(remove.querySelector('.text-red-600.line-through')).not.toBeNull();
    expect(text(role)).toBe('From Chair to Director');
  });

  it('shows the person with an actor-type badge, and an automated row with no person', () => {
    render();

    const [employee, staff, , automated] = all('org-audit-log-table-actor');
    expect(text(employee)).toBe('Pat Example Company employee');
    expect(text(staff)).toBe('Pat Example LF staff');
    expect(automated.querySelector('[data-testid="org-audit-log-table-actor-name"]')).toBeNull();
    expect(text(automated)).toBe('Automated');
  });

  it('shows the range, the total and a rows-per-page select, and disables previous and next at the ends', () => {
    render({ total: 4 });

    expect(text(one('org-audit-log-table-range'))).toBe('Showing 1–4 of 4');
    expect(one('org-audit-log-table-range')?.getAttribute('aria-live')).toBe('polite');
    expect(one('org-audit-log-table-page-size')).not.toBeNull();
    expect(one('org-audit-log-table-previous')?.querySelector('button')?.disabled).toBe(true);
    expect(one('org-audit-log-table-next')?.querySelector('button')?.disabled).toBe(true);
  });

  it('asks for the next and previous page from a middle page', () => {
    render({ total: 120, page: 2, pageSize: 25 });
    const pages: number[] = [];
    fixture.componentInstance.pageChange.subscribe((page) => pages.push(page));

    expect(text(one('org-audit-log-table-range'))).toBe('Showing 26–50 of 120');
    one('org-audit-log-table-next')?.querySelector('button')?.click();
    one('org-audit-log-table-previous')?.querySelector('button')?.click();
    expect(pages).toEqual([3, 1]);
  });

  it('asks for a new sort when a header is clicked', () => {
    render();
    const sorts: unknown[] = [];
    fixture.componentInstance.sortChange.subscribe((sort) => sorts.push(sort));

    element().querySelectorAll<HTMLButtonElement>('thead th button')[1].click();
    expect(sorts).toEqual([{ sort: 'change', direction: 'asc' }]);
  });

  it('asks for a new page size only when it changes', () => {
    render();
    const sizes: number[] = [];
    fixture.componentInstance.pageSizeChange.subscribe((size) => sizes.push(size));
    fixture.componentInstance['onPageSize']('50');
    fixture.componentInstance['onPageSize']('100');
    fixture.componentInstance['onPageSize']('7');
    expect(sizes).toEqual([100]);
  });

  it('dims the rows and marks the table busy while a new page loads', () => {
    render({ refreshing: true });

    const grid = one('org-audit-log-table-grid');
    expect(grid?.classList).toContain('opacity-60');
    expect(grid?.getAttribute('aria-busy')).toBe('true');
  });

  it('masks the rows in Session Replay and names every click inside the grid with a fixed label', () => {
    render();

    const grid = one('org-audit-log-table-grid');
    expect(grid?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(grid?.getAttribute('data-dd-action-name')).toBe('Audit log table');
  });

  it('never says "organization"', () => {
    render();
    expect(element().textContent).not.toMatch(/organi[sz]ation/i);
  });
});
