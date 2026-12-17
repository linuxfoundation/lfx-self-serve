// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GITHUB_ORG_NAME_PATTERN, PROJECT_GITHUB_ORG_COPY, PROJECT_GITHUB_ORG_REJECTIONS } from '../constants/cla.constants';
import type { ProjectGithubInstallInstructionsInput } from '../interfaces/cla.interface';

export function isValidGithubOrgName(name: string): boolean {
  return GITHUB_ORG_NAME_PATTERN.test(name);
}

/** The copy for EasyCLA's refusal of a new GitHub organization, matched on EasyCLA's message as PCC matches it. */
export function githubOrgRejectionCopy(message: string | null | undefined): string {
  const lower = (message ?? '').toLowerCase();
  return PROJECT_GITHUB_ORG_REJECTIONS.find((rejection) => lower.includes(rejection.match))?.copy ?? PROJECT_GITHUB_ORG_COPY.rejectedFallback;
}

/** Install steps a project admin can send to an owner of the GitHub organization. */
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
