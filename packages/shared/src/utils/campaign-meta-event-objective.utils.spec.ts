// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignImplementationDraft } from '../interfaces/campaign.interface';
import {
  metaEventClicksNote,
  metaEventDefaultObjective,
  metaEventObjectiveSeed,
  metaEventObjectiveSeedPendingFromDraft,
  metaEventPixelOffered,
} from './campaign-meta-event-objective.utils';

const PIXEL = '123456789012345';

describe('metaEventDefaultObjective', () => {
  it.each([
    // [programType, capability, pixelId, expected]
    ['events', true, PIXEL, 'conversions'],
    ['events', true, `  ${PIXEL}  `, 'conversions'],
    ['events', true, '', 'traffic'],
    ['events', true, 'PIX9', 'traffic'],
    ['events', false, PIXEL, 'traffic'],
    ['events', false, '', 'traffic'],
    ['events', null, PIXEL, null],
    ['events', undefined, PIXEL, null],
    ['education', true, PIXEL, null],
    ['education', false, '', null],
    ['education', null, '', null],
    [undefined, true, PIXEL, null],
  ] as const)('%s, capability %s, pixel %j → %s', (programType, conversionEventEnabled, pixelId, expected) => {
    expect(metaEventDefaultObjective({ programType, conversionEventEnabled, pixelId })).toBe(expected);
  });
});

describe('metaEventObjectiveSeed', () => {
  it.each([
    // [label, current, programType, capability, pixelId, seedPending, expected]
    ['an event with a pixel moves to conversions', 'traffic', 'events', true, PIXEL, true, 'conversions'],
    ['an event without a pixel stays on traffic', 'traffic', 'events', true, '', true, 'traffic'],
    ['a cleared pixel goes back to traffic', 'conversions', 'events', true, '', true, 'traffic'],
    ['capability off goes back to traffic', 'conversions', 'events', false, PIXEL, true, 'traffic'],
    ['an unanswered capability does not decide', 'conversions', 'events', null, '', true, null],
    ['already on conversions stays there', 'conversions', 'events', true, PIXEL, true, 'conversions'],
    ['an operator choice stands', 'traffic', 'events', true, PIXEL, false, null],
    ['an objective the seed never writes stands', 'awareness', 'events', true, PIXEL, true, null],
    ['a course keeps the default', 'traffic', 'education', true, PIXEL, true, null],
  ] as const)('%s', (_label, current, programType, conversionEventEnabled, pixelId, seedPending, expected) => {
    expect(metaEventObjectiveSeed(current, { programType, conversionEventEnabled, pixelId }, seedPending)).toBe(expected);
  });
});

describe('metaEventPixelOffered', () => {
  it.each([
    ['events', true, true, 'traffic', true],
    ['events', true, true, 'conversions', true],
    ['events', true, true, 'awareness', false],
    ['events', false, true, 'traffic', false],
    ['events', null, true, 'traffic', false],
    ['events', true, false, 'traffic', false],
    ['education', true, true, 'traffic', false],
  ] as const)('%s, capability %s, pending %s, %s → %s', (programType, conversionEventEnabled, seedPending, objective, expected) => {
    expect(metaEventPixelOffered({ programType, conversionEventEnabled, seedPending, objective })).toBe(expected);
  });
});

describe('metaEventClicksNote', () => {
  it.each([
    // [programType, capability, pixelId, seedPending, objective, expected fragment or null]
    ['events', true, '', true, 'traffic', 'no Meta Pixel ID is set'],
    ['events', true, 'PIX9', true, 'traffic', 'must be numbers only'],
    ['events', true, '   ', true, 'traffic', 'no Meta Pixel ID is set'],
    ['events', false, PIXEL, true, 'traffic', 'conversion events are not turned on'],
    ['events', null, '', true, 'traffic', null],
    ['events', true, PIXEL, true, 'conversions', null],
    ['events', true, '', false, 'traffic', null],
    ['events', true, '', true, 'awareness', null],
    ['education', true, '', true, 'traffic', null],
    ['education', false, '', true, 'traffic', null],
  ] as const)('%s, capability %s, pixel %j, pending %s, %s → %s', (programType, conversionEventEnabled, pixelId, seedPending, objective, expected) => {
    const note = metaEventClicksNote({ programType, conversionEventEnabled, pixelId, seedPending, objective });
    if (expected === null) expect(note).toBeNull();
    else expect(note).toContain(expected);
  });

  it('never says organization', () => {
    for (const conversionEventEnabled of [true, false]) {
      const note = metaEventClicksNote({ programType: 'events', conversionEventEnabled, pixelId: '', seedPending: true, objective: 'traffic' });
      expect(note?.toLowerCase()).not.toContain('organization');
    }
  });
});

describe('metaEventObjectiveSeedPendingFromDraft', () => {
  it.each([
    [{ metaEventObjectiveSeedPending: true, metaObjective: 'conversions' }, true],
    [{ metaEventObjectiveSeedPending: false, metaObjective: 'traffic' }, false],
    // A draft saved before the flag existed: its objective is the operator's answer.
    [{ metaObjective: 'traffic' }, false],
    [{}, null],
  ] satisfies [Pick<CampaignImplementationDraft, 'metaEventObjectiveSeedPending' | 'metaObjective'>, boolean | null][])('%o → %s', (draft, expected) => {
    expect(metaEventObjectiveSeedPendingFromDraft(draft)).toBe(expected);
  });
});
