// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GITLAB_GROUP_URL_MAX_LENGTH, PROJECT_GITLAB_GROUP_COPY, PROJECT_GITLAB_GROUP_REJECTIONS } from '../constants/cla.constants';
import { GITLAB_GROUP_URL_PATTERN } from '../constants/regex.constants';
import type { ProjectGithubOrganizationRowState, ProjectGitlabGroup, ProjectGitlabInstallInstructionsInput } from '../interfaces/cla.interface';
import { isHttpsUrl } from './url.utils';

export function gitlabGroupPathFromUrl(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length > GITLAB_GROUP_URL_MAX_LENGTH) return null;
  const match = GITLAB_GROUP_URL_PATTERN.exec(trimmed);
  if (!match) return null;
  const path = match[1].replace(/^groups\//i, '');
  if (!path || path.split('/').some((segment) => segment === '-' || /^\.+$/.test(segment))) return null;
  return path;
}

export function gitlabGroupUrl(fullPath: string): string {
  return `https://gitlab.com/${fullPath}`;
}

export function isSameGitlabGroupPath(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function gitlabGroupRowState({
  installed,
  connectionStatus,
}: Pick<ProjectGitlabGroup, 'installed' | 'connectionStatus'>): ProjectGithubOrganizationRowState {
  if (!installed) return 'not-installed';
  return connectionStatus === 'connection_failure' ? 'unreadable' : 'installed';
}

export function gitlabGroupRejectionCopy(message: string | null | undefined): string {
  const lower = (message ?? '').toLowerCase();
  return (
    PROJECT_GITLAB_GROUP_REJECTIONS.find((rejection) => lower.includes(rejection.match) || message === rejection.copy)?.copy ??
    PROJECT_GITLAB_GROUP_COPY.rejectedFallback
  );
}

export function toGitlabInstallUrl(url: string | null | undefined): string | null {
  if (!url || !isHttpsUrl(url)) return null;
  const parsed = new URL(url);
  return parsed.hostname === 'gitlab.com' && parsed.pathname === '/oauth/authorize' ? parsed.toString() : null;
}

export function buildGitlabInstallInstructions({ fullPath, projectName, installUrl }: ProjectGitlabInstallInstructionsInput): string {
  return [
    `Please authorize the EasyCLA GitLab App on the GitLab group "${fullPath}" so ${projectName} can check that contributors have signed a CLA.`,
    '',
    `You need to be an owner of gitlab.com/${fullPath}.`,
    '',
    "1. Make sure you're signed in to GitLab.",
    `2. Go to ${installUrl ?? ''}`,
    '3. Review the permissions and click "Authorize".',
    "4. When GitLab shows the success page, close that window and reply to let me know it's done.",
  ].join('\n');
}
