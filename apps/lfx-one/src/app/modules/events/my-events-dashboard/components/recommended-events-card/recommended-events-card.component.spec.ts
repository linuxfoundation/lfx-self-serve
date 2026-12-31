// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { LensService } from '@services/lens.service';
import { EventsService } from '@app/shared/services/events.service';
import type { MyEvent, MyEventsResponse } from '@lfx-one/shared/interfaces';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { RecommendedEventsCardComponent } from './recommended-events-card.component';

function event(overrides: Partial<MyEvent>): MyEvent {
  return {
    id: 'e1',
    name: 'Synthetic Summit',
    url: 'https://events.example.org/synthetic-summit',
    registrationUrl: null,
    foundation: 'Example Foundation',
    startDate: '2027-03-01T00:00:00.000Z',
    date: 'Mar 1, 2027',
    location: 'Test City',
    role: '',
    status: 'Not Registered',
    isRegistered: false,
    travelFundEnd: null,
    ...overrides,
  };
}

async function render(result: MyEventsResponse | Error, lenses: string[] = ['foundation']) {
  const getRecommendedEvents = vi.fn(() => (result instanceof Error ? throwError(() => result) : of(result)));
  await TestBed.configureTestingModule({
    imports: [RecommendedEventsCardComponent],
    providers: [
      provideNoopAnimations(),
      provideRouter([]),
      { provide: EventsService, useValue: { getRecommendedEvents } },
      { provide: LensService, useValue: { availableLenses: signal(lenses.map((id) => ({ id }))) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(RecommendedEventsCardComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, root: fixture.nativeElement as HTMLElement, router: TestBed.inject(Router) };
}

const response = (data: MyEvent[]): MyEventsResponse => ({ data, total: data.length, offset: 0, pageSize: 3 });

describe('RecommendedEventsCardComponent (#6536)', () => {
  it('names each action from the resolved registration mode', async () => {
    const { root } = await render(
      response([
        event({ id: 'native', registration: { mode: 'native', url: '/events/a/register' } }),
        event({ id: 'cvent', registration: { mode: 'cvent', url: 'https://cvent.me/x' } }),
        event({ id: 'other', registration: { mode: 'other', url: 'https://lu.ma/e' } }),
      ])
    );

    const button = (id: string) => root.querySelector(`[data-testid="recommended-event-action-${id}"] button`)!;
    for (const id of ['native', 'cvent']) {
      expect(button(id).textContent?.trim()).toBe('Register');
    }
    expect(button('native').querySelector('.fa-ticket')).not.toBeNull();
    expect(button('native').getAttribute('aria-label')).toBeNull();
    expect(button('cvent').querySelector('.fa-arrow-up-right-from-square')).not.toBeNull();
    expect(button('cvent').getAttribute('aria-label')).toBe('Register (opens in a new tab)');
    expect(button('other').textContent?.trim()).toBe('View event');
    expect(root.textContent).not.toContain('Cvent');
  });

  it('offers View event only for other mode and opens the resolved registration URL', async () => {
    const { root } = await render(
      response([
        event({ id: 'other', url: 'https://events.example.org/own-page', registration: { mode: 'other', url: 'https://lu.ma/e' } }),
        event({ id: 'none', url: 'https://events.example.org/none', registration: { mode: 'none', url: null } }),
      ])
    );
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    (root.querySelector('[data-testid="recommended-event-action-other"] button, button[data-testid="recommended-event-action-other"]') as HTMLElement).click();

    expect(open).toHaveBeenCalledWith('https://lu.ma/e', '_blank', 'noopener,noreferrer');
    expect(root.querySelector('[data-testid="recommended-event-none"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="recommended-event-action-none"]')).toBeNull();
  });

  it('treats a legacy registration URL without a resolved mode as an external Register', async () => {
    const { root } = await render(response([event({ id: 'legacy', registrationUrl: 'https://register.example.org/x' })]));
    const button = root.querySelector('[data-testid="recommended-event-action-legacy"] button') as HTMLElement;
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    button.click();

    expect(button.textContent?.trim()).toBe('Register');
    expect(button.getAttribute('aria-label')).toBe('Register (opens in a new tab)');
    expect(open).toHaveBeenCalledWith('https://register.example.org/x', '_blank', 'noopener,noreferrer');
  });

  it('shows no action when the server resolved nothing', async () => {
    const { root } = await render(response([event({ id: 'unresolved' })]));

    expect(root.querySelector('[data-testid="recommended-event-unresolved"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="recommended-event-action-unresolved"]')).toBeNull();
  });

  it('navigates in-app for a native event', async () => {
    const { root, router } = await render(response([event({ id: 'native', registration: { mode: 'native', url: '/events/a/register' } })]));
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    (
      root.querySelector('[data-testid="recommended-event-action-native"] button, button[data-testid="recommended-event-action-native"]') as HTMLElement
    ).click();

    expect(navigate).toHaveBeenCalledWith('/events/a/register');
  });

  it('shows the Discover events link and the empty message when nothing is recommended', async () => {
    const { root } = await render(response([]));

    expect(root.querySelector('[data-testid="recommended-events-discover"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="recommended-events-empty"]')).not.toBeNull();
  });

  it('links Discover events to the Foundation lens Events page when the user can open that lens', async () => {
    const { root } = await render(response([]), ['me', 'foundation']);
    const link = root.querySelector('[data-testid="recommended-events-discover"]') as HTMLElement;

    expect(link.getAttribute('href') ?? link.querySelector('a')?.getAttribute('href')).toBe('/foundation/events');
  });

  it('links Discover events to the public events site, in a new tab, when the user cannot open the Foundation lens', async () => {
    const { root } = await render(response([]), ['me']);
    const el = root.querySelector('[data-testid="recommended-events-discover"]') as HTMLElement;
    const anchor = (el.tagName === 'A' ? el : el.querySelector('a')) as HTMLAnchorElement;

    expect(anchor.getAttribute('href')).toBe('https://events.linuxfoundation.org/');
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(anchor.getAttribute('rel')).toContain('noopener');
  });

  it('says recommendations are unavailable, not that there are none, when the read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { root } = await render(new Error('boom'));

    expect(root.querySelector('[data-testid="recommended-events-unavailable"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="recommended-events-empty"]')).toBeNull();
    expect(root.querySelector('[data-testid="recommended-events-discover"]')).not.toBeNull();
  });
});
