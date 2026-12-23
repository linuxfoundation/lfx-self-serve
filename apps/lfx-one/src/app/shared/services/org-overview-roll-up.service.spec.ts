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
      { kind: 'account', key: ALPHA.accountId, lensKey: ALPHA.accountId, name: ALPHA.name, membershipTier: null, engagementMeasured: true },
      { kind: 'account', key: ZETA.accountId, lensKey: ZETA.accountId, name: ZETA.name, membershipTier: null, engagementMeasured: true },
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

  describe('section order', () => {
    const MIDDLE = { accountId: '001000000000004AAA', name: 'Middle LLC' };
    const keys = (): string[] | undefined => service.sections()?.map((section) => section.key);

    beforeEach(() => service.setOrganizations(ROLL_UP_KEY, [ALPHA, MIDDLE, ZETA]));

    it('orders the sections by foundations, then projects, once every company has answered', () => {
      service.reportSection(ALPHA.accountId, { foundations: 0, projects: 0 });
      service.reportSection(MIDDLE.accountId, { foundations: 2, projects: 5 });

      expect(keys()).toEqual([ALPHA.accountId, MIDDLE.accountId, ZETA.accountId]);

      service.reportSection(ZETA.accountId, { foundations: 2, projects: 40 });

      expect(keys()).toEqual([ZETA.accountId, MIDDLE.accountId, ALPHA.accountId]);
    });

    it('breaks a tie on foundations and projects by company name', () => {
      service.reportSection(ZETA.accountId, { foundations: 1, projects: 3 });
      service.reportSection(ALPHA.accountId, { foundations: 1, projects: 3 });
      service.reportSection(MIDDLE.accountId, { foundations: 0, projects: 9 });

      expect(keys()).toEqual([ALPHA.accountId, ZETA.accountId, MIDDLE.accountId]);
    });

    it('puts a company whose section failed after every company with data', () => {
      service.reportSection(ALPHA.accountId, null);
      service.reportSection(MIDDLE.accountId, { foundations: 0, projects: 1 });
      service.reportSection(ZETA.accountId, { foundations: 0, projects: 0 });

      expect(keys()).toEqual([MIDDLE.accountId, ALPHA.accountId, ZETA.accountId]);
    });

    it('moves the sections at most once: a later answer, as after a retry, does not reorder them', () => {
      service.reportSection(ALPHA.accountId, null);
      service.reportSection(MIDDLE.accountId, { foundations: 1, projects: 1 });
      service.reportSection(ZETA.accountId, { foundations: 0, projects: 0 });
      service.reportSection(ALPHA.accountId, { foundations: 9, projects: 9 });

      expect(keys()).toEqual([MIDDLE.accountId, ALPHA.accountId, ZETA.accountId]);
    });

    it('waits for the companies the Company filter hid, then orders them all once it is cleared', async () => {
      await router.navigateByUrl(`/company/${ROLL_UP_KEY}/overview?company=${ZETA.accountId}`);
      service.reportSection(ZETA.accountId, { foundations: 0, projects: 0 });

      expect(keys()).toEqual([ZETA.accountId]);

      await router.navigateByUrl(`/company/${ROLL_UP_KEY}/overview`);
      service.reportSection(ALPHA.accountId, { foundations: 0, projects: 2 });
      service.reportSection(MIDDLE.accountId, { foundations: 3, projects: 0 });

      expect(keys()).toEqual([MIDDLE.accountId, ALPHA.accountId, ZETA.accountId]);
    });

    it("does not carry one roll-up's order to another, and starts over on reset", () => {
      service.reportSection(ALPHA.accountId, { foundations: 0, projects: 0 });
      service.reportSection(MIDDLE.accountId, { foundations: 0, projects: 0 });
      service.reportSection(ZETA.accountId, { foundations: 5, projects: 0 });

      expect(keys()).toEqual([ZETA.accountId, ALPHA.accountId, MIDDLE.accountId]);

      const OTHER = 'family-001000000000009AAA';
      selectedAccount.set({ accountId: OTHER, accountName: 'All Other Companies', membershipTier: '', uid: OTHER, slug: null });
      service.setOrganizations(OTHER, [ALPHA, ZETA]);

      expect(keys()).toEqual([ALPHA.accountId, ZETA.accountId]);

      service.reset();
      selectedAccount.set({ accountId: ROLL_UP_KEY, accountName: 'All Alpha Companies', membershipTier: '', uid: ROLL_UP_KEY, slug: null });
      service.setOrganizations(ROLL_UP_KEY, [ALPHA, MIDDLE, ZETA]);

      expect(keys()).toEqual([ALPHA.accountId, MIDDLE.accountId, ZETA.accountId]);
    });

    it('re-sorts when the family list changes: an answered list at once, a new company once it answers', () => {
      const NEWCOMER = { accountId: '001000000000005AAA', name: 'Newcomer Inc' };
      service.reportSection(ALPHA.accountId, { foundations: 0, projects: 0 });
      service.reportSection(MIDDLE.accountId, { foundations: 1, projects: 0 });
      service.reportSection(ZETA.accountId, { foundations: 2, projects: 0 });

      service.setOrganizations(ROLL_UP_KEY, [ALPHA, ZETA]);

      expect(keys()).toEqual([ZETA.accountId, ALPHA.accountId]);

      service.setOrganizations(ROLL_UP_KEY, [ALPHA, MIDDLE, NEWCOMER, ZETA]);

      expect(keys()).toEqual([ALPHA.accountId, MIDDLE.accountId, NEWCOMER.accountId, ZETA.accountId]);

      service.reportSection(NEWCOMER.accountId, { foundations: 7, projects: 0 });

      expect(keys()).toEqual([NEWCOMER.accountId, ZETA.accountId, MIDDLE.accountId, ALPHA.accountId]);
    });

    it('starts over after leaving the roll-up and coming back, even without a reset', () => {
      service.reportSection(ALPHA.accountId, { foundations: 0, projects: 0 });
      service.reportSection(MIDDLE.accountId, { foundations: 0, projects: 0 });
      service.reportSection(ZETA.accountId, { foundations: 5, projects: 0 });
      TestBed.tick();

      isRollUp.set(false);
      TestBed.tick();
      isRollUp.set(true);
      TestBed.tick();

      expect(keys()).toEqual([ALPHA.accountId, MIDDLE.accountId, ZETA.accountId]);

      service.reportSection(ALPHA.accountId, { foundations: 0, projects: 0 });
      service.reportSection(MIDDLE.accountId, { foundations: 3, projects: 0 });
      service.reportSection(ZETA.accountId, { foundations: 0, projects: 0 });

      expect(keys()).toEqual([MIDDLE.accountId, ALPHA.accountId, ZETA.accountId]);
    });

    it('ignores answers on a single-company Overview', () => {
      isRollUp.set(false);
      service.reportSection(ZETA.accountId, { foundations: 5, projects: 5 });
      isRollUp.set(true);
      service.reportSection(ALPHA.accountId, { foundations: 0, projects: 0 });
      service.reportSection(MIDDLE.accountId, { foundations: 0, projects: 0 });

      expect(keys()).toEqual([ALPHA.accountId, MIDDLE.accountId, ZETA.accountId]);
    });
  });
});
