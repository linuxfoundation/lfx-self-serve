// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MarketingOsService } from '@services/marketing-os.service';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MarketingOsAdminComputersComponent } from './marketing-os-admin-computers.component';
import { MarketingOsComputeUsageComponent } from './marketing-os-compute-usage.component';

const LONG = 'a-very-long-person-name-that-must-wrap-instead-of-pushing-the-stop-button-away';

function overview(change: Record<string, unknown> = {}, limits: Record<string, unknown> = {}) {
  return {
    limits: { revision: 1, awake: 5, monthlyBudget: 50, personHours: null, idleMinutes: 30, warnPercent: 80, savedAt: null, ...limits },
    maximum: { awake: 10, monthlyBudget: null },
    hourlyRate: 0.1,
    awake: [{ id: 'c1', personId: LONG, botId: 'brand', isolated: false, startedAt: new Date(Date.now() - 3_900_000).toISOString(), stopping: false }],
    waiting: 2,
    month: { seconds: 7200, cost: 42, unpricedSeconds: 0, budget: 50, resetsAt: '2027-02-01T00:00:00Z' },
    ...change,
  };
}

function open(service: Record<string, unknown> = {}) {
  const ended$ = new Subject<void>();
  const session = signal({ role: 'admin' });
  const mock = {
    session,
    ended$,
    failure: (error: { code?: string; status?: number }, fallback: string) => ({ code: error.code ?? 'ERROR', message: fallback, status: error.status ?? 500 }),
    get: vi.fn(() => of(overview())),
    put: vi.fn(() => of({ revision: 2 })),
    post: vi.fn(() => of({})),
    ...service,
  };
  TestBed.configureTestingModule({
    imports: [MarketingOsAdminComputersComponent, MarketingOsComputeUsageComponent],
    providers: [{ provide: MarketingOsService, useValue: mock }],
  });
  return { mock, ended$, session };
}

const find = (id: string): HTMLElement | null => document.querySelector(`[data-testid="marketing-os-${id}"]`);
const press = (id: string) => (find(id)?.querySelector('button') as HTMLButtonElement).click();
function type(fixture: ComponentFixture<unknown>, id: string, value: string): void {
  const field = find(id)?.querySelector('input') as HTMLInputElement;
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  fixture.detectChanges();
}
function page(): ComponentFixture<MarketingOsAdminComputersComponent> {
  const fixture = TestBed.createComponent(MarketingOsAdminComputersComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  return fixture;
}

describe('MarketingOsAdminComputersComponent', () => {
  it('shows who is awake, the line, and the budget with its warning', () => {
    open();
    page();
    expect(find('computers-status')?.textContent).toBe('1 of 5 awake · 2 waiting');
    expect(find('computers-row')?.textContent).toContain('Brand Manager · 1 h 5 min');
    expect(find('computers-spend')?.textContent?.replace(/\s+/g, ' ')).toContain('$42.00 of $50.00 · 2 h awake this month · Resets Feb 1 (UTC)');
    expect(find('computers-progress')?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).toBe('$42.00 of $50.00');
    expect(find('computers-warning')?.textContent).toContain('84% of the monthly budget is used. The warning is set at 80%.');
    expect(find('computers-limit-warn')?.textContent).toContain('From 1 to 100.');
  });

  it('gives no warning below the level, and says when warnings start without a budget', () => {
    open({ get: vi.fn(() => of(overview({ month: { ...overview().month, cost: 39.9 } }))) });
    const fixture = page();
    expect(find('computers-warning')).toBeNull();
    type(fixture, 'computers-limit-budget', '');
    expect(find('computers-limit-warn')?.textContent).toContain('Starts once a monthly budget is set.');
  });

  it('moves to the first field that needs fixing', async () => {
    open();
    const fixture = page();
    type(fixture, 'computers-limit-warn', '0');
    type(fixture, 'computers-limit-hours', 'x');
    press('computers-save');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(find('computers-limit-hours')?.querySelector('input'));
  });

  it('tells no price, no budget and a count above the limit apart', () => {
    const more = ['1', '2', '3', '4', '5', '6'].map((id) => ({ ...overview().awake[0], id }));
    open({
      get: vi.fn(() =>
        of(
          overview(
            { hourlyRate: null, awake: more, waiting: 0, month: { ...overview().month, cost: null, unpricedSeconds: 7200, budget: null } },
            { monthlyBudget: null }
          )
        )
      ),
    });
    page();
    expect(find('computers-status')?.textContent).toBe('6 awake · limit 5');
    expect(find('computers-spend')?.textContent).toContain('Rate not set');
    expect(find('computers-spend')?.textContent).toContain('No budget set');
    expect(find('computers-progress')).toBeNull();
    expect(find('computers-empty')).toBeNull();
    expect((find('computers-limit-budget')?.querySelector('input') as HTMLInputElement).disabled).toBe(true);
    expect(find('computers-limit-warn')?.textContent).toContain('a price per hour and a monthly budget');
  });

  it.each([
    [{ cost: null, budget: 500 }, 'No priced time yet · Budget $500.00 · 2 h awake this month'],
    [{ cost: null, budget: null }, 'No priced time yet · No budget set'],
    [{ cost: 0, budget: null, seconds: 0 }, '$0.00 · No budget set · 0 min awake this month'],
  ])('never says the rate is missing when there is one: %o', (month, words) => {
    open({ get: vi.fn(() => of(overview({ awake: [], waiting: 0, month: { ...overview().month, ...month } }))) });
    page();
    expect(find('computers-spend')?.textContent?.replace(/\s+/g, ' ')).toContain(words);
    expect(find('computers-empty')?.textContent).toContain('No computers awake');
  });

  it('builds on its own save when the refresh is slow or fails', () => {
    const { mock } = open();
    const fixture = page();
    const refresh = new Subject<ReturnType<typeof overview>>();
    mock.get.mockReturnValueOnce(refresh as never);
    type(fixture, 'computers-limit-awake', '3');
    press('computers-save');
    fixture.detectChanges();
    type(fixture, 'computers-limit-hours', '20');
    refresh.next(overview({}, { revision: 2, awake: 3 }));
    fixture.detectChanges();
    expect(find('computers-newer')).toBeNull();

    mock.put.mockReturnValueOnce(of({ revision: 3 }));
    mock.get.mockReturnValueOnce(throwError(() => ({})));
    press('computers-save');
    fixture.detectChanges();
    type(fixture, 'computers-limit-awake', '4');
    press('computers-save');
    expect(mock.put).toHaveBeenLastCalledWith('/admin/computer-limits', expect.objectContaining({ revision: 3, awake: 4, personHours: 20 }));
  });

  it('checks the form, then saves with the revision it read', () => {
    const { mock } = open();
    const fixture = page();
    type(fixture, 'computers-limit-awake', '11');
    press('computers-save');
    fixture.detectChanges();
    expect(mock.put).not.toHaveBeenCalled();
    expect(find('computers-limit-awake')?.textContent).toContain('0 to 10');
    type(fixture, 'computers-limit-awake', '3');
    type(fixture, 'computers-limit-budget', '');
    press('computers-save');
    fixture.detectChanges();
    expect(mock.put).toHaveBeenCalledWith('/admin/computer-limits', {
      revision: 1,
      awake: 3,
      monthlyBudget: null,
      personHours: null,
      idleMinutes: 30,
      warnPercent: 80,
    });
    expect(find('computers-saved')?.textContent).toBe('Limits saved.');
  });

  it.each(['1,50', ','])('never saves the budget "%s", and leaves it as typed', (typed) => {
    const { mock } = open();
    const fixture = page();
    type(fixture, 'computers-limit-budget', typed);
    press('computers-save');
    fixture.detectChanges();
    expect(mock.put).not.toHaveBeenCalled();
    expect(find('computers-limit-budget')?.textContent).toContain('such as 1500 or 1.50');
    expect((find('computers-limit-budget')?.querySelector('input') as HTMLInputElement).value).toBe(typed);
    expect(find('computers-saved')?.textContent).toBe('');
  });

  it('keeps unsaved edits through a refresh and a conflict, and shows the newer values', () => {
    const { mock } = open();
    const fixture = page();
    type(fixture, 'computers-limit-awake', '4');
    press('computers-refresh');
    fixture.detectChanges();
    expect((find('computers-limit-awake')?.querySelector('input') as HTMLInputElement).value).toBe('4');
    expect(find('computers-newer')).toBeNull();

    mock.put.mockReturnValueOnce(throwError(() => ({ code: 'COMPUTER_LIMITS_CHANGED', status: 409 })));
    mock.get.mockReturnValue(of(overview({}, { revision: 2, awake: 7 })));
    press('computers-save');
    fixture.detectChanges();
    expect((find('computers-limit-awake')?.querySelector('input') as HTMLInputElement).value).toBe('4');
    expect(find('computers-newer')?.textContent).toContain('Awake limit: 7.');
    expect(find('computers-save-error')).toBeNull();
    press('computers-save');
    expect(mock.put).toHaveBeenLastCalledWith('/admin/computer-limits', expect.objectContaining({ revision: 2, awake: 4 }));
  });

  it('keeps the last figures when a refresh fails', () => {
    const { mock } = open();
    const fixture = page();
    mock.get.mockReturnValueOnce(throwError(() => ({})));
    press('computers-refresh');
    fixture.detectChanges();
    expect(find('computers-error')?.textContent).toContain('Out of date');
    expect(find('computers-row')).toBeTruthy();
  });

  it('stops a computer only after the person confirms and still has access', async () => {
    const { mock, session } = open();
    const fixture = page();
    press('computers-stop');
    fixture.detectChanges();
    press('computers-stop-cancel');
    await fixture.whenStable();
    expect(mock.post).not.toHaveBeenCalled();

    press('computers-stop');
    fixture.detectChanges();
    session.set({ role: 'viewer' });
    press('computers-stop-confirm');
    await fixture.whenStable();
    expect(mock.post).not.toHaveBeenCalled();

    session.set({ role: 'admin' });
    press('computers-stop');
    fixture.detectChanges();
    press('computers-stop-confirm');
    await fixture.whenStable();
    expect(mock.post).toHaveBeenCalledWith('/admin/computer-limits/computers/c1/stop', {});
  });

  it('shows a stop on its way until the list is refreshed, and sends it once', async () => {
    const answer = new Subject<object>();
    const { mock } = open({ post: vi.fn(() => answer) });
    const fixture = page();
    const stop = async () => {
      press('computers-stop');
      fixture.detectChanges();
      press('computers-stop-confirm');
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await stop();
    const button = () => find('computers-stop')?.querySelector('button');
    expect(button()?.textContent).toContain('Stopping');
    expect(button()?.getAttribute('aria-busy')).toBe('true');
    press('computers-stop');
    fixture.detectChanges();
    expect(find('computers-stop-confirm')).toBeNull();

    const refresh = new Subject<ReturnType<typeof overview>>();
    mock.get.mockReturnValueOnce(refresh as never);
    answer.error({ status: 500 });
    fixture.detectChanges();
    expect(button()?.textContent).toContain('Stopping');
    refresh.next(overview());
    fixture.detectChanges();
    expect(button()?.textContent?.trim()).toBe('Stop');
    expect(find('computers-stop-error')).toBeTruthy();
    press('computers-refresh');
    fixture.detectChanges();
    expect(find('computers-stop-error')).toBeNull();

    mock.post.mockReturnValueOnce(of({}) as never);
    mock.get.mockReturnValueOnce(NEVER as never);
    await stop();
    expect(find('computers-row')?.textContent).toContain('Saving and sleeping');
    expect(mock.post).toHaveBeenCalledTimes(2);
  });

  it('leaves the focus with a person who is typing when a stop is answered, and hides the name from recordings', async () => {
    const answer = new Subject<object>();
    open({ post: vi.fn(() => answer) });
    const fixture = page();
    press('computers-stop');
    fixture.detectChanges();
    expect(find('computers-stop-dialog')?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(find('computers-stop-dialog')?.getAttribute('data-dd-action-name')).toBe('Marketing OS stop computer');
    press('computers-stop-confirm');
    await fixture.whenStable();
    const field = find('computers-limit-hours')?.querySelector('input') as HTMLInputElement;
    field.focus();
    answer.next({});
    fixture.detectChanges();
    expect(document.activeElement).toBe(field);
  });

  it('closes the question and clears the page when access ends', async () => {
    const { ended$ } = open();
    const fixture = page();
    press('computers-stop');
    fixture.detectChanges();
    ended$.next();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(find('computers-stop-confirm')).toBeNull();
    expect(find('computers-row')).toBeNull();
  });
});

describe('MarketingOsComputeUsageComponent', () => {
  const rows = [
    { day: '2026-12-31', personId: 'ana', botId: 'brand', computer: 'person', seconds: 3600, cost: 0.1 },
    { day: '2026-12-30', personId: 'bo', botId: null, computer: 'person', seconds: 600, cost: null },
  ];
  const usage = { from: '2026-12-01', to: '2026-12-31', timeZone: 'UTC', currency: 'USD', rows };

  it('groups the same rows three ways above one total, and asks again for new dates', () => {
    const getComputeUsage = vi.fn(() => of(usage));
    open({ getComputeUsage });
    const fixture = TestBed.createComponent(MarketingOsComputeUsageComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput('range', { from: '2026-12-01', to: '2026-12-31' });
    fixture.detectChanges();
    expect(find('compute-total')?.textContent).toBe('1 h 10 min awake · $0.10 + unpriced time');
    expect(find('compute-table')?.textContent).toContain('ana');
    (fixture.componentInstance as unknown as { grouping: { set: (by: string) => void } }).grouping.set('agent');
    fixture.detectChanges();
    expect(find('compute-table')?.textContent).toContain('Started by a person');
    fixture.componentRef.setInput('range', { from: '2026-12-10', to: '2026-12-31' });
    fixture.detectChanges();
    expect(getComputeUsage).toHaveBeenLastCalledWith('2026-12-10', '2026-12-31');
  });

  it('offers to retry a failed export for the same dates, without calling the figures out of date', () => {
    const getComputeUsage = vi.fn(() => of(usage));
    const exportComputeCsv = vi.fn(() => throwError(() => ({})));
    open({ getComputeUsage, exportComputeCsv });
    const fixture = TestBed.createComponent(MarketingOsComputeUsageComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput('range', { from: '2026-12-01', to: '2026-12-31' });
    fixture.detectChanges();
    press('compute-export');
    fixture.detectChanges();
    expect(find('compute-error')).toBeNull();
    expect(find('compute-export-error')?.textContent).toContain('CSV not exported.');
    press('compute-export-error');
    expect(exportComputeCsv.mock.calls).toEqual([
      ['2026-12-01', '2026-12-31'],
      ['2026-12-01', '2026-12-31'],
    ]);
    expect(getComputeUsage).toHaveBeenCalledTimes(1);
  });

  it('shows an empty range and a failure differently', () => {
    const getComputeUsage = vi.fn(() => of({ ...usage, rows: [] }));
    open({ getComputeUsage });
    const fixture = TestBed.createComponent(MarketingOsComputeUsageComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput('range', { from: '2026-12-01', to: '2026-12-31' });
    fixture.detectChanges();
    expect(find('compute-empty')).toBeTruthy();
    getComputeUsage.mockReturnValueOnce(throwError(() => ({})) as never);
    fixture.componentRef.setInput('range', { from: '2026-12-02', to: '2026-12-31' });
    fixture.detectChanges();
    expect(find('compute-error')?.textContent).toContain('Out of date');
  });
});
