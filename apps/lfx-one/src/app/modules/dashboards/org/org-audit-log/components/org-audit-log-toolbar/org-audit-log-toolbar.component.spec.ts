// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { OrgAuditLogFilterPatch, OrgAuditLogQuery } from '@lfx-one/shared/interfaces';
import { orgAuditLogDefaultQuery } from '@lfx-one/shared/utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgAuditLogToolbarComponent } from './org-audit-log-toolbar.component';

const TODAY = new Date('2026-12-29T15:30:00Z');

@Component({
  selector: 'lfx-org-audit-log-toolbar-test-host',
  imports: [OrgAuditLogToolbarComponent],
  template: `<lfx-org-audit-log-toolbar [query]="query()" [today]="today" [filtersActive]="filtersActive()" (filterChange)="changes.push($event)" />`,
})
class ToolbarHostComponent {
  public readonly toolbar = viewChild.required(OrgAuditLogToolbarComponent);
  public readonly query = signal<OrgAuditLogQuery>(orgAuditLogDefaultQuery(TODAY));
  public readonly filtersActive = signal(false);
  public readonly today = TODAY;
  public readonly changes: OrgAuditLogFilterPatch[] = [];
}

describe('OrgAuditLogToolbarComponent', () => {
  let fixture: ComponentFixture<ToolbarHostComponent>;
  let host: ToolbarHostComponent;

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null => element().querySelector(`[data-testid="${id}"]`);
  const selectValue = (id: string): string => byTestId(id)?.querySelector('[data-testid="ui-select-value"]')?.textContent?.trim() ?? '';
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const searchField = (): HTMLInputElement => byTestId('org-audit-log-toolbar-search')?.querySelector('input') as HTMLInputElement;
  const type = async (text: string): Promise<void> => {
    searchField().value = text;
    searchField().dispatchEvent(new Event('input'));
    await settle();
  };
  const setQuery = async (patch: Partial<OrgAuditLogQuery>): Promise<void> => {
    host.query.update((query) => ({ ...query, ...patch }));
    await settle();
  };
  const pick = async (id: string, label: string): Promise<void> => {
    byTestId(id)?.querySelector<HTMLElement>('[data-testid="ui-select-trigger"]')?.click();
    await settle();
    const option = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="ui-select-listbox"] [data-testid="ui-option"]')).find(
      (row) => row.textContent?.trim() === label
    );
    option?.click();
    await settle();
  };
  const openTypes = async (): Promise<HTMLElement[]> => {
    byTestId('org-audit-log-toolbar-type')?.querySelector<HTMLElement>('[data-testid="ui-multi-select-trigger"]')?.click();
    await settle();
    return Array.from(document.querySelectorAll<HTMLElement>('[data-testid="ui-multi-select-group"] [data-testid="ui-option"]'));
  };
  const descriptionOf = (el: HTMLElement): string =>
    (el.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent)
      .join(' ');

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ToolbarHostComponent] }).compileComponents();
    fixture = TestBed.createComponent(ToolbarHostComponent);
    host = fixture.componentInstance;
    await settle();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the default view: empty search, past 30 days, anyone, all types, no chip and no clear control', () => {
    const search = byTestId('org-audit-log-toolbar-search')?.querySelector('input');
    expect(search?.value).toBe('');
    expect(search?.getAttribute('placeholder')).toBe('Search changes…');
    expect(search?.getAttribute('maxlength')).toBe('200');
    expect(selectValue('org-audit-log-toolbar-date-range')).toBe('Past 30 days');
    expect(selectValue('org-audit-log-toolbar-performed-by')).toBe('Anyone');
    expect(byTestId('org-audit-log-toolbar-type')?.querySelector('[data-testid="ui-multi-select-name"]')?.textContent?.trim()).toBe('All types');
    expect(byTestId('org-audit-log-toolbar-high-impact')).toBeNull();
    expect(byTestId('org-audit-log-toolbar-clear')).toBeNull();
    expect(byTestId('org-audit-log-toolbar-custom-range')).toBeNull();
    expect(element().textContent).not.toMatch(/export/i);
  });

  it('writes the search to the URL once typing pauses, trimmed, and drops it when emptied', async () => {
    const search = byTestId('org-audit-log-toolbar-search')?.querySelector('input') as HTMLInputElement;

    search.value = '  voting rep ';
    search.dispatchEvent(new Event('input'));
    await settle();
    expect(host.changes).toEqual([]);
    await vi.waitFor(() => expect(host.changes).toEqual([{ search: 'voting rep' }]));

    await setQuery({ search: 'voting rep' });
    search.value = '';
    search.dispatchEvent(new Event('input'));
    await settle();
    await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: null }));
  });

  it('masks the search field from session replay, since it can hold a person name', () => {
    expect(byTestId('org-audit-log-toolbar-search')?.getAttribute('data-dd-privacy')).toBe('mask');
  });

  it('shows a search that arrives from the URL', async () => {
    await setQuery({ search: 'governing board' });
    expect((byTestId('org-audit-log-toolbar-search')?.querySelector('input') as HTMLInputElement).value).toBe('governing board');
  });

  it('writes a preset as dates ending today, and drops the dates for the default 30 days', async () => {
    await pick('org-audit-log-toolbar-date-range', 'Past 7 days');
    expect(host.changes.at(-1)).toEqual({ from: '2026-12-22', to: '2026-12-29' });

    await setQuery({ from: '2026-12-22' });
    expect(selectValue('org-audit-log-toolbar-date-range')).toBe('Past 7 days');

    await pick('org-audit-log-toolbar-date-range', 'Past 30 days');
    expect(host.changes.at(-1)).toEqual({ from: null, to: null });
  });

  it('opens From and To pickers on Custom without changing the URL', async () => {
    await pick('org-audit-log-toolbar-date-range', 'Custom');

    expect(host.changes).toEqual([]);
    expect(selectValue('org-audit-log-toolbar-date-range')).toBe('Custom');
    expect(byTestId('org-audit-log-toolbar-from')?.textContent?.trim()).toBe('From Nov 29, 2026');
    expect(byTestId('org-audit-log-toolbar-to')?.textContent?.trim()).toBe('To Dec 29, 2026');
  });

  it('reads a window that matches no preset as Custom, and writes a picked date with the other end kept', async () => {
    await setQuery({ from: '2026-12-01', to: '2026-12-15' });
    expect(selectValue('org-audit-log-toolbar-date-range')).toBe('Custom');

    (host.toolbar() as unknown as { onFromDate(date: Date): void }).onFromDate(new Date(2026, 11, 3));
    expect(host.changes.at(-1)).toEqual({ from: '2026-12-03', to: '2026-12-15' });

    await setQuery({ from: '2026-12-03', to: '2026-12-15' });
    (host.toolbar() as unknown as { onToDate(date: Date): void }).onToDate(new Date(2026, 11, 29));
    expect(host.changes.at(-1)).toEqual({ from: '2026-12-03', to: '2026-12-29' });
  });

  it('writes Performed by, and drops it for Anyone', async () => {
    await pick('org-audit-log-toolbar-performed-by', 'LF staff');
    expect(host.changes.at(-1)).toEqual({ performedBy: 'lf_staff' });

    await setQuery({ performedBy: 'lf_staff' });
    expect(selectValue('org-audit-log-toolbar-performed-by')).toBe('LF staff');

    await pick('org-audit-log-toolbar-performed-by', 'Anyone');
    expect(host.changes.at(-1)).toEqual({ performedBy: null });
  });

  it('offers the performers in order: anyone, company employees, LF staff, automated', async () => {
    byTestId('org-audit-log-toolbar-performed-by')?.querySelector<HTMLElement>('[data-testid="ui-select-trigger"]')?.click();
    await settle();
    const labels = Array.from(document.querySelectorAll('[data-testid="ui-select-listbox"] [data-testid="ui-option"]')).map((row) => row.textContent?.trim());
    expect(labels).toEqual(['Anyone', 'Company employees', 'LF staff', 'Automated']);
  });

  it('lists Boards and Committees first, then the coming-soon categories dimmed and unavailable with a reason', async () => {
    const rows = await openTypes();

    expect(rows.map((row) => row.querySelector('[data-testid="ui-option-content"]')?.textContent?.trim())).toEqual([
      'Boards',
      'Committees',
      'Key Contacts',
      'Profile',
      'Access & Admins',
    ]);
    for (const row of rows.slice(0, 2)) {
      expect(row.getAttribute('aria-disabled')).toBeNull();
      expect(row.querySelector('[data-testid="ui-option-icon"]')).not.toBeNull();
    }
    for (const row of rows.slice(2)) {
      const box = row.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(row.getAttribute('aria-disabled')).toBe('true');
      expect(row.querySelector('[data-testid="ui-option-icon"]')).not.toBeNull();
      expect(box.disabled).toBe(false);
      expect(box.getAttribute('aria-disabled')).toBe('true');
      expect(descriptionOf(box)).toBe('Coming soon');
    }
  });

  it('writes picked types in a stable order and never a coming-soon category', async () => {
    const rows = await openTypes();
    (rows[4].querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    await settle();
    expect(host.changes).toEqual([]);

    (rows[1].querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    await settle();
    expect(host.changes.at(-1)).toEqual({ types: 'committee' });

    (host.toolbar() as unknown as { onTypes(values: string[]): void }).onTypes(['committee', 'profile', 'board']);
    expect(host.changes.at(-1)).toEqual({ types: 'board,committee' });

    (host.toolbar() as unknown as { onTypes(values: string[]): void }).onTypes([]);
    expect(host.changes.at(-1)).toEqual({ types: null });
  });

  it('names the type field by whether any type is picked', async () => {
    await setQuery({ types: ['board'] });
    expect(byTestId('org-audit-log-toolbar-type')?.querySelector('[data-testid="ui-multi-select-name"]')?.textContent?.trim()).toBe('Types');
  });

  it('shows a removable High impact chip while that filter is on, and drops the filter when removed', async () => {
    await setQuery({ highImpactOnly: true });

    const chip = byTestId('org-audit-log-toolbar-high-impact');
    expect(chip?.querySelector('[data-testid="ui-chip-label"]')?.textContent?.trim()).toBe('High impact');
    const remove = chip?.querySelector<HTMLButtonElement>('[data-testid="ui-chip-dismiss"]');
    expect(remove?.getAttribute('aria-label')).toBe('Remove High impact');

    remove?.focus();
    remove?.click();
    await settle();
    expect(host.changes.at(-1)).toEqual({ highImpact: null });
    expect(document.activeElement).toBe(searchField());
  });

  it('shows Clear filters only while a filter is on, and drops every filter', async () => {
    host.filtersActive.set(true);
    await settle();

    byTestId('org-audit-log-toolbar-clear')?.querySelector('button')?.click();
    await settle();
    expect(host.changes.at(-1)).toEqual({ from: null, to: null, performedBy: null, types: null, highImpact: null, search: null });
    expect(document.activeElement).toBe(searchField());
  });

  describe('local state follows the URL', () => {
    const toolbar = (): { onFromDate(date: Date): void } => host.toolbar() as unknown as { onFromDate(date: Date): void };
    const searchCases: { name: string; run: () => Promise<void>; field: string; lastChange?: OrgAuditLogFilterPatch }[] = [
      {
        name: 'keeps a trailing space when its own search comes back trimmed',
        run: async () => {
          await type('Ada ');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'Ada' }));
          await setQuery({ search: 'Ada' });
        },
        field: 'Ada ',
      },
      {
        name: 'keeps text being typed when the sort, page, page size or another filter changes, then applies it',
        run: async () => {
          await type('board');
          await setQuery({ sort: 'type', page: 2, pageSize: 25, performedBy: 'lf_staff' });
          expect(searchField().value).toBe('board');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'board' }));
        },
        field: 'board',
        lastChange: { search: 'board' },
      },
      {
        name: 'keeps text typed while its own search is on its way to the URL',
        run: async () => {
          await type('board');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'board' }));
          await type('board vote');
          await setQuery({ search: 'board' });
          expect(searchField().value).toBe('board vote');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'board vote' }));
        },
        field: 'board vote',
        lastChange: { search: 'board vote' },
      },
      {
        name: 'ends on the latest text when an earlier search lands after a later one went out',
        run: async () => {
          await type('alpha');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'alpha' }));
          await type('alpha beta');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'alpha beta' }));
          await setQuery({ search: 'alpha' });
          await setQuery({ search: 'alpha beta' });
        },
        field: 'alpha beta',
      },
      {
        name: 'keeps newer text when an earlier search lands after a later one went out',
        run: async () => {
          await type('alpha');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'alpha' }));
          await type('alpha beta');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'alpha beta' }));
          await type('alpha beta gamma');
          await setQuery({ search: 'alpha' });
          expect(searchField().value).toBe('alpha beta gamma');
          await setQuery({ search: 'alpha beta' });
        },
        field: 'alpha beta gamma',
      },
      {
        name: 'writes an erased search while the earlier one is still on its way to the URL',
        run: async () => {
          await type('alpha');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'alpha' }));
          await type('');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: null }));
        },
        field: '',
        lastChange: { search: null },
      },
      {
        name: 'replaces the text with a search restored from history',
        run: async () => {
          await type('beta');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'beta' }));
          await setQuery({ search: 'beta' });
          await setQuery({ search: 'alpha' });
        },
        field: 'alpha',
      },
      {
        name: 'drops text being typed when the page resets the filters',
        run: async () => {
          await setQuery({ performedBy: 'lf_staff' });
          await type('board');
          (host.toolbar() as unknown as { resetLocalState(): void }).resetLocalState();
          await setQuery({ performedBy: null });
          await new Promise((resolve) => setTimeout(resolve, 400));
        },
        field: '',
      },
      {
        name: 'drops text being typed on Clear filters',
        run: async () => {
          host.filtersActive.set(true);
          await settle();
          await type('board');
          byTestId('org-audit-log-toolbar-clear')?.querySelector('button')?.click();
          await settle();
          await new Promise((resolve) => setTimeout(resolve, 400));
        },
        field: '',
        lastChange: { from: null, to: null, performedBy: null, types: null, highImpact: null, search: null },
      },
      {
        name: 'applies the same search again after Clear filters',
        run: async () => {
          await setQuery({ search: 'board' });
          host.filtersActive.set(true);
          await settle();
          byTestId('org-audit-log-toolbar-clear')?.querySelector('button')?.click();
          await setQuery({ search: '' });
          await type('board');
          await vi.waitFor(() => expect(host.changes.at(-1)).toEqual({ search: 'board' }));
        },
        field: 'board',
        lastChange: { search: 'board' },
      },
    ];

    for (const scenario of searchCases) {
      it(`search: ${scenario.name}`, async () => {
        await scenario.run();
        expect(searchField().value).toBe(scenario.field);
        if (scenario.lastChange) expect(host.changes.at(-1)).toEqual(scenario.lastChange);
      });
    }

    const rangeCases: { name: string; run: () => Promise<void>; range: string; pickers: boolean }[] = [
      {
        name: 'Custom stays chosen when another filter changes',
        run: async () => {
          await pick('org-audit-log-toolbar-date-range', 'Custom');
          await setQuery({ performedBy: 'lf_staff' });
        },
        range: 'Custom',
        pickers: true,
      },
      {
        name: 'Custom stays open while a picked date is on its way to the URL',
        run: async () => {
          await pick('org-audit-log-toolbar-date-range', 'Custom');
          toolbar().onFromDate(new Date(2026, 11, 3));
          await settle();
        },
        range: 'Custom',
        pickers: true,
      },
      {
        name: 'a page reset after choosing Custom shows the default',
        run: async () => {
          await pick('org-audit-log-toolbar-date-range', 'Custom');
          (host.toolbar() as unknown as { resetLocalState(): void }).resetLocalState();
          await settle();
        },
        range: 'Past 30 days',
        pickers: false,
      },
      {
        name: 'picking the second end before the first reaches the URL keeps both',
        run: async () => {
          await pick('org-audit-log-toolbar-date-range', 'Custom');
          toolbar().onFromDate(new Date(2026, 11, 3));
          (host.toolbar() as unknown as { onToDate(date: Date): void }).onToDate(new Date(2026, 11, 20));
          expect(host.changes.at(-1)).toEqual({ from: '2026-12-03', to: '2026-12-20' });
          await settle();
        },
        range: 'Custom',
        pickers: true,
      },
      {
        name: 'a second pick cannot invert the range while the first is pending',
        run: async () => {
          await pick('org-audit-log-toolbar-date-range', 'Custom');
          toolbar().onFromDate(new Date(2026, 11, 20));
          await settle();
          const before = host.changes.length;
          const disabled = (host.toolbar() as unknown as { isToDisabled(): (date: Date) => boolean }).isToDisabled();
          expect(disabled(new Date(2026, 11, 10))).toBe(true);
          (host.toolbar() as unknown as { onToDate(date: Date): void }).onToDate(new Date(2026, 11, 10));
          expect(host.changes.length).toBe(before);
        },
        range: 'Custom',
        pickers: true,
      },
      {
        name: 'both ends picked before either lands keeps Custom, even when the final window is a preset',
        run: async () => {
          await setQuery({ from: '2026-12-01', to: '2026-12-15' });
          (host.toolbar() as unknown as { onToDate(date: Date): void }).onToDate(new Date(2026, 11, 29));
          toolbar().onFromDate(new Date(2026, 11, 22));
          expect(host.changes.slice(-2)).toEqual([
            { from: '2026-12-01', to: '2026-12-29' },
            { from: '2026-12-22', to: '2026-12-29' },
          ]);
          await setQuery({ from: '2026-12-01', to: '2026-12-29' });
          await setQuery({ from: '2026-12-22', to: '2026-12-29' });
        },
        range: 'Custom',
        pickers: true,
      },
      {
        name: 'a preset chosen while a picked window is pending is not undone when that window lands',
        run: async () => {
          await pick('org-audit-log-toolbar-date-range', 'Custom');
          toolbar().onFromDate(new Date(2026, 11, 3));
          await pick('org-audit-log-toolbar-date-range', 'Past 7 days');
          await setQuery({ from: '2026-12-03', to: '2026-12-29' });
          await setQuery({ from: '2026-12-22', to: '2026-12-29' });
        },
        range: 'Past 7 days',
        pickers: false,
      },
      {
        name: 'Custom stays chosen when a picked window matches a preset',
        run: async () => {
          await pick('org-audit-log-toolbar-date-range', 'Custom');
          toolbar().onFromDate(new Date(2026, 11, 22));
          await setQuery({ from: '2026-12-22', to: '2026-12-29' });
        },
        range: 'Custom',
        pickers: true,
      },
      {
        name: 'a window restored from history shows its preset',
        run: async () => {
          await pick('org-audit-log-toolbar-date-range', 'Custom');
          toolbar().onFromDate(new Date(2026, 11, 3));
          await setQuery({ from: '2026-12-03', to: '2026-12-29' });
          await setQuery({ from: '2026-12-22', to: '2026-12-29' });
        },
        range: 'Past 7 days',
        pickers: false,
      },
      {
        name: 'a page reset of a custom window shows the default',
        run: async () => {
          await pick('org-audit-log-toolbar-date-range', 'Custom');
          toolbar().onFromDate(new Date(2026, 11, 3));
          await setQuery({ from: '2026-12-03', to: '2026-12-29' });
          await setQuery({ from: '2026-11-29', to: '2026-12-29' });
        },
        range: 'Past 30 days',
        pickers: false,
      },
    ];

    for (const scenario of rangeCases) {
      it(`date range: ${scenario.name}`, async () => {
        await scenario.run();
        expect(selectValue('org-audit-log-toolbar-date-range')).toBe(scenario.range);
        expect(byTestId('org-audit-log-toolbar-custom-range') !== null).toBe(scenario.pickers);
      });
    }
  });
});
