// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Location } from '@angular/common';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { EVENT_WORKSPACE_SIGN_IN_ATTEMPT_KEY, TRANSIENT_RETRY_DELAY_MS } from '@lfx-one/shared/constants';
import { EventsService } from '@services/events.service';
import { ProjectContextService } from '@services/project-context.service';
import { DialogService } from 'primeng/dynamicdialog';
import { defer, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EventWorkspacePageComponent } from './event-workspace-page.component';

import type { EventWorkspace } from '@lfx-one/shared/interfaces';

const empty = (reason: 'not-applicable' | 'not-available-in-data-layer' | 'not-yet-integrated') => ({ data: null, reason }) as const;

function upcoming(): EventWorkspace {
  return {
    event: {
      eventId: 'evt-27',
      eventName: 'Acme Con 2027',
      eventStartDate: '2027-04-28',
      eventEndDate: '2027-04-29',
      city: 'San Francisco',
      isVirtual: false,
      isPastEvent: false,
      daysOut: 144,
    },
    pacing: {
      data: {
        registered: 63,
        goal: 8000,
        forecast: {
          eventId: 'evt-2027',
          eventName: 'Acme Con 2027',
          eventStartDate: '2027-04-28',
          eventEndDate: '2027-04-30',
          forecastAvg: 4356,
          forecastLow: 3920,
          forecastHigh: 4792,
          registrationsNow: 63,
          priorYearSamePoint: null,
          goal: 8000,
          daysLeft: 144,
          isNewEvent: false,
          city: 'San Francisco',
          isVirtual: false,
        },
        lastEditionSameDaysOut: null,
        lastEditionReason: 'editions-not-linked',
        lastEditionFinal: null,
        lastEditionCheckedIn: null,
      },
      reason: null,
    },
    sponsorship: { data: { bookedUsd: 756210, count: 14, goalUsd: 3500000, lastEditionBookedUsd: null, lastEditionCount: null }, reason: null },
    unsponsoredCompanies: empty('not-available-in-data-layer'),
    shareKit: empty('not-yet-integrated'),
    speakers: empty('not-yet-integrated'),
    afterEvent: empty('not-applicable'),
    asOf: '2026-12-06T01:53:05.274Z',
  };
}

function past(): EventWorkspace {
  return {
    ...upcoming(),
    event: {
      eventId: 'evt-26',
      eventName: 'Acme Con 2026',
      eventStartDate: '2026-10-22',
      eventEndDate: '2026-10-24',
      city: 'San Jose',
      isVirtual: false,
      isPastEvent: true,
      daysOut: null,
    },
    pacing: empty('not-applicable'),
    afterEvent: {
      data: {
        registered: 4369,
        goal: 5000,
        lastEditionRegistered: 4800,
        checkedIn: null,
        checkedInReason: 'not-available-in-data-layer',
        sponsorshipReason: null,
        sponsorshipUsd: 3610730,
        sponsorshipCount: 123,
      },
      reason: null,
    },
  };
}

describe('EventWorkspacePageComponent', () => {
  let fixture: ComponentFixture<EventWorkspacePageComponent>;
  let getEventWorkspace: ReturnType<typeof vi.fn>;
  let getCompanyCodes: ReturnType<typeof vi.fn>;
  let el: HTMLElement;

  async function render(
    result: EventWorkspace | Error | HttpErrorResponse,
    foundation: { slug: string } | null = { slug: 'acme' },
    eventId = 'evt-27'
  ): Promise<void> {
    getEventWorkspace = vi.fn().mockReturnValue(result instanceof Error || result instanceof HttpErrorResponse ? throwError(() => result) : of(result));

    await TestBed.configureTestingModule({
      imports: [EventWorkspacePageComponent],
      providers: [
        provideRouter([]),
        { provide: EventsService, useValue: { getEventWorkspace, getCompanyCodes } },
        { provide: DialogService, useValue: {} },
        { provide: ProjectContextService, useValue: { selectedFoundation: signal(foundation) } },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParams: of({ project: 'stale-foundation', other: 'x' }),
            paramMap: of(new Map([['eventId', eventId]]) as unknown as import('@angular/router').ParamMap),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EventWorkspacePageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  }

  const has = (id: string) => el.querySelector(`[data-testid="${id}"]`) !== null;
  const text = (id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();

  const notFound = () => new HttpErrorResponse({ status: 404 });
  const notListed = () => new HttpErrorResponse({ status: 404, error: { code: 'EVENT_NOT_LISTED' } });

  beforeEach(() => {
    TestBed.resetTestingModule();
    getCompanyCodes = vi.fn().mockReturnValue(throwError(() => notFound()));
  });

  it('reads the workspace for the selected foundation and the routed event', async () => {
    await render(upcoming());

    expect(getEventWorkspace).toHaveBeenCalledWith('acme', 'evt-27');
  });

  it('sends the back link to the selected foundation, not the stale project in the route', async () => {
    await render(upcoming());

    const href = (el.querySelector('[data-testid="event-workspace-back"]') as HTMLAnchorElement).getAttribute('href');
    expect(href).toContain('project=acme');
    expect(href).not.toContain('stale-foundation');
  });

  it('shows the header, pacing and sponsorship of an upcoming event, and no after-event block', async () => {
    await render(upcoming());

    expect(text('event-workspace-name')).toBe('Acme Con 2027');
    expect(text('event-workspace-days-out')).toBe('144 days out');
    expect(text('event-workspace-pacing-registered')).toBe('63');
    expect(text('event-workspace-sponsorship-booked')).toBe('$756,210');
    expect(has('event-workspace-after-event')).toBe(false);
    expect(text('event-workspace-as-of')).toContain('Numbers as of');
  });

  it.each(['Asia/Kolkata', 'Pacific/Auckland', 'America/Los_Angeles'])('writes the event days as calendar dates in %s, never a day early', async (timeZone) => {
    const previous = process.env['TZ'];
    process.env['TZ'] = timeZone;
    try {
      await render(upcoming());

      expect(text('event-workspace-date')).toBe('Apr 28 – 29, 2027');
    } finally {
      if (previous === undefined) delete process.env['TZ'];
      else process.env['TZ'] = previous;
    }
  });

  it('shows the after-event block of a past event, and no pacing block', async () => {
    await render(past(), { slug: 'acme' }, 'evt-26');

    expect(text('event-workspace-days-out')).toBe('Past event');
    expect(text('event-workspace-after-event-registered')).toBe('4,369');
    expect(text('event-workspace-after-event-sponsorship')).toBe('$3,610,730');
    expect(has('event-workspace-pacing')).toBe(false);
    // Sponsorship appears once, inside "After the event", not as a second panel above it.
    expect(has('event-workspace-sponsorship')).toBe(false);
  });

  it('keeps the sponsorship card for a past event whose after-event block has no data', async () => {
    await render({ ...past(), afterEvent: { data: null, reason: 'source-unavailable' } }, { slug: 'acme' }, 'evt-26');

    expect(has('event-workspace-sponsorship')).toBe(true);
  });

  it('renders the unfilled panels as empty states with their reasons, never as an error', async () => {
    await render(upcoming());

    expect(el.querySelector('[data-testid="event-workspace-unsponsored-empty"]')?.getAttribute('data-reason')).toBe('not-available-in-data-layer');
    expect(el.querySelector('[data-testid="event-workspace-share-kit-empty"]')?.getAttribute('data-reason')).toBe('not-yet-integrated');
    expect(el.querySelector('[data-testid="event-workspace-speakers-empty"]')?.getAttribute('data-reason')).toBe('not-yet-integrated');
    expect(has('event-workspace-unavailable')).toBe(false);
  });

  it('shows "Send to sponsorship team" disabled with "Coming soon", since no sponsorship-lead destination exists yet', async () => {
    await render(upcoming());

    const button = el.querySelector('[data-testid="event-workspace-send-to-sponsorship"]') as HTMLElement;
    expect(button).not.toBeNull();
    expect(button.textContent).toContain('Send to sponsorship team');
    expect((button.querySelector('button') ?? button).hasAttribute('disabled')).toBe(true);
    expect(el.querySelector('[data-testid="event-workspace-send-to-sponsorship-soon"]')?.textContent?.trim()).toBe('Coming soon');
  });

  it('never offers a way to register someone (#7006 waits on the events team role and the event service endpoint)', async () => {
    await render(upcoming());

    expect(el.textContent?.toLowerCase()).not.toContain('register someone');
  });

  it('says the workspace is unavailable when the endpoint refuses (flag off, no access, unknown event)', async () => {
    await render(new Error('403'));

    expect(has('event-workspace-unavailable')).toBe(true);
    expect(has('event-workspace-name')).toBe(false);
  });

  it('shows the ID and company codes for an event only the event service knows (#7791)', async () => {
    getCompanyCodes.mockReturnValue(of({ codes: [], unlisted: true }));
    await render(notListed(), { slug: 'acme' }, 'evtOnlyInService');

    expect(getCompanyCodes).toHaveBeenCalledWith('acme', 'evtOnlyInService');
    expect(text('event-workspace-name')).toBe('evtOnlyInService');
    expect(has('event-workspace-company-codes')).toBe(true);
    expect(has('event-workspace-unavailable')).toBe(false);
    expect(has('event-workspace-pacing')).toBe(false);
    expect(el.querySelector('lfx-event-workspace-company-codes')?.classList.contains('hidden')).toBe(false);
  });

  it("heads an unlisted event with the event service's name, dates and place (#7626)", async () => {
    const event = { name: 'Acme Summit', startDate: '2027-02-02', endDate: '2027-02-03', location: 'Acme Hall, Springfield' };
    getCompanyCodes.mockReturnValue(of({ codes: [], unlisted: true, event }));
    await render(notListed(), { slug: 'acme' }, 'evtOnlyInService');

    expect(text('event-workspace-name')).toBe('Acme Summit');
    expect(text('event-workspace-date')).toContain('2027');
    expect(text('event-workspace-place')).toBe('Acme Hall, Springfield');
  });

  it.each([
    ['refuses the list', () => throwError(() => notFound())],
    ['lists it as a warehouse event', () => of({ codes: [] })],
  ])('stays unavailable on a 404 when company codes %s', async (_name, answer) => {
    getCompanyCodes.mockReturnValue(answer());
    await render(notListed());

    expect(has('event-workspace-unavailable')).toBe(true);
    expect(has('event-workspace-name')).toBe(false);
    expect(el.querySelector('lfx-event-workspace-company-codes')?.classList.contains('hidden')).toBe(true);
  });

  it.each([
    ['refuses', () => new HttpErrorResponse({ status: 403 })],
    ['is flagged off', () => new HttpErrorResponse({ status: 404, error: { code: 'NOT_FOUND' } })],
  ])('does not ask for company codes when the workspace %s', async (_name, failure) => {
    getCompanyCodes.mockReturnValue(of({ codes: [], unlisted: true }));
    await render(failure());

    expect(getCompanyCodes).not.toHaveBeenCalled();
    expect(has('event-workspace-unavailable')).toBe(true);
  });

  /** What the server sends for an event Health Metrics holds nothing on (#7809). */
  const noMetrics = (): EventWorkspace => ({
    ...upcoming(),
    pacing: { data: null, reason: 'not-measured' },
    sponsorship: { data: null, reason: 'not-measured' },
  });

  it('renders an event with no Health Metrics data as empty states, never as unavailable', async () => {
    await render(noMetrics());

    expect(text('event-workspace-name')).toBe('Acme Con 2027');
    for (const panel of ['pacing', 'sponsorship', 'unsponsored', 'share-kit', 'speakers']) {
      expect(has(`event-workspace-${panel}-empty`)).toBe(true);
    }
    expect(has('event-workspace-unavailable')).toBe(false);
  });

  it.each([
    ['shows', 'answers for the event', () => of({ codes: [] }), true],
    ['hides', 'does not serve the event', () => throwError(() => notFound()), false],
  ])('%s the company codes panel when the event service %s', async (_verb, _when, answer, shown) => {
    getCompanyCodes.mockReturnValue(answer());
    await render(noMetrics());

    expect(has('event-workspace-company-codes')).toBe(shown);
  });

  it('does not read anything before a foundation is selected', async () => {
    await render(upcoming(), null);

    expect(getEventWorkspace).not.toHaveBeenCalled();
    expect(has('event-workspace-loading')).toBe(true);
  });
});

/** The page's state with no template, for tests that read no DOM (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-event-workspace-page-state', template: '' })
class EventWorkspacePageStateComponent extends EventWorkspacePageComponent {}

describe('EventWorkspacePageComponent failed reads (#7825)', () => {
  const originalLocation = Object.getOwnPropertyDescriptor(window, 'location')!;
  const assign = vi.fn();
  let reads: number;

  /** The address the router never saw, as an in-place foundation switch leaves it. */
  const ADDRESS = '/foundation/events/evt-27?project=acme';

  /** Each subscription takes the next answer, so a retry is a second read. */
  async function open(...answers: (EventWorkspace | HttpErrorResponse)[]) {
    reads = 0;
    const read = defer(() => {
      const answer = answers[Math.min(reads++, answers.length - 1)];
      return answer instanceof HttpErrorResponse ? throwError(() => answer) : of(answer);
    });
    await TestBed.configureTestingModule({
      imports: [EventWorkspacePageStateComponent],
      providers: [
        provideRouter([]),
        { provide: EventsService, useValue: { getEventWorkspace: () => read } },
        { provide: ProjectContextService, useValue: { selectedFoundation: signal({ slug: 'acme' }) } },
        { provide: ActivatedRoute, useValue: { queryParams: of({}), paramMap: of(new Map([['eventId', 'evt-27']])) } },
      ],
    }).compileComponents();
    TestBed.inject(Location).replaceState(ADDRESS);
    const fixture = TestBed.createComponent(EventWorkspacePageStateComponent);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_DELAY_MS * 3);
    return fixture.componentInstance as unknown as { view: () => string };
  }

  const failure = (status: number) => new HttpErrorResponse({ status });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    assign.mockReset();
    sessionStorage.clear();
    Object.defineProperty(window, 'location', { configurable: true, value: { assign } });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', originalLocation);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([0, 500, 503])('retries once on %i and shows the workspace when that answers', async (status) => {
    const page = await open(failure(status), upcoming());

    expect(reads).toBe(2);
    expect(page.view()).toBe('ready');
  });

  it('gives up after one retry and logs the status', async () => {
    const page = await open(failure(502));

    expect(reads).toBe(2);
    expect(page.view()).toBe('unavailable');
    expect(console.error).toHaveBeenCalledWith('Event workspace could not be read', 502);
  });

  it.each([403, 404, 408, 429])('does not retry or leave on %i', async (status) => {
    const page = await open(failure(status));

    expect(reads).toBe(1);
    expect(page.view()).toBe('unavailable');
    expect(assign).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith('Event workspace could not be read', status);
  });

  it('sends an expired session to sign in, back to this page, instead of saying unavailable', async () => {
    const page = await open(failure(401));

    expect(reads).toBe(1);
    expect(assign).toHaveBeenCalledWith(`/login?returnTo=${encodeURIComponent(ADDRESS)}`);
    expect(page.view()).toBe('loading');
    expect(console.error).toHaveBeenCalledWith('Event workspace could not be read', 401);
  });

  it('does not loop when sign-in comes back to a second 401', async () => {
    sessionStorage.setItem(EVENT_WORKSPACE_SIGN_IN_ATTEMPT_KEY, ADDRESS);
    const page = await open(failure(401));

    expect(assign).not.toHaveBeenCalled();
    expect(page.view()).toBe('unavailable');
  });

  it.each([
    [
      'refuses storage',
      () =>
        vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
          throw new DOMException('blocked', 'SecurityError');
        }),
    ],
    [
      'cannot write to storage',
      () =>
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
          throw new DOMException('full', 'QuotaExceededError');
        }),
    ],
  ])('says unavailable, rather than load forever or loop, when the browser %s', async (_case, breakStorage) => {
    breakStorage();
    const page = await open(failure(401));

    expect(assign).not.toHaveBeenCalled();
    expect(page.view()).toBe('unavailable');
  });

  it.each([
    ['succeeds', () => upcoming()],
    ['answers 403', () => failure(403)],
    ['answers 404', () => failure(404)],
  ])('may send to sign in again once a read %s', async (_when, answer) => {
    sessionStorage.setItem(EVENT_WORKSPACE_SIGN_IN_ATTEMPT_KEY, ADDRESS);
    await open(answer());

    expect(sessionStorage.getItem(EVENT_WORKSPACE_SIGN_IN_ATTEMPT_KEY)).toBeNull();
  });
});
