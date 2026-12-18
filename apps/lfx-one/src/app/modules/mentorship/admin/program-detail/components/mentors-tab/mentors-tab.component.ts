// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { serverAuthoredMessage } from '@app/shared/utils/http-error.utils';
import { AvatarComponent } from '@components/avatar/avatar.component';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { TableComponent } from '@components/table/table.component';
import { ToggleComponent } from '@components/toggle/toggle.component';
import {
  MENTORSHIP_ACCEPT_MENTOR_REQUESTS_INFO_LABEL,
  MENTORSHIP_ACCEPT_MENTOR_REQUESTS_LABEL,
  MENTORSHIP_ACCEPT_MENTOR_REQUESTS_TOOLTIP,
  MENTORSHIP_ADMIN_DECISION_FAILED_MESSAGE,
  MENTORSHIP_ADMIN_DECISION_IN_FLIGHT_MESSAGE,
  MENTORSHIP_ADMIN_MANAGEMENT_PAGE_SIZE,
  MENTORSHIP_ADMIN_MENTEES_SEARCH_DEBOUNCE_MS,
  MENTORSHIP_ADMIN_MENTOR_ACCOUNT_PENDING_LABEL,
  MENTORSHIP_ADMIN_MENTOR_ACTION_APPEARANCE,
  MENTORSHIP_ADMIN_MENTOR_ACTION_CONFIRM_MESSAGES,
  MENTORSHIP_ADMIN_MENTOR_ACTION_SUCCESS_MESSAGES,
  MENTORSHIP_ADMIN_MENTOR_ACTIONS_BY_STATUS,
  MENTORSHIP_ADMIN_MENTOR_CHANGED_MESSAGE,
  MENTORSHIP_ADMIN_MENTOR_INVITE_BUTTON_LABEL,
  MENTORSHIP_ADMIN_MENTOR_INVITE_DIALOG_HEADER,
  MENTORSHIP_ADMIN_MENTOR_INVITE_FAILED_MESSAGE,
  MENTORSHIP_ADMIN_MENTOR_INVITED_BY_EMAIL_MESSAGE,
  MENTORSHIP_ADMIN_MENTOR_STATUS_BADGE_CLASSES,
  MENTORSHIP_ADMIN_MENTOR_STATUS_LABELS,
  MENTORSHIP_ADMIN_MENTOR_STATUSES,
  MENTORSHIP_ADMIN_MENTORS_LOAD_ERROR_MESSAGE,
  MENTORSHIP_ALL_STATUSES_OPTION_LABEL,
  MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE,
  MENTORSHIP_MENTOR_REQUESTS_CLOSED_NOTE,
} from '@lfx-one/shared/constants';
import {
  FilterOption,
  MentorshipAdminMentorAction,
  MentorshipAdminMentorInviteRequest,
  MentorshipAdminMentorReinviteAction,
  MentorshipAdminMentorStatus,
  MentorshipAdminMentorStatusAction,
  MentorshipInviteMentorDialogData,
  MentorshipProgramMentor,
} from '@lfx-one/shared/interfaces';
import { formatIsoDateLabel, mentorshipMentorInviteErrorMessage, mentorshipPersonAvatarClass, mentorshipPersonInitials } from '@lfx-one/shared/utils';
import { MentorshipPublicUrlPipe } from '@pipes/mentorship-public-url.pipe';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService } from 'primeng/dynamicdialog';
import { catchError, debounceTime, distinctUntilChanged, map, Observable, of, switchMap, take, tap } from 'rxjs';

import { InfoTipComponent } from '../../../../components/info-tip/info-tip.component';
import { InviteMentorDialogComponent } from '../invite-mentor-dialog/invite-mentor-dialog.component';

/**
 * Mentors tab — the program's mentors and their invitation status, one server page at a time. The toolbar pairs a
 * search and status filter (both go upstream), the program's "Accept mentor requests" switch (the page saves it), and an
 * Invite mentor button, which opens the Invite a mentor dialog:
 * pick an LF user found by name, LF username or full email, or invite a full email no LF account uses by email. Rows expose
 * Approve / Decline / Revoke invite / Remove / Invite again, gated by the mentor's status; each confirms, writes through
 * the BFF, then reloads the page and has the parent refresh the tab counts. Invite again re-sends the invite, which sets
 * the same row back to Invited and emails the mentor.
 */
@Component({
  selector: 'lfx-mentorship-mentors-tab',
  imports: [
    ReactiveFormsModule,
    ConfirmDialogModule,
    AvatarComponent,
    ButtonComponent,
    InputTextComponent,
    SelectComponent,
    TableComponent,
    ToggleComponent,
    InfoTipComponent,
    MentorshipPublicUrlPipe,
  ],
  providers: [ConfirmationService],
  templateUrl: './mentors-tab.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MentorsTabComponent {
  private readonly mentorshipAdminService = inject(MentorshipAdminService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly dialogService = inject(DialogService);

  public readonly programId = input.required<string>();
  /**
   * True when the program is upstream `published`. Upstream only serves public mentee and mentor pages through a
   * published program, so names link only then.
   */
  public readonly programPublished = input(false);
  /**
   * Has the parent program page read its tab counts again. A callback rather than an output, as on Current Mentees:
   * a write that lands after a tab switch destroyed this tab must still refresh the parent's counts.
   */
  public readonly countsRefresh = input<() => void>(() => undefined);
  /** The program's "Accept mentor requests" setting, as the page holds it. */
  public readonly acceptMentorRequests = input(false);
  /** Whether upstream says mentors can ask to join now; `undefined` while a save is in flight. */
  public readonly mentorRequestsOpen = input<boolean | undefined>(undefined);
  /** True while the setting is saving; the switch is disabled until it lands. */
  public readonly mentorRequestsBusy = input(false);
  /** Emitted with the new value when the admin flips the switch; the page writes it. */
  public readonly mentorRequestsChange = output<boolean>();

  protected readonly pageSize = MENTORSHIP_ADMIN_MANAGEMENT_PAGE_SIZE;
  protected readonly loadErrorMessage = MENTORSHIP_ADMIN_MENTORS_LOAD_ERROR_MESSAGE;
  protected readonly inviteLabel = MENTORSHIP_ADMIN_MENTOR_INVITE_BUTTON_LABEL;
  protected readonly accountPendingLabel = MENTORSHIP_ADMIN_MENTOR_ACCOUNT_PENDING_LABEL;
  protected readonly mentorRequestsLabel = MENTORSHIP_ACCEPT_MENTOR_REQUESTS_LABEL;
  protected readonly mentorRequestsInfoLabel = MENTORSHIP_ACCEPT_MENTOR_REQUESTS_INFO_LABEL;
  /**
   * The switch's info tooltip. While the setting is on and upstream says requests are closed (`false`, not unknown, so a
   * save in flight does not show it), it also says why mentors can't ask to join right now.
   */
  protected readonly mentorRequestsTooltip = computed(() =>
    this.acceptMentorRequests() && this.mentorRequestsOpen() === false
      ? `${MENTORSHIP_ACCEPT_MENTOR_REQUESTS_TOOLTIP} ${MENTORSHIP_MENTOR_REQUESTS_CLOSED_NOTE}`
      : MENTORSHIP_ACCEPT_MENTOR_REQUESTS_TOOLTIP
  );

  protected readonly statusOptions: FilterOption<MentorshipAdminMentorStatus | null>[] = [
    { label: MENTORSHIP_ALL_STATUSES_OPTION_LABEL, value: null },
    ...MENTORSHIP_ADMIN_MENTOR_STATUSES.map((status) => ({ label: MENTORSHIP_ADMIN_MENTOR_STATUS_LABELS[status], value: status })),
  ];

  protected readonly form = new FormGroup({
    search: new FormControl('', { nonNullable: true }),
    status: new FormControl<MentorshipAdminMentorStatus | null>(null),
  });

  /** Offset of the page shown; the table's paginator reads it and a page change writes it. */
  protected readonly offset = signal(0);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  private readonly mentors = signal<MentorshipProgramMentor[]>([]);

  private readonly search = signal('');
  private readonly status = signal<MentorshipAdminMentorStatus | null>(null);
  private readonly reloadCount = signal(0);
  private readonly writeInFlight = signal(false);
  /** Set when the tab is destroyed, so a write that lands afterwards does not reload the gone table. */
  private destroyed = false;

  protected readonly rows = this.initRows();

  public constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    this.initFilters();
    this.initPageReads();
  }

  protected onLazyLoad(event: { first?: number | null }): void {
    this.offset.set(event.first ?? 0);
  }

  protected onRetry(): void {
    this.reloadCount.update((count) => count + 1);
  }

  /**
   * Opens the Invite a mentor dialog, which searches, picks and sends the invite itself. When the Mentors list changed,
   * it calls back so the page reloads and the parent refreshes the counts, even if the dialog was dismissed mid-send
   * (and, as for row actions, after a tab switch destroyed this tab, when only the counts refresh).
   */
  protected onOpenInvite(): void {
    const data: MentorshipInviteMentorDialogData = {
      programId: this.programId(),
      onListChanged: () => {
        this.countsRefresh()();
        this.reloadPage();
      },
    };
    // `open()` returns null while a dialog of the same component is still open, as a quick second click can do.
    this.dialogService.open(InviteMentorDialogComponent, {
      header: MENTORSHIP_ADMIN_MENTOR_INVITE_DIALOG_HEADER,
      width: '36rem',
      style: { maxWidth: '90vw' },
      modal: true,
      closable: true,
      dismissableMask: true,
      data,
    });
  }

  /** Always confirms; the write runs only on accept. */
  protected onMentorAction(mentor: MentorshipProgramMentor, action: MentorshipAdminMentorAction): void {
    this.confirmationService.confirm({
      header: action.label,
      message: MENTORSHIP_ADMIN_MENTOR_ACTION_CONFIRM_MESSAGES[action.key],
      icon: 'fa-light fa-triangle-exclamation',
      acceptLabel: action.label,
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: action.key === 'remove' ? 'p-button-sm p-button-danger' : 'p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => {
        if (action.key === 'reinvite') {
          this.reinviteMentor(mentor, action);
        } else {
          this.writeMentorStatus(mentor.id, action);
        }
      },
    });
  }

  private initRows() {
    return computed(() => this.mentors().map((person) => this.toRow(person)));
  }

  /** Search waits for typing to pause; the status applies at once. Every change goes back to the first page. */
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
  }

  /**
   * Reads the page whenever the program, a filter, the offset or the retry count changes; a read still in flight is
   * dropped. A failed read keeps nothing on screen but the error, so Retry reads the same page again.
   */
  private initPageReads(): void {
    const query = computed(() => ({
      programId: this.programId(),
      search: this.search(),
      status: this.status(),
      offset: this.offset(),
      reload: this.reloadCount(),
    }));

    toObservable(query)
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.loadFailed.set(false);
        }),
        switchMap(({ programId, search, status, offset }) =>
          this.mentorshipAdminService
            .getProgramMentors(programId, {
              search: search || undefined,
              status: status ?? undefined,
              offset,
              limit: MENTORSHIP_ADMIN_MANAGEMENT_PAGE_SIZE,
            })
            .pipe(
              map((page) => ({ page })),
              catchError(() => of({ page: null }))
            )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ page }) => {
        this.loading.set(false);
        if (!page) {
          this.mentors.set([]);
          this.total.set(0);
          this.loadFailed.set(true);
          return;
        }
        this.mentors.set(page.data);
        this.total.set(page.total);
      });
  }

  private toRow(person: MentorshipProgramMentor) {
    return {
      ...person,
      initials: mentorshipPersonInitials(person.name),
      avatarStyleClass: mentorshipPersonAvatarClass(person.name),
      statusLabel: MENTORSHIP_ADMIN_MENTOR_STATUS_LABELS[person.status],
      statusBadgeClass: MENTORSHIP_ADMIN_MENTOR_STATUS_BADGE_CLASSES[person.status],
      invitationLabel: person.invitedOn ? formatIsoDateLabel(person.invitedOn) : '—',
      profileCreatedLabel: person.profileCreated ? 'Yes' : 'No',
      // Any mentor with a profile on a published program links, whatever the status.
      hasPublicPage: this.programPublished() && !!person.profileCreated,
      profileCreatedClass: person.profileCreated ? 'text-emerald-600' : 'text-red-600',
      actions: MENTORSHIP_ADMIN_MENTOR_ACTIONS_BY_STATUS[person.status]
        .filter((action) => action.key !== 'reinvite' || this.canReinvite(person))
        .map((action) => ({
          ...action,
          ...MENTORSHIP_ADMIN_MENTOR_ACTION_APPEARANCE[action.key],
        })),
    };
  }

  /**
   * Sends one status change and is never cancelled by the tab going away (no `takeUntilDestroyed`): aborting it would
   * leave the change unknown and untoasted. A write that lands after the tab is gone still toasts and refreshes the
   * parent's counts, but skips the table reload.
   */
  private writeMentorStatus(memberId: string, action: MentorshipAdminMentorStatusAction): void {
    this.runWrite(
      () => this.mentorshipAdminService.updateProgramMentor(this.programId(), memberId, { status: action.status }),
      MENTORSHIP_ADMIN_MENTOR_ACTION_SUCCESS_MESSAGES[action.key],
      (err) => this.onWriteError(err, MENTORSHIP_ADMIN_DECISION_FAILED_MESSAGE)
    );
  }

  /**
   * Invites a declined or withdrawn mentor again through the invite endpoint: by LFID, or by email for an email
   * invitation. Upstream reuses the mentor's row, sets it back to invited and emails the invitation. The success toast
   * matches the Invite a mentor dialog's, so an email invitation says the invitee still needs an LF account.
   */
  private reinviteMentor(mentor: MentorshipProgramMentor, action: MentorshipAdminMentorReinviteAction): void {
    const invitee = this.reinviteRequest(mentor);
    if (!invitee) return;
    this.runWrite(
      () => this.mentorshipAdminService.inviteProgramMentor(this.programId(), invitee),
      invitee.email ? MENTORSHIP_ADMIN_MENTOR_INVITED_BY_EMAIL_MESSAGE : MENTORSHIP_ADMIN_MENTOR_ACTION_SUCCESS_MESSAGES[action.key],
      (err) => this.onReinviteError(err)
    );
  }

  /** Runs one write at a time, never cancelled by the tab going away, as `writeMentorStatus` describes. */
  private runWrite(write: () => Observable<void>, successMessage: string, onError: (err: unknown) => void): void {
    if (this.writeInFlight()) {
      this.showToast('info', 'Please wait', MENTORSHIP_ADMIN_DECISION_IN_FLIGHT_MESSAGE, 3000);
      return;
    }
    this.writeInFlight.set(true);
    write()
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.writeInFlight.set(false);
          this.showToast('success', 'Success', successMessage, 3000);
          this.countsRefresh()();
          this.reloadPage();
        },
        error: (err: unknown) => {
          this.writeInFlight.set(false);
          onError(err);
        },
      });
  }

  /** Upstream invites only to a published program, and needs the mentor's LFID, or the address of an email invitation. */
  private canReinvite(mentor: MentorshipProgramMentor): boolean {
    return this.programPublished() && !!this.reinviteRequest(mentor);
  }

  /** Sends the LFID, never an account's email: users edit their own email, so it may now name someone else. */
  private reinviteRequest(mentor: MentorshipProgramMentor): MentorshipAdminMentorInviteRequest | null {
    if (mentor.accountPending) return mentor.email ? { email: mentor.email } : null;
    return mentor.lfid ? { lfid: mentor.lfid } : null;
  }

  /** A 409 means the mentor moved on, so the page reloads; an impersonation 403 shows the server's text. */
  private onWriteError(err: unknown, fallback: string): void {
    const status = err instanceof HttpErrorResponse ? err.status : 0;
    if (status === 409) {
      this.reloadPage();
      this.showToast('error', 'Error', MENTORSHIP_ADMIN_MENTOR_CHANGED_MESSAGE, 5000);
      return;
    }
    if (status === 403 && (err as HttpErrorResponse).error?.code === MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE) {
      this.showToast('error', 'Error', serverAuthoredMessage(err, fallback), 5000);
      return;
    }
    this.showToast('error', 'Error', fallback, 5000);
  }

  /**
   * A 400, 422 or 503 shows the Invite a mentor dialog's message (`mentorshipMentorInviteErrorMessage`). A 409 (the
   * mentor asked to join or was approved meanwhile) and the rest go as for a status change.
   */
  private onReinviteError(err: unknown): void {
    const status = err instanceof HttpErrorResponse ? err.status : 0;
    const message = mentorshipMentorInviteErrorMessage(status, serverAuthoredMessage(err, ''));
    if (message) {
      this.showToast('error', 'Error', message, 5000);
      return;
    }
    this.onWriteError(err, MENTORSHIP_ADMIN_MENTOR_INVITE_FAILED_MESSAGE);
  }

  private reloadPage(): void {
    if (!this.destroyed) this.reloadCount.update((count) => count + 1);
  }

  private showToast(severity: 'success' | 'error' | 'info', summary: string, detail: string, life: number): void {
    this.messageService.add({ severity, summary, detail, life });
  }
}
