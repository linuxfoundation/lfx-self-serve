// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isFormationBlockStage } from '@lfx-one/shared/utils';

import { logger } from '../services/logger.service';
import { checkFormationTeamMembership } from './formation-team.helper';

import type { Request } from 'express';

import type { AccessCheckService } from '../services/access-check.service';
import type { ProjectService } from '../services/project.service';

/**
 * Flags the groups of projects in formation that the caller manages as a formation team member (#7894), so the
 * Groups lists show **Manager** like the group page. Display only: `writer` and `my_role` are left as they are.
 * One team check per list; projects are read only for a team member. Any failure returns the rows unchanged.
 */
export async function markViewerFormationManagers<T extends { project_uid: string }>(
  req: Request,
  accessCheckService: AccessCheckService,
  projectService: ProjectService,
  groups: T[]
): Promise<(T & { viewer_is_formation_manager?: boolean })[]> {
  if (groups.length === 0) return groups;

  try {
    if (!(await checkFormationTeamMembership(accessCheckService, req))) return groups;

    const projects = await projectService.getProjectsByIds(
      req,
      groups.map((group) => group.project_uid)
    );

    return groups.map((group) => (isFormationBlockStage(projects.get(group.project_uid)?.stage) ? { ...group, viewer_is_formation_manager: true } : group));
  } catch (error) {
    logger.warning(req, 'mark_viewer_formation_managers', 'Formation team check failed; groups left unmarked', { err: error });
    return groups;
  }
}
