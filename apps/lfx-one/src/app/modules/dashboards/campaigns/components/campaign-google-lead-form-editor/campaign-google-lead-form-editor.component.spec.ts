// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { CampaignGoogleLeadForm } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { CampaignGoogleLeadFormEditorComponent } from './campaign-google-lead-form-editor.component';

// The rules are table rows in campaign-google-lead-form.utils.spec.ts; this spec checks the wiring only: add and
// remove reach the model, an edit and a ticked question reach it, and the shared judge's refusal reaches the template.
describe('CampaignGoogleLeadFormEditorComponent', () => {
  let fixture: ComponentFixture<CampaignGoogleLeadFormEditorComponent>;
  let model: CampaignGoogleLeadForm | null;

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  // The inputs and buttons are uikit wrappers, so their handlers are called directly.
  const call = (name: string, ...args: unknown[]): void => {
    (fixture.componentInstance as unknown as Record<string, (...a: unknown[]) => void>)[name](...args);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CampaignGoogleLeadFormEditorComponent] }).compileComponents();
    fixture = TestBed.createComponent(CampaignGoogleLeadFormEditorComponent);
    fixture.componentRef.setInput('leadForm', null);
    fixture.componentInstance.leadForm.subscribe((value) => (model = value));
    fixture.detectChanges();
  });

  it('adds a form with its refusal shown, edits it, and removes it', () => {
    expect(el('implementation-google-lead-form-business-name')).toBeNull();

    call('add');
    expect(model?.fields).toEqual(['FULL_NAME', 'EMAIL']);
    // The refusal sits on the box it is about, which the uikit input marks invalid.
    expect(el('implementation-google-lead-form-business-name')?.textContent).toContain('Enter the business name.');
    expect(el('implementation-google-lead-form-business-name')?.querySelector('[aria-invalid="true"]')).not.toBeNull();

    call('set', 'businessName', 'Linux Foundation');
    call('toggleField', 'COMPANY_NAME', true);
    // Google refuses First name beside Full name, so ticking it unticks Full name.
    call('toggleField', 'FIRST_NAME', true);
    expect(model).toMatchObject({ businessName: 'Linux Foundation', fields: ['FIRST_NAME', 'EMAIL', 'COMPANY_NAME'] });
    expect(el('implementation-google-lead-form-headline')?.textContent).toContain('Enter the headline.');

    call('remove');
    expect(model).toBeNull();
    expect(el('implementation-google-lead-form-add')).not.toBeNull();
  });
});
