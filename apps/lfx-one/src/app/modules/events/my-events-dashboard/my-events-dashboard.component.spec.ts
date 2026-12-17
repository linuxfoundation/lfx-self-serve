// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, NavigationExtras, ParamMap, Params, Router } from '@angular/router';
import { UserService } from '@app/shared/services/user.service';
import { TRAVEL_FUND_PENDING_APPLICATION_KEY, TRAVEL_FUND_PENDING_APPLICATION_TTL_MS } from '@lfx-one/shared/constants';
import { TravelFundAboutMe, TravelFundPendingApplication, TravelFundRestoredApplication } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
