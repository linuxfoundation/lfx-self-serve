// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  PROJECT_CLA_GROUP_DESCRIPTION_MAX_LENGTH,
  PROJECT_CLA_GROUP_NAME_MAX_LENGTH,
  PROJECT_CLA_GROUP_NAME_MIN_LENGTH,
  PROJECT_CLA_GROUP_TEXT_PATTERN,
  PROJECT_CLA_GROUP_TEXT_START_PATTERN,
  PROJECT_CLA_LEGAL_ENTITY_TYPES,
} from '../constants/cla.constants';
import type {
  ProjectClaGroupTextError,
  ProjectClaTypeWarning,
  ProjectClaWizardBlockReason,
  ProjectClaWizardContext,
  ProjectClaWizardEntity,
  ProjectClaWizardFilingParent,
  ProjectClaWizardProjectRow,
  ProjectClaWizardRowLock,
  ProjectClaWizardSelectionError,
} from '../interfaces/cla.interface';
import type { Project } from '../interfaces/project.interface';

/** PCC's order: the first character, then the length, then the other characters. */
function claGroupTextError(value: string, maxLength: number): Exclude<ProjectClaGroupTextError, 'required'> | null {
  if (!PROJECT_CLA_GROUP_TEXT_START_PATTERN.test(value)) return 'first-character';
  if (value.length < PROJECT_CLA_GROUP_NAME_MIN_LENGTH || value.length > maxLength) return 'length';
  return PROJECT_CLA_GROUP_TEXT_PATTERN.test(value) ? null : 'characters';
}

/** What is wrong with a CLA Group name, by PCC's rules, or `null`. The value is trimmed first. */
export function claGroupNameError(raw: string): ProjectClaGroupTextError | null {
  const value = raw.trim();
  return value ? claGroupTextError(value, PROJECT_CLA_GROUP_NAME_MAX_LENGTH) : 'required';
}

/** What is wrong with a CLA Group description, or `null`. An empty description is accepted. */
export function claGroupDescriptionError(raw: string): Exclude<ProjectClaGroupTextError, 'required'> | null {
  const value = raw.trim();
  return value ? claGroupTextError(value, PROJECT_CLA_GROUP_DESCRIPTION_MAX_LENGTH) : null;
}

/**
 * The legal entity for a project and its legal parents, nearest first: the first one that is an
 * Incorporated Entity or a Series LLC, as PCC finds it. A sub-project's own entity name is its project name,
 * so the project itself is never read without this walk.
 */
export function claLegalEntityOf(chain: readonly Pick<Project, 'name' | 'legal_entity_type' | 'legal_entity_name'>[]): ProjectClaWizardEntity {
  const legalProject = chain.find((project) => PROJECT_CLA_LEGAL_ENTITY_TYPES.includes(project.legal_entity_type));
  if (!legalProject) return { status: 'not-found' };
  const name = (legalProject.legal_entity_name ?? '').trim();
  return name ? { status: 'ok', name } : { status: 'missing-name', legalProjectName: legalProject.name };
}

/** What to say about the ticked CLA types: `none` is an error, exactly one is PCC's warning, both is `null`. */
export function claTypeWarning(iclaEnabled: boolean, cclaEnabled: boolean): ProjectClaTypeWarning | null {
  if (!iclaEnabled && !cclaEnabled) return 'none';
  if (iclaEnabled && cclaEnabled) return null;
  return cclaEnabled ? 'ccla-only' : 'icla-only';
}

/** Why nothing can be created from this page, or `null` when a row is free. */
export function claWizardBlockReason(rows: readonly ProjectClaWizardProjectRow[]): ProjectClaWizardBlockReason | null {
  if (rows.some((row) => row.state === 'free')) return null;
  if (rows.some((row) => row.level === 0 && row.state === 'taken')) return 'project-in-cla-group';
  return rows.every((row) => row.state === 'taken' || row.state === 'children-covered') ? 'projects-in-cla-groups' : 'no-active-projects';
}

/**
 * Whether these projects can be in one new CLA Group: the project itself or one project under it,
 * and both together only on a top-level project. Returns the first rule broken, or `null`.
 */
export function claWizardSelectionError(
  context: Pick<ProjectClaWizardContext, 'rows' | 'topLevel'>,
  projectUids: readonly string[]
): ProjectClaWizardSelectionError | null {
  if (projectUids.length === 0) return 'empty';
  const ticked = projectUids.map((uid) => context.rows.find((row) => row.projectUid === uid));
  if (new Set(projectUids).size !== projectUids.length || ticked.some((row) => !row)) return 'unknown-project';
  if (ticked.some((row) => row?.state !== 'free')) return 'not-free';
  const children = ticked.filter((row) => row?.level === 1).length;
  if (children > 1) return 'siblings';
  return children === 1 && ticked.length > 1 && !context.topLevel ? 'both-levels' : null;
}

/**
 * Why a row cannot be ticked now, or `null`. A ticked row is never locked by the selection, so it can always be unticked.
 * The project and a project under it go together only at the top, as `claWizardSelectionError` has it.
 */
export function claWizardRowLock(
  row: ProjectClaWizardProjectRow,
  context: Pick<ProjectClaWizardContext, 'rows' | 'topLevel'>,
  projectUids: readonly string[]
): ProjectClaWizardRowLock | null {
  if (row.state !== 'free') return row.state;
  if (projectUids.includes(row.projectUid)) return null;
  const ticked = context.rows.filter((other) => projectUids.includes(other.projectUid));
  if (row.level === 1 && ticked.some((other) => other.level === 1)) return 'sibling-ticked';
  return !context.topLevel && ticked.some((other) => other.level !== row.level) ? 'other-level-ticked' : null;
}

/** The new CLA Group will be at Project Group level: the project itself is ticked, it has Active projects under it, and it is at the top. */
export function claWizardIsGroupLevel(context: Pick<ProjectClaWizardContext, 'rows' | 'topLevel'>, projectUids: readonly string[]): boolean {
  const own = context.rows.find((row) => row.level === 0);
  return context.topLevel && !!own && projectUids.includes(own.projectUid) && (own.activeChildren ?? 0) > 0;
}

/**
 * The project a new CLA Group is filed under: the parent of the topmost ticked project, or that project
 * itself at the top. So the page's project (`project`) unless it is ticked and has a parent other than
 * The Linux Foundation (`parent`). A project under the page's project is filed under the page's project,
 * the same as when its CLA Group is created from its own page.
 */
export function claWizardFilingParent(
  context: Pick<ProjectClaWizardContext, 'rows' | 'topLevel'>,
  projectUids: readonly string[]
): ProjectClaWizardFilingParent {
  const own = context.rows.find((row) => row.level === 0);
  return own && projectUids.includes(own.projectUid) && !context.topLevel ? 'parent' : 'project';
}
