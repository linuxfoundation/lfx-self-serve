// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';
import { AffiliationSegment, AffiliationTimelineDialogData, WorkExperienceEntry } from '@lfx-one/shared/interfaces';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { describe, expect, it, vi } from 'vitest';

import { AccountAffiliationDialogComponent } from './account-affiliation-dialog.component';

/** State-only: no template, so these tests cost no render. */
@Component({ selector: 'lfx-test-affiliation-dialog', template: '' })
class StateDialogComponent extends AccountAffiliationDialogComponent {}

const job = (id: string, organization: string, startDate: string, endDate?: string): WorkExperienceEntry => ({
  id,
  organization,
  organizationId: `${id}-org`,
  jobTitle: 'Engineer',
  startDate,
  endDate,
  source: 'manual',
});

const period = (id: string, organization: string, startDate: string, endDate?: string): AffiliationSegment => ({
  id,
  role: 'Contributor',
  roleSource: 'user-confirmed',
  organization,
  startDate,
  endDate,
  sourceLabel: 'Confirmed by user',
  sourceType: 'user-confirmed',
  needsConfirmation: false,
});

const WORK = [job('w1', 'Acme Motors', 'Mar 2020', 'Dec 2022'), job('w2', 'Vendor Corp', 'Jan 2023')];

describe('AccountAffiliationDialogComponent', () => {
  function configure(segments: AffiliationSegment[], workExperience: WorkExperienceEntry[] = WORK) {
    const close = vi.fn();
    const data: AffiliationTimelineDialogData = { projects: [{ projectName: 'Envoy', segments }], startProjectIndex: 0, workExperience };
    TestBed.configureTestingModule({
      providers: [
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: DynamicDialogConfig, useValue: { data } },
        { provide: DialogRef, useValue: { close: vi.fn(), id: 'affiliation' } },
      ],
    });
    return close;
  }

  async function render() {
    const fixture = TestBed.createComponent(AccountAffiliationDialogComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, host, query: (testId: string) => host.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null };
  }

  it('lists the companies, adds a period per job when one is turned on, and saves it', async () => {
    const close = configure([]);
    const { fixture, host, query } = await render();

    expect(host.querySelector('[data-testid="ui-modal-subtitle"]')?.textContent).toBe('Envoy');
    expect(query('account-affiliation-org-header-Acme Motors')?.textContent).toContain('(Mar 2020 – Dec 2022)');
    expect(query('account-affiliation-periods-Acme Motors')).toBeNull();

    (query('account-affiliation-org-toggle-Acme Motors')?.querySelector('input') as HTMLInputElement).click();
    fixture.detectChanges();

    const rows = host.querySelectorAll('[data-testid^="account-affiliation-period-"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Mar');
    expect(rows[0].textContent).toContain('2022');
    // A screen reader hears which company and period the row's Present checkbox belongs to.
    expect(rows[0].getAttribute('role')).toBe('group');
    expect(rows[0].getAttribute('aria-label')).toBe('Acme Motors period 1');
    // Years are limited to the job's.
    const periodId = rows[0].getAttribute('data-testid')?.replace('account-affiliation-period-', '') ?? '';
    expect(
      fixture.componentInstance
        .availableYearsMap()
        .get(periodId)
        ?.map((year) => year.value)
    ).toEqual(['2020', '2021', '2022']);

    (query('account-affiliation-save')?.querySelector('button') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith({
      projects: [expect.objectContaining({ segments: [expect.objectContaining({ organization: 'Acme Motors', startDate: 'Mar 2020', endDate: 'Dec 2022' })] })],
    });
  });

  it('warns about overlapping periods and holds Save', async () => {
    configure([period('p1', 'Acme Motors', 'Mar 2020', 'Dec 2022'), period('p2', 'Vendor Corp', 'Jan 2022')]);
    const { query } = await render();

    expect(query('account-affiliation-overlap')?.textContent).toContain(ACCOUNT_WORK_HISTORY_COPY.affiliationOverlap);
    expect(query('account-affiliation-period-p1')?.classList).toContain('bg-ui-warning-50');
    expect(query('account-affiliation-save')?.querySelector('button')?.disabled).toBe(true);
  });

  it('says what is wrong under a period', async () => {
    configure([period('p1', 'Acme Motors', 'Jan 2019', 'Dec 2022')]);
    const { query } = await render();

    expect(query('account-affiliation-error-outside-p1')?.textContent).toContain(`${ACCOUNT_WORK_HISTORY_COPY.outsideWorkHistory} Acme Motors`);
    expect(query('account-affiliation-save')?.querySelector('button')?.disabled).toBe(true);
  });

  it('asks for work history first, with no footer, when there is none', async () => {
    configure([], []);
    const { query } = await render();

    expect(query('account-affiliation-no-work')?.textContent).toContain(ACCOUNT_WORK_HISTORY_COPY.affiliationNoWork);
    expect(query('account-affiliation-list')).toBeNull();
    expect(query('account-affiliation-save')).toBeNull();
    expect(query('account-affiliation-cancel')).toBeNull();
  });

  it('says the work history is pending verification, with no footer, when no company can be affiliated yet', async () => {
    configure([], [job('w3', 'Independent', 'Jan 2021')]);
    const { query } = await render();

    expect(query('account-affiliation-pending')?.textContent).toContain(ACCOUNT_WORK_HISTORY_COPY.affiliationPending);
    expect(query('account-affiliation-no-work')).toBeNull();
    expect(query('account-affiliation-save')).toBeNull();
  });

  it('does not close while a period is incomplete', () => {
    const close = configure([]);
    const dialog = TestBed.createComponent(StateDialogComponent).componentInstance;

    dialog.toggleOrganization('Vendor Corp');
    const seeded = dialog.organizations().find((org) => org.organization === 'Vendor Corp')?.periods[0];
    dialog.updatePeriodField('Vendor Corp', seeded?.id ?? '', 'isPresent', false);
    dialog.save();

    expect(close).not.toHaveBeenCalled();
  });
});
