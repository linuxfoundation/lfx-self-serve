// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { EventsService } from '@app/shared/services/events.service';
import type { MyEvent, MyEventsResponse } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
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
    travelFundEnd: null,
    ...overrides,
  };
}

async function render(events: MyEvent[], { flag = true, past = false }: { flag?: boolean; past?: boolean } = {}) {
  const getMyPass = vi.fn(() => of({}));
  await TestBed.configureTestingModule({
    imports: [EventsTableComponent],
    providers: [
      provideNoopAnimations(),
      provideRouter([]),
      MessageService,
      { provide: EventsService, useValue: { getMyPass } },
      { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(flag).asReadonly() } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(EventsTableComponent);
  const response: MyEventsResponse = { data: events, total: events.length, offset: 0, pageSize: 10 };
  fixture.componentRef.setInput('eventsResponse', response);
  fixture.componentRef.setInput('isPastEvents', past);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, getMyPass };
}

const passButton = (id: string) => document.body.querySelector(`[data-testid="event-pass-button-${id}"]`);

describe('EventsTableComponent "Your pass" action', () => {
  it('shows on a registered upcoming event when the flag is on', async () => {
    await render([event({})]);
    expect(passButton('e1')).not.toBeNull();
  });

  it('is hidden when the flag is off, and the drawer is not rendered', async () => {
    await render([event({})], { flag: false });
    expect(passButton('e1')).toBeNull();
    expect(document.body.querySelector('lfx-wallet-pass-drawer')).toBeNull();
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
