// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal, WritableSignal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, Params, provideRouter, Router } from '@angular/router';
import type { Account, OrgAuditLogEntry, OrgAuditLogResponse } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgAuditLogService } from '@services/org-audit-log.service';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgAuditLogComponent } from './org-audit-log.component';

describe('OrgAuditLogComponent', () => {
  const ACME = { accountId: '0014100000MgaAAAAA', accountName: 'Acme Cloud', uid: '0014100000MgaAAAAA' } as Account;

  let selectedAccount: WritableSignal<Account>;
  let responses: Subject<OrgAuditLogResponse>[];
  let queryParamMap: BehaviorSubject<ParamMap>;
  let navigate: ReturnType<typeof vi.spyOn>;
  let getAuditLog: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<OrgAuditLogComponent>;
  let consoleError: ReturnType<typeof vi.spyOn>;

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null => element().querySelector(`[data-testid="${id}"]`);
  const render = (params: Params = {}): void => {
    queryParamMap.next(convertToParamMap(params));
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(OrgAuditLogComponent);
    fixture.detectChanges();
  };
  const entry = (id: string): OrgAuditLogEntry => ({
    id,
    historyEntryKey: `history-${id}`,
    accountId: ACME.accountId,
    occurredAt: '2026-12-09T15:42:00.000Z',
    changeKind: 'member_added',
    changedFields: [],
    groupType: 'board',
    committeeUid: null,
    committeeName: null,
    projectUid: null,
    beforeMemberName: null,
    afterMemberName: 'Sam Example',
    beforeRoleName: null,
    afterRoleName: 'Voting Rep',
    beforeVotingStatus: null,
    afterVotingStatus: null,
    beforeOrganizationName: null,
    afterOrganizationName: null,
    isBeforeCompany: false,
    isAfterCompany: true,
    actorName: null,
    actorType: 'lf_staff',
    isImpersonated: false,
    isHighImpact: true,
    highImpactReason: 'committee_change',
  });
  const page = (total: number, rows = Math.min(total, 50), overrides: Partial<OrgAuditLogResponse> = {}): OrgAuditLogResponse => ({
    data: Array.from({ length: rows }, (_, index) => entry(`row-${index + 1}`)),
    total,
    page: 1,
    pageSize: 50,
    summary: { companyEmployee: 0, lfStaff: total, automated: 0, highImpact: total },
    complete: true,
    excludedCount: 0,
    ...overrides,
  });
  const lastNavigation = (): Params => (navigate.mock.calls.at(-1) as [unknown[], { queryParams: Params }])[1].queryParams;
  const answer = (outcome: OrgAuditLogResponse | Error | HttpErrorResponse): void => {
    const latest = responses[responses.length - 1];
    if (outcome instanceof Error || outcome instanceof HttpErrorResponse) latest.error(outcome);
    else latest.next(outcome);
    fixture.detectChanges();
  };

  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    selectedAccount = signal(ACME);
    responses = [];
    getAuditLog = vi.fn(() => {
      const response = new Subject<OrgAuditLogResponse>();
      responses.push(response);
      return response;
    });
    queryParamMap = new BehaviorSubject<ParamMap>(convertToParamMap({}));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap,
            get snapshot() {
              return { queryParamMap: queryParamMap.value };
            },
          },
        },
        { provide: AccountContextService, useValue: { selectedAccount } },
        { provide: OrgAuditLogService, useValue: { getAuditLog } },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('titles the page with the company name and the subtitle, with no Export CSV or other header action', () => {
    render();

    expect(byTestId('org-audit-log-title')?.textContent?.trim()).toBe('Audit Log — Acme Cloud');
    expect(byTestId('org-audit-log-subtitle')?.textContent?.trim()).toBe(
      "Every change to your company's LFX records, by employees, LF staff and automated syncs."
    );
    expect(element().textContent).not.toMatch(/export/i);
    expect(element().querySelector('header button')).toBeNull();
  });

  it('asks for the selected company with the default query: past 30 days, newest first, 50 rows', () => {
    render();

    expect(getAuditLog).toHaveBeenCalledWith(
      ACME.uid,
      expect.objectContaining({ performedBy: null, types: [], highImpactOnly: false, search: '', sort: 'date', direction: 'desc', page: 1, pageSize: 50 })
    );
    const [, query] = getAuditLog.mock.calls[0] as [string, { from: string; to: string }];
    expect(Date.parse(`${query.to}T00:00:00Z`) - Date.parse(`${query.from}T00:00:00Z`)).toBe(30 * 86_400_000);
  });

  it('shows skeletons while the log loads', () => {
    render();

    expect(byTestId('org-audit-log-loading')).not.toBeNull();
    expect(byTestId('org-audit-log-card')).toBeNull();
  });

  it('shows "No changes in this period" inside the log card, below the toolbar slot, when the period has no changes', () => {
    render();
    answer(page(0));

    expect(byTestId('org-audit-log-loading')).toBeNull();
    expect(byTestId('org-audit-log-summary-slot')).not.toBeNull();
    const card = byTestId('org-audit-log-card');
    expect(card?.querySelector('[data-testid="org-audit-log-toolbar-slot"]')).not.toBeNull();
    expect(card?.querySelector('[data-testid="org-audit-log-empty"]')?.textContent).toContain('No changes in this period');
    expect(byTestId('org-audit-log-table-slot')).toBeNull();
  });

  it('lays out the summary cards slot, then one card holding the toolbar and table slots, when there are changes', () => {
    render();
    answer(page(12));

    const summary = byTestId('org-audit-log-summary-slot');
    const card = byTestId('org-audit-log-card');
    expect(summary?.compareDocumentPosition(card!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const toolbar = card?.querySelector('[data-testid="org-audit-log-toolbar-slot"]');
    const table = card?.querySelector('[data-testid="org-audit-log-table-slot"]');
    expect(toolbar?.compareDocumentPosition(table!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(table?.classList).toContain('overflow-x-auto');
    expect(table?.querySelector('[data-testid="org-audit-log-table"]')).not.toBeNull();
    expect(toolbar?.classList).toContain('flex-wrap');
    expect(byTestId('org-audit-log-empty')).toBeNull();
  });

  it('shows the error state when the log fails to load, and loads again on Try again', () => {
    render();
    answer(new Error('boom'));

    const error = byTestId('org-audit-log-error');
    expect(error?.textContent).toContain("We couldn't load the audit log");
    expect(consoleError).toHaveBeenCalledWith('Failed to load the company audit log', expect.any(Error));

    error?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(getAuditLog).toHaveBeenCalledTimes(2);
    expect(byTestId('org-audit-log-loading')).not.toBeNull();

    answer(page(0));
    expect(byTestId('org-audit-log-empty')).not.toBeNull();
  });

  it('reloads for a newly selected company and retitles the page', () => {
    render();
    answer(page(0));

    selectedAccount.set({ ...ACME, accountName: 'Globex', uid: '0014100000GlobexAA' });
    fixture.detectChanges();

    expect(getAuditLog).toHaveBeenCalledTimes(2);
    expect(getAuditLog).toHaveBeenLastCalledWith('0014100000GlobexAA', expect.objectContaining({ page: 1 }));
    expect(byTestId('org-audit-log-title')?.textContent?.trim()).toBe('Audit Log — Globex');
    expect(byTestId('org-audit-log-loading')).not.toBeNull();
  });

  it('logs a failed load without the search text in the request URL', () => {
    render({ search: 'Ada Lovelace' });
    answer(
      new HttpErrorResponse({
        status: 500,
        statusText: 'Server Error',
        url: 'https://app.example/api/orgs/0014100000MgaAAAAA/lens/audit-log?search=Ada%20Lovelace',
      })
    );

    expect(consoleError).toHaveBeenCalledWith('Failed to load the company audit log', {
      status: 500,
      statusText: 'Server Error',
      url: 'https://app.example/api/orgs/0014100000MgaAAAAA/lens/audit-log?search=redacted',
    });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain('Lovelace');
  });

  it('drops every invalid URL value in turn, not only the first', () => {
    render({ sort: 'nonsense', pageSize: '7' });
    expect(lastNavigation()).toEqual({ sort: null });

    queryParamMap.next(convertToParamMap({ pageSize: '7' }));
    fixture.detectChanges();

    expect(lastNavigation()).toEqual({ pageSize: null });
    expect(getAuditLog).toHaveBeenCalledTimes(1);
  });

  it('opens a newly selected company at its first page instead of the page in the URL', () => {
    render({ page: '3' });
    answer(page(200, 50, { page: 3 }));

    selectedAccount.set({ ...ACME, accountName: 'Globex', uid: '0014100000GlobexAA' });
    fixture.detectChanges();

    expect(getAuditLog).toHaveBeenCalledTimes(2);
    expect(getAuditLog).toHaveBeenLastCalledWith('0014100000GlobexAA', expect.objectContaining({ page: 1 }));
    expect(lastNavigation()).toEqual({ page: null });
    expect(byTestId('org-audit-log-loading')).not.toBeNull();

    queryParamMap.next(convertToParamMap({}));
    fixture.detectChanges();

    expect(getAuditLog).toHaveBeenCalledTimes(2);
  });

  it('pages and retries the new company from page 1 before the URL drops the old page', () => {
    render({ page: '3' });
    answer(page(200, 50, { page: 3 }));

    selectedAccount.set({ ...ACME, accountName: 'Globex', uid: '0014100000GlobexAA' });
    fixture.detectChanges();
    answer(page(200));

    byTestId('org-audit-log-table-next')?.querySelector('button')?.click();
    expect(lastNavigation()).toEqual({ page: 2 });

    fixture.componentInstance['retry']();
    fixture.detectChanges();
    expect(getAuditLog).toHaveBeenLastCalledWith('0014100000GlobexAA', expect.objectContaining({ page: 1 }));
  });

  it('loads a newly selected company when the URL carries page=1', () => {
    render({ page: '1' });
    answer(page(10));

    selectedAccount.set({ ...ACME, accountName: 'Globex', uid: '0014100000GlobexAA' });
    fixture.detectChanges();

    expect(getAuditLog).toHaveBeenCalledTimes(2);
    expect(getAuditLog).toHaveBeenLastCalledWith('0014100000GlobexAA', expect.objectContaining({ page: 1 }));
  });

  it('opens a newly selected company at its first page even when another URL value is invalid', () => {
    render({ page: '3', sort: 'nonsense' });
    answer(page(200));

    selectedAccount.set({ ...ACME, accountName: 'Globex', uid: '0014100000GlobexAA' });
    fixture.detectChanges();

    expect(getAuditLog).toHaveBeenCalledTimes(2);
    expect(getAuditLog).toHaveBeenLastCalledWith('0014100000GlobexAA', expect.objectContaining({ page: 1 }));
    expect((navigate.mock.calls as [unknown[], { queryParams: Params }][]).map(([, extras]) => extras.queryParams)).toContainEqual({ page: null });
  });

  it('never says "organization" in any state', () => {
    render();
    expect(element().textContent).not.toMatch(/organi[sz]ation/i);
    answer(page(0));
    expect(element().textContent).not.toMatch(/organi[sz]ation/i);
    answer(new Error('boom'));
    expect(element().textContent).not.toMatch(/organi[sz]ation/i);
  });

  it('asks for the sort, direction, page and rows per page the URL carries', () => {
    render({ sort: 'performedBy', direction: 'asc', page: '2', pageSize: '25' });

    expect(getAuditLog).toHaveBeenCalledWith(ACME.uid, expect.objectContaining({ sort: 'performedBy', direction: 'asc', page: 2, pageSize: 25 }));
  });

  it('falls back to the default query when the URL carries a value the API would reject, and drops that value from the URL', () => {
    render({ sort: 'nonsense', pageSize: '25' });

    expect(getAuditLog).toHaveBeenCalledWith(ACME.uid, expect.objectContaining({ sort: 'date', direction: 'desc', page: 1 }));
    expect(lastNavigation()).toEqual({ sort: null });
  });

  it('keeps a new sort in the URL and goes back to the first page', () => {
    render({ page: '3' });
    answer(page(200, 50, { page: 3 }));

    fixture.componentInstance['onSortChange']({ sort: 'change', direction: 'asc' });

    expect(lastNavigation()).toEqual({ sort: 'change', direction: 'asc', page: null });
  });

  it('drops the sort from the URL when it returns to the default, newest first', () => {
    render({ sort: 'type', direction: 'asc' });

    fixture.componentInstance['onSortChange']({ sort: 'date', direction: 'desc' });

    expect(lastNavigation()).toEqual({ sort: null, direction: null, page: null });
  });

  it('keeps the page and rows per page in the URL', () => {
    render();
    fixture.componentInstance['onPageChange'](2);
    expect(lastNavigation()).toEqual({ page: 2 });
    fixture.componentInstance['onPageChange'](1);
    expect(lastNavigation()).toEqual({ page: null });
    fixture.componentInstance['onPageSizeChange'](100);
    expect(lastNavigation()).toEqual({ pageSize: 100, page: null });
    fixture.componentInstance['onPageSizeChange'](50);
    expect(lastNavigation()).toEqual({ pageSize: null, page: null });
  });

  it('keeps the current rows on screen, dimmed, while the next page loads', () => {
    render();
    answer(page(80));

    queryParamMap.next(convertToParamMap({ page: '2' }));
    fixture.detectChanges();

    expect(getAuditLog).toHaveBeenCalledTimes(2);
    expect(byTestId('org-audit-log-loading')).toBeNull();
    expect(byTestId('org-audit-log-table-grid')?.getAttribute('aria-busy')).toBe('true');
  });

  it('pages from the page the URL asks for while the previous page is still on screen', () => {
    render({ page: '3' });
    answer(page(200, 50, { page: 3 }));

    queryParamMap.next(convertToParamMap({ sort: 'change', direction: 'asc' }));
    fixture.detectChanges();
    expect(byTestId('org-audit-log-table-range')?.textContent?.trim()).toBe('Showing 101–150 of 200');
    byTestId('org-audit-log-table-next')?.querySelector('button')?.click();

    expect(lastNavigation()).toEqual({ page: 2 });
  });

  it('moves to the last page that has rows when the URL asks for a page past the end', () => {
    render({ page: '9' });
    answer(page(60, 0, { page: 9 }));

    expect(lastNavigation()).toEqual({ page: 2 });
  });

  it('shows "No changes match these filters" with Reset filters, and no table or footer, when filters match nothing', () => {
    render({ performedBy: 'lf_staff', sort: 'type' });
    answer(page(0));

    const noResults = byTestId('org-audit-log-no-results');
    expect(noResults?.textContent).toContain('No changes match these filters');
    expect(byTestId('org-audit-log-empty')).toBeNull();
    expect(byTestId('org-audit-log-table-footer')).toBeNull();

    noResults?.querySelector<HTMLElement>('[data-testid="empty-state-reset-filters"] button')?.click();
    expect(lastNavigation()).toEqual({ page: null, from: null, to: null, performedBy: null, types: null, highImpact: null, search: null });
  });

  it('drops a search still being typed when Reset filters is used', async () => {
    render({ performedBy: 'lf_staff' });
    answer(page(0));
    const search = byTestId('org-audit-log-toolbar-search')?.querySelector('input') as HTMLInputElement;
    search.value = 'board';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    byTestId('org-audit-log-no-results')?.querySelector<HTMLElement>('[data-testid="empty-state-reset-filters"] button')?.click();
    expect(lastNavigation()).toEqual({ page: null, from: null, to: null, performedBy: null, types: null, highImpact: null, search: null });
    queryParamMap.next(convertToParamMap({}));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 400));
    fixture.detectChanges();

    expect(search.value).toBe('');
    expect(lastNavigation()).toEqual({ page: null, from: null, to: null, performedBy: null, types: null, highImpact: null, search: null });
  });

  it('shows skeletons, not an empty state, while clearing filters reloads after an empty result', () => {
    render({ performedBy: 'lf_staff' });
    answer(page(0));

    queryParamMap.next(convertToParamMap({}));
    fixture.detectChanges();

    expect(byTestId('org-audit-log-loading')).not.toBeNull();
    expect(byTestId('org-audit-log-empty')).toBeNull();
    expect(byTestId('org-audit-log-no-results')).toBeNull();
  });

  it('shows "No changes in this period" when the URL only carries filters that narrow nothing', () => {
    render({ highImpact: 'false' });
    answer(page(0));

    expect(byTestId('org-audit-log-empty')).not.toBeNull();
    expect(byTestId('org-audit-log-no-results')).toBeNull();
  });

  it('puts the filter toolbar in the log card, showing the filters the URL carries', () => {
    render({ performedBy: 'lf_staff', highImpact: 'true' });
    answer(page(12));

    const toolbar = byTestId('org-audit-log-toolbar-slot')?.querySelector('[data-testid="org-audit-log-toolbar"]');
    expect(toolbar).not.toBeNull();
    expect(toolbar?.querySelector('[data-testid="org-audit-log-toolbar-performed-by"] [data-testid="ui-select-value"]')?.textContent?.trim()).toBe('LF staff');
    expect(toolbar?.querySelector('[data-testid="org-audit-log-toolbar-high-impact"]')).not.toBeNull();
    expect(toolbar?.querySelector('[data-testid="org-audit-log-toolbar-clear"]')).not.toBeNull();
  });

  it('writes a toolbar change to the URL and goes back to the first page', () => {
    render({ highImpact: 'true', page: '2' });
    answer(page(60, 10, { page: 2 }));

    byTestId('org-audit-log-toolbar-high-impact')?.querySelector<HTMLElement>('[data-testid="ui-chip-dismiss"]')?.click();
    fixture.detectChanges();

    expect(lastNavigation()).toEqual({ page: null, highImpact: null });
  });

  it('keeps the toolbar on screen while a filter change reloads after an empty result', () => {
    render({ performedBy: 'lf_staff' });
    answer(page(0));
    const toolbar = byTestId('org-audit-log-toolbar');

    queryParamMap.next(convertToParamMap({ performedBy: 'automated' }));
    fixture.detectChanges();

    expect(byTestId('org-audit-log-toolbar')).toBe(toolbar);
    expect(byTestId('org-audit-log-card')?.querySelector('[data-testid="org-audit-log-loading"]')).not.toBeNull();
    expect(byTestId('org-audit-log-no-results')).toBeNull();
  });
});
