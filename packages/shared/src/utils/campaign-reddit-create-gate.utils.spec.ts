// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { RedditCreateCapabilityFacts } from '../interfaces/campaign.interface';
import { redditCreateCapabilityBlock } from './campaign-reddit-create-gate.utils';

describe('redditCreateCapabilityBlock', () => {
  const facts = (overrides: Partial<RedditCreateCapabilityFacts> = {}): RedditCreateCapabilityFacts => ({
    redditSelected: true,
    redditCreativeEnabled: null,
    read: 'unknown',
    briefSaved: true,
    persistenceOff: false,
    ...overrides,
  });

  it.each([
    ['the read answered yes', { redditCreativeEnabled: true }],
    ['the read answered no', { redditCreativeEnabled: false }],
    ['Reddit is not selected', { redditSelected: false }],
    ['briefs are not persisted', { persistenceOff: true, briefSaved: false }],
  ])('does not block when %s', (_label, overrides) => {
    expect(redditCreateCapabilityBlock(facts(overrides))).toBeNull();
  });

  it.each([
    ['pending', { read: 'pending' as const }],
    ['pending', { read: 'pending' as const, briefSaved: false }],
    ['unsaved', { briefSaved: false }],
    ['failed', { read: 'failed' as const }],
    ['failed', {}],
  ])('blocks as %s while the read has not answered', (kind, overrides) => {
    expect(redditCreateCapabilityBlock(facts(overrides))?.kind).toBe(kind);
  });
});
