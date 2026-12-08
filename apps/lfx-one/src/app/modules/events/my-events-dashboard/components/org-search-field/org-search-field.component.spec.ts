// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { EventsService } from '@app/shared/services/events.service';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { OrgSearchFieldComponent } from './org-search-field.component';

/** State only: the picker's form, with no template to compile (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-org-search-field-state', template: '' })
class OrgSearchFieldStateComponent extends OrgSearchFieldComponent {}

async function mount(company = '', organizationID = '') {
  await TestBed.configureTestingModule({
    imports: [OrgSearchFieldStateComponent],
    providers: [
      { provide: EventsService, useValue: { searchOrganizations: vi.fn(() => of({ data: [] })) } },
      { provide: MessageService, useValue: { add: vi.fn() } },
    ],
  }).compileComponents();

  const parent = new FormGroup({ company: new FormControl(company), organizationID: new FormControl(organizationID) });
  const fixture = TestBed.createComponent(OrgSearchFieldStateComponent);
  fixture.componentRef.setInput('form', parent);
  fixture.detectChanges();
  return { field: fixture.componentInstance, parent };
}

describe('OrgSearchFieldComponent', () => {
  it('shows a company the parent already holds, so leaving the field keeps it', async () => {
    const { field, parent } = await mount('Acme Motors Example', 'org-1');

    expect(field.orgForm.controls.company.value).toEqual({ id: 'org-1', name: 'Acme Motors Example' });

    field.onOrgBlur();

    expect(parent.getRawValue()).toEqual({ company: 'Acme Motors Example', organizationID: 'org-1' });
  });

  it('shows a company set on the parent later, as a reopened application does', async () => {
    const { field, parent } = await mount();

    parent.patchValue({ company: 'Acme Motors Example', organizationID: 'org-1' });

    expect(field.orgForm.controls.company.value).toEqual({ id: 'org-1', name: 'Acme Motors Example' });
  });

  it('keeps a company the applicant cleared cleared, even when the form changes before they leave the field', async () => {
    const { field, parent } = await mount('Acme Motors Example', 'org-1');
    field.orgForm.controls.company.setValue(null);
    field.orgForm.controls.company.markAsDirty();

    // Any later change to the form, such as the GitHub lookup filling in the account, re-runs the mirror.
    parent.patchValue({ organizationID: 'org-1' });

    expect(field.orgForm.controls.company.value).toBeNull();
  });

  it('never overwrites a search the applicant is typing', async () => {
    const { field, parent } = await mount('Acme Motors Example', 'org-1');
    field.orgForm.controls.company.setValue('Vendor' as never);

    parent.patchValue({ company: 'Acme Motors Example' });

    expect(field.orgForm.controls.company.value).toBe('Vendor');
  });
});
