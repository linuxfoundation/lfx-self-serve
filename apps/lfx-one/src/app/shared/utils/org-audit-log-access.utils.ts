// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgRoleGrantsService } from '../services/org-role-grants.service';

/** The role-grants signals the Audit Log read rule looks at. */
export type OrgAuditLogAccessGrants = Pick<OrgRoleGrantsService, 'isStaff' | 'writerSet' | 'auditorSet' | 'inheritedWriterSet' | 'inheritedAuditorSet'>;

/**
 * Whether the caller may see the Company Lens Audit Log of `orgUid` (epic #6960): LF staff for any company, and the company's
 * Editors and Viewers, directly or inherited from a parent company in the same corporate family.
 *
 * An allow-list, so everyone else is out: the all employee view, a company reached only as its CLA Manager, and a reader the
 * authorizer admits without an Editor or Viewer grant. A role-grants lookup that has not loaded or failed lists nobody, so
 * it hides the page. UX only: the read API (#7608) makes the access decision.
 */
export function canReadOrgAuditLog(grants: OrgAuditLogAccessGrants, orgUid: string | null | undefined): boolean {
  if (grants.isStaff()) return true;
  if (!orgUid) return false;
  return (
    grants.writerSet().has(orgUid) || grants.auditorSet().has(orgUid) || grants.inheritedWriterSet().has(orgUid) || grants.inheritedAuditorSet().has(orgUid)
  );
}
