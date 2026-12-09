// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { computed, inject, Provider, Signal, signal, WritableSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MeetingMessageAudience } from '@lfx-one/shared/interfaces';
import {
  MeetingMessageAudienceOptions,
  MeetingMessageDialogData,
  MeetingMessageOccurrenceOption,
  MeetingMessageRosterLoad,
} from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { countMeetingMessageRecipients, isMeetingInviteResponsesEnabled } from '@lfx-one/shared/utils';
import {
  buildMeetingMessageAudienceOptions,
  countMeetingMessageMissingEmail,
  getMeetingMessageAudienceLabel,
  getMeetingMessageDefaultAudience,
  getMeetingMessageRowOccurrence,
} from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { MeetingService } from '@services/meeting.service';
import { catchError, combineLatest, map, of, startWith, switchMap } from 'rxjs';

/**
 * What the Message Guests and Resend Invites dialogs share: the date they are about, its organizer roster and the audience counted on it.
 * @description Provided by each dialog. The roster is the complete organizer read with RSVPs and committee attribution, the one the
 * server resolves recipients from, so the live count matches the send. A plain class, built in the dialog's injection context by
 * {@link provideMeetingMessageAudienceState}.
 */
export class MeetingMessageAudienceState {
  private readonly meetingService = inject(MeetingService);
  public readonly data = inject<MeetingMessageDialogData>(DIALOG_DATA);

  public readonly selectedUids: readonly string[] = this.data.selectedRegistrantUids;
  /** The date the dialog was opened from, else the next upcoming one; null when there is none (a series without upcoming dates). */
  public readonly occurrence: Signal<MeetingMessageOccurrenceOption | null> = signal(
    getMeetingMessageRowOccurrence(this.data.meeting, this.data.row)
  ).asReadonly();
  public readonly audience: WritableSignal<MeetingMessageAudience> = signal(getMeetingMessageDefaultAudience(this.selectedUids));
  private readonly reload = signal(0);

  /** Occurrence id the requests carry; null for a one-time meeting. */
  public readonly occurrenceId: Signal<string | null> = computed(() => this.occurrence()?.id || null);
  public readonly roster: Signal<MeetingMessageRosterLoad> = this.initRoster();
  public readonly options: Signal<MeetingMessageAudienceOptions> = computed(() =>
    buildMeetingMessageAudienceOptions(this.roster().registrants, this.data.meeting, this.occurrenceId(), this.selectedUids)
  );
  /** Responses are read as the guest list and the server read them: the calendar invite state counts when responses are collected. */
  private readonly responseOptions = { inviteResponsesEnabled: isMeetingInviteResponsesEnabled(this.data.meeting) };
  /** Emails the send would go to: distinct addresses of the chosen guests. */
  public readonly count: Signal<number> = computed(() =>
    countMeetingMessageRecipients(this.roster().registrants, this.audience(), this.occurrenceId(), this.responseOptions)
  );
  public readonly missingEmail: Signal<number> = computed(() =>
    countMeetingMessageMissingEmail(this.roster().registrants, this.audience(), this.occurrenceId(), this.responseOptions)
  );
  public readonly label: Signal<string> = computed(() => getMeetingMessageAudienceLabel(this.audience(), this.options()));
  public readonly ready: Signal<boolean> = computed(() => this.roster().status === 'ready');

  public retry(): void {
    this.reload.update((count) => count + 1);
  }

  private initRoster(): Signal<MeetingMessageRosterLoad> {
    const loading: MeetingMessageRosterLoad = { status: 'loading', registrants: [] };
    return toSignal(
      combineLatest([toObservable(this.occurrenceId), toObservable(this.reload)]).pipe(
        switchMap(([occurrenceId]) =>
          this.meetingService.getMeetingRegistrants(this.data.meeting.id, true, occurrenceId ?? undefined, true, undefined, true).pipe(
            map((registrants): MeetingMessageRosterLoad => ({ status: 'ready', registrants })),
            catchError((error: unknown) => {
              console.error(`Failed to load the guests of meeting ${this.data.meeting.id} for a message:`, error);
              return of<MeetingMessageRosterLoad>({ status: 'error', registrants: [] });
            }),
            startWith(loading)
          )
        )
      ),
      { initialValue: loading }
    );
  }
}

/** Provides the state for a message dialog or a resend dialog. */
export function provideMeetingMessageAudienceState(): Provider {
  return { provide: MeetingMessageAudienceState, useFactory: () => new MeetingMessageAudienceState() };
}
