// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { CalendarComponent } from '@components/calendar/calendar.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { COUNTRIES } from '@lfx-one/shared/constants';
import { TravelFundCommunityEvent } from '@lfx-one/shared/interfaces';
import { toLocalDateOnlyString } from '@lfx-one/shared/utils';
import { startWith } from 'rxjs';

/** End date must not be before the start date; mirrors openprofile's gtStartDate rule. */
function endNotBeforeStart(group: AbstractControl): ValidationErrors | null {
  const start = group.get('startDate')?.value as Date | null;
  const end = group.get('endDate')?.value as Date | null;
  return start && end && end < start ? { endBeforeStart: true } : null;
}

@Component({
  selector: 'lfx-community-event-form',
  imports: [ReactiveFormsModule, CalendarComponent, InputTextComponent, SelectComponent],
  templateUrl: './community-event-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommunityEventFormComponent {
  private readonly fb = inject(NonNullableFormBuilder);

  public readonly formValidityChange = output<boolean>();
  public readonly formChange = output<TravelFundCommunityEvent>();

  public readonly form = this.fb.group(
    {
      name: ['', Validators.required],
      country: ['', Validators.required],
      address: ['', Validators.required],
      city: ['', Validators.required],
      state: ['', Validators.required],
      zip: ['', Validators.required],
      startDate: this.fb.control<Date | null>(null, Validators.required),
      endDate: this.fb.control<Date | null>(null, Validators.required),
    },
    { validators: endNotBeforeStart }
  );

  public readonly countryOptions = [...COUNTRIES];
  /** Openprofile only accepts events starting after today. */
  public readonly minDate = CommunityEventFormComponent.tomorrow();

  public constructor() {
    this.form.statusChanges.pipe(startWith(this.form.status), takeUntilDestroyed()).subscribe(() => {
      this.formValidityChange.emit(this.form.valid);
    });

    this.form.valueChanges.pipe(startWith(this.form.getRawValue()), takeUntilDestroyed()).subscribe(() => {
      this.formChange.emit(this.buildFormValue());
    });
  }

  private static tomorrow(): Date {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + 1);
    return date;
  }

  private buildFormValue(): TravelFundCommunityEvent {
    const { startDate, endDate, ...text } = this.form.getRawValue();
    return {
      ...text,
      startDate: startDate ? toLocalDateOnlyString(startDate) : '',
      endDate: endDate ? toLocalDateOnlyString(endDate) : '',
    };
  }
}
