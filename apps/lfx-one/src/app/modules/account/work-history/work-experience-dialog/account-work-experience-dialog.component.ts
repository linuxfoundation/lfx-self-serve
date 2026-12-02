// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { map } from 'rxjs';
import { OrganizationSearchComponent } from '@components/organization-search/organization-search.component';
import { ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';

import { WorkExperienceFormDialogComponent } from '../../../profile/components/work-experience-form-dialog/work-experience-form-dialog.component';

/**
 * Adds or edits a work experience on Account & Settings › Work history & Affiliations (#6073). It keeps the hub form's fields,
 * company search (search, or create a company with its website) and resolve-before-close by extending it, and adds the start
 * date, the end date unless the job is current, and "End date can’t be before the start date." before it saves.
 */
@Component({
  selector: 'lfx-account-work-experience-dialog',
  imports: [
    ReactiveFormsModule,
    OrganizationSearchComponent,
    UiButtonComponent,
    UiCheckboxComponent,
    UiInputComponent,
    UiModalComponent,
    UiOptionComponent,
    UiSelectComponent,
  ],
  templateUrl: './account-work-experience-dialog.component.html',
})
export class AccountWorkExperienceDialogComponent extends WorkExperienceFormDialogComponent {
  protected readonly copy = ACCOUNT_WORK_HISTORY_COPY;
  /** The company suggestions attach to body, so they need to sit above the CDK modal container (z-index 10000). */
  protected readonly suggestionsZIndex = 10000;
  private readonly formValue = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });

  /** Shown under the dates once both are picked and the end comes first. */
  protected readonly dateError: Signal<string> = this.initDateError();
  /** The dates a save needs: a start month and year, and an end unless the job is current. */
  protected readonly datesComplete: Signal<boolean> = this.initDatesComplete();

  public constructor() {
    super();
    // Locked while the company resolves and the dialog closes, so the values checked on Save are the ones it closes with.
    toObservable(this.submitting)
      .pipe(takeUntilDestroyed())
      .subscribe((locked) => {
        for (const name of ['role', 'startMonth', 'startYear', 'endMonth', 'endYear', 'currentlyWorkHere'] as const) {
          const control = this.form.controls[name];
          if (locked) control.disable({ emitEvent: false });
          else control.enable({ emitEvent: false });
        }
      });
    // A current job has no end date, so ticking the box clears it.
    this.form.controls.currentlyWorkHere.valueChanges.pipe(takeUntilDestroyed()).subscribe((current) => {
      if (current) this.form.patchValue({ endMonth: '', endYear: '' });
    });
  }

  /** Saves only with complete, ordered dates, whatever reached the button. */
  public override onSubmit(): void {
    if (!this.datesComplete() || this.dateError()) return;
    super.onSubmit();
  }

  private initDateError(): Signal<string> {
    return computed(() => {
      const value = this.formValue();
      if (value.currentlyWorkHere || !value.startMonth || !value.startYear || !value.endMonth || !value.endYear) return '';
      const start = Number(value.startYear) * 12 + Number(value.startMonth);
      const end = Number(value.endYear) * 12 + Number(value.endMonth);
      return end < start ? this.copy.endBeforeStart : '';
    });
  }

  private initDatesComplete(): Signal<boolean> {
    return computed(() => {
      const value = this.formValue();
      return !!value.startMonth && !!value.startYear && (!!value.currentlyWorkHere || (!!value.endMonth && !!value.endYear));
    });
  }
}
