// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { makeStateKey, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EventsService } from '@app/shared/services/events.service';
import { EMPTY_EVENTS_RESPONSE } from '@lfx-one/shared/constants';
import { EventsResponse } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@app/shared/services/project-context.service';
import { MessageService } from 'primeng/api';
import { of, Subject } from 'rxjs';
import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';

import { EventsListComponent } from './events-list.component';

/** The list reads through effects and a zero-delay debounce, so a read lands a tick after the inputs change. */
async function settle(fixture: ReturnType<typeof TestBed.createComponent<EventsListComponent>>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 20));
  fixture.detectChanges();
}

async function setup(): Promise<{ getEvents: ReturnType<typeof vi.fn>; fixture: ReturnType<typeof TestBed.createComponent<EventsListComponent>> }> {
  const getEvents = vi.fn().mockReturnValue(of(EMPTY_EVENTS_RESPONSE));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      MessageService,
      { provide: EventsService, useValue: { getEvents } },
      { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
      { provide: ProjectContextService, useValue: { selectedFoundation: signal({ slug: 'agentic-ai-foundation' }) } },
      { provide: PersonaService, useValue: { canViewExecutiveDashboards: () => false } },
    ],
  });
  const fixture = TestBed.createComponent(EventsListComponent);
  await settle(fixture);
  return { getEvents, fixture };
}

describe('EventsListComponent Type filter', () => {
  it('reads every type until one is chosen', async () => {
    const { getEvents } = await setup();

    expect(getEvents.mock.calls.length).toBeGreaterThan(0);
    for (const [params] of getEvents.mock.calls) expect(params.category).toBeUndefined();
  });

  it('asks for the chosen type on every tab', async () => {
    const { getEvents, fixture } = await setup();
    getEvents.mockClear();

    fixture.componentRef.setInput('category', 'Conference');
    await settle(fixture);

    const calls = getEvents.mock.calls.map(([params]) => params);
    expect(calls.length).toBe(3);
    expect(calls.every((params) => params.category === 'Conference')).toBe(true);
    expect(calls.map((params) => params.isPast).sort()).toEqual([false, false, true]);
  });

  it('goes back to every type when the filter is cleared', async () => {
    const { getEvents, fixture } = await setup();
    fixture.componentRef.setInput('category', 'Project Event');
    await settle(fixture);
    getEvents.mockClear();

    fixture.componentRef.setInput('category', null);
    await settle(fixture);

    expect(getEvents.mock.calls.length).toBe(3);
    for (const [params] of getEvents.mock.calls) expect(params.category).toBeUndefined();
  });
});

describe('EventsListComponent workspace availability', () => {
  it('names the selected foundation on every read, so the server can mark which rows have a workspace', async () => {
    const { getEvents } = await setup();

    expect(getEvents.mock.calls.length).toBe(3);
    for (const [params] of getEvents.mock.calls) expect(params.foundationSlug).toBe('agentic-ai-foundation');
  });
});

describe('EventsListComponent counts across hydration', () => {
  const page = (total: number) => ({ ...EMPTY_EVENTS_RESPONSE, total });

  function configure(getEvents: ReturnType<typeof vi.fn>): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        MessageService,
        { provide: EventsService, useValue: { getEvents } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: ProjectContextService, useValue: { selectedFoundation: signal({ slug: 'cncf' }) } },
        { provide: PersonaService, useValue: { canViewExecutiveDashboards: () => false } },
      ],
    });
  }

  it('starts from the counts the server rendered, so the cards never fall back to a dash while the client refetches', () => {
    // The client's own reads are still in flight when hydration finishes.
    configure(vi.fn().mockReturnValue(new Subject()));
    const transferState = TestBed.inject(TransferState);
    transferState.set(makeStateKey<EventsResponse>('foundation-events-upcoming'), page(3));
    transferState.set(makeStateKey<EventsResponse>('foundation-events-registrationOpen'), page(3));
    transferState.set(makeStateKey<EventsResponse>('foundation-events-past'), page(276));

    const list = TestBed.createComponent(EventsListComponent).componentInstance;

    expect(list.tabCounts()).toEqual({ upcoming: 3, registrationOpen: 3, past: 276 });
    expect(list.countLoading()).toEqual({ upcoming: false, registrationOpen: false, past: false });
  });

  it('shows a dash until the first count lands when the server rendered nothing', async () => {
    const reads = new Subject<typeof EMPTY_EVENTS_RESPONSE>();
    configure(vi.fn().mockReturnValue(reads));
    const fixture = TestBed.createComponent(EventsListComponent);
    await settle(fixture);

    expect(fixture.componentInstance.countLoading().past).toBe(true);

    reads.next(page(276));
    reads.complete();
    await settle(fixture);

    expect(fixture.componentInstance.countLoading().past).toBe(false);
    expect(fixture.componentInstance.tabCounts().past).toBe(276);
  });

  it('keeps the last count on screen while a changed filter is refetching', async () => {
    const first = of(page(276));
    const second = new Subject<typeof EMPTY_EVENTS_RESPONSE>();
    const getEvents = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(first).mockReturnValueOnce(first).mockReturnValue(second);
    configure(getEvents);
    const fixture = TestBed.createComponent(EventsListComponent);
    await settle(fixture);

    fixture.componentRef.setInput('searchQuery', 'kubecon');
    await settle(fixture);

    const list = fixture.componentInstance;
    expect(list.pastEventsLoading()).toBe(true);
    expect(list.countLoading().past).toBe(false);
    expect(list.tabCounts().past).toBe(276);
  });
});
