// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ACS_PROJECT_OBJECT_TYPE, PROJECT_CLA_PERMISSION_CHECKS } from '../constants/cla.constants';
import type { ProjectClaPermissionKey, ProjectClaPermissions } from '../interfaces/cla.interface';
import { acsCheckAllowed } from './org-cla-permissions';

const PROJECT_CLA_PERMISSION_KEYS = Object.keys(PROJECT_CLA_PERMISSION_CHECKS) as ProjectClaPermissionKey[];

export function buildProjectClaAcsPermission(key: ProjectClaPermissionKey, projectSfid: string): string {
  const { resource, action } = PROJECT_CLA_PERMISSION_CHECKS[key];
  return `${resource}:${action}:${ACS_PROJECT_OBJECT_TYPE}:${projectSfid}`;
}

export function buildProjectClaAcsPermissions(projectSfid: string): string[] {
  return PROJECT_CLA_PERMISSION_KEYS.map((key) => buildProjectClaAcsPermission(key, projectSfid));
}

export function toProjectClaPermissions(payload: unknown, projectSfid: string): ProjectClaPermissions {
  return Object.fromEntries(
    PROJECT_CLA_PERMISSION_KEYS.map((key) => [key, acsCheckAllowed(payload, buildProjectClaAcsPermission(key, projectSfid))])
  ) as ProjectClaPermissions;
}
