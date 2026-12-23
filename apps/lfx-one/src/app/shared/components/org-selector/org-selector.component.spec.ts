// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { CDP_COMPANY_SEARCH_DEBOUNCE_MS, ORG_ROLLUP_SELECTED_EVENT, ROLLUP_ACCOUNT_NAME } from '@lfx-one/shared/constants';
import { Account, DisplayOrgItem, OrgItem, OrgRelatedCompanyRow, OrgRollUpFamily, OrgRollUpSetOrg, OrgSelectorRow } from '@lfx-one/shared/interfaces';
import { isOrgRollUpSegment, orgRollUpAccount } from '@lfx-one/shared/utils';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { CdpCompanyService } from '@services/cdp-company.service';
import { LensService } from '@services/lens.service';
import { OrgClaOnlyAccessService } from '@services/org-cla-only-access.service';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgNavigationService } from '@services/org-navigation.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { PlausibleService } from '@services/plausible.service';
import { SegmentService } from '@services/segment.service';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgSelectorComponent } from './org-selector.component';

// CDP search stays off here — the selector never asks unless the audience is `available`.
const cdpCompanyServiceStub = { availability: () => of('unavailable'), search: () => of({ items: [] }) };

/**
 * What a pick in the selector does to the selection and to the address (spec 050 US2 — FR-013,
 * FR-014, FR-022). The three cases are the three branches of `selectItem`: another organization,
 * the same organization on an ordinary page, and the same organization on the not-found dead end.
 */
describe('OrgSelectorComponent.selectItem', () => {
  const UID_A = '0014100000MgaAAAAA';
  const UID_B = '0014100000MgbBBBBB';
  const acme: Account = { accountId: UID_A, accountName: 'Acme', membershipTier: '', uid: UID_A, slug: 'acme-inc' };
  const rowA: OrgItem = { uid: UID_A, accountId: UID_A, name: 'Acme', logoUrl: null, slug: 'acme-inc' };
  const rowB: OrgItem = { uid: UID_B, accountId: UID_B, name: 'Beta', logoUrl: null, slug: 'beta-llc' };

  let selectedAccount: WritableSignal<Account>;
  let setAccount: ReturnType<typeof vi.fn>;
  let refreshCanonicalRecord: ReturnType<typeof vi.fn>;
  let navigateToSelectedOrg: ReturnType<typeof vi.fn>;
  let isOnNotFound: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<OrgSelectorComponent>;
  let retrying: WritableSignal<boolean>;
  let familiesLoading: WritableSignal<boolean>;
  let retry: ReturnType<typeof vi.fn>;
  let resetAndReload: ReturnType<typeof vi.fn>;
  let refreshList: ReturnType<typeof vi.fn>;
  let previewingMenuLens: WritableSignal<boolean>;
  let noteAddressed: ReturnType<typeof vi.fn>;
  let noteViewModeAddressed: ReturnType<typeof vi.fn>;
  let noteFullAccessAddressed: ReturnType<typeof vi.fn>;
  let plausibleTrack: ReturnType<typeof vi.fn>;
  let segmentTrack: ReturnType<typeof vi.fn>;

  const pick = (item: OrgItem): void => (fixture.componentInstance as unknown as { selectItem(item: OrgItem): void }).selectItem(item);

  beforeEach(async () => {
    selectedAccount = signal<Account>(acme);
    setAccount = vi.fn((account: Account) => selectedAccount.set(account));
    refreshCanonicalRecord = vi.fn(() => Promise.resolve());
    navigateToSelectedOrg = vi.fn();
    isOnNotFound = vi.fn(() => false);
    retrying = signal(false);
    familiesLoading = signal(false);
    retry = vi.fn();
    resetAndReload = vi.fn();
    refreshList = vi.fn();
    previewingMenuLens = signal(false);
    noteAddressed = vi.fn();
    noteViewModeAddressed = vi.fn();
    noteFullAccessAddressed = vi.fn();
    plausibleTrack = vi.fn();
    segmentTrack = vi.fn();
    const empty = signal(new Set<string>());

    await TestBed.configureTestingModule({
      imports: [OrgSelectorComponent],
      providers: [
        provideNoopAnimations(),
        { provide: CdpCompanyService, useValue: cdpCompanyServiceStub },
        { provide: OrgClaOnlyAccessService, useValue: { noteAddressed, isClaOnly: () => false } },
        {
          provide: OrgLensViewModeService,
          useValue: { noteAddressed: noteViewModeAddressed, noteFullAccessAddressed, isEmployeeView: signal(false), isFullAccessReader: signal(false) },
        },
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount,
            setAccount,
            refreshCanonicalRecord,
            getStoredUid: () => null,
            // Mirrors the real accessor: the selection, else the cookie, and never the roll-up sentinel.
            orgListPinUid: () => {
              const uid = selectedAccount().uid;
              return uid && !isOrgRollUpSegment(uid) ? uid : null;
            },
            // Roll-up entry off by default: these suites cover the single-organization labelling
            // and the static-card rules, which #4132 must leave exactly as they were.
            canSelectRollUp: signal(false),
            rollUpFamiliesLoading: familiesLoading,
            rollUpFamiliesIncomplete: signal(false),
            eligibleRollUpFamilies: signal([]),
            selectedRollUpRootUid: signal(null),
            selectedRollUpFamily: signal(null),
            isRollUp: signal(false),
            rollUpOrganizationCount: signal(0),
            relatedCompanies: signal([]),
            selectRollUp: vi.fn(() => false),
          },
        },
        {
          provide: OrgNavigationService,
          useValue: {
            items: signal<OrgItem[]>([rowA, rowB]),
            loading: signal(false),
            claOnlyPending: signal(false),
            hasMore: signal(false),
            upstreamFailed: signal(false),
            searchTerm: () => signal(''),
            setSearchTerm: vi.fn(),
            resetAndReload,
            refreshList,
            loadNextPage: vi.fn(),
          },
        },
        { provide: LensService, useValue: { previewingMenuLens } },
        {
          provide: OrgRoleGrantsService,
          useValue: {
            isStaff: signal(false),
            loaded: signal(true),
            lookupOutcome: signal('ok'),
            claManagerLookupFailed: signal(false),
            employeeViewLookupFailed: signal(false),
            writerSet: empty,
            auditorSet: empty,
            inheritedWriterSet: empty,
            inheritedAuditorSet: empty,
            parentNameByUid: signal(new Map<string, string>()),
            employeeViewOrgUid: signal<string | null>(null),
            employeeViewOrgUids: signal<ReadonlySet<string>>(new Set()),
            fullAccessOrgUid: signal<string | null>(null),
            fullAccessOrgUids: signal<ReadonlySet<string>>(new Set()),
            noteEmployeeViewAddressed: vi.fn(),
            noteFullAccessAddressed: vi.fn(),
          },
        },
        { provide: OrgLensNavigationService, useValue: { navigateToSelectedOrg, isOnNotFound, isOnCdpCompanyPage: () => false } },
        // Spec 053: the FR-010 list-incomplete notice reads this service; a stub keeps the spec off HttpClient.
        { provide: OrgLensEmptyStateService, useValue: { listIncomplete: signal(false), retrying, retry } },
        { provide: PlausibleService, useValue: { trackEvent: plausibleTrack } },
        { provide: SegmentService, useValue: { trackEvent: segmentTrack } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OrgSelectorComponent);
    fixture.componentRef.setInput('enabled', false);
    await fixture.whenStable();
  });

  it('shows "No logo" in the trigger instead of a building icon when the org has no logo', () => {
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="org-selector-trigger-logo-fallback"]')?.textContent?.trim()).toBe('No logo');
    expect(el.querySelector('.fa-building')).toBeNull();
  });

  it.each(['default', 'navbar'] as const)(
    'shows the CDP company with its tag and no role on a CDP page, then the stored company once the page is left (%s)',
    (variant) => {
      fixture.componentRef.setInput('variant', variant);
      (TestBed.inject(OrgRoleGrantsService).writerSet as WritableSignal<Set<string>>).set(new Set([UID_A]));
      const context = TestBed.inject(CdpCompanyContextService);
      const el: HTMLElement = fixture.nativeElement;
      const text = (testId: string) => el.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? null;
      const cdpId = '1a2b3c4d-0000-4000-8000-000000000001';

      fixture.detectChanges();
      expect(text('org-selector-trigger-name')).toBe('Acme');
      expect(el.querySelector('[data-testid="org-selector-trigger-role-badge"]')).not.toBeNull();

      // Still loading (as on the server render): no name, tag or role yet.
      context.enter(cdpId);
      fixture.detectChanges();
      expect(text('org-selector-trigger-name')).toBe('');
      expect(el.querySelector('[data-testid="org-selector-trigger-cdp-tag"]')).toBeNull();
      expect(el.querySelector('[data-testid="org-selector-trigger-role-badge"]')).toBeNull();

      context.settle(cdpId, {
        state: 'ok',
        company: { cdpId, name: 'Example Labs', lastActiveMonth: '2026-10', creditEligible: true },
        sections: [],
      });
      fixture.detectChanges();
      expect(text('org-selector-trigger-name')).toBe('Example Labs');
      expect(text('org-selector-trigger-cdp-tag')).toBe('Non-member');
      expect(el.querySelector('[data-testid="org-selector-trigger-role-badge"]')).toBeNull();
      expect(setAccount).not.toHaveBeenCalled();

      context.leave(cdpId);
      fixture.detectChanges();
      expect(text('org-selector-trigger-name')).toBe('Acme');
      expect(el.querySelector('[data-testid="org-selector-trigger-cdp-tag"]')).toBeNull();
      expect(el.querySelector('[data-testid="org-selector-trigger-role-badge"]')).not.toBeNull();
    }
  );

  it.each(['default', 'navbar'] as const)('shows the selected company membership when no role is held, and the held role when one is (%s)', (variant) => {
    fixture.componentRef.setInput('variant', variant);
    const el: HTMLElement = fixture.nativeElement;
    const text = (testId: string) => el.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? null;

    selectedAccount.set({ ...acme, isMember: false });
    fixture.detectChanges();
    expect(text('org-selector-trigger-membership-label')).toBe('Non-member');
    expect(el.querySelector('[data-testid="org-selector-trigger-role-badge"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-selector-trigger-lens-label"]')).toBeNull();

    selectedAccount.set({ ...acme, isMember: true });
    fixture.detectChanges();
    expect(text('org-selector-trigger-membership-label')).toBe('Member');
    expect(el.querySelector('[data-testid="org-selector-trigger-lens-label"]')).toBeNull();

    selectedAccount.set({ ...acme, isMember: undefined });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="org-selector-trigger-membership-label"]')).toBeNull();
    expect(text('org-selector-trigger-lens-label')).toBe('Company');

    selectedAccount.set({ ...acme, isMember: false });
    (TestBed.inject(OrgRoleGrantsService).writerSet as WritableSignal<Set<string>>).set(new Set([UID_A]));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="org-selector-trigger-membership-label"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-selector-trigger-role-badge"]')).not.toBeNull();
  });

  it('selects another organization and re-addresses the page as a switch', () => {
    const selected = vi.fn();
    fixture.componentInstance.itemSelected.subscribe(selected);

    pick(rowB);

    expect(setAccount).toHaveBeenCalledWith(expect.objectContaining({ uid: UID_B, slug: 'beta-llc' }));
    expect(refreshCanonicalRecord).toHaveBeenCalledTimes(1);
    expect(navigateToSelectedOrg).toHaveBeenCalledWith('switch');
    expect(selected).toHaveBeenCalledWith(rowB);
  });

  it('sends no roll-up analytics event for a single-company switch', () => {
    pick(rowB);

    expect(plausibleTrack).not.toHaveBeenCalledWith(ORG_ROLLUP_SELECTED_EVENT, expect.anything());
    expect(segmentTrack).not.toHaveBeenCalledWith(ORG_ROLLUP_SELECTED_EVENT, expect.anything());
  });

  // M3: the path guard skips the resolver for the selection it already holds, so the pick carries the row's answer.
  it('records a CLA-only row as CLA-only before the switch navigates', () => {
    pick({ ...rowB, slug: null, claOnly: true });

    expect(noteAddressed).toHaveBeenCalledWith(UID_B, true, false);
    expect(noteAddressed.mock.invocationCallOrder[0]).toBeLessThan(navigateToSelectedOrg.mock.invocationCallOrder[0]);
  });

  // #5845 — the path guard skips the resolver for a known slug, so the pick must carry the row's mode answers.
  it('records an employee-view row, and clears the full-access note, before the switch navigates', () => {
    pick({ ...rowB, slug: null, employeeView: true });

    expect(noteViewModeAddressed).toHaveBeenCalledWith(UID_B, true);
    expect(noteFullAccessAddressed).toHaveBeenCalledWith(UID_B, false);
    expect(noteViewModeAddressed.mock.invocationCallOrder[0]).toBeLessThan(navigateToSelectedOrg.mock.invocationCallOrder[0]);
  });

  it('records a full-access row before the switch navigates, and not as employee-view', () => {
    pick({ ...rowB, slug: null, fullAccess: true });

    expect(noteFullAccessAddressed).toHaveBeenCalledWith(UID_B, true);
    expect(noteViewModeAddressed).toHaveBeenCalledWith(UID_B, false);
    expect(noteFullAccessAddressed.mock.invocationCallOrder[0]).toBeLessThan(navigateToSelectedOrg.mock.invocationCallOrder[0]);
  });

  it('clears any CLA-only note when the picked row is not CLA-only', () => {
    pick(rowB);

    expect(noteAddressed).toHaveBeenCalledWith(UID_B, false, false);
  });

  // The same-organization pick returns before switching, and the path guard will not resolve it either.
  it('records a re-pick of the selected CLA-only row without re-selecting it', () => {
    pick({ ...rowA, slug: null, claOnly: true });

    expect(noteAddressed).toHaveBeenCalledWith(UID_A, true, false);
    expect(setAccount).not.toHaveBeenCalled();
    expect(navigateToSelectedOrg).not.toHaveBeenCalled();
  });

  // FR-014 / US2 scenario 4: nothing reloads — not even the account signal page consumers refetch on. The pick is still
  // reported: one made while the mobile drawer previews Org Lens lands on that organization's overview (#4208).
  it('changes nothing for the organization already selected, but still reports the pick', () => {
    const selected = vi.fn();
    fixture.componentInstance.itemSelected.subscribe(selected);

    pick(rowA);

    expect(setAccount).not.toHaveBeenCalled();
    expect(refreshCanonicalRecord).not.toHaveBeenCalled();
    expect(navigateToSelectedOrg).not.toHaveBeenCalled();
    expect(selected).toHaveBeenCalledWith(rowA);
  });

  // On the dead end the selection is the cookie's or a bootstrap default that never made it into the
  // address, so the row shown as selected — for a single-organization viewer, the only row — is the
  // way out. Still no re-selection: the address moves, the account does not.
  it('leaves the not-found dead end for the already selected organization, without re-selecting it', () => {
    isOnNotFound.mockReturnValue(true);
    const selected = vi.fn();
    fixture.componentInstance.itemSelected.subscribe(selected);

    pick(rowA);

    expect(setAccount).not.toHaveBeenCalled();
    expect(refreshCanonicalRecord).not.toHaveBeenCalled();
    expect(navigateToSelectedOrg).toHaveBeenCalledWith('switch');
    expect(selected).toHaveBeenCalledWith(rowA);
  });

  // Shown only because the mobile drawer previews Org Lens (#4208), the selector must not default-select, clear or
  // navigate: that is the bootstrap's job once Org Lens is really active, not a preview's.
  it('bootstraps its list without default-selection semantics while the drawer previews Org Lens', async () => {
    previewingMenuLens.set(true);
    fixture.componentRef.setInput('enabled', true);
    await fixture.whenStable();

    expect(refreshList).toHaveBeenCalledTimes(1);
    expect(resetAndReload).not.toHaveBeenCalled();
  });

  it('bootstraps its list with default selection when Org Lens is really active', async () => {
    fixture.componentRef.setInput('enabled', true);
    await fixture.whenStable();

    expect(resetAndReload).toHaveBeenCalledTimes(1);
    expect(refreshList).not.toHaveBeenCalled();
  });

  // FR-010 switcher Retry: the control stays focusable while busy (aria-disabled), so the guard in
  // retryList is what prevents a second click from starting another cache-bypassing retry.
  it('starts the shared Retry when idle and ignores clicks while it is in flight', () => {
    const retryList = (): void => (fixture.componentInstance as unknown as { retryList(): void }).retryList();
    const label = (): string => (fixture.componentInstance as unknown as { listRetryLabel(): string }).listRetryLabel();

    expect(label()).toBe('Retry');
    retryList();
    expect(retry).toHaveBeenCalledTimes(1);

    retrying.set(true);
    expect(label()).toBe('Retrying…');
    retryList();
    retryList();
    expect(retry).toHaveBeenCalledTimes(1);

    retrying.set(false);
    retryList();
    expect(retry).toHaveBeenCalledTimes(2);
  });

  // Retry's grants reload triggers a families refetch; a click during it would reload the grants
  // again and cancel that refetch, so the control stays busy until the families answer.
  it('stays busy while the families refetch Retry triggered is in flight', () => {
    const retryList = (): void => (fixture.componentInstance as unknown as { retryList(): void }).retryList();
    const label = (): string => (fixture.componentInstance as unknown as { listRetryLabel(): string }).listRetryLabel();

    familiesLoading.set(true);
    expect(label()).toBe('Retrying…');
    retryList();
    expect(retry).not.toHaveBeenCalled();

    familiesLoading.set(false);
    retryList();
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

/** The navbar variant's single-organization static card and its plain-language role description. */
describe('OrgSelectorComponent navbar card', () => {
  const UID_A = '0014100000MgaAAAAA';
  const UID_B = '0014100000MgbBBBBB';
  const UID_PARENT = '0014100000MgpPPPPP';
  const acme: Account = { accountId: UID_A, accountName: 'Acme', membershipTier: '', uid: UID_A, slug: 'acme-inc' };
  const rowA: OrgItem = { uid: UID_A, accountId: UID_A, name: 'Acme', logoUrl: null, slug: 'acme-inc' };
  const rowB: OrgItem = { uid: UID_B, accountId: UID_B, name: 'Beta', logoUrl: null, slug: 'beta-llc' };

  interface NavbarCardView {
    isSingleOrg(): boolean;
    navbarRoleTooltip(): string;
    selectedRoleLabel(): string;
    selectedRoleTooltip(): string;
    displayedItems(): DisplayOrgItem[];
  }

  interface CardSetup {
    items?: OrgItem[];
    isStaff?: boolean;
    hasMore?: boolean;
    writers?: string[];
    inheritedWriters?: string[];
    claManagerOrgs?: string[];
    claOnlyPending?: boolean;
    employeeViewOrgs?: string[];
  }

  const createCard = async ({
    items = [rowA],
    isStaff = false,
    hasMore = false,
    writers = [],
    inheritedWriters = [],
    claManagerOrgs = [],
    claOnlyPending = false,
    employeeViewOrgs = [],
  }: CardSetup): Promise<NavbarCardView> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgSelectorComponent],
      providers: [
        provideNoopAnimations(),
        { provide: CdpCompanyService, useValue: cdpCompanyServiceStub },
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount: signal(acme),
            setAccount: vi.fn(),
            refreshCanonicalRecord: vi.fn(),
            getStoredUid: () => null,
            // Mirrors the real accessor: the selection, else the cookie, and never the roll-up sentinel.
            orgListPinUid: () => acme.uid ?? null,
            // The roll-up entry is off here: these suites pin the single-organization labelling and
            // the static-card rules, which #4132 must leave exactly as they were.
            canSelectRollUp: signal(false),
            rollUpFamiliesLoading: signal(false),
            rollUpFamiliesIncomplete: signal(false),
            eligibleRollUpFamilies: signal([]),
            selectedRollUpRootUid: signal(null),
            selectedRollUpFamily: signal(null),
            isRollUp: signal(false),
            rollUpOrganizationCount: signal(0),
            relatedCompanies: signal([]),
            selectRollUp: vi.fn(() => false),
          },
        },
        {
          provide: OrgNavigationService,
          useValue: {
            items: signal(items),
            loading: signal(false),
            claOnlyPending: signal(claOnlyPending),
            hasMore: signal(hasMore),
            upstreamFailed: signal(false),
            searchTerm: () => signal(''),
            setSearchTerm: vi.fn(),
            resetAndReload: vi.fn(),
            loadNextPage: vi.fn(),
          },
        },
        {
          provide: OrgRoleGrantsService,
          useValue: {
            isStaff: signal(isStaff),
            loaded: signal(true),
            lookupOutcome: signal('ok'),
            writerSet: signal(new Set(writers)),
            auditorSet: signal(new Set<string>()),
            inheritedWriterSet: signal(new Set(inheritedWriters)),
            inheritedAuditorSet: signal(new Set<string>()),
            parentNameByUid: signal(new Map([[UID_A, 'Parent Holdings']])),
            claManagerOrgSet: signal(new Set(claManagerOrgs)),
            claManagerLookupFailed: signal(false),
            employeeViewLookupFailed: signal(false),
            employeeViewOrgUid: signal<string | null>(employeeViewOrgs[0] ?? null),
            employeeViewOrgUids: signal<ReadonlySet<string>>(new Set(employeeViewOrgs)),
            fullAccessOrgUid: signal<string | null>(null),
            fullAccessOrgUids: signal<ReadonlySet<string>>(new Set()),
            noteEmployeeViewAddressed: vi.fn(),
            noteFullAccessAddressed: vi.fn(),
          },
        },
        {
          provide: OrgLensNavigationService,
          useValue: { navigateToSelectedOrg: vi.fn(), isOnNotFound: vi.fn(() => false), isOnCdpCompanyPage: () => false },
        },
        { provide: OrgLensEmptyStateService, useValue: { listIncomplete: signal(false), retrying: signal(false), retry: vi.fn() } },
        { provide: LensService, useValue: { previewingMenuLens: signal(false) } },
        { provide: PlausibleService, useValue: { trackEvent: vi.fn() } },
        { provide: SegmentService, useValue: { trackEvent: vi.fn() } },
      ],
    })
      // Signal logic only — the template's viewport-deferred list needs an IntersectionObserver jsdom lacks.
      .overrideComponent(OrgSelectorComponent, { set: { template: '' } })
      .compileComponents();
    const fixture = TestBed.createComponent(OrgSelectorComponent);
    fixture.componentRef.setInput('enabled', false);
    await fixture.whenStable();
    return fixture.componentInstance as unknown as NavbarCardView;
  };

  it('is a static card only for a non-staff viewer whose complete list holds just the selected organization', async () => {
    expect((await createCard({})).isSingleOrg()).toBe(true);
    expect((await createCard({ items: [rowA, rowB] })).isSingleOrg()).toBe(false);
    expect((await createCard({ hasMore: true })).isSingleOrg()).toBe(false);
    expect((await createCard({ isStaff: true })).isSingleOrg()).toBe(false);
  });

  it('keeps the panel while the deferred CLA-only rows are still on their way', async () => {
    expect((await createCard({ claOnlyPending: true })).isSingleOrg()).toBe(false);
  });

  it('keeps the panel when the one listed organization is not the selected one', async () => {
    expect((await createCard({ items: [rowB] })).isSingleOrg()).toBe(false);
  });

  it('describes an inherited role through the organization it comes from', async () => {
    const card = await createCard({ inheritedWriters: [UID_A] });

    expect(card.navbarRoleTooltip()).toContain('Parent Holdings');
  });

  it('marks a direct role as direct only when the viewer also holds inherited access', async () => {
    expect((await createCard({ writers: [UID_A] })).navbarRoleTooltip()).not.toContain('Granted directly');
    expect((await createCard({ writers: [UID_A], inheritedWriters: [UID_PARENT] })).navbarRoleTooltip()).toContain('Granted directly');
  });
  describe('a CLA-only organization (#5557)', () => {
    const claOnlyB: OrgItem = { ...rowB, slug: null, claOnly: true };
    const CLA_ONLY_TOOLTIP = 'You are a CLA Manager or initial CLA Manager designee for this company. Only its EasyCLA page opens.';

    it('labels a CLA-only row listed after a held one, and keeps the panel openable', async () => {
      const card = await createCard({ items: [rowA, claOnlyB], writers: [UID_A] });

      expect(card.displayedItems().map((row) => [row.item.uid, row.roleLabel, row.roleTooltip])).toEqual([
        [UID_A, 'Company Admin Editor', ''],
        [UID_B, 'CLA Manager', CLA_ONLY_TOOLTIP],
      ]);
      expect(card.isSingleOrg()).toBe(false);
    });

    it('labels the card when the selection is a CLA-only organization', async () => {
      const card = await createCard({ items: [rowB, { ...rowA, claOnly: true }], claManagerOrgs: [UID_A] });

      expect(card.selectedRoleLabel()).toBe('CLA Manager');
      expect(card.selectedRoleTooltip()).toBe(CLA_ONLY_TOOLTIP);
      expect(card.navbarRoleTooltip()).toBe(CLA_ONLY_TOOLTIP);
    });

    // A search sends no selected_uid, so the selected row is absent from the filtered list.
    it('keeps the CLA-only label while a search excludes the selected organization', async () => {
      const card = await createCard({ items: [rowB], claManagerOrgs: [UID_A] });

      expect(card.selectedRoleLabel()).toBe('CLA Manager');
      expect(card.navbarRoleTooltip()).toBe(CLA_ONLY_TOOLTIP);
    });

    it('labels a selection recorded as CLA-only when the role-grants lookup did not list it', async () => {
      const card = await createCard({ items: [rowB] });
      TestBed.inject(OrgClaOnlyAccessService).noteAddressed(UID_A, true);

      expect(card.selectedRoleLabel()).toBe('CLA Manager');
    });

    it('leaves the card unlabelled when only another row is CLA-only', async () => {
      const card = await createCard({ items: [rowA, claOnlyB], claManagerOrgs: [UID_B] });

      expect(card.selectedRoleLabel()).not.toBe('CLA Manager');
      expect(card.selectedRoleTooltip()).not.toBe(CLA_ONLY_TOOLTIP);
      expect(card.navbarRoleTooltip()).not.toBe(CLA_ONLY_TOOLTIP);
    });

    it('lets a held grant win over a CLA-only flag on the same row', async () => {
      const card = await createCard({ items: [{ ...rowA, claOnly: true }], writers: [UID_A], claManagerOrgs: [UID_A] });

      expect(card.selectedRoleLabel()).toBe('Company Admin Editor');
      expect(card.displayedItems()[0].roleLabel).toBe('Company Admin Editor');
    });
  });

  describe('an all employee view company (#5845)', () => {
    const EMPLOYEE_TOOLTIP = 'You work for this company. You can see a read-only summary with no names or email addresses.';

    it('labels a row that is both CLA-only and employee-view as Employee, matching the selected-company copy', async () => {
      const card = await createCard({ items: [{ ...rowA, claOnly: true, employeeView: true }] });

      expect(card.displayedItems().map((row) => [row.item.uid, row.roleLabel, row.roleTooltip])).toEqual([[UID_A, 'Employee', EMPLOYEE_TOOLTIP]]);
    });

    it('labels an employee-view row that carries no grant', async () => {
      const card = await createCard({ items: [{ ...rowA, employeeView: true }] });

      expect(card.displayedItems().map((row) => [row.item.uid, row.roleLabel, row.roleTooltip])).toEqual([[UID_A, 'Employee', EMPLOYEE_TOOLTIP]]);
    });

    it('labels the card when the selected company is an employee-view company', async () => {
      const card = await createCard({ employeeViewOrgs: [UID_A] });

      expect(card.selectedRoleLabel()).toBe('Employee');
      expect(card.selectedRoleTooltip()).toBe(EMPLOYEE_TOOLTIP);
      expect(card.navbarRoleTooltip()).toBe(EMPLOYEE_TOOLTIP);
    });

    it('lets a held grant win over the employee-view flag', async () => {
      const card = await createCard({ items: [{ ...rowA, employeeView: true }], writers: [UID_A], employeeViewOrgs: [UID_A] });

      expect(card.selectedRoleLabel()).toBe('Company Admin Editor');
      expect(card.displayedItems()[0].roleLabel).toBe('Company Admin Editor');
    });
  });
});

/**
 * lfx-self-serve#4132 — the pinned family roll-up entries, one per Salesforce family the caller
 * holds two or more organizations in. Each entry is a *view mode*, not a grant: it must appear only
 * for such a family, carry no persona badge, and leave the existing rows and their `(Original)` /
 * `(Inherited)` labelling alone.
 */
describe('OrgSelectorComponent family roll-ups', () => {
  const UID_A = '0014100000MgaAAAAA';
  const UID_B = '0014100000MgbBBBBB';
  const UID_C = '0014100000MgcCCCCC';
  const UID_D = '0014100000MgdDDDDD';
  const acme: Account = { accountId: UID_A, accountName: 'Acme', membershipTier: '', uid: UID_A, slug: 'acme-inc' };
  const rowA: OrgItem = { uid: UID_A, accountId: UID_A, name: 'Acme', logoUrl: null, slug: 'acme-inc' };
  const rowB: OrgItem = { uid: UID_B, accountId: UID_B, name: 'Beta', logoUrl: null, slug: 'beta-llc' };
  const acmeFamily: OrgRollUpFamily = { rootUid: UID_A, name: 'Acme', orgUids: [UID_A, UID_B, 'x', 'y'] };
  const charlieFamily: OrgRollUpFamily = { rootUid: UID_C, name: 'Charlie', orgUids: [UID_C, UID_D] };
  /** What `AccountContextService` holds while Acme's roll-up is the selection. */
  const acmeRollUp: Account = orgRollUpAccount(UID_A, 'Acme');

  interface RollUpView {
    activateOption(active: HTMLElement): boolean;
    displayName(): string;
    showRollUpRow(): boolean;
    rollUpRows(): { rootUid: string; name: string; subtitle: string; organizationCount: number; isSelected: boolean }[];
    isRollUpSelected(): boolean;
    isSingleOrg(): boolean;
    listIncomplete(): boolean;
    rollUpTriggerSubtitle(): string;
    selectRollUp(rootUid: string): void;
    relatedRows(): OrgRelatedCompanyRow[];
    displayedRows(): OrgSelectorRow[];
  }

  const selectRollUpSpy = vi.fn();
  const navigateSpy = vi.fn();
  const rollUpHomeSpy = vi.fn();
  const setAccountSpy = vi.fn();
  const plausibleTrackSpy = vi.fn();
  const segmentTrackSpy = vi.fn();
  let onNotFound: ReturnType<typeof vi.fn>;

  const create = async (opts: {
    families: OrgRollUpFamily[];
    /** The family whose roll-up is selected, if any. */
    selectedRootUid?: string | null;
    /** The selected roll-up's organization count, as the service reports it. */
    count?: number;
    items?: OrgItem[];
    accepted?: boolean;
    onNotFound?: boolean;
    /** The current selection. Defaults to Acme; pass a roll-up account to make either row a real switch. */
    selected?: Account;
    /** The families answer landed as a lower bound or unknown. */
    familiesIncomplete?: boolean;
    /** The families answer for the current grants has not landed (or was incomplete). */
    familiesUnsettled?: boolean;
    /** The deferred CLA-only rows are still on their way. */
    claOnlyPending?: boolean;
    staffSearch?: string;
    related?: OrgRollUpSetOrg[];
    canSelectFor?: boolean;
    writerUids?: string[];
  }): Promise<RollUpView> => {
    selectRollUpSpy.mockReset().mockReturnValue(opts.accepted ?? true);
    navigateSpy.mockReset();
    rollUpHomeSpy.mockReset();
    setAccountSpy.mockReset();
    plausibleTrackSpy.mockReset();
    segmentTrackSpy.mockReset();
    onNotFound = vi.fn(() => opts.onNotFound ?? false);
    const selectedRootUid = opts.selectedRootUid ?? null;
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgSelectorComponent],
      providers: [
        provideNoopAnimations(),
        { provide: CdpCompanyService, useValue: cdpCompanyServiceStub },
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount: signal(opts.selected ?? acme),
            setAccount: setAccountSpy,
            refreshCanonicalRecord: vi.fn(),
            getStoredUid: () => null,
            // Mirrors the real accessor: the selection, else the cookie, and never a roll-up segment.
            orgListPinUid: () => {
              const uid = (opts.selected ?? acme).uid;
              return uid && !isOrgRollUpSegment(uid) ? uid : null;
            },
            canSelectRollUp: signal(opts.families.length > 0),
            rollUpFamiliesLoading: signal(false),
            rollUpFamiliesIncomplete: signal(opts.familiesIncomplete ?? false),
            rollUpFamiliesUnsettled: signal(opts.familiesUnsettled ?? false),
            eligibleRollUpFamilies: signal(opts.families),
            selectedRollUpRootUid: signal(selectedRootUid),
            selectedRollUpFamily: signal(opts.families.find((family) => family.rootUid === selectedRootUid) ?? null),
            isRollUp: signal(selectedRootUid !== null),
            rollUpOrganizationCount: signal(opts.count ?? 0),
            relatedCompanies: signal(opts.related ?? []),
            canSelectRollUpFor: vi.fn(() => opts.canSelectFor ?? false),
            selectRollUp: selectRollUpSpy,
          },
        },
        {
          provide: OrgNavigationService,
          useValue: {
            items: signal(opts.items ?? [rowA, rowB]),
            loading: signal(false),
            claOnlyPending: signal(opts.claOnlyPending ?? false),
            loaded: signal(true),
            hasMore: signal(false),
            upstreamFailed: signal(false),
            searchTerm: () => signal(opts.staffSearch ?? ''),
            setSearchTerm: vi.fn(),
            resetAndReload: vi.fn(),
            loadNextPage: vi.fn(),
          },
        },
        {
          provide: OrgRoleGrantsService,
          useValue: {
            isStaff: signal(opts.staffSearch !== undefined),
            loaded: signal(true),
            lookupOutcome: signal('ok'),
            claManagerLookupFailed: signal(false),
            employeeViewLookupFailed: signal(false),
            writerSet: signal(new Set<string>(opts.writerUids ?? [])),
            auditorSet: signal(new Set<string>()),
            inheritedWriterSet: signal(new Set<string>()),
            inheritedAuditorSet: signal(new Set<string>()),
            parentNameByUid: signal(new Map<string, string>()),
            employeeViewOrgUid: signal<string | null>(null),
            employeeViewOrgUids: signal<ReadonlySet<string>>(new Set()),
            fullAccessOrgUid: signal<string | null>(null),
            fullAccessOrgUids: signal<ReadonlySet<string>>(new Set()),
            noteEmployeeViewAddressed: vi.fn(),
            noteFullAccessAddressed: vi.fn(),
          },
        },
        {
          provide: OrgLensNavigationService,
          useValue: {
            navigateToSelectedOrg: navigateSpy,
            navigateToRollUpHome: rollUpHomeSpy,
            isOnNotFound: onNotFound,
            isOnCdpCompanyPage: () => false,
          },
        },
        { provide: OrgLensEmptyStateService, useValue: { listIncomplete: signal(false), retrying: signal(false), retry: vi.fn() } },
        { provide: LensService, useValue: { previewingMenuLens: signal(false) } },
        { provide: PlausibleService, useValue: { trackEvent: plausibleTrackSpy } },
        { provide: SegmentService, useValue: { trackEvent: segmentTrackSpy } },
      ],
    })
      .overrideComponent(OrgSelectorComponent, { set: { template: '' } })
      .compileComponents();
    const fixture = TestBed.createComponent(OrgSelectorComponent);
    fixture.componentRef.setInput('enabled', false);
    await fixture.whenStable();
    return fixture.componentInstance as unknown as RollUpView;
  };

  it('offers one entry per eligible family and hides the block when there is none', async () => {
    const view = await create({ families: [acmeFamily, charlieFamily] });
    expect(view.showRollUpRow()).toBe(true);
    expect(view.rollUpRows().map((row) => row.rootUid)).toEqual([UID_A, UID_C]);
    expect((await create({ families: [], items: [rowA] })).showRollUpRow()).toBe(false);
  });

  it('names each entry after its family and describes its own set', async () => {
    const [acmeRow, charlieRow] = (await create({ families: [acmeFamily, charlieFamily] })).rollUpRows();
    expect(acmeRow).toEqual(
      expect.objectContaining({ name: 'All Acme Companies', subtitle: 'Combined view of related companies · 4 companies', organizationCount: 4 })
    );
    expect(charlieRow).toEqual(expect.objectContaining({ name: 'All Charlie Companies', organizationCount: 2 }));
  });

  /**
   * Cursor on PR #4415. The trigger shows a cookie-restored roll-up while the grants and families
   * load, but the row keyed on eligibility alone — and in the conglomerate case the count sits at 1
   * through that window, so the panel offered only organizations and picking one silently left
   * roll-up mode.
   */
  it('keeps the selected roll-up row while its family is not offered yet', async () => {
    const view = await create({ families: [charlieFamily], selectedRootUid: UID_A, selected: orgRollUpAccount(UID_A, null) });

    expect(view.showRollUpRow()).toBe(true);
    expect(view.rollUpRows()).toEqual([
      { rootUid: UID_A, name: ROLLUP_ACCOUNT_NAME, subtitle: 'Combined view of related companies', organizationCount: 0, isSelected: true },
      expect.objectContaining({ rootUid: UID_C, isSelected: false }),
    ]);
  });

  // The service renames the selection once the family lands, so the trigger reads the selection
  // and agrees with every page heading.
  it('names the trigger from the selection', async () => {
    expect((await create({ families: [acmeFamily], selectedRootUid: UID_A, selected: acmeRollUp })).displayName()).toBe('All Acme Companies');
    expect((await create({ families: [], selectedRootUid: UID_A, selected: orgRollUpAccount(UID_A, null) })).displayName()).toBe(ROLLUP_ACCOUNT_NAME);
  });

  // A failed families request hides every roll-up row; the notice says the list is incomplete and
  // its Retry re-runs the grants, which re-fetches the families.
  it('raises the incomplete-list notice when the families answer is incomplete', async () => {
    expect((await create({ families: [] })).listIncomplete()).toBe(false);
    expect((await create({ families: [], familiesIncomplete: true })).listIncomplete()).toBe(true);
  });

  it('marks only the selected family as selected', async () => {
    const rows = (await create({ families: [acmeFamily, charlieFamily], selectedRootUid: UID_C, count: 2 })).rollUpRows();
    expect(rows.map((row) => row.isSelected)).toEqual([false, true]);
  });

  /**
   * A conglomerate's siblings commonly arrive as inherited grants rather than org-items rows, so the
   * list can hold a single row while the caller holds several organizations. The static card would
   * then leave no way to open the panel the roll-up lives in.
   */
  it('keeps the trigger openable when a roll-up is offered but the list holds one row', async () => {
    const view = await create({ families: [acmeFamily], items: [rowA] });
    expect(view.isSingleOrg()).toBe(false);
  });

  /**
   * #4133 requires a new pick to land on the family's overview. Not an organization switch, which
   * keeps the current page: Org Profile is single-org by definition (#4125), so carrying the page
   * across could address a page with no roll-up rendering.
   */
  it('selects the picked family and lands on its overview rather than keeping the page', async () => {
    const view = await create({ families: [acmeFamily, charlieFamily] });
    view.selectRollUp(UID_C);
    expect(selectRollUpSpy).toHaveBeenCalledWith(UID_C);
    expect(rollUpHomeSpy).toHaveBeenCalledWith(UID_C);
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  // Mirrors `selectItem`'s FR-014 contract: re-picking what is already selected navigates nowhere.
  it('does not re-navigate when that family is already selected', async () => {
    const view = await create({ families: [acmeFamily], selectedRootUid: UID_A, count: 4, selected: acmeRollUp });
    view.selectRollUp(UID_A);
    expect(selectRollUpSpy).not.toHaveBeenCalled();
    expect(rollUpHomeSpy).not.toHaveBeenCalled();
  });

  // Switching between two families' roll-ups is a real switch, not a re-pick.
  it('switches from one family roll-up to another', async () => {
    const view = await create({ families: [acmeFamily, charlieFamily], selectedRootUid: UID_A, count: 4, selected: acmeRollUp });
    view.selectRollUp(UID_C);
    expect(selectRollUpSpy).toHaveBeenCalledWith(UID_C);
    expect(rollUpHomeSpy).toHaveBeenCalledWith(UID_C);
  });

  // The service re-derives eligibility; a refusal must leave the address alone rather than
  // navigating to a mode the caller does not qualify for.
  it('navigates nowhere when the service refuses the selection', async () => {
    const view = await create({ families: [charlieFamily], accepted: false });
    view.selectRollUp(UID_C);
    expect(selectRollUpSpy).toHaveBeenCalledTimes(1);
    expect(rollUpHomeSpy).not.toHaveBeenCalled();
  });

  describe('roll-up pick analytics (#4139)', () => {
    it('sends the roll-up event to both trackers with the family, its size and where it was picked', async () => {
      const view = await create({ families: [acmeFamily, charlieFamily] });

      view.selectRollUp(UID_C);

      const properties = { familyRootId: UID_C, organizationCount: 2, source: 'family-row' };
      expect(plausibleTrackSpy).toHaveBeenCalledExactlyOnceWith(ORG_ROLLUP_SELECTED_EVENT, properties);
      expect(segmentTrackSpy).toHaveBeenCalledExactlyOnceWith(ORG_ROLLUP_SELECTED_EVENT, properties);
    });

    it('marks a family picked from a staff search, whose size the switcher does not know', async () => {
      const charlieSub: OrgItem = { uid: UID_D, accountId: UID_D, name: 'Charlie Labs', logoUrl: null, familyRootUid: UID_C, familyRootName: 'Charlie' };
      const view = await create({ families: [], staffSearch: 'charlie', items: [charlieSub] });
      const context = TestBed.inject(AccountContextService) as unknown as {
        selectedRollUpRootUid: WritableSignal<string | null>;
        selectedRollUpFamily: WritableSignal<OrgRollUpFamily | null>;
      };
      selectRollUpSpy.mockImplementation((rootUid: string) => {
        context.selectedRollUpRootUid.set(rootUid);
        context.selectedRollUpFamily.set({ rootUid, name: 'Charlie', orgUids: [UID_D] });
        return true;
      });

      view.selectRollUp(UID_C);

      const properties = { familyRootId: UID_C, organizationCount: 0, source: 'staff-search' };
      expect(plausibleTrackSpy).toHaveBeenCalledExactlyOnceWith(ORG_ROLLUP_SELECTED_EVENT, properties);
      expect(segmentTrackSpy).toHaveBeenCalledExactlyOnceWith(ORG_ROLLUP_SELECTED_EVENT, properties);
    });

    it('sends nothing when the family is already selected', async () => {
      const view = await create({ families: [acmeFamily], selectedRootUid: UID_A, count: 4, selected: acmeRollUp });

      view.selectRollUp(UID_A);

      expect(plausibleTrackSpy).not.toHaveBeenCalled();
      expect(segmentTrackSpy).not.toHaveBeenCalled();
    });

    it('sends nothing when the service refuses the selection', async () => {
      const view = await create({ families: [charlieFamily], accepted: false });

      view.selectRollUp(UID_C);

      expect(plausibleTrackSpy).not.toHaveBeenCalled();
      expect(segmentTrackSpy).not.toHaveBeenCalled();
    });
  });

  // Regression, PR #4415 review: the same-selection shortcut skipped `selectItem`'s not-found
  // recovery, so a roll-up caller who reached the dead end could not click their way out of it.
  it('recovers from the not-found dead end when the selected roll-up is re-picked', async () => {
    const view = await create({ families: [acmeFamily], selectedRootUid: UID_A, count: 4, onNotFound: true });
    view.selectRollUp(UID_A);
    expect(rollUpHomeSpy).toHaveBeenCalledWith(UID_A);
  });

  // Regression, PR #4415 review: the count is rendered during the optimistic restore window, where
  // the grants have not landed and it can still read 1.
  it('agrees with the noun at one company', async () => {
    const view = await create({ families: [], selectedRootUid: UID_A, count: 1 });
    expect(view.rollUpTriggerSubtitle()).toBe('1 company');
  });

  describe('roll-ups offered by a staff search (#5942)', () => {
    const charlieSub: OrgItem = { uid: UID_D, accountId: UID_D, name: 'Charlie Labs', logoUrl: null, familyRootUid: UID_C, familyRootName: 'Charlie' };
    const charlieTop: OrgItem = { uid: UID_C, accountId: UID_C, name: 'Charlie', logoUrl: null, familyRootUid: UID_C, familyRootName: 'Charlie' };
    const solo: OrgItem = { uid: 'solo', accountId: 'solo', name: 'Charlie Solo', logoUrl: null };

    it('offers one roll-up per family among the matches, and none for a standalone match', async () => {
      const view = await create({ families: [], staffSearch: 'charlie', items: [charlieSub, solo, charlieTop] });

      expect(view.rollUpRows()).toEqual([
        { rootUid: UID_C, name: 'All Charlie Companies', subtitle: 'Combined view of related companies', organizationCount: 0, isSelected: false },
      ]);
      expect((await create({ families: [], staffSearch: 'charlie', items: [solo] })).showRollUpRow()).toBe(false);
    });

    it('does not repeat a roll-up the caller is already offered', async () => {
      const view = await create({ families: [charlieFamily], staffSearch: 'charlie', items: [charlieSub] });

      expect(view.rollUpRows().map((row) => row.rootUid)).toEqual([UID_C]);
      expect(view.rollUpRows()[0].organizationCount).toBe(2);
    });

    it('offers nothing before a search runs', async () => {
      const view = await create({ families: [], staffSearch: '', items: [charlieSub] });

      expect(view.showRollUpRow()).toBe(false);
    });

    it('admits a picked search roll-up while its family is fetched, labelled with the family name', async () => {
      const view = await create({ families: [], staffSearch: 'charlie', items: [charlieSub] });

      view.selectRollUp(UID_C);

      expect(selectRollUpSpy).toHaveBeenCalledWith(UID_C, { admitWhilePending: true, name: 'Charlie' });
      expect(rollUpHomeSpy).toHaveBeenCalledWith(UID_C);
    });

    it('selects an already-offered family the usual way', async () => {
      const view = await create({ families: [charlieFamily], staffSearch: 'charlie', items: [charlieSub], canSelectFor: true });

      view.selectRollUp(UID_C);

      expect(selectRollUpSpy).toHaveBeenCalledWith(UID_C);
    });
  });

  describe('related companies of the selected family (#5942)', () => {
    const related: OrgRollUpSetOrg[] = [
      { uid: UID_C, accountId: UID_C, name: 'Charlie', logoUrl: null },
      { uid: UID_D, accountId: UID_D, name: 'Charlie Labs', logoUrl: 'https://logo.example/labs.png' },
    ];
    const selectedD: Account = { accountId: UID_D, accountName: 'Charlie Labs', membershipTier: '', uid: UID_D };
    const rowD: OrgItem = { uid: UID_D, accountId: UID_D, name: 'Charlie Labs', logoUrl: null, slug: 'charlie-labs', isAssigned: false };

    it('lists the family with the selection marked', async () => {
      const view = await create({ families: [charlieFamily], staffSearch: '', related, selected: selectedD });

      expect(view.relatedRows().map((row) => [row.org.uid, row.isSelected])).toEqual([
        [UID_C, false],
        [UID_D, true],
      ]);
    });

    it('does not list a company twice when the organization rows already hold it', async () => {
      const view = await create({ families: [charlieFamily], staffSearch: '', related, selected: selectedD, items: [rowD, rowA] });

      expect(view.displayedRows().map((row) => row.display.item.uid)).toEqual([UID_A]);
    });

    it('steps aside during a search, which lists its own matches', async () => {
      const view = await create({ families: [charlieFamily], staffSearch: 'charlie', related, selected: selectedD, items: [rowD] });

      expect(view.relatedRows()).toEqual([]);
      expect(view.displayedRows().map((row) => row.display.item.uid)).toEqual([UID_D]);
    });

    it('switches to a picked company, carrying its organization row when the list has one', async () => {
      const view = await create({ families: [charlieFamily], staffSearch: '', related, selected: selectedD, items: [rowD] });
      const activate = (uid: string): boolean => {
        const el = document.createElement('button');
        el.dataset['optionKind'] = 'related';
        el.dataset['orgUid'] = uid;
        return view.activateOption(el);
      };

      expect(activate(UID_C)).toBe(true);
      expect(setAccountSpy).toHaveBeenLastCalledWith(expect.objectContaining({ uid: UID_C, accountName: 'Charlie' }));
      expect(navigateSpy).toHaveBeenCalledWith('switch');

      setAccountSpy.mockClear();
      expect(activate(UID_D)).toBe(true);
      expect(setAccountSpy).not.toHaveBeenCalled();
      expect(activate('nope')).toBe(false);
    });

    // A slug no organization row answered for is unknown, not absent: null would tell the path guard
    // there is none to resolve.
    it('leaves the slug unknown for a picked company the organization rows do not hold', async () => {
      const view = await create({ families: [charlieFamily], staffSearch: '', related, selected: selectedD, items: [rowD] });
      const el = document.createElement('button');
      el.dataset['optionKind'] = 'related';
      el.dataset['orgUid'] = UID_C;

      view.activateOption(el);

      const account = setAccountSpy.mock.lastCall?.[0] as Account;
      expect(account.uid).toBe(UID_C);
      expect(account.slug).toBeUndefined();
    });

    it('keeps the role badge of a granted company listed under related companies', async () => {
      const grantedD: OrgItem = { ...rowD, isAssigned: true };
      const view = await create({ families: [charlieFamily], staffSearch: '', related, selected: selectedD, items: [grantedD, rowA], writerUids: [UID_D] });

      const relatedD = view.relatedRows().find((row) => row.org.uid === UID_D);
      expect(relatedD?.roleLabel).toMatch(/^Company Admin Editor/);
      expect(relatedD?.roleIcon).toBe('fa-light fa-pen-to-square');
      expect(view.relatedRows().find((row) => row.org.uid === UID_C)?.roleLabel).toBe('');
    });
  });

  /**
   * Regression, PR #4415 review (high severity). Keyboard activation resolved the focused option by
   * its DOM index into `displayedRows()`. The pinned roll-ups are real `[role=option]`s rendered
   * before that loop, so every index was off: Enter on a roll-up selected an organization, Enter on
   * an organization selected the next, and the last row did nothing.
   */
  describe('keyboard activation resolves the focused option by identity', () => {
    const optionEl = (dataset: Record<string, string>): HTMLElement => {
      const el = document.createElement('button');
      el.setAttribute('role', 'option');
      Object.entries(dataset).forEach(([key, value]) => (el.dataset[key] = value));
      return el;
    };

    it('activates the focused family roll-up, not another family', async () => {
      const view = await create({ families: [acmeFamily, charlieFamily] });
      expect(view.activateOption(optionEl({ optionKind: 'rollup', familyRoot: UID_C }))).toBe(true);
      expect(selectRollUpSpy).toHaveBeenCalledWith(UID_C);
    });

    it('activates nothing for a roll-up option naming no family', async () => {
      const view = await create({ families: [acmeFamily] });
      expect(view.activateOption(optionEl({ optionKind: 'rollup' }))).toBe(false);
      expect(selectRollUpSpy).not.toHaveBeenCalled();
    });

    // The bug's signature: with a roll-up present, this used to land on rowB.
    it('activates the focused organization, not the one after it', async () => {
      const view = await create({ families: [acmeFamily], selectedRootUid: UID_A, count: 4, selected: acmeRollUp });
      expect(view.activateOption(optionEl({ optionKind: 'org', orgUid: UID_A }))).toBe(true);
      expect(setAccountSpy).toHaveBeenCalledTimes(1);
      expect((setAccountSpy.mock.calls[0][0] as Account).uid).toBe(UID_A);
      expect(selectRollUpSpy).not.toHaveBeenCalled();
    });

    // The last row used to fall off the end of `displayedRows()` and activate nothing.
    it('activates the final organization', async () => {
      const view = await create({ families: [acmeFamily], selectedRootUid: UID_A, count: 4, selected: acmeRollUp });
      expect(view.activateOption(optionEl({ optionKind: 'org', orgUid: UID_B }))).toBe(true);
      expect((setAccountSpy.mock.calls[0][0] as Account).uid).toBe(UID_B);
    });

    it('activates nothing for an option naming no known organization', async () => {
      const view = await create({ families: [acmeFamily], selectedRootUid: UID_A, count: 4, selected: acmeRollUp });
      expect(view.activateOption(optionEl({ optionKind: 'org', orgUid: 'nope' }))).toBe(false);
      expect(setAccountSpy).not.toHaveBeenCalled();
    });
  });

  /**
   * Copilot on PR #5167. A restored roll-up's row comes from the families answer, which can land
   * after the organization list. Opening the panel in between focused the first organization and
   * ended the retry, so the selected roll-up row never received initial focus once it rendered.
   */
  describe('initial focus on a restored roll-up', () => {
    interface FocusView {
      pendingInitialFocus: boolean;
      listboxOptions: () => HTMLElement[];
      focusInitialOption(): void;
    }

    const orgOption = (): HTMLElement => {
      const el = document.createElement('button');
      el.setAttribute('role', 'option');
      el.setAttribute('aria-selected', 'false');
      return el;
    };

    const runInitialFocus = async (view: RollUpView): Promise<boolean> => {
      const focus = view as unknown as FocusView;
      focus.listboxOptions = () => [orgOption(), orgOption()];
      focus.pendingInitialFocus = true;
      focus.focusInitialOption();
      await Promise.resolve();
      return focus.pendingInitialFocus;
    };

    it('keeps the retry armed while the selected roll-up row is still owed', async () => {
      const view = await create({ families: [], selectedRootUid: UID_A, selected: orgRollUpAccount(UID_A, null), familiesUnsettled: true });
      expect(await runInitialFocus(view)).toBe(true);
    });

    // Bugbot on PR #5167: a partial or failed answer leaves the families unsettled but renders no
    // roll-up row, so waiting on it let a later page of organizations pull focus back.
    it('ends the retry when the families answer landed incomplete', async () => {
      const view = await create({
        families: [],
        selectedRootUid: UID_A,
        selected: orgRollUpAccount(UID_A, null),
        familiesUnsettled: true,
        familiesIncomplete: true,
      });
      expect(await runInitialFocus(view)).toBe(false);
    });

    it('ends the retry once the families have settled', async () => {
      const view = await create({ families: [], selectedRootUid: UID_A, selected: orgRollUpAccount(UID_A, null) });
      expect(await runInitialFocus(view)).toBe(false);
    });

    it('ends the retry for an organization selection once the list has loaded', async () => {
      const view = await create({ families: [], familiesUnsettled: true });
      expect(await runInitialFocus(view)).toBe(false);
    });

    it('keeps the retry armed while the deferred CLA-only rows, which may hold the selection, are on their way', async () => {
      const view = await create({ families: [], claOnlyPending: true });
      expect(await runInitialFocus(view)).toBe(true);
    });
  });
});

/**
 * The CDP group belongs below the B2B results of the SAME search. A CDP answer for a newer term must
 * wait until that term's B2B first page is the one on screen, and paging the same search must not hide it.
 */
describe('OrgSelectorComponent CDP group follows the displayed B2B search', () => {
  const rowA: OrgItem = { uid: '0014100000MgaAAAAA', accountId: '0014100000MgaAAAAA', name: 'Alpha', logoUrl: null, slug: 'alpha' };
  const rowB: OrgItem = { uid: '0014100000MgbBBBBB', accountId: '0014100000MgbBBBBB', name: 'Beta', logoUrl: null, slug: 'beta' };
  const rowB2: OrgItem = { uid: '0014100000MgcCCCCC', accountId: '0014100000MgcCCCCC', name: 'Beta Two', logoUrl: null, slug: 'beta-two' };
  const cdpRow = { cdpId: '1a2b3c4d-0000-4000-8000-000000000001', name: 'Beta Labs', logoUrl: null };

  interface CdpView {
    popoverShown: WritableSignal<boolean>;
    cdpGroup(): { term: string; status: string; items: unknown[] } | null;
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for the same search, then keeps the group while later pages load', async () => {
    vi.useFakeTimers();
    const searchTerm = signal('beta');
    const displayedTerm = signal('alpha');
    const items = signal<OrgItem[]>([rowA]);
    const search = vi.fn((term: string) => of({ items: term === 'beta' ? [cdpRow] : [] }));
    const loading = signal(true);

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgSelectorComponent],
      providers: [
        provideNoopAnimations(),
        { provide: CdpCompanyService, useValue: { availability: () => of('available'), search } },
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount: signal<Account>({ accountId: rowA.uid, accountName: 'Alpha', membershipTier: '', uid: rowA.uid, slug: 'alpha' }),
            setAccount: vi.fn(),
            refreshCanonicalRecord: vi.fn(),
            getStoredUid: () => null,
            orgListPinUid: () => rowA.uid,
            canSelectRollUp: signal(false),
            rollUpFamiliesLoading: signal(false),
            rollUpFamiliesIncomplete: signal(false),
            eligibleRollUpFamilies: signal([]),
            selectedRollUpRootUid: signal(null),
            selectedRollUpFamily: signal(null),
            isRollUp: signal(false),
            rollUpOrganizationCount: signal(0),
            relatedCompanies: signal([]),
            selectRollUp: vi.fn(() => false),
            rollUpFamiliesUnsettled: signal(false),
            canSelectRollUpFor: vi.fn(() => false),
          },
        },
        {
          provide: OrgNavigationService,
          useValue: {
            items,
            loading,
            displayedTerm,
            claOnlyPending: signal(false),
            loaded: signal(true),
            hasMore: signal(true),
            upstreamFailed: signal(false),
            searchTerm: () => searchTerm,
            setSearchTerm: vi.fn(),
            resetAndReload: vi.fn(),
            loadNextPage: vi.fn(),
          },
        },
        {
          provide: OrgRoleGrantsService,
          useValue: {
            isStaff: signal(true),
            loaded: signal(true),
            lookupOutcome: signal('ok'),
            claManagerLookupFailed: signal(false),
            employeeViewLookupFailed: signal(false),
            writerSet: signal(new Set<string>()),
            auditorSet: signal(new Set<string>()),
            inheritedWriterSet: signal(new Set<string>()),
            inheritedAuditorSet: signal(new Set<string>()),
            parentNameByUid: signal(new Map<string, string>()),
          },
        },
        {
          provide: OrgLensNavigationService,
          useValue: { navigateToSelectedOrg: vi.fn(), navigateToRollUpHome: vi.fn(), isOnNotFound: () => false, isOnCdpCompanyPage: () => false },
        },
        { provide: OrgLensEmptyStateService, useValue: { listIncomplete: signal(false), retrying: signal(false), retry: vi.fn() } },
        { provide: LensService, useValue: { previewingMenuLens: signal(false) } },
        { provide: PlausibleService, useValue: { trackEvent: vi.fn() } },
        { provide: SegmentService, useValue: { trackEvent: vi.fn() } },
      ],
    })
      .overrideComponent(OrgSelectorComponent, { set: { template: '' } })
      .compileComponents();
    const fixture = TestBed.createComponent(OrgSelectorComponent);
    fixture.componentRef.setInput('enabled', false);
    const view = fixture.componentInstance as unknown as CdpView;
    view.popoverShown.set(true);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(CDP_COMPANY_SEARCH_DEBOUNCE_MS);
    TestBed.tick();

    // The CDP answer for "beta" is in, but the rows on screen are still the "alpha" search's.
    expect(search).toHaveBeenCalledWith('beta');
    expect(view.cdpGroup()).toBeNull();

    // The "beta" first page lands.
    items.set([rowB]);
    displayedTerm.set('beta');
    loading.set(false);
    expect(view.cdpGroup()).toMatchObject({ term: 'beta', status: 'settled', items: [expect.objectContaining({ cdpId: cdpRow.cdpId })] });

    // Page 2 of the same search: the group stays.
    loading.set(true);
    items.set([rowB, rowB2]);
    expect(view.cdpGroup()).toMatchObject({ term: 'beta', status: 'settled' });
  });
});

/**
 * The selector with no DOM, for state-only tests (#5980): the same class, so every computed runs as on
 * the page; only the template is gone.
 */
@Component({ selector: 'lfx-org-selector-state-only', template: '' })
class StateOnlyOrgSelectorComponent extends OrgSelectorComponent {}

/**
 * State-only checks for the trigger membership label (#5980): its words come from the selected
 * company's membership flag, and it stays empty until the role answer is authoritative.
 */
describe('OrgSelectorComponent selectedMembershipLabel', () => {
  const UID = '0014100000MgaAAAAA';

  interface LabelView {
    selectedMembershipLabel(): string;
  }

  interface LabelState {
    isMember?: boolean;
    loaded?: boolean;
    lookupOutcome?: 'ok' | 'partial' | 'failed';
    claManagerLookupFailed?: boolean;
    employeeViewLookupFailed?: boolean;
  }

  const create = async (state: LabelState): Promise<LabelView> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [StateOnlyOrgSelectorComponent],
      providers: [
        provideNoopAnimations(),
        { provide: CdpCompanyService, useValue: cdpCompanyServiceStub },
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount: signal<Account>({ accountId: UID, accountName: 'Acme', membershipTier: '', isMember: state.isMember, uid: UID }),
            setAccount: vi.fn(),
            refreshCanonicalRecord: vi.fn(),
            getStoredUid: () => null,
            orgListPinUid: () => UID,
            canSelectRollUp: signal(false),
            rollUpFamiliesLoading: signal(false),
            rollUpFamiliesIncomplete: signal(false),
            eligibleRollUpFamilies: signal([]),
            selectedRollUpRootUid: signal(null),
            selectedRollUpFamily: signal(null),
            isRollUp: signal(false),
            rollUpOrganizationCount: signal(0),
            relatedCompanies: signal([]),
            selectRollUp: vi.fn(() => false),
          },
        },
        {
          provide: OrgNavigationService,
          useValue: {
            items: signal<OrgItem[]>([]),
            loading: signal(false),
            claOnlyPending: signal(false),
            loaded: signal(true),
            hasMore: signal(false),
            upstreamFailed: signal(false),
            searchTerm: () => signal(''),
            setSearchTerm: vi.fn(),
            resetAndReload: vi.fn(),
            refreshList: vi.fn(),
            loadNextPage: vi.fn(),
          },
        },
        {
          provide: OrgRoleGrantsService,
          useValue: {
            isStaff: signal(false),
            loaded: signal(state.loaded ?? true),
            lookupOutcome: signal(state.lookupOutcome ?? 'ok'),
            claManagerLookupFailed: signal(state.claManagerLookupFailed ?? false),
            employeeViewLookupFailed: signal(state.employeeViewLookupFailed ?? false),
            writerSet: signal(new Set<string>()),
            auditorSet: signal(new Set<string>()),
            inheritedWriterSet: signal(new Set<string>()),
            inheritedAuditorSet: signal(new Set<string>()),
            parentNameByUid: signal(new Map<string, string>()),
            employeeViewOrgUid: signal<string | null>(null),
            employeeViewOrgUids: signal<ReadonlySet<string>>(new Set()),
            fullAccessOrgUid: signal<string | null>(null),
            fullAccessOrgUids: signal<ReadonlySet<string>>(new Set()),
            noteEmployeeViewAddressed: vi.fn(),
            noteFullAccessAddressed: vi.fn(),
          },
        },
        { provide: OrgClaOnlyAccessService, useValue: { noteAddressed: vi.fn(), isClaOnly: () => false } },
        {
          provide: OrgLensViewModeService,
          useValue: { noteAddressed: vi.fn(), noteFullAccessAddressed: vi.fn(), isEmployeeView: signal(false), isFullAccessReader: signal(false) },
        },
        {
          provide: OrgLensNavigationService,
          useValue: { navigateToSelectedOrg: vi.fn(), navigateToRollUpHome: vi.fn(), isOnNotFound: () => false, isOnCdpCompanyPage: () => false },
        },
        { provide: OrgLensEmptyStateService, useValue: { listIncomplete: signal(false), retrying: signal(false), retry: vi.fn() } },
        { provide: LensService, useValue: { previewingMenuLens: signal(false) } },
        { provide: PlausibleService, useValue: { trackEvent: vi.fn() } },
        { provide: SegmentService, useValue: { trackEvent: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(StateOnlyOrgSelectorComponent);
    fixture.componentRef.setInput('enabled', false);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as LabelView;
  };

  const rows: [string, LabelState, string][] = [
    ['a member company', { isMember: true }, 'Member'],
    ['a non-member company', { isMember: false }, 'Non-member'],
    ['a company whose membership is unknown', { isMember: undefined }, ''],
    ['grants not loaded yet', { isMember: false, loaded: false }, ''],
    ['a partial role lookup', { isMember: false, lookupOutcome: 'partial' }, ''],
    ['a failed role lookup', { isMember: false, lookupOutcome: 'failed' }, ''],
    ['a failed CLA-manager lookup', { isMember: false, claManagerLookupFailed: true }, ''],
    ['a failed employee-view lookup', { isMember: false, employeeViewLookupFailed: true }, ''],
  ];

  it.each(rows)('returns %s', async (_name, state, expected) => {
    const view = await create(state);
    expect(view.selectedMembershipLabel()).toBe(expected);
  });
});
