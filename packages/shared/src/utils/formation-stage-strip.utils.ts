// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FORMATION_PIPELINE_STAGE_LABELS, FORMATION_STAGE_PREFIX, FORMATION_STRIP_STAGES } from '../constants/formation-pipeline.constants';
import type { FormationStripStageKey, FormationStripStep, FormationStripStepState } from '../interfaces/formation-pipeline.interface';
import { getPipelineStageKey } from './formation-pipeline.utils';

function stepState(index: number, currentIndex: number): FormationStripStepState {
  if (index < currentIndex) return 'done';
  if (index === currentIndex) return 'current';
  return 'upcoming';
}

/**
 * Builds the strip for a stored stage. A stage outside the four (On hold, Disengaged, Confidential) marks no step
 * current: the page shows that stage as a badge instead. `dates` maps a strip key to the ISO date it was reached.
 */
export function buildFormationStageStrip(
  stage: string | null | undefined,
  dates: Partial<Record<FormationStripStageKey, string | null>> = {}
): FormationStripStep[] {
  const currentIndex = FORMATION_STRIP_STAGES.findIndex((entry) => entry.upstream === stage);
  return FORMATION_STRIP_STAGES.map((entry, index) => ({
    key: entry.key,
    label: entry.label,
    state: currentIndex === -1 ? 'upcoming' : stepState(index, currentIndex),
    date: dates[entry.key] ?? null,
  }));
}

/** Plain stage label for the formation page: the pipeline's label for a pipeline stage (Prospect is "Draft"), else the stored value without its "Formation - " prefix. */
export function getFormationStageShortLabel(stage: string | null | undefined): string {
  const value = stage ?? '';
  const key = getPipelineStageKey(value);
  if (key) return FORMATION_PIPELINE_STAGE_LABELS[key];
  return value.startsWith(FORMATION_STAGE_PREFIX) ? value.slice(FORMATION_STAGE_PREFIX.length) : value;
}
