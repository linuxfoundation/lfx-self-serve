// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, FormRecord } from '@angular/forms';
import { PROJECT_CLA_WIZARD_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaWizardContext, ProjectClaWizardProjectRow, ProjectClaWizardRowState } from '@lfx-one/shared/interfaces';
import { describe, expect, it, vi } from 'vitest';

import { ProjectClaWizardProjectsStepComponent } from './project-cla-wizard-projects-step.component';

const OWN = '00000000-0000-4000-8000-000000000001';
const CHILD_A = '00000000-0000-4000-8000-00000000000a';
const CHILD_B = '00000000-0000-4000-8000-00000000000b';
const COPY = PROJECT_CLA_WIZARD_COPY;

function row(projectUid: string, level: 0 | 1, state: ProjectClaWizardRowState = 'free', claGroupName: string | null = null): ProjectClaWizardProjectRow {
  const names: Record<string, string> = { [OWN]: 'Synthetic Project', [CHILD_A]: 'Child A', [CHILD_B]: 'Child B' };
  return { projectUid, name: names[projectUid], level, activeChildren: null, state, claGroupName };
}

function wizardContext(rows: ProjectClaWizardProjectRow[], topLevel = true): ProjectClaWizardContext {
  const own = rows.map((candidate) => (candidate.level === 0 ? { ...candidate, activeChildren: rows.length - 1 } : candidate));
  return {
    projectUid: OWN,
    projectName: 'Synthetic Project',
    topLevel,
    entity: { status: 'ok', name: 'Synthetic Foundation, Inc.' },
    templates: [],
    rows: own,
    blocked: null,
  };
}

describe('ProjectClaWizardProjectsStepComponent', () => {
  let projects: FormRecord<FormControl<boolean>>;
  let fixture: ComponentFixture<ProjectClaWizardProjectsStepComponent>;

  const query = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const text = (id: string): string => query(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const button = (id: string): HTMLButtonElement => query(id)?.querySelector('button') as HTMLButtonElement;
  const box = (uid: string): HTMLInputElement => query(`project-cla-wizard-select-${uid}`)?.querySelector('input') as HTMLInputElement;

  /** Two passes: the first lets a tick reach the locks, the second paints them. */
  const settle = (): void => {
    fixture.detectChanges();
    fixture.detectChanges();
  };

  const tick = (uid: string, ticked = true): void => {
    projects.controls[uid].setValue(ticked);
    settle();
  };

  /** The page gives every listed project a control, and ticks the only row of a project with no projects under it. */
  const setUp = async (context: ProjectClaWizardContext): Promise<void> => {
    projects = new FormRecord<FormControl<boolean>>({});
    for (const listed of context.rows) projects.addControl(listed.projectUid, new FormControl(context.rows.length === 1, { nonNullable: true }));
    await TestBed.configureTestingModule({ imports: [ProjectClaWizardProjectsStepComponent] }).compileComponents();
    fixture = TestBed.createComponent(ProjectClaWizardProjectsStepComponent);
    fixture.componentRef.setInput('form', new FormGroup({ projects }));
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    await fixture.whenStable();
    settle();
  };

  it('shows a project with no projects under it alone, ticked and fixed, and lets the user finish', async () => {
    await setUp(wizardContext([row(OWN, 0)]));

    expect(text('project-cla-wizard-projects-intro')).toBe(`${COPY.projectsSingleIntro} Synthetic Project.`);
    expect(box(OWN).checked).toBe(true);
    expect(box(OWN).disabled).toBe(true);
    expect(query(`project-cla-wizard-row-group-${OWN}`)).toBeNull();
    expect(button('project-cla-wizard-finish').disabled).toBe(false);
  });

  it('lists the project as Project Group with the number of projects under it, and keeps Finish off until one is ticked', async () => {
    await setUp(wizardContext([row(OWN, 0), row(CHILD_A, 1), row(CHILD_B, 1)]));

    expect(text('project-cla-wizard-projects-intro')).toBe(COPY.projectsIntro);
    expect(text(`project-cla-wizard-row-group-${OWN}`)).toBe(COPY.projectGroupTag);
    expect(text(`project-cla-wizard-row-${OWN}`)).toContain('2');
    expect(query('project-cla-wizard-group-tip')?.getAttribute('aria-label')).toBe(COPY.projectGroupTip);
    expect(box(CHILD_A).checked).toBe(false);
    expect(button('project-cla-wizard-finish').disabled).toBe(true);

    tick(CHILD_A);

    expect(button('project-cla-wizard-finish').disabled).toBe(false);
  });

  it('locks a project that is in a CLA Group, with its name, and one EasyCLA does not know', async () => {
    await setUp(wizardContext([row(OWN, 0), row(CHILD_A, 1, 'taken', 'Child A CLA'), row(CHILD_B, 1, 'unavailable')]));

    expect(box(CHILD_A).disabled).toBe(true);
    expect(text(`project-cla-wizard-row-lock-${CHILD_A}`)).toBe(`${COPY.rowLocks.taken} Child A CLA`);
    expect(box(CHILD_B).disabled).toBe(true);
    expect(text(`project-cla-wizard-row-lock-${CHILD_B}`)).toBe(COPY.rowLocks.unavailable);
  });

  it('locks a project in a CLA Group whose name is not known, without a dangling "Already in"', async () => {
    await setUp(wizardContext([row(OWN, 0), row(CHILD_A, 1, 'taken')]));

    expect(box(CHILD_A).disabled).toBe(true);
    expect(text(`project-cla-wizard-row-lock-${CHILD_A}`)).toBe(COPY.rowTakenNoName);
  });

  it('locks the sibling of a ticked project with the reason, and frees it when the tick is removed', async () => {
    await setUp(wizardContext([row(OWN, 0), row(CHILD_A, 1), row(CHILD_B, 1)]));

    tick(CHILD_A);

    expect(box(CHILD_B).disabled).toBe(true);
    expect(text(`project-cla-wizard-row-lock-${CHILD_B}`)).toBe(COPY.rowLocks['sibling-ticked']);
    expect(box(CHILD_A).disabled).toBe(false);

    tick(CHILD_A, false);

    expect(box(CHILD_B).disabled).toBe(false);
    expect(query(`project-cla-wizard-row-lock-${CHILD_B}`)).toBeNull();
  });

  it('lets the project and one project under it go together at the top', async () => {
    await setUp(wizardContext([row(OWN, 0), row(CHILD_A, 1), row(CHILD_B, 1)], true));

    tick(OWN);
    expect(box(CHILD_A).disabled).toBe(false);

    tick(CHILD_A);
    expect(box(CHILD_B).disabled).toBe(true);
    expect(button('project-cla-wizard-finish').disabled).toBe(false);
  });

  it('locks the other level below the top, whichever is ticked first', async () => {
    await setUp(wizardContext([row(OWN, 0), row(CHILD_A, 1)], false));

    tick(OWN);
    expect(box(CHILD_A).disabled).toBe(true);
    expect(text(`project-cla-wizard-row-lock-${CHILD_A}`)).toBe(COPY.rowLocks['other-level-ticked']);

    tick(OWN, false);
    tick(CHILD_A);
    expect(box(OWN).disabled).toBe(true);
    expect(text(`project-cla-wizard-row-lock-${OWN}`)).toBe(COPY.rowLocks['other-level-ticked']);
  });

  it('locks the Project Group row of a top-level project whose project has a CLA Group, with the note under the table', async () => {
    await setUp(wizardContext([row(OWN, 0, 'children-covered'), row(CHILD_A, 1, 'taken', 'Child A CLA'), row(CHILD_B, 1)]));

    expect(box(OWN).disabled).toBe(true);
    expect(text('project-cla-wizard-group-unavailable')).toBe(COPY.rowLocks['children-covered']);
    expect(query('project-cla-wizard-group-tip')).toBeNull();
    expect(box(CHILD_B).disabled).toBe(false);
  });

  it('holds every tick while the CLA Group is being created, and gives the rows back afterwards', async () => {
    await setUp(wizardContext([row(OWN, 0), row(CHILD_A, 1), row(CHILD_B, 1)]));
    tick(CHILD_A);

    fixture.componentRef.setInput('submitting', true);
    settle();

    expect(box(OWN).disabled).toBe(true);
    expect(box(CHILD_A).disabled).toBe(true);
    expect(box(CHILD_A).checked).toBe(true);

    fixture.componentRef.setInput('submitting', false);
    settle();

    expect(box(OWN).disabled).toBe(false);
    expect(box(CHILD_A).disabled).toBe(false);
    expect(box(CHILD_B).disabled).toBe(true);
  });

  it('reports Go Back and Finish, shows a create answer above the table, and holds both buttons while creating', async () => {
    await setUp(wizardContext([row(OWN, 0), row(CHILD_A, 1)]));
    const back = vi.fn();
    const finish = vi.fn();
    fixture.componentInstance.back.subscribe(back);
    fixture.componentInstance.finish.subscribe(finish);
    tick(CHILD_A);

    button('project-cla-wizard-back').click();
    button('project-cla-wizard-finish').click();
    expect(back).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('error', 'Synthetic create answer');
    fixture.componentRef.setInput('submitting', true);
    settle();

    expect(text('project-cla-wizard-create-error')).toBe('Synthetic create answer');
    expect(button('project-cla-wizard-back').disabled).toBe(true);
    expect(button('project-cla-wizard-finish').disabled).toBe(true);
  });
});
