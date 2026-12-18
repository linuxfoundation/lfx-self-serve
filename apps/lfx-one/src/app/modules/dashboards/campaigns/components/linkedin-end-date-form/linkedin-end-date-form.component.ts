// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { LINKEDIN_SCHEDULE_UPDATE_NOTE, LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED } from '@lfx-one/shared/constants';
import type { LinkedInScheduleUpdateChange, LinkedInScheduleUpdateOutcome } from '@lfx-one/shared/interfaces';
import { linkedInScheduleEndDateRefusal, linkedInScheduleUpdateTodayUtc } from '@lfx-one/shared/utils';

/**
 * The inline end-date editor for one LinkedIn row on the Optimize tab (#7462).
 *
 * The bid editor's sibling, split the same way: this component owns the field only, and the parent owns the request,
 * the row's ETag and every outcome. The date is checked with the rules campaign-service applies before it reads the
 * campaign (`linkedInScheduleEndDateRefusal`); the rest come back from campaign-service and show as the outcome.
 */
@Component({
  selector: 'lfx-linkedin-end-date-form',
  imports: [ReactiveFormsModule, ButtonComponent],
  templateUrl: './linkedin-end-date-form.component.html',
  styleUrl: './linkedin-end-date-form.component.scss',
})
export class LinkedInEndDateFormComponent {
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  /** An end-date change for this row is in flight. */
  public readonly pending = input(false);
  /** Why submitting is not possible right now, or `''` — see `CampaignRow.linkedInScheduleBlockedReason`. */
  public readonly blockedReason = input('');
  /** The last failed outcome for this row, as the parent classified it. */
  public readonly outcome = input<LinkedInScheduleUpdateOutcome | null>(null);

  public readonly submitEndDate = output<LinkedInScheduleUpdateChange>();
  public readonly cancelEdit = output<void>();

  public readonly form = new FormGroup({ endDate: new FormControl<string>('', { nonNullable: true }) });

  protected readonly note = LINKEDIN_SCHEDULE_UPDATE_NOTE;
  /** The BFF's own unconfirmed sentence already says what to do, so it is not repeated beneath itself. */
  protected readonly unconfirmedFallback = LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED;
  /** The earliest date the picker offers: today in UTC, the day campaign-service counts in. */
  protected readonly minDate = linkedInScheduleUpdateTodayUtc(new Date());
  /** The field's refusal, shown once a save was tried. */
  protected readonly fieldError = signal('');

  protected readonly ids = computed(() => {
    const id = this.campaignId();
    return {
      field: `campaign-li-end-date-${id}`,
      note: `campaign-li-end-date-note-${id}`,
      error: `campaign-li-end-date-error-${id}`,
      outcome: `campaign-li-end-date-outcome-${id}`,
    };
  });

  /** `aria-describedby` for the field: the note, the error when shown, and the outcome. */
  protected readonly describedBy = computed(() => {
    const ids = this.ids();
    const describedBy = [ids.note];
    if (this.fieldError() !== '') describedBy.push(ids.error);
    if (this.outcome() !== null) describedBy.push(ids.outcome);
    return describedBy.join(' ');
  });
  /** The blocked reason, unless a `conflict` outcome already says the same thing. */
  protected readonly visibleBlockedReason = computed(() => (this.outcome()?.state === 'conflict' ? '' : this.blockedReason()));
  protected readonly submitLabel = computed(() => `Save end date for ${this.campaignName()}`);

  protected submit(): void {
    if (this.pending() || this.blockedReason() !== '') {
      return;
    }
    const value = this.form.controls.endDate.value;
    const refusal = linkedInScheduleEndDateRefusal(value, linkedInScheduleUpdateTodayUtc(new Date()));
    this.fieldError.set(refusal ?? '');
    if (refusal !== null) {
      return;
    }
    this.submitEndDate.emit({ endDate: value.trim() });
  }
}
