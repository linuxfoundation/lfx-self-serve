// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, PLATFORM_ID, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap, provideRouter, Router, RouterStateSnapshot, Routes, UrlTree } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ORG_CLA_ONLY_GRANTS_WAIT_MS, ORG_SEGMENT_PARAM } from '@lfx-one/shared/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AccountContextService } from '../services/account-context.service';
import { OrgLensNavigationService } from '../services/org-lens-navigation.service';
import { OrgRoleGrantsService } from '../services/org-role-grants.service';
import { orgAuditLogAccessGuard } from './org-audit-log-access.guard';

describe('orgAuditLogAccessGuard', () => {
  const ORG = '0014100000MgaAAAAA';
  const OTHER_ORG = '0014100000OtherOrg';

  @Component({ selector: 'lfx-audit-log-guard-page-stub', template: '' })
  class PageStubComponent {}

  const routes: Routes = [
    {
      path: 'company',
      children: [
        { path: 'overview', component: PageStubComponent },
        { path: 'audit-log', canActivate: [orgAuditLogAccessGuard], component: PageStubComponent },
        {
          path: `:${ORG_SEGMENT_PARAM}`,
          children: [
            { path: 'overview', component: PageStubComponent },
            { path: 'audit-log', canActivate: [orgAuditLogAccessGuard], component: PageStubComponent },
          ],
        },
      ],
    },
  ];

  let loaded: WritableSignal<boolean>;
  let isStaff: WritableSignal<boolean>;
  let writerSet: WritableSignal<Set<string>>;
  let auditorSet: WritableSignal<Set<string>>;
  let inheritedAuditorSet: WritableSignal<Set<string>>;
  let selectedUid: WritableSignal<string | undefined>;
  let router: Router;

  const configure = (platform: 'browser' | 'server' = 'browser'): void => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: PLATFORM_ID, useValue: platform },
        {
          provide: OrgRoleGrantsService,
          useValue: { loaded, isStaff, writerSet, auditorSet, inheritedWriterSet: signal(new Set<string>()), inheritedAuditorSet },
        },
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount: computed(() => ({ accountId: '', accountName: 'Acme', uid: selectedUid() })),
            selectedUrlSegment: computed(() => (selectedUid() ? 'acme-inc' : null)),
          },
        },
      ],
    });
    router = TestBed.inject(Router);
  };

  const snapshot = (addressed: boolean): ActivatedRouteSnapshot =>
    ({ pathFromRoot: [{ paramMap: convertToParamMap(addressed ? { [ORG_SEGMENT_PARAM]: 'acme-inc' } : {}) }] }) as unknown as ActivatedRouteSnapshot;

  const verdictFor = async (url = '/company/acme-inc/audit-log', addressed = true): Promise<string | true> => {
    const result = await TestBed.runInInjectionContext(() => orgAuditLogAccessGuard(snapshot(addressed), { url } as RouterStateSnapshot));
    return result === true ? true : router.serializeUrl(result as UrlTree);
  };

  beforeEach(() => {
    loaded = signal(true);
    isStaff = signal(false);
    writerSet = signal(new Set());
    auditorSet = signal(new Set());
    inheritedAuditorSet = signal(new Set());
    selectedUid = signal<string | undefined>(ORG);
  });

  it('opens the addressed page to an Editor, a Viewer, an inherited Viewer and LF staff', async () => {
    configure();

    writerSet.set(new Set([ORG]));
    expect(await verdictFor()).toBe(true);

    writerSet.set(new Set());
    auditorSet.set(new Set([ORG]));
    expect(await verdictFor()).toBe(true);

    auditorSet.set(new Set());
    inheritedAuditorSet.set(new Set([ORG]));
    expect(await verdictFor()).toBe(true);

    inheritedAuditorSet.set(new Set());
    isStaff.set(true);
    expect(await verdictFor()).toBe(true);
  });

  it('redirects a caller with no grant on the company to the Overview of the company the address names', async () => {
    configure();
    writerSet.set(new Set([OTHER_ORG]));

    expect(await verdictFor()).toBe('/company/acme-inc/overview');
  });

  it('waits for the role grants, then decides on them', async () => {
    configure();
    loaded.set(false);
    const pending = verdictFor();
    let settled = false;
    void pending.then(() => (settled = true));

    await Promise.resolve();
    expect(settled).toBe(false);

    auditorSet.set(new Set([ORG]));
    loaded.set(true);

    expect(await pending).toBe(true);
  });

  it('redirects when the role grants never load in time, even for a caller who would qualify', async () => {
    configure();
    vi.useFakeTimers();
    try {
      loaded.set(false);
      writerSet.set(new Set([ORG]));
      const pending = verdictFor();
      await vi.advanceTimersByTimeAsync(ORG_CLA_ONLY_GRANTS_WAIT_MS + 1);

      expect(await pending).toBe('/company/acme-inc/overview');
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets the server render through, leaving the decision to the browser', async () => {
    configure('server');
    loaded.set(false);

    expect(await verdictFor()).toBe(true);
  });

  describe('a cold visit to the legacy /company/audit-log, before the layout has picked a default company', () => {
    beforeEach(() => {
      selectedUid.set(undefined);
    });

    const pickDefaultCompany = async (harness: RouterTestingHarness, uid: string): Promise<void> => {
      selectedUid.set(uid);
      TestBed.inject(OrgLensNavigationService).navigateToSelectedOrg('default');
      await harness.fixture.whenStable();
    };

    it('lets an Editor in, then keeps the page once the default company is inserted into the address', async () => {
      configure();
      writerSet.set(new Set([ORG]));
      const harness = await RouterTestingHarness.create('/company/audit-log');

      expect(router.url).toBe('/company/audit-log');

      await pickDefaultCompany(harness, ORG);

      expect(router.url).toBe('/company/acme-inc/audit-log');
    });

    it('decides again on the addressed page, sending a caller who cannot read the default company to its Overview', async () => {
      configure();
      writerSet.set(new Set([OTHER_ORG]));
      const harness = await RouterTestingHarness.create('/company/audit-log');

      expect(router.url).toBe('/company/audit-log');

      await pickDefaultCompany(harness, ORG);

      expect(router.url).toBe('/company/acme-inc/overview');
    });

    it('sends a caller with no Editor or Viewer grant anywhere, LF staff included, to Overview', async () => {
      configure();
      isStaff.set(true);
      await RouterTestingHarness.create('/company/audit-log');

      expect(router.url).toBe('/company/overview');
    });
  });
});
