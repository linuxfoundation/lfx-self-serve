// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { Account, OrgLensEmptyStateName } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgNavigationService } from '@services/org-navigation.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { MessageService } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgOverviewComponent } from './org-overview.component';

describe('OrgOverviewComponent page gate', () => {
  let fixture: ComponentFixture<OrgOverviewComponent>;
  const pageState = signal<OrgLensEmptyStateName | null>(null);
  const pageReady = signal(true);
  const settled = signal(true);

  const has = (testid: string): boolean => !!fixture.nativeElement.querySelector(`[data-testid="${testid}"]`);
  const text = (testid: string): string => fixture.nativeElement.querySelector(`[data-testid="${testid}"]`)?.textContent?.trim() ?? '';

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(OrgOverviewComponent);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    pageState.set(null);
    pageReady.set(true);
    settled.set(true);
    // jsdom has no IntersectionObserver; a never-intersecting one keeps each `@defer (on viewport)` on its placeholder.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        public observe(): void {}
        public unobserve(): void {}
        public disconnect(): void {}
      }
    );

    const selectedAccount = signal<Account>({ accountId: 'acc-1', accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1', slug: 'acme' });

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgOverviewComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: AccountContextService, useValue: { selectedAccount, isRollUp: signal(false) } },
        // The org list has not answered: an admitted contractor without switcher access never gets one.
        { provide: OrgNavigationService, useValue: { loaded: signal(false), items: signal([]) } },
        { provide: OrgRoleGrantsService, useValue: { isStaff: signal(false), correlationId: signal(null) } },
        {
          provide: OrgLensEmptyStateService,
          useValue: {
            pageState,
            hasPageState: computed(() => pageState() !== null),
            employerName: signal(null),
            pageReady,
            settled,
            retrying: signal(false),
            retry: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('shows the skeleton and no org-named header before the page is ready', async () => {
    pageReady.set(false);
    await render();

    expect(has('org-overview-loading')).toBe(true);
    expect(has('org-overview-header')).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('Acme Motors');
    expect(has('organization-involvement-placeholder')).toBe(false);
  });

  it('renders the content and header once the page is ready, without waiting for the org list', async () => {
    await render();

    expect(has('org-overview-loading')).toBe(false);
    expect(text('org-overview-title')).toBe('Acme Motors Overview');
    expect(has('organization-involvement-placeholder')).toBe(true);
  });

  it('replaces the page, header included, with the contractor-no-grant state', async () => {
    pageState.set('contractor-no-grant');
    await render();

    expect(has('org-overview-no-access-state')).toBe(true);
    expect(has('org-overview-header')).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('Acme Motors');
    expect(has('organization-involvement-placeholder')).toBe(false);
  });

  // lfx-self-serve-ops#1219: the Overview always counts the default organization scope, so its address never names one.
  it('drops ?orgScope= from its address, keeping the other params, and leaves an address without it alone', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?orgScope=all&keep=1');
    await render();
    await fixture.whenStable();

    expect(router.url).toBe('/?keep=1');

    const navigate = vi.spyOn(router, 'navigate');
    await router.navigateByUrl('/?keep=2');
    await fixture.whenStable();
    expect(navigate).not.toHaveBeenCalled();
    expect(router.url).toBe('/?keep=2');
  });
});

describe('OrgOverviewComponent for a CDP company', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  const pageState = signal<OrgLensEmptyStateName | null>('no-organization');

  async function renderCdp(): Promise<ComponentFixture<OrgOverviewComponent>> {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        public observe(): void {}
        public unobserve(): void {}
        public disconnect(): void {}
      }
    );
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgOverviewComponent],
      providers: [
        provideRouter([]),
        MessageService,
        // The caller has no company selected: the company-selection states must not apply to a CDP address.
        {
          provide: AccountContextService,
          useValue: { selectedAccount: signal<Account>({ accountId: '', accountName: '', membershipTier: '', uid: null }), isRollUp: signal(false) },
        },
        { provide: OrgNavigationService, useValue: { loaded: signal(true), items: signal([]) } },
        { provide: OrgRoleGrantsService, useValue: { isStaff: signal(true), correlationId: signal(null) } },
        {
          provide: OrgLensEmptyStateService,
          useValue: {
            pageState,
            hasPageState: computed(() => pageState() !== null),
            pageReady: signal(false),
            settled: signal(false),
            retrying: signal(false),
            retry: vi.fn(),
          },
        },
      ],
    }).compileComponents();
    const cdpContext = TestBed.inject(CdpCompanyContextService);
    cdpContext.enter(CDP_ID);
    cdpContext.settle(CDP_ID, { state: 'ok', company: { cdpId: CDP_ID, name: 'Solo Co', lastActiveMonth: '2026-11', creditEligible: true }, sections: [] });
    const fixture = TestBed.createComponent(OrgOverviewComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => vi.unstubAllGlobals());

  it('renders the non-member page: the company name, no tier badge, no CDP tag, and no company-selection state', async () => {
    const fixture = await renderCdp();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[data-testid="org-overview-title"]')?.textContent?.trim()).toBe('Solo Co Overview');
    expect(el.querySelector('[data-testid="org-overview-tier-badge"]')).toBeNull();
    expect(el.textContent).not.toContain('CDP');
    expect(el.querySelector('[data-testid="org-overview-no-access"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-overview-empty-state"]')).toBeNull();
    expect(el.querySelector('[data-testid="organization-involvement-placeholder"]')).not.toBeNull();
  });
});

describe('OrgOverviewComponent in a family roll-up', () => {
  const ROLL_UP_KEY = 'family-001000000000001AAA';

  beforeEach(async () => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        public observe(): void {}
        public unobserve(): void {}
        public disconnect(): void {}
      }
    );
    const selectedAccount = signal<Account>({
      accountId: ROLL_UP_KEY,
      accountName: 'All Alpha Companies',
      membershipTier: 'Gold',
      uid: ROLL_UP_KEY,
      slug: null,
    });

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgOverviewComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: AccountContextService, useValue: { selectedAccount, isRollUp: signal(true) } },
        { provide: OrgNavigationService, useValue: { loaded: signal(true), items: signal([]) } },
        { provide: OrgRoleGrantsService, useValue: { isStaff: signal(false), correlationId: signal(null) } },
        {
          provide: OrgLensEmptyStateService,
          useValue: {
            pageState: signal(null),
            hasPageState: signal(false),
            pageReady: signal(true),
            settled: signal(true),
            retrying: signal(false),
            retry: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('titles the page as Memberships does and shows no membership tier badge', async () => {
    const fixture = TestBed.createComponent(OrgOverviewComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[data-testid="org-overview-title"]')?.textContent?.trim()).toBe('Overview — All Alpha Companies');
    expect(el.querySelector('[data-testid="org-overview-tier-badge"]')).toBeNull();
  });
});
