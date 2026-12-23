// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { Account, OrgLensEmptyStateName, OrgMembershipDetailResponse } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgLensMembershipsService } from '@services/org-lens-memberships.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { OrgMembershipDetailComponent } from './org-membership-detail.component';

function detailResponse(): OrgMembershipDetailResponse {
  return {
    foundation: {
      foundationId: 'f-1',
      foundationName: 'Cloud Native Computing Foundation',
      foundationLogo: null,
      membershipTier: 'Platinum',
      tierStartDate: '2024-01-01',
      tierEndDate: '2025-01-01',
      memberSince: '2020-01-01',
      status: 'active',
    },
    keyContacts: [],
  };
}

// <lfx-person-detail-drawer /> is unconditionally mounted and reads this full signal surface.
function personDrawerStub() {
  return {
    isOpen: signal(false),
    activeContext: signal(null),
    activeTab: signal('events'),
    loading: signal(false),
    error: signal(false),
    emailError: signal(false),
    emailsLoading: signal(false),
    companyEmailsUnavailableReason: signal(null),
    companyEmailsResolved: signal(false),
    detail: signal(null),
    companyEmails: signal([]),
    open: vi.fn(),
    close: vi.fn(),
    setTab: vi.fn(),
  };
}

async function render(detail = detailResponse(), drawer = personDrawerStub(), writes: Partial<OrgLensMembershipsService> = {}) {
  const pageState = signal<OrgLensEmptyStateName | null>(null);
  const selectedAccount = signal<Account>({ accountId: 'acc-1', accountName: 'Acme Motors, Inc.', membershipTier: '', uid: 'org-uid-1', slug: 'acme' });

  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [OrgMembershipDetailComponent],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { fragment: null }, fragment: of(null), paramMap: of(convertToParamMap({ foundationSlug: 'cncf' })) },
      },
      { provide: AccountContextService, useValue: { selectedAccount } },
      { provide: OrgLensNavigationService, useValue: { orgLensLink: (...segments: string[]) => ['/company', ...segments] } },
      { provide: OrgRoleGrantsService, useValue: { correlationId: signal(null) } },
      { provide: OrgEditAccessService, useValue: { canEditSelected: signal(false) } },
      {
        provide: OrgLensEmptyStateService,
        useValue: {
          pageState,
          hasPageState: computed(() => pageState() !== null),
          employerName: signal(null),
          pageReady: signal(true),
          settled: signal(true),
          retrying: signal(false),
          retry: vi.fn(),
        },
      },
      { provide: OrgLensMembershipsService, useValue: { getMembershipDetail: () => of(detail), ...writes } },
      { provide: PersonDetailDrawerService, useValue: drawer },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(OrgMembershipDetailComponent);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, pageState };
}

function has(fixture: ComponentFixture<OrgMembershipDetailComponent>, testid: string): boolean {
  return !!fixture.nativeElement.querySelector(`[data-testid="${testid}"]`);
}

describe('OrgMembershipDetailComponent', () => {
  it('opens a key contact with no LF username with their record id, so the drawer can look up its email', async () => {
    const drawer = personDrawerStub();
    const person = {
      personId: 'a0F000000000001AAA',
      firstName: 'Accounts',
      lastName: 'Desk',
      fullName: 'Accounts Desk',
      email: 'ap@acme.example',
      jobTitle: null,
      initials: 'AD',
      username: null,
    };
    const billing = { contactType: 'billing' as const, contactTypeLabel: 'Billing Contact', minContacts: 1, maxContacts: 1, people: [person] };
    const { fixture } = await render({ ...detailResponse(), keyContacts: [billing] }, drawer);

    fixture.nativeElement.querySelector(`[data-testid="membership-detail-key-contacts-person-${person.personId}"]`).click();

    expect(drawer.open).toHaveBeenCalledWith(expect.objectContaining({ keyContactIds: [person.personId] }));
  });

  it('does not look up a just-replaced contact by record id, which the index may still map to the previous person', async () => {
    const drawer = personDrawerStub();
    const before = {
      personId: 'a0F000000000001AAA',
      firstName: 'Old',
      lastName: 'Holder',
      fullName: 'Old Holder',
      email: 'old@acme.example',
      jobTitle: null,
      initials: 'OH',
      username: 'old-holder',
    };
    const after = { ...before, firstName: 'New', lastName: 'Holder', fullName: 'New Holder', email: 'new@acme.example', username: null };
    const billing = { contactType: 'billing' as const, contactTypeLabel: 'Billing Contact', minContacts: 1, maxContacts: 1, people: [before] };
    const { fixture } = await render({ ...detailResponse(), keyContacts: [billing] }, drawer, {
      replaceKeyContact: () => of({ contact: { ...billing, people: [after] } }),
    });

    await fixture.componentInstance['performWrite']({
      kind: 'replace',
      event: { contactType: 'billing', contactTypeLabel: 'Billing Contact', editingPersonId: before.personId, person: after },
    });
    fixture.detectChanges();
    fixture.nativeElement.querySelector(`[data-testid="membership-detail-key-contacts-person-${after.personId}"]`).click();

    expect(drawer.open).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Holder', keyContactIds: [] }));
  });

  it('replaces the membership detail with the contractor-no-grant state', async () => {
    const { fixture, pageState } = await render();
    expect(has(fixture, 'membership-detail-foundation-name')).toBe(true);

    pageState.set('contractor-no-grant');
    fixture.detectChanges();

    expect(has(fixture, 'org-membership-detail-no-access-state')).toBe(true);
    expect(has(fixture, 'membership-detail-foundation-name')).toBe(false);
    expect(has(fixture, 'membership-detail-back-link')).toBe(false);
    expect(has(fixture, 'membership-detail-loading')).toBe(false);
  });
});
