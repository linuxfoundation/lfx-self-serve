// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, PLATFORM_ID, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { EventsService } from '@app/shared/services/events.service';
import { UserService } from '@app/shared/services/user.service';
import { ButtonComponent } from '@components/button/button.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { InputNumberComponent } from '@components/input-number/input-number.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { TagComponent } from '@components/tag/tag.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import {
  COUNTRIES,
  TRAVEL_FUND_GITHUB_ALREADY_LINKED_MESSAGE,
  TRAVEL_FUND_GITHUB_CONNECT_FAILED_MESSAGE,
  TRAVEL_FUND_GITHUB_IMPERSONATING_MESSAGE,
  TRAVEL_FUND_GITHUB_LOOKUP_FAILED_MESSAGE,
  TRAVEL_FUND_GITHUB_NO_USERNAME_MESSAGE,
  TRAVEL_FUND_GITHUB_REQUIRED_MESSAGE,
  TRAVEL_FUND_LINKEDIN_INVALID_MESSAGE,
  TRAVEL_FUND_WEBSITE_INVALID_MESSAGE,
  TRAVEL_FUND_WEBSITE_MAX_LENGTH,
  TRAVEL_FUND_WEBSITE_TOO_LONG_MESSAGE,
  TRAVEL_FUND_CNCF_PROJECTS_LIST_MAX_LENGTH,
  TRAVEL_FUND_DEFAULT_ORG_FUNDING,
  TRAVEL_FUND_DIVERSITY_OTHER_DESCRIPTION_MAX_LENGTH,
  TRAVEL_FUND_ORG_FUNDING_OPTIONS,
  TRAVEL_FUND_ORG_FUNDING_OPTIONS_CNCF,
  TRAVEL_FUND_SCHOLARSHIP_REASON_MAX_LENGTH,
  WHOLE_NUMBER_PATTERN,
  YES_NO_OPTIONS,
} from '@lfx-one/shared/constants';
import {
  EmailManagementData,
  TravelFundAboutMe,
  TravelFundGithubAccount,
  TravelFundGithubConnectOutcome,
  TravelFundOnlinePresence,
} from '@lfx-one/shared/interfaces';
import { isValidLinkedinHandle, isValidWebsiteUrl, normalizeLinkedinHandle } from '@lfx-one/shared/utils';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, finalize, map, of, startWith } from 'rxjs';
import { OrgSearchFieldComponent } from '../org-search-field/org-search-field.component';

@Component({
  selector: 'lfx-about-me-form',
  imports: [
    ReactiveFormsModule,
    ButtonComponent,
    InputNumberComponent,
    InputTextComponent,
    SelectComponent,
    TagComponent,
    TextareaComponent,
    CheckboxComponent,
    OrgSearchFieldComponent,
    TooltipModule,
  ],
  templateUrl: './about-me-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutMeFormComponent {
  private readonly userService = inject(UserService);
  private readonly eventsService = inject(EventsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);

  /** The selected event's ID; a change resets the project-specific answers so they never carry over to another event */
  public readonly eventId = input<string | undefined>(undefined);
  public readonly isCncfEvent = input(false);
  public readonly isPytorchEvent = input(false);
  /** Answers to put back when the application reopens after the applicant left to connect GitHub */
  public readonly initialValue = input<Partial<TravelFundAboutMe> | null>(null);
  /** How the GitHub connect the applicant just came back from ended */
  public readonly githubConnectOutcome = input<TravelFundGithubConnectOutcome>('none');

  public readonly formValidityChange = output<boolean>();
  public readonly formChange = output<TravelFundAboutMe>();
  /** The applicant asked to connect GitHub; the dialog saves the application before the page leaves */
  public readonly connectGithub = output<void>();

  public readonly form = this.fb.group({
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    // One of the applicant's verified emails, chosen from emailOptions; the server checks it again on submit
    email: ['', Validators.required],
    citizenshipCountry: ['', Validators.required],
    // Set only from the linked account the server reports; the applicant can't type one
    githubId: ['', Validators.required],
    linkedinHandle: ['', linkedinHandleValidator],
    websiteUrl: ['', [websiteUrlValidator, Validators.maxLength(TRAVEL_FUND_WEBSITE_MAX_LENGTH)]],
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
    diversityOtherDescription: [''],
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
  public readonly diversityOtherDescriptionMaxLength = TRAVEL_FUND_DIVERSITY_OTHER_DESCRIPTION_MAX_LENGTH;
  public readonly linkedinInvalidMessage = TRAVEL_FUND_LINKEDIN_INVALID_MESSAGE;
  public readonly websiteInvalidMessage = TRAVEL_FUND_WEBSITE_INVALID_MESSAGE;
  public readonly websiteTooLongMessage = TRAVEL_FUND_WEBSITE_TOO_LONG_MESSAGE;
  public readonly impersonationConnectMessage = TRAVEL_FUND_GITHUB_IMPERSONATING_MESSAGE;

  /** True until the linked accounts load, so the GitHub required error never flashes while they do */
  protected readonly onlinePresenceLoading = signal(true);
  protected readonly githubAccount = signal<TravelFundGithubAccount | null>(null);
  /** The linked accounts couldn't be read, which says nothing about whether one is linked */
  protected readonly onlinePresenceFailed = signal(false);
  /** The page is leaving for the GitHub sign-in */
  protected readonly githubConnecting = signal(false);
  /** Social connect is blocked while impersonating */
  protected readonly impersonating = this.userService.impersonating;

  /** The applicant's primary email, then their verified alternates; only the session email if they can't be read */
  protected readonly emailOptions = signal<{ label: string; value: string }[]>([]);
  /** True while the emails load; nothing is selected meanwhile */
  protected readonly emailsLoading = signal(true);

  /** The partial funding description is asked only for Partial Assistance */
  protected readonly isPartialFunding: Signal<boolean> = this.initIsPartialFunding();
  /** The "Other" group description is asked only when Other is checked */
  protected readonly isDiversityOther: Signal<boolean> = this.initIsDiversityOther();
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
  private readonly linkedinValue: Signal<string> = this.initControlValue(this.form.controls.linkedinHandle);
  /** The "Valid" badge shows as soon as a well-formed LinkedIn handle is in the field, without waiting for blur */
  protected readonly linkedinValid = computed(() => !!this.linkedinValue() && isValidLinkedinHandle(this.linkedinValue()));
  /** LinkedIn's format error waits for the field to lose focus, so it never shows mid-typing */
  protected readonly linkedinShowsError: Signal<boolean> = this.initControlFlag(
    this.form.controls.linkedinHandle,
    (control) => control.touched && control.invalid
  );
  /** The website's errors show once its value changes, as myprofile's did */
  protected readonly websiteShowsError: Signal<boolean> = this.initControlFlag(this.form.controls.websiteUrl, (control) => control.dirty && control.invalid);
  /** The one error the GitHub card shows, or null: a failed connect first, then the missing account */
  protected readonly githubError: Signal<string | null> = this.initGithubError();
  private initialValueApplied = false;
  /** Offered alone when the email list can't be read, as the server then accepts only it */
  private readonly sessionEmail = this.userService.user()?.email ?? '';

  public constructor() {
    const user = this.userService.user();
    if (user) {
      this.form.patchValue({
        firstName: user.given_name ?? '',
        lastName: user.family_name ?? '',
      });
    }

    this.form.statusChanges.pipe(startWith(this.form.status), takeUntilDestroyed()).subscribe(() => {
      this.formValidityChange.emit(this.form.valid);
    });

    this.form.valueChanges.pipe(startWith(this.form.getRawValue()), takeUntilDestroyed()).subscribe(() => {
      this.formChange.emit(this.buildFormValue());
    });

    // On an event change, clear the project answers (a CNCF-only 'yes' must not carry over), then require
    // only the questions the new event asks, so hidden ones stop blocking Next. A restored application is
    // put back after the first pass, so that reset can't wipe the answers it carries.
    toObservable(this.eventQuestions)
      .pipe(takeUntilDestroyed())
      .subscribe(({ isCncf, isPytorch }) => {
        this.resetProjectAnswers();
        this.applyEventValidators(isCncf, isPytorch);
        this.applyInitialValueOnce();
      });

    // A pasted LinkedIn URL collapses to the bare slug as it lands in the field.
    this.form.controls.linkedinHandle.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      const slug = normalizeLinkedinHandle(value);
      if (slug !== value) this.form.controls.linkedinHandle.setValue(slug);
    });

    // Other's description is required only while Other is checked, and is cleared when it's unchecked.
    this.form.controls.isDiversityOther.valueChanges.pipe(startWith(this.form.controls.isDiversityOther.value), takeUntilDestroyed()).subscribe((checked) => {
      const description = this.form.controls.diversityOtherDescription;
      if (!checked) description.reset('');
      this.setControlValidators(
        description,
        checked ? [Validators.required, Validators.pattern(/\S/), Validators.maxLength(this.diversityOtherDescriptionMaxLength)] : []
      );
    });

    // A restored application's email is read when the list arrives, so it wins however the two loads interleave.
    this.loadEmails(() => this.initialValue()?.email);
    this.loadOnlinePresence();
    this.resetConnectingOnBackForwardRestore();
  }

  /** Reads the emails again, e.g. after the server refused the chosen one; the choice is kept if it is still listed. */
  public reloadEmails(): void {
    const chosen = this.form.controls.email.value;
    this.loadEmails(() => chosen);
  }

  /** Reads the linked accounts again, e.g. after the server refused a GitHub account that is no longer linked. */
  public reloadOnlinePresence(): void {
    this.loadOnlinePresence();
  }

  protected onRetryOnlinePresence(): void {
    this.loadOnlinePresence();
  }

  protected onConnectGithub(): void {
    if (this.githubConnecting() || this.impersonating()) return;
    this.githubConnecting.set(true);
    this.connectGithub.emit();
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

  private initIsDiversityOther(): Signal<boolean> {
    const control = this.form.controls.isDiversityOther;
    return toSignal(control.valueChanges.pipe(startWith(control.value)), { initialValue: control.value });
  }

  private initControlValue(control: AbstractControl<string>): Signal<string> {
    return toSignal(control.valueChanges.pipe(startWith(control.value)), { initialValue: control.value });
  }

  /** A control state (touched, dirty, valid) as a signal, re-read on each of the control's events */
  private initControlFlag(control: AbstractControl<string>, read: (control: AbstractControl<string>) => boolean): Signal<boolean> {
    return toSignal(control.events.pipe(map(() => read(control))), { initialValue: read(control) });
  }

  private initGithubError(): Signal<string | null> {
    return computed(() => {
      if (this.onlinePresenceLoading() || this.githubAccount()) return null;
      if (this.onlinePresenceFailed()) return TRAVEL_FUND_GITHUB_LOOKUP_FAILED_MESSAGE;
      const outcome = this.githubConnectOutcome();
      if (outcome === 'failed') return TRAVEL_FUND_GITHUB_CONNECT_FAILED_MESSAGE;
      if (outcome === 'already-linked') return TRAVEL_FUND_GITHUB_ALREADY_LINKED_MESSAGE;
      if (outcome === 'linked') return TRAVEL_FUND_GITHUB_NO_USERNAME_MESSAGE;
      return TRAVEL_FUND_GITHUB_REQUIRED_MESSAGE;
    });
  }

  /**
   * Back from the GitHub sign-in can restore this page from the back/forward cache, as it was when it left:
   * re-enable Connect GitHub so the applicant can try again. Browser only.
   */
  private resetConnectingOnBackForwardRestore(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const view = this.document.defaultView;
    const onPageShow = (event: PageTransitionEvent): void => {
      if (event.persisted) this.githubConnecting.set(false);
    };
    view?.addEventListener('pageshow', onPageShow);
    this.destroyRef.onDestroy(() => view?.removeEventListener('pageshow', onPageShow));
  }

  /**
   * The GitHub account comes only from the accounts linked right now, never from the profile. A failed
   * read gets its own state and a retry: reporting it as "no account linked" would send an applicant who
   * has one into linking another. The server checks the account again on submit either way.
   */
  private loadOnlinePresence(): void {
    this.onlinePresenceLoading.set(true);
    this.onlinePresenceFailed.set(false);
    // A reload (after the server refused the account on submit) must not leave the old account on the form:
    // it would keep About Me valid, and Next enabled, until the answer arrives.
    this.githubAccount.set(null);
    this.form.controls.githubId.setValue('');
    this.eventsService
      .getTravelFundOnlinePresence()
      .pipe(
        catchError((error: unknown) => {
          console.error('Failed to load the linked GitHub account for the travel fund application:', error);
          this.onlinePresenceFailed.set(true);
          return of<TravelFundOnlinePresence>({ githubAccount: null, linkedinHandle: '' });
        }),
        finalize(() => this.onlinePresenceLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ githubAccount, linkedinHandle }) => {
        this.githubAccount.set(githubAccount);
        this.form.controls.githubId.setValue(githubAccount?.githubId ?? '');
        // Pre-fill only a field the applicant hasn't touched, and never a reopened application: its saved answer,
        // even an empty one, is what they chose, and so is a value they edited or cleared while this loaded.
        // A stored value the field would reject is left out, so it can't block Next with no error showing.
        const linkedin = this.form.controls.linkedinHandle;
        const restoredAnswer = typeof this.initialValue()?.linkedinHandle === 'string';
        if (linkedinHandle && isValidLinkedinHandle(linkedinHandle) && !restoredAnswer && linkedin.pristine && !linkedin.value) {
          linkedin.setValue(linkedinHandle);
        }
      });
  }

  /**
   * Lists the applicant's verified emails, as the profile page does, and selects `preferred()` when it's listed,
   * otherwise the primary. Nothing is selected while they load, so no placeholder can be saved or submitted as
   * the applicant's choice. A failed read offers only the session email, which the server then also accepts.
   */
  private loadEmails(preferred: () => string | undefined): void {
    this.emailsLoading.set(true);
    this.emailOptions.set([]);
    this.form.controls.email.setValue('');
    this.userService
      .getUserEmails()
      .pipe(
        map(toVerifiedEmails),
        catchError((error: unknown) => {
          console.error('Failed to load the email addresses for the travel fund application:', error);
          return of<string[]>([]);
        }),
        finalize(() => this.emailsLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((emails) => {
        const listed = emails.length > 0 ? emails : [this.sessionEmail].filter(Boolean);
        this.emailOptions.set(toEmailOptions(listed));
        this.form.controls.email.setValue(this.pickEmail(preferred()));
      });
  }

  /** The listed email matching `preferred`, otherwise the first listed one (the primary), or '' when none is listed. */
  private pickEmail(preferred: string | undefined): string {
    const options = this.emailOptions();
    const wanted = preferred?.trim().toLowerCase();
    return options.find((option) => option.value.toLowerCase() === wanted)?.value ?? options[0]?.value ?? '';
  }

  /** Puts back a restored application's answers, except the GitHub account, which is always read again. */
  private applyInitialValueOnce(): void {
    if (this.initialValueApplied) return;
    this.initialValueApplied = true;

    const initial = this.initialValue();
    if (!initial) return;

    const { accommodationNumberOfNights, ...answers } = initial;
    const nights = typeof accommodationNumberOfNights === 'number' && Number.isFinite(accommodationNumberOfNights) ? String(accommodationNumberOfNights) : '';
    const { githubId, email } = this.form.controls;
    // The GitHub account is re-read from the linked accounts, and the email must still be one of the listed ones.
    this.form.patchValue({ ...answers, githubId: githubId.value, email: this.pickEmail(answers.email), accommodationNumberOfNights: nights });

    // The applicant already entered these, so an answer that was invalid before the redirect shows its error
    // again instead of leaving Next disabled with nothing to explain why. Empty answers stay untouched.
    const restored = { ...answers, accommodationNumberOfNights: nights } as Record<string, unknown>;
    for (const [field, value] of Object.entries(restored)) {
      const control = this.form.get(field);
      if (!control || control === githubId || control === email || value === '' || value === null || value === undefined || value === false) continue;
      control.markAsTouched();
      control.markAsDirty();
    }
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

/** The primary email, then each verified alternate, without duplicates. */
function toVerifiedEmails(data: EmailManagementData): string[] {
  const emails = [data.primary_email, ...data.alternate_emails.filter((alternate) => alternate.verified).map((alternate) => alternate.email)];
  const seen = new Set<string>();
  return emails.filter((email) => {
    const key = email?.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function toEmailOptions(emails: string[]): { label: string; value: string }[] {
  return emails.map((email) => ({ label: email, value: email }));
}

/** Empty passes (LinkedIn is optional); otherwise a bare vanity slug. */
function linkedinHandleValidator(control: AbstractControl<string>): ValidationErrors | null {
  return isValidLinkedinHandle(control.value) ? null : { linkedinHandle: true };
}

/** Empty passes (the website is optional); otherwise an http(s) URL with a dotted host. */
function websiteUrlValidator(control: AbstractControl<string>): ValidationErrors | null {
  return isValidWebsiteUrl(control.value) ? null : { websiteUrl: true };
}
