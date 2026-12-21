// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { canReadOrgAuditLog, OrgAuditLogAccessGrants } from './org-audit-log-access.utils';

const ORG = '0014100000MgaAAAAA';

const grants = (overrides: Partial<Record<'writer' | 'auditor' | 'inheritedWriter' | 'inheritedAuditor', string[]>> & { staff?: boolean } = {}) =>
  ({
    isStaff: signal(overrides.staff ?? false),
    writerSet: signal(new Set(overrides.writer ?? [])),
    auditorSet: signal(new Set(overrides.auditor ?? [])),
    inheritedWriterSet: signal(new Set(overrides.inheritedWriter ?? [])),
    inheritedAuditorSet: signal(new Set(overrides.inheritedAuditor ?? [])),
  }) as unknown as OrgAuditLogAccessGrants;

describe('canReadOrgAuditLog', () => {
  it.each([
    ['an Editor', grants({ writer: [ORG] })],
    ['a Viewer', grants({ auditor: [ORG] })],
    ['an Editor of the parent company', grants({ inheritedWriter: [ORG] })],
    ['a Viewer of the parent company', grants({ inheritedAuditor: [ORG] })],
    ['LF staff with no grant', grants({ staff: true })],
  ])('admits %s', (_who, given) => {
    expect(canReadOrgAuditLog(given, ORG)).toBe(true);
  });

  it.each([
    ['a caller with no grant (the all employee view, a CLA Manager only, a lookup that failed)', grants()],
    ['an Editor of another company', grants({ writer: ['0014100000OtherOrg'] })],
  ])('refuses %s', (_who, given) => {
    expect(canReadOrgAuditLog(given, ORG)).toBe(false);
  });

  it('refuses a grant holder while no company is selected, and still admits LF staff', () => {
    expect(canReadOrgAuditLog(grants({ writer: [ORG] }), null)).toBe(false);
    expect(canReadOrgAuditLog(grants({ staff: true }), undefined)).toBe(true);
  });
});
