// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, NgClass } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { serverAuthoredMessage } from '@app/shared/utils/http-error.utils';
import { AvatarComponent } from '@components/avatar/avatar.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { RouteLoadingComponent } from '@components/loading/route-loading.component';
import { TableComponent } from '@components/table/table.component';
import { environment } from '@environments/environment';
import {
  MENTORSHIP_MENTEE_APPLICANT_BANNER_BODY,
  MENTORSHIP_MENTEE_APPLICANT_BANNER_LIMIT_SUFFIX,
  MENTORSHIP_MENTEE_APPLICANT_BANNER_TITLE_SUFFIX_PLURAL,
  MENTORSHIP_MENTEE_APPLICANT_BANNER_TITLE_SUFFIX_SINGULAR,
  MENTORSHIP_MENTEE_APPLICATION_LIMIT,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_LABEL,
  MENTORSHIP_MENTEE_CONTACT_DIALOG_HEADER,
  MENTORSHIP_MENTEE_CONTACT_DIALOG_WIDTH,
  MENTORSHIP_MENTEE_CONTACT_LABEL,
  MENTORSHIP_MENTEE_EMPTY_SUBTITLE,
  MENTORSHIP_MENTEE_EMPTY_TITLE,
  MENTORSHIP_MENTEE_FIND_PROGRAM_LABEL,
  MENTORSHIP_MENTEE_OVERVIEW_LOAD_ERROR,
  MENTORSHIP_MENTEE_PAST_APPLICATIONS_TITLE,
  MENTORSHIP_MENTEE_TASKS_URL,
  MENTORSHIP_MENTEE_VIEW_TASKS_LABEL,
  MENTORSHIP_MENTEE_WITHDRAW_LABEL,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeApplicationView, MentorshipMenteeContactDialogData, MentorshipMenteeOverview } from '@lfx-one/shared/interfaces';
import { buildMentorshipMenteeOverview, buildMentorshipProgramsUrl } from '@lfx-one/shared/utils';
import { MenteeApplicationWithdrawService } from '@modules/mentorship/services/mentee-application-withdraw.service';
import { MenteeCompletionLetterService } from '@modules/mentorship/services/mentee-completion-letter.service';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService } from 'primeng/dynamicdialog';
import { catchError, map, of, switchMap, tap } from 'rxjs';

import { ProgramLinkComponent } from '../../components/program-link/program-link.component';
import { MenteeContactDialogComponent } from '../mentee-contact-dialog/mentee-contact-dialog.component';

/**
 * Overview child of the mentee shell. With no applications it shows the empty state and a
 * link to browse programs; otherwise a banner counting the pending applications, one card
 * per pending, accepted or graduated application, and a Past Applications table for the rest.
 * A pending card's Withdraw confirms first; a successful withdraw re-reads the applications.
 * A graduated card emails the mentee their completion letter again, once per page visit.
 * An accepted or graduated card opens a dialog to message the program's mentors or Program Admin.
 */
@Component({
  selector: 'lfx-mentorship-mentee-overview',
  imports: [AvatarComponent, EmptyStateComponent, RouteLoadingComponent, NgClass, TableComponent, DatePipe, ConfirmDialogModule, ProgramLinkComponent],
  providers: [ConfirmationService, MenteeApplicationWithdrawService, MenteeCompletionLetterService],
  templateUrl: './mentee-overview.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenteeOverviewComponent {
  private readonly menteeService = inject(MentorshipMenteeService);
  private readonly withdrawService = inject(MenteeApplicationWithdrawService);
  private readonly completionLetterService = inject(MenteeCompletionLetterService);
  private readonly router = inject(Router);
  private readonly dialogService = inject(DialogService);

  protected readonly emptyTitle = MENTORSHIP_MENTEE_EMPTY_TITLE;
  protected readonly emptySubtitle = MENTORSHIP_MENTEE_EMPTY_SUBTITLE;
  protected readonly findProgramLabel = MENTORSHIP_MENTEE_FIND_PROGRAM_LABEL;
  protected readonly findProgramUrl = buildMentorshipProgramsUrl(environment.urls.mentorship);
  protected readonly viewTasksLabel = MENTORSHIP_MENTEE_VIEW_TASKS_LABEL;
  protected readonly withdrawLabel = MENTORSHIP_MENTEE_WITHDRAW_LABEL;
  protected readonly completionLetterLabel = MENTORSHIP_MENTEE_COMPLETION_LETTER_LABEL;
  protected readonly contactLabel = MENTORSHIP_MENTEE_CONTACT_LABEL;
  protected readonly pastApplicationsTitle = MENTORSHIP_MENTEE_PAST_APPLICATIONS_TITLE;

  protected readonly hasLoaded = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly withdrawingId = this.withdrawService.withdrawingId;
  protected readonly sendingLetterId = this.completionLetterService.sendingId;
  protected readonly sentLetterIds = this.completionLetterService.sentIds;
  /** Applications with a contact message still on its way; their Contact button stays disabled so it is not sent twice. */
  protected readonly contactSendingIds = this.menteeService.contactSendingIds;

  protected readonly overview: Signal<MentorshipMenteeOverview | null> = this.initOverview();

  protected readonly pendingCount = computed(() => this.overview()?.pendingCount ?? 0);

  /** "N application(s) under review" — switches between singular and plural. */
  protected readonly bannerTitleSuffix = computed(() =>
    this.pendingCount() === 1 ? MENTORSHIP_MENTEE_APPLICANT_BANNER_TITLE_SUFFIX_SINGULAR : MENTORSHIP_MENTEE_APPLICANT_BANNER_TITLE_SUFFIX_PLURAL
  );

  /** Appends the application-limit sentence once the mentee holds the maximum number of pending applications. */
  protected readonly bannerBody = computed(() =>
    this.pendingCount() >= MENTORSHIP_MENTEE_APPLICATION_LIMIT
      ? MENTORSHIP_MENTEE_APPLICANT_BANNER_BODY + MENTORSHIP_MENTEE_APPLICANT_BANNER_LIMIT_SUFFIX
      : MENTORSHIP_MENTEE_APPLICANT_BANNER_BODY
  );

  protected onViewTasks(): void {
    void this.router.navigate([MENTORSHIP_MENTEE_TASKS_URL]);
  }

  protected onWithdraw(applicationId: string): void {
    this.withdrawService.confirmWithdraw(applicationId);
  }

  protected onSendCompletionLetter(applicationId: string): void {
    this.completionLetterService.send(applicationId);
  }

  protected onContact(app: MentorshipMenteeApplicationView): void {
    if (this.contactSendingIds().has(app.id)) return;
    const data: MentorshipMenteeContactDialogData = { applicationId: app.id, programName: app.programName };
    // The dialog sends and toasts its own outcome, so nothing is read from its close. A second click while it is open opens nothing.
    this.dialogService.open(MenteeContactDialogComponent, {
      header: MENTORSHIP_MENTEE_CONTACT_DIALOG_HEADER,
      width: MENTORSHIP_MENTEE_CONTACT_DIALOG_WIDTH,
      style: { maxWidth: '90vw' },
      modal: true,
      closable: true,
      dismissableMask: true,
      data,
    });
  }

  protected retry(): void {
    this.menteeService.clearMenteeCaches();
  }

  private initOverview(): Signal<MentorshipMenteeOverview | null> {
    return toSignal(
      toObservable(this.menteeService.menteeApplicationsRevision).pipe(
        tap(() => {
          this.hasLoaded.set(false);
          this.loadError.set(null);
        }),
        switchMap(() =>
          this.menteeService.getMenteeApplications().pipe(
            map((response) => buildMentorshipMenteeOverview(response.data)),
            tap(() => this.hasLoaded.set(true)),
            catchError((error: HttpErrorResponse) => {
              this.hasLoaded.set(true);
              this.loadError.set(serverAuthoredMessage(error, MENTORSHIP_MENTEE_OVERVIEW_LOAD_ERROR));
              return of(null);
            })
          )
        )
      ),
      { initialValue: null }
    );
  }
}
