// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { PROJECT_CLA_PERMISSION_CHECKS } from '../constants/cla.constants';
import { buildProjectClaAcsPermission, buildProjectClaAcsPermissions, toProjectClaPermissions } from './project-cla-permissions';

const PROJECT = 'a09410000182dD2AAI';

describe('buildProjectClaAcsPermission', () => {
  it('builds resource:action:project:<sfid>', () => {
    expect(buildProjectClaAcsPermission('claGroupView', PROJECT)).toBe(`cla_group:view:project:${PROJECT}`);
    expect(buildProjectClaAcsPermission('gitlabOrganizationDelete', PROJECT)).toBe(`gitlab_organization_delete:remove:project:${PROJECT}`);
  });
});

describe('buildProjectClaAcsPermissions', () => {
  it('sends the 24 checks PCC sends, and three more for the edit actions PCC leaves to EasyCLA to refuse (#6717)', () => {
    expect(buildProjectClaAcsPermissions(PROJECT)).toEqual(
      [
        'cla_group:view',
        'cla_group_create:create',
        'cla_groups_in_foundation:view_all',
        'foundation_events:view_all',
        'foundation_events_csv:view_all',
        'delete_cla_group:remove',
        'enroll_projects:update',
        'unenroll_projects:update',
        'cla_group_update:update',
        'cla_group_template:create',
        'project_signatures:view_all',
        'signed_signature_document:view_all',
        'github_organizations:create',
        'github_organizations:view_all',
        'github_organization:remove',
        'github_repositories:create',
        'github_repository:remove',
        'gerrits:create',
        'gerrits:view_all',
        'gerrit:remove',
        'gitlab_organizations:create',
        'gitlab_organizations:view_all',
        'gitlab_organization_delete:remove',
        'gitlab_organizations_configure:update',
        'gitlab_repositories:create',
        'gitlab_repositories:view_all',
        'gitlab_repositories:update',
      ].map((pair) => `${pair}:project:${PROJECT}`)
    );
  });
});

describe('toProjectClaPermissions', () => {
  it('reads each answer by name', () => {
    const permissions = toProjectClaPermissions(
      { [`cla_group:view:project:${PROJECT}`]: true, [`cla_group_create:create:project:${PROJECT}`]: false },
      PROJECT
    );

    expect(permissions.claGroupView).toBe(true);
    expect(permissions.claGroupCreate).toBe(false);
    expect(Object.keys(permissions)).toEqual(Object.keys(PROJECT_CLA_PERMISSION_CHECKS));
  });

  it('treats a missing or non-true answer as false', () => {
    const permissions = toProjectClaPermissions({ [`cla_group:view:project:${PROJECT}`]: 'true' }, PROJECT);

    expect(Object.values(permissions).every((allowed) => allowed === false)).toBe(true);
  });

  it('does not read an answer for another project', () => {
    expect(toProjectClaPermissions({ 'cla_group:view:project:a09000000000OtherA': true }, PROJECT).claGroupView).toBe(false);
  });

  it.each([null, [], { permissions: { [`cla_group:view:project:${PROJECT}`]: true } }])('fails closed on %j', (payload) => {
    expect(toProjectClaPermissions(payload, PROJECT).claGroupView).toBe(false);
  });
});
