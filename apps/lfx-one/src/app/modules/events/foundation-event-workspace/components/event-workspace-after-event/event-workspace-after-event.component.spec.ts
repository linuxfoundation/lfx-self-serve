// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { EventWorkspaceAfterEventComponent } from './event-workspace-after-event.component';

import type { EventWorkspaceAfterEvent, EventWorkspaceBlock } from '@lfx-one/shared/interfaces';

function render(block: EventWorkspaceBlock<EventWorkspaceAfterEvent>): HTMLElement {
  const fixture = TestBed.createComponent(EventWorkspaceAfterEventComponent);
  fixture.componentRef.setInput('block', block);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const filled = (overrides: Partial<EventWorkspaceAfterEvent> = {}): EventWorkspaceBlock<EventWorkspaceAfterEvent> => ({
  data: {
    registered: 4369,
    goal: 5000,
    lastEditionRegistered: null,
    checkedIn: null,
    checkedInReason: 'not-available-in-data-layer',
    sponsorshipUsd: 3610730,
    sponsorshipReason: null,
    sponsorshipCount: 123,
    ...overrides,
  },
  reason: null,
});
const text = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();

describe('EventWorkspaceAfterEventComponent', () => {
  it('shows registered and sponsorship, and says why checked in is missing', () => {
    const el = render(filled());

    expect(text(el, 'event-workspace-after-event-registered')).toBe('4,369');
    expect(text(el, 'event-workspace-after-event-sponsorship')).toBe('$3,610,730');
    expect(text(el, 'event-workspace-after-event-sponsorship-count')).toBe('123 sold');
    expect(text(el, 'event-workspace-after-event-checked-in-empty')).toContain('not available per event');
    expect(el.querySelector('[data-testid="event-workspace-after-event-checked-in"]')).toBeNull();
  });

  it('shows the registration goal with the percent reached', () => {
    expect(text(render(filled()), 'event-workspace-after-event-goal')).toBe('of 5,000 goal, 87%');
  });

  it('does not cap the percent when the goal was beaten, and hides the line with no goal', () => {
    expect(text(render(filled({ registered: 6000 })), 'event-workspace-after-event-goal')).toBe('of 5,000 goal, 120%');
    expect(text(render(filled({ goal: null })), 'event-workspace-after-event-goal')).toBeUndefined();
  });

  it('compares registered with the last edition only when editions are linked', () => {
    expect(text(render(filled({ lastEditionRegistered: 4000 })), 'event-workspace-after-event-registered-comparison')).toBe(
      '369 more than the last edition (4,000)'
    );
    expect(text(render(filled({ lastEditionRegistered: 4800 })), 'event-workspace-after-event-registered-comparison')).toBe(
      '431 fewer than the last edition (4,800)'
    );
    expect(text(render(filled({ lastEditionRegistered: 4369 })), 'event-workspace-after-event-registered-comparison')).toBe('Level with the last edition');
    expect(text(render(filled({ lastEditionRegistered: null })), 'event-workspace-after-event-registered-comparison')).toBeUndefined();
  });

  it('shows checked in once the data layer has it', () => {
    expect(text(render(filled({ checkedIn: 3333, checkedInReason: null })), 'event-workspace-after-event-checked-in')).toBe('3,333');
  });

  it('shows sponsorship as not measured when it is null', () => {
    const el = render(filled({ sponsorshipUsd: null, sponsorshipReason: 'not-measured', sponsorshipCount: null }));

    expect(text(el, 'event-workspace-after-event-sponsorship-empty')).toBe('Not measured.');
  });

  it('says sponsorship is unavailable when its read failed', () => {
    const el = render(filled({ sponsorshipUsd: null, sponsorshipReason: 'source-unavailable', sponsorshipCount: null }));

    expect(text(el, 'event-workspace-after-event-sponsorship-empty')).toContain('unavailable right now');
  });

  it('renders the empty state with its reason when the block has no data', () => {
    const el = render({ data: null, reason: 'not-applicable' });

    expect(el.querySelector('[data-testid="event-workspace-after-event-empty"]')?.getAttribute('data-reason')).toBe('not-applicable');
  });
});
