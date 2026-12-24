// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PersonDetailDrawerComponent } from '@components/person-detail-drawer/person-detail-drawer.component';
import type { OrgLensEmptyStateName } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { MessageService } from 'primeng/api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AllEmployeesComponent } from './components/all-employees/all-employees.component';
import { TraineesComponent } from './components/trainees/trainees.component';
import { OrgPeopleComponent } from './org-people.component';

// The shared drawer is mounted unconditionally and pulls HttpClient/feature flags; it is not under test here.
@Component({ selector: 'lfx-person-detail-drawer', template: '' })
class PersonDetailDrawerStubComponent {}

// The default tab fetches its own data; only the page shell is under test.
@Component({ selector: 'lfx-org-people-all-employees', template: '' })
class AllEmployeesStubComponent {}

@Component({ selector: 'lfx-org-people-trainees', template: '' })
class TraineesStubComponent {}

describe('OrgPeopleComponent', () => {
  const pageState = signal<OrgLensEmptyStateName | null>(null);
  const settled = signal(true);
  const selectedAccount = signal({ uid: '001Dn00000ExAmPleA', accountName: 'Acme' });
  let fixture: ComponentFixture<OrgPeopleComponent>;

  beforeEach(async () => {
    pageState.set(null);
    settled.set(true);
    selectedAccount.set({ uid: '001Dn00000ExAmPleA', accountName: 'Acme' });

    await TestBed.configureTestingModule({
      imports: [OrgPeopleComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: AccountContextService, useValue: { selectedAccount, isRollUp: computed(() => selectedAccount().uid.startsWith('family-')) } },
        { provide: OrgRoleGrantsService, useValue: { correlationId: signal(null) } },
        {
          provide: OrgLensEmptyStateService,
          useValue: {
            pageState,
            hasPageState: computed(() => pageState() !== null),
            employerName: signal(null),
            pageReady: signal(true),
            settled,
            retrying: signal(false),
            retry: vi.fn(),
          },
        },
      ],
    })
      .overrideComponent(OrgPeopleComponent, {
        remove: { imports: [PersonDetailDrawerComponent, AllEmployeesComponent, TraineesComponent] },
        add: { imports: [PersonDetailDrawerStubComponent, AllEmployeesStubComponent, TraineesStubComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(OrgPeopleComponent);
  });

  it('renders only the page-level empty state for a contractor without a grant', async () => {
    pageState.set('contractor-no-grant');
    fixture.detectChanges();
    await fixture.whenStable();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="org-people-no-access-state"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-people-tab-bar"]')).toBeNull();
    // The page-level state never names the selected organization.
    expect(el.querySelector('[data-testid="org-people-title"]')?.textContent?.trim()).toBe('People');
  });

  it('shows a skeleton and an organization-free title while the classifier is settling', async () => {
    settled.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="org-people-skeleton"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-people-tab-bar-skeleton"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-people-tab-bar"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-people-title"]')?.textContent).not.toContain('Acme');
  });

  it('names the organization in the title once the content renders', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="org-people-skeleton"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-people-tab-bar"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-people-title"]')?.textContent).toContain('Acme');
  });

  // Every People tab with a range reads `?range=`; switching tabs keeps it (and any other shared param) in the URL.
  it('keeps the range in the URL when switching tabs', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?range=90d&projectScope=lf');
    fixture.detectChanges();
    await fixture.whenStable();

    (fixture.componentInstance as unknown as { switchTab(tabId: string): void }).switchTab('training');
    await fixture.whenStable();

    expect(router.url).toBe('/?range=90d&projectScope=lf&tab=training');
  });

  describe('in a family roll-up (lfx-self-serve#6677)', () => {
    beforeEach(() => {
      selectedAccount.set({ uid: 'family-001000000000000AAA', accountName: 'Acme' });
    });

    it('shows only the All Employees content, with no tab bar', async () => {
      fixture.detectChanges();
      await fixture.whenStable();

      const el: HTMLElement = fixture.nativeElement;
      const panel = el.querySelector('[data-testid="org-people-panel-all"]');
      expect(el.querySelector('[data-testid="org-people-tab-bar"]')).toBeNull();
      expect(panel?.querySelector('lfx-org-people-all-employees')).not.toBeNull();
      expect(panel?.getAttribute('role')).toBeNull();
      expect(panel?.getAttribute('aria-labelledby')).toBeNull();
    });

    it('opens All Employees from a link to another tab', async () => {
      await TestBed.inject(Router).navigateByUrl('/?tab=training');
      fixture.detectChanges();
      await fixture.whenStable();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('[data-testid="org-people-panel-all"] lfx-org-people-all-employees')).not.toBeNull();
      expect(el.querySelector('lfx-org-people-trainees')).toBeNull();
    });

    it('leaves the tab row out of the skeleton', async () => {
      settled.set(false);
      fixture.detectChanges();
      await fixture.whenStable();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('[data-testid="org-people-skeleton"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="org-people-tab-bar-skeleton"]')).toBeNull();
    });
  });

  describe('on a CDP company (lfx-self-serve#6611)', () => {
    const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

    beforeEach(() => {
      const cdp = TestBed.inject(CdpCompanyContextService);
      cdp.enter(CDP_ID);
      cdp.settle(CDP_ID, { state: 'ok', company: { cdpId: CDP_ID, name: 'Acme Motors', lastActiveMonth: '2026-11', creditEligible: true }, sections: [] });
    });

    for (const tab of ['contacts', 'access']) {
      it(`shows the unavailable state, not an empty list, on the ${tab} tab`, async () => {
        await TestBed.inject(Router).navigateByUrl(`/?tab=${tab}`);
        fixture.detectChanges();
        await fixture.whenStable();

        const el: HTMLElement = fixture.nativeElement;
        expect(el.querySelector('[data-testid="org-people-cdp-unavailable-state"]')).not.toBeNull();
        expect(el.querySelector('lfx-org-people-key-contacts, lfx-org-lens-access')).toBeNull();
      });
    }
  });
});
