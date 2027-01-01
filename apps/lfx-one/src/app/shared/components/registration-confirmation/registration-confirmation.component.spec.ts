// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { RegistrationConfirmationComponent } from './registration-confirmation.component';

function render(inputs: Record<string, unknown>): HTMLElement {
  const fixture = TestBed.createComponent(RegistrationConfirmationComponent);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return fixture.nativeElement.querySelector('[data-testid="registration-confirmation"]');
}

const text = (host: HTMLElement, part: string) => host.querySelector(`[data-testid="registration-confirmation-${part}"]`)?.textContent?.trim();

describe('RegistrationConfirmationComponent', () => {
  it('shows the event, its dates in the event time zone, the ticket and where the confirmation went', () => {
    const host = render({
      eventName: 'Test Summit',
      start: '2027-02-02T23:00:00.000Z',
      end: '2027-02-03T03:00:00.000Z',
      timezone: 'America/New_York',
      ticketName: 'In person',
      email: 'ada@example.com',
    });

    expect(host.querySelector('h2')?.textContent?.trim()).toBe("You're registered");
    expect(text(host, 'event')).toBe('Test Summit');
    expect(text(host, 'dates')).toBe('Tuesday, February 2, 2027 · 6:00 PM - 10:00 PM EST');
    expect(text(host, 'ticket')).toBe('In person');
    expect(text(host, 'email')).toBe('Confirmation sent to ada@example.com');
    // The read has no registration date, so there is no line for one.
    expect(host.textContent).not.toContain('Registered on');
    expect(host.getAttribute('data-dd-privacy')).toBe('mask');
    expect(host.getAttribute('data-dd-action-name')).toBe('Registration confirmation');
  });

  it('shows one time, not a range, for an event whose end is only its start repeated', () => {
    const host = render({ start: '2027-03-01T09:00:00.000Z', end: '2027-03-01T09:00:00.000Z' });
    expect(text(host, 'dates')).toBe('Monday, March 1, 2027 · 9:00 AM UTC');
  });

  it('is only the heading when nothing else is known', () => {
    const host = render({ headingLevel: 1 });
    expect(host.querySelector('h1')?.textContent?.trim()).toBe("You're registered");
    expect(host.textContent?.trim()).toBe("You're registered");
  });
});
