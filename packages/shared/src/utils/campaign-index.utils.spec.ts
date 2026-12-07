// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { campaignIndexProjectParent } from './campaign-index.utils';

describe('campaignIndexProjectParent', () => {
  it.each<[string, string | null]>([
    ['0f1e2d3c-4b5a-4968-8776-655443322110', 'project:0f1e2d3c-4b5a-4968-8776-655443322110'],
    [' 0f1e2d3c-4b5a-4968-8776-655443322110 ', 'project:0f1e2d3c-4b5a-4968-8776-655443322110'],
    ['tlf', null],
    ['kubernetes-2027', null],
    ['', null],
    ['project:0f1e2d3c-4b5a-4968-8776-655443322110', null],
  ])('%j → %j', (uid, expected) => {
    expect(campaignIndexProjectParent(uid)).toBe(expected);
  });
});
