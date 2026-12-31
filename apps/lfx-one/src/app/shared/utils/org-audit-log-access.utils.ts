// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgRoleGrantsService } from '../services/org-role-grants.service';

export function canReadOrgAuditLog(grants: OrgRoleGrantsService, orgUid: string | null | undefined): boolean {
  if (!orgUid) return false;
  return (
    grants.isStaff() ||
    grants.writerSet().has(orgUid) ||
    grants.auditorSet().has(orgUid) ||
    grants.inheritedWriterSet().has(orgUid) ||
    grants.inheritedAuditorSet().has(orgUid)
  );
}

export function holdsAnyOrgAuditLogGrant(grants: OrgRoleGrantsService): boolean {
  return grants.writerSet().size > 0 || grants.auditorSet().size > 0 || grants.inheritedWriterSet().size > 0 || grants.inheritedAuditorSet().size > 0;
}
