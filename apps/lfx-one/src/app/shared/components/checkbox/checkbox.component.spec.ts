// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { beforeEach, describe, expect, it } from 'vitest';

import { CheckboxComponent } from './checkbox.component';

describe('CheckboxComponent', () => {
  let fixture: ComponentFixture<CheckboxComponent>;

  const row = (): HTMLElement => (fixture.nativeElement as HTMLElement).querySelector('div') as HTMLElement;
  const control = (): HTMLElement => (fixture.nativeElement as HTMLElement).querySelector('p-checkbox') as HTMLElement;
  const classes = () => ({
    center: row().classList.contains('items-center'),
    start: row().classList.contains('items-start'),
    fixedControl: control().classList.contains('shrink-0'),
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(CheckboxComponent);
    fixture.componentRef.setInput('form', new FormGroup({ agree: new FormControl(false) }));
    fixture.componentRef.setInput('control', 'agree');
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
