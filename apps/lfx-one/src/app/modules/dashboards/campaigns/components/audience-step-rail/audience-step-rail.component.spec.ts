// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import type { AudienceGuidedStep, AudienceGuidedStepState } from '@lfx-one/shared/interfaces';

import { AudienceStepRailComponent } from './audience-step-rail.component';

describe('AudienceStepRailComponent', () => {
  let fixture: ComponentFixture<AudienceStepRailComponent>;

  const steps: readonly AudienceGuidedStepState[] = [
    { key: 'event', label: 'Event', status: 'done', summary: 'KubeCon Europe 2027', reachable: true },
    { key: 'reach', label: 'Who to reach', status: 'current', summary: '', reachable: true },
    { key: 'exclude', label: 'Exclusions', status: 'todo', summary: '', reachable: false },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AudienceStepRailComponent] }).compileComponents();
    fixture = TestBed.createComponent(AudienceStepRailComponent);
    fixture.componentRef.setInput('steps', steps);
    fixture.detectChanges();
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('numbers the steps, marks the open one and summarises the finished one', () => {
    expect(host().querySelector('[data-testid="campaigns-audience-step-rail-reach"]')?.getAttribute('aria-current')).toBe('step');
    expect(host().querySelector('[data-testid="campaigns-audience-step-rail-event"]')?.getAttribute('aria-current')).toBeNull();
    expect(host().querySelector('[data-testid="campaigns-audience-step-rail-event-summary"]')?.textContent?.trim()).toBe('KubeCon Europe 2027');
    expect(host().querySelector('[data-testid="campaigns-audience-step-rail-exclude-bubble"]')?.textContent?.trim()).toBe('3');
  });

  it('lets the operator jump only to a reachable step', () => {
    const picked: AudienceGuidedStep[] = [];
    fixture.componentInstance.select.subscribe((step) => picked.push(step));

    host().querySelector<HTMLButtonElement>('[data-testid="campaigns-audience-step-rail-event"]')?.click();
    const locked = host().querySelector<HTMLButtonElement>('[data-testid="campaigns-audience-step-rail-exclude"]');
    expect(locked?.disabled).toBe(true);
    locked?.click();

    expect(picked).toEqual(['event']);
  });
});
