// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgRoleGrantsService } from '../services/org-role-grants.service';

export function canReadOrgAuditLog(grants: OrgRoleGrantsService, orgUid: string | null | undefined): boolean {
  if (grants.isStaff()) return true;
  if (!orgUid) return false;
  return (
    grants.writerSet().has(orgUid) || grants.auditorSet().has(orgUid) || grants.inheritedWriterSet().has(orgUid) || grants.inheritedAuditorSet().has(orgUid)
  );
}
