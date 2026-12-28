// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AutocompleteComponent } from '@components/autocomplete/autocomplete.component';
import { UserSearchComponent } from '@components/user-search/user-search.component';
import type { FormationLeadContact, UserSearchOption } from '@lfx-one/shared/interfaces';
import { SearchService } from '@services/search.service';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { FormationLeadFieldComponent } from './formation-lead-field.component';

describe('FormationLeadFieldComponent (#7827)', () => {
  let fixture: ComponentFixture<FormationLeadFieldComponent>;
  const STORED: FormationLeadContact = { name: 'Sam Old', email: 'sam.old@example.test' };

  const lead = (): FormationLeadContact | null => fixture.componentInstance.lead();
  const picker = (): UserSearchComponent => fixture.debugElement.query(By.directive(UserSearchComponent)).componentInstance as UserSearchComponent;
  const click = (id: string): void => {
    (fixture.nativeElement.querySelector(`[data-testid="${id}"] button`) as HTMLButtonElement).click();
    fixture.detectChanges();
  };
  const type = (id: string, value: string): void => {
    const input = fixture.nativeElement.querySelector(`[data-testid="${id}"] input`) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  async function render(initial: FormationLeadContact | null): Promise<void> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [FormationLeadFieldComponent],
      providers: [provideNoopAnimations(), { provide: SearchService, useValue: { searchUsers: () => of([]) } }],
    }).compileComponents();
    fixture = TestBed.createComponent(FormationLeadFieldComponent);
    fixture.componentRef.setInput('lead', initial);
    fixture.detectChanges();
  }

  it('takes a pick and a clear from the people search, falling back to the email for a nameless row', async () => {
    await render(null);

    picker().onUserSelect.emit({ first_name: '', last_name: '', email: 'pat.lead@example.test' } as UserSearchOption);
    expect(lead()).toEqual({ name: 'pat.lead@example.test', email: 'pat.lead@example.test' });

    picker().onClear.emit();
    expect(lead()).toBeNull();
  });

  it('keeps the body-appended suggestions above the drawer, masked, and under a fixed action name', async () => {
    await render(null);

    expect(picker().baseZIndex()).toBe(10000);
    expect(picker().panelStyleClass()).toContain('dd-privacy-mask');
    expect(picker().optionActionName()).toBe('formation-lead-option');
    const autocomplete = fixture.debugElement.query(By.directive(AutocompleteComponent)).componentInstance as AutocompleteComponent;
    expect(autocomplete.baseZIndex()).toBe(10000);
    expect(autocomplete.optionActionName()).toBe('formation-lead-option');
  });

  it('opens manual entry with the current lead, and emptying both fields clears it', async () => {
    await render(STORED);
    picker().onManualEntry.emit();
    fixture.detectChanges();

    type('formation-record-lead-name', '');
    expect(lead()).toEqual({ name: '', email: STORED.email });
    type('formation-record-lead-email', '');
    expect(lead()).toBeNull();
  });

  it('drops a half-typed contact on Back to search', async () => {
    await render(STORED);
    click('formation-record-lead-manual');
    type('formation-record-lead-email', '');

    click('formation-record-lead-back');

    expect(lead()).toEqual(STORED);
  });
});
