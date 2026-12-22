// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { UserService } from '@app/shared/services/user.service';
import { CalendarComponent } from '@components/calendar/calendar.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { ACCOMMODATION_PAID_BY_OPTIONS, ATTENDEE_TYPE_OPTIONS, COUNTRIES } from '@lfx-one/shared/constants';
import { AttendeeAccommodationPaidBy, AttendeeType, VisaRequestApplicantInfo } from '@lfx-one/shared/interfaces';
import { toLocalDateOnlyString } from '@lfx-one/shared/utils';
import { notFutureDateValidator, trimmedRequired } from '@lfx-one/shared/validators';
import { startWith } from 'rxjs';
import { OrgSearchFieldComponent } from '../org-search-field/org-search-field.component';

@Component({
  selector: 'lfx-visa-request-apply-form',
  imports: [ReactiveFormsModule, InputTextComponent, SelectComponent, CalendarComponent, OrgSearchFieldComponent],
  templateUrl: './visa-request-apply-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VisaRequestApplyFormComponent {
  private readonly userService = inject(UserService);
  private readonly fb = inject(NonNullableFormBuilder);

  public readonly formValidityChange = output<boolean>();
  public readonly formChange = output<VisaRequestApplicantInfo>();

  public readonly today = startOfDay(new Date());

  public readonly form = this.fb.group({
    firstName: ['', [Validators.required, trimmedRequired()]],
    lastName: ['', [Validators.required, trimmedRequired()]],
    nameAsPerPassport: ['', [Validators.required, trimmedRequired()]],
    email: [''],
    passportNumber: ['', [Validators.required, trimmedRequired()]],
    birthDate: [null as Date | null, [Validators.required, notFutureDateValidator(this.today)]],
    birthCountry: ['', Validators.required],
    phone: ['', [Validators.required, trimmedRequired()]],
    jobTitle: ['', [Validators.required, trimmedRequired()]],
    company: ['', Validators.required],
    organizationID: ['', Validators.required],
    addressLine1: ['', [Validators.required, trimmedRequired()]],
    addressLine2: [''],
    city: ['', [Validators.required, trimmedRequired()]],
    state: ['', [Validators.required, trimmedRequired()]],
    zip: ['', [Validators.required, trimmedRequired()]],
    addressCountry: ['', Validators.required],
    attendeeType: ['' as AttendeeType, Validators.required],
    attendeeAccommodationPaidBy: ['' as AttendeeAccommodationPaidBy, Validators.required],
  });

  /** Valued by name, not ISO code: user-service and the events team's ticket keep the country as submitted */
  public readonly countryOptions = COUNTRIES.map(({ label }) => ({ label, value: label }));
  public readonly attendeeTypeOptions = ATTENDEE_TYPE_OPTIONS;
  public readonly accommodationOptions = ACCOMMODATION_PAID_BY_OPTIONS;

  public constructor() {
    this.form.get('email')?.disable();

    const user = this.userService.user();
    if (user) {
      this.form.patchValue({
        firstName: user.given_name ?? '',
        lastName: user.family_name ?? '',
        email: user.email ?? '',
      });
    }

    this.form.statusChanges.pipe(startWith(this.form.status), takeUntilDestroyed()).subscribe(() => {
      this.formValidityChange.emit(this.form.valid);
    });

    this.form.valueChanges.pipe(startWith(this.form.getRawValue()), takeUntilDestroyed()).subscribe(() => {
      this.formChange.emit(this.buildFormValue());
    });
  }

  // Send the picked calendar day, not a local-midnight Date: that serializes as a UTC instant and shifts the day.
  private buildFormValue(): VisaRequestApplicantInfo {
    const { birthDate, ...rest } = this.form.getRawValue();
    return {
      ...rest,
      birthDate: birthDate ? toLocalDateOnlyString(birthDate) : null,
    };
  }
}

function startOfDay(date: Date): Date {
  date.setHours(0, 0, 0, 0);
  return date;
}
