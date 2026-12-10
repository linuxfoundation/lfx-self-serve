// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { buildFormationStageStrip, getFormationStageShortLabel } from './formation-stage-strip.utils';

describe('buildFormationStageStrip', () => {
  it.each([
    ['Prospect', ['current', 'upcoming', 'upcoming', 'upcoming']],
    ['Formation - Exploratory', ['done', 'current', 'upcoming', 'upcoming']],
    ['Formation - Engaged', ['done', 'done', 'current', 'upcoming']],
    ['Active', ['done', 'done', 'done', 'current']],
    ['Formation - On Hold', ['upcoming', 'upcoming', 'upcoming', 'upcoming']],
  ])('marks %s', (stage, states) => {
    expect(buildFormationStageStrip(stage).map((step) => step.state)).toEqual(states);
  });

  it('labels Prospect as Draft', () => {
    expect(buildFormationStageStrip('Prospect')[0].label).toBe('Draft');
  });

  it('carries dates when given and null otherwise', () => {
    const steps = buildFormationStageStrip('Formation - Engaged', { exploratory: '2026-01-05' });
    expect(steps[1].date).toBe('2026-01-05');
    expect(steps[2].date).toBeNull();
  });
});

describe('getFormationStageShortLabel', () => {
  it.each([
    ['Prospect', 'Draft'],
    ['Formation - Exploratory', 'Exploratory'],
    ['Formation - Engaged', 'Engaged'],
    ['Formation - On Hold', 'On hold'],
    ['Formation - Disengaged', 'Disengaged'],
    ['Active', 'Active'],
    ['Formation - Something New', 'Something New'],
  ])('%s -> %s', (stage, label) => {
    expect(getFormationStageShortLabel(stage)).toBe(label);
  });
});
