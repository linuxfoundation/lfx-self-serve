// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { isBffValidationError } from '@app/shared/utils/http-error.utils';
import { AvatarComponent } from '@components/avatar/avatar.component';
import { ButtonComponent } from '@components/button/button.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { RouteLoadingComponent } from '@components/loading/route-loading.component';
import {
  getCountryByCode,
  MENTORSHIP_ADD_NOTE_LABEL,
  MENTORSHIP_ADMIN_DECISION_IN_FLIGHT_MESSAGE,
  MENTORSHIP_ADMIN_TASKS_LOAD_ERROR_MESSAGE,
  MENTORSHIP_APPLICANT_MINIMIZE_TASKS_LABEL,
  MENTORSHIP_APPLICANT_VIEW_TASKS_LABEL,
  MENTORSHIP_MENTEE_DETAILS_COUNTRY_EMPTY,
  MENTORSHIP_MENTEE_DETAILS_LOAD_ERROR_MESSAGE,
  MENTORSHIP_MENTEE_DETAILS_NO_ACCESS_MESSAGE,
  MENTORSHIP_MENTEE_DETAILS_NO_ACCESS_TITLE,
  MENTORSHIP_MENTEE_DETAILS_NOT_FOUND_MESSAGE,
  MENTORSHIP_MENTEE_DETAILS_NOT_FOUND_TITLE,
  MENTORSHIP_MENTEE_DETAILS_NOTE_EMPTY,
  MENTORSHIP_MENTEE_DETAILS_TASKS_EMPTY,
  MENTORSHIP_MENTOR_PROGRAMS_PATH,
  MENTORSHIP_NOTE_DIALOG_HEADER,
} from '@lfx-one/shared/constants';
import {
  Lens,
  MentorshipAdminTasksState,
  MentorshipApplicantTask,
  MentorshipMenteeDetails,
  MentorshipMenteeDetailsError,
  MentorshipMenteeDetailsSide,
} from '@lfx-one/shared/interfaces';
import {
  getMentorshipAdminBasePath,
  getMentorshipLensQueryParams,
  mentorshipApplicantTaskRows,
  mentorshipContactMenteeUrl,
  mentorshipPersonAvatarClass,
  mentorshipPersonInitials,
  toMentorshipMenteeDetailsRow,
} from '@lfx-one/shared/utils';
import { MentorshipPublicUrlPipe } from '@pipes/mentorship-public-url.pipe';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { MentorshipService } from '@services/mentorship.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, defer, filter, map, merge, Observable, of, Subject, switchMap, take, tap } from 'rxjs';

import { ApplicantTasksPanelComponent } from '../components/applicant-tasks-panel/applicant-tasks-panel.component';
import { MenteeNoteDialogComponent } from '../components/mentee-note-dialog/mentee-note-dialog.component';
import { AdminNoteSaveService } from '../services/admin-note-save.service';
import { MentorNoteSaveService } from '../services/mentor-note-save.service';
import { ReviewerNoteSave } from '../services/reviewer-note-save';
import { MenteeDetailsOtherApplicationsComponent } from './components/mentee-details-other-applications/mentee-details-other-applications.component';
import { MenteeDetailsProfileComponent } from './components/mentee-details-profile/mentee-details-profile.component';

/**
 * Mentee details (lfx-mentorship#559): what a program's admins and mentors may read about the mentee behind an application,
 * whatever the application's or the program's status. Opened from a mentee's name on the admin Current and Past Mentees
 * tabs and the mentor Applicants and Mentees tabs. The route's `data.side` says which program page it belongs to, and so
 * where Back goes (`?tab=` names the tab) and which service saves the reviewer note; the read is the same for both.
 * View Tasks reads the application's tasks on the first click and shows them in the panel the program pages use.
 */
@Component({
  selector: 'lfx-mentorship-mentee-details',
  imports: [
    ApplicantTasksPanelComponent,
    AvatarComponent,
    ButtonComponent,
    EmptyStateComponent,
    MenteeDetailsOtherApplicationsComponent,
    MenteeDetailsProfileComponent,
    MentorshipPublicUrlPipe,
    RouteLoadingComponent,
  ],
  templateUrl: './mentee-details.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenteeDetailsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly mentorshipService = inject(MentorshipService);
  private readonly mentorshipAdminService = inject(MentorshipAdminService);
  private readonly adminNoteSave = inject(AdminNoteSaveService);
  private readonly mentorNoteSave = inject(MentorNoteSaveService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly dialogService = inject(DialogService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly noAccessTitle = MENTORSHIP_MENTEE_DETAILS_NO_ACCESS_TITLE;
  protected readonly noAccessMessage = MENTORSHIP_MENTEE_DETAILS_NO_ACCESS_MESSAGE;
  protected readonly notFoundTitle = MENTORSHIP_MENTEE_DETAILS_NOT_FOUND_TITLE;
  protected readonly notFoundMessage = MENTORSHIP_MENTEE_DETAILS_NOT_FOUND_MESSAGE;
  protected readonly loadErrorMessage = MENTORSHIP_MENTEE_DETAILS_LOAD_ERROR_MESSAGE;
  protected readonly tasksLoadErrorMessage = MENTORSHIP_ADMIN_TASKS_LOAD_ERROR_MESSAGE;
  protected readonly tasksEmptyMessage = MENTORSHIP_MENTEE_DETAILS_TASKS_EMPTY;
  protected readonly viewTasksLabel = MENTORSHIP_APPLICANT_VIEW_TASKS_LABEL;
  protected readonly minimizeTasksLabel = MENTORSHIP_APPLICANT_MINIMIZE_TASKS_LABEL;
  protected readonly noteTitle = MENTORSHIP_NOTE_DIALOG_HEADER;
  protected readonly noteEmpty = MENTORSHIP_MENTEE_DETAILS_NOTE_EMPTY;
  protected readonly addNoteLabel = MENTORSHIP_ADD_NOTE_LABEL;
  protected readonly countryEmpty = MENTORSHIP_MENTEE_DETAILS_COUNTRY_EMPTY;

  private readonly side = this.route.snapshot.data['side'] as MentorshipMenteeDetailsSide;
  private readonly lens = this.route.snapshot.data['lens'] as Lens | undefined;
  private readonly noteSave: ReviewerNoteSave = this.side === 'mentor' ? this.mentorNoteSave : this.adminNoteSave;
  private readonly programsPath = this.side === 'mentor' ? MENTORSHIP_MENTOR_PROGRAMS_PATH : getMentorshipAdminBasePath(this.lens);

  private readonly programId = toSignal(this.route.paramMap.pipe(map((params) => params.get('programId') ?? '')), { initialValue: '' });
  private readonly applicationId = toSignal(this.route.paramMap.pipe(map((params) => params.get('applicationId') ?? '')), { initialValue: '' });
  private readonly tab = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('tab') ?? '')), { initialValue: '' });
  private readonly reloadCount = signal(0);
  /** Silent reads of the same application, which leave the page on screen while they run. */
  private readonly refreshes = new Subject<void>();
  /** A read is running; a new one would replace it. */
  private isReading = false;

  /** The program page the mentee was opened from, on the tab it was opened from. */
  protected readonly backPath = computed(() => `${this.programsPath}/${this.programId()}`);
  protected readonly backQueryParams = computed(
    (): Record<string, string> => ({
      ...getMentorshipLensQueryParams(this.lens, this.projectContextService.activeContext()?.slug),
      ...(this.tab() && { tab: this.tab() }),
    })
  );

  protected readonly isLoading = signal(true);
  protected readonly loadError = signal<MentorshipMenteeDetailsError | null>(null);
  protected readonly details = signal<MentorshipMenteeDetails | null>(null);

  protected readonly backLabel = computed(() => this.details()?.application.programName || 'Program');
  protected readonly initials = computed(() => mentorshipPersonInitials(this.details()?.name ?? ''));
  protected readonly avatarStyleClass = computed(() => `!h-16 !w-16 !rounded-full !text-xl ${mentorshipPersonAvatarClass(this.details()?.name ?? '')}`);
  protected readonly application = computed(() => {
    const details = this.details();
    return details && toMentorshipMenteeDetailsRow(details.application);
  });
  protected readonly emailUrl = computed(() => mentorshipContactMenteeUrl(this.details()?.email));
  /** The country name for the stored ISO code; a value outside the country list shows as stored. */
  protected readonly country = computed(() => {
    const code = this.details()?.country;
    return code ? getCountryByCode(code) : '';
  });

  /** Another application starts with its tasks unread and collapsed. */
  protected readonly tasksExpanded = linkedSignal({ source: this.applicationId, computation: () => false });
  protected readonly tasksState = linkedSignal<string, MentorshipAdminTasksState | null>({ source: this.applicationId, computation: () => null });
  protected readonly taskRows = computed(() => mentorshipApplicantTaskRows(this.tasksState()?.tasks ?? []));

  public constructor() {
    this.initDetails();
    this.initNoteUpdates();
  }

  /**
   * Writes a task saved from the panel into the list, then reads the details again: a prerequisite's new status can move the
   * application between Applied and Tasks Completed. A callback, so a save that lands after the panel collapsed still counts.
   * A list still being read is read again, since the running read may have started before the save.
   */
  protected readonly patchSavedTask = (applicationId: string, task: MentorshipApplicantTask): void => {
    if (this.destroyRef.destroyed || applicationId !== this.applicationId()) return;
    const state = this.tasksState();
    if (state?.status === 'loading') this.loadTasks();
    if (state?.status === 'loaded') {
      this.tasksState.set({ ...state, tasks: state.tasks.map((current) => (current.id === task.id ? task : current)) });
    }
    this.refreshDetails();
  };

  protected onRetry(): void {
    this.reloadCount.update((count) => count + 1);
  }

  /** Opens the note dialog; an unchanged note, or a dismissed dialog, saves nothing. Impersonation is refused by the BFF, whose message is toasted. */
  protected onEditNote(): void {
    const details = this.details();
    if (!details || this.noteSave.isSaving(details.application.id)) return;
    if (this.adminNoteSave.isLocked(details.application.id)) {
      this.messageService.add({ severity: 'info', summary: 'Please wait', detail: MENTORSHIP_ADMIN_DECISION_IN_FLIGHT_MESSAGE, life: 3000 });
      // The read that unlocks the note may have failed; without another one it would stay shut.
      if (!this.isReading) this.refreshDetails();
      return;
    }
    const dialogRef: DynamicDialogRef | null = this.dialogService.open(MenteeNoteDialogComponent, {
      header: MENTORSHIP_NOTE_DIALOG_HEADER,
      width: '34rem',
      style: { maxWidth: '90vw' },
      modal: true,
      closable: true,
      dismissableMask: true,
      data: { personName: details.name, note: details.note },
    });
    dialogRef?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((note: string | undefined) => {
      if (note === undefined || note === details.note) return;
      // Not tied to the page: a save, and its toast, finish even if the reviewer leaves first.
      this.noteSave.save(details.application.id, note).subscribe();
    });
  }

  /** Shows or hides the tasks. Only a first show, or one after a failed read, reads them. */
  protected onToggleTasks(): void {
    this.tasksExpanded.update((expanded) => !expanded);
    const status = this.tasksState()?.status;
    if (this.tasksExpanded() && (!status || status === 'failed')) this.loadTasks();
  }

  protected loadTasks(): void {
    const loading: MentorshipAdminTasksState = { status: 'loading', tasks: [] };
    this.tasksState.set(loading);
    // The admin route, for mentors too: upstream opens an application's tasks to everyone who reviews it.
    this.mentorshipAdminService
      .getApplicationTasks(this.applicationId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tasks) => this.settleTasks(loading, { status: 'loaded', tasks }),
        error: () => this.settleTasks(loading, { status: 'failed', tasks: [] }),
      });
  }

  /** Drops an answer whose read is no longer the latest, as when the page moved to another application. */
  private settleTasks(loading: MentorshipAdminTasksState, state: MentorshipAdminTasksState): void {
    if (this.tasksState() === loading) this.tasksState.set(state);
  }

  /**
   * The first read and every silent refresh share one `switchMap`, so only the latest read answers: an older one can neither
   * overwrite a newer one nor unlock a note it does not carry.
   */
  private initDetails(): void {
    const query = computed(() => ({ programId: this.programId(), applicationId: this.applicationId(), reload: this.reloadCount() }));
    const firstReads = toObservable(query).pipe(
      tap(() => {
        this.isLoading.set(true);
        this.loadError.set(null);
        this.details.set(null);
      })
    );
    merge(firstReads, this.refreshes.pipe(map(() => query())))
      .pipe(
        tap(() => (this.isReading = true)),
        switchMap(({ programId, applicationId }) =>
          this.readDetails(applicationId).pipe(
            // A URL that pairs the application with another program would send Back to the wrong program.
            map((details) =>
              details.application.programId === programId ? { details, error: null } : { details: null, error: 'not-found' as MentorshipMenteeDetailsError }
            ),
            catchError((error: unknown) => of({ details: null, error: this.errorKind(error) }))
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ details, error }) => {
        this.isReading = false;
        // A refresh that failed keeps what is on screen, but not once the reviewer lost access or the application is gone.
        // One that replaced an unfinished first read settles the page.
        if (error === 'failed' && this.details()) return;
        this.details.set(details);
        this.loadError.set(error);
        this.isLoading.set(false);
      });
  }

  /**
   * Shows each note saved for this application, whichever view started the save, and reads the details again once a write
   * that appends to the note (ending a mentorship) lands, which also unlocks the note.
   */
  private initNoteUpdates(): void {
    this.noteSave.saved$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ applicationId, note }) => {
      this.details.update((details) => (details?.application.id === applicationId ? { ...details, note } : details));
    });
    this.adminNoteSave.landed$
      .pipe(
        filter((applicationId) => applicationId === this.applicationId()),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.refreshDetails());
  }

  /** Reads the details again without the loading state; a failed read keeps what is on screen. */
  private refreshDetails(): void {
    this.refreshes.next();
  }

  /** One read, with a note saved while it was in flight laid over its answer, which may be older. */
  private readDetails(applicationId: string): Observable<MentorshipMenteeDetails> {
    return defer(() => {
      const version = this.noteSave.currentVersion();
      const landedSequence = this.adminNoteSave.currentLandedSequence();
      return this.mentorshipService.getMenteeDetails(applicationId).pipe(
        tap(() => this.adminNoteSave.releaseReadSince(landedSequence, applicationId)),
        map((details) => ({ ...details, note: this.noteSave.notesSavedSince(version).get(applicationId) ?? details.note }))
      );
    });
  }

  /** The BFF's own 400 means the id is not an application id at all, so it reads as not found; retrying cannot fix it. */
  private errorKind(error: unknown): MentorshipMenteeDetailsError {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    if (status === 403) return 'no-access';
    if (status === 404 || isBffValidationError(error)) return 'not-found';
    return 'failed';
  }
}
