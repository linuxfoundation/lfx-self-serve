// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Account, OrgAuditLogPage } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgAuditLogService } from '@services/org-audit-log.service';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgAuditLogComponent } from './org-audit-log.component';

describe('OrgAuditLogComponent', () => {
  const ACME = { accountId: '0014100000MgaAAAAA', accountName: 'Acme Cloud', uid: '0014100000MgaAAAAA' } as Account;

  let selectedAccount: WritableSignal<Account>;
  let responses: Subject<OrgAuditLogPage>[];
  let getAuditLog: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<OrgAuditLogComponent>;
  let consoleError: ReturnType<typeof vi.spyOn>;

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null => element().querySelector(`[data-testid="${id}"]`);
  const render = (): void => {
    fixture = TestBed.createComponent(OrgAuditLogComponent);
    fixture.detectChanges();
  };
  const answer = (outcome: OrgAuditLogPage | Error): void => {
    const latest = responses[responses.length - 1];
    if (outcome instanceof Error) latest.error(outcome);
    else latest.next(outcome);
    fixture.detectChanges();
  };

  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    selectedAccount = signal(ACME);
    responses = [];
    getAuditLog = vi.fn(() => {
      const response = new Subject<OrgAuditLogPage>();
      responses.push(response);
      return response;
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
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
    answer({ total: 0 });

    expect(byTestId('org-audit-log-loading')).toBeNull();
    expect(byTestId('org-audit-log-summary-slot')).not.toBeNull();
    const card = byTestId('org-audit-log-card');
    expect(card?.querySelector('[data-testid="org-audit-log-toolbar-slot"]')).not.toBeNull();
    expect(card?.querySelector('[data-testid="org-audit-log-empty"]')?.textContent).toContain('No changes in this period');
    expect(byTestId('org-audit-log-table-slot')).toBeNull();
  });

  it('lays out the summary cards slot, then one card holding the toolbar and table slots, when there are changes', () => {
    render();
    answer({ total: 12 });

    const summary = byTestId('org-audit-log-summary-slot');
    const card = byTestId('org-audit-log-card');
    expect(summary?.compareDocumentPosition(card!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const toolbar = card?.querySelector('[data-testid="org-audit-log-toolbar-slot"]');
    const table = card?.querySelector('[data-testid="org-audit-log-table-slot"]');
    expect(toolbar?.compareDocumentPosition(table!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(table?.classList).toContain('overflow-x-auto');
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

    answer({ total: 0 });
    expect(byTestId('org-audit-log-empty')).not.toBeNull();
  });

  it('reloads for a newly selected company and retitles the page', () => {
    render();
    answer({ total: 0 });

    selectedAccount.set({ ...ACME, accountName: 'Globex', uid: '0014100000GlobexAA' });
    fixture.detectChanges();

    expect(getAuditLog).toHaveBeenCalledTimes(2);
    expect(getAuditLog).toHaveBeenLastCalledWith('0014100000GlobexAA', expect.objectContaining({ page: 1 }));
    expect(byTestId('org-audit-log-title')?.textContent?.trim()).toBe('Audit Log — Globex');
    expect(byTestId('org-audit-log-loading')).not.toBeNull();
  });

  it('never says "organization" in any state', () => {
    render();
    expect(element().textContent).not.toMatch(/organi[sz]ation/i);
    answer({ total: 0 });
    expect(element().textContent).not.toMatch(/organi[sz]ation/i);
    answer(new Error('boom'));
    expect(element().textContent).not.toMatch(/organi[sz]ation/i);
  });
});
