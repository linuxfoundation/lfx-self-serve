// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { PROJECT_CLA_NAME_CHECK_DEBOUNCE_MS, PROJECT_CLA_WIZARD_COPY, PROJECT_CLA_WIZARD_ERRORS } from '@lfx-one/shared/constants';
import type { ProjectClaNameCheck } from '@lfx-one/shared/interfaces';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectClaWizardDetailsStepComponent } from './project-cla-wizard-details-step.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const COPY = PROJECT_CLA_WIZARD_COPY;
const TAKEN = 'CLA Group with name Synthetic CLA already exist';

describe('ProjectClaWizardDetailsStepComponent', () => {
  let form: FormGroup;
  let checkClaGroupName: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<ProjectClaWizardDetailsStepComponent>;

  const query = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const text = (id: string): string => query(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const button = (id: string): HTMLButtonElement => query(id)?.querySelector('button') as HTMLButtonElement;

  /** Two passes: the first lets the value reach the lookup, the second paints what the lookup answered. */
  const settle = (): void => {
    fixture.detectChanges();
    fixture.detectChanges();
  };

  const enter = (control: string, value: string | boolean): void => {
    form.controls[control].markAsDirty();
    form.controls[control].setValue(value);
    settle();
  };

  const waitForLookup = (): void => {
    vi.advanceTimersByTime(PROJECT_CLA_NAME_CHECK_DEBOUNCE_MS);
    settle();
  };

  beforeEach(async () => {
    form = new FormGroup({
      name: new FormControl('', { nonNullable: true }),
      description: new FormControl('', { nonNullable: true }),
      iclaEnabled: new FormControl(false, { nonNullable: true }),
      cclaEnabled: new FormControl(false, { nonNullable: true }),
      templateId: new FormControl('', { nonNullable: true }),
      contactEmail: new FormControl('', { nonNullable: true }),
    });
    checkClaGroupName = vi.fn(() => of<ProjectClaNameCheck>({ status: 'available', message: null }));

    await TestBed.configureTestingModule({
      imports: [ProjectClaWizardDetailsStepComponent],
      providers: [{ provide: ProjectEasyclaService, useValue: { checkClaGroupName } }],
    }).compileComponents();

    fixture = TestBed.createComponent(ProjectClaWizardDetailsStepComponent);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('projectUid', PROJECT_UID);
    fixture.detectChanges();
    await fixture.whenStable();
    vi.useFakeTimers();
    settle();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts with no name message, the CLA type error and Next off', () => {
    expect(query('project-cla-wizard-name-error')).toBeNull();
    expect(text('project-cla-wizard-type-warning')).toBe(COPY.typeWarnings.none);
    expect(button('project-cla-wizard-next').disabled).toBe(true);
    expect(query('project-cla-wizard-name-tip')?.getAttribute('aria-label')).toBe(COPY.nameTip);
    expect(query('project-cla-wizard-description-tip')?.getAttribute('aria-label')).toBe(COPY.descriptionTip);
  });

  it.each([
    ['a name that was typed and removed', '', COPY.nameErrors.required],
    ['a name that starts with a special character', '-synthetic', COPY.nameErrors['first-character']],
    ['a name of one character', 'a', COPY.nameErrors.length],
    ['a name with a character PCC refuses', 'synthetic#cla', COPY.nameErrors.characters],
  ])("shows PCC's message for %s and does not ask EasyCLA", (_label, name, message) => {
    enter('cclaEnabled', true);
    enter('name', name);
    waitForLookup();

    expect(text('project-cla-wizard-name-error')).toBe(message);
    expect(checkClaGroupName).not.toHaveBeenCalled();
    expect(button('project-cla-wizard-next').disabled).toBe(true);
  });

  it('checks a name that passes the rules after the pause, trimmed, and then says it is valid', () => {
    enter('cclaEnabled', true);
    enter('name', '  Synthetic CLA  ');

    expect(text('project-cla-wizard-name-checking')).toBe(COPY.nameChecking);
    expect(checkClaGroupName).not.toHaveBeenCalled();
    expect(button('project-cla-wizard-next').disabled).toBe(true);

    waitForLookup();

    expect(checkClaGroupName).toHaveBeenCalledWith(PROJECT_UID, 'Synthetic CLA');
    expect(text('project-cla-wizard-name-valid')).toBe(COPY.nameValid);
    expect(button('project-cla-wizard-next').disabled).toBe(false);
  });

  it("shows EasyCLA's message for a name another CLA Group uses and keeps Next off", () => {
    checkClaGroupName.mockReturnValue(of<ProjectClaNameCheck>({ status: 'taken', message: TAKEN }));
    enter('cclaEnabled', true);
    enter('name', 'Synthetic CLA');
    waitForLookup();

    expect(text('project-cla-wizard-name-error')).toBe(TAKEN);
    expect(button('project-cla-wizard-next').disabled).toBe(true);
  });

  it('shows a name error with no Try again when EasyCLA refuses the name (400)', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    checkClaGroupName.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    enter('cclaEnabled', true);
    enter('name', 'C++');
    waitForLookup();

    expect(text('project-cla-wizard-name-error')).toBe(COPY.nameRefused);
    expect(query('project-cla-wizard-name-unavailable')).toBeNull();
    expect(logged).not.toHaveBeenCalled();
    expect(button('project-cla-wizard-next').disabled).toBe(true);
  });

  it('offers Try again when the name cannot be checked, and checks again', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    checkClaGroupName.mockReturnValueOnce(throwError(() => new Error('down')));
    enter('cclaEnabled', true);
    enter('name', 'Synthetic CLA');
    waitForLookup();

    expect(text('project-cla-wizard-name-unavailable')).toContain(COPY.nameCheckFailed);
    expect(logged).toHaveBeenCalledWith('Failed to check the CLA Group name:', 'unknown');
    expect(button('project-cla-wizard-next').disabled).toBe(true);

    button('project-cla-wizard-name-retry').click();
    settle();
    waitForLookup();

    expect(checkClaGroupName).toHaveBeenCalledTimes(2);
    expect(text('project-cla-wizard-name-valid')).toBe(COPY.nameValid);
  });

  it('ignores a late answer for an older name', () => {
    const older = new Subject<ProjectClaNameCheck>();
    checkClaGroupName.mockReturnValueOnce(older);
    enter('cclaEnabled', true);
    enter('name', 'Synthetic CLA');
    waitForLookup();

    enter('name', 'Synthetic CLA 2');
    waitForLookup();
    older.next({ status: 'taken', message: TAKEN });
    settle();

    expect(checkClaGroupName).toHaveBeenLastCalledWith(PROJECT_UID, 'Synthetic CLA 2');
    expect(text('project-cla-wizard-name-valid')).toBe(COPY.nameValid);
    expect(query('project-cla-wizard-name-error')).toBeNull();
  });

  it.each([
    ['starts with a special character', '(synthetic)', COPY.descriptionErrors['first-character']],
    ['has one character', 'a', COPY.descriptionErrors.length],
    ['has a character PCC refuses', 'synthetic#cla', COPY.descriptionErrors.characters],
  ])('keeps Next off for a description that %s', (_label, description, message) => {
    enter('cclaEnabled', true);
    enter('name', 'Synthetic CLA');
    waitForLookup();
    enter('description', description);

    expect(text('project-cla-wizard-description-error')).toBe(message);
    expect(button('project-cla-wizard-next').disabled).toBe(true);
  });

  it('accepts an empty description', () => {
    enter('cclaEnabled', true);
    enter('name', 'Synthetic CLA');
    waitForLookup();
    enter('description', '   ');

    expect(query('project-cla-wizard-description-error')).toBeNull();
    expect(button('project-cla-wizard-next').disabled).toBe(false);
  });

  it("warns with PCC's text when exactly one CLA type is ticked, and says nothing for both", () => {
    enter('cclaEnabled', true);
    expect(text('project-cla-wizard-type-warning')).toBe(COPY.typeWarnings['ccla-only']);

    enter('cclaEnabled', false);
    enter('iclaEnabled', true);
    expect(text('project-cla-wizard-type-warning')).toBe(COPY.typeWarnings['icla-only']);

    enter('cclaEnabled', true);
    expect(query('project-cla-wizard-type-warning')).toBeNull();
  });

  it('keeps Next off for a valid, free name while no CLA type is ticked', () => {
    enter('name', 'Synthetic CLA');
    waitForLookup();

    expect(text('project-cla-wizard-name-valid')).toBe(COPY.nameValid);
    expect(button('project-cla-wizard-next').disabled).toBe(true);
  });

  it('shows a name EasyCLA refused on Finish as used, keeps Next off, and lets go of it when the name changes', () => {
    enter('cclaEnabled', true);
    enter('name', 'Synthetic CLA');
    waitForLookup();
    fixture.componentRef.setInput('refusedName', 'Synthetic CLA');
    settle();

    expect(text('project-cla-wizard-name-error')).toBe(PROJECT_CLA_WIZARD_ERRORS.nameTaken);
    expect(button('project-cla-wizard-next').disabled).toBe(true);

    enter('name', 'Synthetic CLA 2');
    waitForLookup();

    expect(query('project-cla-wizard-name-error')).toBeNull();
    expect(button('project-cla-wizard-next').disabled).toBe(false);
  });

  it('reports Go Back and Next to the page', () => {
    const back = vi.fn();
    const next = vi.fn();
    fixture.componentInstance.back.subscribe(back);
    fixture.componentInstance.next.subscribe(next);
    enter('iclaEnabled', true);
    enter('name', 'Synthetic CLA');
    waitForLookup();

    button('project-cla-wizard-back').click();
    button('project-cla-wizard-next').click();

    expect(back).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
