// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { ORG_PROFILE_ACCOUNT_FIELD_STATES_UNAVAILABLE, ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE } from '@lfx-one/shared/constants';
import type { Account, CdpCompanyPage, OrgCanonicalRecord, OrgLensEmptyStateName } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgProfileService } from '@services/org-profile.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgProfileComponent } from './org-profile.component';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('OrgProfileComponent', () => {
  const record: OrgCanonicalRecord = {
    uid: '001Dn00000ExAmPleA',
    accountId: '001Dn00000ExAmPleA',
    name: 'Acme',
    description: null,
    website: null,
    primaryDomain: null,
    logoUrl: 'https://cdn.example.com/logo.png?v=1',
    industry: null,
    sector: null,
    numberOfEmployees: null,
    crunchBaseUrl: null,
    updatedAt: null,
    parentUid: null,
    isMember: true,
  };
  const cdpRecord: OrgCanonicalRecord = {
    uid: CDP_ID,
    accountId: CDP_ID,
    name: 'CDP Co',
    description: null,
    website: null,
    primaryDomain: null,
    logoUrl: 'https://cdn.example.com/cdp.png',
    industry: null,
    sector: null,
    numberOfEmployees: null,
    crunchBaseUrl: null,
    updatedAt: null,
    parentUid: null,
    slug: null,
    isMember: false,
    companyKind: 'cdp',
    fieldStates: ORG_PROFILE_ACCOUNT_FIELD_STATES_UNAVAILABLE,
    cdpFacts: { topProjectName: 'Kubernetes', topProjectState: 'measured', lastActiveMonth: '2026-10', lastActiveState: 'measured' },
  };
  const selectedAccount = signal<Account>({
    accountId: record.uid,
    accountName: record.name,
    membershipTier: '',
    uid: record.uid,
  });

  let fixture: ComponentFixture<OrgProfileComponent>;
  let updateCanonicalRecord: ReturnType<typeof vi.fn>;
  let getCanonicalRecord: ReturnType<typeof vi.fn>;
  let getAddresses: ReturnType<typeof vi.fn>;
  let canEditSelected: ReturnType<typeof signal<boolean>>;
  let cdpContext: CdpCompanyContextService;
  const pageState = signal<OrgLensEmptyStateName | null>(null);

  async function configure(): Promise<void> {
    updateCanonicalRecord = vi.fn();
    getCanonicalRecord = vi.fn(() => of(record));
    getAddresses = vi.fn(() => of(null));
    canEditSelected = signal(false);
    pageState.set(null);

    await TestBed.configureTestingModule({
      imports: [OrgProfileComponent],
      providers: [
        provideRouter([]),
        {
          provide: AccountContextService,
          useValue: { selectedAccount, updateCanonicalRecord },
        },
        { provide: OrgProfileService, useValue: { getCanonicalRecord, getAddresses } },
        { provide: OrgRoleGrantsService, useValue: { writerSet: signal(new Set<string>()), correlationId: signal(null) } },
        { provide: OrgEditAccessService, useValue: { canEditSelected } },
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
      ],
    }).compileComponents();

    cdpContext = TestBed.inject(CdpCompanyContextService);
  }

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(OrgProfileComponent);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function openAccount(): Promise<void> {
    TestBed.resetTestingModule();
    selectedAccount.set({ accountId: record.uid, accountName: record.name, membershipTier: '', uid: record.uid });
    await configure();
    await create();
  }

  describe('account company', () => {
    beforeEach(async () => {
      await openAccount();
    });

    it('patches the local record and propagates it to AccountContextService without leaving edit mode', () => {
      const updated = { ...record, logoUrl: 'https://cdn.example.com/logo.png?v=2' };
      fixture.componentInstance['editMode'].set(true);

      fixture.componentInstance['onLogoUpdated'](updated);

      expect(fixture.componentInstance['record']()).toEqual(updated);
      expect(updateCanonicalRecord).toHaveBeenCalledWith(updated);
      // A logo upload saves independently of the form's Save/Cancel, so it must not kick the user out.
      expect(fixture.componentInstance['editMode']()).toBe(true);
    });

    it('renders only the page-level empty state for a contractor without a grant', async () => {
      pageState.set('contractor-no-grant');
      fixture.detectChanges();
      await fixture.whenStable();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('[data-testid="org-profile-no-access-state"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="org-profile-summary-card"]')).toBeNull();
      expect(el.querySelector('[data-testid="org-profile-name"]')).toBeNull();
    });

    it('shows "No logo" instead of an initials avatar when the org has no logo', async () => {
      fixture.componentInstance['record'].set({ ...record, logoUrl: null });
      fixture.detectChanges();
      await fixture.whenStable();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('[data-testid="org-profile-logo-empty"]')?.textContent?.trim()).toBe('No logo');
      expect(el.querySelector('[data-testid="org-profile-logo-image"]')).toBeNull();
    });
  });

  describe('CDP company', () => {
    const page: CdpCompanyPage = {
      state: 'ok',
      company: { cdpId: CDP_ID, name: 'CDP Co', topProjectName: 'Kubernetes', lastActiveMonth: '2026-10', creditEligible: true },
      sections: [],
    };

    async function openCdp(error?: unknown): Promise<void> {
      TestBed.resetTestingModule();
      selectedAccount.set({ accountId: '001Dn00000ExAmPleA', accountName: 'Selected Account', membershipTier: '', uid: '001Dn00000ExAmPleA' });
      await configure();
      getCanonicalRecord.mockReturnValue(error ? throwError(() => error) : of(cdpRecord));
      getAddresses.mockReturnValue(of({ primaryAddress: null, billingAddress: null, fieldStates: ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE }));
      canEditSelected.set(true);
      cdpContext.enter(CDP_ID);
      cdpContext.settle(CDP_ID, page);
      await create();
    }

    it('reads the profile by CDP id, never the selected account id, and shows no Edit', async () => {
      await openCdp();

      expect(getCanonicalRecord.mock.calls.map(([key]) => key)).toEqual([CDP_ID]);
      expect(getAddresses).toHaveBeenCalledWith(CDP_ID);
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('[data-testid="org-profile-name"]')?.textContent?.trim()).toBe('CDP Co');
      expect(el.querySelector('[data-testid="org-profile-edit-button"]')).toBeNull();
      expect(el.querySelector('[data-testid="org-profile-edit"]')).toBeNull();
      expect(el.querySelector('[data-testid="org-profile-website-icon-link"]')).toBeNull();
      expect(el.querySelector('[data-testid="org-profile-crunchbase-icon-link"]')).toBeNull();
    });

    it('shows CDP facts, marks account fields unavailable and labels the company', async () => {
      await openCdp();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('[data-testid="org-profile-no-linked-account-label"]')?.textContent?.trim()).toBe('No linked company account');
      expect(el.querySelector('[data-testid="org-profile-no-linked-account-notice"]')?.textContent).toContain('No linked company account');
      expect(el.querySelector('[data-testid="org-profile-description"]')?.textContent?.trim()).toBe('Not available');
      expect(el.querySelector('[data-testid="org-profile-meta-website-unavailable"]')?.textContent?.trim()).toBe('Not available');
      expect(el.querySelector('[data-testid="org-profile-meta-employees"]')?.textContent).toContain('Not available');
      expect(el.querySelector('[data-testid="org-profile-meta-industry"]')?.textContent).toContain('Not available');
      expect(el.querySelector('[data-testid="org-profile-meta-sector"]')?.textContent).toContain('Not available');
      expect(el.querySelector('[data-testid="org-profile-last-updated-unavailable"]')?.textContent?.trim()).toBe('Not available');
      expect(el.querySelector('[data-testid="org-profile-billing-address-unavailable"]')?.textContent?.trim()).toBe('Not available');
      expect(el.querySelector('[data-testid="org-profile-cdp-top-project"]')?.textContent).toContain('Kubernetes');
      expect(el.querySelector('[data-testid="org-profile-cdp-last-active"]')?.textContent).toContain('October 2026');
    });

    it('ignores the account page-level empty state on a CDP route', async () => {
      await openCdp();
      pageState.set('contractor-no-grant');
      fixture.detectChanges();
      await fixture.whenStable();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('[data-testid="org-profile-no-access-state"]')).toBeNull();
      expect(el.querySelector('[data-testid="org-profile-summary-card"]')).not.toBeNull();
    });

    it.each([
      [new HttpErrorResponse({ status: 404, error: { code: 'NOT_FOUND' } }), 'no-company'],
      [new HttpErrorResponse({ status: 503, error: { code: 'ROLE_GRANTS_UNAVAILABLE' } }), 'section-could-not-verify'],
      [new HttpErrorResponse({ status: 503, error: { code: 'SECTION_COULD_NOT_LOAD' } }), 'section-could-not-load'],
    ])('renders the shared Company Lens empty state for a failed CDP profile read (%#)', async (error, expectedState) => {
      await openCdp(error);

      const state = fixture.nativeElement.querySelector('[data-testid="org-profile-cdp-error-state"]') as HTMLElement | null;
      expect(state).not.toBeNull();
      expect(state?.getAttribute('data-state')).toBe(expectedState);
    });
  });
});
