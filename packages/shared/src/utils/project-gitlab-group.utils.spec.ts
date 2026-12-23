// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { PROJECT_GITLAB_GROUP_COPY } from '../constants/cla.constants';
import {
  buildGitlabInstallInstructions,
  gitlabGroupPathFromUrl,
  gitlabGroupRejectionCopy,
  gitlabGroupRowState,
  gitlabGroupUrl,
  isSameGitlabGroupPath,
  toGitlabInstallUrl,
} from './project-gitlab-group.utils';

describe('gitlabGroupPathFromUrl', () => {
  it.each([
    ['https://gitlab.com/synthetic-group', 'synthetic-group'],
    ['https://gitlab.com/synthetic-group/', 'synthetic-group'],
    ['  https://gitlab.com/synthetic-group/sub.team/deep_one  ', 'synthetic-group/sub.team/deep_one'],
    ['https://GitLab.com/Synthetic-Group', 'Synthetic-Group'],
    ['https://gitlab.com/groups/synthetic-group/sub', 'synthetic-group/sub'],
    ['https://gitlab.com/synthetic-group/my-team.v2', 'synthetic-group/my-team.v2'],
  ])('reads %s as %s', (value, expected) => {
    expect(gitlabGroupPathFromUrl(value)).toBe(expected);
  });

  it.each([
    'gitlab.com/synthetic-group',
    'http://gitlab.com/synthetic-group',
    'https://example.org/synthetic-group',
    'https://gitlab.com/',
    'https://gitlab.com',
    'https://gitlab.com/synthetic group',
    'https://gitlab.com/synthetic-group?tab=projects',
    'https://gitlab.com//synthetic-group',
    'https://gitlab.com/synthetic-group/-/settings',
    'https://gitlab.com/synthetic-group/../other-group',
    'https://gitlab.com/./synthetic-group',
    'https://gitlab.com/groups/..',
    '',
  ])('rejects %s', (value) => {
    expect(gitlabGroupPathFromUrl(value)).toBeNull();
  });

  it('rejects a URL longer than EasyCLA stores', () => {
    expect(gitlabGroupPathFromUrl(`https://gitlab.com/${'a'.repeat(256)}`)).toBeNull();
    expect(gitlabGroupPathFromUrl(`https://gitlab.com/${'a'.repeat(255)}`)).toBe('a'.repeat(255));
  });
});

describe('gitlabGroupUrl', () => {
  it('builds the gitlab.com address of a full path', () => {
    expect(gitlabGroupUrl('synthetic-group/sub')).toBe('https://gitlab.com/synthetic-group/sub');
  });
});

describe('isSameGitlabGroupPath', () => {
  it('compares full paths without case', () => {
    expect(isSameGitlabGroupPath('Synthetic-Group/Sub', 'synthetic-group/sub')).toBe(true);
    expect(isSameGitlabGroupPath('synthetic-group/sub', 'synthetic-group')).toBe(false);
  });
});

describe('gitlabGroupRowState', () => {
  it.each([
    ['connected', true, 'installed'],
    ['partial_connection', true, 'installed'],
    ['connection_failure', true, 'unreadable'],
    ['no_connection', false, 'not-installed'],
  ] as const)('maps %s to %s', (connectionStatus, installed, expected) => {
    expect(gitlabGroupRowState({ connectionStatus, installed })).toBe(expected);
  });
});

describe('gitlabGroupRejectionCopy', () => {
  it('names a group already in another project', () => {
    expect(
      gitlabGroupRejectionCopy('unable to add or update the GitLab Group/Organization - already taken by another project: synthetic (a0000000000000AAA)')
    ).toBe('GitLab group already exists in another project');
  });

  it('asks to unenforce first when repositories under the group are still enabled', () => {
    expect(
      gitlabGroupRejectionCopy(
        'EasyCLA - 400 Bad Request - problem deleting Gitlab Group - error: the following repositories are still enabled under the GitLab Group/Organization: synthetic-group - synthetic-group/repo'
      )
    ).toBe(PROJECT_GITLAB_GROUP_COPY.disassociateBlocked);
  });

  it('keeps copy the server already mapped', () => {
    expect(gitlabGroupRejectionCopy('GitLab group already exists in another project')).toBe('GitLab group already exists in another project');
  });

  it('falls back for any other rejection', () => {
    expect(gitlabGroupRejectionCopy('unable to add GitLab organization')).toBe(PROJECT_GITLAB_GROUP_COPY.rejectedFallback);
    expect(gitlabGroupRejectionCopy(null)).toBe(PROJECT_GITLAB_GROUP_COPY.rejectedFallback);
  });
});

describe('toGitlabInstallUrl', () => {
  it('keeps GitLab OAuth authorize links', () => {
    const url = 'https://gitlab.com/oauth/authorize?client_id=synthetic&response_type=code&state=synthetic-state';
    expect(toGitlabInstallUrl(url)).toBe(url);
  });

  it.each([
    null,
    undefined,
    '',
    'http://gitlab.com/oauth/authorize?state=synthetic',
    'https://example.org/oauth/authorize?state=synthetic',
    'https://gitlab.com.example.org/oauth/authorize?state=synthetic',
    'https://gitlab.com/synthetic-group',
    'javascript:alert(1)',
  ])('drops %s', (url) => {
    expect(toGitlabInstallUrl(url)).toBeNull();
  });
});

describe('buildGitlabInstallInstructions', () => {
  it('names the group, the project and the authorization link', () => {
    const text = buildGitlabInstallInstructions({
      fullPath: 'synthetic-group/sub',
      projectName: 'Synthetic Project',
      installUrl: 'https://gitlab.com/oauth/authorize?state=synthetic',
    });

    expect(text).toContain('GitLab group "synthetic-group/sub" so Synthetic Project can check');
    expect(text).toContain('owner of gitlab.com/synthetic-group/sub');
    expect(text).toContain('2. Go to https://gitlab.com/oauth/authorize?state=synthetic');
  });
});
