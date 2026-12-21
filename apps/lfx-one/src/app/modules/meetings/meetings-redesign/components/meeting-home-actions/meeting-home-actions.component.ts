// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, Signal, signal, TemplateRef, viewChild } from '@angular/core';
import { MeetingDashboardView, MeetingHomeRow, MeetingOccurrence } from '@lfx-one/shared/interfaces';
import {
  getMeetingOwnResendQuestion,
  getMeetingSelfRemovalNotes,
  getMeetingSelfRemovalQuestion,
  getPastMeetingResourceId,
  resolveMeetingHomeRowOccurrence,
} from '@lfx-one/shared/utils';
import { MeetingMessageDialogData } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { canMessageMeetingGuests } from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { environment } from '@environments/environment';
import { MeetingOwnInviteResendService } from '@services/meeting-own-invite-resend.service';
import { MeetingSelfInviteService } from '@services/meeting-self-invite.service';
import { MeetingSelfRemovalService } from '@services/meeting-self-removal.service';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { finalize, take } from 'rxjs';

import { MeetingArtifactRestoreService } from '../../services/meeting-artifact-restore.service';
import { MeetingsHomeDeleteService } from '../../services/meetings-home-delete.service';
import { MeetingsHomeEditService } from '../../services/meetings-home-edit.service';
import { MeetingsHomeStore } from '../../services/meetings-home.store';
import { MeetingMessageDialogsService } from '../../services/meeting-message-dialogs.service';
import { MeetingDialogContextComponent } from '../meeting-dialog-context/meeting-dialog-context.component';

/**
 * The ⋯ menu of a meetings home row: Copy Meeting Link, Duplicate Meeting and Delete Meeting for organizers, and for upcoming meetings Edit Meeting, Resend Invite, Remove Myself or Add Myself and Cancel Occurrence.
 * @description On a list row, organizers also get Restore recording once the recording is deleted. Edit, Delete, Resend, Remove and Add follow the legacy meeting card's gates. Feedback is uikit toasts at the bottom centre.
 */
@Component({
  selector: 'lfx-meeting-home-actions',
  imports: [MeetingDialogContextComponent, UiButtonComponent, UiMenuComponent, UiMenuItemComponent, UiMenuSeparatorComponent, UiModalComponent],
  templateUrl: './meeting-home-actions.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
})
export class MeetingHomeActionsComponent {
  private readonly clipboard = inject(Clipboard);
  private readonly toast = inject(UiToastService);
  private readonly modal = inject(UiModalService);
  private readonly inviteResend = inject(MeetingOwnInviteResendService);
  private readonly selfRemoval = inject(MeetingSelfRemovalService);
  private readonly selfInvite = inject(MeetingSelfInviteService);
  private readonly meetingService = inject(MeetingService);
  private readonly userService = inject(UserService);
  private readonly editService = inject(MeetingsHomeEditService);
  private readonly deleteService = inject(MeetingsHomeDeleteService);
  private readonly store = inject(MeetingsHomeStore, { optional: true });
  private readonly messageDialogs = inject(MeetingMessageDialogsService);
  private readonly artifactRestore = inject(MeetingArtifactRestoreService);
  private readonly removeDialog = viewChild.required<TemplateRef<unknown>>('removeDialog');
  private readonly resendDialog = viewChild.required<TemplateRef<unknown>>('resendDialog');
  private dialogRef: DialogRef | null = null;

  public readonly row = input.required<MeetingHomeRow>();
  public readonly view = input.required<MeetingDashboardView>();
  /** The past row whose deleted recording Restore recording brings back; null hides the item. */
  public readonly restorableRecordingRow = input<MeetingHomeRow | null>(null);

  protected readonly removing = signal(false);
  protected readonly resending: Signal<boolean> = computed(() => this.inviteResend.isResendingOwn(this.row().meeting.id));
  protected readonly checkingEdit: Signal<boolean> = computed(() => this.editService.isChecking(this.row().meeting.id));
  protected readonly addingSelf: Signal<boolean> = computed(() => this.selfInvite.isPending(this.row().meeting.id));
  protected readonly restoringRecording: Signal<boolean> = computed(() => {
    const row = this.restorableRecordingRow();
    return !!row && this.artifactRestore.isRestoring('recording', row.key);
  });
  /** `organizer` is the meeting's FGA organizer relation; the edit route needs the project slug (legacy edit button). */
  protected readonly canEdit: Signal<boolean> = computed(
    () => this.view() === 'upcoming' && this.row().meeting.organizer === true && !!this.row().meeting.project_slug
  );
  /** Organizers on upcoming and past rows alike, as the legacy card. */
  protected readonly canDuplicate: Signal<boolean> = computed(() => this.row().meeting.organizer === true);
  /** Organizers on upcoming and past rows alike, as the legacy card; a past row deletes its parent meeting. */
  protected readonly canDelete: Signal<boolean> = computed(() => this.row().meeting.organizer === true);
  /** The row's date of a recurring upcoming meeting, also when the list left out its occurrence; null hides Cancel Occurrence. */
  protected readonly cancellableOccurrence: Signal<MeetingOccurrence | null> = computed(() =>
    this.canDelete() && this.view() === 'upcoming' ? resolveMeetingHomeRowOccurrence(this.row()) : null
  );
  /** Message Guests and Resend Invites: an organizer on an upcoming, not cancelled date (#6840). */
  protected readonly canMessage: Signal<boolean> = computed(() =>
    canMessageMeetingGuests(this.row().meeting, this.row().occurrence, this.view() === 'upcoming')
  );
  /** Registered to this upcoming meeting; an organizer only with a registration of their own (legacy `isRegisteredAttendee`). */
  protected readonly canRemove: Signal<boolean> = this.initCanRemove();
  /** A resend goes to the viewer's own registrant row, so one must exist (legacy `canResendInvite`). */
  protected readonly canResend: Signal<boolean> = computed(
    () => this.canRemove() && this.hasOwnRegistration() && this.store?.selfInviteOf(this.row().meeting.id) === undefined
  );
  protected readonly canRefreshInvitation: Signal<boolean> = computed(
    () => this.view() === 'upcoming' && this.userService.authenticated() && this.store?.selfInviteOf(this.row().meeting.id) !== undefined
  );
  /** The other half of Remove Myself, for whoever can manage the guests (legacy `canAddMyself`); the service checks the roster first. */
  protected readonly canAddSelf: Signal<boolean> = this.initCanAddSelf();
  protected readonly removalQuestion: Signal<string> = computed(() => getMeetingSelfRemovalQuestion(this.row().title));
  protected readonly resendQuestion: Signal<string> = computed(() => getMeetingOwnResendQuestion(this.row().title));
  protected readonly removalNotes: Signal<string[]> = computed(() =>
    getMeetingSelfRemovalNotes({ viaCommittee: this.row().meeting.invited_via_committee, organizer: this.row().meeting.organizer })
  );

  private readonly invited: Signal<boolean> = computed(
    () => !!this.row().meeting.invited && !this.meetingService.removedRegistrationMeetingIds().has(this.row().meeting.id)
  );
  private readonly hasOwnRegistration: Signal<boolean> = computed(() => {
    const registrantIds = this.row().meeting.my_registrant_ids;
    return registrantIds ? registrantIds.length > 0 : this.invited();
  });

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.dialogRef?.close());
  }

  protected copyLink(): void {
    const meeting = this.row().meeting;
    const id = this.view() === 'past' ? getPastMeetingResourceId(meeting) : meeting.id;
    let url: URL;
    try {
      url = new URL(`${environment.urls.home}/meetings/${id}`);
    } catch {
      this.showError('Copy Failed', 'Unable to build the meeting link. Please try again.');
      return;
    }
    // The past meeting page does not take the passcode, so a shared past link leaves it out.
    if (meeting.password && this.view() === 'upcoming') url.searchParams.set('password', meeting.password);

    if (!this.clipboard.copy(url.toString())) {
      this.showError('Copy Failed', 'Failed to copy link. Please try again.');
      return;
    }
    this.toast.show({ variant: 'dark', message: 'Meeting link copied to clipboard' });
  }

  protected editMeeting(): void {
    this.editService.edit(this.row());
  }

  /** A past row copies its past record, since the series it came from may be gone. */
  protected duplicateMeeting(): void {
    const meeting = this.row().meeting;
    const source = this.view() === 'past' ? { sourcePastMeetingUid: getPastMeetingResourceId(meeting) } : { meetingUid: meeting.id };
    this.editService.duplicate(source, meeting.project_uid);
  }

  protected restoreRecording(): void {
    const row = this.restorableRecordingRow();
    if (row?.meeting.organizer !== true) return;
    // The store outlives this menu, so the restore lands even if the row is gone when it finishes.
    const store = this.store;
    this.artifactRestore.restore(row.key, 'recording', () => store?.applyArtifactRestored(row.key, 'recording'));
  }

  protected deleteMeeting(): void {
    this.deleteService.delete(this.row());
  }

  protected cancelOccurrence(): void {
    const occurrence = this.cancellableOccurrence();
    if (occurrence) this.deleteService.cancelOccurrence(this.row(), occurrence);
  }

  protected messageGuests(): void {
    this.messageDialogs.openMessage(this.messageDialogData());
  }

  protected resendInvites(): void {
    this.messageDialogs.openResend(this.messageDialogData());
  }

  protected refreshInvitation(): void {
    if (this.canRefreshInvitation()) this.store?.retrySelfInvites();
  }

  /** Invites the viewer to every date, as the legacy card's Add Myself does; the row turns invited without waiting for the index. */
  protected addSelf(): void {
    if (this.addingSelf() || !this.canAddSelf()) return;
    const meetingId = this.row().meeting.id;
    this.selfInvite
      .add$(meetingId)
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          if (result.status === 'unavailable') {
            this.showError('Add Yourself', "We couldn't add you automatically. Open the meeting's Guests tab and use Add Guests to invite yourself.");
            return;
          }
          if (result.status === 'added') {
            this.store?.markSelfInvited(meetingId, result.registrant?.uid ? [result.registrant.uid] : []);
            this.toast.show({ variant: 'dark', message: 'Added to meeting' });
          } else {
            this.store?.markSelfInvited(
              meetingId,
              (result.registrants ?? []).map((registrant) => registrant.uid)
            );
            this.toast.show({ variant: 'dark', message: "You're already a guest of this meeting" });
          }
          // Picks up the new guest count once the index has it; the store keeps the row invited until then.
          this.userService.refreshUserMeetings();
        },
        error: (error: unknown) => this.showError('Error', this.selfInvite.describeFailure(error)),
      });
  }

  protected confirmResend(): void {
    // Nothing closes the dialog while the send runs, since closing would not stop it.
    this.dialogRef = this.modal.open(
      this.resendDialog(),
      { role: 'alertdialog', describedBy: true, autoFocus: '[data-autofocus] button' },
      { closePredicate: () => !this.resending() }
    );
  }

  protected resend(): void {
    // A second click can land before the button renders as loading.
    if (this.resending()) return;
    if (!this.canResend()) {
      this.dialogRef?.close();
      return;
    }
    const ref = this.dialogRef;
    this.inviteResend
      .resendOwn$(this.row().meeting.id, this.row().occurrenceId)
      .pipe(
        take(1),
        finalize(() => ref?.close())
      )
      .subscribe({
        next: () => this.toast.show({ variant: 'dark', message: 'Meeting invitation sent' }),
        error: (error: unknown) => this.showError('Error', this.inviteResend.describeOwnResendFailure(error)),
      });
  }

  protected confirmRemove(): void {
    // Nothing closes the dialog while the removal runs, since closing would not stop it.
    this.dialogRef = this.modal.open(
      this.removeDialog(),
      { role: 'alertdialog', describedBy: true, autoFocus: '[data-autofocus] button' },
      { closePredicate: () => !this.removing() }
    );
  }

  protected remove(): void {
    // A second click can land before the button renders as loading.
    if (this.removing()) return;
    const ref = this.dialogRef;
    const meetingId = this.row().meeting.id;
    // A self-invite made here may not be indexed yet, so its saved uid goes along, as the legacy card's does.
    const selfInvite = this.store?.selfInviteOf(meetingId);
    const savedUid = selfInvite?.at(-1);
    // A no-UID re-add must not delete only an older registration still present in the server's index.
    if (selfInvite?.length === 0 && !this.row().meeting.my_registrant_ids?.length) {
      this.showInvitationSyncing();
      this.userService.refreshUserMeetings();
      ref?.close();
      return;
    }
    this.removing.set(true);
    (savedUid ? this.selfRemoval.remove$(meetingId, 'meetings-home', savedUid) : this.selfRemoval.remove$(meetingId, 'meetings-home'))
      .pipe(
        take(1),
        finalize(() => {
          this.removing.set(false);
          ref?.close();
        })
      )
      .subscribe({
        next: (result) => {
          this.store?.forgetSelfInvite(meetingId, result.removed_registrant_ids);
          if (result.remaining_registrant_ids.length > 0) {
            // The home list has no per-meeting refetch, so reload the feed to show what is left.
            this.userService.refreshUserMeetings();
            this.showError('Removal incomplete', 'Some of your registrations could not be removed. You are still invited to this meeting. Please try again.');
            return;
          }
          this.toast.show({ variant: 'dark', message: 'Removed from meeting' });
        },
        error: (error: unknown) => {
          // An add that returned no uid can only be removed once it is indexed (legacy card's "Invitation syncing").
          if (selfInvite?.length === 0 && error instanceof HttpErrorResponse && error.status === 404) {
            this.showInvitationSyncing();
            return;
          }
          this.showError('Error', this.selfRemoval.describeFailure(error));
        },
      });
  }

  private initCanRemove(): Signal<boolean> {
    return computed(
      () => this.view() === 'upcoming' && this.userService.authenticated() && this.invited() && (!this.row().meeting.organizer || this.hasOwnRegistration())
    );
  }

  private initCanAddSelf(): Signal<boolean> {
    return computed(
      () => this.view() === 'upcoming' && this.userService.authenticated() && this.row().meeting.organizer === true && !this.canRemove() && !this.removing()
    );
  }

  private showInvitationSyncing(): void {
    this.toast.show({
      position: 'bottom-center',
      message: 'Invitation syncing',
      description: 'Your invitation is saved but is still syncing. Try Remove Myself again shortly.',
    });
  }

  private showError(message: string, description: string): void {
    this.toast.show({ variant: 'error', position: 'bottom-center', message, description });
  }

  private messageDialogData(): MeetingMessageDialogData {
    const row = this.row();
    return { meeting: row.meeting, occurrence: row.occurrence, row, origin: 'page', selectedRegistrantUids: [] };
  }
}
