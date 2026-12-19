// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { LINKEDIN_SCHEDULE_UPDATE_PLATFORM } from '@lfx-one/shared/constants';
import type { CampaignSchedulePlatform, LinkedInScheduleUpdateChange, LinkedInScheduleUpdateOutcome } from '@lfx-one/shared/interfaces';
import {
  campaignScheduleEarliestEndDate,
  campaignScheduleEndDateRefusal,
  campaignScheduleStartDateRefusal,
  campaignScheduleUpdateCopy,
  linkedInScheduleUpdateTodayUtc,
} from '@lfx-one/shared/utils';

/**
 * The inline end-date editor for one LinkedIn, Reddit or Google Ads row on the Optimize tab (#7462, #7515, #7548).
 *
 * The bid editor's sibling, split the same way: this component owns the field only, and the parent owns the request,
 * the row's ETag and every outcome. The date is checked with the rules campaign-service applies before it reads the
 * campaign (`campaignScheduleEndDateRefusal`); the rest come back from campaign-service and show as the outcome.
 *
 * `platform` picks the wording and the earliest date (`campaignScheduleUpdateCopy`): LinkedIn runs the campaign through
 * its end date, so today (UTC) is the earliest; Reddit stops it at 00:00 UTC of its end date, so tomorrow (UTC) is. The
 * date picked is the date sent and recorded on both. Named for LinkedIn, where it began; LinkedIn rows keep their DOM ids.
 *
 * Google Ads (#7548) adds an optional start date (`copy().startFieldLabel`): empty keeps the start, and campaign-service
 * refuses a new one once the campaign has started (the row does not record its start, so that is campaign-service's call).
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
  /** The row's platform, which picks the panel's wording and date rule. */
  public readonly platform = input<CampaignSchedulePlatform>(LINKEDIN_SCHEDULE_UPDATE_PLATFORM);
  /** An end-date change for this row is in flight. */
  public readonly pending = input(false);
  /** Why submitting is not possible right now, or `''` — see `CampaignRow.scheduleBlockedReason`. */
  public readonly blockedReason = input('');
  /** The last failed outcome for this row, as the parent classified it. */
  public readonly outcome = input<LinkedInScheduleUpdateOutcome | null>(null);
  /** The date of the row's last unconfirmed change, kept by the parent: re-sending it is a retry, allowed even once past. */
  public readonly retryEndDate = input<string | null>(null);
  /** The start date sent with that unconfirmed change (Google Ads), re-sent with it on retry; `null` when none was. */
  public readonly retryStartDate = input<string | null>(null);

  public readonly submitEndDate = output<LinkedInScheduleUpdateChange>();
  public readonly cancelEdit = output<void>();

  public readonly form = new FormGroup({
    endDate: new FormControl<string>('', { nonNullable: true }),
    startDate: new FormControl<string>('', { nonNullable: true }),
  });

  protected readonly copy = computed(() => campaignScheduleUpdateCopy(this.platform()));
  /**
   * The advice to check the platform beside **Retry**, unless the shown outcome already gives it: a retry of a future
   * date is a new platform write, and a later busy refusal or a refresh clearing a 412 can replace the outcome that said so.
   */
  protected readonly retryAdvice = computed(() => {
    if (this.retryEndDate() === null) return '';
    const shown = this.outcome()?.message ?? '';
    return shown.toLowerCase().includes('verify') ? '' : this.copy().verifyAdvice;
  });
  /** What Retry's screen-reader description points at: the advice beside it, or the outcome that already gives it. */
  protected readonly retryDescribedBy = computed(() => {
    if (this.retryEndDate() === null) return undefined;
    if (this.retryAdvice() !== '') return this.ids().retryAdvice;
    return this.outcome() ? this.ids().outcome : undefined;
  });
  /** Today in UTC, the day campaign-service counts in. Refreshed on focus, so a panel left open past UTC midnight does not offer yesterday. */
  protected readonly todayUtc = signal(linkedInScheduleUpdateTodayUtc(new Date()));
  /**
   * Retry's label: the kept end date, and the kept start before it when one was sent (Google Ads), so the button shows
   * everything it re-sends even after the panel was closed and its start field emptied.
   */
  protected readonly retryLabel = computed(() => {
    const start = this.retryStartDate();
    return start === null ? `Retry ${this.retryEndDate() ?? ''}` : `Retry ${start} to ${this.retryEndDate() ?? ''}`;
  });
  /** Retry's accessible name, starting with its visible label so voice control can say it (#7478). */
  protected readonly retryAriaLabel = computed(
    () => `${this.retryLabel()}, the unconfirmed ${this.retryStartDate() === null ? 'end date' : 'dates'} for ${this.campaignName()}`
  );
  /** The earliest date the pickers offer: today (LinkedIn), tomorrow (Reddit) or yesterday (Google Ads) in UTC. */
  protected readonly minDate = computed(() => campaignScheduleEarliestEndDate(this.platform(), this.todayUtc()));
  /** The field's refusal, shown once a save was tried. */
  protected readonly fieldError = signal('');
  /** The start field's refusal (Google Ads), shown once a save was tried. */
  protected readonly startFieldError = signal('');
  /** Whether the panel offers a start date: only where the platform can move a start that has not come (Google Ads). */
  protected readonly offersStartDate = computed(() => this.copy().startFieldLabel !== '');

  protected readonly ids = computed(() => {
    const id = this.campaignId();
    const key = this.copy().domKey;
    return {
      key,
      field: `campaign-${key}-end-date-${id}`,
      note: `campaign-${key}-end-date-note-${id}`,
      error: `campaign-${key}-end-date-error-${id}`,
      outcome: `campaign-${key}-end-date-outcome-${id}`,
      retryAdvice: `campaign-${key}-end-date-retry-advice-${id}`,
      startField: `campaign-${key}-start-date-${id}`,
      startError: `campaign-${key}-start-date-error-${id}`,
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
    this.todayUtc.set(linkedInScheduleUpdateTodayUtc(new Date()));
  }

  /** A refusal describes the value it refused: once the date changes, it no longer applies. */
  protected clearFieldError(): void {
    this.fieldError.set('');
    this.startFieldError.set('');
  }

  /** Re-send the row's unconfirmed date as is, past or not: campaign-service then records the end the platform holds. */
  protected retry(): void {
    const retryDate = this.retryEndDate();
    if (retryDate === null || this.pending() || this.blockedReason() !== '') {
      return;
    }
    this.fieldError.set('');
    this.startFieldError.set('');
    const retryStart = this.retryStartDate();
    this.submitEndDate.emit(retryStart === null ? { endDate: retryDate } : { endDate: retryDate, startDate: retryStart });
  }

  protected submit(): void {
    if (this.pending() || this.blockedReason() !== '') {
      return;
    }
    const value = this.form.controls.endDate.value;
    this.refreshMinDate();
    const refusal = campaignScheduleEndDateRefusal(this.platform(), value, this.todayUtc(), this.retryEndDate());
    this.fieldError.set(refusal ?? '');
    const startValue = this.offersStartDate() ? this.form.controls.startDate.value.trim() : '';
    const startRefusal = startValue === '' ? null : campaignScheduleStartDateRefusal(startValue, this.todayUtc(), value);
    this.startFieldError.set(startRefusal ?? '');
    if (refusal !== null || startRefusal !== null) {
      return;
    }
    this.submitEndDate.emit(startValue === '' ? { endDate: value.trim() } : { endDate: value.trim(), startDate: startValue });
  }
}
