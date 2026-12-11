// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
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

async function render(result: MyEventsResponse | Error) {
  const getRecommendedEvents = vi.fn(() => (result instanceof Error ? throwError(() => result) : of(result)));
  await TestBed.configureTestingModule({
    imports: [RecommendedEventsCardComponent],
    providers: [provideNoopAnimations(), provideRouter([]), { provide: EventsService, useValue: { getRecommendedEvents } }],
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

    const label = (id: string) => root.querySelector(`[data-testid="recommended-event-action-${id}"]`)?.textContent;
    expect(label('native')).toContain('Register in LFX');
    expect(label('cvent')).toContain('Register on Cvent');
    expect(label('other')).toContain('View event');
  });

  it('labels a legacy registration URL without a resolved mode as a plain Register', async () => {
    const { root } = await render(response([event({ id: 'legacy', registrationUrl: 'https://register.example.org/x' })]));

    expect(root.querySelector('[data-testid="recommended-event-action-legacy"]')?.textContent).toContain('Register');
    expect(root.querySelector('[data-testid="recommended-event-action-legacy"]')?.textContent).not.toContain('Cvent');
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

  it('says recommendations are unavailable, not that there are none, when the read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { root } = await render(new Error('boom'));

    expect(root.querySelector('[data-testid="recommended-events-unavailable"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="recommended-events-empty"]')).toBeNull();
    expect(root.querySelector('[data-testid="recommended-events-discover"]')).not.toBeNull();
  });
});
