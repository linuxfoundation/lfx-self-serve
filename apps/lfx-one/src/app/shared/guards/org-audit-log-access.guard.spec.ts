// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { ORG_CLA_ONLY_GRANTS_WAIT_MS } from '@lfx-one/shared/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AccountContextService } from '../services/account-context.service';
import { OrgRoleGrantsService } from '../services/org-role-grants.service';
import { orgAuditLogAccessGuard } from './org-audit-log-access.guard';

describe('orgAuditLogAccessGuard', () => {
  const ORG = '0014100000MgaAAAAA';
  const PAGE_URL = '/company/acme-inc/audit-log';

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
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: platform },
        {
          provide: OrgRoleGrantsService,
          useValue: { loaded, isStaff, writerSet, auditorSet, inheritedWriterSet: signal(new Set<string>()), inheritedAuditorSet },
        },
        { provide: AccountContextService, useValue: { selectedAccount: () => ({ accountId: '', accountName: 'Acme', uid: selectedUid() }) } },
      ],
    });
    router = TestBed.inject(Router);
  };

  const verdictFor = async (url: string = PAGE_URL): Promise<string | true> => {
    const result = await TestBed.runInInjectionContext(() => orgAuditLogAccessGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));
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

  it('opens the page to an Editor, a Viewer, an inherited Viewer and LF staff', async () => {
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

  it('redirects a caller with no grant to the Overview of the company the address names', async () => {
    configure();

    expect(await verdictFor()).toBe('/company/acme-inc/overview');
    expect(await verdictFor('/company/audit-log')).toBe('/company/overview');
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

  it('waits for the default company when the role grants land first, then admits an Editor of it', async () => {
    configure();
    selectedUid.set(undefined);
    writerSet.set(new Set([ORG]));
    const pending = verdictFor('/company/audit-log');
    let settled = false;
    void pending.then(() => (settled = true));

    await Promise.resolve();
    expect(settled).toBe(false);

    selectedUid.set(ORG);

    expect(await pending).toBe(true);
  });

  it('redirects when no company is selected in time, even for LF staff with the role grants loaded', async () => {
    configure();
    vi.useFakeTimers();
    try {
      selectedUid.set(undefined);
      isStaff.set(true);
      const pending = verdictFor('/company/audit-log');
      await vi.advanceTimersByTimeAsync(ORG_CLA_ONLY_GRANTS_WAIT_MS + 1);

      expect(await pending).toBe('/company/overview');
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets the server render through, leaving the decision to the browser', async () => {
    configure('server');
    loaded.set(false);

    expect(await verdictFor()).toBe(true);
  });
});
