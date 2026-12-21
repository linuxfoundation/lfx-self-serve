// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleContentLabelsField,
  googleContentLabelsFromDraft,
  googleContentLabelsHeldMessage,
  googleContentLabelsRefusal,
} from './campaign-google-content-suitability.utils';

describe('googleContentLabelsRefusal', () => {
  const labels = ['TRAGEDY', 'SOCIAL_ISSUES'];
  it.each([
    ['absent, flag off', undefined, false, 'display', null],
    ['null, flag off', null, false, 'search', null],
    ['empty, flag off', [], false, 'performance-max', null],
    ['labels on Display', labels, true, 'display', null],
    ['labels on Demand Gen', ['VIDEO_RATING_DV_MA', 'LIVE_STREAMING_VIDEO'], true, 'demand-gen', null],
    ['labels while the flag is off', labels, false, 'display', 'not enabled on this deployment'],
    ['a non-list', 'TRAGEDY', true, 'display', 'must be a list'],
    ['an unknown label', ['GAMBLING'], true, 'display', 'must be a list of the content labels'],
    ['a brand suitability label campaign-service refuses', ['BRAND_SUITABILITY_POLITICS'], true, 'display', 'must be a list'],
    ['lower case', ['tragedy'], true, 'display', 'must be a list'],
    ['Performance Max', labels, true, 'performance-max', 'only on Display and Demand Gen campaigns, not on Performance Max campaigns'],
    ['Search', labels, true, 'search', 'only on Display and Demand Gen campaigns'],
    ['no channel', labels, true, undefined, 'only on Display and Demand Gen campaigns. Remove'],
  ])('%s', (_label, value, enabled, channel, expected) => {
    const refusal = googleContentLabelsRefusal(value, enabled, channel);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });
});

describe('googleContentLabelsField', () => {
  it.each([
    ['display', ['TRAGEDY', 'TRAGEDY', 'PROFANITY'], { excludedContentLabels: ['TRAGEDY', 'PROFANITY'] }],
    ['demand-gen', ['EMBEDDED_VIDEO'], { excludedContentLabels: ['EMBEDDED_VIDEO'] }],
    ['display', [], {}],
    ['display', undefined, {}],
    ['display', ['GAMBLING'], {}],
    ['performance-max', ['TRAGEDY'], {}],
    ['search', ['TRAGEDY'], {}],
  ])('on %s sends %o as %o', (channel, value, expected) => {
    expect(googleContentLabelsField(channel, value)).toEqual(expected);
  });
});

describe('googleContentLabelsFromDraft', () => {
  it.each([
    [
      ['TRAGEDY', 'PROFANITY'],
      ['TRAGEDY', 'PROFANITY'],
    ],
    [['TRAGEDY', 'GAMBLING', 'TRAGEDY', 3], ['TRAGEDY']],
    ['TRAGEDY', []],
    [null, []],
  ])('restores %o as %o', (value, expected) => {
    expect(googleContentLabelsFromDraft(value)).toEqual(expected);
  });
});

describe('googleContentLabelsHeldMessage', () => {
  it('says nothing with no labels, or when the labels can be sent', () => {
    expect(googleContentLabelsHeldMessage([], false, false)).toBeNull();
    expect(googleContentLabelsHeldMessage(['TRAGEDY'], true, true)).toBeNull();
  });

  it('names a firm no, and an unanswered capability, differently', () => {
    expect(googleContentLabelsHeldMessage(['TRAGEDY'], false, false)).toContain('not available on this deployment');
    expect(googleContentLabelsHeldMessage(['TRAGEDY'], null, false)).toContain('Could not confirm');
  });
});
