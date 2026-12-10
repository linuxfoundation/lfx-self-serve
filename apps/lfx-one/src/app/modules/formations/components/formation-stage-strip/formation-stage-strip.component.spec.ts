// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { FormationStageStripComponent } from './formation-stage-strip.component';

describe('FormationStageStripComponent', () => {
  let fixture: ComponentFixture<FormationStageStripComponent>;

  const render = (stage: string | null, dates: Record<string, string | null> = {}): void => {
    fixture = TestBed.createComponent(FormationStageStripComponent);
    fixture.componentRef.setInput('stage', stage);
    fixture.componentRef.setInput('stageDates', dates);
    fixture.detectChanges();
  };
  const step = (key: string): HTMLElement => fixture.nativeElement.querySelector(`[data-testid="formation-stage-${key}"]`);

  beforeEach(() => TestBed.configureTestingModule({ imports: [FormationStageStripComponent] }));

  it.each([
    ['Prospect', 'prospect'],
    ['Formation - Exploratory', 'exploratory'],
    ['Formation - Engaged', 'engaged'],
    ['Active', 'active'],
  ])('highlights only the current stage for %s', (stage, current) => {
    render(stage);

    expect(fixture.nativeElement.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    expect(step(current).getAttribute('aria-current')).toBe('step');
    expect(step(current).className).toContain('bg-blue-600');
  });

  it('shows each stage date that exists and no others', () => {
    render('Formation - Engaged', { exploratory: '2026-01-05' });

    expect(fixture.nativeElement.querySelector('[data-testid="formation-stage-date-exploratory"]')?.textContent).toContain('2026');
    expect(fixture.nativeElement.querySelector('[data-testid="formation-stage-date-engaged"]')).toBeNull();
  });

  it('shows no dates when none are given', () => {
    render('Formation - Exploratory');

    expect(fixture.nativeElement.querySelector('[data-testid^="formation-stage-date-"]')).toBeNull();
  });
});
