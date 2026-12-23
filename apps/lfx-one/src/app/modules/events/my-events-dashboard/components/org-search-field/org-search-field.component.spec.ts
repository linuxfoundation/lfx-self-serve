// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EventsService } from '@app/shared/services/events.service';
import { ORG_SEARCH_ADD_COMPANY_OPTION, ORG_SEARCH_COMPANY_INFO_TOOLTIP } from '@lfx-one/shared/constants';
import { AutocompleteComponent } from '@components/autocomplete/autocomplete.component';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Tooltip } from 'primeng/tooltip';
import { of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AddCompanyDialogComponent } from '../add-company-dialog/add-company-dialog.component';
import { OrgSearchFieldComponent } from './org-search-field.component';

/** State only: the picker's form, with no template to compile (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-org-search-field-state', template: '' })
class OrgSearchFieldStateComponent extends OrgSearchFieldComponent {}

async function mount(company = '', organizationID = '', component: typeof OrgSearchFieldComponent = OrgSearchFieldStateComponent) {
  const dialogClosed = new Subject<unknown>();
  const dialogService = { open: vi.fn(() => ({ onClose: dialogClosed })) };
  await TestBed.configureTestingModule({
    imports: [component],
    providers: [
      provideNoopAnimations(),
      { provide: EventsService, useValue: { searchOrganizations: vi.fn(() => of({ data: [] })) } },
      { provide: MessageService, useValue: { add: vi.fn() } },
      { provide: DialogService, useValue: dialogService },
    ],
  }).compileComponents();

  const parent = new FormGroup({ company: new FormControl(company), organizationID: new FormControl(organizationID) });
  const fixture = TestBed.createComponent(component);
  fixture.componentRef.setInput('form', parent);
  fixture.detectChanges();
  return { field: fixture.componentInstance, parent, fixture, dialogService, dialogClosed };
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

  describe('adding a company', () => {
    it('opens the Add Company dialog and selects the company it creates', async () => {
      const { field, parent, dialogService, dialogClosed } = await mount();

      field.onAddCompany();

      expect(dialogService.open).toHaveBeenCalledWith(AddCompanyDialogComponent, expect.objectContaining({ header: 'Add Company', modal: true }));

      dialogClosed.next({ id: 'lf-new-company', name: 'Acme Motors Example' });

      expect(field.orgForm.controls.company.value).toEqual({ id: 'lf-new-company', name: 'Acme Motors Example' });
      expect(parent.getRawValue()).toEqual({ company: 'Acme Motors Example', organizationID: 'lf-new-company' });
    });

    it('keeps the field as it was when the dialog is cancelled', async () => {
      const { field, parent, dialogClosed } = await mount('Vendor Corp Example', 'org-2');

      field.onAddCompany();
      dialogClosed.next(undefined);

      expect(parent.getRawValue()).toEqual({ company: 'Vendor Corp Example', organizationID: 'org-2' });
    });

    it('ends every search result list with "+ Add", so arrow keys and Enter reach it', async () => {
      vi.useFakeTimers();
      try {
        const { field } = await mount();
        field.onOrgSearch({ query: 'acme', originalEvent: new Event('input') });
        TestBed.tick();
        await vi.advanceTimersByTimeAsync(400);
        TestBed.tick();

        expect((field as unknown as { orgSuggestions: () => unknown[] }).orgSuggestions()).toEqual([ORG_SEARCH_ADD_COMPANY_OPTION]);
      } finally {
        vi.useRealTimers();
      }
    });

    it('opens the dialog when "+ Add" is chosen, without changing the company', async () => {
      const { field, parent, dialogService } = await mount('Vendor Corp Example', 'org-2');
      field.onOrgSearch({ query: 'acme', originalEvent: new Event('input') });

      field.orgForm.controls.company.setValue(ORG_SEARCH_ADD_COMPANY_OPTION);
      field.onOrgSelect({ value: ORG_SEARCH_ADD_COMPANY_OPTION, originalEvent: new Event('click') });

      expect(dialogService.open).toHaveBeenCalledWith(AddCompanyDialogComponent, expect.objectContaining({ header: 'Add Company' }));
      expect(field.orgForm.controls.company.value).toEqual({ id: 'org-2', name: 'Vendor Corp Example' });
      expect(parent.getRawValue()).toEqual({ company: 'Vendor Corp Example', organizationID: 'org-2' });
      // The search is forgotten, so typing "acme" again after the dialog searches again.
      expect((field as unknown as { orgSearchQuery: () => string }).orgSearchQuery()).toBe('');
    });

    it('keeps the company the field held when the dialog is cancelled, even after leaving the field cleared it', async () => {
      const { field, parent, dialogClosed } = await mount('Vendor Corp Example', 'org-2');

      field.onOrgSelect({ value: ORG_SEARCH_ADD_COMPANY_OPTION, originalEvent: new Event('click') });
      // The dialog takes focus; on that blur the forced selection clears a company that isn't in the results.
      field.orgForm.controls.company.setValue(null);
      field.onOrgBlur();
      expect(parent.getRawValue()).toEqual({ company: '', organizationID: '' });

      dialogClosed.next(undefined);

      expect(field.orgForm.controls.company.value).toEqual({ id: 'org-2', name: 'Vendor Corp Example' });
      expect(parent.getRawValue()).toEqual({ company: 'Vendor Corp Example', organizationID: 'org-2' });
    });

    it('renders "+ Add" as its own option', async () => {
      const { fixture } = await mount('', '', OrgSearchFieldComponent);

      const autocomplete = fixture.debugElement.query(By.directive(AutocompleteComponent)).componentInstance as AutocompleteComponent;
      expect(autocomplete.itemTemplate).toBeDefined();
    });

    it('opens the list over the page, so the dialog neither cuts it off nor closes it when wheeled past its end', async () => {
      const { fixture } = await mount('', '', OrgSearchFieldComponent);

      const autocomplete = fixture.debugElement.query(By.directive(AutocompleteComponent)).componentInstance as AutocompleteComponent;
      expect(autocomplete.appendTo()).toBe('body');
      expect(autocomplete.panelStyleClass()).toContain('overscroll-contain');
    });

    it('keeps the company out of Session Replay and RUM action names', async () => {
      const { fixture } = await mount('', '', OrgSearchFieldComponent);

      const autocomplete = fixture.debugElement.query(By.directive(AutocompleteComponent)).componentInstance as AutocompleteComponent;
      expect(autocomplete.panelStyleClass()).toContain('dd-privacy-hidden');
      expect(autocomplete.optionActionName()).toBeTruthy();
    });
  });

  describe('company help', () => {
    it('explains where the company list comes from, to mouse, keyboard and screen reader users', async () => {
      const { fixture } = await mount('', '', OrgSearchFieldComponent);

      const icon = fixture.debugElement.query(By.css('[data-testid="org-search-company-info"]'));
      const el = icon.nativeElement as HTMLElement;
      expect(el.getAttribute('aria-label')).toBe(ORG_SEARCH_COMPANY_INFO_TOOLTIP);
      expect(el.getAttribute('role')).toBe('img');
      expect(el.getAttribute('tabindex')).toBe('0');

      // The icon is focusable, so the tooltip must open on focus as well as hover, or keyboard users never see it.
      const tooltip = icon.injector.get(Tooltip, null);
      expect(tooltip?.content).toBe(ORG_SEARCH_COMPANY_INFO_TOOLTIP);
      expect(tooltip?.tooltipEvent).toBe('both');
    });
  });
});
