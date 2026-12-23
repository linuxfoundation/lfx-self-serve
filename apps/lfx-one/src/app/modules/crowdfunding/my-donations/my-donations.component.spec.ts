// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY_DONATION_STATS, EMPTY_MY_DONATIONS, EMPTY_RECURRING_DONATIONS } from '@lfx-one/shared/constants';
import { FundType } from '@lfx-one/shared/enums';
import { MyDonation, RecurringDonation } from '@lfx-one/shared/interfaces';
import { CrowdfundingService } from '@app/shared/services/crowdfunding.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MyDonationsComponent } from './my-donations.component';

const SUBSCRIPTION_ID = 'synthetic-subscription-1';

function row(overrides: Partial<MyDonation>): MyDonation {
  return {
    id: 'synthetic-row',
    donorType: 'member',
    amountCents: 1000,
    date: Date.UTC(2026, 9, 1),
    initiativeName: 'Synthetic Fund',
    recurring: false,
    anonymous: false,
    ...overrides,
  };
}

function subscription(): RecurringDonation {
  return {
    id: SUBSCRIPTION_ID,
    name: 'Synthetic Fund',
    icon: '',
    status: 'active',
    amount: 10,
    billingDescription: 'monthly',
    startDate: '2026-10-01',
    initiativeSlug: 'synthetic-fund',
    totalContributed: 20,
    fundType: FundType.GENERAL_FUND,
    anonymous: false,
  };
}

interface MyDonationsInternals {
  donationHistory(): MyDonation[];
  recurringDonations(): RecurringDonation[];
  onToggleDonationAnonymity(donation: MyDonation): void;
  onToggleRecurringAnonymity(donation: RecurringDonation): void;
}

describe('MyDonationsComponent donor anonymity (lfx-crowdfunding#466)', () => {
  let fixture: ComponentFixture<MyDonationsComponent>;
  let service: Record<string, ReturnType<typeof vi.fn>>;
  let messages: { add: ReturnType<typeof vi.fn> };
  const rows = [
    row({ id: 'charge-1', recurring: true, subscriptionId: SUBSCRIPTION_ID }),
    row({ id: 'charge-2', recurring: true, subscriptionId: SUBSCRIPTION_ID }),
    row({ id: 'one-time', donationId: 'synthetic-donation-1' }),
  ];

  const component = (): MyDonationsInternals => fixture.componentInstance as unknown as MyDonationsInternals;

  beforeEach(async () => {
    service = {
      getMyPaymentMethod: vi.fn(() => of(null)),
      getMyDonationStats: vi.fn(() => of(EMPTY_DONATION_STATS)),
      getMyRecurringDonations: vi.fn(() => of({ ...EMPTY_RECURRING_DONATIONS, data: [subscription()], total: 1 })),
      getMyDonations: vi.fn(() => of({ ...EMPTY_MY_DONATIONS, data: rows, total: rows.length })),
      updateSubscriptionAnonymity: vi.fn((id: string, anonymous: boolean) => of({ id, anonymous })),
      updateDonationAnonymity: vi.fn((id: string, anonymous: boolean) => of({ id, anonymous })),
    };
    messages = { add: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [MyDonationsComponent],
      providers: [
        { provide: CrowdfundingService, useValue: service },
        { provide: MessageService, useValue: messages },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: ActivatedRoute, useValue: { fragment: of(null) } },
      ],
    })
      .overrideComponent(MyDonationsComponent, { set: { imports: [], template: '' } })
      .compileComponents();
    fixture = TestBed.createComponent(MyDonationsComponent);
    await fixture.whenStable();
  });

  it('hides the name on every charge of a subscription and on its recurring entry', () => {
    component().onToggleDonationAnonymity(component().donationHistory()[0]);

    expect(service['updateSubscriptionAnonymity']).toHaveBeenCalledWith(SUBSCRIPTION_ID, true);
    expect(
      component()
        .donationHistory()
        .map((d) => d.anonymous)
    ).toEqual([true, true, false]);
    expect(component().recurringDonations()[0].anonymous).toBe(true);
    expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
  });

  it('changes a one-time donation by its CF donation id, leaving the subscription alone', () => {
    component().onToggleDonationAnonymity(component().donationHistory()[2]);

    expect(service['updateDonationAnonymity']).toHaveBeenCalledWith('synthetic-donation-1', true);
    expect(service['updateSubscriptionAnonymity']).not.toHaveBeenCalled();
    expect(
      component()
        .donationHistory()
        .map((d) => d.anonymous)
    ).toEqual([false, false, true]);
  });

  it('shows the name again from the recurring list', () => {
    component().onToggleRecurringAnonymity(component().recurringDonations()[0]);
    component().onToggleRecurringAnonymity(component().recurringDonations()[0]);

    expect(service['updateSubscriptionAnonymity']).toHaveBeenNthCalledWith(2, SUBSCRIPTION_ID, false);
    expect(component().recurringDonations()[0].anonymous).toBe(false);
  });

  it('keeps the setting and shows an error toast when the save fails', () => {
    service['updateDonationAnonymity'].mockReturnValueOnce(throwError(() => new Error('boom')));
    component().onToggleDonationAnonymity(component().donationHistory()[2]);

    expect(component().donationHistory()[2].anonymous).toBe(false);
    expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });
});

/** Runs the real component's logic without its template, for the deep-link tests (which never read the component DOM). */
@Component({ selector: 'lfx-my-donations-state-only', template: '', providers: [ConfirmationService] })
class StateOnlyMyDonationsComponent extends MyDonationsComponent {}

describe('MyDonationsComponent Payment Methods deep link (lfx-crowdfunding#512)', () => {
  let section: HTMLElement;
  let scrollIntoView: ReturnType<typeof vi.fn>;
  let donations$: Subject<typeof EMPTY_MY_DONATIONS>;

  const create = async (fragment: string | null): Promise<ComponentFixture<StateOnlyMyDonationsComponent>> => {
    await TestBed.configureTestingModule({
      imports: [StateOnlyMyDonationsComponent],
      providers: [
        {
          provide: CrowdfundingService,
          useValue: {
            getMyPaymentMethod: vi.fn(() => of(null)),
            getMyDonationStats: vi.fn(() => of(EMPTY_DONATION_STATS)),
            getMyRecurringDonations: vi.fn(() => of(EMPTY_RECURRING_DONATIONS)),
            getMyDonations: vi.fn(() => donations$),
          },
        },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: ActivatedRoute, useValue: { fragment: of(fragment) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(StateOnlyMyDonationsComponent);
    await fixture.whenStable();
    return fixture;
  };

  beforeEach(() => {
    donations$ = new Subject();
    section = document.createElement('div');
    section.id = 'payment-methods';
    scrollIntoView = vi.fn();
    section.scrollIntoView = scrollIntoView as unknown as HTMLElement['scrollIntoView'];
    document.body.appendChild(section);
  });

  afterEach(() => section.remove());

  it('scrolls to Payment Methods only once the page has loaded', async () => {
    const fixture = await create('payment-methods');
    expect(scrollIntoView).not.toHaveBeenCalled();

    donations$.next(EMPTY_MY_DONATIONS);
    TestBed.tick();
    await fixture.whenStable();

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it.each([null, 'donation-history'])('does not scroll for the fragment %s', async (fragment) => {
    const fixture = await create(fragment);

    donations$.next(EMPTY_MY_DONATIONS);
    TestBed.tick();
    await fixture.whenStable();

    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
