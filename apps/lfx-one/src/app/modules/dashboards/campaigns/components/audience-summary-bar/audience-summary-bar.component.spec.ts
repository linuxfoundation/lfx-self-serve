// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { AudienceSummaryBarComponent } from './audience-summary-bar.component';

describe('AudienceSummaryBarComponent', () => {
  let fixture: ComponentFixture<AudienceSummaryBarComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AudienceSummaryBarComponent] }).compileComponents();
  });

  function render(
    inputs: { attached?: boolean; reachLabel?: string; backLabel?: string; nextDisabled?: boolean; nextHint?: string; showCounts?: boolean } = {}
  ): HTMLElement {
    fixture = TestBed.createComponent(AudienceSummaryBarComponent);
    fixture.componentRef.setInput('included', 3);
    fixture.componentRef.setInput('excluded', 2);
    fixture.componentRef.setInput('reachText', '≤ 1,200');
    fixture.componentRef.setInput('reachLabel', inputs.reachLabel ?? 'Reach (at most)');
    fixture.componentRef.setInput('attached', inputs.attached ?? false);
    fixture.componentRef.setInput('showCounts', inputs.showCounts ?? true);
    fixture.componentRef.setInput('backLabel', inputs.backLabel ?? '');
    fixture.componentRef.setInput('nextLabel', 'Next: exclusions');
    fixture.componentRef.setInput('nextDisabled', inputs.nextDisabled ?? false);
    fixture.componentRef.setInput('nextHint', inputs.nextHint ?? '');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the selection and moves the operator on', () => {
    const host = render({ backLabel: 'Back' });
    let moved = 0;
    let back = 0;
    fixture.componentInstance.next.subscribe(() => moved++);
    fixture.componentInstance.back.subscribe(() => back++);

    expect(host.querySelector('[data-testid="campaigns-audience-summary-bar-included"]')?.textContent?.trim()).toBe('3');
    expect(host.querySelector('[data-testid="campaigns-audience-summary-bar-excluded"]')?.textContent?.trim()).toBe('2');
    expect(host.querySelector('[data-testid="campaigns-audience-summary-bar-reach-label"]')?.textContent?.trim()).toBe('Reach (at most)');
    host.querySelector<HTMLButtonElement>('[data-testid="campaigns-audience-summary-bar-next"]')?.click();
    host.querySelector<HTMLButtonElement>('[data-testid="campaigns-audience-summary-bar-back"]')?.click();

    expect(moved).toBe(1);
    expect(back).toBe(1);
  });

  it('hides Back on the first step and the counts before anything is selected', () => {
    const host = render({ showCounts: false });

    expect(host.querySelector('[data-testid="campaigns-audience-summary-bar-back"]')).toBeNull();
    expect(host.querySelector('[data-testid="campaigns-audience-summary-bar-included"]')).toBeNull();
  });

  it('says why the action is disabled', () => {
    const host = render({ nextDisabled: true, nextHint: 'Pick at least one list.' });

    expect(host.querySelector<HTMLButtonElement>('[data-testid="campaigns-audience-summary-bar-next"]')?.disabled).toBe(true);
    expect(host.querySelector('[data-testid="campaigns-audience-summary-bar-hint"]')?.textContent?.trim()).toBe('Pick at least one list.');
  });

  it('shows the label the container chose for the figure', () => {
    expect(render({ reachLabel: 'Reach before exclusions' }).textContent).toContain('Reach before exclusions');
  });

  it('shows a dash, not 0, for an excluded count that is still loading', () => {
    fixture = TestBed.createComponent(AudienceSummaryBarComponent);
    fixture.componentRef.setInput('included', 1);
    fixture.componentRef.setInput('excluded', null);
    fixture.componentRef.setInput('reachText', '—');
    fixture.componentRef.setInput('nextLabel', 'Next');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="campaigns-audience-summary-bar-excluded"]')?.textContent?.trim()).toBe('—');
  });

  it('is sticky on its host, so it can follow the viewport through the whole tab', () => {
    render();

    expect((fixture.nativeElement as HTMLElement).classList.contains('sticky')).toBe(true);
    expect((fixture.nativeElement as HTMLElement).classList.contains('bottom-0')).toBe(true);
  });

  it('says the audience is attached', () => {
    const host = render({ attached: true });

    expect(host.querySelector('[data-testid="campaigns-audience-summary-bar-attached"]')?.textContent).toContain('Attached to this email');
  });
});
