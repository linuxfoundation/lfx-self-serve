// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { computed, inject, Provider, Signal, signal, WritableSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MeetingMessageAudience } from '@lfx-one/shared/interfaces';
import {
  MeetingMessageAudienceOptions,
  MeetingMessageDrawerData,
  MeetingMessageOccurrenceOption,
  MeetingMessageRosterLoad,
} from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { countMeetingMessageRecipients, isMeetingInviteResponsesEnabled } from '@lfx-one/shared/utils';
import {
  buildMeetingMessageAudienceOptions,
  countMeetingMessageMissingEmail,
  getMeetingMessageAudienceLabel,
  getMeetingMessageDefaultAudience,
  getMeetingMessageDefaultOccurrence,
  getMeetingMessageOccurrences,
} from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { MeetingService } from '@services/meeting.service';
import { catchError, combineLatest, map, of, startWith, switchMap } from 'rxjs';

/**
 * What the Message Guests and Resend Invites drawers share: the date, the organizer roster of that date and the audience counted on it.
 * @description Provided by each drawer. The roster is the complete organizer read with RSVPs and committee attribution, the one the
 * server resolves recipients from, so the live count matches the send. A plain class, built in the drawer's injection context by
 * {@link provideMeetingMessageAudienceState} with the drawer's mode.
 */
export class MeetingMessageAudienceState {
  private readonly meetingService = inject(MeetingService);
  public readonly data = inject<MeetingMessageDrawerData>(DIALOG_DATA);

  public readonly rsvpEnabled = isMeetingInviteResponsesEnabled(this.data.meeting);
  public readonly selectedUids: readonly string[] = this.data.selectedRegistrantUids;
  public readonly occurrences: MeetingMessageOccurrenceOption[] = getMeetingMessageOccurrences(this.data.meeting);
  /** The chosen date; null when the meeting has none to choose (a series without upcoming dates). */
  public readonly occurrence: WritableSignal<MeetingMessageOccurrenceOption | null> = signal(
    getMeetingMessageDefaultOccurrence(this.occurrences, this.data.occurrence?.occurrence_id)
  );
  public readonly audience: WritableSignal<MeetingMessageAudience>;
  private readonly reload = signal(0);

  /** Occurrence id the requests carry; null for a one-time meeting. */
  public readonly occurrenceId: Signal<string | null> = computed(() => this.occurrence()?.id || null);
  public readonly roster: Signal<MeetingMessageRosterLoad> = this.initRoster();
  public readonly options: Signal<MeetingMessageAudienceOptions> = computed(() =>
    buildMeetingMessageAudienceOptions(this.roster().registrants, this.data.meeting, this.occurrenceId(), this.selectedUids)
  );
  /** Emails the send would go to: distinct addresses of the chosen guests. */
  public readonly count: Signal<number> = computed(() => countMeetingMessageRecipients(this.roster().registrants, this.audience(), this.occurrenceId()));
  public readonly missingEmail: Signal<number> = computed(() =>
    countMeetingMessageMissingEmail(this.roster().registrants, this.audience(), this.occurrenceId())
  );
  public readonly label: Signal<string> = computed(() => getMeetingMessageAudienceLabel(this.audience(), this.options()));
  public readonly ready: Signal<boolean> = computed(() => this.roster().status === 'ready');

  public constructor(mode: 'message' | 'resend') {
    this.audience = signal(getMeetingMessageDefaultAudience(mode, this.selectedUids, this.rsvpEnabled));
  }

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

/** Provides the state for a message drawer or a resend drawer. */
export function provideMeetingMessageAudienceState(mode: 'message' | 'resend'): Provider {
  return { provide: MeetingMessageAudienceState, useFactory: () => new MeetingMessageAudienceState(mode) };
}
