// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PROJECT_GITHUB_ORG_COPY, PROJECT_GITHUB_ORG_REJECTIONS } from '../constants/cla.constants';
import { GITHUB_ACCOUNT_NAME_PATTERN } from '../constants/regex.constants';
import type { ProjectGithubInstallInstructionsInput, ProjectGithubOrganization, ProjectGithubOrganizationRowState } from '../interfaces/cla.interface';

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
