// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { isHubSpotOnlyCampaignCreate } from './campaign-create-impersonation.utils';

describe('isHubSpotOnlyCampaignCreate (#7508)', () => {
  it.each([
    [['hubspot'], true],
    [['hubspot', 'hubspot'], true],
    [['hubspot', 'google-ads'], false],
    [['linkedin-ads'], false],
    [[], false],
    [undefined, false],
    [null, false],
    ['hubspot', false],
  ])('%j → %s', (platforms, expected) => {
    expect(isHubSpotOnlyCampaignCreate(platforms)).toBe(expected);
  });
});
