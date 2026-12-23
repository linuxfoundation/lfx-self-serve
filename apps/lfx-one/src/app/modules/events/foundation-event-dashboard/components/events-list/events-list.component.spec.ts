// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { makeStateKey, PLATFORM_ID, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EventsService } from '@app/shared/services/events.service';
import { EMPTY_EVENTS_RESPONSE } from '@lfx-one/shared/constants';
import { EventsResponse } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@app/shared/services/project-context.service';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { Component, signal } from '@angular/core';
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

/** State only: the template is not under test, so skip the render (see .claude/rules/unit-test-cost.md). */
@Component({ selector: 'lfx-foundation-events-list-state', template: '' })
class StateOnlyEventsListComponent extends EventsListComponent {}

describe('EventsListComponent stat counts across a refetch', () => {
  type Page = typeof EMPTY_EVENTS_RESPONSE;
  const page = (total: number): Page => ({ ...EMPTY_EVENTS_RESPONSE, total });

  async function setupInFlight() {
    const foundation = signal<{ slug: string } | null>(null);
    const requests: { isPast: boolean; subject: Subject<Page> }[] = [];
    const getEvents = vi.fn().mockImplementation((params: { isPast: boolean }) => {
      const subject = new Subject<Page>();
      requests.push({ isPast: params.isPast, subject });
      return subject.asObservable();
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        MessageService,
        { provide: EventsService, useValue: { getEvents } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: ProjectContextService, useValue: { selectedFoundation: foundation } },
        { provide: PersonaService, useValue: { canViewExecutiveDashboards: () => false } },
      ],
    });
    const fixture = TestBed.createComponent(StateOnlyEventsListComponent);
    await settle(fixture);
    return { fixture, foundation, requests };
  }

  it('keeps every stat loading while the replacement request is in flight, then reveals the live counts', async () => {
    const { fixture, foundation, requests } = await setupInFlight();
    const list = fixture.componentInstance;

    // First reads are open (3 tabs) when the foundation resolves and every stream refetches.
    const first = requests.splice(0);
    expect(first.length).toBe(3);
    foundation.set({ slug: 'cncf' });
    await settle(fixture);
    const second = requests.splice(0);

    // The superseded requests' finalize ran on unsubscribe; it must not clear the flags the replacements raised.
    expect(second.length).toBe(3);
    expect(list.countLoading()).toEqual({ upcoming: true, registrationOpen: true, past: true });

    // A late emission from a superseded request is ignored.
    for (const { subject } of first) subject.next(page(1));
    await settle(fixture);
    expect(list.countLoading()).toEqual({ upcoming: true, registrationOpen: true, past: true });
    expect(list.tabCounts()).toEqual({ upcoming: 0, registrationOpen: 0, past: 0 });

    for (const { isPast, subject } of second) {
      subject.next(page(isPast ? 276 : 3));
      subject.complete();
    }
    await settle(fixture);

    expect(list.countLoading()).toEqual({ upcoming: false, registrationOpen: false, past: false });
    expect(list.tabCounts()).toEqual({ upcoming: 3, registrationOpen: 3, past: 276 });
  });
});

describe('EventsListComponent counts across hydration', () => {
  const page = (total: number): EventsResponse => ({ ...EMPTY_EVENTS_RESPONSE, total });
  const keyFor = (tab: string) => makeStateKey<EventsResponse>(`foundation-events-${tab}`);

  function configure(getEvents: ReturnType<typeof vi.fn>, platform: 'browser' | 'server' = 'browser'): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: platform },
        provideRouter([]),
        MessageService,
        { provide: EventsService, useValue: { getEvents } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: ProjectContextService, useValue: { selectedFoundation: signal({ slug: 'cncf' }) } },
        { provide: PersonaService, useValue: { canViewExecutiveDashboards: () => false } },
      ],
    });
  }

  it('shows the server counts straight away and keeps them while the client refetch is in flight', async () => {
    configure(vi.fn().mockReturnValue(new Subject<EventsResponse>()));
    const transferState = TestBed.inject(TransferState);
    transferState.set(keyFor('upcoming'), page(3));
    transferState.set(keyFor('registrationOpen'), page(3));
    transferState.set(keyFor('past'), page(276));

    const fixture = TestBed.createComponent(StateOnlyEventsListComponent);
    expect(fixture.componentInstance.tabCounts()).toEqual({ upcoming: 3, registrationOpen: 3, past: 276 });
    expect(fixture.componentInstance.countLoading()).toEqual({ upcoming: false, registrationOpen: false, past: false });

    await settle(fixture);

    expect(fixture.componentInstance.tabCounts()).toEqual({ upcoming: 3, registrationOpen: 3, past: 276 });
    expect(fixture.componentInstance.countLoading()).toEqual({ upcoming: false, registrationOpen: false, past: false });
    expect(transferState.get(keyFor('past'), null)).toBeNull();
  });

  it('raises loading again when a filter changes before the first client response', async () => {
    configure(vi.fn().mockReturnValue(new Subject<EventsResponse>()));
    TestBed.inject(TransferState).set(keyFor('past'), page(276));

    const fixture = TestBed.createComponent(StateOnlyEventsListComponent);
    await settle(fixture);
    expect(fixture.componentInstance.countLoading().past).toBe(false);

    fixture.componentRef.setInput('searchQuery', 'kubecon');
    await settle(fixture);

    expect(fixture.componentInstance.countLoading().past).toBe(true);
  });

  it('keeps the seed when the foundation resolves during hydration', async () => {
    configure(vi.fn().mockReturnValue(new Subject<EventsResponse>()));
    TestBed.inject(TransferState).set(keyFor('past'), page(276));

    const fixture = TestBed.createComponent(StateOnlyEventsListComponent);
    await settle(fixture);
    fixture.componentRef.setInput('foundation', 'CNCF');
    await settle(fixture);

    expect(fixture.componentInstance.countLoading().past).toBe(false);
    expect(fixture.componentInstance.tabCounts().past).toBe(276);
  });

  it('raises loading on a refetch after the first response has replaced the seed', async () => {
    const reads = [of(page(276)), new Subject<EventsResponse>()];
    let calls = 0;
    configure(vi.fn().mockImplementation(() => reads[Math.min(calls++, 1)]));
    TestBed.inject(TransferState).set(keyFor('past'), page(276));

    const fixture = TestBed.createComponent(StateOnlyEventsListComponent);
    await settle(fixture);
    expect(fixture.componentInstance.countLoading().past).toBe(false);

    fixture.componentRef.setInput('searchQuery', 'kubecon');
    await settle(fixture);

    expect(fixture.componentInstance.pastEventsLoading()).toBe(true);
  });

  it('raises loading on a refetch after the first response failed', async () => {
    let calls = 0;
    configure(vi.fn().mockImplementation(() => (calls++ < 3 ? throwError(() => new Error('down')) : new Subject<EventsResponse>())));
    TestBed.inject(TransferState).set(keyFor('past'), page(276));

    const fixture = TestBed.createComponent(StateOnlyEventsListComponent);
    await settle(fixture);
    fixture.componentRef.setInput('searchQuery', 'kubecon');
    await settle(fixture);

    expect(fixture.componentInstance.pastEventsLoading()).toBe(true);
  });

  it('shows a dash until the first count lands when the server rendered nothing', async () => {
    const reads = new Subject<EventsResponse>();
    configure(vi.fn().mockReturnValue(reads));
    const fixture = TestBed.createComponent(StateOnlyEventsListComponent);
    await settle(fixture);
    expect(fixture.componentInstance.countLoading().past).toBe(true);

    reads.next(page(276));
    reads.complete();
    await settle(fixture);

    expect(fixture.componentInstance.countLoading().past).toBe(false);
  });

  it('hands the server-rendered counts to the browser under the keys the browser reads', async () => {
    configure(vi.fn().mockReturnValue(of(page(276))), 'server');
    await settle(TestBed.createComponent(StateOnlyEventsListComponent));

    for (const tab of ['upcoming', 'registrationOpen', 'past']) {
      expect(TestBed.inject(TransferState).get(keyFor(tab), null)?.total).toBe(276);
    }
  });

  it('writes nothing to the transfer state in the browser', async () => {
    configure(vi.fn().mockReturnValue(of(page(276))));
    await settle(TestBed.createComponent(StateOnlyEventsListComponent));

    expect(TestBed.inject(TransferState).get(keyFor('past'), null)).toBeNull();
  });
});
