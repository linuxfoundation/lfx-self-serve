// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GoogleCreateCapabilityFacts } from '../interfaces/campaign.interface';
import { googleBriefChannelSeed, googleCreateCapabilityBlock } from './campaign-google-create-gate.utils';

describe('googleBriefChannelSeed', () => {
  it.each([
    ['a Search and a Demand Gen block', { google_search: {}, google_display: {} }, { includeSearch: true, includeDemandGen: true }],
    ['the nested shape', { platforms: { google_search: {}, demand_gen: {} } }, { includeSearch: true, includeDemandGen: true }],
    ['Search only', { google_search: {} }, { includeSearch: true, includeDemandGen: false }],
    ['Demand Gen only', { demand_gen: {} }, { includeSearch: false, includeDemandGen: true }],
    ['neither block', { linkedin: {} }, { includeSearch: true, includeDemandGen: false }],
    ['no copy', null, { includeSearch: true, includeDemandGen: false }],
    ['a null block', { google_search: {}, google_display: null }, { includeSearch: true, includeDemandGen: false }],
  ])('opens with the channels planned for %s', (_label, copy, expected) => {
    expect(googleBriefChannelSeed(copy as Record<string, unknown> | null)).toEqual(expected);
  });
});

describe('googleCreateCapabilityBlock', () => {
  const facts = (overrides: Partial<GoogleCreateCapabilityFacts> = {}): GoogleCreateCapabilityFacts => ({
    googleSelected: true,
    googleCreativeEnabled: null,
    read: 'unknown',
    briefSaved: true,
    persistenceOff: false,
    ...overrides,
  });

  it('does not block once the capability has answered, or when Google is not selected', () => {
    expect(googleCreateCapabilityBlock(facts({ googleCreativeEnabled: true }))).toBeNull();
    expect(googleCreateCapabilityBlock(facts({ googleCreativeEnabled: false }))).toBeNull();
    expect(googleCreateCapabilityBlock(facts({ googleSelected: false }))).toBeNull();
  });

  it('stands down where briefs are not persisted, since no read can run and the legacy creator needs none', () => {
    expect(googleCreateCapabilityBlock(facts({ persistenceOff: true, briefSaved: false }))).toBeNull();
  });

  it('waits while a read is out', () => {
    expect(googleCreateCapabilityBlock(facts({ read: 'pending' }))?.kind).toBe('pending');
  });

  it('asks for a save when there is no saved brief to read against', () => {
    expect(googleCreateCapabilityBlock(facts({ briefSaved: false }))?.kind).toBe('unsaved');
  });

  it('offers a Retry after a failed read, or when none is out', () => {
    expect(googleCreateCapabilityBlock(facts({ read: 'failed' }))?.kind).toBe('failed');
    expect(googleCreateCapabilityBlock(facts({ read: 'unknown' }))?.kind).toBe('failed');
    expect(googleCreateCapabilityBlock(facts({ read: 'ready' }))?.kind).toBe('failed');
  });
});
