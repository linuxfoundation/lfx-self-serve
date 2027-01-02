// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, Location, NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, Injector, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ImpersonationBannerComponent } from '@app/shared/components/impersonation-banner/impersonation-banner.component';
import { AccountCardComponent } from '@app/shared/components/account-card/account-card.component';
import { CheckboxComponent } from '@app/shared/components/checkbox/checkbox.component';
import { QrCodeComponent } from '@app/shared/components/qr-code/qr-code.component';
import { RadioButtonComponent } from '@app/shared/components/radio-button/radio-button.component';
import { RegistrationConfirmationComponent } from '@app/shared/components/registration-confirmation/registration-confirmation.component';
import { UiButtonComponent } from '@app/shared/uikit/button/button.component';
import { UiChoiceboxGroupComponent } from '@app/shared/uikit/choicebox/choicebox-group.component';
import { UiChoiceboxComponent } from '@app/shared/uikit/choicebox/choicebox.component';
import { UiComboboxComponent } from '@app/shared/uikit/combobox/combobox.component';
import { UiInputComponent } from '@app/shared/uikit/input/input.component';
import { UiOptionComponent } from '@app/shared/uikit/select/option.component';
import { UiTextareaComponent } from '@app/shared/uikit/textarea/textarea.component';
import { OverlayStateService } from '@app/shared/services/overlay-state.service';
import { UserService } from '@app/shared/services/user.service';
import { EventPaymentStepComponent } from '../components/event-payment-step/event-payment-step.component';
import { EventPaymentService } from '../components/event-payment-step/event-payment.service';
import { injectIsMobileViewport } from '@app/shared/utils/mobile-viewport.util';
import { takeRegisterLinkCode } from '@app/shared/utils/register-link-code.util';
import {
  COUNTRIES,
  EVENT_REGISTER_ADDRESS_FIELD_KEYS,
  EVENT_REGISTER_ALREADY_REGISTERED_MESSAGE,
  EVENT_REGISTER_ANSWER_MAX_LENGTH,
  EVENT_REGISTER_ATTENDEE_NOT_FOUND_MESSAGE,
  EVENT_REGISTER_ATTRIBUTION_MAX_ENTRIES,
  EVENT_REGISTER_ATTRIBUTION_MAX_KEY_LENGTH,
  EVENT_REGISTER_ATTRIBUTION_MAX_VALUE_LENGTH,
  EVENT_REGISTER_CANCEL_ERROR_MESSAGES,
  EVENT_REGISTER_CANCEL_REFUSAL_CODES,
  EVENT_REGISTER_CONSENT_KEY,
  EVENT_REGISTER_CONSENT_REQUIRED_MESSAGE,
  EVENT_REGISTER_CONTACT_AUTOFILL,
  EVENT_REGISTER_CONTACT_FIELDS,
  EVENT_REGISTER_DISCOUNT_CODE_PARAM,
  EVENT_REGISTER_DISCOUNT_SETTLE_NOTICE_MS,
  EVENT_REGISTER_DISCOUNT_UNAVAILABLE_MESSAGE,
  EVENT_REGISTER_EMAIL_INVALID_MESSAGE,
  EVENT_REGISTER_EMAIL_MAX_LENGTH,
  EVENT_REGISTER_EMAIL_PATTERN,
  EVENT_REGISTER_FOR_OTHER,
  EVENT_REGISTER_FOR_PARAM,
  EVENT_REGISTER_INVALID_FIELDS_MESSAGE,
  EVENT_REGISTER_ON_BEHALF_INVALID_MESSAGE,
  EVENT_REGISTER_ON_BEHALF_SELF_HINT,
  EVENT_REGISTER_ON_BEHALF_UNCONFIRMED_MESSAGE,
  EVENT_REGISTER_PAYMENT_ATTENTION_MESSAGE,
  EVENT_REGISTER_PAYMENT_ELSEWHERE_MESSAGE,
  EVENT_REGISTER_PAYMENT_REFUNDED_MESSAGE,
  EVENT_REGISTER_PAYMENT_SESSION_STORAGE_PREFIX,
  EVENT_REGISTER_PAYMENT_UNCONFIRMED_MESSAGE,
  EVENT_REGISTER_POLL_FAST_MS,
  EVENT_REGISTER_POLL_FAST_WINDOW_MS,
  EVENT_REGISTER_POLL_SLOW_MS,
  EVENT_REGISTER_POLL_TOTAL_MS,
  EVENT_REGISTER_STEPS,
  EVENT_REGISTER_SUBMIT_AGAIN_MESSAGES,
  EVENT_REGISTER_TRACKING_KEY,
  EVENT_REGISTER_USE_FALLBACK_MESSAGES,
  US_STATES,
} from '@lfx-one/shared/constants';
import {
  EventCheckoutRequest,
  EventCheckoutStatusResponse,
  EventRegisterDiscountView,
  EventRegisterLook,
  EventRegisterMode,
  EventRegisterPageState,
  EventRegisterPageView,
  RegisteredDetails,
  EventServiceAnswer,
  EventServiceFormQuestion,
  EventServiceFormTicket,
  EventServiceRegistrationForm,
  EventServiceRegistrationStatus,
} from '@lfx-one/shared/interfaces';
import { formatPublicEventDayRange, mergeRegistrationTracking, readableEventColor, toSafeHttpsUrl, withEventYear } from '@lfx-one/shared/utils';
import { distinctUntilChanged, filter, firstValueFrom, map, skip } from 'rxjs';

import { CopyCodeComponent } from './components/copy-code/copy-code.component';
import { DiscountCodeComponent } from './components/discount-code/discount-code.component';
import { RegisterEventFrameComponent } from './components/register-event-frame/register-event-frame.component';
import { RegisterEventHeaderComponent } from './components/register-event-header/register-event-header.component';
import { RegisterFrameComponent } from './components/register-frame/register-frame.component';
import { RegisterSuccessComponent } from './components/register-success/register-success.component';
import { RegisterSummaryCardComponent } from './components/register-summary-card/register-summary-card.component';
import { EventRegisterDiscountService } from './event-register-discount.service';

/**
 * Native registration page. Everything goes through the BFF to lfx-v2-event-service: setup (settings, "already registered", form),
 * submit (one Idempotency-Key per attempt, reused on retry) and a status poll. A paid ticket is registered here only with a discount code that
 * brings it to zero; otherwise the page shows the price and sends the person to the service's Cvent link. Answers, contact details and the confirmation number are never logged or sent to analytics.
 * With "Someone else" (#7006) the details, answers and consents are the attendee's, typed by the caller: nothing is prefilled from the caller's
 * profile, the attendee's email goes only into the submit body, and no confirmation number comes back.
 */
@Component({
  selector: 'lfx-event-register',
  imports: [
    AccountCardComponent,
    CheckboxComponent,
    CopyCodeComponent,
    DiscountCodeComponent,
    EventPaymentStepComponent,
    ImpersonationBannerComponent,
    NgTemplateOutlet,
    QrCodeComponent,
    RadioButtonComponent,
    ReactiveFormsModule,
    RegisterEventFrameComponent,
    RegisterEventHeaderComponent,
    RegisterFrameComponent,
    RegisterSuccessComponent,
    RegisterSummaryCardComponent,
    RegistrationConfirmationComponent,
    RouterLink,
    UiButtonComponent,
    UiChoiceboxComponent,
    UiChoiceboxGroupComponent,
    UiComboboxComponent,
    UiInputComponent,
    UiOptionComponent,
    UiTextareaComponent,
  ],
  providers: [EventRegisterDiscountService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-register.component.html',
})
export class EventRegisterComponent {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly payments = inject(EventPaymentService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly discount = inject(EventRegisterDiscountService);
  private readonly destroyed = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** The event's look (#8130): the chrome-less route's page, with the event above every step. The shell's route keeps today's. */
  protected readonly eventLook = this.route.snapshot.data?.['eventLook'] === true;
  /** What the event look shows of the event; null until read, and when the event service does not serve it. */
  protected readonly look = signal<EventRegisterLook | null>(null);
  /** The event's name, dates, venue and colour for the summary and the ticket: the public read, else what the setup said. */
  protected readonly eventSummary = this.initEventSummary();
  protected readonly autofill: Partial<Record<string, string>> = this.eventLook ? EVENT_REGISTER_CONTACT_AUTOFILL : {};
  /** The event the page is for. Follows the route: Angular reuses this component when only `:slug` changes. */
  protected readonly slug = signal('');
  protected readonly view = signal<EventRegisterPageView>('loading');
  protected readonly form = signal<EventServiceRegistrationForm | null>(null);
  protected readonly steps = EVENT_REGISTER_STEPS;
  /** The event header is the page's heading in the event look, so a state's own heading is announced below it. */
  protected readonly stateHeadingLevel = this.eventLook ? 2 : null;
  protected readonly nextLabel = this.eventLook ? 'Continue' : 'Next';
  /** The step's buttons in the event look: pinned above the keyboard and the home bar on a phone, right-aligned from md up. */
  protected readonly barClass =
    'flex flex-row items-center justify-end gap-[8px] max-md:fixed max-md:inset-x-0 max-md:bottom-[var(--keyboard-inset,0px)] max-md:z-40 max-md:border-t max-md:border-gray-200 max-md:bg-white max-md:px-[16px] max-md:pt-[12px] max-md:pb-[max(12px,env(safe-area-inset-bottom))]';
  protected readonly impersonating = inject(UserService).impersonating;
  /** A question's or consent's whole label row is the tap target on a phone in the event look. */
  protected readonly choiceTargets = this.eventLook ? 'max-md:[&_label]:block max-md:[&_label]:min-h-[44px]' : '';
  /** Index into `steps` of the form step on screen. Kept across a form reload; another event starts at the first one. */
  protected readonly step = signal(0);
  /** Bumped whenever the answer controls are rebuilt, so wrappers bound to the removed controls are recreated rather than reused. */
  protected readonly formVersion = signal(0);
  protected readonly selectedTicketId = signal('');
  protected readonly cooldown = signal(false);
  /** Set when the service could not tell whether the registration went through (retry_later): the form stays visible but cannot be resubmitted. */
  protected readonly locked = signal(false);
  protected readonly fieldErrors = signal<Set<string>>(new Set());
  /** What to tell the person about each highlighted field (contact key or question id), so the correction is specific to it. */
  protected readonly fieldMessages = signal<Record<string, string>>({});
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly fallbackUrl = signal<string | null>(null);
  protected readonly confirmationNumber = signal<string | null>(null);
  protected readonly registeredTicketName = signal<string | null>(null);
  /** The event's name and dates, from the setup's "registered" answer. */
  protected readonly details = signal<RegisteredDetails | null>(null);
  protected readonly user = inject(UserService).user;
  /** The uid of the registration shown as "You're registered" when it was made in LFX; whether cancelling it is offered is `canCancel`. */
  protected readonly registrationUid = signal<string | null>(null);
  protected readonly canCancel = signal(false);
  /** Cancelling asks first: the first click shows "Yes, cancel registration" / "Keep registration". */
  protected readonly confirmingCancel = signal(false);
  protected readonly cancelling = signal(false);
  /** What happened to a cancellation that did not end in the cancelled view: still being confirmed, or refused. */
  protected readonly cancelNotice = signal<string | null>(null);
  /** The contact values the setup filled in from the LFX profile, and what the fields hold now. */
  private readonly profileContact = signal<Record<string, string>>({});
  private readonly contactValues = signal<Record<string, string>>({});
  protected readonly unavailableMessage = EVENT_REGISTER_DISCOUNT_UNAVAILABLE_MESSAGE;
  protected readonly emailMaxLength = EVENT_REGISTER_EMAIL_MAX_LENGTH;
  /** Who the form is for. */
  protected readonly mode = signal<EventRegisterMode>('self');
  /** The BFF says "Someone else" may be offered. */
  protected readonly registerOthers = signal(false);
  /** Opened from "You're registered", where only someone else is left to register. */
  protected readonly otherOnly = signal(false);
  /** The first name typed for the attendee, for the confirmation. */
  protected readonly attendeeName = signal('');

  /**
   * The page's form. `ticket` holds the selected ticket key, `contact` the "Your details" fields shown on screen (only these are submitted) and
   * `answers` one control per question: `q<i>` (text, or the chosen choice text for SingleChoice) and `q<i>_c<j>` (a checkbox per MultiChoice choice).
   */
  protected readonly ticketGroup = new FormGroup({ ticket: new FormControl<string>('', { nonNullable: true }) });
  protected readonly contactGroup = new FormGroup<Record<string, FormControl<string>>>(
    Object.fromEntries(EVENT_REGISTER_CONTACT_FIELDS.map((f) => [f.key, new FormControl<string>('', { nonNullable: true })])) as Record<
      string,
      FormControl<string>
    >
  );
  /** The attendee's email and details, apart from the caller's own so neither shows up in the other. Never prefilled. */
  protected readonly attendeeGroup = new FormGroup<Record<string, FormControl<string>>>(
    Object.fromEntries(['email', ...EVENT_REGISTER_CONTACT_FIELDS.map((f) => f.key)].map((key) => [key, new FormControl<string>('', { nonNullable: true })]))
  );
  /** The details on screen, and the only ones submitted. */
  protected readonly activeContact = computed(() => (this.mode() === 'other' ? this.attendeeGroup : this.contactGroup));
  protected readonly modeGroup = new FormGroup({ mode: new FormControl<EventRegisterMode>('self', { nonNullable: true }) });
  protected readonly answersGroup: FormGroup = new FormGroup({});
  /** The one confirmation box that stands for every required consent on the form: ticking it agrees to each. */
  protected readonly consentGroup = new FormGroup({ agree: new FormControl<boolean>(false, { nonNullable: true }) });
  private readonly registration = new FormGroup({
    ticketGroup: this.ticketGroup,
    contactGroup: this.contactGroup,
    attendeeGroup: this.attendeeGroup,
    modeGroup: this.modeGroup,
    answersGroup: this.answersGroup,
    consentGroup: this.consentGroup,
  });

  /** Ticket choices with their price computed once per form, not on every change-detection pass. */
  protected readonly ticketOptions = computed(() =>
    (this.form()?.tickets ?? []).map((ticket) => ({ key: this.ticketKey(ticket), price: this.feeLabel(ticket), ticket }))
  );
  /** The form view (submitting included) is the one laid out in the page frame; the other states stay a narrow column. */
  protected readonly showsForm = computed(() => ['form', 'submitting'].includes(this.view()) && !!this.form());
  /** The fields of the "Your details" card and of the "Address and contact" card. */
  protected readonly contactCards = this.initContactCards();
  protected readonly detailsSubtitle = computed(() =>
    this.mode() === 'self' && Object.values(this.profileContact()).some(Boolean) ? 'From your LFX profile.' : ''
  );
  /** The one company suggestion is the profile's; any other can be typed. */
  protected readonly companyOptions = computed(() => (this.mode() === 'self' ? [this.profileContact()['company']?.trim() ?? ''].filter(Boolean) : []));
  protected readonly countryOptions = this.initCountryOptions();
  protected readonly selectedTicket = computed<EventServiceFormTicket | null>(() => {
    const id = this.selectedTicketId();
    return this.ticketOptions().find((o) => o.key === id)?.ticket ?? null;
  });
  protected readonly isPaidTicket = computed(() => this.selectedTicket()?.registration === 'cvent');
  /** The code to submit: set only when the service says it brings the selected ticket to zero. */
  private readonly coveringCode = computed(() => this.discount.codeFor(this.selectedTicket()));
  /** A paid ticket is registered for here only with a code that brings it to zero. */
  protected readonly needsPayment = computed(() => this.isPaidTicket() && !this.coveringCode());
  /** Paying in LFX is on (#8131). */
  protected readonly paymentsEnabled = signal(false);
  /** The ticket the server said cannot be paid for here, which is then bought on Cvent. */
  private readonly unpayableTicket = signal<string | null>(null);
  /** A paid ticket for oneself, with no code in play, is paid for here. */
  protected readonly paysHere = computed(
    () =>
      this.paymentsEnabled() &&
      this.needsPayment() &&
      this.mode() === 'self' &&
      this.unpayableTicket() !== this.selectedTicketId() &&
      ['none', 'free_ticket'].includes(this.discountView().kind)
  );
  protected readonly showDiscount = computed(() => this.discount.enabled() && (this.form()?.tickets ?? []).some((t) => t.registration === 'cvent'));
  protected readonly discountView = computed<EventRegisterDiscountView>(() =>
    this.discount.view(
      this.selectedTicket(),
      (fee) => this.formatFee(fee),
      (url) => this.withTracking(url) ?? this.paidHandoffUrl()
    )
  );
  /** The confirmation is of a registration with a code, and whether it has waited long enough to say the code is still being applied. */
  protected readonly applyingCode = signal(false);
  /** Everything the question markup reads, built once per form or validation pass instead of calling methods during change detection. */
  protected readonly questionViews = computed(() =>
    (this.form()?.questions ?? [])
      .map((question, index) => ({
        question,
        trackId: `${this.formVersion()}:${question.id}`,
        index,
        key: this.qKey(index),
        // For the text questions; `applyForm` rebuilds the controls before it sets the form.
        control: this.answersGroup.controls[this.qKey(index)] as FormControl<string>,
        label: `${question.text}${question.required ? ' *' : ''}`,
        choices: question.choices.map((choice, j) => ({ text: choice.text, key: this.choiceKey(index, j) })),
        link: toSafeHttpsUrl(question.link)?.toString() ?? null,
        invalid: this.fieldErrors().has(question.id),
        errorId: `event-register-error-${index}`,
        errorText: this.fieldMessages()[question.id] ?? (question.required ? 'This question is required.' : 'Please check this answer.'),
        submitting: this.view() === 'submitting',
      }))
      .filter((view) => !this.isConsent(view.question))
  );
  /** The confirmation box, shown when the form has a required consent, with the https links those consents carry. */
  protected readonly consentView = computed(() => {
    const consents = (this.form()?.questions ?? []).filter((q) => this.isConsent(q));
    if (consents.length === 0) {
      return null;
    }
    return {
      links: consents.flatMap((q) => {
        const link = toSafeHttpsUrl(q.link);
        return link ? [{ id: q.id, text: q.text.replace(/\s+/g, ' ').trim(), link: link.toString() }] : [];
      }),
      invalid: this.fieldErrors().has(EVENT_REGISTER_CONSENT_KEY),
      errorText: this.fieldMessages()[EVENT_REGISTER_CONSENT_KEY] ?? EVENT_REGISTER_CONSENT_REQUIRED_MESSAGE,
    };
  });
  /** Link for a paid ticket: the service's Cvent page with the campaign parameters kept. The sign-in hop is Cvent's / LFX's own. */
  protected readonly paidHandoffUrl = computed<string | null>(() => {
    const raw = this.selectedTicket()?.registration_url;
    if (!raw) {
      return null;
    }
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:') {
        return null;
      }
      for (const [key, value] of Object.entries(this.attribution)) {
        url.searchParams.set(key, value);
      }
      return url.toString();
    } catch {
      return null;
    }
  });

  /** Where "Continue on Cvent" goes: the code's own page when it leaves money to pay, else the ticket's. */
  protected readonly handoffUrl = computed<string | null>(() => {
    const view = this.discountView();
    return view.kind === 'pay_on_cvent' ? view.url : this.paidHandoffUrl();
  });
  /**
   * The code to take to the event site, shown with Copy on the form and after a submit that ends there, unless the service judged it unusable.
   * The "not available in LFX yet" view shows nothing: no setup said this person has discount codes on.
   */
  protected readonly siteCode = computed(() => {
    const view = this.discountView();
    if (view.kind === 'pay_on_cvent' || view.kind === 'message') {
      return view.code;
    }
    return view.kind === 'free_with_code' && this.fallbackUrl() ? this.discount.appliedCode() : '';
  });
  /** The Summary card: the chosen ticket, the code that counts towards it and what is left to pay. */
  protected readonly summary = this.initSummary();

  private readonly attribution = this.readAttribution();
  /** One per attempt: reused when the same submission is retried, replaced when the person edits or the service rejected the attempt. */
  private idempotencyKey: string | null = null;
  /** The checkout's id of this attempt, replaced when the person edits. */
  private draftId: string | null = null;
  /** The code the key above was first sent with: the service refuses a key repeated with another one. */
  private idempotencyCode: string | null = null;
  private contactSeeded = false;
  /**
   * The reload a discount check asked for, held so a check that keeps saying the form changed reloads it once per applied code. A new code drops it,
   * so an earlier code's late reload cannot release a later one's.
   */
  private discountReload: object | null = null;
  /** The last link code read, and the event it came with. */
  private linkCode: { slug: string; code: string } | null = null;
  /** A new link code arrived while the form was not editable: it is checked when the form returns. */
  private lateLinkCode = false;
  /** Bumped each time the page opens an event; a response or poll that belongs to an earlier one is dropped. */
  private generation = 0;
  /** The generation whose submission the payment step was last given. */
  private payGeneration = 0;

  public constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.destroyed.set(true));
    this.hideLauncherBehindBar(destroyRef);
    // Any edit starts a new attempt (a new Idempotency-Key). While a submit is in flight the controls are disabled, and a programmatic change
    // must not drop the key of the request that is on the wire.
    this.registration.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      if (this.view() === 'submitting') {
        return;
      }
      if (this.mode() !== this.modeGroup.controls.mode.value) {
        this.switchMode(this.modeGroup.controls.mode.value);
      }
      this.contactValues.set(this.activeContact().getRawValue());
      const ticketChanged = this.selectedTicketId() !== this.ticketGroup.controls.ticket.value;
      this.selectedTicketId.set(this.ticketGroup.controls.ticket.value);
      this.idempotencyKey = null;
      this.draftId = null;
      if (ticketChanged) {
        void this.checkDiscount();
      }
    });
    // Re-read the slug from the route params so a reused component (`/events/a/register` -> `/events/b/register`) loads the new event.
    this.route.paramMap
      .pipe(
        map((params) => params.get('slug') ?? ''),
        distinctUntilChanged(),
        takeUntilDestroyed(destroyRef)
      )
      .subscribe((slug) => {
        // "Register a colleague" (#7814) opens the form for someone else.
        const forOther = this.route.snapshot.queryParamMap.get(EVENT_REGISTER_FOR_PARAM) === EVENT_REGISTER_FOR_OTHER;
        this.openEvent(slug, forOther ? { mode: 'other', otherOnly: true } : undefined);
      });
    // A new `?code=` on the event already open. One that comes with another event is read by `openEvent`: the router publishes query
    // parameters before path parameters, and the snapshot already names the new event.
    this.route.queryParamMap
      .pipe(
        map((params) => params.get(EVENT_REGISTER_DISCOUNT_CODE_PARAM)),
        distinctUntilChanged(),
        skip(1),
        filter((code) => !!code && this.route.snapshot.paramMap.get('slug') === this.slug()),
        takeUntilDestroyed(destroyRef)
      )
      .subscribe(() => {
        this.discountReload = null;
        this.discount.forget();
        this.discount.prefill(this.takeLinkCode());
        if (this.view() === 'form') {
          void this.checkDiscount();
        } else {
          this.lateLinkCode = true;
        }
      });
  }

  /** The service keys a ticket by the registration type AND admission item pair; an admission item alone is not unique. */
  protected ticketKey(ticket: EventServiceFormTicket): string {
    return `${ticket.registration_type_id}:${ticket.admission_item_id}`;
  }

  protected clearChoice(index: number): void {
    if (this.view() === 'submitting') {
      return; // a plain button is not covered by disabling the form
    }
    this.answersGroup.controls[this.qKey(index)]?.setValue(null);
  }

  protected askToCancel(): void {
    if (this.view() === 'registered' && this.canCancel() && !this.cancelling()) {
      this.cancelNotice.set(null);
      this.confirmingCancel.set(true);
    }
  }

  protected keepRegistration(): void {
    if (!this.cancelling()) {
      this.confirmingCancel.set(false);
    }
  }

  /**
   * Cancels the registration shown. 200 `cancelled` shows the cancelled view; 202 (Cvent accepted it but does not show it yet) keeps the
   * registration on screen and says it is being confirmed, since the service keeps it confirmed until Cvent shows the cancellation. A refusal
   * says why, with the event site's link for one that is cancelled there.
   */
  protected async cancelRegistration(): Promise<void> {
    const uid = this.registrationUid();
    if (this.view() !== 'registered' || !this.canCancel() || !this.confirmingCancel() || !uid || this.cancelling()) {
      return;
    }
    this.cancelling.set(true);
    this.cancelNotice.set(null);
    const generation = this.generation;
    try {
      const result = await firstValueFrom(
        this.http.delete<EventServiceRegistrationStatus>(`/api/events/${encodeURIComponent(this.slug())}/register/${encodeURIComponent(uid)}`)
      );
      if (generation !== this.generation) {
        return;
      }
      this.confirmingCancel.set(false);
      if (result.status === 'cancelled') {
        this.confirmationNumber.set(null);
        this.registeredTicketName.set(null);
        this.details.set(null);
        this.registrationUid.set(null);
        this.canCancel.set(false);
        this.setView('cancelled');
        return;
      }
      this.canCancel.set(false);
      this.cancelNotice.set('Your cancellation was sent and is being confirmed. Check this page again in a few minutes.');
    } catch (error) {
      if (generation !== this.generation) {
        return;
      }
      this.confirmingCancel.set(false);
      const body = error instanceof HttpErrorResponse && error.error && typeof error.error === 'object' ? (error.error as Record<string, unknown>) : {};
      const code = typeof body['code'] === 'string' ? body['code'] : '';
      if (EVENT_REGISTER_CANCEL_REFUSAL_CODES.includes(code)) {
        // A permanent refusal: asking again would be refused again.
        this.canCancel.set(false);
      }
      if (typeof body['fallback_url'] === 'string') {
        this.fallbackUrl.set(this.withTracking(body['fallback_url']));
      }
      this.cancelNotice.set(EVENT_REGISTER_CANCEL_ERROR_MESSAGES[code] ?? this.messageFor(error));
    } finally {
      if (generation === this.generation) {
        this.cancelling.set(false);
      }
    }
  }

  /** From the cancelled view: the page starts over for the same event, which shows the form when registration is open. */
  protected registerAgain(): void {
    this.openEvent(this.slug());
  }

  /** From "You're registered": the form again, for someone else only. */
  protected registerSomeoneElse(): void {
    this.openEvent(this.slug(), { mode: 'other', otherOnly: true });
  }

  /** After registering someone: an empty form for the next person. */
  protected registerAnother(): void {
    this.openEvent(this.slug(), { mode: 'other', otherOnly: this.otherOnly() });
  }

  /** Enter or the step's primary button: the next step, or registering on the last one. */
  protected advance(): void {
    if (this.step() < this.steps.length - 1) {
      this.next();
      return;
    }
    void this.submit();
  }

  /** Moves on only when this step's own fields are fine; the other steps are checked when they are left, and all of them on submit. */
  protected next(): void {
    const form = this.form();
    const step = this.step();
    if (this.view() !== 'form' || !form || step >= this.steps.length - 1) {
      return;
    }
    const problems = Object.fromEntries(Object.entries(this.validate(form)).filter(([key]) => this.stepOf(key) === step));
    this.fieldErrors.set(new Set(Object.keys(problems)));
    this.fieldMessages.set(problems);
    if (Object.keys(problems).length > 0) {
      this.activeContact().markAllAsTouched();
      this.errorMessage.set(EVENT_REGISTER_INVALID_FIELDS_MESSAGE);
      return;
    }
    // While Register is held back (locked, or cooling down) the message saying why must outlast a trip back and forth.
    if (!this.locked() && !this.cooldown()) {
      this.errorMessage.set(null);
    }
    this.goToStep(step + 1);
  }

  /**
   * A combobox's list is an overlay on <body>, outside the page's Session Replay mask, and it holds the profile's company and whatever is
   * typed: it is hidden, and its row clicks renamed, each time it opens.
   */
  protected maskPickerList(open: boolean, key: string, name: string): void {
    if (!open) {
      return;
    }
    afterNextRender(
      () => {
        const listId = this.host.querySelector(`[data-testid="event-register-contact-${key}"] input`)?.getAttribute('aria-controls');
        const panel = listId ? document.getElementById(listId)?.closest('.ui-combobox-panel') : null;
        panel?.setAttribute('data-dd-privacy', 'hidden');
        panel?.setAttribute('data-dd-action-name', name);
      },
      { injector: this.injector }
    );
  }

  /** Shows a step and moves focus to its first card's heading. */
  protected goToStep(index: number): void {
    if (this.view() !== 'form' || index < 0 || index >= this.steps.length || index === this.step()) {
      return;
    }
    // It speaks of fields on the step being left.
    if (this.errorMessage() === EVENT_REGISTER_INVALID_FIELDS_MESSAGE) {
      this.errorMessage.set(null);
    }
    this.step.set(index);
    afterNextRender(() => this.focusStepHeading(), { injector: this.injector });
  }

  protected applyDiscount(): void {
    if (this.view() !== 'form') {
      return;
    }
    this.errorMessage.set(null);
    this.discountReload = null;
    this.discount.apply();
    void this.checkDiscount();
  }

  protected async submit(): Promise<void> {
    const form = this.form();
    const ticket = this.selectedTicket();
    const discountCode = this.coveringCode();
    if (this.view() !== 'form' || this.cooldown() || this.locked() || !form || !ticket || (ticket.registration !== 'native' && !discountCode)) {
      return;
    }
    if (!this.checkForm(form)) {
      return;
    }
    this.setView('submitting');
    if (discountCode !== this.idempotencyCode) {
      this.idempotencyKey = null;
      this.idempotencyCode = discountCode;
    }
    this.idempotencyKey ??= crypto.randomUUID();

    const submission = this.submission(form, ticket);
    const generation = this.generation;
    const forOther = this.mode() === 'other';
    const attendee = forOther ? { attendeeEmail: this.attendeeGroup.controls['email'].value.trim() } : {};
    this.attendeeName.set(forOther ? (submission.contact['first_name'] ?? '') : '');

    try {
      const result = await firstValueFrom(
        this.http.post<EventServiceRegistrationStatus>(
          `/api/events/${encodeURIComponent(this.slug())}/register${forOther ? '/on-behalf' : ''}`,
          {
            ...attendee,
            ...submission,
            ...(discountCode ? { discountCode } : {}),
          },
          { headers: { 'Idempotency-Key': this.idempotencyKey } }
        )
      );
      if (generation !== this.generation) {
        return; // the page moved to another event while this was on the wire
      }
      await this.follow(result, !!discountCode);
    } catch (error) {
      if (generation === this.generation) {
        this.handleSubmitError(error, !!discountCode);
      }
    }
  }

  /** What the Pay button sends: the checked submission, or null with the problems shown. */
  protected readonly paymentRequest = (): EventCheckoutRequest | null => {
    const form = this.form();
    const ticket = this.selectedTicket();
    if (this.view() !== 'form' || this.cooldown() || this.locked() || !form || !ticket || !this.paysHere() || !this.checkForm(form)) {
      return null;
    }
    this.draftId ??= crypto.randomUUID();
    this.payGeneration = this.generation;
    return { registrationDraftId: this.draftId, ...this.submission(form, ticket) };
  };

  /** While a checkout starts, the form is held as a submit holds it. */
  protected onPayBusy(busy: boolean): void {
    if (this.payGeneration !== this.generation) {
      return; // the page moved to another event while checkout was starting
    }
    this.setView(busy ? 'submitting' : 'form');
  }

  protected onCheckoutFailed(error: unknown): void {
    if (this.payGeneration !== this.generation) {
      return;
    }
    // A hold that was refused is over: the next press is a new one.
    this.draftId = null;
    const http = error instanceof HttpErrorResponse ? error : null;
    if (http?.status === 404 || http?.error?.code === 'not_payable') {
      this.unpayableTicket.set(this.selectedTicketId());
      this.errorMessage.set(EVENT_REGISTER_PAYMENT_ELSEWHERE_MESSAGE);
      return;
    }
    this.handleSubmitError(error, false);
  }

  /** Validates every step, showing the first one with a problem. */
  private checkForm(form: EventServiceRegistrationForm): boolean {
    const problems = this.validate(form);
    this.fieldErrors.set(new Set(Object.keys(problems)));
    this.fieldMessages.set(problems);
    if (Object.keys(problems).length > 0) {
      // A reloaded form can leave a problem on a step already passed: show the first one that has any.
      this.goToStep(Math.min(...Object.keys(problems).map((key) => this.stepOf(key))));
      this.errorMessage.set(EVENT_REGISTER_INVALID_FIELDS_MESSAGE);
      return false;
    }
    this.errorMessage.set(null);
    return true;
  }

  private submission(form: EventServiceRegistrationForm, ticket: EventServiceFormTicket) {
    const answers: EventServiceAnswer[] = form.questions
      .map((q, i) => ({ question_id: q.id, values: this.answerValues(q, i) }))
      .filter((a) => a.values.length > 0);
    // Every contact field is on screen and prefilled. The service uses a submitted contact as is (it does not merge the profile back in), so a field the person cleared stays cleared.
    // The service requires literal uppercase codes, and a state without a country means the US default, so both are normalized here.
    const contact: Record<string, string> = Object.fromEntries(
      EVENT_REGISTER_CONTACT_FIELDS.filter((f) => f.key !== 'region_code' || this.isUs())
        .map((f) => {
          const value = (this.activeContact().controls[f.key].value ?? '').trim();
          return [f.key, f.key === 'region_code' || f.key === 'country_code' ? value.toUpperCase() : value] as const;
        })
        .filter(([, value]) => value !== '')
    );
    if (contact['region_code'] && !contact['country_code']) {
      contact['country_code'] = 'US';
    }
    return {
      registrationTypeId: ticket.registration_type_id,
      admissionItemId: ticket.admission_item_id,
      formRevision: form.form_revision,
      answers,
      contact,
      ...(Object.keys(this.attribution).length > 0 ? { attribution: this.attribution } : {}),
    };
  }

  /** Back from Stripe: waits for the webhook to finish the registration, then shows what came of it. */
  private async followPayment(sessionId: string, generation: number): Promise<void> {
    this.setView('confirming');
    const started = Date.now();
    let status: EventCheckoutStatusResponse['status'] = 'pending';
    while (!this.destroyed() && generation === this.generation) {
      try {
        status = (await firstValueFrom(this.payments.getCheckoutStatus(this.slug(), sessionId))).status;
      } catch (error) {
        if (this.destroyed() || generation !== this.generation) {
          return;
        }
        // Not this person's checkout: the page shows the event as it stands.
        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.keepPaymentSession(null);
          void this.load(generation);
          return;
        }
        // Signed out or not allowed right now says nothing about the payment: the reference is kept for the next visit.
        if (error instanceof HttpErrorResponse && [401, 403].includes(error.status)) {
          this.errorMessage.set(this.messageFor(error));
          this.setView('error');
          return;
        }
      }
      if (generation !== this.generation) {
        return;
      }
      const elapsed = Date.now() - started;
      if (status !== 'pending' || elapsed >= EVENT_REGISTER_POLL_TOTAL_MS) {
        break;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, elapsed < EVENT_REGISTER_POLL_FAST_WINDOW_MS ? EVENT_REGISTER_POLL_FAST_MS : EVENT_REGISTER_POLL_SLOW_MS)
      );
    }
    if (this.destroyed() || generation !== this.generation) {
      return;
    }
    // Anything unsettled or waiting on an operator is kept, so a reload follows the same payment instead of offering another.
    if (status === 'registered' || status === 'refunded') {
      this.keepPaymentSession(null);
    }
    if (status === 'registered') {
      await this.showPaidRegistration(generation);
      return;
    }
    // This payment did not register them, but another may have: an existing registration is shown instead of the failure.
    if (status !== 'pending' && ((await this.showExistingRegistration(generation)) || generation !== this.generation)) {
      return;
    }
    const messages = {
      refunding: EVENT_REGISTER_PAYMENT_REFUNDED_MESSAGE,
      refunded: EVENT_REGISTER_PAYMENT_REFUNDED_MESSAGE,
      attention: EVENT_REGISTER_PAYMENT_ATTENTION_MESSAGE,
      pending: EVENT_REGISTER_PAYMENT_UNCONFIRMED_MESSAGE,
    };
    this.errorMessage.set(messages[status]);
    this.setView('error');
  }

  /** The normal success of a registration: the setup's "registered" answer, or the plain confirmation where the lookup is off. */
  private async showPaidRegistration(generation: number): Promise<void> {
    if (!(await this.showExistingRegistration(generation)) && generation === this.generation) {
      this.setView('confirmed');
    }
  }

  /** Shows the registration the setup lookup reports, if it reports one. */
  private async showExistingRegistration(generation: number): Promise<boolean> {
    try {
      const state = await firstValueFrom(this.http.get<EventRegisterPageState>(this.setupUrl()));
      if (generation === this.generation && state.kind === 'registered') {
        this.keepPaymentSession(null);
        this.applyState(state);
        return true;
      }
    } catch {
      // No answer: what the checkout reported stands.
    }
    return false;
  }

  private initContactCards() {
    return computed(() => {
      const fields = EVENT_REGISTER_CONTACT_FIELDS.map((field) => ({
        ...field,
        error: this.fieldErrors().has(field.key) ? (this.fieldMessages()[field.key] ?? '') : '',
        wide: field.key === 'address1' || field.key === 'address2',
      }));
      return {
        details: fields.filter((f) => !EVENT_REGISTER_ADDRESS_FIELD_KEYS.includes(f.key)),
        address: EVENT_REGISTER_ADDRESS_FIELD_KEYS.flatMap((key) => fields.filter((f) => f.key === key)),
      };
    });
  }

  /**
   * The countries by name, valued by their 2-letter code. A prefilled value that is not exactly a code (lowercase, or unknown) gets an option of its
   * own, so the field shows what will be sent rather than looking empty.
   */
  private initCountryOptions() {
    return computed(() => {
      const current = this.contactValues()['country_code'] ?? '';
      const options = COUNTRIES.map((country) => ({ value: country.value as string, label: country.label as string }));
      if (!current) {
        return options;
      }
      // The field has no clear button and the country is optional, so a picked one can be taken back.
      const none = { value: '', label: 'None' };
      if (options.some((option) => option.value === current)) {
        return [none, ...options];
      }
      const code = current.trim().toUpperCase();
      const match = options.find((option) => option.value === code);
      return match
        ? [none, ...options.map((option) => (option === match ? { value: current, label: option.label } : option))]
        : [none, { value: current, label: current }, ...options];
    });
  }

  private initSummary() {
    return computed(() => {
      const ticket = this.selectedTicket();
      const view = this.discountView();
      const owed = view.kind === 'pay_on_cvent' ? view : null;
      let total = 'Free';
      if (ticket && this.needsPayment()) {
        total = owed?.due ?? this.formatFee(ticket.fee);
      }
      return { ticket: ticket?.name ?? '', code: owed?.code ?? this.coveringCode(), total, owesAfterCode: !!owed };
    });
  }

  /** The step a validation problem is on: contact fields are on "Your details", answers and the consent box on the last one. */
  private stepOf(key: string): number {
    return key === 'email' || EVENT_REGISTER_CONTACT_FIELDS.some((field) => field.key === key) ? 1 : 2;
  }

  /** Answers, consents and corrections belong to the person they were given for, so they do not follow a change of who that is. */
  private switchMode(mode: EventRegisterMode): void {
    this.mode.set(mode);
    this.answersGroup.reset({}, { emitEvent: false });
    this.consentGroup.reset({ agree: false }, { emitEvent: false });
    this.fieldErrors.set(new Set());
    this.fieldMessages.set({});
    this.errorMessage.set(null);
    this.fallbackUrl.set(null);
  }

  private focusStepHeading(): void {
    const heading = this.host.querySelector<HTMLElement>('[data-testid="event-register-content"] h2');
    if (!heading) {
      return;
    }
    // The card's heading is not focusable by itself; only a step change moves focus to it.
    heading.setAttribute('tabindex', '-1');
    // To the top first: the sticky header would cover a heading merely scrolled into view.
    document.documentElement.scrollTop = 0;
    heading.focus({ preventScroll: true });
  }

  private feeLabel(ticket: EventServiceFormTicket): string {
    return ticket.fee.amount_minor === 0 ? 'Free' : this.formatFee(ticket.fee);
  }

  private formatFee(fee: EventServiceFormTicket['fee']): string {
    const format = new Intl.NumberFormat('en-US', { style: 'currency', currency: fee.currency });
    const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
    return format.format(fee.amount_minor / 10 ** digits);
  }

  /** Checks the applied code against the selected ticket; a form that changed underneath is reloaded. */
  private async checkDiscount(): Promise<void> {
    const generation = this.generation;
    const ticket = this.selectedTicket();
    const answer = await this.discount.check(ticket);
    // A late answer never pulls the page out of a submission, or speaks for a ticket the person has left.
    const stillWanted = (): boolean => this.view() === 'form' && this.selectedTicket() === ticket;
    if (answer === 'form_changed' && generation === this.generation && stillWanted() && !this.discountReload) {
      const reload = {};
      this.discountReload = reload;
      if (await this.reloadFormKeepingAnswers(stillWanted)) {
        this.errorMessage.set('The event form changed. Please review your answers and submit again.');
      } else if (this.discountReload === reload) {
        this.discountReload = null; // the person moved on, or the read failed: it may be asked for again
        if (this.view() === 'form' && !stillWanted()) {
          void this.checkDiscount(); // the ticket picked meanwhile may have asked while this reload was in flight
        }
      }
    }
  }

  /**
   * The register link's `?code=`, taken out of the address bar as soon as it is read, so it is not copied, shared or recorded with the page.
   * A full page load has already had it taken out before the app started (`main.ts`); this page keeps it for the event, so starting over
   * ("Register another") fills it in again. The server render leaves the URL alone.
   */
  private takeLinkCode(): string | null {
    const code = this.route.snapshot.queryParamMap.get(EVENT_REGISTER_DISCOUNT_CODE_PARAM);
    if (code !== null && this.isBrowser) {
      const [path, query = ''] = this.location.path().split('?');
      const params = new URLSearchParams(query);
      params.delete(EVENT_REGISTER_DISCOUNT_CODE_PARAM);
      // The router keeps its navigation id in the history state.
      this.location.replaceState(path, params.toString(), this.location.getState());
    }
    const slug = this.slug();
    const found = code ?? (this.isBrowser ? takeRegisterLinkCode(slug) : null);
    if (found !== null) {
      this.linkCode = { slug, code: found };
    }
    return this.linkCode?.slug === slug ? this.linkCode.code : null;
  }

  /**
   * The Checkout Session Stripe sent the person back from, taken out of the address bar and kept for this tab until its outcome is known, so a reload
   * follows it rather than offering to pay again.
   */
  private takePaymentReturn(): string | null {
    if (!this.isBrowser) {
      return null;
    }
    const params = this.route.snapshot.queryParamMap;
    const sessionId = params.get('session_id');
    const [path, query = ''] = this.location.path().split('?');
    const left = new URLSearchParams(query);
    // A route reused for register-again still has the params in its snapshot, but no longer in the address.
    if (params.get('payment') !== 'success' || !sessionId || !left.has('session_id')) {
      // A kept checkout is the payer's own: a colleague's form is not replaced by it.
      return this.mode() === 'other' ? null : this.keptPaymentSession();
    }
    left.delete('payment');
    left.delete('session_id');
    this.location.replaceState(path, left.toString(), this.location.getState());
    this.keepPaymentSession(sessionId);
    return sessionId;
  }

  private keptPaymentSession(): string | null {
    try {
      return sessionStorage.getItem(`${EVENT_REGISTER_PAYMENT_SESSION_STORAGE_PREFIX}${this.slug()}`);
    } catch {
      return null;
    }
  }

  private keepPaymentSession(sessionId: string | null): void {
    const key = `${EVENT_REGISTER_PAYMENT_SESSION_STORAGE_PREFIX}${this.slug()}`;
    try {
      if (sessionId) {
        sessionStorage.setItem(key, sessionId);
      } else {
        sessionStorage.removeItem(key);
      }
    } catch {
      // Storage is blocked: only a reload loses the reference.
    }
  }

  /** Enabling or disabling the whole form is what blocks edits while a submit is in flight. */
  private setView(view: EventRegisterPageView): void {
    const previous = this.view();
    this.view.set(view);
    // Back on the form after a failed confirmation: its message is beside the submit button, below the scroll reset above.
    if (this.isBrowser && view === 'form' && previous === 'confirming') {
      afterNextRender(() => this.host.querySelector('[data-testid="event-register-error"]')?.scrollIntoView?.({ block: 'center' }), {
        injector: this.injector,
      });
    }
    // The submit button is at the bottom of the form: the outcome must not open scrolled past its own heading.
    if (this.isBrowser && (view === 'confirming' || view === 'confirmed')) {
      document.documentElement.scrollTop = 0;
    }
    if (view === 'submitting') {
      this.registration.disable({ emitEvent: false });
    } else if (this.locked()) {
      this.registration.disable({ emitEvent: false });
    } else {
      this.registration.enable({ emitEvent: false });
    }
    if (view === 'form' && this.lateLinkCode) {
      this.lateLinkCode = false;
      void this.checkDiscount();
    }
  }

  /** Starts over for an event: nothing from the previous one (form, answers, errors, a registration, a pending poll) may show on this one. */
  private openEvent(slug: string, { mode, otherOnly }: { mode: EventRegisterMode; otherOnly: boolean } = { mode: 'self', otherOnly: false }): void {
    // "Register a colleague" and "Register again" keep the event's header; another event reads its own.
    const readLook = this.eventLook && !(slug === this.slug() && this.look()?.event);
    this.generation += 1;
    this.slug.set(slug);
    this.form.set(null);
    this.step.set(0);
    this.selectedTicketId.set('');
    this.cooldown.set(false);
    this.locked.set(false);
    this.fieldErrors.set(new Set());
    this.fieldMessages.set({});
    this.errorMessage.set(null);
    this.fallbackUrl.set(null);
    this.confirmationNumber.set(null);
    this.registeredTicketName.set(null);
    this.details.set(null);
    this.registrationUid.set(null);
    this.canCancel.set(false);
    this.confirmingCancel.set(false);
    this.cancelling.set(false);
    this.cancelNotice.set(null);
    this.idempotencyKey = null;
    this.idempotencyCode = null;
    this.draftId = null;
    this.paymentsEnabled.set(false);
    this.unpayableTicket.set(null);
    this.modeGroup.controls.mode.setValue(mode, { emitEvent: false });
    this.mode.set(mode);
    this.otherOnly.set(otherOnly);
    this.registerOthers.set(false);
    this.attendeeName.set('');
    this.attendeeGroup.reset(undefined, { emitEvent: false });
    this.contactValues.set(this.activeContact().getRawValue());
    this.applyingCode.set(false);
    this.discountReload = null;
    this.lateLinkCode = false;
    this.discount.reset(slug);
    // The form has not arrived yet, so the code is checked when it does.
    this.discount.prefill(this.takeLinkCode());
    this.setView('loading');
    // The header is read whichever way the page opens, a return from paying included.
    if (readLook) {
      void this.loadLook(slug);
    }
    const sessionId = this.takePaymentReturn();
    if (sessionId) {
      void this.followPayment(sessionId, this.generation);
      return;
    }
    void this.load(this.generation);
  }

  /** The event header's read. Best effort: without it the page keeps its plain header. */
  private async loadLook(slug: string): Promise<void> {
    this.look.set(null);
    try {
      const look = await firstValueFrom(this.http.get<EventRegisterLook>(`/api/events/${encodeURIComponent(slug)}/register/look`));
      if (slug === this.slug()) {
        this.look.set(look);
      }
    } catch {
      // Nothing to add: registering does not depend on it.
    }
  }

  private initEventSummary() {
    return computed(() => {
      const event = this.look()?.event;
      const details = this.details();
      const start = event?.start ?? details?.startDate;
      const name = event?.name ?? details?.eventName ?? '';
      return {
        name: withEventYear(name, start, event?.timezone ?? details?.timezone),
        dates: formatPublicEventDayRange(event ?? { start, end: details?.endDate, timezone: details?.timezone }),
        venue: [event?.venue_name, event?.city].filter(Boolean).join(', '),
        color: readableEventColor(event?.menu_color),
      };
    });
  }

  /** On a phone the event look pins its buttons to the foot of the screen, where the support launcher would cover them. */
  private hideLauncherBehindBar(destroyRef: DestroyRef): void {
    if (!this.eventLook) return;
    const overlayState = inject(OverlayStateService);
    const phone = injectIsMobileViewport('(max-width: 767px)');
    toObservable(computed(() => phone() && this.showsForm()))
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((shown) => overlayState.stickyBarVisible.set(shown));
    destroyRef.onDestroy(() => overlayState.stickyBarVisible.set(false));
  }

  private async load(generation: number): Promise<void> {
    try {
      const state = await firstValueFrom(this.http.get<EventRegisterPageState>(this.setupUrl()));
      if (generation === this.generation) {
        this.applyState(state);
      }
    } catch (error) {
      if (generation === this.generation) {
        this.errorMessage.set(this.messageFor(error));
        this.setView('error');
      }
    }
  }

  private setupUrl(): string {
    const query = this.mode() === 'other' ? `?for=${EVENT_REGISTER_FOR_OTHER}` : '';
    return `/api/events/${encodeURIComponent(this.slug())}/register/setup${query}`;
  }

  /** Shows what the setup says; also used after a form_changed reload, where the person may now be registered or the event closed. */
  private applyState(state: EventRegisterPageState): void {
    switch (state.kind) {
      case 'registered':
        this.confirmationNumber.set(state.confirmationNumber);
        this.registeredTicketName.set(state.ticketName ?? null);
        this.details.set(state);
        this.registrationUid.set(state.registrationUid ?? null);
        this.canCancel.set(state.canCancel === true && !!state.registrationUid);
        this.registerOthers.set(state.registerOthers === true);
        this.setView('registered');
        return;
      case 'unavailable':
        this.fallbackUrl.set(this.withTracking(state.fallbackUrl));
        this.setView('unavailable');
        return;
      case 'form': {
        this.registerOthers.set(state.registerOthers === true);
        this.discount.enabled.set(state.discountCodes === true);
        this.paymentsEnabled.set(state.payments === true);
        this.discount.forget();
        this.applyForm(state.form);
        this.setView('form');
        void this.checkDiscount();
        return;
      }
    }
  }

  /** Rebuilds the controls for a (re)loaded form, keeping what the person typed only where it is still valid for the new form. */
  private applyForm(next: EventServiceRegistrationForm): void {
    // A consent's answer comes from the confirmation box, never kept for its question: a consent that turns optional starts unticked.
    const previous = new Map(
      (this.form()?.questions ?? []).flatMap((q, i) => (this.isConsent(q) ? [] : [[q.id, { type: q.type, values: this.answerValues(q, i) }] as const]))
    );
    const previousTicket = this.selectedTicketId();
    // Agreement covers the consents the person saw, their links and agreement text included: a form whose consents changed asks again.
    const consentIds = (questions: EventServiceFormQuestion[]): string =>
      JSON.stringify(questions.filter((q) => this.isConsent(q)).map((q) => [q.id, q.text, q.link ?? '', q.choices[0]?.text ?? '']));
    if (consentIds(this.form()?.questions ?? []) !== consentIds(next.questions)) {
      this.consentGroup.controls.agree.setValue(false, { emitEvent: false });
    }

    Object.keys(this.answersGroup.controls).forEach((name) => this.answersGroup.removeControl(name));
    this.formVersion.update((v) => v + 1);
    next.questions.forEach((question, i) => {
      const old = previous.get(question.id);
      // A kept answer must still be a choice the question offers, and the question type must be the one it was typed against.
      const kept = old && old.type === question.type ? old.values : [];
      const values = question.choices.length > 0 ? kept.filter((v) => question.choices.some((c) => c.text === v)) : kept;
      if (this.isConsent(question)) {
        return; // answered by the confirmation box
      }
      if (question.type === 'MultiChoice') {
        question.choices.forEach((choice, j) => this.answersGroup.addControl(this.choiceKey(i, j), new FormControl(values.includes(choice.text))));
      } else if (question.type === 'SingleChoice') {
        this.answersGroup.addControl(this.qKey(i), new FormControl(values[0] ?? null));
      } else {
        this.answersGroup.addControl(this.qKey(i), new FormControl(values[0] ?? ''));
      }
    });

    // The form for someone else carries no contact, so it never seeds the caller's own fields.
    if (!this.contactSeeded && this.mode() === 'self') {
      this.contactSeeded = true;
      for (const field of EVENT_REGISTER_CONTACT_FIELDS) {
        this.contactGroup.controls[field.key].setValue(next.contact?.[field.key] ?? '', { emitEvent: false });
      }
      this.profileContact.set(this.contactGroup.getRawValue());
      this.contactValues.set(this.activeContact().getRawValue());
    }

    this.form.set(next);
    const keep = next.tickets.some((t) => this.ticketKey(t) === previousTicket);
    const preferred = next.tickets.find((t) => t.registration === 'native') ?? next.tickets[0];
    const fallback = preferred ? this.ticketKey(preferred) : '';
    const key = keep ? previousTicket : fallback;
    this.ticketGroup.controls.ticket.setValue(key, { emitEvent: false });
    this.selectedTicketId.set(key);
  }

  /**
   * A required consent, as the event service lists one: a MultiChoice question whose only choice is the agreement, such as "I agree", that the
   * event's configuration marks required. An optional one-choice question (an opt-in, or any other single checkbox) keeps its own checkbox.
   */
  private isConsent(question: EventServiceFormQuestion): boolean {
    return question.required && question.type === 'MultiChoice' && question.choices.length === 1;
  }

  private qKey(index: number): string {
    return `q${index}`;
  }

  private choiceKey(index: number, choice: number): string {
    return `q${index}_c${choice}`;
  }

  /** What the person answered, as the service wants it: text as typed (blank is no answer), the chosen text, or every ticked choice text. */
  private answerValues(question: EventServiceFormQuestion, index: number): string[] {
    if (this.isConsent(question)) {
      return this.consentGroup.controls.agree.value ? [question.choices[0].text] : [];
    }
    if (question.type === 'MultiChoice') {
      return question.choices.filter((_, j) => this.answersGroup.controls[this.choiceKey(index, j)]?.value === true).map((c) => c.text);
    }
    const value = this.answersGroup.controls[this.qKey(index)]?.value;
    return typeof value === 'string' && value.trim() !== '' ? [value] : [];
  }

  /** 200 confirmed ends here; anything else polls the status until confirmed, rejected or the schedule runs out. */
  private async follow(initial: EventServiceRegistrationStatus, withCode: boolean): Promise<void> {
    let status = initial;
    const started = Date.now();
    // The poll belongs to the event it started on: it stops, silently, as soon as the page opens another.
    const generation = this.generation;
    const slug = this.slug();
    this.applyingCode.set(false);
    this.setView(this.isFinal(status) ? 'confirmed' : 'confirming');
    while (!this.destroyed() && generation === this.generation) {
      // confirmed with next_action check_status means a cancellation is still pending, and the POST response can omit confirmation_number
      // (a confirmed idempotent retry too): keep polling until the status carries it.
      if (this.isFinal(status)) {
        // Never kept for someone else: it is their check-in credential.
        this.confirmationNumber.set(this.mode() === 'other' ? null : (status.confirmation_number ?? null));
        this.registeredTicketName.set(this.selectedTicket()?.name ?? null);
        this.setView('confirmed');
        if (this.mode() === 'self') {
          void this.offerCancel(generation);
        }
        return;
      }
      // failed_needs_attention with next_action check_status is still being established by the service: keep polling.
      if (
        status.next_action === 'retry_later' ||
        ['rejected', 'cancelled'].includes(status.status) ||
        (status.status === 'failed_needs_attention' && status.next_action !== 'check_status')
      ) {
        this.onRejected(status);
        return;
      }
      const elapsed = Date.now() - started;
      this.applyingCode.set(withCode && elapsed >= EVENT_REGISTER_DISCOUNT_SETTLE_NOTICE_MS);
      if (elapsed >= EVENT_REGISTER_POLL_TOTAL_MS) {
        this.onPollTimeout(status);
        return;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, elapsed < EVENT_REGISTER_POLL_FAST_WINDOW_MS ? EVENT_REGISTER_POLL_FAST_MS : EVENT_REGISTER_POLL_SLOW_MS)
      );
      if (generation !== this.generation) {
        return; // the page moved to another event while this waited: do not poll the old one
      }
      try {
        status = await firstValueFrom(
          this.http.get<EventServiceRegistrationStatus>(
            `/api/events/${encodeURIComponent(slug)}/register/status/${encodeURIComponent(initial.registration_uid)}`
          )
        );
      } catch (error) {
        if (generation !== this.generation) {
          return;
        }
        // 401/403/404 will not get better by waiting (expired session, not this person's attempt): stop and say so.
        // Anything else is transient: keep waiting on the same schedule.
        if (error instanceof HttpErrorResponse && [401, 403, 404].includes(error.status)) {
          const whose = this.mode() === 'other' ? 'the' : 'your';
          this.errorMessage.set(
            error.status === 401 ? `Your session expired. Please sign in again to check ${whose} registration.` : 'We could not check this registration.'
          );
          this.setView('error');
          return;
        }
      }
    }
  }

  /**
   * A registration just confirmed here can be cancelled without a reload: the setup says whether the service offers it, and when it does the
   * page switches to the registered view, which carries the button. Best effort: on any failure the confirmation stays as it is.
   */
  private async offerCancel(generation: number): Promise<void> {
    try {
      const state = await firstValueFrom(this.http.get<EventRegisterPageState>(`/api/events/${encodeURIComponent(this.slug())}/register/setup`));
      if (generation !== this.generation || this.view() !== 'confirmed' || state.kind !== 'registered') return;
      if (state.canCancel === true && state.registrationUid) {
        this.applyState(state);
      } else {
        this.details.set(state);
        // A poll that ran out saw no number: this read has it, and the check-in QR needs it.
        this.confirmationNumber.update((number) => number ?? state.confirmationNumber);
      }
    } catch {
      // The registration is confirmed either way; cancelling is offered on the next visit.
    }
  }

  /** Polling has stopped for good, so the page must not ask the person to wait: a confirmed registration is shown as it is, anything else says to reload later. */
  private onPollTimeout(status: EventServiceRegistrationStatus): void {
    if (this.mode() === 'other') {
      this.errorMessage.set(EVENT_REGISTER_ON_BEHALF_UNCONFIRMED_MESSAGE);
      this.setView('error');
      return;
    }
    if (status.status === 'confirmed' && status.next_action !== 'check_status') {
      // The service says confirmed but never sent the number: show the confirmation without it rather than leaving the page on "Confirming".
      this.confirmationNumber.set(null);
      this.registeredTicketName.set(this.selectedTicket()?.name ?? null);
      this.setView('confirmed');
      void this.offerCancel(this.generation);
      return;
    }
    this.errorMessage.set('We could not confirm your registration yet. Reload this page or check again later.');
    this.setView('error');
  }

  private isFinal(status: EventServiceRegistrationStatus): boolean {
    // The caller is never given someone else's confirmation number, so it is not waited for.
    return status.status === 'confirmed' && status.next_action !== 'check_status' && (this.mode() === 'other' || !!status.confirmation_number);
  }

  private onRejected(status: EventServiceRegistrationStatus): void {
    this.fallbackUrl.set(this.withTracking(status.fallback_url));
    this.idempotencyKey = null;
    if (status.status === 'cancelled') {
      // The service allows registering again after a cancellation: restore the form with a note, not a failure.
      this.errorMessage.set(`This registration was cancelled. You can register ${this.mode() === 'other' ? 'them ' : ''}again.`);
      this.setView('form');
      return;
    }
    this.applyNextAction(status.next_action, status.error_code);
  }

  /**
   * Follows the service's `next_action` (confirmed with Lewis): use_fallback is terminal and says why (the handoff link is shown only when the service
   * sent one; in dev it may not), retry_later (contact_outcome_unknown) locks the form because the first attempt may have gone through, and
   * submit_again returns to the editable form.
   */
  private applyNextAction(action: string | undefined, errorCode: string | undefined): void {
    if (action === 'use_fallback') {
      // The other use_fallback texts speak to the person about their own profile.
      let message = EVENT_REGISTER_USE_FALLBACK_MESSAGES[errorCode ?? ''];
      if (this.mode() === 'other') {
        message = errorCode === 'already_registered' ? EVENT_REGISTER_ALREADY_REGISTERED_MESSAGE : '';
      }
      this.errorMessage.set(message || 'Registration for this event continues on the event site.');
      this.setView('error');
      return;
    }
    if (action === 'retry_later') {
      const whose = this.mode() === 'other' ? 'the' : 'your';
      this.errorMessage.set(`We could not confirm whether ${whose} registration went through. Please try again later.`);
      this.locked.set(true);
    } else if (action === 'submit_again') {
      let message =
        EVENT_REGISTER_SUBMIT_AGAIN_MESSAGES[errorCode ?? ''] ?? 'Your registration could not be completed. Please check your answers and try again.';
      // The outage text fits anyone; the others speak to the person registering themselves.
      if (this.mode() === 'other' && errorCode !== 'upstream_unavailable') {
        message = 'The registration could not be completed. Please check their details and try again.';
      }
      this.errorMessage.set(message);
    } else {
      // none / check_status / unknown: the service did not mark this retryable, so the page does not invite another attempt.
      this.errorMessage.set(`${this.mode() === 'other' ? 'The' : 'Your'} registration could not be completed.`);
      this.setView('error');
      return;
    }
    this.setView('form');
  }

  /** Retry-After is delta-seconds or an HTTP-date; anything unreadable waits 30 s. */
  private retryAfterSeconds(header: string | null): number {
    if (!header) {
      return 30;
    }
    const seconds = Number(header);
    if (Number.isFinite(seconds)) {
      return seconds;
    }
    const at = Date.parse(header);
    return Number.isNaN(at) ? 30 : Math.ceil((at - Date.now()) / 1000);
  }

  /** Register stays disabled for the upstream cooldown (Retry-After) so the person is not invited to retry into repeated 429s. */
  private startCooldown(seconds: number): void {
    this.cooldown.set(true);
    setTimeout(() => this.cooldown.set(false), Math.min(Math.max(seconds, 1), 300) * 1000);
  }

  private handleSubmitError(error: unknown, withCode: boolean): void {
    const http = error instanceof HttpErrorResponse ? error : null;
    const body = http?.error && typeof http.error === 'object' ? (http.error as Record<string, unknown>) : {};
    const code = typeof body['code'] === 'string' ? body['code'] : '';
    if (typeof body['fallback_url'] === 'string') {
      this.fallbackUrl.set(this.withTracking(body['fallback_url']));
    }
    // These responses mean the attempt is over or the submission changed: the same key must not be replayed.
    if (['form_changed', 'idempotency_conflict', 'invalid_request', 'registration_rejected'].includes(code)) {
      this.idempotencyKey = null;
    }
    if (code === 'form_changed') {
      this.errorMessage.set('The event form changed. Please review your answers and submit again.');
      void this.reloadFormKeepingAnswers();
      return;
    }
    if (code === 'registration_rejected') {
      this.applyNextAction(
        typeof body['next_action'] === 'string' ? body['next_action'] : undefined,
        typeof body['error_code'] === 'string' ? body['error_code'] : undefined
      );
      return;
    }
    // With a code, both can be about the code, and a 400 can as well be about an answer: ask again and let the answer say.
    if (withCode && (code === 'invalid_request' || code === 'registration_unavailable')) {
      this.idempotencyKey = null;
      void this.recheckDiscount(error, code);
      return;
    }
    if (this.mode() === 'other' && this.handleOnBehalfError(code)) {
      return;
    }
    this.errorMessage.set(this.messageFor(error));
    if (http?.status === 429) {
      this.startCooldown(this.retryAfterSeconds(http.headers.get('Retry-After')));
    }
    const terminal = ['registration_unavailable', 'impersonation_not_allowed', 'IMPERSONATION_READ_ONLY', 'not_allowed'].includes(code);
    // 503 and network errors keep the key (retry is safe); everything else returns to the form.
    this.setView(terminal ? 'error' : 'form');
  }

  /** The refusals only registering someone else has. Returns whether this was one. */
  private handleOnBehalfError(code: string): boolean {
    if (code === 'attendee_not_found') {
      this.setView('form');
      this.fieldErrors.set(new Set(['email']));
      this.fieldMessages.set({ email: EVENT_REGISTER_ATTENDEE_NOT_FOUND_MESSAGE });
      this.goToStep(1);
      this.errorMessage.set(EVENT_REGISTER_ATTENDEE_NOT_FOUND_MESSAGE);
      return true;
    }
    if (code === 'already_registered') {
      this.errorMessage.set(EVENT_REGISTER_ALREADY_REGISTERED_MESSAGE);
      this.setView('error');
      return true;
    }
    if (code === 'invalid_request') {
      this.errorMessage.set(
        this.otherOnly() ? EVENT_REGISTER_ON_BEHALF_INVALID_MESSAGE : `${EVENT_REGISTER_ON_BEHALF_INVALID_MESSAGE} ${EVENT_REGISTER_ON_BEHALF_SELF_HINT}`
      );
      this.setView('form');
      return true;
    }
    return false;
  }

  /** After a refused submit with a code. If the code still brings the ticket to zero, the refusal was about something else. */
  private async recheckDiscount(error: unknown, code: string): Promise<void> {
    this.errorMessage.set(null);
    this.setView('form');
    const generation = this.generation;
    this.discount.forget();
    await this.checkDiscount();
    if (generation !== this.generation || (this.discount.enabled() && !this.coveringCode())) {
      return; // the box says why
    }
    this.errorMessage.set(code === 'registration_unavailable' ? EVENT_REGISTER_DISCOUNT_UNAVAILABLE_MESSAGE : this.messageFor(error));
  }

  /** Returns whether the reloaded form was applied. */
  private async reloadFormKeepingAnswers(stillWanted: () => boolean = () => true): Promise<boolean> {
    const generation = this.generation;
    try {
      const state = await firstValueFrom(this.http.get<EventRegisterPageState>(this.setupUrl()));
      if (generation === this.generation && stillWanted()) {
        this.applyState(state);
        return true;
      }
    } catch (error) {
      if (generation !== this.generation || !stillWanted()) {
        return false;
      }
      // Keep the filled form and the old revision: the person can submit again, which re-reads the form server-side.
      this.errorMessage.set(this.messageFor(error));
      this.setView('form');
    }
    return false;
  }

  /** A blank country counts as the US (the profile default), so a prefilled state stays valid until the person picks another country. */
  private isUs(): boolean {
    const country = (this.activeContact().controls['country_code']?.value ?? '').trim().toUpperCase();
    return country === '' || country === 'US';
  }

  /**
   * Checks what the event service would refuse, so the person gets a correction on the field instead of a generic 400: required names, the contact
   * length limits, country and US-state codes against the accepted lists, and answers over the service's length limit. Returns a message per field.
   */
  private validate(form: EventServiceRegistrationForm): Record<string, string> {
    const problems: Record<string, string> = {};
    if (this.mode() === 'other') {
      const email = this.attendeeGroup.controls['email'].value.trim();
      if (email.length > EVENT_REGISTER_EMAIL_MAX_LENGTH || !EVENT_REGISTER_EMAIL_PATTERN.test(email)) {
        problems['email'] = EVENT_REGISTER_EMAIL_INVALID_MESSAGE;
      }
    }
    for (const field of EVENT_REGISTER_CONTACT_FIELDS) {
      const value = this.activeContact().controls[field.key].value ?? '';
      const code = value.trim().toUpperCase();
      if (field.required && !value.trim()) {
        problems[field.key] = `${field.label} is required.`;
      } else if (value.trim().length > field.max) {
        problems[field.key] = `${field.label} must be ${field.max} characters or fewer.`;
      } else if (field.key === 'country_code' && code !== '' && !COUNTRIES.some((country) => country.value === code)) {
        problems[field.key] = 'Use a valid 2-letter country code, such as US.';
      } else if (field.key === 'region_code' && code !== '') {
        // The service accepts a region only as a US state with country US; anything else would fail the whole submission.
        if (!this.isUs()) {
          problems[field.key] = 'A state is only accepted with country US. Clear it or set the country to US.';
        } else if (!US_STATES.some((state) => state.value === code)) {
          problems[field.key] = 'Use a valid US state code, such as TX.';
        }
      }
    }
    if (form.questions.some((q) => this.isConsent(q)) && !this.consentGroup.controls.agree.value) {
      problems[EVENT_REGISTER_CONSENT_KEY] = EVENT_REGISTER_CONSENT_REQUIRED_MESSAGE;
    }
    form.questions.forEach((question, i) => {
      if (this.isConsent(question)) {
        return; // checked as the confirmation box above
      }
      const values = this.answerValues(question, i);
      if (question.required && values.length === 0) {
        problems[question.id] = 'This question is required.';
      } else if (values.some((value) => Array.from(value).length > EVENT_REGISTER_ANSWER_MAX_LENGTH)) {
        // The service counts Unicode code points, not UTF-16 units.
        problems[question.id] = `Please shorten this answer to ${EVENT_REGISTER_ANSWER_MAX_LENGTH.toLocaleString('en-US')} characters or fewer.`;
      }
    });
    return problems;
  }

  /** The event site link carries the same tracking the deep link's redirect adds: the visitor's utm_*, `ref` and click ids, plus the LFX defaults. Anything but a usable https link is dropped, so the page never links to another scheme. */
  private withTracking(url: string | null | undefined): string | null {
    if (!url) {
      return null;
    }
    const params = this.route.snapshot.queryParamMap;
    const incoming = new URLSearchParams();
    for (const key of params.keys) {
      // Every value in order, so a repeated key ends on its last valid one, as in the deep link's redirect.
      for (const value of params.getAll(key)) {
        if (value) {
          incoming.append(key, value);
        }
      }
    }
    // Defaults on: the same utm_source / utm_medium / utm_campaign the redirect adds, so the event site can attribute a visit that came through this page.
    return mergeRegistrationTracking(url, incoming, this.slug());
  }

  private readAttribution(): Record<string, string> {
    const out: Record<string, string> = {};
    const params = this.route.snapshot.queryParamMap;
    for (const key of params.keys) {
      const value = params.get(key);
      if (Object.keys(out).length >= EVENT_REGISTER_ATTRIBUTION_MAX_ENTRIES) {
        break;
      }
      // Oversized campaign data would fail the whole submission (400), so it is dropped here.
      if (
        value &&
        key.length <= EVENT_REGISTER_ATTRIBUTION_MAX_KEY_LENGTH &&
        value.length <= EVENT_REGISTER_ATTRIBUTION_MAX_VALUE_LENGTH &&
        EVENT_REGISTER_TRACKING_KEY.test(key)
      ) {
        out[key] = value;
      }
    }
    return out;
  }

  private messageFor(error: unknown): string {
    const body = error instanceof HttpErrorResponse ? error.error : null;
    const message = body && typeof body === 'object' && typeof body.error === 'string' ? body.error : null;
    return message ?? 'Something went wrong. Please try again.';
  }
}
