// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { EventWorkspaceSponsorshipComponent } from './event-workspace-sponsorship.component';

import type { EventWorkspaceBlock, EventWorkspaceSponsorship } from '@lfx-one/shared/interfaces';

function render(block: EventWorkspaceBlock<EventWorkspaceSponsorship>): HTMLElement {
  const fixture = TestBed.createComponent(EventWorkspaceSponsorshipComponent);
  fixture.componentRef.setInput('block', block);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const filled = (overrides: Partial<EventWorkspaceSponsorship> = {}): EventWorkspaceBlock<EventWorkspaceSponsorship> => ({
  data: { bookedUsd: 756210, count: 14, goalUsd: 3500000, lastEditionBookedUsd: null, lastEditionCount: null, ...overrides },
  reason: null,
});
const text = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();

describe('EventWorkspaceSponsorshipComponent', () => {
  it('shows what is booked, how many were sold and progress to the goal', () => {
    const el = render(filled());

    expect(text(el, 'event-workspace-sponsorship-booked')).toBe('$756,210');
    expect(text(el, 'event-workspace-sponsorship-count')).toBe('across 14 sold');
    expect(text(el, 'event-workspace-sponsorship-goal')).toBe('22% of the $3,500,000 goal');
  });

  it('reads a beaten goal as over 100% while the bar stops at full', () => {
    const el = render(filled({ bookedUsd: 4200000 }));

    expect(text(el, 'event-workspace-sponsorship-goal')).toBe('120% of the $3,500,000 goal');
    expect(el.querySelector('[data-testid="event-workspace-sponsorship-bar"] div')?.getAttribute('style')).toContain('width: 100%');
  });

  it('omits the count, the bar and the last edition when they are unknown', () => {
    const el = render(filled({ count: null, goalUsd: null }));

    expect(el.querySelector('[data-testid="event-workspace-sponsorship-count"]')).toBeNull();
    expect(el.querySelector('[data-testid="event-workspace-sponsorship-bar"]')).toBeNull();
    expect(el.querySelector('[data-testid="event-workspace-sponsorship-last-edition"]')).toBeNull();
  });

  it('shows the last edition only when the data layer links it', () => {
    expect(text(render(filled({ lastEditionBookedUsd: 3610730 })), 'event-workspace-sponsorship-last-edition')).toBe('Last edition finished at $3,610,730');
  });

  it('renders the empty state with its reason when the block has no data', () => {
    const el = render({ data: null, reason: 'not-measured' });

    expect(el.querySelector('[data-testid="event-workspace-sponsorship-empty"]')?.getAttribute('data-reason')).toBe('not-measured');
  });
});
