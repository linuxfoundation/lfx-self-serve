// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { OrgAllEmployeesResponse } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensOrgScopeService } from '@services/org-lens-org-scope.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgPeopleDirectoryStateService } from '@services/org-people-directory-state.service';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { SYNTHETIC_ORG_NAME } from '../../../../../../../../e2e/fixtures/mock-data/synthetic-org.mock';
import { AllEmployeesService } from '../../services/all-employees.service';
import { AllEmployeesComponent } from './all-employees.component';
import { response, row } from './all-employees.spec-helper';

// lfx-self-serve#6611: a CDP company has no Salesforce account, so no company emails, key contacts or Company Lens Access.
describe('AllEmployeesComponent — CDP company', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  let fixture: ComponentFixture<AllEmployeesComponent>;
  let stored$: Subject<OrgAllEmployeesResponse>;
  let getDirectory: Mock;

  const el = (): HTMLElement => fixture.nativeElement;

  async function settle(): Promise<void> {
    await fixture.whenStable();
  }

  async function mount(initialUrl: string): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [AllEmployeesComponent],
      providers: [
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: AccountContextService, useValue: { selectedAccount: signal({ uid: '', accountName: '' }), isRollUp: computed(() => false) } },
        {
          provide: OrgOverviewCompanyService,
          useValue: {
            company: signal({ kind: 'cdp', key: CDP_ID, lensKey: CDP_ID, name: SYNTHETIC_ORG_NAME, membershipTier: null }),
            isCdp: signal(true),
          },
        },
        {
          provide: AllEmployeesService,
          useValue: { getAllEmployees: vi.fn(() => stored$), getFormerEmployees: vi.fn(() => of(response([], 0, CDP_ID))), getEmployeeDetail: vi.fn() },
        },
        { provide: OrgPeopleDirectoryStateService, useValue: { getDirectory, invalidate: vi.fn() } },
        { provide: PersonDetailDrawerService, useValue: { open: vi.fn() } },
        { provide: OrgLensOrgScopeService, useValue: { current: signal(null), retryFailedRead: () => undefined, getOrgScope: vi.fn(() => of(null)) } },
      ],
    }).compileComponents();

    await TestBed.inject(Router).navigateByUrl(initialUrl);
    fixture = TestBed.createComponent(AllEmployeesComponent);
    await settle();
  }

  beforeEach(() => {
    stored$ = new Subject();
    getDirectory = vi.fn(() => new Subject<OrgAllEmployeesResponse>());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ignores and drops the company-email and key-contact params, and makes no live read', async () => {
    await mount('/?companyEmail=has&keyContact=any');
    stored$.next(response([row('person-one', 'Ada Example', { commitsCount: 3 })], 1, CDP_ID));
    await settle();

    expect(getDirectory).not.toHaveBeenCalled();
    expect(el().querySelector('[data-testid="org-people-all-employees-row-person-one"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="org-people-all-employees-company-email-filter"]')).toBeNull();
    expect(el().querySelector('[data-testid="org-people-all-employees-key-contact-filter"]')).toBeNull();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));
  });

  it('shows the empty state, not the error state, when the stored roster has no one', async () => {
    await mount('/');
    stored$.next(response([], 0, CDP_ID));
    await settle();

    expect(el().querySelector('[data-testid="org-people-all-employees-empty"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
  });

  it('shows the error state when the stored roster cannot be read, with no live read to fall back on', async () => {
    await mount('/');
    stored$.error(new Error('warehouse down'));
    await settle();

    expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).not.toBeNull();
  });

  it('reads "Not available" in the Key Contact and Company Lens Access cells', async () => {
    await mount('/');
    stored$.next(response([row('person-one', 'Ada Example', { commitsCount: 3 })], 1, CDP_ID));
    await settle();

    const keyContact = el().querySelector('[data-testid^="org-people-all-employees-key-contact-unavailable-"]');
    const access = el().querySelector('[data-testid^="org-people-all-employees-access-unavailable-"]');
    expect(keyContact?.textContent?.trim()).toBe('Not available');
    expect(access?.textContent?.trim()).toBe('Not available');
  });
});
