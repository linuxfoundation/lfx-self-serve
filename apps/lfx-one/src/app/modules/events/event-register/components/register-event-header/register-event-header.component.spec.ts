// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { RegisterEventHeaderComponent } from './register-event-header.component';

const EVENT = {
  slug: 'summit',
  name: 'Test Summit',
  start: '2027-03-16T09:00:00Z',
  end: '2027-03-18T17:00:00Z',
  timezone: 'Europe/Amsterdam',
  city: 'Amsterdam',
  country: 'Netherlands',
  menu_color: '#003764',
};

function render(inputs: Record<string, unknown>): HTMLElement {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(RegisterEventHeaderComponent);
  for (const [name, value] of Object.entries({ slug: 'summit', ...inputs })) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return fixture.nativeElement;
}

const part = (host: HTMLElement, id: string) => host.querySelector<HTMLElement>(`[data-testid="event-register-${id}"]`);

describe('RegisterEventHeaderComponent', () => {
  it('shows the name with its year, dates, city and the event colour, with a link back to the event', () => {
    const host = render({ event: EVENT, publicPage: true });

    expect(part(host, 'event-name')?.textContent?.trim()).toBe('Test Summit 2027');
    expect(part(host, 'event-dates')?.textContent).toContain('March 16');
    expect(part(host, 'event-dates')?.textContent).toContain('2027');
    expect(part(host, 'event-city')?.textContent?.trim()).toBe('Amsterdam, Netherlands');
    expect(part(host, 'banner')?.style.getPropertyValue('--event-color')).toBe('#003764');
    expect(part(host, 'back-to-event')?.getAttribute('href')).toBe('/events/summit');
  });

  it('keeps the default colour when white would not read, and goes to the events list without a public page', () => {
    const host = render({ event: { ...EVENT, menu_color: '#ffee88' }, publicPage: false });

    expect(part(host, 'banner')?.style.getPropertyValue('--event-color')).toBe('');
    expect(part(host, 'back-to-event')?.getAttribute('href')).toBe('/events');
  });

  it('is a plain header without the event', () => {
    const host = render({ event: null });

    expect(part(host, 'event-name')?.textContent?.trim()).toBe('Register');
    expect(part(host, 'banner')).toBeNull();
  });
});
