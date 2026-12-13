// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EventsService } from '@app/shared/services/events.service';
import type { GetMyEventsParams, MyEventsResponse } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { EventsListComponent } from './events-list.component';

async function render({ synchronousError = false, upcomingResponse }: { synchronousError?: boolean; upcomingResponse?: MyEventsResponse } = {}) {
  const registeredStats = new Subject<MyEventsResponse>();
  const messages = { add: vi.fn() };
  const eventsService = {
    getMyEvents: vi.fn((params: GetMyEventsParams) => {
      if (params.pageSize === 1 && params.registeredOnly) {
        return synchronousError ? throwError(() => new Error('Count unavailable')) : registeredStats;
      }
      if (!params.isPast && upcomingResponse) {
        return of(upcomingResponse);
      }
      return of({ data: [], total: 0, offset: 0, pageSize: params.pageSize ?? 10 });
    }),
  };
  await TestBed.configureTestingModule({
    imports: [EventsListComponent],
    providers: [provideNoopAnimations(), { provide: EventsService, useValue: eventsService }, { provide: MessageService, useValue: messages }],
  }).compileComponents();
  const fixture = TestBed.createComponent(EventsListComponent);
  fixture.componentRef.setInput('activeTab', 'upcoming');
  await fixture.whenStable();
  const upcomingCalls = () => eventsService.getMyEvents.mock.calls.map(([params]) => params).filter((params) => !params.isPast && params.pageSize !== 1);
  return { fixture, registeredStats, messages, upcomingCalls, eventsService };
}

describe('EventsListComponent upcoming list (#6536)', () => {
  it('waits for the registered count, then lists registrations only', async () => {
    const { fixture, registeredStats, upcomingCalls } = await render();
    expect(upcomingCalls()).toHaveLength(0);

    registeredStats.next({ data: [], total: 2, offset: 0, pageSize: 1 });
    registeredStats.complete();
    await fixture.whenStable();

    await vi.waitFor(() => expect(upcomingCalls()).toHaveLength(1));
    expect(upcomingCalls()[0].registeredOnly).toBe(true);
  });

  it('never offers an All Events view or asks for discovery rows', async () => {
    const { fixture, eventsService } = await render({ synchronousError: true });
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="events-upcoming-view-pills"]')).toBeNull();
    const upcoming = eventsService.getMyEvents.mock.calls.map(([params]) => params).filter((params) => !params.isPast);
    expect(upcoming.length).toBeGreaterThan(0);
    expect(upcoming.every((params) => params.registeredOnly === true)).toBe(true);
  });

  it('still lists registrations and reports the failure when the count read fails', async () => {
    const { fixture, upcomingCalls, messages } = await render({ synchronousError: true });
    await fixture.whenStable();

    await vi.waitFor(() => expect(upcomingCalls()).toHaveLength(1));
    expect(upcomingCalls()[0].registeredOnly).toBe(true);
    expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it('shows the registrations empty state, not a discovery prompt, when nothing is registered', async () => {
    const { fixture, registeredStats } = await render({ upcomingResponse: { data: [], total: 0, offset: 0, pageSize: 10 } });
    registeredStats.next({ data: [], total: 0, offset: 0, pageSize: 1 });
    registeredStats.complete();
    await fixture.whenStable();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('No upcoming registrations');
    });
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('All Events');
  });
});
