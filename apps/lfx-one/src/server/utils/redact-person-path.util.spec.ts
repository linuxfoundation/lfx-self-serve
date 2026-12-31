// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { redactPersonPath } from './redact-person-path.util';

describe('redactPersonPath', () => {
  it.each([
    ['/api/projects/p-1/permissions/synthetic-user', '/api/projects/p-1/permissions/[person]'],
    ['/api/projects/p-1/permissions/person%40example.com', '/api/projects/p-1/permissions/[person]'],
    ['/api/orgs/o-1/lens/cla-groups/s-1/managers/synthetic-user', '/api/orgs/o-1/lens/cla-groups/s-1/managers/[person]'],
    ['/api/orgs/o-1/lens/access/users/person@example.com', '/api/orgs/o-1/lens/access/users/[person]'],
    ['/api/orgs/o-1/lens/people/by-username/synthetic-user/detail?range=30d', '/api/orgs/o-1/lens/people/by-username/[person]/detail?range=30d'],
    ['/api/orgs/o-1/lens/people/by-username/synthetic-user/key-contacts', '/api/orgs/o-1/lens/people/by-username/[person]/key-contacts'],
    ['/api/orgs/o-1/lens/people/by-username/synthetic-user/company-emails', '/api/orgs/o-1/lens/people/by-username/[person]/company-emails'],
    ['/api/search/users/synthetic-user/work-experiences', '/api/search/users/[person]/work-experiences'],
    ['/public/api/profile/synthetic-user', '/public/api/profile/[person]'],
    ['/u/synthetic-user?tab=badges', '/u/[person]?tab=badges'],
    ['//u//synthetic-user', '//u//[person]'],
    ['/profile/synthetic-user', '/profile/[person]'],
    ['/profile/person%40example.com/?tab=a', '/profile/[person]/?tab=a'],
    ['/profile/identities-user', '/profile/[person]'],
    ['/API/Search/Users/synthetic-user/work-experiences', '/API/Search/Users/[person]/work-experiences'],
    ['/api/profile/emails/person%40example.com/primary', '/api/profile/emails/[person]/primary'],
  ])('replaces the person in %s', (path, expected) => {
    expect(redactPersonPath(path)).toBe(expected);
  });

  it.each([
    '/api/profile/emails/meeting-invite',
    '/api/orgs/o-1/lens/access/users',
    '/api/orgs/o-1/lens/people/by-key-contact/company-emails',
    '/api/orgs/o-1/lens/people/key-1/detail',
    '/api/search/users?name=redacted',
    '/api/committees/c-1/members/m-1',
    '/projects/u/settings',
    '/profile',
    '/profile/identities',
    '/profile/Developer-Settings/?tab=a',
    '/api/profile/identities',
  ])('leaves %s readable', (path) => {
    expect(redactPersonPath(path)).toBe(path);
  });
});
