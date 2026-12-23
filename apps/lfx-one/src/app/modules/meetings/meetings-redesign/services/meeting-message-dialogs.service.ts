// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { hasModifierKey } from '@angular/cdk/keycodes';
import { inject, Injectable } from '@angular/core';
import { MeetingMessageDialogData } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { filter, merge, Observable, take, takeUntil } from 'rxjs';

import { MeetingMessageDialogComponent } from '../components/meeting-message-dialog/meeting-message-dialog.component';
import { MeetingResendInvitesDialogComponent } from '../components/meeting-resend-invites-dialog/meeting-resend-invites-dialog.component';

/**
 * Opens the organizer's Message Guests and Resend Invites dialogs (#6840), one at a time, over the page or the meeting details drawer.
 * @description Escape and the backdrop go through each dialog's `requestClose()`: the message dialog asks before an unsaved draft is
 * dismissed, and both refuse to close while sending.
 */
@Injectable({ providedIn: 'root' })
export class MeetingMessageDialogsService {
  private readonly modal = inject(UiModalService);
  /** One dialog at a time: a second open while one shows is ignored. */
  private opened = false;

  public openMessage(data: MeetingMessageDialogData): void {
    if (this.opened) return;
    const ref = this.modal.open<unknown, MeetingMessageDialogData, MeetingMessageDialogComponent>(MeetingMessageDialogComponent, {
      data,
      closeOnEscape: false,
      closeOnBackdropClick: false,
    });
    this.track(ref, () => ref.componentInstance?.requestClose());
  }

  public openResend(data: MeetingMessageDialogData): void {
    if (this.opened) return;
    const ref = this.modal.open<unknown, MeetingMessageDialogData, MeetingResendInvitesDialogComponent>(MeetingResendInvitesDialogComponent, {
      data,
      autoFocus: '[data-autofocus] button',
      describedBy: true,
      closeOnEscape: false,
      closeOnBackdropClick: false,
    });
    this.track(ref, () => ref.componentInstance?.requestClose());
  }

  /** Routes Escape and backdrop clicks to the dialog's own close request, and frees the slot once it closes. */
  private track<C>(ref: DialogRef<unknown, C>, requestClose: () => void): void {
    this.opened = true;
    const escape: Observable<KeyboardEvent> = ref.keydownEvents.pipe(
      // An Escape that cancels an IME composition, or that an open menu or popover already handled, is not for the dialog. The rich
      // editor marks every Escape handled (it selects the parent node), so one typed there still closes.
      filter(
        (event) =>
          event.key === 'Escape' &&
          (!event.defaultPrevented || isRichEditorTarget(event.target)) &&
          !hasModifierKey(event) &&
          !event.isComposing &&
          event.keyCode !== 229
      )
    );
    merge(escape, ref.backdropClick)
      .pipe(takeUntil(ref.closed))
      .subscribe((event) => {
        event.preventDefault();
        requestClose();
      });
    ref.closed.pipe(take(1)).subscribe(() => (this.opened = false));
  }
}

function isRichEditorTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('.ProseMirror');
}
