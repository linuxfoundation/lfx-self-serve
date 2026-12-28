// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { EventWorkspacePacingComponent } from './event-workspace-pacing.component';

import type { EventWorkspaceBlock, EventWorkspacePacing, HealthMetricsEventsForecastEvent } from '@lfx-one/shared/interfaces';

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

function pacing(overrides: Partial<EventWorkspacePacing> = {}): EventWorkspaceBlock<EventWorkspacePacing> {
  return {
    data: {
      registered: 50,
      goal: 200,
      forecast: forecastEvent(),
      lastEditionSameDaysOut: null,
      lastEditionReason: 'editions-not-linked',
      lastEditionFinal: null,
      lastEditionCheckedIn: null,
      ...overrides,
    },
    reason: null,
  };
}

function render(block: EventWorkspaceBlock<EventWorkspacePacing>): HTMLElement {
  const fixture = TestBed.createComponent(EventWorkspacePacingComponent);
  fixture.componentRef.setInput('block', block);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const text = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent?.trim();

describe('EventWorkspacePacingComponent', () => {
  it('shows registered, the goal and a progress bar', () => {
    const el = render(pacing());

    expect(text(el, 'event-workspace-pacing-registered')).toBe('50');
    expect(text(el, 'event-workspace-pacing-goal')).toBe('of 200 goal');
    expect(el.querySelector('[data-testid="event-workspace-pacing-bar"] div')?.getAttribute('style')).toContain('width: 25%');
  });

  it('shows the Health Metrics forecast, range and verdict even when the last edition is not linked', () => {
    const el = render(pacing());

    expect(text(el, 'event-workspace-pacing-forecast-predicted-value')).toBe('4,356');
    expect(text(el, 'event-workspace-pacing-forecast-predicted-description')).toBe('High 4,792 · Low 3,920');
    expect(text(el, 'event-workspace-pacing-verdict')).toContain('Needs action:');
    expect(text(el, 'event-workspace-pacing-verdict')).toContain('Projected to finish about 3,644 short of the 8,000 goal');
    expect(text(el, 'event-workspace-pacing-last-edition-note')).toContain('Earlier editions are not linked');
  });

  it('adds the basis line, and only the basis line, when the last edition is linked', () => {
    const linked = render(pacing({ lastEditionSameDaysOut: 12, lastEditionReason: null }));
    const unlinked = render(pacing());

    expect(text(linked, 'event-workspace-pacing-forecast-basis')).toBe("Based on last edition's pace at the same days out.");
    expect(text(linked, 'event-workspace-pacing-forecast-predicted-value')).toBe(text(unlinked, 'event-workspace-pacing-forecast-predicted-value'));
    expect(text(unlinked, 'event-workspace-pacing-forecast-basis')).toBeUndefined();
  });

  it('shows no predicted figure, and the same no-forecast verdict, when Health Metrics has no forecast', () => {
    const el = render(pacing({ forecast: forecastEvent({ forecastAvg: null, forecastLow: null, forecastHigh: null }) }));

    expect(text(el, 'event-workspace-pacing-forecast-predicted-value')).toBe('—');
    expect(text(el, 'event-workspace-pacing-verdict')).toContain('There is no forecast for this event yet.');
  });

  it('hides the goal and the bar when no goal is set', () => {
    const el = render(pacing({ goal: null }));

    expect(el.querySelector('[data-testid="event-workspace-pacing-goal"]')).toBeNull();
    expect(el.querySelector('[data-testid="event-workspace-pacing-bar"]')).toBeNull();
  });

  it('says editions are not linked, and invents no comparison, without a last edition', () => {
    const el = render(pacing());

    expect(el.querySelector('[data-testid="event-workspace-pacing-comparison"]')).toBeNull();
    expect(text(el, 'event-workspace-pacing-last-edition-note')).toContain('not linked');
  });

  it('gives a plain ahead or behind line when the last edition is known', () => {
    expect(text(render(pacing({ lastEditionSameDaysOut: 12, lastEditionReason: null })), 'event-workspace-pacing-comparison')).toBe(
      '38 ahead of the last edition at this point'
    );
    expect(text(render(pacing({ lastEditionSameDaysOut: 80, lastEditionReason: null })), 'event-workspace-pacing-comparison')).toBe(
      '30 behind the last edition at this point'
    );
  });

  it('renders the empty state with its reason when the block has no data', () => {
    const el = render({ data: null, reason: 'source-unavailable' });

    expect(el.querySelector('[data-testid="event-workspace-pacing-empty"]')?.getAttribute('data-reason')).toBe('source-unavailable');
    expect(el.querySelector('[data-testid="event-workspace-pacing-registered"]')).toBeNull();
  });
});
