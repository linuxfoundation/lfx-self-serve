// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EventsService } from '@app/shared/services/events.service';
import { EMPTY_EVENTS_RESPONSE } from '@lfx-one/shared/constants';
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

describe('EventsListComponent stat counts across a refetch', () => {
  const page = (total: number) => ({ ...EMPTY_EVENTS_RESPONSE, total });

  it('keeps the stat loading flags up while the replacement request is in flight', async () => {
    const foundation = signal<{ slug: string } | null>(null);
    const pending: { isPast: boolean; subject: Subject<typeof EMPTY_EVENTS_RESPONSE> }[] = [];
    const getEvents = vi.fn().mockImplementation((params: { isPast: boolean }) => {
      const subject = new Subject<typeof EMPTY_EVENTS_RESPONSE>();
      pending.push({ isPast: params.isPast, subject });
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
    // State only: the template is not under test here.
    TestBed.overrideComponent(EventsListComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(EventsListComponent);
    await settle(fixture);
    const list = fixture.componentInstance;
    pending.splice(0);

    // The foundation resolves after hydration: every stream refetches while the first requests are still open.
    foundation.set({ slug: 'cncf' });
    await settle(fixture);
    const live = pending.splice(0);

    expect(list.pastEventsLoading()).toBe(true);

    for (const { isPast, subject } of live) {
      subject.next(page(isPast ? 276 : 3));
      subject.complete();
    }
    await settle(fixture);

    expect(list.pastEventsLoading()).toBe(false);
    expect(list.countLoading().past).toBe(false);
    expect(list.tabCounts().past).toBe(276);
    expect(list.tabCounts().upcoming + list.tabCounts().past).toBe(279);
  });
});
