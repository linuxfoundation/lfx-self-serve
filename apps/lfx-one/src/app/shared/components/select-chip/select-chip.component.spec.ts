// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { describe, expect, it } from 'vitest';

import { SelectChipComponent } from './select-chip.component';

describe('SelectChipComponent standalone value', () => {
  const OPTIONS = [
    { label: 'Individual', value: 'normal' },
    { label: 'Digest', value: 'digest' },
  ];

  const mount = (value: string): ComponentFixture<SelectChipComponent<string>> => {
    TestBed.configureTestingModule({ imports: [SelectChipComponent], providers: [provideNoopAnimations()] });
    const fixture = TestBed.createComponent(SelectChipComponent<string>);
    fixture.componentRef.setInput('options', OPTIONS);
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();
    return fixture;
  };

  it('shows the label for the initial value', () => {
    expect(mount('normal').componentInstance.selectedLabel()).toBe('Individual');
  });

  it('follows a later change to the bound value without a remount', () => {
    const fixture = mount('normal');

    fixture.componentRef.setInput('value', 'digest');
    fixture.detectChanges();

    expect(fixture.componentInstance.selectedLabel()).toBe('Digest');
  });
});
