// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaOptimizationGoalConflict } from './campaign-meta-optimization-goal.utils';

describe('metaOptimizationGoalConflict (#8094)', () => {
  const IMAGE = { primaryText: 'a', imageAssetId: 'i' };
  const VIDEO = { primaryText: 'a', videoAssetId: 'v' };
  const CAP = { maxImpressions: 2, intervalDays: 7 };

  it.each([
    ['no meta config', undefined],
    ['no goal beside a cap', { frequencyCap: CAP, costCap: 5 }],
    ['reach with a frequency cap', { optimizationGoal: 'reach', frequencyCap: CAP }],
    ['ThruPlay with a cap and only videos', { optimizationGoal: 'THRUPLAY', frequencyCap: CAP, variants: [VIDEO, VIDEO] }],
    ['link clicks with a cost goal', { optimizationGoal: 'LINK_CLICKS', costCap: 5 }],
    ['ad recall lift with only images', { optimizationGoal: 'AD_RECALL_LIFT', variants: [IMAGE, IMAGE] }],
    ['ad recall lift with only videos', { optimizationGoal: 'AD_RECALL_LIFT', variants: [VIDEO] }],
    ['impressions with a null cap', { optimizationGoal: 'IMPRESSIONS', frequencyCap: null, costCap: null }],
  ])('accepts %s', (_label, meta) => {
    expect(metaOptimizationGoalConflict(meta)).toBeNull();
  });

  it.each([
    ['impressions with a frequency cap', { optimizationGoal: ' impressions ', frequencyCap: CAP }, 'needs the Reach or ThruPlay'],
    ['ad recall lift with a frequency cap', { optimizationGoal: 'AD_RECALL_LIFT', frequencyCap: CAP }, 'needs the Reach or ThruPlay'],
    ['reach with a cost goal', { optimizationGoal: 'REACH', costCap: 5 }, "can't be used with the Reach or Impressions"],
    ['ad recall lift with a mix', { optimizationGoal: 'AD_RECALL_LIFT', variants: [IMAGE, VIDEO] }, 'all images or all videos'],
    ['ThruPlay with an image', { optimizationGoal: 'THRUPLAY', variants: [VIDEO, IMAGE] }, 'every ad needs a video'],
    ['ThruPlay with no ads', { optimizationGoal: 'THRUPLAY' }, 'every ad needs a video'],
    ['ThruPlay with a carousel', { optimizationGoal: 'THRUPLAY', format: 'Carousel', variants: [VIDEO, VIDEO] }, 'carousel or an existing post'],
    ['ThruPlay with a promoted post', { optimizationGoal: 'THRUPLAY', boostPost: '1_2', variants: [VIDEO] }, 'carousel or an existing post'],
  ])('refuses %s', (_label, meta, message) => {
    const refusal = metaOptimizationGoalConflict(meta);
    expect(refusal?.field).toBe('metaConfig.optimizationGoal');
    expect(refusal?.message).toContain(message);
  });
});
