// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { FormationCompaniesResponse, FormationCompanyRow } from '@lfx-one/shared/interfaces';
import { countFormationCompanies } from '@lfx-one/shared/utils';
import { FormationService } from '@services/formation.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormationCompaniesSectionComponent } from './formation-companies-section.component';

const row = (overrides: Partial<FormationCompanyRow> & Pick<FormationCompanyRow, 'key' | 'name'>): FormationCompanyRow => ({
  found_in: ['committee'],
  mailing_list_subscribers: 0,
  meetings_attended: 0,
  lf_membership: { status: 'unknown', level: null },
  enrollment: { status: 'unknown', date: null },
  domain_only: false,
  ...overrides,
});

const ROWS: FormationCompanyRow[] = [
  row({
    key: 'a',
    name: 'Acme',
    found_in: ['committee', 'meetings', 'mailing_list'],
    mailing_list_subscribers: 2,
    meetings_attended: 3,
    lf_membership: { status: 'member', level: 'Premier' },
    enrollment: { status: 'signed', date: '2026-03-04' },
  }),
  row({ key: 'g', name: 'Globex', found_in: ['mailing_list'], mailing_list_subscribers: 1 }),
  row({ key: 'i', name: 'Initech', found_in: ['meetings'], meetings_attended: 1 }),
];

const respond = (rows: FormationCompanyRow[], unmatched = 0): FormationCompaniesResponse => ({
  rows,
  counts: countFormationCompanies(rows),
  meetings_window: 6,
  partial: unmatched > 0,
  unmatched_members: unmatched,
});

describe('FormationCompaniesSectionComponent (#5477)', () => {
  let fixture: ComponentFixture<FormationCompaniesSectionComponent>;
  const getFormationCompanies = vi.fn<(uid: string) => Observable<FormationCompaniesResponse>>();

  const render = async (source: Observable<FormationCompaniesResponse>): Promise<void> => {
    getFormationCompanies.mockReturnValue(source);
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [FormationCompaniesSectionComponent],
      providers: [{ provide: FormationService, useValue: { getFormationCompanies } }],
    }).compileComponents();
    fixture = TestBed.createComponent(FormationCompaniesSectionComponent);
    fixture.componentRef.setInput('projectUid', 'p1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const text = (): string => fixture.nativeElement.textContent as string;
  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  beforeEach(() => getFormationCompanies.mockReset());

  it('renders one table row per company and counts that match the rows', async () => {
    await render(of(respond(ROWS)));

    expect(fixture.nativeElement.querySelectorAll('[data-testid^="formation-companies-row-"]')).toHaveLength(3);
    expect(q('formation-companies-count-companies')?.textContent).toContain('3');
    expect(q('formation-companies-count-mailing-list')?.textContent).toContain('2');
    expect(q('formation-companies-count-meetings')?.textContent).toContain('2');
    expect(q('formation-companies-count-members')?.textContent).toContain('1');
  });

  it('shows where each company was found, meetings as n of the window, and member level', async () => {
    await render(of(respond(ROWS)));

    expect(q('formation-companies-found-in-a')?.textContent).toContain('Committee · Meetings · Mailing list');
    expect(q('formation-companies-row-a')?.textContent).toContain('3 of 6');
    expect(q('formation-companies-membership-a')?.textContent).toContain('Member (Premier)');
  });

  it('renders a dash for unknown membership, never the word Unknown or Not a member', async () => {
    await render(of(respond(ROWS)));

    expect(q('formation-companies-membership-g')?.textContent?.trim()).toBe('–');
    expect(text()).not.toMatch(/unknown|not a member|checklist/i);
  });

  it('marks the section "Formation team only" next to its heading (#7120)', async () => {
    await render(of(respond(ROWS)));

    expect(q('formation-companies-team-only-tag')?.textContent).toContain('Formation team only');
  });

  it('labels and filters a company found from an email domain (#7794)', async () => {
    await render(of(respond([...ROWS, row({ key: 'u', name: 'Umbrella', found_in: ['committee', 'email_domain'] })])));

    expect(q('formation-companies-found-in-u')?.textContent).toContain('Committee · From email domain');
    expect(fixture.componentInstance['foundInOptions']).toContainEqual({ label: 'From email domain', value: 'email_domain' });

    fixture.componentInstance['filterForm'].patchValue({ foundIn: 'email_domain' });
    await new Promise((resolve) => setTimeout(resolve, 200));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('[data-testid^="formation-companies-row-"]')).toHaveLength(1);
    expect(q('formation-companies-row-u')).not.toBeNull();
  });

  it('labels a company found from a profile employer and offers it as a filter (#7800)', async () => {
    await render(of(respond([...ROWS, row({ key: 'v', name: 'Vendor Corp', found_in: ['committee', 'profile'] })])));

    expect(q('formation-companies-found-in-v')?.textContent).toContain('Committee · From profile');
    expect(fixture.componentInstance['foundInOptions']).toContainEqual({ label: 'From profile', value: 'profile' });
  });

  it('marks a row that has only a domain, with a focusable explanation (#7810)', async () => {
    await render(of(respond([...ROWS, row({ key: 'd', name: 'acme-motors.example', found_in: ['email_domain'], domain_only: true })])));

    const marker = q('formation-companies-domain-only-d');
    expect(marker?.textContent).toContain('acme-motors.example');
    expect(marker?.getAttribute('aria-label')).toBe('acme-motors.example. Company name not on file; found from email domain');
    expect(marker?.getAttribute('role')).toBe('group');
    expect(marker?.getAttribute('tabindex')).toBe('0');
    expect(q('formation-companies-domain-only-a')).toBeNull();
  });

  it('says under the table that LF staff are not counted, with or without companies (#7810)', async () => {
    await render(of(respond(ROWS)));
    expect(q('formation-companies-staff-note')?.textContent?.trim()).toBe('LF staff are not counted.');

    await render(of(respond([])));
    expect(q('formation-companies-staff-note')).not.toBeNull();
  });

  it('has no checkbox or editable control in the table', async () => {
    await render(of(respond(ROWS)));

    const table = q('formation-companies-table') as HTMLElement;
    expect(table.querySelectorAll('input, select, textarea, [contenteditable="true"]')).toHaveLength(0);
  });

  it('filters by search, by where a company was found, and by LF membership', async () => {
    await render(of(respond(ROWS)));
    const form = fixture.componentInstance['filterForm'];
    const rowCount = (): number => fixture.nativeElement.querySelectorAll('[data-testid^="formation-companies-row-"]').length;
    const apply = async (value: Partial<{ search: string; foundIn: string; membership: string }>): Promise<void> => {
      form.patchValue(value);
      await new Promise((resolve) => setTimeout(resolve, 200));
      fixture.detectChanges();
    };

    await apply({ search: '  glob' });
    expect(rowCount()).toBe(1);

    await apply({ search: '', foundIn: 'meetings' });
    expect(rowCount()).toBe(2);

    await apply({ foundIn: 'all', membership: 'member' });
    expect(rowCount()).toBe(1);
    expect(q('formation-companies-row-a')).not.toBeNull();
  });

  it('returns to the first page when a filter changes', async () => {
    await render(of(respond(ROWS)));
    fixture.componentInstance['first'].set(10);

    fixture.componentInstance['filterForm'].patchValue({ search: 'glob' });

    expect(fixture.componentInstance['first']()).toBe(0);
  });

  it('exports only the rows it shows, as names and counts', async () => {
    await render(of(respond(ROWS)));
    fixture.componentInstance['filterForm'].patchValue({ membership: 'member' });
    await new Promise((resolve) => setTimeout(resolve, 200));
    fixture.detectChanges();

    let captured: Blob | null = null;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => ((captured = blob as Blob), 'blob:x'));
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    fixture.componentInstance['exportCsv']();

    const text = await (captured as unknown as Blob).text();
    expect(text).toContain('Acme');
    expect(text).not.toContain('Globex');
    expect(text).not.toContain('Initech');
    expect(text).not.toContain('@');
  });

  it('renders nothing at all when the caller is not on the formation team (403)', async () => {
    await render(throwError(() => new HttpErrorResponse({ status: 403 })));

    expect(q('formation-companies-section')).toBeNull();
    expect(text().trim()).toBe('');
  });

  it('shows an error state for any other failure', async () => {
    await render(throwError(() => new HttpErrorResponse({ status: 500 })));

    expect(q('formation-companies-error')).not.toBeNull();
  });

  it('shows the empty state for a project with no companies', async () => {
    await render(of(respond([])));

    expect(q('formation-companies-empty')).not.toBeNull();
    expect(q('formation-companies-count-companies')?.textContent).toContain('0');
  });

  describe('enrollment and LF membership (#7867)', () => {
    const rows = [
      ...ROWS,
      row({ key: 'n', name: 'Northwind', lf_membership: { status: 'not_member', level: null }, enrollment: { status: 'not_applicable', date: null } }),
      row({ key: 's', name: 'Stark', enrollment: { status: 'signed', date: null } }),
    ];

    it('shows Fully signed with its date, Not applicable, and a dash for unknown, never Not started', async () => {
      await render(of(respond(rows)));

      expect(q('formation-companies-enrollment-a')?.textContent).toContain('Fully signed');
      expect(q('formation-companies-enrollment-a')?.textContent).toContain('Mar 4, 2026');
      expect(q('formation-companies-enrollment-s')?.textContent?.trim()).toBe('Fully signed');
      expect(q('formation-companies-enrollment-n')?.textContent?.trim()).toBe('Not applicable');
      expect(q('formation-companies-enrollment-g')?.textContent?.trim()).toBe('–');
      expect(text()).not.toMatch(/not started/i);
    });

    it('shows Not a member only when known, and filters by it', async () => {
      await render(of(respond(rows)));

      expect(q('formation-companies-membership-n')?.textContent?.trim()).toBe('Not a member');
      fixture.componentInstance['filterForm'].patchValue({ membership: 'not_member' });
      await new Promise((resolve) => setTimeout(resolve, 200));
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('[data-testid^="formation-companies-row-"]')).toHaveLength(1);
    });

    it('counts Fully signed and Not an LF member yet, keeping the other counts', async () => {
      await render(of(respond(rows)));

      expect(q('formation-companies-count-signed')?.textContent).toContain('2');
      expect(q('formation-companies-count-signed')?.textContent).toContain('Fully signed');
      expect(q('formation-companies-count-not-members')?.textContent).toContain('1');
      expect(q('formation-companies-count-not-members')?.textContent).toContain('Not an LF member yet');
      expect(q('formation-companies-count-mailing-list')).not.toBeNull();
      expect(q('formation-companies-count-meetings')).not.toBeNull();
    });

    it('hides a count the server could not complete', async () => {
      const response = respond(rows);
      await render(of({ ...response, counts: { ...response.counts, fully_signed: null, not_member: null, lf_members: null } }));

      expect(q('formation-companies-count-signed')).toBeNull();
      expect(q('formation-companies-count-not-members')).toBeNull();
      expect(q('formation-companies-count-members')).toBeNull();
      expect(q('formation-companies-count-mailing-list')).not.toBeNull();
    });

    it('offers Retry and marks the CSV partial when a read was cut with no unmatched member', async () => {
      await render(of({ ...respond(rows), partial: true }));

      expect(q('formation-companies-partial')?.textContent).toContain('Some enrollment or membership details could not be loaded');
      expect(q('formation-companies-retry')).not.toBeNull();

      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      fixture.componentInstance['exportCsv']();

      expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('formation-companies-partial.csv');
      click.mockRestore();
    });
  });

  describe('partial list (#7820)', () => {
    const retry = async (): Promise<void> => {
      q('formation-companies-retry')?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it('says how many members are still unmatched and keeps what is known', async () => {
      await render(of(respond(ROWS, 4)));

      expect(q('formation-companies-partial')?.textContent).toContain('Still finding companies for 4 members');
      expect(q('formation-companies-count-companies')?.textContent).toContain('3');
      expect(fixture.nativeElement.querySelectorAll('[data-testid^="formation-companies-row-"]')).toHaveLength(3);
    });

    it('uses the singular for one member', async () => {
      await render(of(respond(ROWS, 1)));

      expect(q('formation-companies-partial')?.textContent).toContain('Still finding companies for 1 member ');
    });

    it('shows no message for a complete list', async () => {
      await render(of(respond(ROWS)));

      expect(q('formation-companies-partial')?.textContent?.trim()).toBe('');
      expect(q('formation-companies-retry')).toBeNull();
    });

    it('has the status region in place while loading, so the message is announced', async () => {
      await render(new Subject<FormationCompaniesResponse>());

      expect(q('formation-companies-loading')).not.toBeNull();
      expect(q('formation-companies-partial')?.getAttribute('role')).toBe('status');
    });

    it('goes back to the first page after a Retry', async () => {
      await render(of(respond(ROWS, 2)));
      fixture.componentInstance['first'].set(10);
      getFormationCompanies.mockReturnValue(of(respond(ROWS)));

      await retry();

      expect(fixture.componentInstance['first']()).toBe(0);
    });

    it('refetches on Retry and clears the message when the list is complete', async () => {
      await render(of(respond(ROWS.slice(0, 1), 2)));
      getFormationCompanies.mockReturnValue(of(respond(ROWS)));

      await retry();

      expect(getFormationCompanies).toHaveBeenCalledTimes(2);
      expect(q('formation-companies-retry')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('[data-testid^="formation-companies-row-"]')).toHaveLength(3);
    });

    it('keeps the list on screen while a retry runs, and ignores a second press', async () => {
      await render(of(respond(ROWS, 2)));
      const response = new Subject<FormationCompaniesResponse>();
      getFormationCompanies.mockReturnValue(response);

      await retry();
      await retry();

      expect(getFormationCompanies).toHaveBeenCalledTimes(2);
      expect(q('formation-companies-retry')?.getAttribute('aria-disabled')).toBe('true');
      expect(q('formation-companies-loading')).toBeNull();
      expect(q('formation-companies-table')).not.toBeNull();
    });

    it('keeps the list and the message when a retry fails', async () => {
      await render(of(respond(ROWS, 2)));
      getFormationCompanies.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

      await retry();

      expect(q('formation-companies-error')).toBeNull();
      expect(q('formation-companies-partial')?.textContent).toContain('2 members');
      expect(q('formation-companies-retry')?.getAttribute('aria-disabled')).toBe('false');
      expect(q('formation-companies-partial')?.textContent).toContain('Could not refresh');
    });

    it('moves focus to the heading only when it was on the Retry button', async () => {
      const complete = async (focus: () => HTMLElement): Promise<Element | null> => {
        await render(of(respond(ROWS, 2)));
        document.body.appendChild(fixture.nativeElement);
        const response = new Subject<FormationCompaniesResponse>();
        getFormationCompanies.mockReturnValue(response);
        await retry();
        focus().focus();
        response.next(respond(ROWS));
        fixture.detectChanges();
        const active = document.activeElement;
        fixture.nativeElement.remove();
        return active;
      };

      expect((await complete(() => q('formation-companies-retry')!))?.id).toBe('formation-companies-heading');
      expect((await complete(() => q('formation-companies-export')!))?.getAttribute('data-testid')).toBe('formation-companies-export');
    });
  });
});
