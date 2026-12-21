// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import type { OrgRoleGrantsService } from '../services/org-role-grants.service';
import { canReadOrgAuditLog, holdsAnyOrgAuditLogGrant } from './org-audit-log-access.utils';

describe('canReadOrgAuditLog', () => {
  const org = '0014100000MgaAAAAA';

  const grants = (overrides: Partial<Record<'writer' | 'auditor' | 'inheritedWriter' | 'inheritedAuditor', string[]>> & { staff?: boolean } = {}) =>
    ({
      isStaff: signal(overrides.staff ?? false),
      writerSet: signal(new Set(overrides.writer ?? [])),
      auditorSet: signal(new Set(overrides.auditor ?? [])),
      inheritedWriterSet: signal(new Set(overrides.inheritedWriter ?? [])),
      inheritedAuditorSet: signal(new Set(overrides.inheritedAuditor ?? [])),
    }) as unknown as OrgRoleGrantsService;

  it.each([
    ['an Editor', grants({ writer: [org] })],
    ['a Viewer', grants({ auditor: [org] })],
    ['an Editor of the parent company', grants({ inheritedWriter: [org] })],
    ['a Viewer of the parent company', grants({ inheritedAuditor: [org] })],
    ['LF staff with no grant', grants({ staff: true })],
  ])('admits %s', (_who, given) => {
    expect(canReadOrgAuditLog(given, org)).toBe(true);
  });

  it.each([
    ['a caller with no grant (the all employee view, a CLA Manager only, a lookup that failed)', grants()],
    ['an Editor of another company', grants({ writer: ['0014100000OtherOrg'] })],
  ])('refuses %s', (_who, given) => {
    expect(canReadOrgAuditLog(given, org)).toBe(false);
  });

  it('refuses everyone, LF staff included, while no company is selected', () => {
    expect(canReadOrgAuditLog(grants({ writer: [org] }), null)).toBe(false);
    expect(canReadOrgAuditLog(grants({ staff: true }), undefined)).toBe(false);
  });

  describe('holdsAnyOrgAuditLogGrant', () => {
    it.each([
      ['an Editor of some company', grants({ writer: [org] })],
      ['a Viewer of some company', grants({ auditor: [org] })],
      ['an inherited Editor', grants({ inheritedWriter: [org] })],
      ['an inherited Viewer', grants({ inheritedAuditor: [org] })],
    ])('is true for %s', (_who, given) => {
      expect(holdsAnyOrgAuditLogGrant(given)).toBe(true);
    });

    it('is false for a caller with no Editor or Viewer grant anywhere, LF staff included', () => {
      expect(holdsAnyOrgAuditLogGrant(grants())).toBe(false);
      expect(holdsAnyOrgAuditLogGrant(grants({ staff: true }))).toBe(false);
    });
  });
});
