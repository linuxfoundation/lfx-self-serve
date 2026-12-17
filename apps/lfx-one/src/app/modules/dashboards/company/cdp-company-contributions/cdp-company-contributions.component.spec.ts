// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { CdpCompanyContributionRow } from '@lfx-one/shared/interfaces';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { CdpCompanyService } from '@services/cdp-company.service';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { CdpCompanyContributionsComponent } from './cdp-company-contributions.component';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

function row(index: number, overrides: Partial<CdpCompanyContributionRow> = {}): CdpCompanyContributionRow {
  return {
    projectName: `Project ${index}`,
    repositoryPath: `acme/repo-${String(index).padStart(2, '0')}`,
    source: 'github',
    codeActivities: 1000 - index,
    firstActivityDate: '2018-06-01',
    lastActivityDate: '2026-10-30',
    ...overrides,
  };
}

async function render(rows: CdpCompanyContributionRow[]): Promise<{ fixture: ComponentFixture<CdpCompanyContributionsComponent>; el: HTMLElement }> {
  await TestBed.configureTestingModule({
    imports: [CdpCompanyContributionsComponent],
    providers: [
      {
        provide: CdpCompanyContextService,
        useValue: {
          page: signal({ company: { name: 'Acme' }, sections: [{ key: 'contributions', state: 'on' }] }),
          context: signal({ cdpId: CDP_ID }),
          sectionState: () => 'on',
        },
      },
      { provide: CdpCompanyService, useValue: { getSection: () => of({ rows }) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(CdpCompanyContributionsComponent);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const cells = (el: HTMLElement, rowIndex: number): string[] =>
  Array.from(el.querySelectorAll('[data-testid="cdp-company-contributions-row"]')[rowIndex].querySelectorAll('td')).map((td) =>
    (td.textContent ?? '').replace(/\s+/g, ' ').trim()
  );
const repositories = (el: HTMLElement): string[] =>
  Array.from(el.querySelectorAll('[data-testid="cdp-company-contributions-row"]')).map((tr) => (tr.querySelectorAll('td')[1].textContent ?? '').trim());
const sortBy = async (fixture: ComponentFixture<CdpCompanyContributionsComponent>, field: string): Promise<void> => {
  (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="cdp-company-contributions-sort-${field}"]`)?.click();
  await fixture.whenStable();
};

describe('CdpCompanyContributionsComponent', () => {
  it('shows the account table columns, with the source badge and long dates', async () => {
    const { el } = await render([row(1, { codeActivities: 2100, firstActivityDate: '2018-06-01', lastActivityDate: '2026-10-30' })]);

    const headers = Array.from(el.querySelectorAll('th')).map((th) => (th.textContent ?? '').trim());
    expect(headers).toEqual(['Project', 'Repository', 'Source', 'Code contributions', 'First contribution', 'Last contribution']);
    expect(cells(el, 0)).toEqual(['Project 1', 'acme/repo-01', 'GitHub', '2,100', 'Jun 01, 2018', 'Oct 30, 2026']);
    expect(el.querySelector('[data-testid="cdp-company-contributions-note"]')?.textContent).toContain('LF and non-LF projects, last 2 years');
  });

  it('reads a date the warehouse has none for as unavailable, never as a date or a zero', async () => {
    const { el } = await render([row(1, { firstActivityDate: null, lastActivityDate: null, source: null, repositoryPath: null })]);

    expect(cells(el, 0)).toEqual(['Project 1', '—', '—', '999', '—', '—']);
  });

  it('shows the busiest repository first, and sorts by a date in either direction with a missing date last', async () => {
    const { fixture, el } = await render([
      row(1, { repositoryPath: 'acme/old', codeActivities: 5, firstActivityDate: '2015-01-01' }),
      row(2, { repositoryPath: 'acme/busy', codeActivities: 50, firstActivityDate: '2021-01-01' }),
      row(3, { repositoryPath: 'acme/undated', codeActivities: 1, firstActivityDate: null }),
    ]);

    expect(repositories(el)).toEqual(['acme/busy', 'acme/old', 'acme/undated']);

    await sortBy(fixture, 'firstActivityDate');
    expect(repositories(el)).toEqual(['acme/busy', 'acme/old', 'acme/undated']);
    await sortBy(fixture, 'firstActivityDate');
    expect(repositories(el)).toEqual(['acme/old', 'acme/busy', 'acme/undated']);
  });

  it('pages a large company by 10, and shows no pager when one page holds every row', async () => {
    const many = await render(Array.from({ length: 25 }, (_, index) => row(index + 1)));

    expect(many.el.querySelectorAll('[data-testid="cdp-company-contributions-row"]')).toHaveLength(10);
    expect(many.el.textContent).toContain('Showing 1 to 10 of 25');
    TestBed.resetTestingModule();

    const few = await render(Array.from({ length: 4 }, (_, index) => row(index + 1)));
    expect(few.el.querySelectorAll('[data-testid="cdp-company-contributions-row"]')).toHaveLength(4);
    expect(few.el.querySelector('.p-paginator')).toBeNull();
  });
});
