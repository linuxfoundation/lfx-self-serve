// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, NavigationExtras, ParamMap, Params, Router } from '@angular/router';
import { UserService } from '@app/shared/services/user.service';
import {
  MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY,
  MY_EVENTS_SALESFORCE_ID_MISSING_MESSAGE,
  MY_EVENTS_TABS,
  TRAVEL_FUND_PENDING_APPLICATION_KEY,
  TRAVEL_FUND_PENDING_APPLICATION_TTL_MS,
} from '@lfx-one/shared/constants';
import { TravelFundAboutMe, TravelFundPendingApplication, TravelFundRestoredApplication } from '@lfx-one/shared/interfaces';
import { IntercomService } from '@services/intercom.service';
import { MessageService, ToastMessageOptions } from 'primeng/api';
import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EventsTopBarComponent } from '../components/events-top-bar/events-top-bar.component';
import { EventsListComponent } from './components/events-list/events-list.component';
import { RecommendedEventsCardComponent } from './components/recommended-events-card/recommended-events-card.component';
import { MyEventsDashboardComponent } from './my-events-dashboard.component';

const OWNER = 'auth0|applicant';

/**
 * The page's reopen logic with no template: the dialog itself is replaced by a recorder, since opening it
 * belongs to the request list (`.claude/rules/unit-test-cost.md`).
 */
@Component({ selector: 'lfx-my-events-dashboard-state', template: '' })
class MyEventsDashboardStateComponent extends MyEventsDashboardComponent {
  public readonly opened: (TravelFundRestoredApplication | undefined)[] = [];

  protected override openCurrentRequestDialog(restoredApplication?: TravelFundRestoredApplication): boolean {
    this.opened.push(restoredApplication);
    return true;
  }
}

function saved(overrides: Partial<TravelFundPendingApplication> = {}): TravelFundPendingApplication {
  return {
    savedAt: Date.now(),
    ownerSub: OWNER,
    eventId: 'evt-1',
    step: 'about-me',
    aboutMe: { firstName: 'Ada' } as Partial<TravelFundAboutMe>,
    ...overrides,
  };
}

/** Lands on My Events with `query`, as the social-connect callback redirects, with `application` saved beforehand. */
async function land(query: Params, application: TravelFundPendingApplication | null) {
  if (application) sessionStorage.setItem(TRAVEL_FUND_PENDING_APPLICATION_KEY, JSON.stringify(application));

  const params = new BehaviorSubject<ParamMap>(convertToParamMap(query));
  let current: Params = { ...query };
  const navigate = vi.fn((_commands: unknown[], extras: NavigationExtras) => {
    current = Object.fromEntries(Object.entries({ ...current, ...extras.queryParams }).filter(([, value]) => value !== null));
    params.next(convertToParamMap(current));
    return Promise.resolve(true);
  });

  await TestBed.configureTestingModule({
    imports: [MyEventsDashboardStateComponent],
    providers: [
      {
        provide: ActivatedRoute,
        useValue: {
          queryParamMap: params,
          snapshot: {
            get queryParamMap() {
              return params.value;
            },
          },
        },
      },
      { provide: Router, useValue: { navigate } },
      { provide: UserService, useValue: { user: signal({ sub: OWNER }), impersonating: signal(false) } },
      { provide: MessageService, useValue: { add: vi.fn() } },
      provideHttpClient(),
      provideHttpClientTesting(),
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(MyEventsDashboardStateComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  TestBed.tick();
  return { page: fixture.componentInstance, navigate, current: () => current };
}

describe('MyEventsDashboardComponent — reopening a travel fund application after connecting GitHub', () => {
  afterEach(() => sessionStorage.clear());

  it('opens Travel Funding, drops the callback params, and reopens the saved application once', async () => {
    const { page, navigate, current } = await land({ error: 'social_auth_failed' }, saved());

    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { tab: 'travel-funding', event: null, error: null, success: null }, replaceUrl: true })
    );
    expect(current()).toEqual({ tab: 'travel-funding' });
    expect(page.opened).toHaveLength(1);
    expect(page.opened[0]).toMatchObject({ application: { eventId: 'evt-1', step: 'about-me' }, connectOutcome: 'failed' });
    expect(sessionStorage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY)).toBeNull();
  });

  it.each([
    [{ success: 'identity_linked' }, 'linked'],
    [{ error: 'social_auth_cancelled' }, 'none'],
    [{ error: 'already_linked' }, 'already-linked'],
  ])('reports the connect outcome of %j', async (query, outcome) => {
    const { page } = await land(query, saved());

    expect(page.opened[0]?.connectOutcome).toBe(outcome);
  });

  // Back from the GitHub page lands here with no callback params. The application was saved for this
  // round trip moments before, so it comes back too, with no connect outcome to report.
  it('reopens the saved application on a landing without callback params, such as Back from GitHub', async () => {
    const { page, current } = await land({}, saved());

    expect(page.opened).toHaveLength(1);
    expect(page.opened[0]?.connectOutcome).toBe('none');
    expect(current()).toEqual({ tab: 'travel-funding' });
    expect(sessionStorage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY)).toBeNull();
  });

  it.each([
    ['nothing saved', null],
    ['an expired save', saved({ savedAt: Date.now() - TRAVEL_FUND_PENDING_APPLICATION_TTL_MS - 1 })],
    ["another applicant's save", saved({ ownerSub: 'auth0|someone-else' })],
  ])('leaves the page alone with %s', async (_label, application) => {
    const { page, navigate } = await land({ error: 'social_auth_failed' }, application);

    expect(page.opened).toHaveLength(0);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('MyEventsDashboardComponent — requests need no Salesforce ID lookup (#6983)', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    sessionStorage.clear();
  });

  it.each(['visa-letters', 'travel-funding'])('opens a %s deep link at once, without asking for a Salesforce ID', async (tab) => {
    const { page, current } = await land({ tab, event: 'evt-9' }, null);

    // The Salesforce ID is resolved only on the server, on submit, so nothing gates the dialog.
    TestBed.inject(HttpTestingController).expectNone('/api/user/salesforce-id');
    expect(page.opened).toEqual([undefined]);
    expect(current()).toEqual({ tab });
  });
});

describe('MyEventsDashboardComponent — Salesforce ID toast (#6983)', () => {
  // The message both request dialogs raise when submit returns 422 SALESFORCE_ID_NOT_FOUND.
  const missingSalesforceId: ToastMessageOptions = {
    key: MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY,
    severity: 'error',
    summary: 'Error',
    detail: MY_EVENTS_SALESFORCE_ID_MISSING_MESSAGE,
    data: { showSupport: true },
    closable: true,
    sticky: true,
  };

  it('keeps one sticky Contact Support toast across repeated submits, and shows it again once closed', async () => {
    const params = new BehaviorSubject<ParamMap>(convertToParamMap({}));
    TestBed.configureTestingModule({
      imports: [MyEventsDashboardComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { queryParamMap: params, snapshot: { queryParamMap: params.value } } },
        { provide: Router, useValue: { navigate: vi.fn(() => Promise.resolve(true)) } },
        { provide: UserService, useValue: { user: signal({ sub: OWNER }), impersonating: signal(false) } },
        { provide: IntercomService, useValue: {} },
        MessageService,
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    // Full render for the toast's DOM; the data-loading children are out of scope here.
    TestBed.overrideComponent(MyEventsDashboardComponent, {
      remove: { imports: [EventsListComponent, RecommendedEventsCardComponent, EventsTopBarComponent] },
      add: { schemas: [NO_ERRORS_SCHEMA] },
    });

    const fixture = TestBed.createComponent(MyEventsDashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const supportButtons = () => root.querySelectorAll('[data-testid="my-events-salesforce-error-contact-support"]');
    const messageService = TestBed.inject(MessageService);

    messageService.add(missingSalesforceId);
    messageService.add(missingSalesforceId);
    fixture.detectChanges();
    expect(supportButtons()).toHaveLength(1);

    messageService.clear(MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY);
    fixture.detectChanges();
    await fixture.whenStable();
    messageService.add(missingSalesforceId);
    fixture.detectChanges();
    expect(supportButtons()).toHaveLength(1);
  });
});

/** Stands in for the list: the page reads only these signals from it, and found it by the class token. */
@Component({ selector: 'lfx-events-list', template: '', providers: [{ provide: EventsListComponent, useExisting: EventsListStubComponent }] })
class EventsListStubComponent {
  public readonly registeredCount = signal(0);
  public readonly hasNoUpcomingRegistrations = signal(false);
  public readonly attendedCount = signal(0);
  public readonly nextEventName = signal('');
  public readonly eventsStatsLoading = signal(false);
  public readonly showFiltersBar = signal(false);
  public readonly upcomingRegisteredOnly = signal<boolean | null>(true);
}

@Component({ selector: 'lfx-recommended-events-card', template: '' })
class RecommendedEventsCardStubComponent {}

describe('MyEventsDashboardComponent — layout follows your registrations (#7701)', () => {
  async function renderPage(query: Params = {}) {
    const params = new BehaviorSubject<ParamMap>(convertToParamMap(query));
    TestBed.configureTestingModule({
      imports: [MyEventsDashboardComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { queryParamMap: params, snapshot: { queryParamMap: params.value } } },
        { provide: Router, useValue: { navigate: vi.fn(() => Promise.resolve(true)) } },
        { provide: UserService, useValue: { user: signal({ sub: OWNER }), impersonating: signal(false) } },
        { provide: IntercomService, useValue: {} },
        MessageService,
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    TestBed.overrideComponent(MyEventsDashboardComponent, {
      remove: { imports: [EventsListComponent, RecommendedEventsCardComponent, EventsTopBarComponent] },
      add: { imports: [EventsListStubComponent, RecommendedEventsCardStubComponent], schemas: [NO_ERRORS_SCHEMA] },
    });

    const fixture = TestBed.createComponent(MyEventsDashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const find = (testId: string) => root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    const list = fixture.debugElement.query(By.directive(EventsListStubComponent)).componentInstance as EventsListStubComponent;
    /** True when the registrations card comes before Recommended in the DOM, and so in focus order. */
    const registrationsFirst = () =>
      !!(find('events-main-card')!.compareDocumentPosition(find('recommended-events-section')!) & Node.DOCUMENT_POSITION_FOLLOWING);
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
    };
    return { find, list, registrationsFirst, settle };
  }

  it('leads with Recommended and one line about registrations when there are none', async () => {
    const { find, list, registrationsFirst, settle } = await renderPage();
    list.hasNoUpcomingRegistrations.set(true);
    await settle();

    expect(registrationsFirst()).toBe(false);
    expect(find('my-events-registrations-hint')?.textContent).toContain('Events you register for will appear here.');
    expect(find('my-events-upcoming-title')).toBeNull();
  });

  it('puts your upcoming events above Recommended once you have one', async () => {
    const { find, list, registrationsFirst, settle } = await renderPage();
    list.registeredCount.set(2);
    await settle();

    expect(registrationsFirst()).toBe(true);
    expect(find('my-events-upcoming-title')?.textContent).toContain('Your upcoming events');
    expect(find('my-events-registrations-hint')).toBeNull();
  });

  it('hides the reorderable blocks until the registration count settles', async () => {
    const { find, list, settle } = await renderPage();
    list.upcomingRegisteredOnly.set(null);
    await settle();
    expect(find('my-events-sections')?.classList).toContain('invisible');

    list.upcomingRegisteredOnly.set(true);
    await settle();
    expect(find('my-events-sections')?.classList).not.toContain('invisible');
  });

  it('claims nothing about registrations when the count is not known to be zero', async () => {
    const { find, registrationsFirst } = await renderPage();

    expect(registrationsFirst()).toBe(false);
    expect(find('my-events-registrations-hint')).toBeNull();
    expect(find('my-events-upcoming-title')).toBeNull();
  });

  it('keeps the order on another tab and hides Recommended and the heading there', async () => {
    const { find, list, registrationsFirst, settle } = await renderPage({ tab: 'past' });
    list.registeredCount.set(2);
    await settle();

    expect(registrationsFirst()).toBe(true);
    expect(find('recommended-events-section')?.classList).toContain('hidden');
    expect(find('my-events-upcoming-title')).toBeNull();
  });

  it('names the default tab Registered', () => {
    expect(MY_EVENTS_TABS.find((tab) => tab.id === 'upcoming')?.label).toBe('Registered');
  });
});
