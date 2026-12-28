// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import {
  DEFAULT_EVENTS_PAGE_SIZE,
  EMPTY_ORG_EVENTS_RESPONSE,
  ORG_EVENTS_PARTICIPATION_UPCOMING_NOTE,
  ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE,
  ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE,
} from '@lfx-one/shared/constants';
import type {
  Account,
  GetOrgEventsParams,
  OrgCompanyCodeRow,
  OrgCompanyCodeShare,
  OrgEvent,
  OrgEventsResponse,
  OrgEventsSummary,
  OrgLensEmptyStateName,
} from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { EventsService } from '@services/events.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { IntercomService } from '@services/intercom.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { EventAttendeesDrawerComponent } from './components/event-attendees-drawer/event-attendees-drawer.component';
import { EventSpeakersDrawerComponent } from './components/event-speakers-drawer/event-speakers-drawer.component';
import { OrgEventsCodesService } from './org-events-codes.service';
import { OrgEventsDashboardComponent } from './org-events-dashboard.component';

/** The dashboard's state with no template, for tests that read no DOM (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-org-events-dashboard-state', template: '', providers: [OrgEventsCodesService, DialogService] })
class OrgEventsDashboardStateComponent extends OrgEventsDashboardComponent {}

const ROLL_UP_KEY = 'family-0010000000ROOTAAA';
const ROLL_UP_ORGANIZATIONS = [
  { accountId: 'acc-a', name: 'Acme Motors, Inc.' },
  { accountId: 'acc-b', name: 'Acme Robotics' },
];

function companiesSent(mock: { mock: { calls: unknown[][] } }): unknown[] {
  return paramSent(mock, 'company');
}

function paramSent(mock: { mock: { calls: unknown[][] } }, key: string): unknown[] {
  return mock.mock.calls.map((call) => (call[1] as Record<string, unknown>)[key]);
}

const ROW: OrgEvent = {
  eventId: 'event-one',
  eventName: 'Open Source Summit',
  foundation: null,
  eventStartDate: '2027-03-01',
  eventEndDate: null,
  eventLocation: null,
  eventCity: null,
  eventCountry: null,
  eventUrl: null,
  eventRegistrationUrl: null,
  orgAttendeeCount: 2,
  orgSpeakerAcceptedCount: 1,
  orgSpeakerSubmittedCount: 1,
  isOrgSponsor: false,
  organization: { accountId: 'acc-b', name: 'Acme Robotics' },
};

async function render(
  state: OrgLensEmptyStateName | null,
  {
    settled = true,
    query = {} as Record<string, string>,
    summaryFails = false,
    listMode = 'ok' as 'ok' | 'pending' | 'error' | 'manual',
    summaries = [] as Observable<OrgEventsSummary>[],
    foundations = [{ id: 'foundation-a', name: 'Foundation A' }],
    foundationsFail = false,
    rollUp = false,
    coverage = { complete: true, excludedCount: 0 },
    codes = [] as OrgCompanyCodeRow[],
    canShare = true,
    upcoming = [] as OrgEvent[],
    past = [] as OrgEvent[],
    sharingAvailable = true,
    host = OrgEventsDashboardComponent as Type<OrgEventsDashboardComponent>,
  } = {}
) {
  const pageState = signal<OrgLensEmptyStateName | null>(state);
  const selectedAccount = signal<Account>(
    rollUp
      ? { accountId: ROLL_UP_KEY, accountName: 'Acme Group', membershipTier: '', uid: ROLL_UP_KEY, slug: ROLL_UP_KEY }
      : { accountId: 'acc-1', accountName: 'Acme Motors, Inc.', membershipTier: '', uid: 'org-uid-1', slug: 'acme' }
  );
  const summary: OrgEventsSummary = rollUp
    ? { totalEvents: 0, upcomingEvents: 0, pastEvents: 0, organizations: ROLL_UP_ORGANIZATIONS, rollUp: coverage }
    : { totalEvents: 0, upcomingEvents: 0, pastEvents: 0 };
  const lists: Subject<OrgEventsResponse>[] = [];
  const eventShares: OrgCompanyCodeShare[] = [];
  const eventsService = {
    getOrgCompanyCodes: vi.fn(() => of({ codes, canShare, domains: ['acme.example'] })),
    getOrgCompanyCode: vi.fn(() => of({ code: 'LFX-MOCKCODE' })),
    getOrgCompanyCodeShares: vi.fn(() => of({ shares: [] as OrgCompanyCodeShare[] })),
    getOrgEventShareSummary: vi.fn(() => of({ sharingAvailable, events: [] })),
    getOrgEventShares: vi.fn(() => of({ shares: [...eventShares] })),
    shareOrgEvent: vi.fn(),
    getOrgEventsSummary: vi.fn(() => summaries.shift() ?? (summaryFails ? throwError(() => new Error('summary down')) : of(summary))),
    getOrgEvents: vi.fn((_accountId: string, params?: GetOrgEventsParams): Observable<OrgEventsResponse> => {
      if (listMode === 'manual') {
        const list = new Subject<OrgEventsResponse>();
        lists.push(list);
        return list;
      }
      if (listMode === 'pending') return NEVER;
      if (listMode === 'error') return throwError(() => new Error('list down'));
      const data = (params?.isPast ? past : upcoming).filter((event) => !params?.onlyCodeEvents || params.codeEvents?.includes(event.eventId));
      return of(data.length ? { data, total: data.length, pageSize: 10, offset: 0 } : EMPTY_ORG_EVENTS_RESPONSE);
    }),
    getOrgEventFoundations: vi.fn(() => (foundationsFail ? throwError(() => new Error('foundations down')) : of({ data: foundations }))),
    getEventAttendees: vi.fn(() => of({ eventId: 'event-one', eventName: 'Open Source Summit', total: 0, data: [] })),
    getEventSpeakers: vi.fn(() => of({ eventId: 'event-one', eventName: 'Open Source Summit', acceptedCount: 0, submittedCount: 0, data: [] })),
  };

  await TestBed.configureTestingModule({
    imports: [host],
    providers: [
      provideNoopAnimations(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(query)), snapshot: { queryParamMap: convertToParamMap(query) } } },
      { provide: AccountContextService, useValue: { selectedAccount, isRollUp: signal(rollUp) } },
      { provide: EventsService, useValue: eventsService },
      MessageService,
      { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(true) } },
      { provide: IntercomService, useValue: { show: vi.fn() } },
      { provide: OrgLensViewModeService, useValue: { isEmployeeView: signal(false) } },
      {
        provide: OrgRoleGrantsService,
        useValue: { correlationId: signal(null), loaded: signal(false), loadedAtMs: signal(null), editorSet: signal(new Set<string>()) },
      },
      {
        provide: OrgLensEmptyStateService,
        useValue: {
          pageState,
          hasPageState: computed(() => pageState() !== null),
          employerName: signal(null),
          pageReady: signal(true),
          settled: signal(settled),
          retrying: signal(false),
          retry: vi.fn(),
        },
      },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(host);
  fixture.detectChanges();
  await fixture.whenStable();
  // The events pipeline starts one macrotask later (debounceTime(0) batches the filter signals into a single read).
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
  const find = (testId: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  await settle();
  const dialog = fixture.debugElement.injector.get(DialogService);
  const closed = new Subject<void>();
  const open = vi.spyOn(dialog, 'open').mockReturnValue({ onClose: closed } as never);
  return {
    el: fixture.nativeElement as HTMLElement,
    eventsService,
    component: fixture.componentInstance,
    fixture,
    summary,
    lists,
    selectedAccount,
    find,
    settle,
    open,
    closed,
    eventShares,
  };
}

describe('OrgEventsDashboardComponent', () => {
  it('renders the page when there is no page-level state', async () => {
    const { el, eventsService } = await render(null);

    expect(el.querySelector('[data-testid="org-events-no-access-state"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-events-stat-strip"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-events-title"]')?.textContent).toContain('Acme Motors, Inc.');
    expect(eventsService.getOrgEventsSummary).toHaveBeenCalledWith('acc-1', {
      eventScope: 'activity',
      foundation: '',
      range: '730d',
      company: '',
    });
  });

  it('asks for company codes for one company only, never a roll-up (#7721)', async () => {
    const single = await render(null);
    expect(single.eventsService.getOrgCompanyCodes).toHaveBeenCalledWith('acc-1');

    TestBed.resetTestingModule();
    const rollUp = await render(null, { rollUp: true });
    expect(rollUp.eventsService.getOrgCompanyCodes).not.toHaveBeenCalled();
    expect(rollUp.eventsService.getOrgEventShareSummary).not.toHaveBeenCalled();
  });

  it('replaces the page with the contractor-no-grant state and neither names the organization nor reads its events', async () => {
    const { el, eventsService } = await render('contractor-no-grant');

    expect(el.querySelector('[data-testid="org-events-no-access-state"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-events-stat-strip"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-events-main-card"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-events-title"]')?.textContent).not.toContain('Acme Motors, Inc.');
    expect(eventsService.getOrgEventsSummary).not.toHaveBeenCalled();
  });

  it('shows a skeleton instead of a blank area while the org context is still settling, without naming the org or reading its events', async () => {
    const { el, eventsService } = await render(null, { settled: false });

    expect(el.querySelector('[data-testid="org-events-skeleton"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-events-stat-strip"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-events-main-card"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-events-title"]')?.textContent).not.toContain('Acme Motors, Inc.');
    expect(eventsService.getOrgEventsSummary).not.toHaveBeenCalled();
  });

  it('reads the Upcoming tab with the defaults, registrations only and no range', async () => {
    const { eventsService } = await render(null);

    expect(eventsService.getOrgEvents).toHaveBeenCalledTimes(1);
    const [, params] = eventsService.getOrgEvents.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(params).toMatchObject({ isPast: false, participation: 'registered', eventScope: 'activity', foundation: '' });
    expect(params['range']).toBeUndefined();
  });

  it('restores the filters from the URL and sends them on the Past tab', async () => {
    const { eventsService } = await render(null, {
      query: { tab: 'past', range: '90d', participation: 'attended', eventScope: 'all', foundation: 'foundation-a' },
    });

    const [, params] = eventsService.getOrgEvents.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(params).toMatchObject({
      isPast: true,
      range: '90d',
      participation: 'attended',
      eventScope: 'all',
      foundation: 'foundation-a',
    });
    expect(eventsService.getOrgEventsSummary).toHaveBeenCalledWith('acc-1', {
      eventScope: 'all',
      foundation: 'foundation-a',
      range: '90d',
      company: '',
    });
  });

  it('restores the status from the URL, selects it in the filter and sends it on the Past tab', async () => {
    const { eventsService, component } = await render(null, { query: { tab: 'past', status: 'speaker-accepted' } });

    expect(component.selectedStatus()).toBe('speaker-accepted');
    const [, params] = eventsService.getOrgEvents.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(params).toMatchObject({ isPast: true, status: 'speaker-accepted' });
  });

  it('ignores a status the filter does not offer', async () => {
    const { eventsService, component } = await render(null, { query: { tab: 'past', status: 'bogus' } });

    expect(component.selectedStatus()).toBeNull();
    const [, params] = eventsService.getOrgEvents.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(params['status'] ?? null).toBeNull();
  });

  it('writes a picked status to the URL', async () => {
    const { component } = await render(null, { query: { tab: 'past' } });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.selectedStatus.set('registered');
    TestBed.tick();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { status: 'registered' }, queryParamsHandling: 'merge' }));
  });

  it('drops ?status= from the URL when the status goes back to the default', async () => {
    const { component } = await render(null, { query: { tab: 'past', status: 'registered' } });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.selectedStatus.set(null);
    TestBed.tick();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { status: null } }));
  });

  it('defaults Count to All, and sends a Count of All on the Past tab', async () => {
    const { component, eventsService } = await render(null, { query: { tab: 'past' } });

    expect(component.filterForm.controls.participation.value).toBe('all');
    expect(component.participationOptions[0]).toEqual({ label: 'All', value: 'all' });
    const [, params] = eventsService.getOrgEvents.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(params).toMatchObject({ isPast: true, participation: 'all' });
  });

  it('shows Range only on the Past tab', async () => {
    const upcoming = await render(null);
    expect(upcoming.el.querySelector('[data-test="org-events-time-range-filter"]')).toBeNull();
    TestBed.resetTestingModule();

    const past = await render(null, { query: { tab: 'past' } });
    expect(past.el.querySelector('[data-test="org-events-time-range-filter"]')).not.toBeNull();
  });

  it('disables Count on the Upcoming tab and says why, keeping a picked value for the Past tab', async () => {
    const { el, component } = await render(null, { query: { participation: 'attended' } });

    expect(component.filterForm.controls.participation.disabled).toBe(true);
    expect(component.filterForm.controls.participation.value).toBe('attended');
    expect(el.querySelector('[data-testid="org-events-participation-filter"]')?.getAttribute('title')).toBe(ORG_EVENTS_PARTICIPATION_UPCOMING_NOTE);
  });

  it('offers Clear filters only when a filter is not at its default', async () => {
    const defaults = await render(null);
    expect(defaults.el.querySelector('[data-testid="org-events-clear-filters"]')).toBeNull();
    TestBed.resetTestingModule();

    const picked = await render(null, { query: { eventScope: 'all' } });
    expect(picked.el.querySelector('[data-testid="org-events-clear-filters"]')).not.toBeNull();
    TestBed.resetTestingModule();

    const registered = await render(null, { query: { participation: 'registered' } });
    expect(registered.el.querySelector('[data-testid="org-events-clear-filters"]')).not.toBeNull();
  });

  it('clears a picked foundation the loaded options do not offer', async () => {
    const { component } = await render(null, { query: { foundation: 'foundation-gone' } });

    expect(component.filterForm.controls.foundation.value).toBe('');
  });

  it('says the event counts could not load instead of showing numbers when the summary read fails', async () => {
    const { el } = await render(null, { summaryFails: true });

    expect(el.querySelector('[data-testid="org-events-stat-error"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-events-stat-upcoming"]')?.textContent).not.toMatch(/\d/);
  });

  it('shows a load error with Retry, not the empty state, when the list read fails, and Retry reads again', async () => {
    const { el, eventsService, fixture } = await render(null, { listMode: 'error' });

    expect(el.querySelector('[data-testid="org-events-load-error"]')).not.toBeNull();
    expect(el.textContent).not.toContain('No upcoming events');
    const listCalls = eventsService.getOrgEvents.mock.calls.length;
    const summaryCalls = eventsService.getOrgEventsSummary.mock.calls.length;
    const foundationCalls = eventsService.getOrgEventFoundations.mock.calls.length;

    (el.querySelector('[data-testid="org-events-retry"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    expect(eventsService.getOrgEvents.mock.calls.length).toBe(listCalls + 1);
    expect(eventsService.getOrgEventsSummary.mock.calls.length).toBe(summaryCalls + 1);
    expect(eventsService.getOrgEventFoundations.mock.calls.length).toBe(foundationCalls + 1);
  });

  it('keeps the empty state when the organization has no events', async () => {
    const { el } = await render(null);

    expect(el.querySelector('[data-testid="org-events-load-error"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-events-stat-error"]')).toBeNull();
    expect(el.textContent).toContain('No upcoming events');
  });

  it('keeps a picked foundation and offers All Foundations when the options read fails', async () => {
    const { component } = await render(null, { query: { foundation: 'foundation-a' }, foundationsFail: true });

    expect(component.filterForm.controls.foundation.value).toBe('foundation-a');
    expect(component.foundationOptions()).toEqual([{ label: 'All Foundations', value: '' }]);
  });

  it('keeps a picked foundation when the options come back empty', async () => {
    const { component, eventsService } = await render(null, { query: { foundation: 'foundation-a' }, foundations: [] });

    expect(component.filterForm.controls.foundation.value).toBe('foundation-a');
    const [, params] = eventsService.getOrgEvents.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(params).toMatchObject({ foundation: 'foundation-a' });
  });

  describe('family roll-up', () => {
    it('offers no Company filter on a single organization and drops a `?company=` without sending it', async () => {
      const { el, component, eventsService } = await render(null, { query: { company: 'acc-b' } });

      expect(el.querySelector('[data-test="org-events-company-filter"]')).toBeNull();
      expect(component.filterForm.controls.company.value).toBe('');
      expect(companiesSent(eventsService.getOrgEvents).every((company) => !company)).toBe(true);
    });

    it('offers All Companies and each organization the roll-up serves', async () => {
      const { el, component } = await render(null, { rollUp: true });

      expect(el.querySelector('[data-test="org-events-company-filter"]')).not.toBeNull();
      expect(component.companyOptions()).toEqual([
        { label: 'All Companies', value: '' },
        { label: 'Acme Motors, Inc.', value: 'acc-a' },
        { label: 'Acme Robotics', value: 'acc-b' },
      ]);
    });

    it('narrows the summary and the list to a served Company from the URL, and offers Clear filters', async () => {
      const { el, eventsService } = await render(null, { rollUp: true, query: { company: 'acc-b' } });

      expect(companiesSent(eventsService.getOrgEventsSummary).at(-1)).toBe('acc-b');
      expect(companiesSent(eventsService.getOrgEvents).at(-1)).toBe('acc-b');
      expect(el.querySelector('[data-testid="org-events-clear-filters"]')).not.toBeNull();
    });

    it('never sends a Company the roll-up does not serve, and clears it', async () => {
      const { component, eventsService } = await render(null, { rollUp: true, query: { company: 'acc-elsewhere' } });

      expect(component.filterForm.controls.company.value).toBe('');
      expect(companiesSent(eventsService.getOrgEventsSummary)).not.toContain('acc-elsewhere');
      expect(companiesSent(eventsService.getOrgEvents)).not.toContain('acc-elsewhere');
    });

    it('reads every organization again when Company goes back to All Companies', async () => {
      const { component, eventsService, fixture } = await render(null, { rollUp: true, query: { company: 'acc-b' } });

      component.filterForm.controls.company.setValue('');
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));

      expect(companiesSent(eventsService.getOrgEventsSummary).at(-1)).toBe('');
      expect(companiesSent(eventsService.getOrgEvents).at(-1)).toBe('');
    });

    it("hides Show in a roll-up and reads only each company's own activity, whatever the URL says", async () => {
      const { el, eventsService } = await render(null, { rollUp: true, query: { eventScope: 'all' } });

      expect(el.querySelector('[data-test="org-events-scope-filter"]')).toBeNull();
      expect(paramSent(eventsService.getOrgEvents, 'eventScope').every((scope) => scope === 'activity')).toBe(true);
      expect(paramSent(eventsService.getOrgEventsSummary, 'eventScope').every((scope) => scope === 'activity')).toBe(true);
      expect(paramSent(eventsService.getOrgEventFoundations, 'eventScope').every((scope) => scope === 'activity')).toBe(true);
    });

    it('keeps Show on a single organization', async () => {
      const { el, eventsService } = await render(null, { query: { eventScope: 'all' } });

      expect(el.querySelector('[data-test="org-events-scope-filter"]')).not.toBeNull();
      expect(paramSent(eventsService.getOrgEvents, 'eventScope').at(-1)).toBe('all');
    });

    it('never widens the list to the whole family while a picked Company cannot be checked', async () => {
      const { el, eventsService } = await render(null, { rollUp: true, summaryFails: true, query: { company: 'acc-b' } });

      expect(eventsService.getOrgEvents).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid="org-events-load-error"]')).not.toBeNull();
    });

    it("reads nothing and shows no rows until the roll-up's companies are known, then reads every company", async () => {
      const pendingSummary = new Subject<OrgEventsSummary>();
      const { component, eventsService, fixture, summary, lists } = await render(null, { rollUp: true, listMode: 'manual', summaries: [pendingSummary] });
      const rows = () => (component.isPastTab() ? component.pastEvents() : component.upcomingEvents()).data;
      const loading = () => (component.isPastTab() ? component.pastEventsLoading() : component.upcomingEventsLoading());

      expect(eventsService.getOrgEvents).not.toHaveBeenCalled();
      expect(rows()).toEqual([]);
      expect(loading()).toBe(true);

      pendingSummary.next(summary);
      pendingSummary.complete();
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      lists.at(-1)?.next({ ...EMPTY_ORG_EVENTS_RESPONSE, data: [ROW], total: 1 });
      lists.at(-1)?.complete();

      expect(companiesSent(eventsService.getOrgEvents)).toEqual(['']);
      expect(rows()).toEqual([ROW]);
      expect(loading()).toBe(false);
    });

    it("shows the load error and reads nothing for the whole family when the roll-up's companies cannot be loaded", async () => {
      const { el, eventsService } = await render(null, { rollUp: true, summaryFails: true });

      expect(eventsService.getOrgEvents).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid="org-events-load-error"]')).not.toBeNull();
    });

    it("reads only a Company picked before the roll-up's companies are known, never the whole family", async () => {
      const pendingSummary = new Subject<OrgEventsSummary>();
      const { component, eventsService, fixture, summary } = await render(null, { rollUp: true, summaries: [pendingSummary] });

      component.filterForm.controls.company.setValue('acc-b');
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      expect(eventsService.getOrgEvents).not.toHaveBeenCalled();

      pendingSummary.next(summary);
      pendingSummary.complete();
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));

      expect(companiesSent(eventsService.getOrgEvents)).toEqual(['acc-b']);
    });

    it('shows no card figures for the whole family while a Company from the URL is checked', async () => {
      const familySummary = new Subject<OrgEventsSummary>();
      const companySummary = new Subject<OrgEventsSummary>();
      const { component, fixture, summary } = await render(null, { rollUp: true, query: { company: 'acc-b' }, summaries: [familySummary, companySummary] });

      familySummary.next({ ...summary, upcomingEvents: 5 });
      familySummary.complete();
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));

      expect(component.eventsSummary()).toBeNull();
      expect(component.tabPillOptions().map((tab) => tab.label)).not.toContain('Upcoming (5)');

      companySummary.next({ ...summary, upcomingEvents: 2 });
      companySummary.complete();

      expect(component.eventsSummary()?.upcomingEvents).toBe(2);
    });

    it("opens a row's drawers for that row's company", async () => {
      const { component, fixture } = await render(null, { rollUp: true });

      component.onAttendeesClick(ROW);
      fixture.detectChanges();
      const attendees = fixture.debugElement.query(By.directive(EventAttendeesDrawerComponent)).componentInstance as EventAttendeesDrawerComponent;
      expect([attendees.company(), attendees.companyLabel()]).toEqual(['acc-b', 'Acme Robotics']);

      component.onSpeakersClick(ROW);
      fixture.detectChanges();
      const speakers = fixture.debugElement.query(By.directive(EventSpeakersDrawerComponent)).componentInstance as EventSpeakersDrawerComponent;
      expect([speakers.company(), speakers.companyLabel()]).toEqual(['acc-b', 'Acme Robotics']);
    });

    it('says when organizations are left out, without saying how many', async () => {
      const { el } = await render(null, { rollUp: true, coverage: { complete: true, excludedCount: 2 } });

      const notices = el.querySelector('[data-testid="org-events-roll-up-notice"]')?.textContent ?? '';
      expect(notices).toContain(ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE);
      expect(notices).not.toContain(ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE);
      expect(notices).not.toMatch(/\d/);
    });

    it('says when the family could not all be loaded', async () => {
      const { el } = await render(null, { rollUp: true, coverage: { complete: false, excludedCount: 0 } });

      const notices = el.querySelector('[data-testid="org-events-roll-up-notice"]')?.textContent ?? '';
      expect(notices).toContain(ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE);
      expect(notices).not.toContain(ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE);
    });

    it("describes the companies' footprint and says no events were found for your companies", async () => {
      const { el } = await render(null, { rollUp: true });

      expect(el.querySelector('[data-testid="org-events-subtitle"]')?.textContent?.trim()).toBe("Your companies' event footprint across LF events.");
      expect(el.textContent).toContain('No upcoming events were found for your companies.');
    });

    it("keeps the company's description and empty state on a single organization", async () => {
      const { el } = await render(null);

      expect(el.querySelector('[data-testid="org-events-subtitle"]')?.textContent?.trim()).toBe("Your company's event footprint across LF events.");
      expect(el.textContent).toContain('No upcoming events were found for your company.');
    });

    it('shows no notice when every organization in the family is included', async () => {
      const { el } = await render(null, { rollUp: true });

      expect(el.querySelector('[data-testid="org-events-roll-up-notice"]')).toBeNull();
    });
  });
});

const CODE: OrgCompanyCodeRow = {
  uid: 'c1',
  eventUid: 'event-one',
  eventName: 'Open Source Summit',
  eventSlug: 'oss',
  method: 'percent',
  value: 100,
  currency: '',
  capacity: 10,
  used: 3,
  expiresOn: '2999-03-01',
  active: true,
  codeHint: 'AB12',
  sharedCount: 0,
  startDate: '2999-03-01',
};
const UPCOMING: OrgEvent = { ...ROW, organization: undefined, eventStartDate: '2999-03-01' };
const OTHER: OrgEvent = { ...UPCOMING, eventId: 'event-two', eventName: 'Japan Summit' };

describe('OrgEventsDashboardComponent company codes (#7832)', () => {
  it('counts the codes, shows the column and keeps coded events listed whatever "Show" says', async () => {
    const { find, eventsService } = await render(null, { codes: [CODE], upcoming: [UPCOMING, OTHER] });

    expect(find('org-events-code-strip')?.textContent).toContain('You have 1 event code');
    expect(find('org-event-code-chip-event-one')?.textContent).toContain('Free · 7 of 10 left');
    expect(find('org-event-code-event-two')?.textContent?.trim()).toBe('—');
    expect(eventsService.getOrgEvents).toHaveBeenLastCalledWith('acc-1', expect.objectContaining({ codeEvents: ['event-one'] }));
    expect(eventsService.getOrgEventsSummary).toHaveBeenLastCalledWith('acc-1', expect.objectContaining({ codeEvents: ['event-one'] }));
    expect(eventsService.getOrgCompanyCode).not.toHaveBeenCalled();
  });

  it('narrows to the events with codes from the strip', async () => {
    const { find, eventsService, settle } = await render(null, { codes: [CODE], upcoming: [UPCOMING, OTHER] });

    find('org-events-code-filter')!.click();
    await settle();

    expect(eventsService.getOrgEvents).toHaveBeenLastCalledWith('acc-1', expect.objectContaining({ onlyCodeEvents: true }));
  });

  it('has no strip and no column without codes, and still offers Share', async () => {
    const { find } = await render(null, { upcoming: [OTHER] });

    expect(find('org-events-code-strip')).toBeNull();
    expect(find('org-event-code-header')).toBeNull();
    expect(find('org-event-share-event-two')).not.toBeNull();
  });

  it('counts a code on a past event only on the Past tab', async () => {
    const pastCode = { ...CODE, startDate: '2020-03-01', expiresOn: '2020-03-01' };
    const upcomingTab = await render(null, { codes: [pastCode], upcoming: [OTHER], past: [UPCOMING] });
    expect(upcomingTab.find('org-events-code-strip')).toBeNull();
    expect(upcomingTab.find('org-event-code-header')).toBeNull();

    TestBed.resetTestingModule();
    const pastTab = await render(null, { codes: [pastCode], upcoming: [OTHER], past: [UPCOMING], query: { tab: 'past' } });
    expect(pastTab.find('org-events-code-strip')?.textContent).toContain('You have 1 event code');
    expect(pastTab.find('org-event-code-header')).not.toBeNull();
    expect(pastTab.find('org-event-share-event-one')).toBeNull();
  });

  it('draws a coded event the list does not have from the code', async () => {
    const { find } = await render(null, { codes: [{ ...CODE, eventUid: 'elsewhere', eventName: 'Unlisted Con' }], upcoming: [OTHER] });

    expect(find('org-event-name-elsewhere')?.textContent).toContain('Unlisted Con');
    expect(find('org-event-code-chip-elsewhere')).not.toBeNull();
  });

  it('keeps a row drawn from a code inside the pages of the list', async () => {
    const unlisted = { ...CODE, eventUid: 'elsewhere', eventName: 'Unlisted Con' };
    const full = Array.from({ length: DEFAULT_EVENTS_PAGE_SIZE }, (_, index) => ({ ...OTHER, eventId: `full-${index}` }));
    const { find } = await render(null, { codes: [unlisted], upcoming: full });

    // The first page is full, so the row is on the next one, and the paginator counts it.
    expect(find('org-event-name-elsewhere')).toBeNull();
    expect(find('org-events-panel-upcoming')?.textContent).toContain('Showing 1 to 10 of 11');
  });

  it('clears the codes-only filter with the other filters', async () => {
    const { fixture, find, settle } = await render(null, { codes: [CODE], upcoming: [UPCOMING, OTHER] });
    find('org-events-code-filter')!.click();
    await settle();

    (fixture.componentInstance as any).clearFilters();
    await settle();

    expect((fixture.componentInstance as any).onlyCodeEvents()).toBe(false);
  });

  it('shares an event without a code, then updates the row without a reload', async () => {
    const { find, open, closed, settle, eventShares, eventsService } = await render(null, { upcoming: [OTHER] });

    find('org-event-share-event-two')!.click();
    const data = (open.mock.calls[0][1] as { data: Record<string, unknown> }).data;
    expect(data).toMatchObject({ orgUid: 'acc-1', eventId: 'event-two', eventName: 'Japan Summit', canShare: true });
    expect(data['codeUid']).toBeUndefined();

    const reads = eventsService.getOrgEvents.mock.calls.length;
    eventShares.push({ email: 'dana@acme.example', sentAt: '2026-12-28T10:00:00Z', sentByName: 'Sam', status: 'sent' });
    closed.next();
    await settle();

    expect(find('org-event-code-shared-event-two')?.textContent).toContain('Shared with 1 person');
    expect(eventsService.getOrgEvents.mock.calls.length).toBe(reads);
  });

  it('counts held uses against the uses left after a share', async () => {
    const { find, open, closed, settle, eventsService } = await render(null, { codes: [CODE], upcoming: [UPCOMING] });
    eventsService.getOrgCompanyCodeShares.mockReturnValue(
      of({ shares: [{ email: 'dana@acme.example', sentAt: '2026-12-28T10:00:00Z', sentByName: 'Sam', status: 'sent' }] })
    );

    find('org-event-share-event-one')!.click();
    expect((open.mock.calls[0][1] as { data: Record<string, unknown> }).data).toMatchObject({ codeUid: 'c1', usesLeft: 7 });
    closed.next();
    await settle();

    expect(find('org-event-code-chip-event-one')?.textContent).toContain('6 of 10 left');
    expect(find('org-event-code-shared-event-one')?.textContent).toContain('Shared with 1 person');
  });

  it('hides sharing without a code while the service cannot, and keeps code sharing', async () => {
    const { find } = await render(null, { codes: [CODE], upcoming: [UPCOMING, OTHER], sharingAvailable: false });

    expect(find('org-event-share-event-two')).toBeNull();
    expect(find('org-event-share-event-one')).not.toBeNull();
  });

  it('gives a Viewer the column and no Share', async () => {
    const { find } = await render(null, { codes: [CODE], upcoming: [UPCOMING, OTHER], canShare: false });

    expect(find('org-event-code-header')).not.toBeNull();
    expect(find('org-event-share-event-one')).toBeNull();
    expect(find('org-event-share-event-two')).toBeNull();
  });
});

describe('OrgEventsDashboardComponent company switch (#7837)', () => {
  const PAGE_TWO = { offset: DEFAULT_EVENTS_PAGE_SIZE, pageSize: DEFAULT_EVENTS_PAGE_SIZE };

  // A list answers total 0 for a page past its end, as the server does.
  const paged = (total: number, params?: GetOrgEventsParams): OrgEventsResponse => {
    const offset = params?.offset ?? 0;
    const count = Math.max(0, Math.min(DEFAULT_EVENTS_PAGE_SIZE, total - offset));
    const data = Array.from({ length: count }, (_, index) => ({ ...ROW, eventId: `event-${offset + index}` }));
    return { data, total: count ? total : 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE, offset };
  };

  it.each(['upcoming', 'past'] as const)('goes back to page 1 of both tabs, read on the %s tab', async (tab) => {
    const { component, eventsService, selectedAccount, settle } = await render(null, { query: { tab }, host: OrgEventsDashboardStateComponent });
    eventsService.getOrgEvents.mockImplementation((accountId: string, params?: GetOrgEventsParams) => of(paged(accountId === 'acc-1' ? 25 : 3, params)));
    component.onUpcomingPageChange(PAGE_TWO);
    component.onPastPageChange(PAGE_TWO);
    await settle();
    eventsService.getOrgEvents.mockClear();

    selectedAccount.set({ accountId: 'acc-2', accountName: 'Acme Robotics', membershipTier: '', uid: 'org-uid-2', slug: 'acme-robotics' });
    await settle();

    expect(component.upcomingEventsPage().offset).toBe(0);
    expect(component.pastEventsPage().offset).toBe(0);
    expect(eventsService.getOrgEvents.mock.calls.map(([accountId, params]) => [accountId, params?.offset])).toEqual([['acc-2', 0]]);
    expect((tab === 'past' ? component.pastEvents() : component.upcomingEvents()).total).toBe(3);
  });
});
