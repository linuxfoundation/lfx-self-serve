// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { MicrosoftCreateCapabilityFacts } from '../interfaces/campaign.interface';
import { microsoftCreateCapabilityBlock } from './campaign-microsoft-create-gate.utils';

describe('microsoftCreateCapabilityBlock', () => {
  const facts = (overrides: Partial<MicrosoftCreateCapabilityFacts> = {}): MicrosoftCreateCapabilityFacts => ({
    microsoftSelected: true,
    microsoftScheduleEnabled: null,
    read: 'unknown',
    briefSaved: true,
    persistenceOff: false,
    ...overrides,
  });

  it.each([
    ['the read answered yes', { microsoftScheduleEnabled: true }],
    ['the read answered no', { microsoftScheduleEnabled: false }],
    ['Microsoft is not selected', { microsoftSelected: false }],
    ['briefs are not persisted', { persistenceOff: true, briefSaved: false }],
  ])('does not block when %s', (_label, overrides) => {
    expect(microsoftCreateCapabilityBlock(facts(overrides))).toBeNull();
  });

  it.each([
    ['pending', { read: 'pending' as const }],
    ['pending', { read: 'pending' as const, briefSaved: false }],
    ['unsaved', { briefSaved: false }],
    ['failed', { read: 'failed' as const }],
    ['failed', {}],
  ])('blocks as %s while the read has not answered', (kind, overrides) => {
    expect(microsoftCreateCapabilityBlock(facts(overrides))?.kind).toBe(kind);
  });
});
