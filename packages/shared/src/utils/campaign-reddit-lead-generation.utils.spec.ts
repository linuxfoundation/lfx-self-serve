// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { redditLeadGenerationRefusal } from './campaign-reddit-lead-generation.utils';

describe('redditLeadGenerationRefusal', () => {
  it.each<[string, unknown, boolean, boolean]>([
    ['lead_generation, flag off', { objective: 'lead_generation' }, false, true],
    ['lead_generation, flag on', { objective: 'lead_generation' }, true, false],
    ['a case variant of the key, flag off', { Objective: 'lead_generation' }, false, true],
    ['another objective, flag off', { objective: 'conversions' }, false, false],
    ['no objective, flag off', {}, false, false],
    ['a near-miss value is left to campaign-service', { objective: 'Lead_Generation' }, false, false],
    ['not an object', 'lead_generation', false, false],
    ['an array', ['lead_generation'], false, false],
  ])('%s', (_name, raw, enabled, refused) => {
    const refusal = redditLeadGenerationRefusal(raw, enabled);
    expect(refusal !== null).toBe(refused);
    if (refusal) expect(refusal.field).toBe('redditConfig.objective');
  });
});
