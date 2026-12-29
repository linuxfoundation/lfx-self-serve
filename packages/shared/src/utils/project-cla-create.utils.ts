// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ProjectClaAccess, ProjectClaCreateState } from '../interfaces/cla.interface';

export function projectClaCreateState(access: Pick<ProjectClaAccess, 'permissions' | 'isLfStaff'>, impersonating: boolean): ProjectClaCreateState {
  if (access.permissions.claGroupView !== true || access.permissions.claGroupCreate !== true) return 'hidden';
  return access.isLfStaff === true && !impersonating ? 'enabled' : 'staff-only';
}
