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
    checkedIn: null,
    checkedInReason: 'not-available-in-data-layer',
    sponsorshipUsd: 3610730,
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

  it('shows checked in once the data layer has it', () => {
    expect(text(render(filled({ checkedIn: 3333, checkedInReason: null })), 'event-workspace-after-event-checked-in')).toBe('3,333');
  });

  it('shows sponsorship as not measured when it is null', () => {
    const el = render(filled({ sponsorshipUsd: null, sponsorshipCount: null }));

    expect(text(el, 'event-workspace-after-event-sponsorship-empty')).toBe('Not measured.');
  });

  it('renders the empty state with its reason when the block has no data', () => {
    const el = render({ data: null, reason: 'not-applicable' });

    expect(el.querySelector('[data-testid="event-workspace-after-event-empty"]')?.getAttribute('data-reason')).toBe('not-applicable');
  });
});
