// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { PROJECT_CLA_EDIT_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaGroupDetail, ProjectClaGroupProjects } from '@lfx-one/shared/interfaces';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectClaGroupProjectsComponent } from './project-cla-group-projects.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const GROUP_ID = '00000000-0000-4000-8000-0000000000c1';
const CHILD_A = '00000000-0000-4000-8000-00000000000a';
const CHILD_B = '00000000-0000-4000-8000-00000000000b';
const CHILD_C = '00000000-0000-4000-8000-00000000000c';

const GROUP = {
  claGroupId: GROUP_ID,
  claGroupName: 'Synthetic CLA',
  projects: [
    { projectSfid: 'a0900000000ChdAAAA', projectName: 'Child A', repositoriesCount: 3 },
    { projectSfid: 'a0900000000OldAAAA', projectName: 'Old Child', repositoriesCount: 0 },
  ],
} as ProjectClaGroupDetail;

const PROJECTS: ProjectClaGroupProjects = {
  claGroupId: GROUP_ID,
  editable: true,
  rows: [
    { projectUid: CHILD_A, name: 'Child A', state: 'enrolled', claGroupName: null, repositoriesCount: 3 },
    { projectUid: CHILD_B, name: 'Child B', state: 'taken', claGroupName: 'Other CLA', repositoriesCount: null },
    { projectUid: CHILD_C, name: 'Child C', state: 'free', claGroupName: null, repositoriesCount: null },
  ],
};

describe('ProjectClaGroupProjectsComponent (#6717)', () => {
  let listClaGroupProjects: ReturnType<typeof vi.fn>;
  let setClaGroupProjectEnrolled: ReturnType<typeof vi.fn>;
  let add: ReturnType<typeof vi.fn>;

  function create(inputs: { canEnroll?: boolean; canUnenroll?: boolean; group?: ProjectClaGroupDetail } = {}) {
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectEasyclaService, useValue: { listClaGroupProjects, setClaGroupProjectEnrolled } },
        { provide: MessageService, useValue: { add } },
      ],
    });
    const fixture = TestBed.createComponent(ProjectClaGroupProjectsComponent);
    fixture.componentRef.setInput('projectUid', PROJECT_UID);
    fixture.componentRef.setInput('group', inputs.group ?? GROUP);
    fixture.componentRef.setInput('canEnroll', inputs.canEnroll ?? true);
    fixture.componentRef.setInput('canUnenroll', inputs.canUnenroll ?? true);
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
    const click = (testId: string): void => {
      (root.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`) as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    return { root, click, confirm, changed };
  }

  beforeEach(() => {
    listClaGroupProjects = vi.fn(() => of(PROJECTS));
    setClaGroupProjectEnrolled = vi.fn(() => of(undefined));
    add = vi.fn();
  });

  it('shows the enrolled projects only, and reads nothing more, for someone who may not enroll projects', () => {
    const { root } = create({ canEnroll: false });

    expect(listClaGroupProjects).not.toHaveBeenCalled();
    expect(root.querySelectorAll('[data-testid="project-cla-group-detail-project"]')).toHaveLength(2);
    expect(root.querySelector('[data-testid="project-cla-group-projects-editable"]')).toBeNull();
  });

  it.each([
    ['the projects cannot be changed from this page', () => of({ ...PROJECTS, editable: false, rows: [] })],
    ['the other projects could not be read', () => throwError(() => new HttpErrorResponse({ status: 502 }))],
  ])('falls back to the enrolled projects when %s', (_label, answer) => {
    listClaGroupProjects.mockImplementation(answer);

    const { root } = create();

    expect(root.querySelectorAll('[data-testid="project-cla-group-detail-project"]')).toHaveLength(2);
  });

  it("lists every project of the page with one action each: Unenroll, the other CLA Group's name, or Enroll", () => {
    const { root } = create();

    expect(listClaGroupProjects).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID);
    expect(root.querySelector(`[data-testid="project-cla-group-projects-unenroll-${CHILD_A}"]`)).not.toBeNull();
    expect(root.querySelector(`[data-testid="project-cla-group-projects-row-${CHILD_B}"]`)?.textContent).toContain('In Other CLA');
    expect(root.querySelector(`[data-testid="project-cla-group-projects-enroll-${CHILD_C}"]`)).not.toBeNull();
  });

  it('offers no Unenroll to someone who may only enroll', () => {
    const { root } = create({ canUnenroll: false });

    expect(root.querySelector(`[data-testid="project-cla-group-projects-unenroll-${CHILD_A}"]`)).toBeNull();
    expect(root.querySelector(`[data-testid="project-cla-group-projects-enroll-${CHILD_C}"]`)).not.toBeNull();
  });

  it('enrolls a project at once, says so and tells the page', () => {
    const { click, changed } = create();

    click(`project-cla-group-projects-enroll-${CHILD_C}`);

    expect(setClaGroupProjectEnrolled).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, CHILD_C, true);
    expect(add).toHaveBeenCalledWith({ severity: 'success', summary: 'Child C', detail: PROJECT_CLA_EDIT_COPY.updated });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("asks before it unenrolls, with PCC's warning about the repositories", () => {
    const { click, confirm, changed } = create();
    confirm.mockImplementation((confirmation) => {
      confirmation.accept?.();
      return fixtureless;
    });

    click(`project-cla-group-projects-unenroll-${CHILD_A}`);

    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ header: PROJECT_CLA_EDIT_COPY.unenrollTitle, acceptLabel: PROJECT_CLA_EDIT_COPY.unenrollConfirm })
    );
    expect(setClaGroupProjectEnrolled).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, CHILD_A, false);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('sends nothing when the question is not answered', () => {
    const { click, confirm } = create();
    confirm.mockImplementation(() => fixtureless);

    click(`project-cla-group-projects-unenroll-${CHILD_A}`);

    expect(setClaGroupProjectEnrolled).not.toHaveBeenCalled();
  });

  it('keeps the last project of a CLA Group without asking EasyCLA', () => {
    const { click, confirm } = create({ group: { ...GROUP, projects: [GROUP.projects[0]] } });

    click(`project-cla-group-projects-unenroll-${CHILD_A}`);

    expect(confirm).not.toHaveBeenCalled();
    expect(setClaGroupProjectEnrolled).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith({ severity: 'warn', summary: PROJECT_CLA_EDIT_COPY.lastProjectTitle, detail: PROJECT_CLA_EDIT_COPY.lastProject });
  });

  it.each([
    [
      "the server's own message for a refusal",
      new HttpErrorResponse({ status: 409, error: { error: 'One of the projects was added to another CLA Group in the meantime.' } }),
      'One of the projects was added to another CLA Group in the meantime.',
    ],
    ['its own message when the request never got an answer', new HttpErrorResponse({ status: 0 }), PROJECT_CLA_EDIT_COPY.enrollFailed],
  ])('shows %s and does not tell the page', (_label, error, detail) => {
    setClaGroupProjectEnrolled.mockReturnValue(throwError(() => error));
    const { click, changed } = create();

    click(`project-cla-group-projects-enroll-${CHILD_C}`);

    expect(add).toHaveBeenCalledWith({ severity: 'error', summary: 'Child C', detail });
    expect(changed).not.toHaveBeenCalled();
  });
});

/** `confirm` answers with the service itself; the tests never use that answer. */
const fixtureless = undefined as unknown as ConfirmationService;
