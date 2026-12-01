// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ACCOUNT_WORK_HISTORY_COPY, LFX_ONE_WORK_EXPERIENCE_SOURCE } from '@lfx-one/shared/constants';
import { WorkExperienceEntry } from '@lfx-one/shared/interfaces';
import { UserService } from '@services/user.service';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AccountWorkHistoryComponent } from './account-work-history.component';
import { AccountDeleteWorkExperienceDialogComponent } from './delete-work-experience-dialog/account-delete-work-experience-dialog.component';
import { AccountWorkExperienceDialogComponent } from './work-experience-dialog/account-work-experience-dialog.component';

const ENTRIES = [
  { id: 'old', organization: 'Vendor Corp', jobTitle: 'Engineer', startDate: 'Jan 2015', endDate: 'Dec 2018', source: LFX_ONE_WORK_EXPERIENCE_SOURCE },
  {
    id: 'now',
    organization: 'Acme Motors',
    jobTitle: 'Maintainer',
    startDate: 'Mar 2020',
    source: LFX_ONE_WORK_EXPERIENCE_SOURCE,
    organizationLogo: 'https://logos.example/acme.png',
  },
  { id: 'indie', organization: 'Independent', jobTitle: '', startDate: 'Jan 2019', endDate: 'Feb 2020', source: LFX_ONE_WORK_EXPERIENCE_SOURCE },
] as unknown as WorkExperienceEntry[];

/** State-only: no template, so these tests cost no render. Providers are not inherited, so the card's own is repeated. */
@Component({ selector: 'lfx-test-account-work-history', template: '', providers: [DialogService] })
class StateWorkHistoryComponent extends AccountWorkHistoryComponent {}

describe('AccountWorkHistoryComponent', () => {
  function setup(entries: WorkExperienceEntry[] | Subject<WorkExperienceEntry[]> = ENTRIES, impersonating = false) {
    const closed = new Subject<unknown>();
    const open = vi.fn(() => ({ closed, close: vi.fn() }));
    const userService = {
      impersonating: signal(impersonating),
      getWorkExperiences: vi.fn(() => (Array.isArray(entries) ? of(entries) : entries)),
      createWorkExperience: vi.fn(() => of({ success: true })),
      updateWorkExperience: vi.fn(() => of({ success: true })),
      deleteWorkExperience: vi.fn(() => of({ success: true })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: UserService, useValue: userService },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: UiModalService, useValue: { open } },
      ],
    });
    return { open, closed, userService };
  }

  async function render() {
    const fixture = TestBed.createComponent(AccountWorkHistoryComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, host, query: (testId: string) => host.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null };
  }

  it('lists the jobs newest first with the note, logos and Present for a current job', async () => {
    setup();
    const { host, query } = await render();

    const companies = Array.from(host.querySelectorAll('[data-testid^="account-work-history-company-"]')).map((cell) => cell.textContent?.trim());
    expect(companies).toEqual(['Acme Motors', 'Independent', 'Vendor Corp']);
    expect(query('account-work-history-note')?.textContent).toContain(ACCOUNT_WORK_HISTORY_COPY.note);
    expect(query('account-work-history-dates-now')?.textContent).toContain('Mar 2020 – Present');
    expect(query('account-work-history-company-now')?.querySelector('img')?.getAttribute('src')).toBe('https://logos.example/acme.png');
    expect(query('account-work-history-company-indie')?.querySelector('i.fa-user')).not.toBeNull();
    expect(query('account-work-history-add')).not.toBeNull();
  });

  it('shows a placeholder, not the empty state, until the list arrives', async () => {
    const list = new Subject<WorkExperienceEntry[]>();
    setup(list);
    const { fixture, query } = await render();

    expect(query('account-work-history-loading')).not.toBeNull();
    expect(query('account-work-history-empty')).toBeNull();
    expect(query('account-work-history-add')).toBeNull();

    list.next(ENTRIES);
    fixture.detectChanges();
    expect(query('account-work-history-loading')).toBeNull();
    expect(query('account-work-history-table')).not.toBeNull();
  });

  it('shows the empty state with its own Add work experience, and no header button', async () => {
    setup([]);
    const { query } = await render();

    expect(query('account-work-history-empty')?.textContent).toContain(ACCOUNT_WORK_HISTORY_COPY.emptyTitle);
    expect(query('account-work-history-empty-add')).not.toBeNull();
    expect(query('account-work-history-add')).toBeNull();
  });

  it('holds every action while impersonating', async () => {
    setup(ENTRIES, true);
    const { query } = await render();

    expect(query('account-work-history-add')?.querySelector('button')?.disabled).toBe(true);
    expect(query('account-work-history-menu-now')?.querySelector('button')?.disabled).toBe(true);
  });

  it('adds through its own dialog, with the entered dates as the saved body', async () => {
    const { open, closed, userService } = setup();
    const card = TestBed.createComponent(StateWorkHistoryComponent).componentInstance;

    card.onAdd();
    expect(open).toHaveBeenCalledWith(AccountWorkExperienceDialogComponent, expect.objectContaining({ closeOnBackdropClick: false }), expect.anything());
    closed.next({
      organization: 'Acme Motors',
      organizationId: 'org-1',
      domain: '',
      role: 'Lead',
      startMonth: '04',
      startYear: '2023',
      endMonth: '',
      endYear: '',
      currentlyWorkHere: true,
    });

    expect(userService.createWorkExperience).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'org-1', jobTitle: 'Lead', endDate: null }));
  });

  it('asks in its own dialog before a delete, and deletes only on yes', async () => {
    const { open, closed, userService } = setup();
    const card = TestBed.createComponent(StateWorkHistoryComponent).componentInstance;

    card.onDelete(ENTRIES[0]);
    expect(open).toHaveBeenCalledWith(AccountDeleteWorkExperienceDialogComponent, expect.objectContaining({ data: ENTRIES[0], role: 'alertdialog' }));
    closed.next(false);
    expect(userService.deleteWorkExperience).not.toHaveBeenCalled();

    card.onDelete(ENTRIES[0]);
    closed.next(true);
    expect(userService.deleteWorkExperience).toHaveBeenCalledWith('old');
  });
});

describe('AccountDeleteWorkExperienceDialogComponent', () => {
  it('shows the entry being deleted and deletes it on “Delete experience”', async () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: DialogRef, useValue: { close, id: 'delete-work' } },
        { provide: DIALOG_DATA, useValue: ENTRIES[0] },
      ],
    });
    const fixture = TestBed.createComponent(AccountDeleteWorkExperienceDialogComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.textContent).toContain(ACCOUNT_WORK_HISTORY_COPY.deleteText);
    expect(host.querySelector('[data-testid="account-delete-work-experience-entry"]')?.textContent).toContain('Vendor Corp');
    expect(host.querySelector('[data-testid="account-delete-work-experience-entry"]')?.textContent).toContain('Jan 2015 – Dec 2018');
    (host.querySelector('[data-testid="account-delete-work-experience-confirm"] button') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith(true);
  });
});
