// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { emptyLinkedInObjectiveDraft } from './campaign-linkedin-objective-form.utils';
import { linkedInEngagementChosen, linkedInEngagementOffered, linkedInEngagementRefusal } from './campaign-linkedin-engagement.utils';

const O = 'linkedInConfig.objective';
const T = 'linkedInConfig.bidding.targetAmount';
const F = 'linkedInConfig.format';
const cfg = (over: Record<string, unknown>): Record<string, unknown> => ({ objective: 'engagement', ...over });

describe('linkedInEngagementRefusal', () => {
  it.each([
    ['no linkedInConfig', null],
    ['another objective, even with a manual bid', { objective: 'traffic', bidding: { strategy: 'manual', bidAmount: 5 } }],
    ['no objective', {}],
    ['an image ad', cfg({})],
    ['an explicit single image', cfg({ format: 'single_image' })],
    ['a carousel', cfg({ format: 'carousel' })],
    ['explicit automatic bidding', cfg({ bidding: { strategy: 'automatic' } })],
  ])('accepts %s', (_label, raw) => {
    expect(linkedInEngagementRefusal(raw, true)).toBeNull();
  });

  // campaign-service#836 refuses each of these with a 400 before any job.
  it.each([
    ['engagement while this deployment cannot send it', cfg({}), false, O],
    ['a target cost', cfg({ bidding: { strategy: 'automatic', targetAmount: 12.5 } }), true, T],
    ['a null target cost', cfg({ bidding: { strategy: 'automatic', targetAmount: null } }), true, T],
    ['Text Ads', cfg({ format: 'text' }), true, F],
    ['a boosted post', cfg({ format: 'boost' }), true, F],
    ['a document, already an engagement ad by default', cfg({ format: 'document' }), true, O],
    ['a manual bid', cfg({ bidding: { strategy: 'manual', bidAmount: 5 } }), true, O],
  ])('refuses %s', (_label, raw, enabled, field) => {
    expect(linkedInEngagementRefusal(raw, enabled)?.field).toBe(field);
  });
});

describe('linkedInEngagementOffered', () => {
  it.each([
    ['single_image', true, true],
    ['video', true, true],
    ['carousel', true, true],
    ['document', true, false],
    ['text', true, false],
    ['boost', true, false],
    ['single_image', false, false],
  ])('%s with the capability %s: %s', (format, available, expected) => {
    expect(linkedInEngagementOffered(available, format)).toBe(expected);
  });
});

describe('linkedInEngagementChosen', () => {
  it.each([
    ['engagement', true],
    ['traffic', false],
    [null, false],
  ] as const)('%s: %s', (objective, expected) => {
    expect(linkedInEngagementChosen({ ...emptyLinkedInObjectiveDraft(), objective })).toBe(expected);
  });
});
