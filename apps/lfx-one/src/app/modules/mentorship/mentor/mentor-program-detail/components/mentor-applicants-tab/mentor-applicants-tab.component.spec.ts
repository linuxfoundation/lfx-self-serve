// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { environment } from '@environments/environment';
import { MENTORSHIP_APPLICANT_STATUS_BADGE_CLASSES } from '@lfx-one/shared/constants';
import { MentorshipApplicantTaskRow, MentorshipApplicantTaskStatus, MentorshipMentorProgramApplicant, MentorshipNoteRequest } from '@lfx-one/shared/interfaces';
import { buildMentorshipProgramsUrl } from '@lfx-one/shared/utils';
import { MessageService } from 'primeng/api';
import { EMPTY, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApplicantTasksPanelComponent } from '../../../../components/applicant-tasks-panel/applicant-tasks-panel.component';
import { MentorshipTaskDialogService } from '../../../../services/mentorship-task-dialog.service';
import { MentorshipTaskFileService } from '../../../../services/mentorship-task-file.service';
import { MentorshipTaskUpdateService } from '../../../../services/mentorship-task-update.service';
import { MentorApplicantsTabComponent } from './mentor-applicants-tab.component';

describe('MentorApplicantsTabComponent', () => {
  const applicant = (overrides: Partial<MentorshipMentorProgramApplicant> = {}): MentorshipMentorProgramApplicant => ({
    id: 'app_1',
    name: 'Ifeoma Adeyemi',
    userId: '6f1c2d3e-4a5b-4c6d-8e7f-901234567890',
    email: 'ifeoma.adeyemi@example.com',
    status: 'pending',
    termName: 'Fall 2026',
    createdOn: '2026-06-28',
    updatedOn: '2026-07-02',
    tasksSubmitted: 2,
    tasksTotal: 5,
    tasks: [
      {
        id: 'tsk_1',
        name: 'Resume',
        description: 'Upload the most recent version of your resume.',
        status: 'submitted',
        prerequisite: false,
        createdOn: '2026-05-14',
        updatedOn: '2026-09-01',
        hasSubmission: true,
      },
    ],
    ...overrides,
  });

  let fixture: ComponentFixture<MentorApplicantsTabComponent>;
  let update: ReturnType<typeof vi.fn>;
  let taskSaved: ReturnType<typeof vi.fn>;

  /**
   * Standard set: two pending rows the user can search across (Ifeoma / Diego), one
   * accepted row for the status-pill assertion, one declined row for the same.
   */
  const setup = (
    applicants: MentorshipMentorProgramApplicant[] = [
      applicant({
        otherApplications: [{ programName: 'Apicurio Registry', status: 'pending' }],
      }),
      applicant({ id: 'app_2', name: 'Diego Souza' }),
      applicant({ id: 'app_3', name: 'Aiko Tanaka', status: 'accepted' }),
      applicant({ id: 'app_4', name: 'Bob Wilson', status: 'declined' }),
    ]
  ): void => {
    update = vi.fn().mockReturnValue(of(null));
    taskSaved = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MentorApplicantsTabComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        // The applicant-tasks-panel (rendered when a row expands) now injects the task
        // dialog service. Stub it so DialogService/AppRef never have to be constructed.
        {
          provide: MentorshipTaskDialogService,
          useValue: { openCreate: vi.fn().mockReturnValue(EMPTY), openCreateGroup: vi.fn().mockReturnValue(EMPTY), openEdit: vi.fn().mockReturnValue(EMPTY) },
        },
        { provide: MentorshipTaskUpdateService, useValue: { update, isUpdating: () => false } },
        { provide: MentorshipTaskFileService, useValue: { download: vi.fn() } },
      ],
    });

    fixture = TestBed.createComponent(MentorApplicantsTabComponent);
    fixture.componentRef.setInput('applicants', applicants);
    fixture.componentRef.setInput('detailsPath', '/mentorship/mentor/programs/prog_1/applications');
    fixture.componentRef.setInput('taskSaved', taskSaved);
    fixture.detectChanges();
  };

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const rowIds = (): string[] =>
    Array.from(element().querySelectorAll<HTMLElement>('[data-testid^="mentorship-mentor-applicant-row-"]')).map((row) =>
      (row.getAttribute('data-testid') ?? '').replace('mentorship-mentor-applicant-row-', '')
    );
  const pill = (value: string): HTMLButtonElement | null =>
    element().querySelector<HTMLButtonElement>(`[data-testid="mentorship-mentor-applicants-status-pill-${value}"]`);

  beforeEach(() => setup());

  it("opens Mentee details from the applicant's name", () => {
    const link = element().querySelector('[data-testid="mentorship-mentor-applicant-link-app_1"]');
    expect(link?.getAttribute('href')).toBe('/mentorship/mentor/programs/prog_1/applications/app_1');
  });

  it('renders the mentor-facing columns from the design', () => {
    const headers = Array.from(element().querySelectorAll('thead th')).map((th) => (th.textContent ?? '').trim());

    // Same column shape as the admin sibling, minus the admin-only Skills / Score columns.
    expect(headers).toEqual(['Mentee', 'Term', 'Status', 'Application Dates', 'Other Active Applications', 'Actions']);
  });

  it('defaults the status pill to Pending and only shows pending rows', () => {
    // Applicants tab primarily surfaces pending applications — the design pins that as the
    // default view so a mentor doesn't have to click into it every visit.
    expect(fixture.componentInstance['statusFilter']()).toBe('pending');
    expect(rowIds()).toEqual(['app_1', 'app_2']);
    expect(pill('pending')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('switches to Accepted / Declined / All when the matching pill is clicked', () => {
    pill('accepted')?.click();
    fixture.detectChanges();
    expect(rowIds()).toEqual(['app_3']);
    expect(pill('accepted')?.getAttribute('aria-pressed')).toBe('true');

    pill('declined')?.click();
    fixture.detectChanges();
    expect(rowIds()).toEqual(['app_4']);

    // The "All" pill is keyed by `undefined` — the template falls back to the literal
    // `'all'` string for its testid, so the assertion pins that off-by-default mapping.
    pill('all')?.click();
    fixture.detectChanges();
    expect(rowIds()).toEqual(['app_1', 'app_2', 'app_3', 'app_4']);
  });

  it('filters rows by the search term across name and email', () => {
    fixture.componentInstance['form'].controls.search.setValue('diego');
    fixture.detectChanges();

    expect(rowIds()).toEqual(['app_2']);
  });

  it('resets the paginator offset when the status pill changes', () => {
    // PrimeNG keeps its own offset when the value array shrinks underneath it, so a
    // narrowing filter would otherwise leave the mentor on a page that no longer exists.
    fixture.componentInstance['first'].set(20);

    pill('accepted')?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance['first']()).toBe(0);
  });

  it('resets the paginator offset when the search term changes', () => {
    fixture.componentInstance['first'].set(20);

    fixture.componentInstance['form'].controls.search.setValue('anything');
    fixture.detectChanges();

    expect(fixture.componentInstance['first']()).toBe(0);
  });

  it("renders the row's saved note, and the add label for a row without one", () => {
    fixture.componentRef.setInput('applicants', [applicant(), applicant({ id: 'app_2', name: 'Diego Souza', note: 'a saved note' })]);
    fixture.detectChanges();

    expect(element().querySelector('[data-testid="mentorship-mentor-applicant-note-app_2"]')?.textContent?.trim()).toBe('a saved note');
    expect(element().querySelector('[data-testid="mentorship-mentor-applicant-note-app_1"]')?.textContent?.trim()).toBe('Add note');
  });

  it('asks the parent to open the note dialog rather than owning it itself', () => {
    const requests: MentorshipNoteRequest[] = [];
    fixture.componentInstance.noteRequested.subscribe((request) => requests.push(request));

    element().querySelector<HTMLButtonElement>('[data-testid="mentorship-mentor-applicant-note-app_2"]')?.click();

    expect(requests).toEqual([{ personId: 'app_2', personName: 'Diego Souza' }]);
  });

  it('expands the tasks sub-table when View Tasks is clicked, and hides it on the second click', () => {
    expect(element().querySelector('[data-testid="mentorship-mentor-applicant-tasks-expanded-app_1"]')).toBeNull();

    element().querySelector<HTMLElement>('[data-testid="mentorship-mentor-applicant-view-tasks-app_1"]')?.querySelector<HTMLButtonElement>('button')?.click();
    fixture.detectChanges();
    expect(element().querySelector('[data-testid="mentorship-mentor-applicant-tasks-expanded-app_1"]')).not.toBeNull();

    element().querySelector<HTMLElement>('[data-testid="mentorship-mentor-applicant-view-tasks-app_1"]')?.querySelector<HTMLButtonElement>('button')?.click();
    fixture.detectChanges();
    expect(element().querySelector('[data-testid="mentorship-mentor-applicant-tasks-expanded-app_1"]')).toBeNull();
  });

  it('saves a status set from an expanded row and hands the task to the page', () => {
    const saved = { ...applicant().tasks![0], status: 'completed' as const };
    update.mockReturnValue(of(saved));
    element().querySelector<HTMLElement>('[data-testid="mentorship-mentor-applicant-view-tasks-app_1"]')?.querySelector<HTMLButtonElement>('button')?.click();
    fixture.detectChanges();
    const panel = fixture.debugElement.query(By.directive(ApplicantTasksPanelComponent)).componentInstance as unknown as {
      onStatusChange: (task: MentorshipApplicantTaskRow, event: { value: MentorshipApplicantTaskStatus }) => void;
      visibleTaskRows: () => MentorshipApplicantTaskRow[];
    };

    panel.onStatusChange(panel.visibleTaskRows()[0], { value: 'completed' });

    expect(update).toHaveBeenCalledWith('tsk_1', { status: 'completed' }, false);
    expect(taskSaved).toHaveBeenCalledWith('app_1', saved);
  });

  it('does not render View Tasks when the applicant has no assigned tasks', () => {
    setup([applicant({ id: 'app_no_tasks', tasks: undefined, tasksTotal: undefined })]);

    expect(element().querySelector('[data-testid="mentorship-mentor-applicant-view-tasks-app_no_tasks"]')).toBeNull();
  });

  it('badges a pending applicant with no tasks as Tasks Completed, as the admin tab and upstream read it', () => {
    setup([applicant({ id: 'app_no_tasks', tasks: [], tasksSubmitted: 0, tasksTotal: 0 })]);

    expect(fixture.componentInstance['rows']().map((row) => row.statusLabel)).toEqual(['Tasks Completed']);
  });

  it('does not render View Tasks for an applicant whose tasks were not read, whatever upstream counts', () => {
    // When the server reads tasks per mentee, the other applicants keep upstream's counts but carry no tasks.
    setup([applicant({ id: 'app_unread', tasks: undefined, tasksSubmitted: 1, tasksTotal: 3 })]);

    expect(element().querySelector('[data-testid="mentorship-mentor-applicant-view-tasks-app_unread"]')).toBeNull();
  });

  it('lists only still-active other applications, dropping the rejections', () => {
    setup([
      applicant({
        otherApplications: [
          { programName: 'Apicurio Registry', status: 'pending' },
          { programName: 'Thanos', status: 'graduated' },
          { programName: 'Declined Program', status: 'declined' },
          { programName: 'Withdrawn Program', status: 'withdrawn' },
          { programName: 'Dropped Program', status: 'dropped_out' },
          { programName: 'Removed Program', status: 'removed' },
          { programName: 'Ended Program', status: 'admin_withdrawn' },
        ],
      }),
    ]);

    const shown = Array.from(element().querySelectorAll('[data-testid="mentorship-mentor-applicant-other-application"]')).map((entry) =>
      (entry.textContent ?? '').replace(/\s+/g, ' ').trim()
    );
    expect(shown).toEqual([
      'Apicurio Registry Applied',
      'Thanos Graduated',
      'Dropped Program Dropped out',
      'Removed Program Removed',
      'Ended Program Withdrawn by admin',
    ]);
  });

  it("colours each other application's status with the applicant status badge", () => {
    setup([
      applicant({
        otherApplications: [
          { programName: 'Apicurio Registry', status: 'pending' },
          { programName: 'Thanos', status: 'accepted' },
        ],
      }),
    ]);

    const badges = Array.from(element().querySelectorAll('[data-testid="mentorship-mentor-applicant-other-application-status"]'));
    expect(badges.map((badge) => badge.textContent?.trim())).toEqual(['Applied', 'Accepted']);
    for (const [index, status] of (['applied', 'accepted'] as const).entries()) {
      for (const cssClass of MENTORSHIP_APPLICANT_STATUS_BADGE_CLASSES[status].split(' ')) {
        expect(badges[index].classList).toContain(cssClass);
      }
    }
  });

  it("links an other application's program name to its page on the mentorship site, in a new tab", () => {
    const programId = '1a2b3c4d-0000-4000-8000-000000000002';
    setup([
      applicant({
        otherApplications: [
          { programId, programName: 'Apicurio Registry', status: 'pending' },
          { programName: 'Thanos', status: 'accepted' },
        ],
      }),
    ]);

    const [linked, plain] = Array.from(element().querySelectorAll('[data-testid="mentorship-mentor-applicant-other-application"]'));
    const link = linked.querySelector<HTMLAnchorElement>('[data-testid="mentorship-mentor-applicant-other-application-link"]');
    expect(link?.textContent?.trim()).toBe('Apicurio Registry');
    expect(link?.getAttribute('href')).toBe(buildMentorshipProgramsUrl(environment.urls.mentorship, programId));
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    // Without a program id the name stays plain text.
    expect(plain.querySelector('a')).toBeNull();
    expect(plain.textContent).toContain('Thanos');
  });

  it('renders the empty message when the filter chain narrows to zero rows', () => {
    fixture.componentInstance['form'].controls.search.setValue('nobody-matches-this');
    fixture.detectChanges();

    expect(element().querySelector('[data-testid="mentorship-mentor-applicants-empty"]')?.textContent?.trim()).toBe('No applicants.');
    expect(rowIds()).toEqual([]);
  });

  it('offers Contact Mentee as a mailto: link at every status, in a new tab', () => {
    pill('all')?.click();
    fixture.detectChanges();

    for (const id of ['app_1', 'app_2', 'app_3', 'app_4']) {
      expect(element().querySelector(`[data-testid="mentorship-mentor-applicant-contact-${id}"] a`)?.getAttribute('href')).toBe(
        'mailto:ifeoma.adeyemi@example.com'
      );
    }
    const link = element().querySelector('[data-testid="mentorship-mentor-applicant-contact-app_1"] a');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('aria-label')).toBe('Contact Mentee: Ifeoma Adeyemi');
  });

  it('drops Contact Mentee when the address is not safe to put in a mailto: link', () => {
    setup([applicant({ email: 'ifeoma@example.com%0D%0ABcc:other@example.com' })]);

    expect(element().querySelector('[data-testid="mentorship-mentor-applicant-contact-app_1"]')).toBeNull();
  });
});
