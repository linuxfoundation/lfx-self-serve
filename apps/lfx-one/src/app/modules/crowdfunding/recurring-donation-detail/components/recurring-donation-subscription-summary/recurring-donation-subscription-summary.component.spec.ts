// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FundType } from '@lfx-one/shared/enums';
import { RecurringDonation, RecurringDonationStatus } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { RecurringDonationSubscriptionSummaryComponent } from './recurring-donation-subscription-summary.component';

function subscription(status: RecurringDonationStatus): RecurringDonation {
  return {
    id: 'synthetic-subscription-1',
    name: 'Synthetic Fund',
    icon: '',
    status,
    amount: 10,
    billingDescription: 'monthly',
    startDate: '2026-10-01',
    nextChargeDate: '2026-12-01',
    initiativeSlug: 'synthetic-fund',
    totalContributed: 20,
    fundType: FundType.GENERAL_FUND,
    anonymous: false,
  };
}

describe('RecurringDonationSubscriptionSummaryComponent status (lfx-crowdfunding#512)', () => {
  let fixture: ComponentFixture<RecurringDonationSubscriptionSummaryComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null => el().querySelector(`[data-testid="${id}"]`);

  const render = async (status: RecurringDonationStatus): Promise<void> => {
    fixture.componentRef.setInput('donation', subscription(status));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecurringDonationSubscriptionSummaryComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(RecurringDonationSubscriptionSummaryComponent);
  });

  it.each([
    ['active', 'Active', true],
    ['past_due', 'Past due', true],
    ['pending', 'Pending', true],
    ['paused', 'Paused', true],
    ['canceled', 'Canceled', false],
    ['inactive', 'Inactive', false],
  ] as const)('shows %s as "%s", with Cancel offered: %s', async (status, label, cancelable) => {
    await render(status);

    expect(byTestId(`status-badge-${status}`)?.textContent?.trim()).toBe(label);
    expect(byTestId('cancel-btn') !== null).toBe(cancelable);
  });

  it('shows the next charge date for an active subscription', async () => {
    await render('active');

    expect(byTestId('next-charge')).not.toBeNull();
    expect(byTestId('other-status')).toBeNull();
  });

  it.each([
    ['past_due', 'Past due'],
    ['pending', 'Pending'],
    ['inactive', 'Inactive'],
  ] as const)('shows %s as a status, with no next charge or paused date', async (status, label) => {
    await render(status);

    expect(byTestId('next-charge')).toBeNull();
    expect(byTestId('paused-since')).toBeNull();
    expect(byTestId('other-status')?.textContent).toContain(label);
  });

  it('tells a past-due donor to update their card, linking to Payment Methods', async () => {
    await render('past_due');

    expect(byTestId('past-due-note')?.textContent).toContain("didn't go through");
    expect(byTestId('past-due-payment-methods-link')?.getAttribute('href')).toBe('/crowdfunding/donations#payment-methods');
  });

  it('shows no past-due note for any other status', async () => {
    for (const status of ['active', 'pending', 'paused', 'canceled', 'inactive'] as const) {
      await render(status);
      expect(byTestId('past-due-note')).toBeNull();
    }
  });
});
