// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FeatureFlagService } from '@services/feature-flag.service';
import { PersonaService } from '@services/persona.service';
import { describe, expect, it } from 'vitest';

import { EventsTableComponent } from './events-table.component';

import type { EventsResponse, FoundationEvent } from '@lfx-one/shared/interfaces';

const event = (id: string): FoundationEvent => ({
  id,
  name: `Event ${id}`,
  category: null,
  url: 'https://example.org',
  registrationUrl: null,
  date: 'Apr 28, 2027',
  location: 'Somewhere',
  status: 'Active',
  isPast: false,
  attendees: null,
});

function render(options: { flag: boolean; canView: boolean; ids: string[] }): HTMLElement {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(options.flag) } },
      { provide: PersonaService, useValue: { canViewExecutiveDashboards: () => options.canView } },
    ],
  });
  const fixture = TestBed.createComponent(EventsTableComponent);
  const response: EventsResponse = { data: options.ids.map(event), total: options.ids.length, offset: 0, pageSize: 10 };
  fixture.componentRef.setInput('eventsResponse', response);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const link = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="event-workspace-link-${id}"]`);

describe('EventsTableComponent workspace link', () => {
  it('links warehouse events to their workspace', () => {
    const el = render({ flag: true, canView: true, ids: ['lfjF2pAJZ9AeKwPl9i'] });

    expect(link(el, 'lfjF2pAJZ9AeKwPl9i')?.getAttribute('href')).toContain('/foundation/events/lfjF2pAJZ9AeKwPl9i');
  });

  it('shows no link on gatewaze_* rows, so no click leads to an unavailable page', () => {
    const el = render({ flag: true, canView: true, ids: ['lfjF2pAJZ9AeKwPl9i', 'gatewaze_0b6f2c1e-1111-2222-3333-444455556666'] });

    expect(link(el, 'lfjF2pAJZ9AeKwPl9i')).not.toBeNull();
    expect(link(el, 'gatewaze_0b6f2c1e-1111-2222-3333-444455556666')).toBeNull();
  });

  it('shows no link while the flag is off', () => {
    expect(link(render({ flag: false, canView: true, ids: ['lfAbc'] }), 'lfAbc')).toBeNull();
  });

  it('shows no link to someone who cannot view executive dashboards', () => {
    expect(link(render({ flag: true, canView: false, ids: ['lfAbc'] }), 'lfAbc')).toBeNull();
  });
});
