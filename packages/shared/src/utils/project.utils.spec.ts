// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { DRAFT_STAGE_SENTINEL } from '../constants/project-formation.constants';
import { ProjectStage } from '../enums/project-stage.enum';
import { computeIsFoundation, getFormationSubStageLabel, isFormationBlockStage, isFormationStage, isTestProjectName } from './project.utils';
import { TEST_PROJECT_NAMES } from '../constants/project-formation.constants';

describe('isFormationStage', () => {
  it.each([
    [ProjectStage.FormationExploratory, true],
    [ProjectStage.FormationEngaged, true],
    [ProjectStage.FormationOnHold, true],
    [ProjectStage.FormationDisengaged, true],
    [ProjectStage.FormationConfidential, true],
    [DRAFT_STAGE_SENTINEL, true],
    [ProjectStage.Active, false],
    [ProjectStage.Archived, false],
    [ProjectStage.Prospect, false],
  ])('returns %s for stage %s', (stage, expected) => {
    expect(isFormationStage(stage)).toBe(expected);
  });

  it('returns false for undefined/null/empty stage', () => {
    expect(isFormationStage(undefined)).toBe(false);
    expect(isFormationStage(null)).toBe(false);
    expect(isFormationStage('')).toBe(false);
  });

  it('returns false for a stage string colliding with an inherited Object.prototype member name', () => {
    expect(isFormationStage('toString')).toBe(false);
    expect(isFormationStage('constructor')).toBe(false);
    expect(isFormationStage('hasOwnProperty')).toBe(false);
  });
});

describe('getFormationSubStageLabel', () => {
  it.each([
    [ProjectStage.FormationExploratory, 'Exploratory'],
    [ProjectStage.FormationEngaged, 'Engaged'],
    [ProjectStage.FormationOnHold, 'On Hold'],
    [ProjectStage.FormationDisengaged, 'Disengaged'],
    [ProjectStage.FormationConfidential, 'Confidential'],
    [DRAFT_STAGE_SENTINEL, 'Draft'],
    [ProjectStage.Active, null],
    [ProjectStage.Archived, null],
    [ProjectStage.Prospect, null],
  ])('returns %s for stage %s', (stage, expected) => {
    expect(getFormationSubStageLabel(stage)).toBe(expected);
  });

  it('returns null for undefined/null/empty stage', () => {
    expect(getFormationSubStageLabel(undefined)).toBeNull();
    expect(getFormationSubStageLabel(null)).toBeNull();
    expect(getFormationSubStageLabel('')).toBeNull();
  });

  it('returns null (not an inherited function) for a stage string colliding with an Object.prototype member name', () => {
    expect(getFormationSubStageLabel('toString')).toBeNull();
    expect(getFormationSubStageLabel('constructor')).toBeNull();
    expect(getFormationSubStageLabel('hasOwnProperty')).toBeNull();
  });
});

describe('test project names (#5619)', () => {
  it('names exactly the two IT test projects', () => {
    expect([...TEST_PROJECT_NAMES]).toEqual(['Test Project Group IT', 'Test Project IT']);
    expect(isTestProjectName('Test Project IT')).toBe(true);
    expect(isTestProjectName('Test Project Group IT')).toBe(true);
    expect(isTestProjectName('Test Project')).toBe(false);
    expect(isTestProjectName('')).toBe(false);
  });

  it('still classifies them as foundations by name, from the one shared list', () => {
    for (const name of TEST_PROJECT_NAMES) {
      expect(computeIsFoundation({ name, stage: '', legal_entity_type: '', funding: undefined, funding_model: [] })).toBe(true);
    }
  });
});

describe('isFormationBlockStage (#7083)', () => {
  it.each([
    [ProjectStage.Prospect, true],
    [ProjectStage.FormationExploratory, true],
    [ProjectStage.FormationEngaged, true],
    [ProjectStage.FormationOnHold, true],
    [ProjectStage.FormationConfidential, true],
    [ProjectStage.FormationDisengaged, false],
    [ProjectStage.Active, false],
    [ProjectStage.Archived, false],
    [undefined, false],
    [null, false],
  ])('%s -> %s', (stage, expected) => {
    expect(isFormationBlockStage(stage)).toBe(expected);
  });
});
