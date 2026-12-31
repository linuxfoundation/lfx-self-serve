// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal, WritableSignal } from '@angular/core';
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
const OLD_CHILD_SFID = 'a0900000000OldAAAA';

const GROUP = {
  claGroupId: GROUP_ID,
  claGroupName: 'Synthetic CLA',
  projects: [
    { projectSfid: 'a0900000000ChdAAAA', projectName: 'Child A', repositoriesCount: 3 },
    { projectSfid: OLD_CHILD_SFID, projectName: 'Old Child', repositoriesCount: 0 },
  ],
} as ProjectClaGroupDetail;

const PROJECTS: ProjectClaGroupProjects = {
  claGroupId: GROUP_ID,
  editable: true,
  rows: [
    { projectUid: CHILD_A, name: 'Child A', state: 'enrolled', claGroupName: null, repositoriesCount: 3 },
    { projectUid: CHILD_B, name: 'Child B', state: 'taken', claGroupName: 'Other CLA', repositoriesCount: null },
    { projectUid: CHILD_C, name: 'Child C', state: 'free', claGroupName: null, repositoriesCount: null },
    // Enrolled, but not one of the page's Active projects.
    { projectUid: OLD_CHILD_SFID, name: 'Old Child', state: 'locked', claGroupName: null, repositoriesCount: 0 },
  ],
};

describe('ProjectClaGroupProjectsComponent (#6717)', () => {
  let listClaGroupProjects: ReturnType<typeof vi.fn>;
  let setClaGroupProjectEnrolled: ReturnType<typeof vi.fn>;
  let add: ReturnType<typeof vi.fn>;
  let claGroupWriteInFlight: WritableSignal<boolean>;

  function create(inputs: { canEnroll?: boolean; canUnenroll?: boolean; group?: ProjectClaGroupDetail } = {}) {
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectEasyclaService, useValue: { listClaGroupProjects, setClaGroupProjectEnrolled, claGroupWriteInFlight } },
        { provide: MessageService, useValue: { add } },
      ],
    });
    const fixture = TestBed.createComponent(ProjectClaGroupProjectsComponent);
    fixture.componentRef.setInput('projectUid', PROJECT_UID);
    fixture.componentRef.setInput('group', inputs.group ?? GROUP);
    fixture.componentRef.setInput('canEnroll', inputs.canEnroll ?? true);
    fixture.componentRef.setInput('canUnenroll', inputs.canUnenroll ?? true);
    const manage = vi.fn();
    fixture.componentInstance.manageRepositories.subscribe(manage);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
    const button = (testId: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`) as HTMLButtonElement;
    const click = (testId: string): void => {
      button(testId).click();
      fixture.detectChanges();
    };
    return { root, button, click, confirm, manage };
  }

  beforeEach(() => {
    listClaGroupProjects = vi.fn(() => of(PROJECTS));
    setClaGroupProjectEnrolled = vi.fn(() => of(undefined));
    add = vi.fn();
    claGroupWriteInFlight = signal(false);
  });

  it('shows the enrolled projects only, and reads nothing more, for someone who may neither enroll nor unenroll', () => {
    const { root } = create({ canEnroll: false, canUnenroll: false });

    expect(listClaGroupProjects).not.toHaveBeenCalled();
    expect(root.querySelectorAll('[data-testid="project-cla-group-detail-project"]')).toHaveLength(2);
    expect(root.querySelector('[data-testid="project-cla-group-projects-editable"]')).toBeNull();
  });

  it.each([
    ['the projects cannot be changed from this page', () => of({ ...PROJECTS, editable: false, rows: [] })],
    ['the other projects could not be read', () => throwError(() => new HttpErrorResponse({ status: 502 }))],
  ])('falls back to the enrolled projects when %s', (_label, answer) => {
    listClaGroupProjects.mockImplementation(answer);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const { root } = create();

    expect(root.querySelectorAll('[data-testid="project-cla-group-detail-project"]')).toHaveLength(2);
  });

  it('logs a failed read of the other projects before it falls back', () => {
    listClaGroupProjects.mockImplementation(() => throwError(() => new HttpErrorResponse({ status: 502 })));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    create();

    expect(logged).toHaveBeenCalledWith('Failed to load the projects of the CLA Group:', 502, expect.any(String));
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

  it('offers Unenroll, and no Enroll, to someone who may only unenroll', () => {
    const { root } = create({ canEnroll: false });

    expect(listClaGroupProjects).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID);
    expect(root.querySelector(`[data-testid="project-cla-group-projects-unenroll-${CHILD_A}"]`)).not.toBeNull();
    expect(root.querySelector(`[data-testid="project-cla-group-projects-enroll-${CHILD_C}"]`)).toBeNull();
  });

  it("keeps an enrolled project that is not one of the page's Active projects on the list, with no action", () => {
    const { root } = create();

    const row = root.querySelector(`[data-testid="project-cla-group-projects-row-${OLD_CHILD_SFID}"]`);
    expect(row?.textContent).toContain('Old Child');
    expect(row?.textContent).toContain(PROJECT_CLA_EDIT_COPY.locked);
    expect(row?.querySelector('button')).toBeNull();
  });

  it("offers Manage next to an enrolled project's repository count, and tells the page to open its Repositories tab", () => {
    const { root, click, manage } = create();

    expect(root.querySelector(`[data-testid="project-cla-group-projects-manage-${CHILD_C}"]`)).toBeNull();
    click(`project-cla-group-projects-manage-${CHILD_A}`);

    expect(manage).toHaveBeenCalledTimes(1);
  });

  it('names each action with its project for a screen reader', () => {
    const { button } = create();

    expect(button(`project-cla-group-projects-unenroll-${CHILD_A}`).getAttribute('aria-label')).toBe('Unenroll Child A');
    expect(button(`project-cla-group-projects-enroll-${CHILD_C}`).getAttribute('aria-label')).toBe('Enroll Child C');
  });

  it('waits for an edit of the CLA Group that is still on its way, also one started before the tab was opened', () => {
    claGroupWriteInFlight.set(true);

    const { button } = create();

    expect(button(`project-cla-group-projects-unenroll-${CHILD_A}`).disabled).toBe(true);
    expect(button(`project-cla-group-projects-enroll-${CHILD_C}`).disabled).toBe(true);
  });

  it('enrolls a project at once and says so', () => {
    const { click } = create();

    click(`project-cla-group-projects-enroll-${CHILD_C}`);

    expect(setClaGroupProjectEnrolled).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, CHILD_C, true);
    expect(add).toHaveBeenCalledWith({ severity: 'success', summary: 'Child C', detail: PROJECT_CLA_EDIT_COPY.updated });
  });

  it("asks before it unenrolls, with PCC's warning about the repositories", () => {
    const { click, confirm } = create();
    confirm.mockImplementation((confirmation) => {
      confirmation.accept?.();
      return fixtureless;
    });

    click(`project-cla-group-projects-unenroll-${CHILD_A}`);

    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ header: PROJECT_CLA_EDIT_COPY.unenrollTitle, acceptLabel: PROJECT_CLA_EDIT_COPY.unenrollConfirm })
    );
    expect(setClaGroupProjectEnrolled).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, CHILD_A, false);
  });

  it('escapes the project name in the question, which the dialog renders as HTML', () => {
    listClaGroupProjects.mockReturnValue(
      of({ ...PROJECTS, rows: [{ ...PROJECTS.rows[0], name: 'Child <b>A</b>' }, ...PROJECTS.rows.slice(1)] } as ProjectClaGroupProjects)
    );
    const { click, confirm } = create();
    confirm.mockImplementation(() => fixtureless);

    click(`project-cla-group-projects-unenroll-${CHILD_A}`);

    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('(Child &lt;b&gt;A&lt;/b&gt;)') }));
  });

  it('sends nothing when the question is not answered', () => {
    const { click, confirm } = create();
    confirm.mockImplementation(() => fixtureless);

    click(`project-cla-group-projects-unenroll-${CHILD_A}`);

    expect(setClaGroupProjectEnrolled).not.toHaveBeenCalled();
  });

  it('keeps the last project of a CLA Group without asking EasyCLA', () => {
    listClaGroupProjects.mockReturnValue(of({ ...PROJECTS, rows: PROJECTS.rows.filter((row) => row.state !== 'locked') }));
    const { click, confirm } = create();

    click(`project-cla-group-projects-unenroll-${CHILD_A}`);

    expect(confirm).not.toHaveBeenCalled();
    expect(setClaGroupProjectEnrolled).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith({ severity: 'warn', summary: PROJECT_CLA_EDIT_COPY.lastProjectTitle, detail: PROJECT_CLA_EDIT_COPY.lastProject });
  });

  it("counts the enrolled projects on the rows it read, not on the page's older copy of the CLA Group", () => {
    const { click, confirm } = create({ group: { ...GROUP, projects: [GROUP.projects[0]] } });
    confirm.mockImplementation(() => fixtureless);

    click(`project-cla-group-projects-unenroll-${CHILD_A}`);

    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "the server's own message for a refusal",
      new HttpErrorResponse({ status: 409, error: { error: 'One of the projects was added to another CLA Group in the meantime.' } }),
      'One of the projects was added to another CLA Group in the meantime.',
    ],
    ['its own message when the request never got an answer', new HttpErrorResponse({ status: 0 }), PROJECT_CLA_EDIT_COPY.enrollFailed],
  ])('shows %s', (_label, error, detail) => {
    setClaGroupProjectEnrolled.mockReturnValue(throwError(() => error));
    const { click } = create();

    click(`project-cla-group-projects-enroll-${CHILD_C}`);

    expect(add).toHaveBeenCalledWith({ severity: 'error', summary: 'Child C', detail });
  });
});

/** `confirm` answers with the service itself; the tests never use that answer. */
const fixtureless = undefined as unknown as ConfirmationService;
