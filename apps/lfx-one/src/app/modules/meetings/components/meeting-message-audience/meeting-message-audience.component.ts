// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, effect, ElementRef, inject, input, model, Signal, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { MultiSelectComponent } from '@components/multi-select/multi-select.component';
import { SelectComponent } from '@components/select/select.component';
import { MEETING_MESSAGE_EMPTY_AUDIENCE } from '@lfx-one/shared/constants';
import {
  Meeting,
  MeetingMessageAudience,
  MeetingMessageAudienceGroup,
  MeetingMessageAudienceRoster,
  MeetingMessageOccurrenceOption,
  MeetingMessageResponseFilter,
  MeetingMessageResponseGroup,
  MeetingRegistrant,
} from '@lfx-one/shared/interfaces';
import {
  countMeetingMessageMissingEmail,
  countMeetingMessageRecipients,
  describeMeetingMessageAudience,
  getMeetingMessageCommitteeGroups,
  getMeetingMessageOccurrenceOptions,
  getMeetingMessageResponseGroups,
  isMeetingInviteResponsesEnabled,
  isSameOccurrenceId,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

/**
 * The date ("When") and audience ("To") of a guest message or bulk invite resend (#6840).
 * @description Loads the organizer roster with RSVPs for the chosen date while `active`, and counts
 * recipients with the same shared helpers the BFF resolves the send with, so the count matches.
 */
@Component({
  selector: 'lfx-meeting-message-audience',
  imports: [ButtonComponent, MultiSelectComponent, SelectComponent, UiCheckboxComponent],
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

  // === Forms ===
  protected readonly form = new FormGroup({
    occurrence: new FormControl<string | null>(null),
    committees: new FormControl<string[]>([], { nonNullable: true }),
  });

  // === Model Signals ===
  /** The date the message is about; null for a meeting that does not recur. */
  public readonly occurrenceId = model<string | null>(null);
  public readonly audience = model<MeetingMessageAudience>(MEETING_MESSAGE_EMPTY_AUDIENCE);

  // === Writable Signals ===
  protected readonly expanded = signal(false);
  private readonly reload = signal(0);
  private readonly toggleButton = viewChild<ElementRef<HTMLButtonElement>>('toggleButton');

  // === Computed Signals ===
  public readonly occurrenceOptions: Signal<MeetingMessageOccurrenceOption[]> = computed(() => getMeetingMessageOccurrenceOptions(this.meeting()));
  public readonly selectedOccurrence: Signal<MeetingMessageOccurrenceOption | null> = computed(
    () => this.occurrenceOptions().find((option) => option.value === this.occurrenceId() || isSameOccurrenceId(option.value, this.occurrenceId())) ?? null
  );
  public readonly responsesEnabled: Signal<boolean> = computed(() => isMeetingInviteResponsesEnabled(this.meeting()));
  private readonly roster: Signal<MeetingMessageAudienceRoster> = this.initRoster();
  public readonly loading: Signal<boolean> = computed(() => this.roster().loading);
  public readonly loadFailed: Signal<boolean> = computed(() => this.roster().failed);
  public readonly registrants: Signal<MeetingRegistrant[]> = computed(() => this.roster().registrants);
  protected readonly responseGroups: Signal<MeetingMessageResponseGroup[]> = computed(() =>
    getMeetingMessageResponseGroups(this.registrants(), this.occurrenceId())
  );
  public readonly committeeGroups: Signal<MeetingMessageAudienceGroup[]> = computed(() =>
    getMeetingMessageCommitteeGroups(this.registrants(), this.meeting().committees, this.occurrenceId())
  );
  protected readonly committeeOptions = computed(() =>
    this.committeeGroups().map((group) => ({ label: `${group.label} (${group.count})`, value: group.value }))
  );
  protected readonly allCount: Signal<number> = computed(() =>
    countMeetingMessageRecipients(this.registrants(), { ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true }, this.occurrenceId())
  );
  protected readonly selectedCount: Signal<number> = computed(() =>
    countMeetingMessageRecipients(this.registrants(), { ...MEETING_MESSAGE_EMPTY_AUDIENCE, registrant_uids: this.selectedUids() }, this.occurrenceId())
  );
  /** Distinct email addresses the audience reaches on the chosen date. */
  public readonly recipientCount: Signal<number> = computed(() => countMeetingMessageRecipients(this.registrants(), this.audience(), this.occurrenceId()));
  public readonly missingEmailCount: Signal<number> = computed(() => countMeetingMessageMissingEmail(this.registrants(), this.audience(), this.occurrenceId()));
  public readonly audienceLabel: Signal<string> = computed(() => describeMeetingMessageAudience(this.audience(), this.committeeGroups()));
  protected readonly panelId: Signal<string> = computed(() => `${this.idPrefix()}-audience-panel`);

  public constructor() {
    // The form mirrors the models, so a parent reset and a user pick land in the same place.
    effect(() => {
      const occurrenceId = this.occurrenceId();
      const committees = this.audience().committee_uids;
      untracked(() => {
        if (this.form.controls.occurrence.value !== occurrenceId) this.form.controls.occurrence.setValue(occurrenceId, { emitEvent: false });
        if (this.form.controls.committees.value.join() !== committees.join()) this.form.controls.committees.setValue([...committees], { emitEvent: false });
      });
    });
    effect(() => {
      if (this.disabled()) {
        this.form.disable({ emitEvent: false });
      } else {
        this.form.enable({ emitEvent: false });
      }
    });

    this.form.controls.occurrence.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.occurrenceId.set(value));
    this.form.controls.committees.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((committeeUids) => this.audience.update((audience) => ({ ...audience, all: false, committee_uids: committeeUids })));
  }

  // === Public Methods ===
  public retry(): void {
    this.reload.update((count) => count + 1);
  }

  // === Protected Methods ===
  protected toggleExpanded(): void {
    this.expanded.update((expanded) => !expanded);
  }

  /** Closes the panel on Escape without letting the drawer treat it as a close request. */
  protected collapse(event?: Event): void {
    event?.stopPropagation();
    this.expanded.set(false);
    this.toggleButton()?.nativeElement.focus();
  }

  protected setAll(checked: boolean): void {
    this.audience.set(checked ? { ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true } : MEETING_MESSAGE_EMPTY_AUDIENCE);
  }

  protected setSelected(checked: boolean): void {
    this.audience.update((audience) => ({ ...audience, all: false, registrant_uids: checked ? [...this.selectedUids()] : [] }));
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
