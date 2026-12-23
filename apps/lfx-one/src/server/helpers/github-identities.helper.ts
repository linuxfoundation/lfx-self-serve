// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Auth0Identity, GithubAccountOption } from '@lfx-one/shared/interfaces';

/**
 * Normalizes a linked-identity GitHub ID to the bare numeric form EasyCLA keys on.
 * Auth0 may return either a bare id ("13434323") or a "github|13434323" form —
 * accept both. Returns null for non-numeric values.
 */
export function normalizeGithubId(rawUserId: string): string | null {
  const stripped = rawUserId.includes('|') ? rawUserId.substring(rawUserId.indexOf('|') + 1) : rawUserId;
  return /^\d+$/.test(stripped) ? stripped : null;
}

/**
 * The GitHub accounts among an account's linked identities, in the order the identity provider
 * lists them. The username is the identity's trimmed nickname and may be blank; callers that need
 * one filter on it. An identity whose number cannot be read is dropped rather than refused: it can
 * never be selected, since no backend would attest an unreadable account either.
 */
export function mapGithubIdentities(identities: readonly Auth0Identity[]): GithubAccountOption[] {
  return identities
    .filter((identity) => identity.provider === 'github')
    .map((identity) => ({
      githubId: normalizeGithubId(identity.user_id),
      githubUsername: identity.profileData?.nickname?.trim() ?? '',
    }))
    .filter((account): account is GithubAccountOption => account.githubId !== null);
}
