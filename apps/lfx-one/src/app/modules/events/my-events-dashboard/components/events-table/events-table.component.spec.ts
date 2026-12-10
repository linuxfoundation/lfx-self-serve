// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { EventsService } from '@app/shared/services/events.service';
import type { MyEvent, MyEventsResponse } from '@lfx-one/shared/interfaces';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { EventsTableComponent } from './events-table.component';

function event(overrides: Partial<MyEvent>): MyEvent {
  return {
    id: 'e1',
    name: 'Test Summit',
    url: 'https://events.example.org/test-summit',
    registrationUrl: null,
    foundation: 'LF',
    startDate: '2027-03-01T00:00:00.000Z',
    date: 'Mar 1, 2027',
    location: 'Test City',
    role: 'Attendee',
    status: 'Registered',
    isRegistered: true,
    walletPassAvailable: true,
    travelFundEnd: null,
    ...overrides,
  };
}

async function render(events: MyEvent[], { past = false }: { past?: boolean } = {}) {
  const getMyPass = vi.fn(() => of({}));
  const open = vi.fn();
  await TestBed.configureTestingModule({
    imports: [EventsTableComponent],
    providers: [
      provideNoopAnimations(),
      provideRouter([]),
      MessageService,
      { provide: EventsService, useValue: { getMyPass } },
      { provide: UiDrawerService, useValue: { open } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(EventsTableComponent);
  const response: MyEventsResponse = { data: events, total: events.length, offset: 0, pageSize: 10 };
  fixture.componentRef.setInput('eventsResponse', response);
  fixture.componentRef.setInput('isPastEvents', past);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, getMyPass, open };
}

const passButton = (id: string) => document.body.querySelector(`[data-testid="event-pass-button-${id}"]`);

describe('EventsTableComponent "Your pass" action', () => {
  it('shows on a registered upcoming event the server marked available (flag on, slug in the rollout list)', async () => {
    await render([event({})]);
    expect(passButton('e1')).not.toBeNull();
  });

  it('is hidden for an event outside the rollout list, shown for one inside it, in the same list', async () => {
    await render([
      event({ id: 'in', walletPassAvailable: true }),
      event({ id: 'out', walletPassAvailable: false }),
      event({ id: 'unset', walletPassAvailable: undefined }),
    ]);
    expect(passButton('in')).not.toBeNull();
    expect(passButton('out')).toBeNull();
    expect(passButton('unset')).toBeNull();
  });

  it('opens the pass in a uikit drawer with the event slug and name', async () => {
    const { open } = await render([event({})]);
    (passButton('e1') as HTMLElement).querySelector('button')?.click();
    expect(open).toHaveBeenCalledOnce();
    expect(open.mock.calls[0][1]).toMatchObject({ data: { slug: 'test-summit', eventName: 'Test Summit' } });
  });

  it('is hidden for an unregistered event, an event without a slug, and past events', async () => {
    await render([event({ id: 'u1', isRegistered: false, status: 'Not Registered' }), event({ id: 'n1', url: '' })]);
    expect(passButton('u1')).toBeNull();
    expect(passButton('n1')).toBeNull();
    TestBed.resetTestingModule();
    await render([event({})], { past: true });
    expect(passButton('e1')).toBeNull();
  });
});

describe('EventsTableComponent register action label (#6536)', () => {
  const registerButton = (id: string) => document.body.querySelector(`[data-testid="event-register-button-${id}"]`);
  const unregistered = { isRegistered: false, status: 'Not Registered', walletPassAvailable: false };

  it('names the action from the resolved mode, not from the UI', async () => {
    await render([
      event({ ...unregistered, id: 'native', registration: { mode: 'native', url: '/events/a/register' } }),
      event({ ...unregistered, id: 'cvent', registration: { mode: 'cvent', url: 'https://cvent.me/x' } }),
      event({ ...unregistered, id: 'other', registration: { mode: 'other', url: 'https://lu.ma/e' } }),
    ]);

    expect(registerButton('native')?.textContent).toContain('Register in LFX');
    expect(registerButton('cvent')?.textContent).toContain('Register on Cvent');
    expect(registerButton('other')?.textContent).toContain('View event');
  });

  it('shows no action when the server resolved nothing, or for a registered row', async () => {
    await render([
      event({ ...unregistered, id: 'unresolved', registrationUrl: null }),
      event({ id: 'registered', registration: { mode: 'cvent', url: 'https://cvent.me/x' } }),
    ]);

    expect(registerButton('unresolved')).toBeNull();
    expect(registerButton('registered')).toBeNull();
  });
});
