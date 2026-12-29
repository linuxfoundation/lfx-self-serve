// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { AnalyticsService } from '@services/analytics.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EventsRegistrationForecastComponent } from '../../../../dashboards/health-metrics-events/components/events-registration-forecast/events-registration-forecast.component';
import { HealthMetricsChromeService } from '../../../../dashboards/health-metrics-gate/health-metrics-chrome.service';
import { EventWorkspacePacingComponent } from './event-workspace-pacing.component';

import type { HealthMetricsEventsForecastEvent } from '@lfx-one/shared/interfaces';

function forecastEvent(overrides: Partial<HealthMetricsEventsForecastEvent> = {}): HealthMetricsEventsForecastEvent {
  return {
    eventId: 'evt-1',
    eventName: 'AGNTCon + MCPCon North America 2027',
    eventStartDate: '2027-04-28',
    eventEndDate: '2027-04-30',
    forecastAvg: 4356,
    forecastLow: 3920,
    forecastHigh: 4792,
    registrationsNow: 50,
    priorYearSamePoint: null,
    goal: 8000,
    daysLeft: 144,
    isNewEvent: false,
    city: 'Denver',
    isVirtual: false,
    ...overrides,
  };
}

/** What Health Metrics > Events prints for the event: the Predicted figure, its range and the verdict note. */
async function healthMetricsReading(event: HealthMetricsEventsForecastEvent): Promise<{ predicted: string; range: string; verdict: string }> {
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [EventsRegistrationForecastComponent],
    providers: [
      provideRouter([]),
      HealthMetricsChromeService,
      {
        provide: AnalyticsService,
        useValue: {
          getEventsRegistrationForecast: vi.fn().mockReturnValue(of({ events: [event] })),
          getEventsRegistrationForecastCurve: vi.fn().mockReturnValue(of({ eventId: event.eventId, formats: [], isNewEvent: false })),
        },
      },
      { provide: ProjectContextService, useValue: { selectedFoundation: signal({ slug: 'agentic-ai-foundation' }) } },
      { provide: UserService, useValue: { impersonating: signal(false) } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(EventsRegistrationForecastComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();

  const text = (id: string) => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? '';
  return {
    predicted: text('events-registration-forecast-metrics-predicted-value'),
    range: text('events-registration-forecast-metrics-predicted-description'),
    verdict: text('events-registration-forecast-verdict'),
  };
}

/** What the workspace prints for the same event. */
async function workspaceReading(event: HealthMetricsEventsForecastEvent): Promise<{ predicted: string; range: string; verdict: string }> {
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({ imports: [EventWorkspacePacingComponent], providers: [provideRouter([])] }).compileComponents();

  const fixture = TestBed.createComponent(EventWorkspacePacingComponent);
  fixture.componentRef.setInput('block', {
    data: {
      registered: event.registrationsNow ?? 0,
      goal: event.goal,
      forecast: event,
      lastEditionSameDaysOut: null,
      lastEditionReason: 'editions-not-linked',
      lastEditionFinal: null,
      lastEditionCheckedIn: null,
    },
    reason: null,
  });
  fixture.detectChanges();

  const text = (id: string) => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? '';
  return {
    predicted: text('event-workspace-pacing-forecast-predicted-value'),
    range: text('event-workspace-pacing-forecast-predicted-description'),
    verdict: text('event-workspace-pacing-verdict'),
  };
}

describe('workspace forecast parity with Health Metrics > Events', () => {
  // The fixture event starts after this date, so both pages show it as upcoming; the workspace has no started view.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 1));
  });
  afterEach(() => vi.useRealTimers());

  const cases: [string, HealthMetricsEventsForecastEvent][] = [
    ['needs action, last edition not linked (AGNTCon NA 2027)', forecastEvent()],
    ['at risk, last edition linked', forecastEvent({ forecastLow: 3000, forecastHigh: 8500, priorYearSamePoint: 40 })],
    ['on track', forecastEvent({ goal: 3000 })],
    ['no goal set', forecastEvent({ goal: null })],
    ['no forecast', forecastEvent({ forecastAvg: null, forecastLow: null, forecastHigh: null })],
    ['goal looks mis-entered', forecastEvent({ goal: 80 })],
  ];

  it.each(cases)('prints the same forecast, range and status as Health Metrics: %s', async (_name, event) => {
    const healthMetrics = await healthMetricsReading(event);
    const workspace = await workspaceReading(event);

    expect(workspace).toEqual(healthMetrics);
    expect(workspace.verdict).not.toBe('');
  });
});
