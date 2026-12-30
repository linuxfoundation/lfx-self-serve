// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PROJECT_CLA_WIZARD_STEPS } from '@lfx-one/shared/constants';
import { beforeEach, describe, expect, it } from 'vitest';

import { ProjectClaWizardStepperComponent } from './project-cla-wizard-stepper.component';

describe('ProjectClaWizardStepperComponent', () => {
  let fixture: ComponentFixture<ProjectClaWizardStepperComponent>;

  const step = (id: string): HTMLElement => fixture.nativeElement.querySelector(`[data-testid="project-cla-wizard-step-${id}"]`);
  const show = (current: string): void => {
    fixture.componentRef.setInput('current', current);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ProjectClaWizardStepperComponent] }).compileComponents();
    fixture = TestBed.createComponent(ProjectClaWizardStepperComponent);
  });

  it('shows the three steps with number, title and sub-title, and marks the first as the current one', () => {
    show('details');

    expect(PROJECT_CLA_WIZARD_STEPS.map(({ id }) => step(id).textContent?.replace(/\s+/g, ' ').trim())).toEqual(
      PROJECT_CLA_WIZARD_STEPS.map(({ title, subtitle }, index) => `${index + 1} ${title} ${subtitle}`)
    );
    expect(step('details').getAttribute('aria-current')).toBe('step');
    expect(step('template').getAttribute('aria-current')).toBeNull();
  });

  it('shows a check for a finished step and moves the current mark', () => {
    show('template');

    expect(step('details').querySelector('.fa-check')).not.toBeNull();
    expect(step('details').getAttribute('aria-current')).toBeNull();
    expect(step('template').getAttribute('aria-current')).toBe('step');
    expect(step('projects').querySelector('.fa-check')).toBeNull();
  });
});
