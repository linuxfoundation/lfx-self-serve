// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { MeetingDeleteDialogData, MeetingDeleteDialogResult, MeetingDialogOrigin, MeetingHomeRow, MeetingOccurrence } from '@lfx-one/shared/interfaces';
import { getMeetingSeriesUid } from '@lfx-one/shared/utils';
import { UserService } from '@services/user.service';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { map, Observable, take } from 'rxjs';

import { MeetingDeleteModalComponent } from '../components/meeting-delete-modal/meeting-delete-modal.component';
import { MeetingsHomeStore } from './meetings-home.store';

/**
 * Delete Meeting and Cancel Occurrence on the meetings home page; the menu item picks the dialog.
 * @description Delete removes the whole series of a recurring meeting, also from a past row. Cancel Occurrence on a series asks
 * for the scope: this date, this and following dates, or all dates; the last is the same delete as Delete Meeting. The confirmation runs the request,
 * then the rows go from the list at once and the feeds reload. Provided by the page, next to the store it updates;
 * the standalone meeting page has no list, so there only the feeds reload.
 */
@Injectable()
export class MeetingsHomeDeleteService {
  private readonly store = inject(MeetingsHomeStore, { optional: true });
  private readonly userService = inject(UserService);
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly openDialogs = new Set<() => void>();

  public constructor() {
    // A dialog still running its request stays open (its close predicate) and reports when done.
    this.destroyRef.onDestroy(() => this.openDialogs.forEach((close) => close()));
  }

  /** Asks to delete the whole meeting (every date of a series); emits once whether it was deleted. */
  public delete(row: MeetingHomeRow, origin?: MeetingDialogOrigin): Observable<boolean> {
    return this.confirm(row, null, origin);
  }

  /** Asks to cancel one date of a series; emits once whether it was cancelled. */
  public cancelOccurrence(row: MeetingHomeRow, occurrence: MeetingOccurrence, origin?: MeetingDialogOrigin): Observable<boolean> {
    return this.confirm(row, occurrence, origin);
  }

  private confirm(row: MeetingHomeRow, occurrence: MeetingOccurrence | null, origin?: MeetingDialogOrigin): Observable<boolean> {
    const ref = this.track(
      this.modal.open<MeetingDeleteDialogResult, MeetingDeleteDialogData, MeetingDeleteModalComponent>(
        MeetingDeleteModalComponent,
        { data: { row, occurrence, origin }, role: 'alertdialog', autoFocus: '[data-autofocus] button' },
        { closePredicate: (_result, _config, dialog) => !(dialog instanceof MeetingDeleteModalComponent && dialog.busy()) }
      )
    );
    // Not bound to the page: a request that finishes after it is left still confirms and reloads the feeds.
    ref.closed.pipe(take(1)).subscribe((done) => {
      if (!done) return;
      if (occurrence && done.scope === 'occurrence') {
        this.store?.removeOccurrence(row.meeting.id, occurrence.occurrence_id);
        this.toast.show({ variant: 'dark', message: 'Meeting occurrence cancelled' });
      } else if (occurrence && done.scope === 'following') {
        (done.occurrenceIds ?? [occurrence.occurrence_id]).forEach((occurrenceId) => this.store?.removeOccurrence(row.meeting.id, occurrenceId));
        this.toast.show({ variant: 'dark', message: 'This and following occurrences cancelled' });
      } else {
        this.store?.removeMeeting(getMeetingSeriesUid(row.meeting));
        const description = done.withReason ? 'Your reason was included in the cancellation email to guests.' : undefined;
        this.toast.show({ variant: 'dark', message: 'Meeting deleted', description });
      }
      this.userService.refreshUserMeetings();
      this.userService.refreshUserPastMeetings();
    });
    return ref.closed.pipe(
      take(1),
      map((done) => !!done)
    );
  }

  private track<R, C>(ref: DialogRef<R, C>): DialogRef<R, C> {
    const close = (): void => ref.close();
    this.openDialogs.add(close);
    ref.closed.pipe(take(1)).subscribe(() => this.openDialogs.delete(close));
    return ref;
  }
}
