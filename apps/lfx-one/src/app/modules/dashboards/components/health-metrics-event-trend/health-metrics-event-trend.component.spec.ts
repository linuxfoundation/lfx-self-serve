// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { BreakpointObserver } from '@angular/cdk/layout';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject, map } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { HealthMetricsEventTrendComponent } from './health-metrics-event-trend.component';

import type { HealthMetricsEventsForecastCurve, HealthMetricsOverviewCardStatus, HealthMetricsOverviewEvent } from '@lfx-one/shared/interfaces';

const EVENT: HealthMetricsOverviewEvent = {
  eventId: 'e1',
  eventName: 'Acme Summit',
  startDate: '2026-12-08',
  endDate: '2026-12-10',
  city: 'Springfield',
  registrations: 328,
  registrationsGoal: 1000,
  forecastAvg: 900,
  forecastHigh: 1100,
  proposalsCompScore: null,
  acceptedTalks: 0,
  totalProposals: 185,
  cfpStatus: 'Review Complete',
  registrationRevenueUsd: null,
  ranges: [],
};
const HEADLINE = {
  eventId: 'e1',
  eventName: 'Acme Summit',
  eventStartDate: '2026-12-08',
  eventEndDate: '2026-12-10',
  forecastAvg: 620,
  forecastLow: 560,
  forecastHigh: 680,
  registrationsNow: 330,
  priorYearSamePoint: 300,
  goal: 1000,
  daysLeft: 46,
  isNewEvent: false,
  city: null,
  isVirtual: false,
};
const point = (daysToEvent: number, actual: number | null, forecast: number | null) => ({
  daysToEvent,
  actual,
  forecastAvg: forecast,
  forecastLow: forecast,
  forecastHigh: forecast,
  priorYear: 100,
});

describe('HealthMetricsEventTrendComponent', () => {
  let fixture: ComponentFixture<HealthMetricsEventTrendComponent>;
  // Whether the window is 700px tall or less; jsdom has no viewport height, so the media query is faked.
  let shortWindow$: BehaviorSubject<boolean>;

  function configure(): Promise<void> {
    shortWindow$ = new BehaviorSubject(false);
    return TestBed.configureTestingModule({
      imports: [HealthMetricsEventTrendComponent],
      providers: [{ provide: BreakpointObserver, useValue: { observe: () => shortWindow$.pipe(map((matches) => ({ matches, breakpoints: {} }))) } }],
    }).compileComponents();
  }

  async function render(curve: HealthMetricsEventsForecastCurve | null, isPast = false, status: HealthMetricsOverviewCardStatus = 'ready'): Promise<void> {
    await configure();
    fixture = TestBed.createComponent(HealthMetricsEventTrendComponent);
    fixture.componentRef.setInput('event', EVENT);
    fixture.componentRef.setInput('isPast', isPast);
    const forecast = isPast ? null : { events: [HEADLINE] };
    fixture.componentRef.setInput('reads', curve ? { forecast, curve } : null);
    fixture.componentRef.setInput('status', status);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function query(testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  }

  function labels(testId: string): string[] {
    return [...(query(testId)?.children ?? [])].map((child) => child.textContent?.trim() ?? '');
  }

  const oneFormat: HealthMetricsEventsForecastCurve = {
    eventId: 'e1',
    isNewEvent: false,
    formats: [{ format: 'In Person', points: [point(-90, 100, null), point(-46, 330, null), point(0, null, 620)] }],
  };

  it('shows the headline figures and the curve, leaving the goal and days left to the dialog header', async () => {
    await render(oneFormat);

    expect(query('overview-trend-kpi-current')?.textContent).toContain('330');
    expect(query('overview-trend-kpi-predicted')?.textContent).toContain('620');
    expect(labels('overview-trend-kpi-predicted-range')).toEqual(['High: 680', 'Low: 560']);
    expect(query('overview-trend-kpi-predicted-tip')?.getAttribute('aria-label')).toContain('expected to land');
    expect(query('overview-trend-kpi-goal')).toBeNull();
    expect(query('overview-trend-kpi-days-left')).toBeNull();
    expect(query('overview-trend-chart')?.querySelectorAll('path').length).toBeGreaterThanOrEqual(3);
    expect(query('overview-trend-format')).toBeNull();
  });

  // A prediction near the 1,000 goal, so the goal sits on the scale.
  const nearGoal: HealthMetricsEventsForecastCurve = {
    eventId: 'e1',
    isNewEvent: false,
    formats: [{ format: 'In Person', points: [point(-90, 100, null), point(-46, 330, null), point(0, null, 900)] }],
  };

  it('labels the goal on its line rather than in the legend, and marks today, on the best-fit window', async () => {
    await render(nearGoal);

    expect(query('overview-trend-goal')).not.toBeNull();
    expect(query('overview-trend-goal-label')?.textContent?.trim()).toBe('Registration goal: 1,000');
    expect(labels('overview-trend-y-ticks')).toEqual(['1,250', '1,000', '750', '500', '250', '0']);
    expect(labels('overview-trend-x-ticks')).toEqual(['0', '20', '40', '60', '80', '100']);
    expect(query('overview-trend-today')?.textContent?.trim()).toBe('Today');
    expect(labels('overview-trend-legend')).toEqual(['This year', 'Last year', 'Predicted', 'Predicted range']);
    expect(query('overview-trend-band-high')?.getAttribute('d')).toMatch(/^M/);
    expect(query('overview-trend-reset')).toBeNull();
  });

  it('moves the window with the navigator, offering Reset view until it is back on the best fit, and shows the best fit while a short window hides it', async () => {
    await render(nearGoal);
    const navigator = query('overview-trend-navigator')!;
    vi.spyOn(navigator, 'getBoundingClientRect').mockReturnValue({ width: 180, left: 0 } as DOMRect);
    const handle = query('overview-trend-navigator-start')!;
    const pointer = (type: string, target: Element, x: number): void => {
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, pointerId: 1 }));
    };

    // 180px for 180 days: dragging the start handle 80px right starts the span 80 days later.
    pointer('pointerdown', handle, 70);
    pointer('pointermove', handle, 150);
    pointer('pointerup', handle, 150);
    fixture.detectChanges();

    expect(query('overview-trend-navigator-selection')?.style.left).toBe('83.33%');
    expect(labels('overview-trend-x-ticks')).toEqual(['0', '5', '10', '15', '20', '25', '30']);
    expect(query('overview-trend-reset')).not.toBeNull();

    query('overview-trend-navigator-selection')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    fixture.detectChanges();
    // This span holds no read of the sparse curve, but its lines still cross it.
    expect(query('overview-trend-navigator-selection')?.getAttribute('aria-valuetext')).toBe('35 to 5 days before the event');
    expect(query('overview-trend-band-high')?.getAttribute('d')).toMatch(/^M0\.0 /);

    // A focused handle resizes from its side, never below 7 days.
    const end = query('overview-trend-navigator-end')!;
    end.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(end.getAttribute('aria-valuetext')).toBe('0 days before the event');
    for (let press = 0; press < 6; press++) end.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    fixture.detectChanges();
    expect(query('overview-trend-navigator-selection')?.getAttribute('aria-valuetext')).toBe('35 to 28 days before the event');
    expect(end.getAttribute('aria-valuemin')).toBe('152');

    query('overview-trend-reset')?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(query('overview-trend-navigator-selection')?.style.left).toBe('38.89%');
    expect(query('overview-trend-reset')).toBeNull();

    // A short window hides the dialog's zoom strip, so the chart shows its best fit until the window grows again.
    query('overview-trend-navigator-selection')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    fixture.detectChanges();
    expect(query('overview-trend-reset')).not.toBeNull();
    shortWindow$.next(true);
    fixture.detectChanges();
    expect(query('overview-trend-navigator-selection')?.style.left).toBe('38.89%');
    expect(query('overview-trend-reset')).toBeNull();
    shortWindow$.next(false);
    fixture.detectChanges();
    expect(query('overview-trend-navigator-selection')?.style.left).not.toBe('38.89%');
    expect(query('overview-trend-reset')).not.toBeNull();
  });

  it('offers no format filter, charting the format with the most registrations when the event has both', async () => {
    await render({
      eventId: 'e1',
      isNewEvent: false,
      formats: [
        { format: 'Virtual', points: [point(-46, 30, null)] },
        { format: 'In Person', points: [point(-46, 300, null)] },
      ],
    });

    expect(query('overview-trend-format')).toBeNull();
    expect(fixture.componentInstance['series']()?.format).toBe('In Person');
  });

  it('drops the rotated axis label, lays the metrics out for a phone with Current spanning both rows, and hides the zoom strip on a short window', async () => {
    await render(oneFormat);

    expect(fixture.nativeElement.textContent).not.toContain('Registration count');
    expect(query('overview-trend-grid')?.className).toContain('grid-cols-[44px_1fr]');
    expect(query('overview-trend-grid')?.className).toContain('max-[640px]:grid-cols-[0_1fr]');
    // A short phone scrolls rather than squeezing the chart under its tracks' minimum into the navigator.
    expect(query('overview-trend-grid')?.className).toContain('max-[640px]:min-h-min');
    // The phone legend wraps only when Reset leaves it no room, so the two never overlap.
    expect(query('overview-trend-legend')?.className).not.toContain('flex-nowrap');
    expect(query('overview-trend-kpi-current')?.className).toContain('max-[640px]:row-span-2');
    expect(query('overview-trend-kpi-predicted')?.className).toContain('max-[640px]:row-start-1');
    expect(query('overview-trend-kpi-last-year')?.className).toContain('max-[640px]:row-start-2');
    expect(query('overview-trend-kpi-current-value')?.className).toContain('max-[640px]:text-[40px]');
    expect(query('overview-trend-kpi-predicted-range')?.className).toContain('max-[640px]:hidden');
    // jsdom has no viewport height, so the media rules are read off the classes the design's rule sets.
    expect(query('overview-trend-navigator-row')?.classList).toContain('[@media(max-height:700px)]:hidden');
    expect(query('overview-trend-grid')?.classList).toContain(
      '[@media(min-width:641px)_and_(max-height:700px)]:grid-rows-[clamp(120px,calc(100vh-482px),320px)_auto_auto]'
    );
    expect(query('overview-trend-grid')?.classList).toContain('grid-rows-[clamp(120px,calc(100vh-560px),320px)_auto_auto]');
  });

  it('drops the headline figures and holds the 280px chart at every width in the Events card', async () => {
    await configure();
    fixture = TestBed.createComponent(HealthMetricsEventTrendComponent);
    fixture.componentRef.setInput('event', EVENT);
    fixture.componentRef.setInput('reads', { forecast: { events: [HEADLINE] }, curve: oneFormat });
    fixture.componentRef.setInput('status', 'ready');
    fixture.componentRef.setInput('showKpis', false);
    fixture.componentRef.setInput('variant', 'card');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(query('overview-trend-kpis')).toBeNull();
    expect(query('overview-trend-chart')).not.toBeNull();
    expect(query('overview-trend-grid')?.className).toContain('grid-rows-[280px_auto_auto]');
    expect(query('overview-trend-grid')?.className).toContain('max-[640px]:grid-cols-[0_1fr]');
    // The card keeps its zoom strip at every window height, and the span the reader picked with it.
    expect(query('overview-trend-navigator-row')?.className).not.toContain('max-height:700px');
    expect(query('overview-trend-grid')?.className).not.toContain('max-[640px]:grid-rows');
    shortWindow$.next(true);
    query('overview-trend-navigator-selection')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    fixture.detectChanges();
    expect(query('overview-trend-reset')).not.toBeNull();
  });

  it("shows a past event's registrations against the edition before, in green, its revenue and the edition years, with no forecast", async () => {
    await render({ eventId: 'e1', isNewEvent: false, formats: [{ format: 'In Person', points: [point(-90, 100, null), point(0, 328, null)] }] }, true);

    expect(query('overview-trend-kpi-registrations-value')?.textContent?.trim()).toBe('328');
    expect(query('overview-trend-kpi-vs-last-year')?.textContent).toContain('vs 2025');
    expect(query('overview-trend-kpi-vs-last-year-value')?.textContent?.trim()).toBe('+228%');
    expect(query('overview-trend-kpi-vs-last-year-value')?.className).toContain('text-emerald-700');
    expect(query('overview-trend-kpi-vs-last-year-value')?.className).not.toContain('text-gray-900');
    expect(query('overview-trend-kpi-vs-last-year-aside')?.textContent?.trim()).toBe('100 in 2025');
    expect(query('overview-trend-kpi-registration-revenue-value')?.textContent?.trim()).toBe('—');
    expect(labels('overview-trend-legend')).toEqual(['2026', '2025']);
    // A phone hides the change and reads the edition before under Registrations instead.
    expect(query('overview-trend-kpi-vs-last-year')?.className).toContain('max-[640px]:hidden');
    expect(query('overview-trend-kpi-registrations')?.className).not.toContain('max-[640px]:hidden');
    expect(query('overview-trend-kpi-registrations-phone-sub')?.textContent?.trim()).toBe('2025: 100');
    expect(query('overview-trend-kpi-registrations-phone-sub')?.classList).toContain('hidden');
    expect(query('overview-trend-kpi-registrations-phone-sub')?.classList).toContain('max-[640px]:block');
    expect(query('overview-trend-kpi-predicted')).toBeNull();
    expect(query('overview-trend')?.textContent).not.toContain('Predicted');
    expect(query('overview-trend-band')?.getAttribute('d')).toBe('');
    expect(query('overview-trend-chart')?.querySelector('line[stroke-dasharray="3 3"]')).toBeNull();
    expect(query('overview-trend-today')).toBeNull();
  });

  it("shows a started event's registrations against the goal, with no forecast, Today marker or Predicted legend", async () => {
    await render(nearGoal);
    fixture.componentRef.setInput('phase', 'in-progress');
    fixture.detectChanges();

    expect(labels('overview-trend-legend')).toEqual(['This year', 'Last year']);
    expect(query('overview-trend-today')).toBeNull();
    expect(query('overview-trend-band')?.getAttribute('d')).toBe('');
    expect(query('overview-trend-kpi-goal-progress-value')?.textContent?.trim()).toBe('33%');
    expect(query('overview-trend-kpi-goal-progress-aside')?.textContent?.trim()).toBe('of goal');
  });

  it('shows a first edition "— · First edition" with no last-year line or legend entry', async () => {
    await render({ eventId: 'e1', isNewEvent: true, formats: [{ format: 'In Person', points: [point(-90, 100, null), point(0, 328, null)] }] }, true);

    expect(query('overview-trend-kpi-vs-last-year-value')?.textContent?.trim()).toBe('—');
    expect(query('overview-trend-kpi-vs-last-year-aside')?.textContent?.trim()).toBe('First edition');
    expect(labels('overview-trend-legend')).toEqual(['2026']);
  });

  it('says so in place of an empty chart when a past event has no history', async () => {
    await render({ eventId: '', formats: [], isNewEvent: false }, true);

    expect(query('overview-trend-empty')?.textContent).toContain('No registration history for this event yet.');
    expect(query('overview-trend-no-data')).toBeNull();
    expect(query('overview-trend-chart')).toBeNull();
    expect(query('overview-trend-kpi-registrations')).not.toBeNull();

    // With no registrations either, the design's empty state points the reader to Snapshot.
    fixture.componentRef.setInput('event', { ...EVENT, registrations: 0 });
    fixture.detectChanges();
    expect(query('overview-trend-empty')).toBeNull();
    expect(query('overview-trend-no-data')?.querySelector('[data-testid="ui-empty-state-heading"]')?.textContent?.trim()).toBe('No registration data');
    expect(query('overview-trend-no-data')?.querySelector('[data-testid="ui-empty-state-description"]')?.textContent).toContain(
      'Sponsorship and revenue are on the Snapshot tab.'
    );

    // Last year's line alone, or a line of zeros, is no history of its own: still no chart.
    const reads = (points: ReturnType<typeof point>[]) => ({
      forecast: null,
      curve: { eventId: 'e1', isNewEvent: false, formats: [{ format: 'In Person', points }] },
    });
    fixture.componentRef.setInput('reads', reads([point(-30, 0, 120), point(0, 0, 300)]));
    fixture.detectChanges();
    expect(query('overview-trend-no-data')).not.toBeNull();
    expect(query('overview-trend-chart')).toBeNull();

    // A line that counts registrations is charted though the count reads none: the line is the data.
    fixture.componentRef.setInput('reads', reads([point(-30, 40, 120), point(0, 90, 300)]));
    fixture.detectChanges();
    expect(query('overview-trend-no-data')).toBeNull();
    expect(query('overview-trend-chart')).not.toBeNull();
  });

  it('holds a skeleton while the dialog reads, and says so when the read failed', async () => {
    await render(null, false, 'loading');
    expect(query('overview-trend-loading')).not.toBeNull();

    fixture.componentRef.setInput('status', 'failed');
    fixture.detectChanges();

    expect(query('overview-trend-error')).not.toBeNull();
    expect(query('overview-trend-chart')).toBeNull();
  });
});
