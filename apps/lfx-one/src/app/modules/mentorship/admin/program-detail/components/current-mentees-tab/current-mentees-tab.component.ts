// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { TableComponent } from '@components/table/table.component';
import { environment } from '@environments/environment';
import {
  MENTORSHIP_ACTIVE_APPLICATION_STATUSES,
  MENTORSHIP_ADD_NOTE_LABEL,
  MENTORSHIP_ADMIN_ACCEPT_DIALOG_HEADER,
  MENTORSHIP_ADMIN_APPLICATION_CHANGED_MESSAGE,
  MENTORSHIP_ADMIN_DECISION_DONE_MESSAGES,
  MENTORSHIP_ADMIN_DECISION_FAILED_MESSAGE,
  MENTORSHIP_ADMIN_DECISION_IN_FLIGHT_MESSAGE,
  MENTORSHIP_ADMIN_DECISION_REFUSALS,
  MENTORSHIP_ADMIN_DECISION_REFUSED_REASONS,
  MENTORSHIP_ADMIN_DECLINE_BY_TERM_CONFIRM_TEMPLATE,
  MENTORSHIP_ADMIN_DECLINE_BY_TERM_DONE_SINGULAR_TEMPLATE,
  MENTORSHIP_ADMIN_DECLINE_BY_TERM_DONE_TEMPLATE,
  MENTORSHIP_ADMIN_DECLINE_BY_TERM_HEADER,
  MENTORSHIP_ADMIN_DECLINE_CONFIRM_MESSAGE,
  MENTORSHIP_ADMIN_END_MENTORSHIP_DIALOG_HEADER,
  MENTORSHIP_ADMIN_GRADUATE_CONFIRM_MESSAGE,
  MENTORSHIP_ADMIN_MENTEES_LOAD_ERROR_MESSAGE,
  MENTORSHIP_ADMIN_MENTEES_PAGE_SIZE,
  MENTORSHIP_ADMIN_MENTEES_SEARCH_DEBOUNCE_MS,
  MENTORSHIP_ADMIN_REOPEN_CONFIRM_MESSAGE,
  MENTORSHIP_ADMIN_REOPEN_CONFLICT_MESSAGE,
  MENTORSHIP_ADMIN_TASKS_LOAD_ERROR_MESSAGE,
  MENTORSHIP_ADMIN_UNDO_END_CONFIRM_TEMPLATE,
  MENTORSHIP_ADMIN_UNDO_GRADUATION_CONFIRM_MESSAGE,
  MENTORSHIP_ADMIN_WITHDRAW_CONFIRM_MESSAGE,
  MENTORSHIP_ALL_OPEN_TERMS_OPTION_LABEL,
  MENTORSHIP_ALL_STATUSES_OPTION_LABEL,
  MENTORSHIP_APPLICANT_DISPLAY_STATUSES,
  MENTORSHIP_APPLICANT_MINIMIZE_TASKS_LABEL,
  MENTORSHIP_APPLICANT_STATUS_BADGE_CLASSES,
  MENTORSHIP_APPLICANT_STATUS_LABELS,
  MENTORSHIP_APPLICANT_STATUS_NOTE,
  MENTORSHIP_APPLICANT_VIEW_TASKS_LABEL,
  MENTORSHIP_CURRENT_MENTEE_ACTION_ICONS,
  MENTORSHIP_CURRENT_MENTEE_ACTION_LABELS,
  MENTORSHIP_CURRENT_MENTEE_ACTIONS_BY_STATUS,
  MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE,
  MENTORSHIP_MENTEE_STATUS_LABELS,
  MENTORSHIP_NOTE_DIALOG_HEADER,
} from '@lfx-one/shared/constants';
import {
  FilterOption,
  MentorshipAdminApplicationStatusUpdate,
  MentorshipAdminDecisionOutcome,
  MentorshipAdminTasksState,
  MentorshipAdminTermOption,
  MentorshipApplicantDisplayStatus,
  MentorshipApplicantTask,
  MentorshipCurrentMenteeAction,
  MentorshipAttendanceType,
  MentorshipEndMentorshipDecision,
  MentorshipTaskCreateRequest,
  MentorshipProgramApplicant,
  MentorshipRowAction,
  MentorshipTaskFormValue,
} from '@lfx-one/shared/interfaces';
import {
  buildMentorshipGraduateTaskWarning,
  buildMentorshipProgramsUrl,
  escapeHtml,
  formatIsoDateLabel,
  mentorshipApplicantDisplayStatus,
  mentorshipApplicantHasTasks,
  mentorshipApplicantTaskRows,
  mentorshipContactMenteeUrl,
  mentorshipNoteDisplay,
  mentorshipPersonAvatarClass,
  mentorshipPersonInitials,
  mentorshipRowActions,
  mentorshipTaskSubmittedCount,
  mentorshipUpstreamReasonMessage,
} from '@lfx-one/shared/utils';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { serverAuthoredMessage } from '@app/shared/utils/http-error.utils';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, debounceTime, defer, distinctUntilChanged, map, Observable, of, switchMap, take, tap } from 'rxjs';

import { AdminNoteSaveService } from '../../../../services/admin-note-save.service';
import { MentorshipComingSoonService } from '../../../../services/mentorship-coming-soon.service';
import { MentorshipTaskCreateService } from '../../../../services/mentorship-task-create.service';
import { MentorshipTaskDialogService } from '../../../../services/mentorship-task-dialog.service';
import { ApplicantTasksPanelComponent } from '../../../../components/applicant-tasks-panel/applicant-tasks-panel.component';
import { MenteeNoteDialogComponent } from '../../../../components/mentee-note-dialog/mentee-note-dialog.component';
import { MenteesDownloadMenuComponent } from '../../../../components/mentees-download-menu/mentees-download-menu.component';
import { AcceptApplicationDialogComponent } from '../accept-application-dialog/accept-application-dialog.component';
import { DeclineByTermDialogComponent } from '../decline-by-term-dialog/decline-by-term-dialog.component';
import { EndMentorshipDialogComponent } from '../end-mentorship-dialog/end-mentorship-dialog.component';
import { PersonCellComponent } from '../../../../components/person-cell/person-cell.component';
import { RowActionsComponent } from '../../../../components/row-actions/row-actions.component';

/**
 * Current Mentees tab — the program's applications in an open term, whatever their status, one server page at a
 * time. Search, status and term filters go upstream, and any change of them, or a page change, reads that page
 * again. View Tasks reads an application's tasks on the first click only; the result stays cached until the table
 * next reloads, so collapsing and expanding a row makes no request. Row actions depend on the status. Accept
 * (with an attendance type), Decline, Withdraw, Graduate, End without graduating (with a reason and a note), Undo
 * graduation, Undo on an ended mentorship, Re-open and Decline by Term write through the BFF;
 * each reloads the page and tells the parent to refresh the tab counts, and a 409 or 422 answers with its own
 * message. Graduate always confirms, warning from the row's task counts without reading any task. Create task
 * opens the task form and then creates through the BFF like the other writes, reloading even on a failure, which may
 * still have created the task; an expanded row stays expanded across the reload and re-reads its tasks once, a
 * collapsed row reads none. The form stays shut while another write is in flight, or while a create is still running
 * for the mentee, even one a tab switch outlived. Editing a task, or setting its status, saves through
 * the BFF and writes the saved task into the cached list, so no task read follows. Download By Status is
 * `MenteesDownloadMenuComponent`. The reviewer note saves through the BFF too and is written into its row, so the
 * table shows it without a read; a later read brings the saved note back, and a read that was already in flight when the save landed keeps
 * the saved note over its older answer.
 */
@Component({
  selector: 'lfx-mentorship-current-mentees-tab',
  imports: [
    ReactiveFormsModule,
    ApplicantTasksPanelComponent,
    ButtonComponent,
    ConfirmDialogModule,
    InputTextComponent,
    MenteesDownloadMenuComponent,
    PersonCellComponent,
    RowActionsComponent,
    SelectComponent,
    TableComponent,
    TooltipModule,
  ],
  providers: [ConfirmationService],
  templateUrl: './current-mentees-tab.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CurrentMenteesTabComponent {
  private readonly mentorshipAdminService = inject(MentorshipAdminService);
  private readonly comingSoon = inject(MentorshipComingSoonService);
  private readonly taskDialog = inject(MentorshipTaskDialogService);
  private readonly dialogService = inject(DialogService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly noteSave = inject(AdminNoteSaveService);
  private readonly taskCreate = inject(MentorshipTaskCreateService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly programId = input.required<string>();
  /** Mentee details' route up to the application id, e.g. `/mentorship/admin/:programId/applications`; each name links to its row's. */
  public readonly detailsPath = input.required<string>();
  /** Carried on each name's link: the tab to come back to and, in the Project and Foundation lenses, the project. */
  public readonly detailsQueryParams = input<Record<string, string>>({});
  /** The program's terms; only the open ones feed the term filter. */
  public readonly terms = input<MentorshipAdminTermOption[]>([]);
  /**
   * Called when a decision changed the program's application counts, so the parent reads the tab counts again. A
   * callback rather than an output: Angular drops an output emitted after destroy, and a tab switch destroys this tab
   * while the parent, whose counts are now stale, stays on screen.
   */
  public readonly countsRefresh = input<() => void>(() => undefined);

  protected readonly pageSize = MENTORSHIP_ADMIN_MENTEES_PAGE_SIZE;
  protected readonly statusNote = MENTORSHIP_APPLICANT_STATUS_NOTE;
  protected readonly viewTasksLabel = MENTORSHIP_APPLICANT_VIEW_TASKS_LABEL;
  protected readonly minimizeTasksLabel = MENTORSHIP_APPLICANT_MINIMIZE_TASKS_LABEL;
  protected readonly menteesLoadErrorMessage = MENTORSHIP_ADMIN_MENTEES_LOAD_ERROR_MESSAGE;
  protected readonly tasksLoadErrorMessage = MENTORSHIP_ADMIN_TASKS_LOAD_ERROR_MESSAGE;

  /** The statuses the table shows, so pending reads as Applied or Tasks Completed; the BFF maps each to the wire `status`. */
  protected readonly statusOptions: FilterOption<MentorshipApplicantDisplayStatus | null>[] = [
    { label: MENTORSHIP_ALL_STATUSES_OPTION_LABEL, value: null },
    ...MENTORSHIP_APPLICANT_DISPLAY_STATUSES.map((status) => ({ label: MENTORSHIP_APPLICANT_STATUS_LABELS[status], value: status })),
  ];

  protected readonly form = new FormGroup({
    search: new FormControl('', { nonNullable: true }),
    status: new FormControl<MentorshipApplicantDisplayStatus | null>(null),
    term: new FormControl<string | null>(null),
  });

  /** Offset of the page shown; the table's paginator reads it and a page change writes it. */
  protected readonly offset = signal(0);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  private readonly applications = signal<MentorshipProgramApplicant[]>([]);

  /** Mentee ids whose tasks sub-table is expanded. */
  protected readonly expandedTaskMenteeIds = signal<Record<string, boolean>>({});
  /** Tasks read so far, keyed by application id. Cleared whenever the table reloads. */
  protected readonly tasksByApplication = signal<ReadonlyMap<string, MentorshipAdminTasksState>>(new Map());

  private readonly search = signal('');
  private readonly status = signal<MentorshipApplicantDisplayStatus | null>(null);
  private readonly termId = signal<string | null>(null);
  private readonly reloadCount = signal(0);
  /** True while a decision write is in flight; Decline by Term is disabled and a second decision is refused meanwhile. */
  protected readonly decisionInFlight = signal(false);
  /** Set when the tab is destroyed, so a decision that lands afterwards does not reload the gone table. */
  private destroyed = false;
  /** The one row a settled Create task left expanded; its tasks are read again when the reloaded page lands. */
  private rereadTasksForId: string | null = null;

  protected readonly termOptions = this.initTermOptions();
  protected readonly rows = this.initRows();

  public constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    this.initFilters();
    this.initPageReads();
    this.initSavedNotes();
    this.initLandedNoteWrites();
  }

  protected onLazyLoad(event: { first?: number | null }): void {
    this.offset.set(event.first ?? 0);
  }

  protected onRetry(): void {
    this.reloadCount.update((count) => count + 1);
  }

  /**
   * Opens the note dialog on the row's note; an unchanged note, or a dismissed dialog, saves nothing. It stays shut while
   * the note is saving, and while an ended mentorship's appended reason is still on its way into the row, since a save
   * replaces the whole note upstream.
   */
  protected onOpenNote(id: string, name: string, note?: string): void {
    if (this.noteSave.isSaving(id)) return;
    if (this.noteSave.isLocked(id)) {
      this.showPleaseWait();
      return;
    }
    const current = (note ?? '').trim();
    // `open()` returns null when a dialog of the same component is still registered,
    // which a quick second click on another row's note can do.
    const dialogRef: DynamicDialogRef | null = this.dialogService.open(MenteeNoteDialogComponent, {
      header: MENTORSHIP_NOTE_DIALOG_HEADER,
      width: '34rem',
      style: { maxWidth: '90vw' },
      modal: true,
      closable: true,
      dismissableMask: true,
      data: { personName: name, note: current },
    });
    if (!dialogRef) return;

    dialogRef.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((value: string | undefined) => {
      // A dismissed dialog closes with `undefined`; an empty string is an explicit clear.
      if (value === undefined || value.trim() === current) return;
      // Not tied to the tab: the save, and its toast, finish even if the admin leaves first.
      this.noteSave.save(id, value.trim()).subscribe();
    });
  }

  protected onDeclineByTerm(): void {
    const openTerms = this.terms().filter((term) => term.status === 'open');
    const dialogRef: DynamicDialogRef | null = this.dialogService.open(DeclineByTermDialogComponent, {
      header: MENTORSHIP_ADMIN_DECLINE_BY_TERM_HEADER,
      width: '30rem',
      style: { maxWidth: '90vw' },
      modal: true,
      closable: true,
      dismissableMask: true,
      data: { terms: openTerms },
    });
    if (!dialogRef) return;

    dialogRef.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((term: MentorshipAdminTermOption | undefined) => {
      if (!term) return;
      this.confirmDecision({
        header: MENTORSHIP_ADMIN_DECLINE_BY_TERM_HEADER,
        // PrimeNG renders a confirmation message as HTML, so the term name is escaped.
        message: MENTORSHIP_ADMIN_DECLINE_BY_TERM_CONFIRM_TEMPLATE.replace('{term}', escapeHtml(term.name)),
        acceptLabel: 'Decline all pending',
        danger: true,
        accept: () => this.declinePendingForTerm(term.id),
      });
    });
  }

  protected onRowAction(mentee: MentorshipProgramApplicant, action: MentorshipRowAction): void {
    // The menu hands back a plain string; `satisfies` ties the key to the action union, so renaming it fails here.
    if (action.value === ('create-task' satisfies MentorshipCurrentMenteeAction)) {
      this.onCreateTask(mentee);
      return;
    }

    switch (action.value as MentorshipCurrentMenteeAction) {
      case 'accept':
        this.onAccept(mentee);
        return;
      case 'decline':
        this.confirmDecision({
          header: action.label,
          message: MENTORSHIP_ADMIN_DECLINE_CONFIRM_MESSAGE,
          acceptLabel: action.label,
          danger: true,
          accept: () => this.decide(this.mentorshipAdminService.updateApplicationStatus(mentee.id, { status: 'declined' }), 'declined'),
        });
        return;
      case 'withdraw':
        this.confirmDecision({
          header: action.label,
          message: MENTORSHIP_ADMIN_WITHDRAW_CONFIRM_MESSAGE,
          acceptLabel: action.label,
          danger: true,
          accept: () => this.decide(this.mentorshipAdminService.withdrawApplication(mentee.id), 'withdrawn'),
        });
        return;
      case 'graduate':
        this.onGraduate(mentee, action.label);
        return;
      case 'end-without-graduating':
        this.onEndMentorship(mentee);
        return;
      case 'undo-graduation':
        this.confirmDecision({
          header: action.label,
          message: MENTORSHIP_ADMIN_UNDO_GRADUATION_CONFIRM_MESSAGE,
          acceptLabel: action.label,
          danger: false,
          // No attendance type: upstream keeps the one the mentee was accepted with.
          accept: () => this.decide(this.mentorshipAdminService.updateApplicationStatus(mentee.id, { status: 'accepted' }), 'ungraduated'),
        });
        return;
      case 'undo-end':
        this.confirmDecision({
          header: action.label,
          message: MENTORSHIP_ADMIN_UNDO_END_CONFIRM_TEMPLATE.replace('{status}', MENTORSHIP_MENTEE_STATUS_LABELS[mentee.status]),
          acceptLabel: action.label,
          danger: false,
          // As with Undo graduation, no attendance type: upstream keeps the one the mentee was accepted with.
          accept: () => this.decide(this.mentorshipAdminService.updateApplicationStatus(mentee.id, { status: 'accepted' }), 'restored'),
        });
        return;
      case 'reopen':
        this.confirmDecision({
          header: action.label,
          message: MENTORSHIP_ADMIN_REOPEN_CONFIRM_MESSAGE,
          acceptLabel: action.label,
          danger: false,
          accept: () => this.decide(this.mentorshipAdminService.updateApplicationStatus(mentee.id, { status: 'pending' }), 'reopened'),
        });
        return;
      default:
        this.comingSoon.notify(`${action.label} ${mentee.name}`);
    }
  }

  /** Expands or collapses a row. Only an expand with nothing cached, or a failed read, reads the tasks. */
  protected toggleTasksExpanded(menteeId: string): void {
    const expanding = !this.expandedTaskMenteeIds()[menteeId];
    this.expandedTaskMenteeIds.update((current) => ({ ...current, [menteeId]: expanding }));
    if (expanding && !this.tasksByApplication().has(menteeId)) {
      this.loadTasks(menteeId);
    }
  }

  protected onRetryTasks(menteeId: string): void {
    this.loadTasks(menteeId);
  }

  /**
   * Writes a saved task into its row's cached list, so the row shows it without reading the list again (R4a). Passed to
   * the panel as a callback, an arrow so it keeps this tab: the panel may be destroyed by a collapse before its save
   * lands. A row whose tasks were cleared by a reload, or are being read again, has no loaded list to patch, and the
   * read that fills it brings the saved task.
   */
  protected readonly patchSavedTask = (applicationId: string, task: MentorshipApplicantTask): void => {
    const state = this.tasksByApplication().get(applicationId);
    if (state?.status !== 'loaded') return;
    const previous = state.tasks.find((current) => current.id === task.id);
    this.setTasksState(applicationId, { status: 'loaded', tasks: state.tasks.map((current) => (current.id === task.id ? task : current)) });
    if (previous) this.shiftSubmittedCount(applicationId, mentorshipTaskSubmittedCount(task.status) - mentorshipTaskSubmittedCount(previous.status));
    this.reloadIfRowLeftStatusFilter(applicationId);
  };

  /**
   * Applied and Tasks Completed filter on task progress, so a status change can move a row out of the results. Reads
   * the page again when it does, so the row leaves and the total follows; the row stays expanded if upstream still lists it.
   */
  private reloadIfRowLeftStatusFilter(applicationId: string): void {
    const status = this.status();
    if (this.destroyed || (status !== 'applied' && status !== 'tasks-completed')) return;
    const row = this.applications().find((application) => application.id === applicationId);
    if (!row || mentorshipApplicantDisplayStatus(row) === status) return;
    if (this.expandedTaskMenteeIds()[applicationId]) this.rereadTasksForId = applicationId;
    this.reloadCount.update((count) => count + 1);
  }

  /** Keeps the row's submitted count, which Graduate's warning reads, in step with a status change, without reading the page again. */
  private shiftSubmittedCount(applicationId: string, delta: number): void {
    if (delta === 0) return;
    this.applications.update((applications) =>
      applications.map((row) => (row.id === applicationId ? { ...row, tasksSubmitted: Math.max((row.tasksSubmitted ?? 0) + delta, 0) } : row))
    );
  }

  private loadTasks(applicationId: string): void {
    const loading: MentorshipAdminTasksState = { status: 'loading', tasks: [] };
    this.setTasksState(applicationId, loading);
    this.mentorshipAdminService
      .getApplicationTasks(applicationId)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tasks) => this.setTasksIfCurrent(applicationId, loading, { status: 'loaded', tasks }),
        error: () => this.setTasksIfCurrent(applicationId, loading, { status: 'failed', tasks: [] }),
      });
  }

  /**
   * Applies an answer only while the row still holds the loading state its read set. A table reload clears the cache,
   * and a later read (after a reload or a Retry) sets its own loading state, so an older answer arriving late is dropped.
   */
  private setTasksIfCurrent(applicationId: string, loading: MentorshipAdminTasksState, state: MentorshipAdminTasksState): void {
    if (this.tasksByApplication().get(applicationId) !== loading) return;
    this.setTasksState(applicationId, state);
  }

  private setTasksState(applicationId: string, state: MentorshipAdminTasksState): void {
    this.tasksByApplication.update((current) => new Map(current).set(applicationId, state));
  }

  private onAccept(mentee: MentorshipProgramApplicant): void {
    const dialogRef: DynamicDialogRef | null = this.dialogService.open(AcceptApplicationDialogComponent, {
      header: MENTORSHIP_ADMIN_ACCEPT_DIALOG_HEADER,
      width: '28rem',
      style: { maxWidth: '90vw' },
      modal: true,
      closable: true,
      dismissableMask: true,
      data: { personName: mentee.name },
    });
    if (!dialogRef) return;

    dialogRef.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((attendanceType: MentorshipAttendanceType | undefined) => {
      if (!attendanceType) return;
      const body: MentorshipAdminApplicationStatusUpdate = { status: 'accepted', attendanceType };
      this.decide(this.mentorshipAdminService.updateApplicationStatus(mentee.id, body), 'accepted');
    });
  }

  /**
   * Asks why the accepted mentee did not graduate and for a note with the reason; the answer sets the status. Declining
   * a mentee accepted by mistake is one of the answers, so it toasts as a decline.
   */
  private onEndMentorship(mentee: MentorshipProgramApplicant): void {
    // Upstream appends the reason to the note; a note save still in flight could land after it and replace it.
    if (this.noteSave.isSaving(mentee.id)) {
      this.showPleaseWait();
      return;
    }
    const dialogRef: DynamicDialogRef | null = this.dialogService.open(EndMentorshipDialogComponent, {
      header: MENTORSHIP_ADMIN_END_MENTORSHIP_DIALOG_HEADER,
      width: '34rem',
      style: { maxWidth: '90vw' },
      modal: true,
      closable: true,
      dismissableMask: true,
      data: { personName: mentee.name },
    });
    if (!dialogRef) return;

    dialogRef.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((decision: MentorshipEndMentorshipDecision | undefined) => {
      if (!decision) return;
      const body: MentorshipAdminApplicationStatusUpdate = { status: decision.status, note: decision.note };
      this.decide(this.lockingNote(mentee.id, this.mentorshipAdminService.updateApplicationStatus(mentee.id, body)), decision.status);
    });
  }

  /**
   * Locks the application's note while a write that appends to it is in flight, and keeps it locked once it lands until
   * a page read begun afterwards answers, in this tab or in one a tab switch rebuilt (see `AdminNoteSaveService`). A
   * failed write unlocks at once. The lock is taken only when the write is sent, so a write `runWrite` refuses takes none.
   */
  private lockingNote(applicationId: string, write: Observable<void>): Observable<void> {
    return defer(() => {
      this.noteSave.lock(applicationId);
      return write;
    }).pipe(
      tap({
        next: () => this.noteSave.markLanded(applicationId),
        error: () => this.noteSave.unlock(applicationId),
      })
    );
  }

  /** Always confirms. The task warning comes from the row's counts; no task is read, so the cache plays no part. */
  private onGraduate(mentee: MentorshipProgramApplicant, label: string): void {
    const warning = buildMentorshipGraduateTaskWarning(mentee.tasksTotal ?? 0, mentee.tasksSubmitted ?? 0);
    this.confirmDecision({
      header: label,
      message: warning ? `${MENTORSHIP_ADMIN_GRADUATE_CONFIRM_MESSAGE} ${warning}` : MENTORSHIP_ADMIN_GRADUATE_CONFIRM_MESSAGE,
      acceptLabel: label,
      danger: false,
      accept: () => this.decide(this.mentorshipAdminService.updateApplicationStatus(mentee.id, { status: 'graduated' }), 'graduated'),
    });
  }

  private confirmDecision(options: { header: string; message: string; acceptLabel: string; danger: boolean; accept: () => void }): void {
    this.confirmationService.confirm({
      header: options.header,
      message: options.message,
      icon: 'fa-light fa-triangle-exclamation',
      acceptLabel: options.acceptLabel,
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: options.danger ? 'p-button-sm p-button-danger' : 'p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: options.accept,
    });
  }

  /**
   * Runs one decision write; on success reloads the page and has the parent refresh the counts. A decision upstream can
   * refuse with a 422 (see `MENTORSHIP_ADMIN_DECISION_REFUSALS`) names the reason upstream gave; any other decision
   * shows the generic copy. A re-open also gives a 409 its own message, since it may mean the mentee has applied to the
   * term again.
   */
  private decide(write: Observable<void>, outcome: MentorshipAdminDecisionOutcome): void {
    const conflictMessage = outcome === 'reopened' ? MENTORSHIP_ADMIN_REOPEN_CONFLICT_MESSAGE : undefined;
    const refusal = MENTORSHIP_ADMIN_DECISION_REFUSALS[outcome];
    const unprocessableMessage = refusal ? (err: unknown) => this.refusedMessage(refusal.lead, refusal.fallback, err) : undefined;
    this.runWrite(write, () => this.showSuccess(MENTORSHIP_ADMIN_DECISION_DONE_MESSAGES[outcome]), unprocessableMessage, conflictMessage);
  }

  /** The decision's lead followed by the copy for the reason upstream gave, or the decision's fallback when none matches. */
  private refusedMessage(lead: string, fallback: string, err: unknown): string {
    const reason = mentorshipUpstreamReasonMessage(MENTORSHIP_ADMIN_DECISION_REFUSED_REASONS, serverAuthoredMessage(err, ''));
    return reason ? `${lead} ${reason}` : fallback;
  }

  private declinePendingForTerm(termId: string): void {
    this.runWrite(this.mentorshipAdminService.declinePendingForTerm(this.programId(), termId), ({ declinedCount }) =>
      this.showSuccess(
        declinedCount === 1
          ? MENTORSHIP_ADMIN_DECLINE_BY_TERM_DONE_SINGULAR_TEMPLATE
          : MENTORSHIP_ADMIN_DECLINE_BY_TERM_DONE_TEMPLATE.replace('{count}', String(declinedCount))
      )
    );
  }

  /**
   * Sends one write and is never cancelled by the tab going away (no `takeUntilDestroyed`): a tab switch or an Other
   * Active Application link destroys the tab mid-request, and aborting it would leave the change unknown and untoasted.
   * A write that lands after the tab is gone still toasts and refreshes the parent's counts, but skips the table
   * reload; the next tab render reads the page afresh.
   */
  private runWrite<T>(write: Observable<T>, onDone: (result: T) => void, unprocessableMessage?: (err: unknown) => string, conflictMessage?: string): void {
    if (this.decisionInFlight()) {
      this.showPleaseWait();
      return;
    }
    this.decisionInFlight.set(true);
    write.pipe(take(1)).subscribe({
      next: (result) => {
        this.decisionInFlight.set(false);
        onDone(result);
        this.countsRefresh()();
        if (!this.destroyed) this.reloadCount.update((count) => count + 1);
      },
      error: (err: unknown) => {
        this.decisionInFlight.set(false);
        this.onDecisionError(err, unprocessableMessage, conflictMessage);
      },
    });
  }

  /**
   * 409 means the application moved on, so the page reloads, with the decision's own message when it has one; a 422
   * shows the message the decision builds from the error when it has one (any other 422 gets the generic copy); an
   * impersonation 403 shows the server's text.
   */
  private onDecisionError(err: unknown, unprocessableMessage?: (err: unknown) => string, conflictMessage?: string): void {
    const status = err instanceof HttpErrorResponse ? err.status : 0;
    if (status === 409) {
      if (!this.destroyed) this.reloadCount.update((count) => count + 1);
      this.showFailure(conflictMessage ?? MENTORSHIP_ADMIN_APPLICATION_CHANGED_MESSAGE);
      return;
    }
    if (status === 422 && unprocessableMessage) {
      this.showFailure(unprocessableMessage(err));
      return;
    }
    if (status === 403 && (err as HttpErrorResponse).error?.code === MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE) {
      this.showFailure(serverAuthoredMessage(err, MENTORSHIP_ADMIN_DECISION_FAILED_MESSAGE));
      return;
    }
    this.showFailure(MENTORSHIP_ADMIN_DECISION_FAILED_MESSAGE);
  }

  private showSuccess(detail: string): void {
    this.messageService.add({ severity: 'success', summary: 'Success', detail, life: 3000 });
  }

  private showFailure(detail: string): void {
    this.messageService.add({ severity: 'error', summary: 'Error', detail, life: 5000 });
  }

  private showPleaseWait(): void {
    this.messageService.add({ severity: 'info', summary: 'Please wait', detail: MENTORSHIP_ADMIN_DECISION_IN_FLIGHT_MESSAGE, life: 3000 });
  }

  /**
   * Opens the task form, unless another write of this tab is in flight or a task is still being created for the mentee
   * by a tab a tab switch destroyed: the form would only be dropped on submit.
   */
  private onCreateTask(mentee: MentorshipProgramApplicant): void {
    if (this.decisionInFlight() || this.taskCreate.isCreating(mentee.id)) {
      this.showPleaseWait();
      return;
    }
    this.taskDialog
      .openCreate({ id: mentee.id, name: mentee.name, email: mentee.email, avatarUrl: mentee.avatarUrl })
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => {
        if (!value) return;
        this.createTask(mentee, value);
      });
  }

  /**
   * Creates the task, which toasts its own outcome. Like every write it is never cancelled by the tab going away. Once
   * it settles the parent refreshes the counts and the page reloads, whatever the outcome: a failure may still have
   * created the task, and its toast sends the admin to the mentee's row. A row whose tasks were expanded stays
   * expanded and re-reads its tasks once after that reload (R4a), while a collapsed row's tasks are not read. While
   * another write of this tab, or a create for the mentee that outlived an earlier tab, is in flight, nothing is sent.
   */
  private createTask(mentee: MentorshipProgramApplicant, value: MentorshipTaskFormValue): void {
    if (this.decisionInFlight() || this.taskCreate.isCreating(mentee.id)) {
      this.showPleaseWait();
      return;
    }
    this.decisionInFlight.set(true);
    const request: MentorshipTaskCreateRequest = {
      applicationIds: [mentee.id],
      name: value.name,
      description: value.description,
      dueDate: value.dueOn,
      requiresFileSubmission: value.requiresFileSubmission,
    };
    this.taskCreate
      .create(request)
      .pipe(take(1))
      .subscribe(() => {
        this.decisionInFlight.set(false);
        this.countsRefresh()();
        if (this.destroyed) return;
        if (this.expandedTaskMenteeIds()[mentee.id]) this.rereadTasksForId = mentee.id;
        this.reloadCount.update((count) => count + 1);
      });
  }

  private initTermOptions() {
    return computed((): FilterOption<string | null>[] => [
      { label: MENTORSHIP_ALL_OPEN_TERMS_OPTION_LABEL, value: null },
      ...this.terms()
        .filter((term) => term.status === 'open')
        .map((term) => ({ label: term.name, value: term.id })),
    ]);
  }

  private initRows() {
    return computed(() => this.applications().map((person) => this.toRow(person)));
  }

  /** Search waits for typing to pause; the selects apply at once. Every change goes back to the first page. */
  private initFilters(): void {
    this.form.controls.search.valueChanges
      .pipe(debounceTime(MENTORSHIP_ADMIN_MENTEES_SEARCH_DEBOUNCE_MS), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((search) => {
        this.search.set(search.trim());
        this.offset.set(0);
      });
    this.form.controls.status.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((status) => {
      this.status.set(status);
      this.offset.set(0);
    });
    this.form.controls.term.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((termId) => {
      this.termId.set(termId);
      this.offset.set(0);
    });
  }

  /**
   * Reads the page whenever the program, a filter, the offset or the retry count changes; a read still in flight
   * is dropped. Each read clears the tasks cache and collapses every row, except the one row a successful Create
   * task left expanded: it stays expanded and re-reads its tasks once the page lands. A failed read keeps nothing
   * on screen but the error, so Retry reads the same page again.
   */
  private initPageReads(): void {
    const query = computed(() => ({
      programId: this.programId(),
      search: this.search(),
      status: this.status(),
      termId: this.termId(),
      offset: this.offset(),
      reload: this.reloadCount(),
    }));

    toObservable(query)
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.loadFailed.set(false);
          this.tasksByApplication.set(new Map());
          this.expandedTaskMenteeIds.set(this.rereadTasksForId ? { [this.rereadTasksForId]: true } : {});
        }),
        switchMap(({ programId, search, status, termId, offset }) => {
          // A note saved while this read is in flight may be missing from its answer, so the read keeps it.
          const notesVersion = this.noteSave.currentVersion();
          // A note whose appending write landed before this read began is current in its answer, so the answer unlocks it.
          const landedSequence = this.noteSave.currentLandedSequence();
          return this.mentorshipAdminService
            .getProgramMentees(programId, {
              type: 'current',
              search: search || undefined,
              status: status ?? undefined,
              termId: termId ?? undefined,
              offset,
              limit: MENTORSHIP_ADMIN_MENTEES_PAGE_SIZE,
            })
            .pipe(
              map((page) => ({ page: { ...page, data: this.withNotesSavedSince(page.data, notesVersion) }, landedSequence })),
              catchError(() => of({ page: null, landedSequence }))
            );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ page, landedSequence }) => {
        this.loading.set(false);
        const rereadId = this.rereadTasksForId;
        this.rereadTasksForId = null;
        if (!page) {
          this.applications.set([]);
          this.total.set(0);
          this.loadFailed.set(true);
          return;
        }
        this.applications.set(page.data);
        this.total.set(page.total);
        this.noteSave.releaseReadSince(landedSequence);
        // A row re-expanded while this read was in flight has already started its own tasks read.
        if (!rereadId || this.tasksByApplication().has(rereadId)) return;
        if (this.expandedTaskMenteeIds()[rereadId] && page.data.some((row) => row.id === rereadId)) this.loadTasks(rereadId);
      });
  }

  /**
   * Writes each saved note into its row, so the table shows it without a read. The saves come from the service, so a
   * save started before a tab switch still lands in this tab; a failed save leaves the row as it was. A page read in
   * flight when a save lands keeps that note too (see `withNotesSavedSince`).
   */
  private initSavedNotes(): void {
    this.noteSave.saved$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ applicationId, note }) => {
      this.applications.update((applications) => applications.map((row) => (row.id === applicationId ? { ...row, note } : row)));
    });
  }

  /**
   * Reads the page again when a write appending to a note lands, so the note it locked is brought back and unlocked.
   * The tab that sent the write reloads anyway; this covers a tab that a tab switch rebuilt while the write was in
   * flight, whose rows may hold the note from before it. Both reloads in one tick give one read.
   */
  private initLandedNoteWrites(): void {
    this.noteSave.landed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reloadCount.update((count) => count + 1));
  }

  /** Lays the notes saved since a read started over its rows, so an answer older than a save cannot undo it. */
  private withNotesSavedSince(applications: MentorshipProgramApplicant[], notesVersion: number): MentorshipProgramApplicant[] {
    const saved = this.noteSave.notesSavedSince(notesVersion);
    if (!saved.size) return applications;
    return applications.map((row) => {
      const note = saved.get(row.id);
      return note === undefined ? row : { ...row, note };
    });
  }

  private toRow(person: MentorshipProgramApplicant) {
    const displayStatus = mentorshipApplicantDisplayStatus(person);
    const tasksState = this.tasksByApplication().get(person.id);
    return {
      ...person,
      initials: mentorshipPersonInitials(person.name),
      avatarStyleClass: mentorshipPersonAvatarClass(person.name),
      statusLabel: MENTORSHIP_APPLICANT_STATUS_LABELS[displayStatus],
      statusBadgeClass: MENTORSHIP_APPLICANT_STATUS_BADGE_CLASSES[displayStatus],
      createdLabel: formatIsoDateLabel(person.createdOn),
      updatedLabel: formatIsoDateLabel(person.updatedOn),
      // The column is headed "Other Active Applications", so declined and withdrawn ones drop out; see
      // MENTORSHIP_ACTIVE_APPLICATION_STATUSES for why ended mentorships stay.
      otherApplications: (person.otherApplications ?? [])
        .filter((application) => MENTORSHIP_ACTIVE_APPLICATION_STATUSES.includes(application.status))
        .map((application) => ({
          ...application,
          statusLabel: MENTORSHIP_APPLICANT_STATUS_LABELS[mentorshipApplicantDisplayStatus(application)],
          // The program's public page on the mentorship site. The BFF already drops other applications without a UUID program id.
          programUrl: buildMentorshipProgramsUrl(environment.urls.mentorship, application.programId),
        })),
      ...mentorshipNoteDisplay({}, person, MENTORSHIP_ADD_NOTE_LABEL),
      actions: this.rowActions(person),
      hasTasks: mentorshipApplicantHasTasks(person),
      tasksStatus: tasksState?.status ?? null,
      taskRows: mentorshipApplicantTaskRows(tasksState?.tasks ?? []),
    };
  }

  /**
   * The row's actions for its status. Contact Mentee is a `mailto:` link rather than a handled action, so it is
   * dropped when the mentee has no address that is safe to put in one.
   */
  private rowActions(person: MentorshipProgramApplicant): MentorshipRowAction[] {
    const contactValue: MentorshipCurrentMenteeAction = 'contact-mentee';
    const contactUrl = mentorshipContactMenteeUrl(person.email);
    return mentorshipRowActions(
      MENTORSHIP_CURRENT_MENTEE_ACTIONS_BY_STATUS[person.status],
      MENTORSHIP_CURRENT_MENTEE_ACTION_LABELS,
      MENTORSHIP_CURRENT_MENTEE_ACTION_ICONS
    ).flatMap((action) => {
      if (action.value !== contactValue) return [action];
      return contactUrl ? [{ ...action, url: contactUrl }] : [];
    });
  }
}
