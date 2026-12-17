// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { campaignListBriefScope, readsCapabilitiesAfterRefusedSave } from './campaign-capability-read.utils';

describe('readsCapabilitiesAfterRefusedSave (#7301)', () => {
  it.each([
    ['unowned-brief-exists', true],
    ['stale-brief', false],
    ['superseded-after-write', false],
    ['unverified-validator', false],
    [undefined, false],
  ] as const)('%s', (conflict, expected) => {
    expect(readsCapabilitiesAfterRefusedSave(conflict)).toBe(expected);
  });
});

describe('campaignListBriefScope (#7301)', () => {
  it.each([
    ['a brief id', 'b1', '', 'b1'],
    ['a blank brief id', '', '', null],
    ['a blank brief id for the capabilities alone', '', 'true', ''],
    ['a brief id sent with capabilities only, which reads no brief', 'b1', 'true', ''],
    ['any other capabilities_only value', '', 'yes', null],
  ])('%s', (_name, briefId, capabilitiesOnly, expected) => {
    expect(campaignListBriefScope(briefId, capabilitiesOnly)).toBe(expected);
  });
});
