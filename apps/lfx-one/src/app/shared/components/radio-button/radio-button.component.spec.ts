// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { beforeEach, describe, expect, it } from 'vitest';

import { RadioButtonComponent } from './radio-button.component';

describe('RadioButtonComponent', () => {
  let fixture: ComponentFixture<RadioButtonComponent>;

  const row = (): HTMLElement => (fixture.nativeElement as HTMLElement).querySelector('div') as HTMLElement;
  const control = (): HTMLElement => (fixture.nativeElement as HTMLElement).querySelector('p-radiobutton') as HTMLElement;
  const classes = () => ({
    center: row().classList.contains('items-center'),
    start: row().classList.contains('items-start'),
    fixedControl: control().classList.contains('shrink-0'),
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(RadioButtonComponent);
    // PrimeNG's radio needs a form control, so the row under test is the form-bound one.
    fixture.componentRef.setInput('form', new FormGroup({ size: new FormControl('') }));
    fixture.componentRef.setInput('control', 'size');
    fixture.componentRef.setInput('name', 'size');
    fixture.componentRef.setInput('value', 'small');
  });

  it('centres the control on its label by default', () => {
    fixture.detectChanges();
    expect(classes()).toEqual({ center: true, start: false, fixedControl: false });
  });

  it('lines the control up with the first line with alignTop, and keeps it from shrinking', () => {
    fixture.componentRef.setInput('alignTop', true);
    fixture.detectChanges();
    expect(classes()).toEqual({ center: false, start: true, fixedControl: true });
  });
});
