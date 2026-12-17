// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { PROJECT_GITHUB_ORG_COPY } from '../constants/cla.constants';
import { buildGithubInstallInstructions, githubOrgRejectionCopy, githubOrgRowState, isValidGithubOrgName } from './project-github-org.utils';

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
