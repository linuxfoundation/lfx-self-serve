// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LowerCasePipe } from '@angular/common';
import { Component, computed, input, output, Signal } from '@angular/core';
import { VoteDescriptionPipe } from '../../pipes/vote-description.pipe';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { ExternalLinksDirective } from '@shared/directives/external-links.directive';
import {
  COMMITTEE_LABEL,
  VOTE_ELIGIBLE_PARTICIPANTS,
  VOTE_LABEL,
  VOTE_METHOD_LABELS,
  VOTE_METHOD_OPTIONS,
  VOTE_RESPONSE_TYPES,
} from '@lfx-one/shared/constants';
import { PollType } from '@lfx-one/shared/enums';
import { CommitteeReference, VoteReviewCommentPrompt, VoteReviewQuestion } from '@lfx-one/shared/interfaces';
import {
  combineDateTime,
  formatMajorityRule,
  formatVoteDeadline,
  getLongTimezoneName,
  isNonBlankCommentPrompt,
  isRankedPollType,
  parseMeekStvSeats,
  resolveMajorityRuleValue,
} from '@lfx-one/shared/utils';
import { LinkifyHtmlPipe } from '@pipes/linkify-html.pipe';
import { TooltipModule } from 'primeng/tooltip';
import { filter, switchMap } from 'rxjs';

@Component({
  selector: 'lfx-vote-review',
  imports: [ReactiveFormsModule, ButtonComponent, LowerCasePipe, TooltipModule, ExternalLinksDirective, LinkifyHtmlPipe, VoteDescriptionPipe],
  templateUrl: './vote-review.component.html',
})
export class VoteReviewComponent {
  // Inputs
  public readonly form = input.required<FormGroup>();
  public readonly isEditMode = input<boolean>(false);

  // Outputs
  public readonly editStep = output<number>();

  // Constants
  public readonly committeeLabel = COMMITTEE_LABEL;
  public readonly voteLabel = VOTE_LABEL;
  public readonly eligibleParticipantsOptions = [...VOTE_ELIGIBLE_PARTICIPANTS];
  public readonly responseTypeOptions = [...VOTE_RESPONSE_TYPES];

  // Form value derived from form input
  public readonly formValue: Signal<Record<string, unknown>> = this.initFormValue();

  // Computed signals for review data
  public readonly title: Signal<string> = this.initTitle();
  public readonly description: Signal<string> = this.initDescription();
  public readonly committee: Signal<CommitteeReference | null> = this.initCommittee();
  public readonly eligibleParticipants: Signal<string> = this.initEligibleParticipants();
  public readonly eligibleParticipantsLabel: Signal<string> = this.initEligibleParticipantsLabel();
  private readonly pollType: Signal<PollType> = this.initPollType();
  public readonly methodLabel: Signal<string> = this.initMethodLabel();
  /** Majority votes (#6303) list their Quorum and Winning Threshold under the method. */
  public readonly isMajority: Signal<boolean> = computed(() => this.pollType() === PollType.MAJORITY);
  public readonly quorumLabel: Signal<string> = this.initMajorityRuleLabel('quorum_percentage', 'quorum');
  public readonly thresholdLabel: Signal<string> = this.initMajorityRuleLabel('winning_threshold_percentage', 'threshold');
  /** Meek STV votes (#6630) list their Seats to fill under the method. */
  public readonly isMeekStv: Signal<boolean> = computed(() => this.pollType() === PollType.MEEK_STV);
  public readonly seatsLabel: Signal<string> = this.initSeatsLabel();
  private readonly closeInstant: Signal<string> = this.initCloseInstant();
  public readonly closeDate: Signal<string> = this.initCloseDate();
  public readonly closeTimezoneName: Signal<string> = this.initCloseTimezoneName();
  public readonly allowAbstain: Signal<boolean> = this.initAllowAbstain();
  public readonly allowVoteChange: Signal<boolean> = this.initAllowVoteChange();
  public readonly questions: Signal<VoteReviewQuestion[]> = this.initQuestions();
  public readonly commentPrompts: Signal<VoteReviewCommentPrompt[]> = this.initCommentPrompts();

  // Public methods
  public onEditStep(step: number): void {
    this.editStep.emit(step);
  }

  /** Ranked methods have no response type of their own — voters rank every option. */
  public getResponseTypeLabel(value: string): string {
    if (isRankedPollType(this.pollType())) {
      return 'Ranked';
    }
    // Majority questions are always sent as single choice (#6303), whatever a PCC-created draft stored.
    const responseType = this.pollType() === PollType.MAJORITY ? 'single' : value;
    const option = this.responseTypeOptions.find((opt) => opt.value === responseType);
    return option ? option.label : responseType;
  }

  // Private initializer functions
  private initFormValue(): Signal<Record<string, unknown>> {
    return toSignal(
      toObservable(this.form).pipe(
        filter((form): form is FormGroup => !!form),
        switchMap((form) => form.valueChanges)
      ),
      { initialValue: {} }
    );
  }

  private initTitle(): Signal<string> {
    return computed(() => {
      this.formValue();
      return this.form().get('title')?.value || '';
    });
  }

  private initDescription(): Signal<string> {
    return computed(() => {
      this.formValue();
      const description = this.form().get('description')?.value as string | null | undefined;
      return description?.trim() ? description : '';
    });
  }

  private initCommittee(): Signal<CommitteeReference | null> {
    return computed(() => {
      this.formValue();
      return this.form().get('committee')?.value || null;
    });
  }

  private initEligibleParticipants(): Signal<string> {
    return computed(() => {
      this.formValue();
      return this.form().get('eligible_participants')?.value || '';
    });
  }

  private initEligibleParticipantsLabel(): Signal<string> {
    return computed(() => {
      const value = this.eligibleParticipants();
      const option = this.eligibleParticipantsOptions.find((opt) => opt.value === value);
      return option ? option.label : value;
    });
  }

  private initPollType(): Signal<PollType> {
    return computed(() => {
      this.formValue();
      return (this.form().get('poll_type')?.value as PollType | undefined) ?? PollType.GENERIC;
    });
  }

  private initMethodLabel(): Signal<string> {
    return computed(() => {
      const pollType = this.pollType();
      return VOTE_METHOD_OPTIONS.find((option) => option.value === pollType)?.label ?? VOTE_METHOD_LABELS[pollType] ?? pollType;
    });
  }

  /** Resolve saved rules consistently with requests, but distinguish invalid Custom input from None. */
  private initMajorityRuleLabel(control: 'quorum_percentage' | 'winning_threshold_percentage', kind: 'quorum' | 'threshold'): Signal<string> {
    return computed(() => {
      this.formValue();
      const choice = this.form().get(control)?.value;
      const value = resolveMajorityRuleValue(choice, this.form().get(`${control}_custom`)?.value);
      if (choice === 'custom' && value === null) return 'Invalid custom value';
      return formatMajorityRule(value, kind);
    });
  }

  /** The seat count the request will send; an out-of-range value is flagged rather than shown as if it would be saved. */
  private initSeatsLabel(): Signal<string> {
    return computed(() => {
      this.formValue();
      const seats = parseMeekStvSeats(this.form().get('num_winners')?.value);
      return seats === null ? 'Invalid seat count' : String(seats);
    });
  }

  private initCloseInstant(): Signal<string> {
    return computed(() => {
      this.formValue();
      const date = this.form().get('close_date')?.value;
      const time = this.form().get('close_time')?.value;
      const timezone = this.form().get('timezone')?.value;
      if (!date || !time) return '';
      return combineDateTime(date, time, timezone);
    });
  }

  private initCloseDate(): Signal<string> {
    return computed(() => {
      const instant = this.closeInstant();
      if (!instant) return '';
      return formatVoteDeadline(instant, this.form().get('timezone')?.value);
    });
  }

  private initCloseTimezoneName(): Signal<string> {
    return computed(() => getLongTimezoneName(this.closeInstant(), this.form().get('timezone')?.value));
  }

  private initAllowAbstain(): Signal<boolean> {
    return computed(() => {
      this.formValue();
      return !!this.form().get('allow_abstain')?.value;
    });
  }

  private initAllowVoteChange(): Signal<boolean> {
    return computed(() => {
      this.formValue();
      // Absent means allowed, matching the form default and legacy votes (#4723).
      return this.form().get('allow_vote_change')?.value !== false;
    });
  }

  private initQuestions(): Signal<VoteReviewQuestion[]> {
    return computed(() => {
      this.formValue();
      const questionsArray = this.form().get('questions') as FormArray<FormGroup>;
      if (!questionsArray) {
        return [];
      }

      return questionsArray.controls.map((questionGroup, index) => {
        const options = (questionGroup.get('options') as FormArray).controls.map((control) => control.value as string).filter((opt) => opt.trim() !== '');

        return {
          index: index + 1,
          question: questionGroup.get('question')?.value || '',
          responseType: questionGroup.get('response_type')?.value || 'single',
          options,
        };
      });
    });
  }

  private initCommentPrompts(): Signal<VoteReviewCommentPrompt[]> {
    return computed(() => {
      this.formValue();
      const commentPromptsArray = this.form().get('commentPrompts') as FormArray<FormGroup>;
      if (!commentPromptsArray) {
        return [];
      }

      // Mirrors submit-side blank-dropping (mapCommentPromptsToApiFormat);
      // index is recomputed after filtering so numbering stays contiguous.
      return commentPromptsArray.controls
        .map((promptGroup) => ((promptGroup.get('prompt')?.value as string) || '').trim())
        .filter(isNonBlankCommentPrompt)
        .map((prompt, index) => ({ index: index + 1, prompt }));
    });
  }
}
