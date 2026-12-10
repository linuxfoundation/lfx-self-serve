// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnInit, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { CalendarComponent } from '@components/calendar/calendar.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { COUNTRIES } from '@lfx-one/shared/constants';
import { TravelFundCommunityEvent } from '@lfx-one/shared/interfaces';
import { toLocalDateOnlyString, tryParseLocalDateString } from '@lfx-one/shared/utils';
import { startWith } from 'rxjs';

/** The event must start after today, as openprofile's gtToday rule; `minDate` alone misses typed dates. */
function startsAfterToday(control: AbstractControl): ValidationErrors | null {
  const start = control.value as Date | null;
  return start && start < tomorrow() ? { notAfterToday: true } : null;
}

function tomorrow(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + 1);
  return date;
}

/** Whitespace-only text fails, as on the server. */
function notBlank(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && !control.value.trim() ? { required: true } : null;
}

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
export class CommunityEventFormComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);

  /** Details to put back when the application reopens after the applicant left to connect GitHub */
  public readonly initialValue = input<TravelFundCommunityEvent | null>(null);

  public readonly formValidityChange = output<boolean>();
  public readonly formChange = output<TravelFundCommunityEvent>();

  public readonly form = this.fb.group(
    {
      name: ['', notBlank],
      country: ['', notBlank],
      address: ['', notBlank],
      city: ['', notBlank],
      state: ['', notBlank],
      zip: ['', notBlank],
      startDate: this.fb.control<Date | null>(null, [Validators.required, startsAfterToday]),
      endDate: this.fb.control<Date | null>(null, Validators.required),
    },
    { validators: endNotBeforeStart }
  );

  public readonly countryOptions = [...COUNTRIES];
  public readonly minDate = tomorrow();

  public constructor() {
    this.form.statusChanges.pipe(startWith(this.form.status), takeUntilDestroyed()).subscribe(() => {
      this.formValidityChange.emit(this.form.valid);
    });

    this.form.valueChanges.pipe(startWith(this.form.getRawValue()), takeUntilDestroyed()).subscribe(() => {
      this.formChange.emit(this.buildFormValue());
    });
  }

  public ngOnInit(): void {
    const initial = this.initialValue();
    if (!initial) return;

    const { startDate, endDate, ...text } = initial;
    this.form.patchValue({ ...text, startDate: tryParseLocalDateString(startDate), endDate: tryParseLocalDateString(endDate) });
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
