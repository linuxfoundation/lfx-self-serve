// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { googleChannelSettingsFields, googleChannelSettingsRefusal } from './campaign-google-channel-settings.utils';

describe('googleChannelSettingsFields', () => {
  const both = { displayOptimizedTargeting: true, performanceMaxFinalUrlExpansion: true };

  it.each([
    ['display, both on', 'display', both, { displayOptimizedTargeting: true }],
    ['performance-max, both on', 'performance-max', both, { performanceMaxFinalUrlExpansion: true }],
    ['search, both on', 'search', both, {}],
    ['demand-gen, both on', 'demand-gen', both, {}],
    ['no channel', null, both, {}],
    ['display, untouched', 'display', {}, {}],
    ['display, false is omitted, never sent', 'display', { displayOptimizedTargeting: false }, {}],
    ['performance-max, a non-boolean is not sent', 'performance-max', { performanceMaxFinalUrlExpansion: 'true' }, {}],
  ] as const)('%s', (_name, channel, settings, want) => {
    expect(googleChannelSettingsFields(channel, settings)).toEqual(want);
  });
});

describe('googleChannelSettingsRefusal', () => {
  it.each([
    ['absent', {}, 'display', null],
    ['false off channel', { displayOptimizedTargeting: false, performanceMaxFinalUrlExpansion: false }, 'search', null],
    ['null', { displayOptimizedTargeting: null }, 'search', null],
    ['true on its own channel', { displayOptimizedTargeting: true }, 'display', null],
    ['pmax true on its own channel', { performanceMaxFinalUrlExpansion: true }, 'performance-max', null],
    ['optimized targeting on search', { displayOptimizedTargeting: true }, 'search', 'only on Display campaigns, not on Search campaigns'],
    ['url expansion on display', { performanceMaxFinalUrlExpansion: true }, 'display', 'only on Performance Max campaigns, not on Display'],
    ['not a boolean', { displayOptimizedTargeting: 'yes' }, 'display', 'must be true or false'],
  ] as const)('%s', (_name, body, channel, want) => {
    const got = googleChannelSettingsRefusal(body, channel);
    if (want === null) expect(got).toBeNull();
    else expect(got?.message).toContain(want);
  });
});
