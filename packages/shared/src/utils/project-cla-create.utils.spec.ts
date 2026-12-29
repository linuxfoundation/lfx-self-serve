// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { PROJECT_CLA_PERMISSION_CHECKS } from '../constants/cla.constants';
import type { ProjectClaAccess, ProjectClaCreateState, ProjectClaPermissions } from '../interfaces/cla.interface';
import { projectClaCreateState } from './project-cla-create.utils';

function permissions(overrides: Partial<ProjectClaPermissions>): ProjectClaPermissions {
  const none = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { ...none, claGroupView: true, ...overrides };
}

function access(claGroupCreate: boolean, isLfStaff: boolean): Pick<ProjectClaAccess, 'permissions' | 'isLfStaff'> {
  return { permissions: permissions({ claGroupCreate }), isLfStaff };
}

describe('projectClaCreateState', () => {
  it.each<[string, boolean, boolean, boolean, ProjectClaCreateState]>([
    ['LF staff who may create', true, true, false, 'enabled'],
    ['a user who may create but is not LF staff', true, false, false, 'staff-only'],
    ['LF staff who may create, while impersonating', true, true, true, 'staff-only'],
    ['a user who may create, is not LF staff, while impersonating', true, false, true, 'staff-only'],
    ['LF staff who may not create', false, true, false, 'hidden'],
    ['a user who may not create and is not LF staff', false, false, false, 'hidden'],
    ['LF staff who may not create, while impersonating', false, true, true, 'hidden'],
  ])('answers for %s', (_label, claGroupCreate, isLfStaff, impersonating, expected) => {
    expect(projectClaCreateState(access(claGroupCreate, isLfStaff), impersonating)).toBe(expected);
  });

  it('hides Create from LF staff who may create but may not view EasyCLA, as the page shows them no access', () => {
    expect(projectClaCreateState({ permissions: permissions({ claGroupView: false, claGroupCreate: true }), isLfStaff: true }, false)).toBe('hidden');
  });

  it('does not let another permission stand in for create', () => {
    const everythingButCreate = Object.fromEntries(
      Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, key !== 'claGroupCreate'])
    ) as ProjectClaPermissions;
    expect(projectClaCreateState({ permissions: everythingButCreate, isLfStaff: true }, false)).toBe('hidden');
  });
});
