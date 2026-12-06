// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { EventWorkspacePacingComponent } from './event-workspace-pacing.component';

import type { EventWorkspaceBlock, EventWorkspacePacing } from '@lfx-one/shared/interfaces';

function pacing(overrides: Partial<EventWorkspacePacing> = {}): EventWorkspaceBlock<EventWorkspacePacing> {
  return {
    data: {
      registered: 50,
      goal: 200,
      forecastAvg: 4339,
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

  it('shows the forecast at close, with its basis, only when the last edition is linked', () => {
    const el = render(pacing({ lastEditionSameDaysOut: 12, lastEditionReason: null }));

    expect(text(el, 'event-workspace-pacing-forecast')).toContain('4,339');
    expect(text(el, 'event-workspace-pacing-forecast-basis')).toBe("Based on last edition's pace at the same days out.");
  });

  it('hides the forecast line and its basis, and keeps the editions-not-linked text, when editions are not linked', () => {
    const el = render(pacing());

    expect(text(el, 'event-workspace-pacing-forecast')).toBeUndefined();
    expect(text(el, 'event-workspace-pacing-forecast-basis')).toBeUndefined();
    expect(text(el, 'event-workspace-pacing-last-edition-note')).toContain('Earlier editions are not linked');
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
