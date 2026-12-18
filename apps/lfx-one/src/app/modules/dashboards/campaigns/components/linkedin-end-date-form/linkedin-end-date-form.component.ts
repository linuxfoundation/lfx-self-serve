// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { LINKEDIN_SCHEDULE_UPDATE_NOTE, LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE } from '@lfx-one/shared/constants';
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
  /** The date of the row's last unconfirmed change, kept by the parent: re-sending it is a retry, allowed even once past. */
  public readonly retryEndDate = input<string | null>(null);

  public readonly submitEndDate = output<LinkedInScheduleUpdateChange>();
  public readonly cancelEdit = output<void>();

  public readonly form = new FormGroup({ endDate: new FormControl<string>('', { nonNullable: true }) });

  protected readonly note = LINKEDIN_SCHEDULE_UPDATE_NOTE;
  /**
   * The advice to check LinkedIn beside **Retry**, unless the shown outcome already gives it: a retry of a future date
   * is a new LinkedIn write, and a later busy refusal or a refresh clearing a 412 can replace the outcome that said so.
   */
  protected readonly retryAdvice = computed(() => {
    if (this.retryEndDate() === null) return '';
    const shown = this.outcome()?.message ?? '';
    return shown.toLowerCase().includes('verify') ? '' : LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE;
  });
  /** What Retry's screen-reader description points at: the advice beside it, or the outcome that already gives it. */
  protected readonly retryDescribedBy = computed(() => {
    if (this.retryEndDate() === null) return undefined;
    if (this.retryAdvice() !== '') return this.ids().retryAdvice;
    return this.outcome() ? this.ids().outcome : undefined;
  });
  /** The earliest date the picker offers: today in UTC, the day campaign-service counts in. Refreshed on focus, so a panel left open past UTC midnight does not offer yesterday. */
  protected readonly minDate = signal(linkedInScheduleUpdateTodayUtc(new Date()));
  /** The field's refusal, shown once a save was tried. */
  protected readonly fieldError = signal('');

  protected readonly ids = computed(() => {
    const id = this.campaignId();
    return {
      field: `campaign-li-end-date-${id}`,
      note: `campaign-li-end-date-note-${id}`,
      error: `campaign-li-end-date-error-${id}`,
      outcome: `campaign-li-end-date-outcome-${id}`,
      retryAdvice: `campaign-li-end-date-retry-advice-${id}`,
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

  protected refreshMinDate(): void {
    this.minDate.set(linkedInScheduleUpdateTodayUtc(new Date()));
  }

  /** Re-send the row's unconfirmed date as is, past or not: campaign-service then records the end LinkedIn holds. */
  /** A refusal describes the value it refused: once the date changes, it no longer applies. */
  protected clearFieldError(): void {
    this.fieldError.set('');
  }

  protected retry(): void {
    const retryDate = this.retryEndDate();
    if (retryDate === null || this.pending() || this.blockedReason() !== '') {
      return;
    }
    this.fieldError.set('');
    this.submitEndDate.emit({ endDate: retryDate });
  }

  protected submit(): void {
    if (this.pending() || this.blockedReason() !== '') {
      return;
    }
    const value = this.form.controls.endDate.value;
    this.refreshMinDate();
    const refusal = linkedInScheduleEndDateRefusal(value, this.minDate(), this.retryEndDate());
    this.fieldError.set(refusal ?? '');
    if (refusal !== null) {
      return;
    }
    this.submitEndDate.emit({ endDate: value.trim() });
  }
}
