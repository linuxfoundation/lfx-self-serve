// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ProjectStage } from '../enums/project-stage.enum';
import type { FormationStripStageKey, FormationStripStep, FormationStripStepState } from '../interfaces/formation-pipeline.interface';

/** Stages of the strip, in order. Draft is the v2 `Prospect` stage. */
export const FORMATION_STRIP_STAGES: readonly { key: FormationStripStageKey; label: string; upstream: string }[] = [
  { key: 'prospect', label: 'Draft', upstream: ProjectStage.Prospect },
  { key: 'exploratory', label: 'Exploratory', upstream: ProjectStage.FormationExploratory },
  { key: 'engaged', label: 'Engaged', upstream: ProjectStage.FormationEngaged },
  { key: 'active', label: 'Active', upstream: ProjectStage.Active },
];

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

const FORMATION_STAGE_PREFIX = 'Formation - ';

/** Plain stage label for the formation page: no "Formation - " prefix, Prospect as "Draft", "On Hold" as "On hold". Unknown stages lose only the prefix. */
export function getFormationStageShortLabel(stage: string | null | undefined): string {
  const value = stage ?? '';
  if (value === ProjectStage.Prospect) return 'Draft';
  if (value === ProjectStage.FormationOnHold) return 'On hold';
  return value.startsWith(FORMATION_STAGE_PREFIX) ? value.slice(FORMATION_STAGE_PREFIX.length) : value;
}
