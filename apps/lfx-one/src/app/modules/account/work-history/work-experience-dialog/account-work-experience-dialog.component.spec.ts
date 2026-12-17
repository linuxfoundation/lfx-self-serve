// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { OrganizationSearchComponent } from '@components/organization-search/organization-search.component';
import { ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';
import { WorkExperienceFormDialogData } from '@lfx-one/shared/interfaces';
import { OrganizationService } from '@services/organization.service';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AccountWorkExperienceDialogComponent } from './account-work-experience-dialog.component';

/** State-only: no template, so these tests cost no render. */
@Component({ selector: 'lfx-test-work-experience-dialog', template: '' })
class StateDialogComponent extends AccountWorkExperienceDialogComponent {}

describe('AccountWorkExperienceDialogComponent', () => {
  function create(data: WorkExperienceFormDialogData = { mode: 'add' }) {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: DynamicDialogConfig, useValue: { data } },
      ],
    });
    const dialog = TestBed.createComponent(StateDialogComponent).componentInstance;
    return { dialog, close };
  }

  it('needs a start month and year, and an end unless the job is current', () => {
    const { dialog } = create();
    expect(dialog['datesComplete']()).toBe(false);

    dialog.form.patchValue({ startMonth: '03', startYear: '2020' });
    expect(dialog['datesComplete']()).toBe(false);

    dialog.form.patchValue({ currentlyWorkHere: true });
    expect(dialog['datesComplete']()).toBe(true);
  });

  it('says so when the end comes before the start', () => {
    const { dialog } = create();
    dialog.form.patchValue({ startMonth: '06', startYear: '2022', endMonth: '03', endYear: '2022' });

    expect(dialog['dateError']()).toBe(ACCOUNT_WORK_HISTORY_COPY.endBeforeStart);

    dialog.form.patchValue({ endMonth: '07' });
    expect(dialog['dateError']()).toBe('');
  });

  it('clears the end date when the job is marked current', () => {
    const { dialog } = create();
    dialog.form.patchValue({ endMonth: '03', endYear: '2022' });

    dialog.form.controls.currentlyWorkHere.setValue(true);

    expect(dialog.form.getRawValue()).toEqual(expect.objectContaining({ endMonth: '', endYear: '' }));
  });

  it('locks the fields while saving and unlocks them after', () => {
    const { dialog } = create();
    dialog.submitting.set(true);
    TestBed.tick();
    expect(dialog.form.controls.role.disabled).toBe(true);
    expect(dialog.form.controls.endYear.disabled).toBe(true);

    dialog.submitting.set(false);
    TestBed.tick();
    expect(dialog.form.controls.role.enabled).toBe(true);
  });

  it('does not close when the end comes before the start', () => {
    const { dialog, close } = create();
    dialog.form.patchValue({
      organization: 'Acme Motors',
      organizationId: 'org-1',
      role: 'Engineer',
      startMonth: '05',
      startYear: '2022',
      endMonth: '01',
      endYear: '2021',
    });
    dialog.onSubmit();
    expect(close).not.toHaveBeenCalled();
  });

  it('opens an edit with the entry’s values and closes with what was entered once the company has an id', () => {
    const { dialog, close } = create({
      mode: 'edit',
      experience: {
        id: 'w1',
        organization: 'Acme Motors',
        organizationId: 'org-1',
        role: 'Engineer',
        startDate: 'Mar 2020',
        endDate: 'Dec 2022',
        status: 'Verified',
      },
    });

    expect(dialog.form.getRawValue()).toEqual(expect.objectContaining({ organization: 'Acme Motors', startMonth: '03', startYear: '2020', endYear: '2022' }));
    dialog.onSubmit();
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'org-1', role: 'Engineer' }));
  });

  // Full render: the binding to the company search is DOM, so the state-only subclass can't prove it.
  it('opts its company search in to CDP partial-name matches', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
        { provide: DynamicDialogConfig, useValue: { data: { mode: 'add' } } },
        { provide: OrganizationService, useValue: { searchOrganizations: () => of([]), registerSessionOrg: () => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(AccountWorkExperienceDialogComponent);
    await fixture.whenStable();

    const search = fixture.debugElement.query(By.directive(OrganizationSearchComponent)).componentInstance as OrganizationSearchComponent;
    expect(search.includeCdpPartial()).toBe(true);
  });
});
