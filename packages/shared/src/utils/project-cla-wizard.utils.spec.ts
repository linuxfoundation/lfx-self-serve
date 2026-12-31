// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { ProjectClaWizardContext, ProjectClaWizardProjectRow, ProjectClaWizardRowState } from '../interfaces/cla.interface';
import {
  claGroupDescriptionError,
  claGroupNameError,
  claLegalEntityOf,
  claTypeWarning,
  claWizardBlockReason,
  claWizardFilingParent,
  claWizardIsGroupLevel,
  claWizardRowLock,
  claWizardSelectionError,
} from './project-cla-wizard.utils';

const OWN = '00000000-0000-4000-8000-000000000001';
const CHILD_A = '00000000-0000-4000-8000-00000000000a';
const CHILD_B = '00000000-0000-4000-8000-00000000000b';

function row(projectUid: string, level: 0 | 1, state: ProjectClaWizardRowState = 'free'): ProjectClaWizardProjectRow {
  return { projectUid, name: `Project ${projectUid.slice(-1)}`, level, activeChildren: level === 0 ? 2 : null, state, claGroupName: null };
}

function context(topLevel: boolean, rows: ProjectClaWizardProjectRow[]): Pick<ProjectClaWizardContext, 'rows' | 'topLevel'> {
  return { topLevel, rows };
}

describe('claGroupNameError', () => {
  it.each([
    ['two characters', 'ab'],
    ['100 characters', 'a'.repeat(100)],
    ['a digit first', '2026 CLA'],
    ['an underscore first', '_internal'],
    ['a letter outside Latin', 'Ωmega CLA'],
    ['the punctuation the message names', 'Name + more_(a) [b] - c. d, e'],
    ['surrounding spaces, trimmed', '  Synthetic CLA  '],
    ['a slash, which PCC accepts', 'a/b'],
    ['a colon, which PCC accepts', 'a:b'],
  ])('accepts %s', (_label, value) => {
    expect(claGroupNameError(value)).toBeNull();
  });

  it.each([
    ['an empty name', '', 'required'],
    ['spaces only', '   ', 'required'],
    ['a dash first', '-name', 'first-character'],
    ['a bracket first', '(name)', 'first-character'],
    ['one character', 'a', 'length'],
    ['101 characters', 'a'.repeat(101), 'length'],
    ['an exclamation mark', 'Name!', 'characters'],
    ['an ampersand', 'Rock & Roll', 'characters'],
    ['a quote', "Dev's CLA", 'characters'],
  ])('refuses %s', (_label, value, expected) => {
    expect(claGroupNameError(value)).toBe(expected);
  });

  it('accepts and refuses every ASCII character exactly as PCC does', () => {
    // PCC's own pattern, built the way PCC builds it.
    const pcc = RegExp('^[\\w\\p{L}][\\w\\s\\p{L}()\\[\\]\\.\\+-_]*$', 'iu');
    for (let code = 0x21; code < 0x7f; code++) {
      const value = `a${String.fromCharCode(code)}b`;
      expect(claGroupNameError(value) === null, `character ${String.fromCharCode(code)}`).toBe(pcc.test(value));
    }
  });
});

describe('claGroupDescriptionError', () => {
  it.each([
    ['an empty description', ''],
    ['spaces only', '   '],
    ['256 characters', 'a'.repeat(256)],
    ['ordinary text', 'Contributions to Synthetic hosted projects'],
  ])('accepts %s', (_label, value) => {
    expect(claGroupDescriptionError(value)).toBeNull();
  });

  it.each([
    ['a dot first', '.hidden', 'first-character'],
    ['one character', 'a', 'length'],
    ['257 characters', 'a'.repeat(257), 'length'],
    ['an exclamation mark', 'For everyone!', 'characters'],
  ])('refuses %s', (_label, value, expected) => {
    expect(claGroupDescriptionError(value)).toBe(expected);
  });
});

describe('claLegalEntityOf', () => {
  const subproject = { name: 'Synthetic Tool', legal_entity_type: 'Subproject', legal_entity_name: 'Synthetic Tool' };
  const series = { name: 'Synthetic Series', legal_entity_type: 'Series LLC', legal_entity_name: ' Synthetic Series a Series of LF Projects, LLC ' };
  const incorporated = { name: 'Synthetic Foundation', legal_entity_type: 'Incorporated Entity', legal_entity_name: 'Synthetic Foundation, Inc.' };

  it('uses the project itself when it is a legal entity', () => {
    expect(claLegalEntityOf([series, incorporated])).toEqual({ status: 'ok', name: 'Synthetic Series a Series of LF Projects, LLC' });
  });

  it("never uses a sub-project's own entity name, which is its project name", () => {
    expect(claLegalEntityOf([subproject, incorporated])).toEqual({ status: 'ok', name: 'Synthetic Foundation, Inc.' });
  });

  it('walks past more than one sub-project', () => {
    expect(claLegalEntityOf([subproject, subproject, incorporated])).toEqual({ status: 'ok', name: 'Synthetic Foundation, Inc.' });
  });

  it('reports a legal entity without a formal name', () => {
    expect(claLegalEntityOf([subproject, { ...incorporated, legal_entity_name: '  ' }])).toEqual({
      status: 'missing-name',
      legalProjectName: 'Synthetic Foundation',
    });
  });

  it('reports a chain with no legal entity', () => {
    expect(claLegalEntityOf([subproject, { ...subproject, legal_entity_type: 'Internal Allocation' }])).toEqual({ status: 'not-found' });
    expect(claLegalEntityOf([])).toEqual({ status: 'not-found' });
  });
});

describe('claWizardBlockReason', () => {
  it.each<[string, ProjectClaWizardProjectRow[], ReturnType<typeof claWizardBlockReason>]>([
    ['a free project', [row(OWN, 0)], null],
    ['a taken project with a free project under it', [row(OWN, 0, 'taken'), row(CHILD_A, 1)], null],
    ['a covered project with a free project under it', [row(OWN, 0, 'children-covered'), row(CHILD_A, 1, 'taken'), row(CHILD_B, 1)], null],
    ['a taken project with nothing under it', [row(OWN, 0, 'taken')], 'project-in-cla-group'],
    ['a taken project with only taken projects under it', [row(OWN, 0, 'taken'), row(CHILD_A, 1, 'taken')], 'project-in-cla-group'],
    ['a covered project with only taken projects under it', [row(OWN, 0, 'children-covered'), row(CHILD_A, 1, 'taken')], 'projects-in-cla-groups'],
    ['a covered project with no Active project under it', [row(OWN, 0, 'children-covered')], 'projects-in-cla-groups'],
    [
      'a covered project with a taken and an unavailable project under it',
      [row(OWN, 0, 'children-covered'), row(CHILD_A, 1, 'taken'), row(CHILD_B, 1, 'unavailable')],
      'no-active-projects',
    ],
    ['a project EasyCLA does not know', [row(OWN, 0, 'unavailable')], 'no-active-projects'],
  ])('for %s', (_label, rows, expected) => {
    expect(claWizardBlockReason(rows)).toBe(expected);
  });
});

describe('claWizardSelectionError', () => {
  const rows = [row(OWN, 0), row(CHILD_A, 1), row(CHILD_B, 1)];

  it.each<[string, boolean, ProjectClaWizardProjectRow[], string[], ReturnType<typeof claWizardSelectionError>]>([
    ['the project itself', true, rows, [OWN], null],
    ['one project under it', true, rows, [CHILD_A], null],
    ['the project and one project under it, at the top', true, rows, [OWN, CHILD_A], null],
    ['the project itself, below the top', false, rows, [OWN], null],
    ['one project under it, below the top', false, rows, [CHILD_B], null],
    ['nothing', true, rows, [], 'empty'],
    ['a project that is not listed', true, rows, ['00000000-0000-4000-8000-0000000000ff'], 'unknown-project'],
    ['the same project twice', true, rows, [CHILD_A, CHILD_A], 'unknown-project'],
    ['a taken project', true, [row(OWN, 0), row(CHILD_A, 1, 'taken')], [CHILD_A], 'not-free'],
    ['a project EasyCLA does not know', true, [row(OWN, 0), row(CHILD_A, 1, 'unavailable')], [CHILD_A], 'not-free'],
    ['the project when a project under it is covered', true, [row(OWN, 0, 'children-covered'), row(CHILD_A, 1, 'taken')], [OWN], 'not-free'],
    ['two sibling projects', true, rows, [CHILD_A, CHILD_B], 'siblings'],
    ['the project and two projects under it', true, rows, [OWN, CHILD_A, CHILD_B], 'siblings'],
    ['the project and one project under it, below the top', false, rows, [OWN, CHILD_A], 'both-levels'],
  ])('for %s', (_label, topLevel, tableRows, projectUids, expected) => {
    expect(claWizardSelectionError(context(topLevel, tableRows), projectUids)).toBe(expected);
  });
});

describe('claWizardFilingParent', () => {
  const rows = [row(OWN, 0), row(CHILD_A, 1)];

  it.each<[string, boolean, string[], ReturnType<typeof claWizardFilingParent>]>([
    ['the project itself at the top', true, [OWN], 'project'],
    ['the project and a project under it at the top', true, [OWN, CHILD_A], 'project'],
    ['the project itself below the top', false, [OWN], 'parent'],
    ['a project under it at the top', true, [CHILD_A], 'project'],
    ['a project under it below the top', false, [CHILD_A], 'project'],
  ])('files %s under the right project', (_label, topLevel, projectUids, expected) => {
    expect(claWizardFilingParent(context(topLevel, rows), projectUids)).toBe(expected);
  });
});

describe('claTypeWarning', () => {
  it.each<[boolean, boolean, ReturnType<typeof claTypeWarning>]>([
    [false, false, 'none'],
    [false, true, 'ccla-only'],
    [true, false, 'icla-only'],
    [true, true, null],
  ])('with the Individual CLA %s and the Corporate CLA %s answers %s', (iclaEnabled, cclaEnabled, expected) => {
    expect(claTypeWarning(iclaEnabled, cclaEnabled)).toBe(expected);
  });
});

describe('claWizardRowLock', () => {
  const rows = [row(OWN, 0), row(CHILD_A, 1), row(CHILD_B, 1)];

  it.each<[string, boolean, ProjectClaWizardProjectRow[], string, string[], ReturnType<typeof claWizardRowLock>]>([
    ['a free row with nothing ticked', true, rows, CHILD_A, [], null],
    ['a row in a CLA Group', true, [row(OWN, 0), row(CHILD_A, 1, 'taken')], CHILD_A, [], 'taken'],
    ['a row EasyCLA does not know', true, [row(OWN, 0), row(CHILD_A, 1, 'unavailable')], CHILD_A, [], 'unavailable'],
    ['the project when a project under it is covered', true, [row(OWN, 0, 'children-covered'), row(CHILD_A, 1, 'taken')], OWN, [], 'children-covered'],
    ['the sibling of a ticked project', true, rows, CHILD_B, [CHILD_A], 'sibling-ticked'],
    ['the ticked project itself, so it can be unticked', true, rows, CHILD_A, [CHILD_A], null],
    ['a project under a ticked project at the top', true, rows, CHILD_A, [OWN], null],
    ['the project at the top when a project under it is ticked', true, rows, OWN, [CHILD_A], null],
    ['a project under a ticked project below the top', false, rows, CHILD_A, [OWN], 'other-level-ticked'],
    ['the project below the top when a project under it is ticked', false, rows, OWN, [CHILD_A], 'other-level-ticked'],
  ])('for %s', (_label, topLevel, tableRows, uid, projectUids, expected) => {
    const target = tableRows.find((candidate) => candidate.projectUid === uid) as ProjectClaWizardProjectRow;
    expect(claWizardRowLock(target, context(topLevel, tableRows), projectUids)).toBe(expected);
  });

  it('never leaves a selection the rows allow that the selection rule refuses', () => {
    for (const topLevel of [true, false]) {
      const wizard = context(topLevel, rows);
      for (const first of rows) {
        for (const second of rows) {
          if (first === second || claWizardRowLock(second, wizard, [first.projectUid])) continue;
          expect(claWizardSelectionError(wizard, [first.projectUid, second.projectUid])).toBeNull();
        }
      }
    }
  });
});

describe('claWizardIsGroupLevel', () => {
  const withChildren = [{ ...row(OWN, 0), activeChildren: 2 }, row(CHILD_A, 1), row(CHILD_B, 1)];
  const alone = [{ ...row(OWN, 0), activeChildren: 0 }];

  it.each<[string, boolean, ProjectClaWizardProjectRow[], string[], boolean]>([
    ['the project itself at the top, with projects under it', true, withChildren, [OWN], true],
    ['the project and a project under it at the top', true, withChildren, [OWN, CHILD_A], true],
    ['only a project under it', true, withChildren, [CHILD_A], false],
    ['the project itself below the top', false, withChildren, [OWN], false],
    ['a project with no Active projects under it', true, alone, [OWN], false],
  ])('for %s answers %s', (_label, topLevel, tableRows, projectUids, expected) => {
    expect(claWizardIsGroupLevel(context(topLevel, tableRows), projectUids)).toBe(expected);
  });
});
