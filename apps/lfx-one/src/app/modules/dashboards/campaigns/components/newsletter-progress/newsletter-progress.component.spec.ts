// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { NewsletterProgressStep } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NewsletterProgressComponent } from './newsletter-progress.component';

const STEPS: NewsletterProgressStep[] = [
  { key: 'brands', label: 'Reading newsletter brands', state: 'done' },
  { key: 'issues', label: 'Finding previous issues', state: 'active' },
  { key: 'recipients', label: "Attaching the last issue's recipients", state: 'pending' },
];

describe('NewsletterProgressComponent', () => {
  let fixture: ComponentFixture<NewsletterProgressComponent>;

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const all = (testId: string): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`));
  const text = (testId: string): string => q(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  const build = async (steps: NewsletterProgressStep[] = STEPS, startedAt: number | null = null): Promise<void> => {
    await TestBed.configureTestingModule({ imports: [NewsletterProgressComponent] }).compileComponents();
    fixture = TestBed.createComponent(NewsletterProgressComponent);
    fixture.componentRef.setInput('steps', steps);
    fixture.componentRef.setInput('startedAt', startedAt);
    fixture.componentRef.setInput('heading', 'Reading the portal');
    fixture.detectChanges();
  };

  beforeEach(() => {
    // Only the clock and the interval: faking every timer would stall Angular's own scheduling.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lists the steps in order, fills the bar by steps done and names the running step', async () => {
    await build();

    const steps = all('campaigns-newsletter-progress-step');
    expect(steps.map((step) => step.getAttribute('data-state'))).toEqual(['done', 'active', 'pending']);
    expect(steps[1].querySelector('[data-testid="ui-loading-dots"]'), 'the running step carries the dots').not.toBeNull();
    expect(steps[0].querySelector('[data-testid="ui-loading-dots"]')).toBeNull();
    const bar = q('ui-progress-bar');
    expect(bar?.getAttribute('aria-valuenow')).toBe('1');
    expect(bar?.getAttribute('aria-valuemax')).toBe('3');
    expect(bar?.getAttribute('aria-label')).toBe('Finding previous issues');
    expect(text('campaigns-newsletter-progress-title')).toBe('Reading the portal');
  });

  it('is one status region: the dots announce nothing of their own', async () => {
    await build();

    expect(all('campaigns-newsletter-progress').length).toBe(1);
    expect(q('campaigns-newsletter-progress')?.getAttribute('role')).toBe('status');
    expect(q('ui-loading-dots')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('counts the seconds the running step has taken, and says when a wait is long but expected', async () => {
    await build(STEPS, Date.now() - 12_000);

    expect(text('campaigns-newsletter-progress-elapsed')).toBe('12 s so far.');
    expect(q('campaigns-newsletter-progress-slow')).toBeNull();

    vi.advanceTimersByTime(33_000);
    fixture.detectChanges();
    expect(text('campaigns-newsletter-progress-elapsed')).toContain('45 s so far.');
    expect(text('campaigns-newsletter-progress-slow')).toBe('Large portals take up to a minute.');
  });

  it('keeps the ticking counter out of the live region, but still announces the slow-wait note', async () => {
    await build(STEPS, Date.now() - 50_000);

    // Not atomic, so a tick does not re-read the heading and every step.
    expect(q('campaigns-newsletter-progress')?.getAttribute('aria-atomic')).toBe('false');
    // The counter changes every second: hidden from assistive technology.
    expect(q('campaigns-newsletter-progress-counter')?.getAttribute('aria-hidden')).toBe('true');
    // The slow-wait note is not hidden, and is not inside anything hidden.
    expect(q('campaigns-newsletter-progress-slow')?.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('shows no elapsed time without a start, or once nothing is running', async () => {
    await build(STEPS, null);
    expect(q('campaigns-newsletter-progress-elapsed')).toBeNull();

    fixture.componentRef.setInput('startedAt', Date.now() - 5_000);
    fixture.componentRef.setInput(
      'steps',
      STEPS.map((step) => ({ ...step, state: 'done' as const }))
    );
    fixture.detectChanges();
    expect(q('campaigns-newsletter-progress-elapsed')).toBeNull();
    expect(q('ui-progress-bar')?.getAttribute('aria-label')).toBe('Done');
  });

  it('names a failed run on the bar and shows a step’s hint under it', async () => {
    await build([
      { key: 'brands', label: 'Reading newsletter brands', state: 'done' },
      { key: 'issues', label: 'Finding previous issues', state: 'failed', hint: 'The issue can still be planned from the notes.' },
    ]);

    expect(q('ui-progress-bar')?.getAttribute('aria-label')).toBe('Stopped');
    expect(text('campaigns-newsletter-progress-hint')).toBe('The issue can still be planned from the notes.');
  });
});
