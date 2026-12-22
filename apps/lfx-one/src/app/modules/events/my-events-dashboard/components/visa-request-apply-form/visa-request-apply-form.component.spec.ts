// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UserService } from '@app/shared/services/user.service';
import type { VisaRequestApplicantInfo } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { VisaRequestApplyFormComponent } from './visa-request-apply-form.component';

/** State-only tests: the real component's form with no template to compile or render (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-visa-request-apply-form-state', template: '' })
class VisaRequestApplyFormStateComponent extends VisaRequestApplyFormComponent {}

describe('VisaRequestApplyFormComponent', () => {
  let component: VisaRequestApplyFormStateComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [VisaRequestApplyFormStateComponent],
      providers: [{ provide: UserService, useValue: { user: () => ({ given_name: 'Ada', family_name: 'Example', email: 'ada@example.com' }) } }],
    });
    component = TestBed.createComponent(VisaRequestApplyFormStateComponent).componentInstance;
    component.form.patchValue({
      nameAsPerPassport: 'Ada Middle Example',
      passportNumber: 'X0000000',
      birthDate: new Date(1990, 4, 10),
      birthCountry: 'India',
      phone: '+1 555 0100',
      jobTitle: 'Engineer',
      company: 'Example Account',
      organizationID: 'org-1',
      addressLine1: '1 Example Street',
      city: 'Example City',
      state: 'Example State',
      zip: '00000',
      addressCountry: 'Canada',
      attendeeType: 'attendee',
      attendeeAccommodationPaidBy: 'delegate',
    });
  });

  it('is valid without address line 2', () => {
    expect(component.form.valid).toBe(true);
  });

  it.each(['nameAsPerPassport', 'phone', 'jobTitle', 'addressLine1', 'city', 'state', 'zip'] as const)('requires a non-blank %s', (field) => {
    component.form.controls[field].setValue('  ');

    expect(component.form.valid).toBe(false);
  });

  it.each(['birthCountry', 'addressCountry'] as const)('requires %s', (field) => {
    component.form.controls[field].setValue('');

    expect(component.form.valid).toBe(false);
  });

  it('offers countries by full name', () => {
    expect(component.countryOptions).toContainEqual({ label: 'India', value: 'India' });
  });

  it('emits the birth date as the picked calendar day', () => {
    let emitted: VisaRequestApplicantInfo | undefined;
    component.formChange.subscribe((value) => (emitted = value));

    component.form.controls.jobTitle.setValue('Architect');

    expect(emitted).toMatchObject({ birthDate: '1990-05-10', jobTitle: 'Architect', birthCountry: 'India' });
  });
});
