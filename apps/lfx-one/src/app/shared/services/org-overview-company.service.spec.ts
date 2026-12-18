// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Account, CdpCompanyPage } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { beforeEach, describe, expect, it } from 'vitest';

import { OrgOverviewCompanyService } from './org-overview-company.service';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const page = (state: CdpCompanyPage['state'], creditEligible = true): CdpCompanyPage => ({
  state,
  company: { cdpId: CDP_ID, name: 'Solo Co', lastActiveMonth: '2026-11', creditEligible },
  sections: [],
});

describe('OrgOverviewCompanyService', () => {
  const selectedAccount = signal<Account>({
    accountId: 'acc-1',
    accountName: 'Acme Motors',
    membershipTier: 'Gold Membership',
    uid: 'org-uid-1',
    slug: 'acme',
  });
  let cdp: CdpCompanyContextService;
  let service: OrgOverviewCompanyService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: AccountContextService, useValue: { selectedAccount } }] });
    cdp = TestBed.inject(CdpCompanyContextService);
    service = TestBed.inject(OrgOverviewCompanyService);
  });

  it('is the selected company off CDP pages, keyed by its account id and org uid, with its tier', () => {
    expect(service.company()).toEqual({
      kind: 'account',
      key: 'acc-1',
      lensKey: 'org-uid-1',
      name: 'Acme Motors',
      membershipTier: 'Gold Membership',
      engagementMeasured: true,
    });
    expect(service.isCdp()).toBe(false);
  });

  it('is the CDP company the shell holds on a CDP page, keyed by its CDP id, with no tier, whatever company is selected', () => {
    cdp.enter(CDP_ID);
    cdp.settle(CDP_ID, page('ok'));

    expect(service.company()).toEqual({ kind: 'cdp', key: CDP_ID, lensKey: CDP_ID, name: 'Solo Co', membershipTier: null, engagementMeasured: true });
    expect(service.isCdp()).toBe(true);
  });

  it('reports a CDP company the credit layer never credits as not measured, so its Meetings and Groups are "Not available", not empty', () => {
    cdp.enter(CDP_ID);
    cdp.settle(CDP_ID, page('ok', false));

    expect(service.company().engagementMeasured).toBe(false);
  });

  it('has no key to read for until the shell holds a page with counts, and never falls back to the selected company', () => {
    cdp.enter(CDP_ID);
    expect(service.company()).toMatchObject({ kind: 'cdp', key: '', lensKey: '' });

    cdp.settle(CDP_ID, page('not-enough-activity'));
    expect(service.company()).toMatchObject({ kind: 'cdp', key: '', lensKey: '' });

    cdp.leave(CDP_ID);
    expect(service.company().key).toBe('acc-1');
  });
});
