// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PROJECT_GITHUB_ORG_COPY, PROJECT_GITHUB_ORG_REJECTIONS, PROJECT_GITHUB_REPO_COPY } from '../constants/cla.constants';
import { GITHUB_ACCOUNT_NAME_PATTERN } from '../constants/regex.constants';
import type {
  ProjectGithubEnforceAllPlan,
  ProjectGithubInstallInstructionsInput,
  ProjectGithubOrganization,
  ProjectGithubOrganizationRowState,
  ProjectGithubRepository,
  ProjectGithubRepositoryRowState,
} from '../interfaces/cla.interface';
import { isSameClaGroup } from './cla-identifier.utils';

export function isValidGithubOrgName(name: string): boolean {
  return GITHUB_ACCOUNT_NAME_PATTERN.test(name);
}

export function githubOrgRowState({
  installed,
  connectionStatus,
}: Pick<ProjectGithubOrganization, 'installed' | 'connectionStatus'>): ProjectGithubOrganizationRowState {
  if (!installed) return 'not-installed';
  return connectionStatus === 'connection_failure' ? 'unreadable' : 'installed';
}

export function githubOrgRejectionCopy(message: string | null | undefined): string {
  const lower = (message ?? '').toLowerCase();
  return PROJECT_GITHUB_ORG_REJECTIONS.find((rejection) => lower.includes(rejection.match))?.copy ?? PROJECT_GITHUB_ORG_COPY.rejectedFallback;
}

export function buildGithubInstallInstructions({ organizationName, projectName, appUrl }: ProjectGithubInstallInstructionsInput): string {
  return [
    `Please install the EasyCLA GitHub App on the GitHub organization "${organizationName}" so ${projectName} can check that contributors have signed a CLA.`,
    '',
    `You need to be an owner of github.com/${organizationName}.`,
    '',
    `1. Go to ${appUrl}`,
    "2. Make sure you're signed in to GitHub.",
    '3. Click "Configure" (top right).',
    `4. Choose the organization "${organizationName}".`,
    `5. Choose "All repositories", or only the repositories ${projectName} needs CLA checks on, and click Install.`,
    "6. Reply to let me know it's done.",
  ].join('\n');
}

type EnforceableRepository = Pick<ProjectGithubRepository, 'enforced' | 'reachable' | 'ownership' | 'claGroupId'>;

export function githubRepoLockReason(repository: EnforceableRepository, claGroupId: string): string {
  if (repository.ownership === 'other-project') {
    return repository.enforced ? PROJECT_GITHUB_REPO_COPY.lockedOtherProjectEnforced : PROJECT_GITHUB_REPO_COPY.lockedOtherProjectLinked;
  }
  if (repository.ownership === 'this-project' && repository.enforced && !isSameClaGroup(repository.claGroupId, claGroupId)) {
    return PROJECT_GITHUB_REPO_COPY.lockedOtherClaGroup;
  }
  return '';
}

export function githubRepoRowState(repository: EnforceableRepository, claGroupId: string): ProjectGithubRepositoryRowState {
  if (githubRepoLockReason(repository, claGroupId)) return 'locked';
  if (!repository.reachable) return 'unreachable';
  return repository.enforced ? 'enforced' : 'enforceable';
}

export function githubOrgEnforceAllPlan(repositories: ProjectGithubRepository[], claGroupId: string): ProjectGithubEnforceAllPlan {
  const enforceGithubIds: string[] = [];
  const unenforceRepositoryIds: string[] = [];
  for (const repository of repositories) {
    const state = githubRepoRowState(repository, claGroupId);
    if (state === 'enforceable' && repository.githubId) enforceGithubIds.push(repository.githubId);
    if (canUnenforce(state, repository.enforced) && repository.repositoryId) unenforceRepositoryIds.push(repository.repositoryId);
  }
  const eligible = enforceGithubIds.length + unenforceRepositoryIds.length;
  return { enforceGithubIds, unenforceRepositoryIds, allEnforced: eligible > 0 && enforceGithubIds.length === 0, disabled: eligible === 0 };
}

function canUnenforce(state: ProjectGithubRepositoryRowState, enforced: boolean): boolean {
  return state === 'enforced' || (state === 'unreachable' && enforced);
}

export function githubOrgDisassociateBlock(repositories: Pick<ProjectGithubRepository, 'enforced' | 'ownership'>[]): string {
  const enforced = repositories.filter((repository) => repository.enforced);
  if (enforced.length === 0) return '';
  const elsewhere = enforced.some((repository) => repository.ownership === 'other-project');
  return elsewhere
    ? `${PROJECT_GITHUB_REPO_COPY.disassociateBlocked} ${PROJECT_GITHUB_REPO_COPY.disassociateBlockedOtherProject}`
    : PROJECT_GITHUB_REPO_COPY.disassociateBlocked;
}
