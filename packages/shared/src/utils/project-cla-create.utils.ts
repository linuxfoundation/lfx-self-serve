// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ProjectClaAccess, ProjectClaCreateState } from '../interfaces/cla.interface';

/**
 * Create CLA Group is for LF staff who may also create in EasyCLA. Others who may create see it disabled with a note;
 * everyone else does not see it. Impersonation is read-only, so it disables Create like the other write actions.
 */
export function projectClaCreateState(access: Pick<ProjectClaAccess, 'permissions' | 'isLfStaff'>, impersonating: boolean): ProjectClaCreateState {
  if (access.permissions.claGroupCreate !== true) return 'hidden';
  return access.isLfStaff === true && !impersonating ? 'enabled' : 'staff-only';
}
