// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { Account, OrgRollUpSetOrg } from '@lfx-one/shared/interfaces';
import { ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE, ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE } from '@lfx-one/shared/constants';
import { AccountContextService } from '@services/account-context.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { beforeEach, describe, expect, it } from 'vitest';

import { OrgOverviewRollUpService } from './org-overview-roll-up.service';

const ROLL_UP_KEY = 'family-001000000000001AAA';
const ALPHA = { accountId: '001000000000002AAA', name: 'Alpha Inc' };
const ZETA = { accountId: '001000000000003AAA', name: 'Zeta Corp' };
const ALPHA_ORG: OrgRollUpSetOrg = { uid: ALPHA.accountId, ...ALPHA, logoUrl: null };
const ZETA_ORG: OrgRollUpSetOrg = { uid: ZETA.accountId, ...ZETA, logoUrl: null };

describe('OrgOverviewRollUpService', () => {
  const selectedAccount = signal<Account>({ accountId: ROLL_UP_KEY, accountName: 'All Alpha Companies', membershipTier: '', uid: ROLL_UP_KEY, slug: null });
  const isRollUp = signal(true);
  const selectedRollUpOrganizations = signal<OrgRollUpSetOrg[]>([]);
  const isCdp = signal(false);
  let service: OrgOverviewRollUpService;
  let router: Router;

  beforeEach(() => {
    selectedAccount.set({ accountId: ROLL_UP_KEY, accountName: 'All Alpha Companies', membershipTier: '', uid: ROLL_UP_KEY, slug: null });
    isRollUp.set(true);
    selectedRollUpOrganizations.set([]);
    isCdp.set(false);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: AccountContextService, useValue: { selectedAccount, isRollUp, selectedRollUpOrganizations } },
        { provide: OrgOverviewCompanyService, useValue: { isCdp } },
      ],
    });
    service = TestBed.inject(OrgOverviewRollUpService);
    router = TestBed.inject(Router);
  });

  it('knows no organizations, and so no sections, until a family answer names them', () => {
    expect(service.organizations()).toBeNull();
    expect(service.sections()).toBeNull();
    expect(service.company()).toBe('');
  });

  it('serves one account section per organization the family answer names', () => {
    service.setOrganizations(ROLL_UP_KEY, [ALPHA, ZETA]);

    expect(service.sections()).toEqual([
      { kind: 'account', key: ALPHA.accountId, lensKey: ALPHA.accountId, name: ALPHA.name, membershipTier: null },
      { kind: 'account', key: ZETA.accountId, lensKey: ZETA.accountId, name: ZETA.name, membershipTier: null },
    ]);
  });

  it("ignores another roll-up's answer", () => {
    service.setOrganizations('family-001000000000009AAA', [ALPHA]);

    expect(service.organizations()).toBeNull();
  });

  it('narrows the sections to the company the address picks once the organizations can check it', async () => {
    await router.navigateByUrl(`/company/${ROLL_UP_KEY}/overview?company=${ZETA.accountId}`);

    expect(service.company()).toBeNull();
    expect(service.sections()).toBeNull();

    service.setOrganizations(ROLL_UP_KEY, [ALPHA, ZETA]);

    expect(service.company()).toBe(ZETA.accountId);
    expect(service.sections()?.map((section) => section.key)).toEqual([ZETA.accountId]);
  });

  it('reads a picked company outside the roll-up as every organization', async () => {
    service.setOrganizations(ROLL_UP_KEY, [ALPHA, ZETA]);
    await router.navigateByUrl(`/company/${ROLL_UP_KEY}/overview?company=001000000000009AAA`);

    expect(service.company()).toBe('');
    expect(service.sections()).toHaveLength(2);
  });

  it("falls back to the caller's own list of the family's companies, by name, when the family answer is unavailable", () => {
    selectedRollUpOrganizations.set([ZETA_ORG, ALPHA_ORG]);

    expect(service.sections()).toBeNull();

    service.markUnavailable(ROLL_UP_KEY);

    expect(service.sections()?.map((section) => section.key)).toEqual([ALPHA.accountId, ZETA.accountId]);
  });

  it('serves no sections, rather than loading forever, when neither the family answer nor the caller knows the companies', () => {
    service.markUnavailable(ROLL_UP_KEY);

    expect(service.sections()).toEqual([]);
  });

  it("keeps the family answer over the caller's list, and ignores another roll-up's unavailability", () => {
    selectedRollUpOrganizations.set([ZETA_ORG]);
    service.markUnavailable('family-001000000000009AAA');

    expect(service.sections()).toBeNull();

    service.markUnavailable(ROLL_UP_KEY);
    service.setOrganizations(ROLL_UP_KEY, [ALPHA, ZETA]);

    expect(service.sections()?.map((section) => section.key)).toEqual([ALPHA.accountId, ZETA.accountId]);
  });

  it("is not a roll-up on a CDP company's Overview, even with a family selected behind it", () => {
    isCdp.set(true);
    service.setOrganizations(ROLL_UP_KEY, [ALPHA, ZETA]);

    expect(service.isRollUp()).toBe(false);
    expect(service.organizations()).toBeNull();
    expect(service.company()).toBe('');
  });

  it("forgets the previous visit's answer on reset, so it waits for the next one instead of trusting a stale company list", async () => {
    service.setOrganizations(ROLL_UP_KEY, [ALPHA, ZETA]);
    service.reset();
    await router.navigateByUrl(`/company/${ROLL_UP_KEY}/overview?company=${ZETA.accountId}`);

    expect(service.organizations()).toBeNull();
    expect(service.company()).toBeNull();
  });

  it("says when some of the family's companies are left out or could not load", () => {
    service.setOrganizations(ROLL_UP_KEY, [ALPHA], { complete: false, excludedCount: 1 });

    expect(service.notices()).toEqual([ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE, ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE]);

    service.setOrganizations(ROLL_UP_KEY, [ALPHA], { complete: true, excludedCount: 0 });

    expect(service.notices()).toEqual([]);
  });

  it('never narrows a single-company Overview', async () => {
    isRollUp.set(false);
    await router.navigateByUrl(`/company/acme/overview?company=${ZETA.accountId}`);

    expect(service.company()).toBe('');
    expect(service.organizations()).toBeNull();
  });
});
