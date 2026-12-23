// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FundType } from '@lfx-one/shared/enums';
import { RecurringDonation, RecurringDonationStatus } from '@lfx-one/shared/interfaces';
import { MenuItem } from 'primeng/api';
import { beforeEach, describe, expect, it } from 'vitest';

import { RecurringDonationsListComponent } from './recurring-donations-list.component';

const STATUSES: RecurringDonationStatus[] = ['active', 'past_due', 'pending', 'paused', 'canceled', 'inactive'];

function subscription(status: RecurringDonationStatus): RecurringDonation {
  return {
    id: `synthetic-subscription-${status}`,
    name: `Synthetic Fund ${status}`,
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

interface ListInternals {
  donationsWithMenuItems(): { donation: RecurringDonation; menuItems: MenuItem[] }[];
}

describe('RecurringDonationsListComponent status (lfx-crowdfunding#512)', () => {
  let fixture: ComponentFixture<RecurringDonationsListComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const menuLabels = (status: RecurringDonationStatus): (string | undefined)[] =>
    (fixture.componentInstance as unknown as ListInternals)
      .donationsWithMenuItems()
      .find((e) => e.donation.status === status)
      ?.menuItems.map((item) => item.label) ?? [];

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RecurringDonationsListComponent] }).compileComponents();
    fixture = TestBed.createComponent(RecurringDonationsListComponent);
    fixture.componentRef.setInput('donations', STATUSES.map(subscription));
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it.each([
    ['active', 'Active'],
    ['past_due', 'Past due'],
    ['pending', 'Pending'],
    ['paused', 'Paused'],
    ['canceled', 'Canceled'],
    ['inactive', 'Inactive'],
  ] as const)('labels a %s subscription "%s"', (status, label) => {
    expect(el().querySelector(`[data-testid="recurring-status-synthetic-subscription-${status}"]`)?.textContent?.trim()).toBe(label);
  });

  it.each(['active', 'past_due', 'pending', 'paused'] as const)('offers Cancel on a %s subscription', (status) => {
    expect(menuLabels(status)).toEqual(['Hide my name', 'Cancel']);
  });

  it.each(['canceled', 'inactive'] as const)('offers only name visibility on a %s subscription, never Cancel', (status) => {
    expect(menuLabels(status)).toEqual(['Hide my name']);
  });

  it('shows a next charge date only on the active subscription', () => {
    const nextCharges = Array.from(el().querySelectorAll('p')).filter((p) => p.textContent?.includes('Next charge'));
    expect(nextCharges).toHaveLength(1);
    expect(nextCharges[0].closest('[data-testid="recurring-card-synthetic-subscription-active"]')).not.toBeNull();
  });
});
