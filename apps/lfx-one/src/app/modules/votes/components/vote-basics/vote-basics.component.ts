// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LowerCasePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, input, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { PollType } from '@lfx-one/shared/enums';
import { Committee, VoteEligibleVoterCountState, VoteMajorityRuleChoice, VoteMethodOption } from '@lfx-one/shared/interfaces';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { CalendarComponent } from '@components/calendar/calendar.component';
import { MessageComponent } from '@components/message/message.component';
import { CommitteeSelectorComponent } from '@components/committee-selector/committee-selector.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { TimePickerComponent } from '@components/time-picker/time-picker.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import {
  COMMITTEE_LABEL,
  VOTE_ALLOW_ABSTAIN_OPTIONS,
  VOTE_ALLOW_VOTE_CHANGE_OPTIONS,
  VOTE_ELIGIBLE_PARTICIPANTS,
  VOTE_LABEL,
  VOTE_METHOD_LABELS,
  VOTE_MEEK_STV_MAX_SEATS,
  VOTE_MEEK_STV_MIN_SEATS,
  VOTE_METHOD_OPTIONS,
  VOTE_QUORUM_OPTIONS,
  VOTE_WINNING_THRESHOLD_OPTIONS,
} from '@lfx-one/shared/constants';
import {
  buildTimezoneOptions,
  eligibleVoterMinimum,
  formatMajorityQuorumVotersHint,
  getTimezoneUtcOffsetString,
  parseTime12Hour,
  resolveMajorityRuleValue,
  startOfTodayInTimezone,
} from '@lfx-one/shared/utils';

@Component({
  selector: 'lfx-vote-basics',
  imports: [
    ReactiveFormsModule,
    InputTextComponent,
    TextareaComponent,
    SelectComponent,
    CalendarComponent,
    TimePickerComponent,
    CommitteeSelectorComponent,
    MessageComponent,
    LowerCasePipe,
  ],
  templateUrl: './vote-basics.component.html',
})
export class VoteBasicsComponent {
  private readonly destroyRef = inject(DestroyRef);
  // Armed only by the timezone select's own change event — the subscriber's proof that a floor
  // change came from the organizer's pick. The dirty flag can't prove this: it is sticky across
  // patchValue, so a reused :id/edit component hydrating another vote (or a post-midnight floor
  // advance) would read a stale dirty as a fresh zone switch. Single-shot: each pick's own
  // emission consumes the arm, so a spent pick never lingers into a later floor advance.
  private userPickedZone: string | null = null;

  // Inputs
  public readonly form = input.required<FormGroup>();
  public readonly formValue = input.required<Signal<Record<string, unknown>>>();
  public readonly isEditMode = input<boolean>(false);
  public readonly committeeContext = input<Committee | null>(null);
  public readonly eligibleVoterCountState = input<VoteEligibleVoterCountState>({ status: 'idle', count: null });
  /** True while the title still holds the group-based default the create form seeded (#6104). */
  public readonly prefilledTitle = input<boolean>(false);
  /** True while the description still holds the group-based default the create form seeded (#6104). */
  public readonly prefilledDescription = input<boolean>(false);

  // Constants
  public readonly committeeLabel = COMMITTEE_LABEL;
  public readonly voteLabel = VOTE_LABEL;
  public readonly eligibleParticipantsOptions = [...VOTE_ELIGIBLE_PARTICIPANTS];
  public readonly allowAbstainOptions = [...VOTE_ALLOW_ABSTAIN_OPTIONS];
  public readonly allowVoteChangeOptions = [...VOTE_ALLOW_VOTE_CHANGE_OPTIONS];
  public readonly methodOptions = VOTE_METHOD_OPTIONS;
  public readonly quorumOptions = VOTE_QUORUM_OPTIONS;
  public readonly thresholdOptions = VOTE_WINNING_THRESHOLD_OPTIONS;
  public readonly minSeats = VOTE_MEEK_STV_MIN_SEATS;
  public readonly maxSeats = VOTE_MEEK_STV_MAX_SEATS;
  /** Includes an existing vote's method for display without offering it for new votes. */
  public readonly methodDisplayOptions: Signal<VoteMethodOption[]> = this.initMethodDisplayOptions();
  public readonly selectedMethodDescription: Signal<string> = this.initSelectedMethodDescription();
  /** Majority votes (#6303) show the Quorum and Winning Threshold rules under the method. */
  public readonly isMajority: Signal<boolean> = computed(() => this.formValue()()['poll_type'] === PollType.MAJORITY);
  public readonly isQuorumCustom: Signal<boolean> = computed(() => this.formValue()()['quorum_percentage'] === 'custom');
  public readonly isThresholdCustom: Signal<boolean> = computed(() => this.formValue()()['winning_threshold_percentage'] === 'custom');
  /** Meek STV votes (#6630) show the Seats to fill setting under the method. */
  public readonly isMeekStv: Signal<boolean> = computed(() => this.formValue()()['poll_type'] === PollType.MEEK_STV);
  /** Set when a Condorcet IRV or Meek STV vote's known eligible count is below its minimum — Next and Open Vote are blocked meanwhile. */
  public readonly minVotersWarning: Signal<string | null> = this.initMinVotersWarning();
  /** Minimum-constrained methods: eligibility couldn't be checked. A failed Majority count stays silent (#6488). */
  public readonly voterCountUnchecked: Signal<boolean> = computed(() => {
    const pollType = this.formValue()()['poll_type'];
    return (pollType === PollType.CONDORCET_IRV || pollType === PollType.MEEK_STV) && this.eligibleVoterCountState().status === 'error';
  });
  /** Majority quorum in people (#6488), e.g. "50% = 10 of 20 eligible voters must take part"; null until the count loads. */
  public readonly quorumVotersHint: Signal<string | null> = this.initQuorumVotersHint();
  // Cosmetic floor only — the group-level voteDeadlineValidator does the real zone-aware future check.
  // Derived from the selected zone so a zone behind the browser (e.g. Honolulu vs Sydney) keeps its valid "today" selectable.
  public readonly minDate: Signal<Date> = this.initMinDate();
  // Clears a close_date stranded when a user's timezone pick moves minDate past it. The guards keep
  // hydration and clock rollovers from wiping it: the previous-minDate floor (a past deadline is
  // never re-stranded), plus requiring the select's own change event AND an actual zone change —
  // patchValue hydration and post-midnight floor advances satisfy neither.
  private readonly clearStaleCloseDate: Subscription = this.initClearStaleCloseDate();
  public readonly timezoneOptions: Signal<{ label: string; value: string }[]> = this.initTimezoneOptions();

  /** Arms the clearStaleCloseDate gate from the select's own change event — the only causal signal that the organizer picked the current zone. */
  public onTimezoneUserPick(zone: string): void {
    this.userPickedZone = zone;
  }

  private initMethodDisplayOptions(): Signal<VoteMethodOption[]> {
    return computed(() => {
      const pollType = this.formValue()()['poll_type'] as PollType;
      if (!this.isEditMode() || this.methodOptions.some((option) => option.value === pollType)) {
        return this.methodOptions;
      }
      return [
        ...this.methodOptions,
        { label: VOTE_METHOD_LABELS[pollType] ?? pollType, value: pollType, description: 'This vote keeps its original voting method.', icon: '' },
      ];
    });
  }

  private initSelectedMethodDescription(): Signal<string> {
    return computed(() => {
      const pollType = this.formValue()()['poll_type'] as PollType;
      return this.methodDisplayOptions().find((option) => option.value === pollType)?.description ?? '';
    });
  }

  private initMinVotersWarning(): Signal<string | null> {
    return computed(() => {
      const { status, count } = this.eligibleVoterCountState();
      const value = this.formValue()();
      const pollType = value['poll_type'] as PollType;
      const minimum = eligibleVoterMinimum(pollType, value['num_winners']);
      if (minimum === null || status !== 'loaded' || (count ?? 0) >= minimum) {
        return null;
      }
      const label = this.committeeLabel.singular.toLowerCase();
      if (pollType === PollType.MEEK_STV) {
        const action = minimum > VOTE_MEEK_STV_MIN_SEATS + 1 ? `lower Seats to fill or choose another ${label}` : `choose another ${label}`;
        return `Meek STV needs more eligible voters than seats. This ${label} has ${count ?? 0}; ${action}.`;
      }
      return `Condorcet IRV needs at least ${minimum} eligible voters. This ${label} has ${count ?? 0}.`;
    });
  }

  private initQuorumVotersHint(): Signal<string | null> {
    return computed(() => {
      const { status, count } = this.eligibleVoterCountState();
      if (!this.isMajority() || status !== 'loaded') {
        return null;
      }
      const value = this.formValue()();
      const quorum = resolveMajorityRuleValue(value['quorum_percentage'] as VoteMajorityRuleChoice | undefined, value['quorum_percentage_custom']);
      return formatMajorityQuorumVotersHint(quorum, count);
    });
  }

  // Offset labels must reflect the picked wall-clock date/time — static catalog offsets lie across DST boundaries,
  // and date-only midnight mislabels DST transition evenings (Nov 1 2026 New York: midnight UTC-04, 11:59 PM UTC-05).
  private initTimezoneOptions(): Signal<{ label: string; value: string }[]> {
    return computed(() => {
      this.formValue()();
      const closeDate = (this.form().get('close_date')?.value as Date | null) ?? new Date();
      const closeTime = this.form().get('close_time')?.value as string;
      const timezone = this.form().get('timezone')?.value as string;
      // getTimezoneOffset reads the Date's wall-clock fields per candidate zone, so pass the picked
      // date/time unconverted — converting through the selected zone first would label every other
      // zone for the wrong wall time across a DST boundary (Mar 8 3:30 AM Tokyo → New York is -04:00, not -05:00).
      const parsed = closeTime ? parseTime12Hour(closeTime) : null;
      const deadline = parsed ? new Date(closeDate.getFullYear(), closeDate.getMonth(), closeDate.getDate(), parsed.hours, parsed.minutes) : closeDate;
      const options = buildTimezoneOptions(deadline);
      // A detected zone absent from the curated catalog (e.g. America/Phoenix) would render the
      // required select blank despite holding a value — surface it as a synthesized option.
      if (timezone && !options.some((option) => option.value === timezone)) {
        const offset = getTimezoneUtcOffsetString(timezone, deadline);
        return [{ label: offset ? `${timezone} (${offset})` : timezone, value: timezone }, ...options];
      }
      return options;
    });
  }

  private initMinDate(): Signal<Date> {
    // Full form-value dependency so an edit landing after midnight in the selected zone advances the
    // floor; equal on the epoch dedupes same-day recomputes, so a fresh Date per keystroke never
    // re-fires the clearStaleCloseDate subscriber.
    return computed(() => startOfTodayInTimezone(this.formValue()()['timezone'] as string), {
      equal: (a, b) => a.getTime() === b.getTime(),
    });
  }

  private initClearStaleCloseDate(): Subscription {
    let previousMinDate: Date | undefined;
    let previousTimezone: string | undefined;
    // Observe floor + zone together: a same-day switch between zones sharing a UTC offset (e.g.
    // New York → Toronto) leaves the floor epoch unchanged, so watching the floor alone would never
    // emit for it — previousTimezone would go stale and the armed pick would linger until a
    // post-midnight floor advance misread it as a fresh zone switch. Equality on both fields still
    // dedupes unrelated same-day edits.
    const floorAndZone = computed(() => ({ floor: this.minDate(), timezone: this.formValue()()['timezone'] as string }), {
      equal: (a, b) => a.floor.getTime() === b.floor.getTime() && a.timezone === b.timezone,
    });
    return toObservable(floorAndZone)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ floor: minDate, timezone }) => {
        const control = this.form().get('close_date');
        const closeDate = control?.value as Date | null;
        // A user zone switch is causally exact: the armed pick must match the zone in effect AND the
        // zone must have changed in this emission. Hydration patches never fire the select's change
        // event, and a calendar-day rollover moves the floor without touching the zone.
        const zoneChanged = previousTimezone !== undefined && timezone !== previousTimezone;
        const userZoneSwitch = this.userPickedZone !== null && this.userPickedZone === timezone;
        const stranded =
          previousMinDate !== undefined &&
          closeDate instanceof Date &&
          zoneChanged &&
          userZoneSwitch &&
          closeDate.getTime() >= previousMinDate.getTime() &&
          closeDate.getTime() < minDate.getTime();
        if (stranded) {
          control?.setValue(null);
          // Surface the required error immediately — setValue alone leaves the control untouched,
          // and the template gates the error on touched.
          control?.markAsTouched();
        }
        previousMinDate = minDate;
        previousTimezone = timezone;
        // Consume the arm: the pick's own zone change always emits (zone is part of the observed
        // state), so whatever arm an emission sees is the pick that caused it.
        this.userPickedZone = null;
      });
  }
}
