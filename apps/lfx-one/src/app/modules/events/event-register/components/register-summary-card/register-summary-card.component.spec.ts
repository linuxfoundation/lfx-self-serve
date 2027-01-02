// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { RegisterSummaryCardComponent } from './register-summary-card.component';

describe('RegisterSummaryCardComponent', () => {
  it('shows the event, venue, ticket, code and total, and no tax line', () => {
    const fixture = TestBed.createComponent(RegisterSummaryCardComponent);
    const inputs = { eventName: 'Test Summit 2027', venue: 'Example Hall, Amsterdam', ticket: 'Attendee', code: 'EXAMPLE10', total: 'Free' };
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const part = (id: string) => host.querySelector(`[data-testid="event-register-summary-${id}"]`)?.textContent?.trim();

    expect([part('event'), part('venue'), part('ticket'), part('code'), part('total')]).toEqual([
      'Test Summit 2027',
      'Example Hall, Amsterdam',
      'Attendee',
      'EXAMPLE10',
      'Free',
    ]);
    expect(host.textContent).not.toContain('Tax');
  });

  it('is one total line on a phone until opened', () => {
    const fixture = TestBed.createComponent(RegisterSummaryCardComponent);
    fixture.componentRef.setInput('total', '$10.00');
    fixture.detectChanges();
    const toggle = fixture.nativeElement.querySelector('[data-testid="event-register-summary-toggle"]') as HTMLButtonElement;
    const details = fixture.nativeElement.querySelector('[data-testid="event-register-summary-details"]') as HTMLElement;

    expect(toggle.textContent).toContain('Total: $10.00');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(details.classList).toContain('hidden');

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(details.classList).not.toContain('hidden');
  });
});
