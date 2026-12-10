// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ACS_PROJECT_OBJECT_TYPE, PROJECT_CLA_PERMISSION_CHECKS } from '../constants/cla.constants';
import type { ProjectClaPermissionKey, ProjectClaPermissions } from '../interfaces/cla.interface';
import { acsCheckAllowed } from './org-cla-permissions';

const PROJECT_CLA_PERMISSION_KEYS = Object.keys(PROJECT_CLA_PERMISSION_CHECKS) as ProjectClaPermissionKey[];

/** The ACS permission string for one named check on a project: `resource:action:project:<sfid>`. */
export function buildProjectClaAcsPermission(key: ProjectClaPermissionKey, projectSfid: string): string {
  const { resource, action } = PROJECT_CLA_PERMISSION_CHECKS[key];
  return `${resource}:${action}:${ACS_PROJECT_OBJECT_TYPE}:${projectSfid}`;
}

/** Every check PCC sends for the project, in `PROJECT_CLA_PERMISSION_CHECKS` order. */
export function buildProjectClaAcsPermissions(projectSfid: string): string[] {
  return PROJECT_CLA_PERMISSION_KEYS.map((key) => buildProjectClaAcsPermission(key, projectSfid));
}

/** Reads the ACS answer map by name. A missing, non-true or wrapped answer is false. */
export function toProjectClaPermissions(payload: unknown, projectSfid: string): ProjectClaPermissions {
  return Object.fromEntries(
    PROJECT_CLA_PERMISSION_KEYS.map((key) => [key, acsCheckAllowed(payload, buildProjectClaAcsPermission(key, projectSfid))])
  ) as ProjectClaPermissions;
}
