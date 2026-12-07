// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, output, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { UserService } from '@app/shared/services/user.service';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { InputNumberComponent } from '@components/input-number/input-number.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import {
  COUNTRIES,
  TRAVEL_FUND_CNCF_PROJECTS_LIST_MAX_LENGTH,
  TRAVEL_FUND_DEFAULT_ORG_FUNDING,
  TRAVEL_FUND_ORG_FUNDING_OPTIONS,
  TRAVEL_FUND_ORG_FUNDING_OPTIONS_CNCF,
  TRAVEL_FUND_SCHOLARSHIP_REASON_MAX_LENGTH,
  WHOLE_NUMBER_PATTERN,
  YES_NO_OPTIONS,
} from '@lfx-one/shared/constants';
import { TravelFundAboutMe } from '@lfx-one/shared/interfaces';
import { map, startWith } from 'rxjs';
import { OrgSearchFieldComponent } from '../org-search-field/org-search-field.component';

@Component({
  selector: 'lfx-about-me-form',
  imports: [ReactiveFormsModule, InputNumberComponent, InputTextComponent, SelectComponent, TextareaComponent, CheckboxComponent, OrgSearchFieldComponent],
  templateUrl: './about-me-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutMeFormComponent {
  private readonly userService = inject(UserService);
  private readonly fb = inject(NonNullableFormBuilder);

  /** The selected event's ID; a change resets the project-specific answers so they never carry over to another event */
  public readonly eventId = input<string | undefined>(undefined);
  public readonly isCncfEvent = input(false);
  public readonly isPytorchEvent = input(false);

  public readonly formValidityChange = output<boolean>();
  public readonly formChange = output<TravelFundAboutMe>();

  public readonly form = this.fb.group({
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    email: [''],
    citizenshipCountry: ['', Validators.required],
    profileLink: ['', Validators.required],
    company: ['', Validators.required],
    organizationID: ['', Validators.required],
    canReceiveFunds: [TRAVEL_FUND_DEFAULT_ORG_FUNDING as string, Validators.required],
    companyPayDescription: [''],
    scholarshipReason: [''],
    travelFromCountry: ['', Validators.required],
    accommodationNumberOfNights: ['', [Validators.required, Validators.min(0), Validators.max(4), Validators.pattern(WHOLE_NUMBER_PATTERN)]],
    openSourceInvolvement: ['', [Validators.required, Validators.pattern(/\S/)]],
    isLgbtqia: [false],
    isWoman: [false],
    isPersonWithDisability: [false],
    isDiversityOther: [false],
    preferNotToAnswer: [false],
    receivedTravelFundingLast12Months: [''],
    isActiveKubernetesMaintainer: [''],
    isCncfAmbassador: [''],
    isActiveCncfProjectMaintainer: [''],
    isActivePytorchContributorOrMaintainer: [''],
    contributedCncfProjectsList: [''],
    attendingForCompany: ['', Validators.required],
    willingToBlog: ['', Validators.required],
  });

  public readonly countryOptions = [...COUNTRIES];
  public readonly yesNoOptions = YES_NO_OPTIONS;
  public readonly scholarshipReasonMaxLength = TRAVEL_FUND_SCHOLARSHIP_REASON_MAX_LENGTH;
  public readonly cncfProjectsListMaxLength = TRAVEL_FUND_CNCF_PROJECTS_LIST_MAX_LENGTH;

  /** The partial funding description is asked only for Partial Assistance */
  protected readonly isPartialFunding: Signal<boolean> = this.initIsPartialFunding();
  protected readonly companyLabel = computed(() => (this.isCncfEvent() ? this.cncfCompanyLabel : 'Company'));
  protected readonly orgFundingLabel = computed(() => (this.isCncfEvent() ? this.cncfOrgFundingLabel : this.orgFundingLabelDefault));
  protected readonly orgFundingOptions = computed(() => (this.isCncfEvent() ? TRAVEL_FUND_ORG_FUNDING_OPTIONS_CNCF : TRAVEL_FUND_ORG_FUNDING_OPTIONS));

  // company-copy-ignore: CNCF's own wording
  private readonly cncfCompanyLabel = 'Company / Organization / Student / Independent';
  private readonly cncfOrgFundingLabel =
    // company-copy-ignore: CNCF's own wording
    'Do you work for a company or organization that will assist with payment of your registration and/or travel to this event?';
  // company-copy-ignore: the travel fund team's wording
  private readonly orgFundingLabelDefault = 'Can you receive funds from your organization?';

  /** One emission per event change (as openprofile's single selected-event watcher), so validators never see a half-switched pair of flags */
  private readonly eventQuestions = computed(() => ({ eventId: this.eventId(), isCncf: this.isCncfEvent(), isPytorch: this.isPytorchEvent() }));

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

    // On an event change, clear the project answers (a CNCF-only 'yes' must not carry over), then require
    // only the questions the new event asks, so hidden ones stop blocking Next.
    toObservable(this.eventQuestions)
      .pipe(takeUntilDestroyed())
      .subscribe(({ isCncf, isPytorch }) => {
        this.resetProjectAnswers();
        this.applyEventValidators(isCncf, isPytorch);
      });
  }

  private initIsPartialFunding(): Signal<boolean> {
    const control = this.form.controls.canReceiveFunds;
    return toSignal(
      control.valueChanges.pipe(
        startWith(control.value),
        map((value) => value === 'partial_assistance')
      ),
      { initialValue: false }
    );
  }

  private applyEventValidators(isCncf: boolean, isPytorch: boolean): void {
    const controls = this.form.controls;
    // The server trims free text, so a whitespace-only answer must not pass here either.
    const notBlank = Validators.pattern(/\S/);
    const cncfYesNo: ValidatorFn[] = isCncf ? [Validators.required] : [];

    this.setControlValidators(controls.scholarshipReason, isCncf ? [Validators.required, notBlank, Validators.maxLength(this.scholarshipReasonMaxLength)] : []);
    this.setControlValidators(controls.contributedCncfProjectsList, isCncf ? [Validators.maxLength(this.cncfProjectsListMaxLength)] : []);
    this.setControlValidators(controls.receivedTravelFundingLast12Months, cncfYesNo);
    this.setControlValidators(controls.isActiveKubernetesMaintainer, cncfYesNo);
    this.setControlValidators(controls.isCncfAmbassador, cncfYesNo);
    this.setControlValidators(controls.isActiveCncfProjectMaintainer, cncfYesNo);
    this.setControlValidators(controls.isActivePytorchContributorOrMaintainer, isPytorch ? [Validators.required] : []);
    this.setControlValidators(controls.openSourceInvolvement, isCncf ? [] : [Validators.required, notBlank]);
    this.setControlValidators(controls.attendingForCompany, isCncf ? [] : [Validators.required]);
  }

  private setControlValidators(control: AbstractControl, validators: ValidatorFn[]): void {
    control.setValidators(validators);
    control.updateValueAndValidity();
  }

  private resetProjectAnswers(): void {
    const controls = this.form.controls;
    controls.canReceiveFunds.reset(TRAVEL_FUND_DEFAULT_ORG_FUNDING);
    controls.companyPayDescription.reset('');
    controls.scholarshipReason.reset('');
    controls.receivedTravelFundingLast12Months.reset('');
    controls.isActiveKubernetesMaintainer.reset('');
    controls.isCncfAmbassador.reset('');
    controls.isActiveCncfProjectMaintainer.reset('');
    controls.isActivePytorchContributorOrMaintainer.reset('');
    controls.contributedCncfProjectsList.reset('');
  }

  private buildFormValue(): TravelFundAboutMe {
    const raw = this.form.getRawValue();
    const rawNights = String(raw.accommodationNumberOfNights).trim();
    return {
      ...raw,
      accommodationNumberOfNights: WHOLE_NUMBER_PATTERN.test(rawNights) ? Number(rawNights) : Number.NaN,
    };
  }
}
