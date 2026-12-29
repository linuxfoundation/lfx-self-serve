// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { ProjectClaAccess, ProjectClaCreateState } from '../interfaces/cla.interface';
import { projectClaCreateState } from './project-cla-create.utils';

function access(claGroupCreate: boolean, isLfStaff: boolean): Pick<ProjectClaAccess, 'permissions' | 'isLfStaff'> {
  return { permissions: { claGroupCreate } as ProjectClaAccess['permissions'], isLfStaff };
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

  it('treats a missing create answer as not allowed', () => {
    expect(projectClaCreateState({ permissions: {} as ProjectClaAccess['permissions'], isLfStaff: true }, false)).toBe('hidden');
  });
});
