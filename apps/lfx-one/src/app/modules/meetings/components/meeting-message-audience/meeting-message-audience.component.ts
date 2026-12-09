// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, ElementRef, inject, input, model, Signal, signal, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { MEETING_MESSAGE_EMPTY_AUDIENCE } from '@lfx-one/shared/constants';
import {
  Meeting,
  MeetingMessageAudience,
  MeetingMessageAudienceGroup,
  MeetingMessageAudienceRoster,
  MeetingMessageResponseFilter,
  MeetingMessageResponseGroup,
  MeetingRegistrant,
} from '@lfx-one/shared/interfaces';
import {
  countMeetingMessageMissingEmail,
  countMeetingMessageRecipients,
  describeMeetingMessageAudience,
  getMeetingMessageCommitteeGroups,
  getMeetingMessageResponseGroups,
  isMeetingInviteResponsesEnabled,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { Popover, PopoverModule } from 'primeng/popover';
import { catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

/**
 * The audience ("Send to") of a guest message or bulk invite resend (#6840), picked from a dropdown.
 * @description The date is set by the host (the occurrence the organizer came from). Loads the organizer roster with RSVPs for the chosen date while `active`, and counts
 * recipients with the same shared helpers the BFF resolves the send with, so the count matches.
 */
@Component({
  selector: 'lfx-meeting-message-audience',
  imports: [ButtonComponent, PopoverModule, UiCheckboxComponent],
  templateUrl: './meeting-message-audience.component.html',
})
export class MeetingMessageAudienceComponent {
  // === Services ===
  private readonly meetingService = inject(MeetingService);

  // === Inputs ===
  public readonly meeting = input.required<Meeting>();
  /** Loads the roster only while true (the hosting drawer is open). */
  public readonly active = input<boolean>(false);
  /** Guests picked on the guest list; offers the "Selected guests" group when not empty. */
  public readonly selectedUids = input<string[]>([]);
  public readonly disabled = input<boolean>(false);
  /** Prefix for element ids, unique per hosting drawer. */
  public readonly idPrefix = input<string>('meeting-message');

  // === Model Signals ===
  /** The date the message is about; null for a meeting that does not recur. */
  public readonly occurrenceId = model<string | null>(null);
  public readonly audience = model<MeetingMessageAudience>(MEETING_MESSAGE_EMPTY_AUDIENCE);

  // === Writable Signals ===
  private readonly reload = signal(0);
  private readonly toggleButton = viewChild<ElementRef<HTMLButtonElement>>('toggleButton');
  private readonly panel = viewChild<Popover>('panel');
  /** Whether the dropdown is open, for `aria-expanded`: PrimeNG's own flag is a plain field, which zoneless change detection does not track. */
  protected readonly panelOpen = signal(false);

  // === Computed Signals ===
  public readonly responsesEnabled: Signal<boolean> = computed(() => isMeetingInviteResponsesEnabled(this.meeting()));
  /** Responses are read as the guest list and the server read them: the calendar invite state counts when responses are collected. */
  private readonly responseOptions = computed(() => ({ inviteResponsesEnabled: this.responsesEnabled() }));
  private readonly roster: Signal<MeetingMessageAudienceRoster> = this.initRoster();
  public readonly loading: Signal<boolean> = computed(() => this.roster().loading);
  public readonly loadFailed: Signal<boolean> = computed(() => this.roster().failed);
  public readonly registrants: Signal<MeetingRegistrant[]> = computed(() => this.roster().registrants);
  protected readonly responseGroups: Signal<MeetingMessageResponseGroup[]> = computed(() =>
    getMeetingMessageResponseGroups(this.registrants(), this.occurrenceId(), this.responseOptions())
  );
  public readonly committeeGroups: Signal<MeetingMessageAudienceGroup[]> = computed(() =>
    getMeetingMessageCommitteeGroups(this.registrants(), this.meeting().committees, this.occurrenceId())
  );
  protected readonly allCount: Signal<number> = computed(() =>
    countMeetingMessageRecipients(this.registrants(), { ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true }, this.occurrenceId())
  );
  protected readonly selectedCount: Signal<number> = computed(() =>
    countMeetingMessageRecipients(this.registrants(), { ...MEETING_MESSAGE_EMPTY_AUDIENCE, registrant_uids: this.selectedUids() }, this.occurrenceId())
  );
  /** Distinct email addresses the audience reaches on the chosen date. */
  public readonly recipientCount: Signal<number> = computed(() =>
    countMeetingMessageRecipients(this.registrants(), this.audience(), this.occurrenceId(), this.responseOptions())
  );
  public readonly missingEmailCount: Signal<number> = computed(() =>
    countMeetingMessageMissingEmail(this.registrants(), this.audience(), this.occurrenceId(), this.responseOptions())
  );
  public readonly audienceLabel: Signal<string> = computed(() => describeMeetingMessageAudience(this.audience(), this.committeeGroups()));
  protected readonly panelId: Signal<string> = computed(() => `${this.idPrefix()}-audience-panel`);

  // === Public Methods ===
  public retry(): void {
    this.reload.update((count) => count + 1);
  }

  // === Protected Methods ===
  protected onPanelShow(): void {
    this.panelOpen.set(true);
  }

  /** The dropdown hands focus back to its trigger when it closes. */
  protected onPanelHide(): void {
    this.panelOpen.set(false);
    this.toggleButton()?.nativeElement.focus();
  }

  /**
   * Escape closes only the dropdown. It is appended to the body, outside the drawer or dialog that stops Escape, so it stops the
   * key here: otherwise the guest list drawer underneath, which closes on any Escape that reaches the document, would close too.
   */
  protected onPanelEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.panel()?.hide();
  }

  protected setAll(checked: boolean): void {
    this.audience.set(checked ? { ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true } : MEETING_MESSAGE_EMPTY_AUDIENCE);
  }

  protected setSelected(checked: boolean): void {
    this.audience.update((audience) => ({ ...audience, all: false, registrant_uids: checked ? [...this.selectedUids()] : [] }));
  }

  protected setCommittee(committeeUid: string, checked: boolean): void {
    this.audience.update((audience) => ({
      ...audience,
      all: false,
      committee_uids: checked
        ? [...audience.committee_uids.filter((value) => value !== committeeUid), committeeUid]
        : audience.committee_uids.filter((value) => value !== committeeUid),
    }));
  }

  protected setResponse(response: MeetingMessageResponseFilter, checked: boolean): void {
    this.audience.update((audience) => ({
      ...audience,
      all: false,
      responses: checked ? [...audience.responses.filter((value) => value !== response), response] : audience.responses.filter((value) => value !== response),
    }));
  }

  // === Private Initializers ===
  private initRoster(): Signal<MeetingMessageAudienceRoster> {
    const idle: MeetingMessageAudienceRoster = { loading: false, failed: false, registrants: [] };
    const request = computed(() => ({
      active: this.active(),
      meetingId: this.meeting().id,
      occurrenceId: this.occurrenceId(),
      includeRsvp: this.responsesEnabled(),
      reload: this.reload(),
    }));

    return toSignal(
      toObservable(request).pipe(
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        switchMap(({ active, meetingId, occurrenceId, includeRsvp }) => {
          if (!active) return of(idle);
          return this.meetingService.getMeetingRegistrants(meetingId, includeRsvp, occurrenceId ?? undefined, true, undefined, true).pipe(
            map((registrants): MeetingMessageAudienceRoster => ({ loading: false, failed: false, registrants })),
            catchError(() => of({ loading: false, failed: true, registrants: [] })),
            startWith({ loading: true, failed: false, registrants: [] })
          );
        })
      ),
      { initialValue: idle }
    );
  }
}
