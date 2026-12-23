// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Auth0Identity } from '@lfx-one/shared/interfaces';
import { describe, expect, it } from 'vitest';

import { mapGithubIdentities, normalizeGithubId } from './github-identities.helper';

const identity = (overrides: Partial<Auth0Identity>): Auth0Identity => ({
  provider: 'github',
  user_id: '1',
  connection: 'github',
  isSocial: true,
  ...overrides,
});

describe('normalizeGithubId', () => {
  it('accepts a bare numeric id', () => {
    expect(normalizeGithubId('13434323')).toBe('13434323');
  });

  it('strips a github| prefix', () => {
    expect(normalizeGithubId('github|13434323')).toBe('13434323');
  });

  it('rejects non-numeric values', () => {
    expect(normalizeGithubId('github|not-a-number')).toBeNull();
    expect(normalizeGithubId('octocat')).toBeNull();
  });
});

describe('mapGithubIdentities', () => {
  it('keeps GitHub identities in order, with the trimmed nickname as the username', () => {
    const accounts = mapGithubIdentities([
      identity({ user_id: '11', profileData: { nickname: ' octocat ' } }),
      identity({ provider: 'linkedin', user_id: 'li-1', connection: 'linkedin' }),
      identity({ user_id: 'github|22', profileData: { nickname: 'hubot' } }),
    ]);

    expect(accounts).toEqual([
      { githubId: '11', githubUsername: 'octocat' },
      { githubId: '22', githubUsername: 'hubot' },
    ]);
  });

  it('keeps a blank username and drops an unreadable id', () => {
    const accounts = mapGithubIdentities([identity({ user_id: '33' }), identity({ user_id: 'github|abc', profileData: { nickname: 'ghost' } })]);

    expect(accounts).toEqual([{ githubId: '33', githubUsername: '' }]);
  });
});
