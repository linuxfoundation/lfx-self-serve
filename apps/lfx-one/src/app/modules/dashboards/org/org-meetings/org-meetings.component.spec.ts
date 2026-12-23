// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Account, OrgLensEmptyStateName } from '@lfx-one/shared/interfaces';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgNavigationService } from '@services/org-navigation.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { MessageService } from 'primeng/api';
import { SkeletonModule } from 'primeng/skeleton';
import { describe, expect, it, vi } from 'vitest';

import { OrgMeetingsComponent } from './org-meetings.component';

interface Rendered {
  fixture: ComponentFixture<OrgMeetingsComponent>;
}

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

async function render(options: { pageReady?: boolean; pageState?: OrgLensEmptyStateName | null; cdp?: { creditEligible: boolean } } = {}): Promise<Rendered> {
  const pageState = signal<OrgLensEmptyStateName | null>(options.pageState ?? null);
  const pageReady = signal(options.pageReady ?? true);
  const selectedAccount = signal<Account>({ accountId: 'acc-1', accountName: 'Acme Motors, Inc.', membershipTier: '', uid: 'org-uid-1', slug: 'acme' });

  TestBed.resetTestingModule();
  // The meetings sections fetch their own data; shallow-render them so the page's own gating is what's under test.
  TestBed.overrideComponent(OrgMeetingsComponent, {
    set: { imports: [EmptyStateComponent, OrgLensEmptyStateComponent, SkeletonModule, PageHeaderComponent], schemas: [NO_ERRORS_SCHEMA] },
  });
  await TestBed.configureTestingModule({
    imports: [OrgMeetingsComponent],
    providers: [
      provideRouter([]),
      // The empty state no longer carries a support link (#5447); MessageService stays provided for the page's other controls.
      MessageService,
      { provide: AccountContextService, useValue: { selectedAccount } },
      // The org list never starts for a contractor with no switcher access (#2961).
      { provide: OrgNavigationService, useValue: { loaded: signal(false) } },
      { provide: OrgRoleGrantsService, useValue: { correlationId: signal(null) } },
      {
        provide: OrgLensEmptyStateService,
        useValue: {
          pageState,
          hasPageState: computed(() => pageState() !== null),
          employerName: signal(null),
          pageReady,
          settled: signal(true),
          retrying: signal(false),
          retry: vi.fn(),
        },
      },
    ],
  }).compileComponents();

  if (options.cdp) {
    const context = TestBed.inject(CdpCompanyContextService);
    context.enter(CDP_ID);
    context.settle(CDP_ID, {
      state: 'ok',
      company: { cdpId: CDP_ID, name: 'Solo Co', lastActiveMonth: '2026-11', creditEligible: options.cdp.creditEligible },
      sections: [],
    });
  }

  const fixture = TestBed.createComponent(OrgMeetingsComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture };
}

function query(fixture: ComponentFixture<OrgMeetingsComponent>, selector: string): Element | null {
  return fixture.nativeElement.querySelector(selector);
}

function hasContent(fixture: ComponentFixture<OrgMeetingsComponent>): boolean {
  return (
    !!query(fixture, 'lfx-org-meetings-kpi-cards') && !!query(fixture, 'lfx-org-meetings-spend-breakdown') && !!query(fixture, 'lfx-org-meetings-influence')
  );
}

describe('OrgMeetingsComponent page gating', () => {
  it("puts this week's meetings between the summary cards and the spend breakdown", async () => {
    const { fixture } = await render();

    const sections = [...query(fixture, '[data-testid="org-meetings-page"]')!.children].map((child) => child.tagName.toLowerCase());
    expect(sections.slice(-4)).toEqual([
      'lfx-org-meetings-kpi-cards',
      'lfx-org-meetings-this-week',
      'lfx-org-meetings-spend-breakdown',
      'lfx-org-meetings-influence',
    ]);
  });

  it('shows the loading skeleton and no meetings sections before the page is ready', async () => {
    const { fixture } = await render({ pageReady: false });

    expect(query(fixture, '[data-testid="org-meetings-loading"]')).not.toBeNull();
    expect(hasContent(fixture)).toBe(false);
    expect(query(fixture, '[data-testid="org-meetings-no-access-state"]')).toBeNull();
  });

  it('renders the meetings sections once the page is ready even though the org list never loaded', async () => {
    const { fixture } = await render({ pageReady: true });

    expect(hasContent(fixture)).toBe(true);
    expect(query(fixture, '[data-testid="org-meetings-loading"]')).toBeNull();
    expect(query(fixture, '[data-testid="org-meetings-no-company-empty-state"]')).toBeNull();
  });

  it('replaces the page with the contractor-no-grant state and renders no meetings sections', async () => {
    const { fixture } = await render({ pageReady: true, pageState: 'contractor-no-grant' });

    const state = query(fixture, '[data-testid="org-meetings-no-access-state"]');
    expect(state).not.toBeNull();
    expect(state?.getAttribute('data-state')).toBe('contractor-no-grant');
    expect(hasContent(fixture)).toBe(false);
    expect(query(fixture, '[data-testid="org-meetings-loading"]')).toBeNull();
  });
});

describe('OrgMeetingsComponent for a CDP company', () => {
  it('renders the sections of a company the credit layer credits, labelled as estimates, with no account page state applied', async () => {
    // The account's own page state is for the selected account, never for a CDP company.
    const { fixture } = await render({ pageReady: false, pageState: 'contractor-no-grant', cdp: { creditEligible: true } });

    expect(hasContent(fixture)).toBe(true);
    expect(query(fixture, '[data-testid="org-meetings-cdp-estimate-note"]')).not.toBeNull();
    expect(query(fixture, '[data-testid="org-meetings-no-access-state"]')).toBeNull();
    expect(query(fixture, '[data-testid="org-meetings-not-available-state"]')).toBeNull();
  });

  it('reads "Not available" instead of any section, empty state or skeleton for a company the credit layer never credits', async () => {
    const { fixture } = await render({ cdp: { creditEligible: false } });

    const state = query(fixture, '[data-testid="org-meetings-not-available-state"]');
    expect(state?.textContent).toContain('Not available');
    expect(state?.textContent).toContain('not even zero');
    expect(hasContent(fixture)).toBe(false);
    expect(query(fixture, '[data-testid="org-meetings-cdp-estimate-note"]')).toBeNull();
  });

  it('shows no estimate note for an account company', async () => {
    const { fixture } = await render();

    expect(query(fixture, '[data-testid="org-meetings-cdp-estimate-note"]')).toBeNull();
  });
});
