// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { PROJECT_GITHUB_ORG_COPY, PROJECT_GITHUB_REPO_COPY } from '../constants/cla.constants';
import type { ProjectGithubRepository } from '../interfaces/cla.interface';
import {
  buildGithubInstallInstructions,
  githubOrgDisassociateBlock,
  githubOrgEnforceAllPlan,
  githubOrgRejectionCopy,
  githubOrgRowState,
  githubRepoLockReason,
  githubRepoRowState,
  isValidGithubOrgName,
} from './project-github-org.utils';

const GROUP = '11111111-2222-3333-4444-555555555555';
const OTHER_GROUP = '99999999-8888-7777-6666-555555555555';

function repo(overrides: Partial<ProjectGithubRepository> = {}): ProjectGithubRepository {
  return {
    repositoryId: '',
    githubId: '101',
    name: 'synthetic-org/one',
    enforced: false,
    reachable: true,
    ownership: 'available',
    claGroupId: null,
    ...overrides,
  };
}

describe('githubOrgRowState', () => {
  it.each([
    ['connected', true, 'installed'],
    ['partial_connection', true, 'installed'],
    ['connection_failure', true, 'unreadable'],
    ['no_connection', false, 'not-installed'],
  ] as const)('%s (installed: %s) → %s', (connectionStatus, installed, expected) => {
    expect(githubOrgRowState({ connectionStatus, installed })).toBe(expected);
  });
});

describe('isValidGithubOrgName', () => {
  it.each([
    ['synthetic-org', true],
    ['Org42', true],
    ['a', true],
    ['a'.repeat(39), true],
    ['a'.repeat(40), false],
    ['-leading', false],
    ['trailing-', false],
    ['double--hyphen', false],
    ['has space', false],
    ['under_score', false],
    ['dot.name', false],
    ['', false],
  ])('%j → %s', (name, expected) => {
    expect(isValidGithubOrgName(name)).toBe(expected);
  });
});

describe('githubOrgRejectionCopy', () => {
  it.each([
    ['github organization name not found', 'GitHub organization name not found, please ensure it is correct'],
    ['GitHub Organization already exists: synthetic-org', 'GitHub organization already exists in a project'],
    ['something else', PROJECT_GITHUB_ORG_COPY.rejectedFallback],
    [null, PROJECT_GITHUB_ORG_COPY.rejectedFallback],
  ])('%j → %s', (message, expected) => {
    expect(githubOrgRejectionCopy(message)).toBe(expected);
  });
});

describe('buildGithubInstallInstructions', () => {
  const text = buildGithubInstallInstructions({
    organizationName: 'synthetic-org',
    projectName: 'Synthetic Project',
    appUrl: 'https://github.com/apps/synthetic-easycla',
  });

  it('names the organization, the project and the app address', () => {
    expect(text).toContain('GitHub organization "synthetic-org" so Synthetic Project can check');
    expect(text).toContain('You need to be an owner of github.com/synthetic-org.');
    expect(text).toContain('1. Go to https://github.com/apps/synthetic-easycla');
    expect(text).toContain('only the repositories Synthetic Project needs CLA checks on');
  });

  it('lists six numbered steps', () => {
    expect(text.split('\n').filter((line) => /^\d\. /.test(line))).toHaveLength(6);
  });
});

describe('githubRepoRowState and githubRepoLockReason', () => {
  it.each([
    ['never recorded', repo(), 'enforceable', ''],
    ['enforced here', repo({ repositoryId: 'r1', enforced: true, ownership: 'this-project', claGroupId: GROUP }), 'enforced', ''],
    [
      'enforced here, other id spelling',
      repo({ repositoryId: 'r1', enforced: true, ownership: 'this-project', claGroupId: GROUP.toUpperCase() }),
      'enforced',
      '',
    ],
    ['disabled record of this project', repo({ repositoryId: 'r1', ownership: 'this-project', claGroupId: OTHER_GROUP }), 'enforceable', ''],
    [
      'enforced by another CLA Group',
      repo({ repositoryId: 'r1', enforced: true, ownership: 'this-project', claGroupId: OTHER_GROUP }),
      'locked',
      PROJECT_GITHUB_REPO_COPY.lockedOtherClaGroup,
    ],
    [
      'enforced by another project',
      repo({ repositoryId: 'r1', enforced: true, ownership: 'other-project' }),
      'locked',
      PROJECT_GITHUB_REPO_COPY.lockedOtherProjectEnforced,
    ],
    ['linked to another project', repo({ repositoryId: 'r1', ownership: 'other-project' }), 'locked', PROJECT_GITHUB_REPO_COPY.lockedOtherProjectLinked],
    [
      'unreachable, enforced here',
      repo({ repositoryId: 'r1', githubId: '', enforced: true, reachable: false, ownership: 'this-project', claGroupId: GROUP }),
      'unreachable',
      '',
    ],
  ] as const)('%s', (_label, repository, state, reason) => {
    expect(githubRepoRowState(repository, GROUP)).toBe(state);
    expect(githubRepoLockReason(repository, GROUP)).toBe(reason);
  });
});

describe('githubOrgEnforceAllPlan', () => {
  it("enforces enforceable repositories and unenforces only this CLA Group's", () => {
    const plan = githubOrgEnforceAllPlan(
      [
        repo({ githubId: '1' }),
        repo({ githubId: '2', repositoryId: 'r2', enforced: true, ownership: 'this-project', claGroupId: GROUP }),
        repo({ githubId: '3', repositoryId: 'r3', enforced: true, ownership: 'other-project' }),
        repo({ githubId: '', repositoryId: 'r4', reachable: false, ownership: 'this-project', claGroupId: GROUP }),
      ],
      GROUP
    );
    expect(plan).toEqual({ enforceGithubIds: ['1'], unenforceRepositoryIds: ['r2'], allEnforced: false, disabled: false });
  });

  it('unenforces a repository this CLA Group enforces even when the app can no longer reach it', () => {
    const plan = githubOrgEnforceAllPlan([repo({ repositoryId: 'r1', enforced: true, reachable: false, ownership: 'this-project', claGroupId: GROUP })], GROUP);
    expect(plan.unenforceRepositoryIds).toEqual(['r1']);
    expect(plan.disabled).toBe(false);
  });

  it('is all enforced when nothing is left to enforce', () => {
    const plan = githubOrgEnforceAllPlan([repo({ repositoryId: 'r1', enforced: true, ownership: 'this-project', claGroupId: GROUP })], GROUP);
    expect(plan.allEnforced).toBe(true);
    expect(plan.disabled).toBe(false);
  });

  it('is disabled when every repository is locked or unreachable', () => {
    const plan = githubOrgEnforceAllPlan([repo({ ownership: 'other-project' }), repo({ reachable: false })], GROUP);
    expect(plan).toEqual({ enforceGithubIds: [], unenforceRepositoryIds: [], allEnforced: false, disabled: true });
  });
});

describe('githubOrgDisassociateBlock', () => {
  it.each([
    ['no enforced repository', [repo(), repo({ ownership: 'other-project' })], ''],
    ['enforced here', [repo({ enforced: true, ownership: 'this-project', claGroupId: GROUP })], PROJECT_GITHUB_REPO_COPY.disassociateBlocked],
    [
      'enforced by another project',
      [repo({ enforced: true, ownership: 'other-project' })],
      `${PROJECT_GITHUB_REPO_COPY.disassociateBlocked} ${PROJECT_GITHUB_REPO_COPY.disassociateBlockedOtherProject}`,
    ],
  ] as const)('%s', (_label, repositories, expected) => {
    expect(githubOrgDisassociateBlock([...repositories])).toBe(expected);
  });
});
