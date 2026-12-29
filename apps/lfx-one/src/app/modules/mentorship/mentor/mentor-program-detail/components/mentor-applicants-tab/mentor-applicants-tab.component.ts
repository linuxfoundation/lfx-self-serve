// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { TableComponent } from '@components/table/table.component';
import {
  MENTORSHIP_ACTIVE_APPLICATION_STATUSES,
  MENTORSHIP_ADD_NOTE_LABEL,
  MENTORSHIP_APPLICANT_MINIMIZE_TASKS_LABEL,
  MENTORSHIP_APPLICANT_STATUS_BADGE_CLASSES,
  MENTORSHIP_APPLICANT_STATUS_LABELS,
  MENTORSHIP_APPLICANT_VIEW_TASKS_LABEL,
  MENTORSHIP_CURRENT_MENTEE_ACTION_ICONS,
  MENTORSHIP_CURRENT_MENTEE_ACTION_LABELS,
  MENTORSHIP_MENTOR_APPLICANT_STATUS_FILTER_PILLS,
  MENTORSHIP_PERSON_PAGE_SIZE,
  MENTORSHIP_PERSON_ROWS_PER_PAGE_OPTIONS,
} from '@lfx-one/shared/constants';
import { MentorshipApplicantTask, MentorshipMenteeStatus, MentorshipMentorProgramApplicant, MentorshipNoteRequest } from '@lfx-one/shared/interfaces';
import {
  buildMentorshipProgramsUrl,
  formatIsoDateLabel,
  matchesMentorshipPersonSearch,
  mentorshipApplicantDisplayStatus,
  mentorshipApplicantTaskRows,
  mentorshipContactMenteeUrl,
  mentorshipNoteDisplay,
  mentorshipPersonAvatarClass,
  mentorshipPersonInitials,
} from '@lfx-one/shared/utils';
import { environment } from '@environments/environment';
import { startWith, tap } from 'rxjs';

import { ApplicantTasksPanelComponent } from '../../../../components/applicant-tasks-panel/applicant-tasks-panel.component';
import { PersonCellComponent } from '../../../../components/person-cell/person-cell.component';

/**
 * Mentor-facing Applicants tab — same table shape as the admin tab, but filtering is
 * limited to search plus the raw Pending/Accepted/Declined/All status pills from the
 * design (no term filter, no Decline-by-Term/Download-by-Status actions, no status note).
 */
@Component({
  selector: 'lfx-mentorship-mentor-applicants-tab',
  imports: [ReactiveFormsModule, ApplicantTasksPanelComponent, ButtonComponent, InputTextComponent, PersonCellComponent, TableComponent],
  templateUrl: './mentor-applicants-tab.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MentorApplicantsTabComponent {
  public readonly applicants = input.required<MentorshipMentorProgramApplicant[]>();
  /** Mentee details' route up to the application id, e.g. `/mentorship/admin/:programId/applications`; each name links to its row's. */
  public readonly detailsPath = input.required<string>();
  /** Carried on each name's link: the tab to come back to and, in the Project and Foundation lenses, the project. */
  public readonly detailsQueryParams = input<Record<string, string>>({});
  /** Called with the application id and the task as saved from an expanded row, so the page patches its lists. */
  public readonly taskSaved = input.required<(applicationId: string, task: MentorshipApplicantTask) => void>();
  public readonly noteRequested = output<MentorshipNoteRequest>();

  protected readonly pageSize = MENTORSHIP_PERSON_PAGE_SIZE;
  protected readonly rowsPerPageOptions = MENTORSHIP_PERSON_ROWS_PER_PAGE_OPTIONS;
  protected readonly statusPills = MENTORSHIP_MENTOR_APPLICANT_STATUS_FILTER_PILLS;
  protected readonly viewTasksLabel = MENTORSHIP_APPLICANT_VIEW_TASKS_LABEL;
  protected readonly minimizeTasksLabel = MENTORSHIP_APPLICANT_MINIMIZE_TASKS_LABEL;
  protected readonly contactLabel = MENTORSHIP_CURRENT_MENTEE_ACTION_LABELS['contact-mentee'];
  protected readonly contactIcon = MENTORSHIP_CURRENT_MENTEE_ACTION_ICONS['contact-mentee'];

  protected readonly form = new FormGroup({
    search: new FormControl('', { nonNullable: true }),
  });

  /**
   * Paginator offset. Tracked so that narrowing the list can send the table back to the
   * first page — PrimeNG keeps its own offset when the value array shrinks underneath it,
   * which would otherwise leave the mentor on a page that no longer exists.
   */
  protected readonly first = signal(0);
  protected readonly statusFilter = signal<MentorshipMenteeStatus | undefined>('pending');

  /** Applicant ids whose tasks sub-table is expanded. */
  protected readonly expandedTaskApplicantIds = signal<Record<string, boolean>>({});

  private readonly search = toSignal(
    this.form.valueChanges.pipe(
      tap(() => this.first.set(0)),
      startWith(this.form.getRawValue())
    ),
    { initialValue: this.form.getRawValue() }
  );

  protected readonly rows = this.initRows();

  protected onStatusPillClick(status: MentorshipMenteeStatus | undefined): void {
    this.statusFilter.set(status);
    this.first.set(0);
  }

  protected onOpenNote(id: string, name: string): void {
    this.noteRequested.emit({ personId: id, personName: name });
  }

  protected toggleTasksExpanded(applicantId: string): void {
    this.expandedTaskApplicantIds.update((current) => ({
      ...current,
      [applicantId]: !current[applicantId],
    }));
  }

  private initRows() {
    return computed(() => {
      const { search } = this.search();
      const status = this.statusFilter();
      return this.applicants()
        .filter((person) => matchesMentorshipPersonSearch(person, search ?? ''))
        .filter((person) => !status || person.status === status)
        .map((person) => this.toRow(person));
    });
  }

  private toRow(person: MentorshipMentorProgramApplicant) {
    const displayStatus = mentorshipApplicantDisplayStatus(person);
    return {
      ...person,
      initials: mentorshipPersonInitials(person.name),
      avatarStyleClass: mentorshipPersonAvatarClass(person.name),
      statusLabel: MENTORSHIP_APPLICANT_STATUS_LABELS[displayStatus],
      statusBadgeClass: MENTORSHIP_APPLICANT_STATUS_BADGE_CLASSES[displayStatus],
      createdLabel: formatIsoDateLabel(person.createdOn),
      updatedLabel: formatIsoDateLabel(person.updatedOn),
      // The column is headed "Other Active Applications", so declined and withdrawn ones drop out.
      otherApplications: (person.otherApplications ?? [])
        .filter((application) => MENTORSHIP_ACTIVE_APPLICATION_STATUSES.includes(application.status))
        .map((application) => ({
          ...application,
          statusLabel: MENTORSHIP_APPLICANT_STATUS_LABELS[mentorshipApplicantDisplayStatus(application)],
          statusBadgeClass: MENTORSHIP_APPLICANT_STATUS_BADGE_CLASSES[mentorshipApplicantDisplayStatus(application)],
          // The program's public page on the mentorship site; without an id the name shows as plain text.
          programUrl: application.programId ? buildMentorshipProgramsUrl(environment.urls.mentorship, application.programId) : null,
        })),
      // No drafts: the page saves a note before it shows, so the row's own note is the saved one.
      ...mentorshipNoteDisplay({}, person, MENTORSHIP_ADD_NOTE_LABEL),
      // Only the tasks the server read: when it reads them per mentee, the other applicants arrive without
      // `tasks` but with upstream's `tasksTotal`, and View Tasks would open an empty panel.
      hasTasks: !!person.tasks?.length,
      taskRows: mentorshipApplicantTaskRows(person.tasks ?? []),
      // Offered at every status; null drops the link when the address is not safe to put in a `mailto:`.
      contactUrl: mentorshipContactMenteeUrl(person.email),
    };
  }
}
