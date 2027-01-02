// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { EventServiceFormQuestion, EventServiceRegistrationForm } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserService } from '../../../shared/services/user.service';
import { captureRegisterLinkCode } from '../../../shared/utils/register-link-code.util';
import { EventRegisterDiscountService } from './event-register-discount.service';
import { EventRegisterComponent } from './event-register.component';

const SETUP = '/api/events/summit/register/setup';
const SUBMIT = '/api/events/summit/register';

const baseForm = (overrides: Partial<EventServiceRegistrationForm> = {}): EventServiceRegistrationForm => ({
  event_uid: 'uid-1',
  form_revision: 'rev-1',
  tickets: [{ registration_type_id: 'rt-1', admission_item_id: 'ai-1', name: 'Attendee', fee: { amount_minor: 0, currency: 'USD' }, registration: 'native' }],
  questions: [],
  contact: { first_name: 'Jane', last_name: 'Doe', company: 'Example', address1: '1 Example Street', city: 'Austin' },
  ...overrides,
});

const choice = (id: string, texts: string[], required = false): EventServiceFormQuestion => ({
  id,
  text: id,
  type: 'SingleChoice',
  choices: texts.map((text) => ({ text })),
  required,
});
const text = (id: string, required = false): EventServiceFormQuestion => ({ id, text: id, type: 'OpenEndedTextOneLine', choices: [], required });
// A consent, as the event service lists one: a MultiChoice question whose only choice is the agreement.
const consent = (id: string, label: string, required = false, link?: string): EventServiceFormQuestion => ({
  id,
  text: label,
  type: 'MultiChoice',
  choices: [{ text: 'I agree' }],
  required,
  ...(link ? { link } : {}),
});

// The component keeps its state in protected members; the spec drives it the way the template does (through the form controls).
interface Page {
  view: () => string;
  contactGroup: FormGroup;
  answersGroup: FormGroup;
  consentGroup: FormGroup;
  ticketGroup: FormGroup;
  questionViews: () => { question: EventServiceFormQuestion }[];
  consentView: () => { links: { id: string; text: string; link: string }[]; invalid: boolean; errorText: string } | null;
  fieldErrors: () => Set<string>;
  fieldMessages: () => Record<string, string>;
  errorMessage: () => string | null;
  fallbackUrl: () => string | null;
  slug: () => string;
  form: () => EventServiceRegistrationForm | null;
  locked: () => boolean;
  submit: () => Promise<void>;
  clearChoice: (index: number) => void;
  canCancel: () => boolean;
  confirmingCancel: () => boolean;
  cancelNotice: () => string | null;
  confirmationNumber: () => string | null;
  askToCancel: () => void;
  keepRegistration: () => void;
  cancelRegistration: () => Promise<void>;
  registerAgain: () => void;
  step: () => number;
  next: () => void;
  goToStep: (index: number) => void;
}

/** The real class with no view, for tests that only read state (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-event-register', template: '', providers: [EventRegisterDiscountService] })
class StateOnlyRegisterComponent extends EventRegisterComponent {}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
}

describe('EventRegisterComponent', () => {
  let http: HttpTestingController;

  /** The route's `:slug`, as the router publishes it; emitting a new value is a navigation that reuses the component. */
  let slug$: BehaviorSubject<{ get: (key: string) => string | null }>;
  const params = (slug: string) => ({ get: (key: string) => (key === 'slug' ? slug : null) });
  let query$: BehaviorSubject<{ get: (key: string) => string | null }>;

  let fixture: ComponentFixture<EventRegisterComponent>;

  function create(query: Record<string, string> = {}, type: typeof EventRegisterComponent = EventRegisterComponent, data: Record<string, unknown> = {}): Page {
    slug$ = new BehaviorSubject(params('summit'));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UserService, useValue: { impersonating: signal(false), user: signal({ email: 'ada@example.com' }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: slug$,
            queryParamMap: (query$ = new BehaviorSubject<{ get: (key: string) => string | null }>({ get: (key: string) => query[key] ?? null })),
            snapshot: {
              data,
              get paramMap() {
                return slug$.value;
              },
              queryParamMap: {
                keys: Object.keys(query),
                get: (key: string) => query[key] ?? null,
                getAll: (key: string) => (key in query ? [query[key]] : []),
              },
            },
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(type);
    return fixture.componentInstance as unknown as Page;
  }

  async function open(form: EventServiceRegistrationForm): Promise<Page> {
    const component = create();
    http.expectOne(SETUP).flush({ kind: 'form', form });
    await settle();
    return component;
  }

  beforeEach(() => vi.useRealTimers());

  describe('the event look (#8130)', () => {
    const LOOK = '/api/events/summit/register/look';

    async function openLook(form = baseForm()): Promise<HTMLElement> {
      create({}, EventRegisterComponent, { eventLook: true });
      http.expectOne(LOOK).flush({ event: { slug: 'summit', name: 'Test Summit', start: '2027-03-16T09:00:00Z' }, publicPage: true });
      http.expectOne(SETUP).flush({ kind: 'form', form });
      await settle();
      fixture.detectChanges();
      return fixture.nativeElement;
    }

    const part = (host: HTMLElement, id: string) => host.querySelector(`[data-testid="${id}"]`);

    it('shows the event header, the step, the summary and "Continue", without the shell frame', async () => {
      const host = await openLook();

      expect(part(host, 'event-register-event-name')?.textContent?.trim()).toBe('Test Summit 2027');
      expect(part(host, 'event-register-step-count')?.textContent?.trim()).toBe('Step 1 of 3 · Ticket');
      expect(part(host, 'event-register-summary-total')?.textContent?.trim()).toBe('Free');
      expect(part(host, 'event-register-bar-total')?.textContent).toContain('Free');
      expect(part(host, 'event-register-next')?.textContent?.trim()).toBe('Continue');
      expect(host.querySelector('lfx-event-register-frame')).toBeNull();
    });

    it('keeps the event header through "Register again" without reading it twice', async () => {
      await openLook();
      (fixture.componentInstance as unknown as Page).registerAgain();

      http.expectNone(LOOK);
      http.expectOne(SETUP);
      fixture.detectChanges();
      expect(part(fixture.nativeElement, 'event-register-event-name')?.textContent?.trim()).toBe('Test Summit 2027');
    });

    it('keeps today’s page and asks for no header without it', async () => {
      create();
      http.expectNone(LOOK);
      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm() });
      await settle();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('lfx-event-register-header')).toBeNull();
      expect(fixture.nativeElement.querySelector('lfx-event-register-frame')).not.toBeNull();
    });
  });

  it('opens the form for someone else from "Register a colleague" (`?for=other`)', () => {
    create({ for: 'other' }, StateOnlyRegisterComponent);
    http.expectOne(`${SETUP}?for=other`);
  });

  it('keeps the visitor’s tracking parameters on the event site link of the "not available" state', async () => {
    const page = create({ utm_source: 'email', ref: 'partner', other: 'dropped' });
    http.expectOne(SETUP).flush({ kind: 'unavailable', fallbackUrl: 'https://cvent.example/register' });
    await settle();
    expect(page.view()).toBe('unavailable');
    const link = new URL(page.fallbackUrl() as string);
    expect(link.origin + link.pathname).toBe('https://cvent.example/register');
    expect(link.searchParams.get('utm_source')).toBe('email');
    expect(link.searchParams.get('ref')).toBe('partner');
    expect(link.searchParams.has('other')).toBe(false);
    // Defaults the redirect adds when the visitor supplied none.
    expect(link.searchParams.get('utm_medium')).toBeTruthy();
    expect(link.searchParams.get('utm_campaign')).toBe('summit');
  });
  afterEach(() => {
    vi.useRealTimers();
    // A confirmation asks the setup once more, whether cancelling is offered (offerCancel); the tests in "cancelling a registration" assert
    // that read, the others end on it.
    for (const request of http?.match((r) => r.method === 'GET' && r.url.endsWith('/register/setup')) ?? []) {
      request.flush({ kind: 'unavailable' });
    }
    http?.verify();
  });

  it('disables the form while a submit is in flight and reuses the same Idempotency-Key when a 503 is retried', async () => {
    const page = await open(baseForm());

    const first = page.submit();
    await settle();
    const firstRequest = http.expectOne(SUBMIT);
    const key = firstRequest.request.headers.get('Idempotency-Key');
    expect(key).toBeTruthy();

    // The controls are disabled, and a programmatic change cannot drop the key of the request on the wire.
    expect(page.contactGroup.controls['company'].disabled).toBe(true);
    page.contactGroup.controls['company'].setValue('Edited while pending');

    firstRequest.flush({ code: 'upstream_unavailable' }, { status: 503, statusText: 'Service Unavailable' });
    await first;
    expect(page.view()).toBe('form');
    expect(page.contactGroup.controls['company'].enabled).toBe(true);

    const retry = page.submit();
    await settle();
    const retryRequest = http.expectOne(SUBMIT);
    expect(retryRequest.request.headers.get('Idempotency-Key')).toBe(key);
    retryRequest.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
    await retry;
    expect(page.view()).toBe('confirmed');
  });

  it('uses a new Idempotency-Key after the person edits', async () => {
    const page = await open(baseForm());

    const first = page.submit();
    await settle();
    const firstRequest = http.expectOne(SUBMIT);
    const key = firstRequest.request.headers.get('Idempotency-Key');
    firstRequest.flush({ code: 'upstream_unavailable' }, { status: 503, statusText: 'Service Unavailable' });
    await first;

    page.contactGroup.controls['company'].setValue('Edited after the failure');
    const second = page.submit();
    await settle();
    const secondRequest = http.expectOne(SUBMIT);
    expect(secondRequest.request.headers.get('Idempotency-Key')).not.toBe(key);
    secondRequest.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
    await second;
  });

  it('keeps polling a confirmed status whose next_action is check_status', async () => {
    const page = await open(baseForm());
    vi.useFakeTimers();

    const submit = page.submit();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'check_status' });
    await vi.advanceTimersByTimeAsync(0);
    expect(page.view()).toBe('confirming');

    await vi.advanceTimersByTimeAsync(2000);
    http
      .expectOne('/api/events/summit/register/status/r1')
      .flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
    await submit;
    expect(page.view()).toBe('confirmed');
  });

  it('keeps polling a confirmed POST response that omits confirmation_number until the status carries it', async () => {
    const page = await open(baseForm());
    vi.useFakeTimers();

    const submit = page.submit();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none' });
    await vi.advanceTimersByTimeAsync(0);
    expect(page.view()).toBe('confirming');

    await vi.advanceTimersByTimeAsync(2000);
    http
      .expectOne('/api/events/summit/register/status/r1')
      .flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
    await submit;
    expect(page.view()).toBe('confirmed');
  });

  it('stops polling on a 401, 403 or 404 instead of waiting out the schedule', async () => {
    const page = await open(baseForm());
    vi.useFakeTimers();

    const submit = page.submit();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'awaiting_confirmation', next_action: 'check_status' });
    await vi.advanceTimersByTimeAsync(2000);
    http.expectOne('/api/events/summit/register/status/r1').flush({ code: 'unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    await submit;
    expect(page.view()).toBe('error');
    expect(page.errorMessage()).toContain('session expired');
  });

  it('returns to the form after a cancellation completes during polling', async () => {
    const page = await open(baseForm());
    vi.useFakeTimers();

    const submit = page.submit();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'awaiting_confirmation', next_action: 'check_status' });
    await vi.advanceTimersByTimeAsync(2000);
    http.expectOne('/api/events/summit/register/status/r1').flush({ registration_uid: 'r1', status: 'cancelled', next_action: 'none' });
    await submit;
    expect(page.view()).toBe('form');
  });

  it('submits the details the person confirmed, including the prefilled address shown on the page', async () => {
    const page = await open(baseForm());

    const submit = page.submit();
    await settle();
    const request = http.expectOne(SUBMIT);
    expect(request.request.body.contact).toEqual({ first_name: 'Jane', last_name: 'Doe', company: 'Example', address1: '1 Example Street', city: 'Austin' });
    request.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
    await submit;
  });

  it('sends uppercase codes and defaults the country to US when only a state is given', async () => {
    const page = await open(baseForm());
    page.contactGroup.controls['region_code'].setValue('tx');
    const submit = page.submit();
    await settle();
    const request = http.expectOne(SUBMIT);
    expect(request.request.body.contact.region_code).toBe('TX');
    expect(request.request.body.contact.country_code).toBe('US');
    request.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
    await submit;
  });

  it('shows an inline error and links it to the field when a required contact field is cleared', async () => {
    const page = await open(baseForm());
    page.contactGroup.controls['first_name'].setValue('');
    await page.submit();
    http.expectNone(SUBMIT);
    expect(page.fieldErrors().has('first_name')).toBe(true);
  });

  it('treats a whitespace-only answer as no answer, so a required question is flagged and nothing is sent', async () => {
    const page = await open(baseForm({ questions: [text('q-required', true)] }));

    page.answersGroup.controls['q0'].setValue('   ');
    await page.submit();

    http.expectNone(SUBMIT);
    expect(page.fieldErrors().has('q-required')).toBe(true);
    expect(page.view()).toBe('form');
  });

  it('flags contact values over the service limits and sends nothing', async () => {
    const page = await open(baseForm());

    page.contactGroup.controls['first_name'].setValue('x'.repeat(31));
    await page.submit();

    http.expectNone(SUBMIT);
    expect(page.fieldErrors().has('first_name')).toBe(true);
  });

  it('flags a country code that is not two letters', async () => {
    const page = await open(baseForm());

    page.contactGroup.controls['country_code'].setValue('USA');
    await page.submit();

    http.expectNone(SUBMIT);
    expect(page.fieldErrors().has('country_code')).toBe(true);
  });

  it('after the polling window ends on a confirmed status without a number it shows the confirmation, otherwise it says to reload', async () => {
    const page = await open(baseForm());
    vi.useFakeTimers();

    const submit = page.submit();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'awaiting_confirmation', next_action: 'check_status' });
    await vi.advanceTimersByTimeAsync(0);
    // Keep answering "still awaiting" until the 5 minute window ends.
    for (let tick = 0; tick < 100 && page.view() === 'confirming'; tick++) {
      await vi.advanceTimersByTimeAsync(5000);
      http
        .match('/api/events/summit/register/status/r1')
        .forEach((r) => r.flush({ registration_uid: 'r1', status: 'awaiting_confirmation', next_action: 'check_status' }));
    }
    await submit;
    expect(page.view()).toBe('error');
    expect(page.errorMessage()).toContain('Reload this page');
  }, 30_000);

  it('flags a region outside the US and omits a prefilled state once the country is not the US', async () => {
    const page = await open(baseForm());

    page.contactGroup.controls['country_code'].setValue('CA');
    page.contactGroup.controls['region_code'].setValue('ON');
    await page.submit();

    http.expectNone(SUBMIT);
    expect(page.fieldErrors().has('region_code')).toBe(true);

    page.contactGroup.controls['region_code'].setValue('');
    const submit = page.submit();
    await settle();
    const request = http.expectOne(SUBMIT);
    expect(request.request.body.contact.region_code).toBeUndefined();
    request.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
    await submit;
  });

  it('stops polling and locks the form on an outcome_unknown status with retry_later', async () => {
    const page = await open(baseForm());
    vi.useFakeTimers();

    const submit = page.submit();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'awaiting_confirmation', next_action: 'check_status' });
    await vi.advanceTimersByTimeAsync(2000);
    http.expectOne('/api/events/summit/register/status/r1').flush({ registration_uid: 'r1', status: 'outcome_unknown', next_action: 'retry_later' });
    await submit;
    expect(page.locked()).toBe(true);
  });

  it('lets an optional single-choice answer be cleared, and sends no answer for it', async () => {
    const page = await open(baseForm({ questions: [choice('q-pick', ['A', 'B'])] }));

    page.answersGroup.controls['q0'].setValue('B');
    page.clearChoice(0);
    expect(page.answersGroup.controls['q0'].value).toBeNull();

    const submit = page.submit();
    await settle();
    const request = http.expectOne(SUBMIT);
    expect(request.request.body.answers).toEqual([]);
    request.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
    await submit;
  });

  it('does not let Clear selection change an answer while a submit is in flight', async () => {
    const page = await open(baseForm({ questions: [choice('q-pick', ['A', 'B'])] }));
    page.answersGroup.controls['q0'].setValue('B');

    const submit = page.submit();
    await settle();
    page.clearChoice(0);
    expect(page.answersGroup.controls['q0'].value).toBe('B');

    http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
    await submit;
  });

  it('after form_changed keeps an answer only while its choice exists and its question type is unchanged', async () => {
    const page = await open(baseForm({ questions: [choice('q1', ['A', 'B']), text('q2'), choice('q3', ['A'])] }));

    page.answersGroup.controls['q0'].setValue('B');
    page.answersGroup.controls['q1'].setValue('typed');
    page.answersGroup.controls['q2'].setValue('A');

    const submit = page.submit();
    await settle();
    http.expectOne(SUBMIT).flush({ code: 'form_changed' }, { status: 409, statusText: 'Conflict' });
    await submit;
    await settle();
    http.expectOne(SETUP).flush({
      kind: 'form',
      form: baseForm({ form_revision: 'rev-2', questions: [choice('q1', ['A']), text('q2'), text('q3')] }),
    });
    await settle();

    expect(page.answersGroup.controls['q0'].value).toBeNull(); // choice B is gone
    expect(page.answersGroup.controls['q1'].value).toBe('typed'); // same type, still valid
    expect(page.answersGroup.controls['q2'].value).toBe(''); // type changed: starts empty
    expect(page.view()).toBe('form');
  });

  describe('one confirmation box for the required consents', () => {
    const consentForm = (questions: EventServiceFormQuestion[] = []) =>
      baseForm({
        questions: [
          consent('coc', 'Code of\r\nConduct', true, 'https://e.example/coc'),
          text('q-company'),
          consent('app', 'Event App\r\nConsent', true),
          ...questions,
        ],
      });

    it('shows the required consents as one box, with their https links; an optional one-choice question keeps its own checkbox', async () => {
      const page = await open(consentForm([consent('news', 'Newsletter'), consent('bad', 'Photo release', true, 'javascript:alert(1)')]));

      expect(page.questionViews().map((v) => v.question.id)).toEqual(['q-company', 'news']);
      expect(page.consentView()).toEqual({
        links: [{ id: 'coc', text: 'Code of Conduct', link: 'https://e.example/coc' }],
        invalid: false,
        errorText: "Please agree to the event's terms to register.",
      });
    });

    it('requires the box before registering', async () => {
      const page = await open(baseForm({ questions: [consent('app', 'Event App Consent', true)] }));

      await page.submit();

      http.expectNone(SUBMIT);
      expect(page.fieldErrors().has('consent')).toBe(true);
      expect(page.consentView()?.invalid).toBe(true);
      expect(page.fieldErrors().has('app')).toBe(false);
      expect(page.view()).toBe('form');
    });

    it('agrees to every required consent when the box is ticked, and leaves an optional one to its own checkbox', async () => {
      const page = await open(consentForm([consent('news', 'Newsletter')]));
      page.answersGroup.controls['q1'].setValue('Example');
      page.consentGroup.controls['agree'].setValue(true);

      const submit = page.submit();
      await settle();
      const request = http.expectOne(SUBMIT);
      expect(request.request.body.answers).toEqual([
        { question_id: 'coc', values: ['I agree'] },
        { question_id: 'q-company', values: ['Example'] },
        { question_id: 'app', values: ['I agree'] },
      ]);
      request.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
      await submit;
    });

    it('shows no box on a form without a required consent', async () => {
      const page = await open(
        baseForm({ questions: [consent('news', 'Newsletter'), { ...consent('topics', 'Topics', true), choices: [{ text: 'A' }, { text: 'B' }] }] })
      );

      expect(page.consentView()).toBeNull();
      expect(page.questionViews().map((v) => v.question.id)).toEqual(['news', 'topics']);
    });

    it('after form_changed keeps the box ticked while the consents are the same, and asks again when one changes, its link included', async () => {
      const page = await open(consentForm());
      page.consentGroup.controls['agree'].setValue(true);

      const reload = async (form: EventServiceRegistrationForm) => {
        const submit = page.submit();
        await settle();
        http.expectOne(SUBMIT).flush({ code: 'form_changed' }, { status: 409, statusText: 'Conflict' });
        await submit;
        await settle();
        http.expectOne(SETUP).flush({ kind: 'form', form });
        await settle();
      };

      await reload({ ...consentForm([text('q-new')]), form_revision: 'rev-2' });
      expect(page.consentGroup.controls['agree'].value).toBe(true);

      const moved = consentForm();
      moved.questions[0] = { ...moved.questions[0], link: 'https://e.example/coc-2027' };
      await reload({ ...moved, form_revision: 'rev-3' });
      expect(page.consentGroup.controls['agree'].value).toBe(false);
    });

    it("after form_changed a consent that turns optional shows its own checkbox unticked, not the box's agreement", async () => {
      const page = await open(consentForm());
      page.consentGroup.controls['agree'].setValue(true);

      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush({ code: 'form_changed' }, { status: 409, statusText: 'Conflict' });
      await submit;
      await settle();
      const optional = consentForm();
      optional.questions[2] = { ...optional.questions[2], required: false };
      http.expectOne(SETUP).flush({ kind: 'form', form: { ...optional, form_revision: 'rev-2' } });
      await settle();

      expect(page.questionViews().map((v) => v.question.id)).toEqual(['q-company', 'app']);
      expect(page.answersGroup.controls['q2_c0'].value).toBe(false);
    });
  });

  describe('next_action from the service', () => {
    const rejected = (nextAction: string, errorCode: string, fallbackUrl?: string) => ({
      registration_uid: 'r1',
      status: 'rejected',
      next_action: nextAction,
      error_code: errorCode,
      ...(fallbackUrl ? { fallback_url: fallbackUrl } : {}),
    });

    it.each([
      ['already_registered', 'already registered'],
      ['profile_incomplete', 'profile is missing'],
      ['contact_incomplete', 'contact details are incomplete'],
    ])('use_fallback / %s ends on a message and shows the fallback link when the service sends one', async (code, message) => {
      const page = await open(baseForm());
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush(rejected('use_fallback', code, 'https://cvent.example/register'));
      await submit;
      expect(page.view()).toBe('error');
      expect(page.errorMessage()).toContain(message);
      // The service's link, with the LFX tracking defaults added.
      const link = new URL(page.fallbackUrl() as string);
      expect(link.origin + link.pathname).toBe('https://cvent.example/register');
      expect(link.searchParams.get('utm_source')).toBeTruthy();
    });

    it('use_fallback without a fallback link (dev) shows the message and no link', async () => {
      const page = await open(baseForm());
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush(rejected('use_fallback', 'already_registered'));
      await submit;
      expect(page.view()).toBe('error');
      expect(page.errorMessage()).toContain('already registered');
      expect(page.fallbackUrl()).toBeNull();
    });

    it.each([
      ['upstream_unavailable', 'temporarily unavailable'],
      ['cvent_rejected', 'not accepted'],
    ])('submit_again / %s returns to an editable form and allows another attempt', async (code, message) => {
      const page = await open(baseForm());
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush(rejected('submit_again', code));
      await submit;
      expect(page.view()).toBe('form');
      expect(page.locked()).toBe(false);
      expect(page.errorMessage()).toContain(message);
      expect(page.contactGroup.enabled).toBe(true);

      const again = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush({ registration_uid: 'r2', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
      await again;
      expect(page.view()).toBe('confirmed');
    });

    it('retry_later / contact_outcome_unknown says to try later, keeps the form locked and never resubmits', async () => {
      const page = await open(baseForm());
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush(rejected('retry_later', 'contact_outcome_unknown'));
      await submit;
      expect(page.view()).toBe('form');
      expect(page.locked()).toBe(true);
      expect(page.errorMessage()).toContain('try again later');
      expect(page.contactGroup.disabled).toBe(true);

      await page.submit();
      http.expectNone(SUBMIT);
    });

    it('retry_later from a rejected submit response (409) also locks the form', async () => {
      const page = await open(baseForm());
      const submit = page.submit();
      await settle();
      http
        .expectOne(SUBMIT)
        .flush({ code: 'registration_rejected', next_action: 'retry_later', error_code: 'contact_outcome_unknown' }, { status: 409, statusText: 'Conflict' });
      await submit;
      expect(page.view()).toBe('form');
      expect(page.locked()).toBe(true);
      expect(page.contactGroup.disabled).toBe(true);
      await page.submit();
      http.expectNone(SUBMIT);
    });
  });

  describe('validation against what the event service accepts', () => {
    it.each([
      ['country_code', '12', 'valid 2-letter country code'],
      ['country_code', 'ZZ', 'valid 2-letter country code'],
    ])('flags %s %s with a field-specific message and sends nothing', async (field, value, message) => {
      const page = await open(baseForm());
      page.contactGroup.controls[field].setValue(value);
      await page.submit();
      http.expectNone(SUBMIT);
      expect(page.fieldErrors().has(field)).toBe(true);
      expect(page.fieldMessages()[field]).toContain(message);
    });

    it('flags an unknown US state, and a state with a non-US country', async () => {
      const page = await open(baseForm());
      page.contactGroup.controls['region_code'].setValue('XX');
      await page.submit();
      http.expectNone(SUBMIT);
      expect(page.fieldMessages()['region_code']).toContain('valid US state code');

      page.contactGroup.controls['region_code'].setValue('TX');
      page.contactGroup.controls['country_code'].setValue('CA');
      await page.submit();
      http.expectNone(SUBMIT);
      expect(page.fieldMessages()['region_code']).toContain('only accepted with country US');
    });

    it('accepts lowercase and surrounding spaces, and sends the normalized codes', async () => {
      const page = await open(baseForm());
      page.contactGroup.controls['country_code'].setValue(' us ');
      page.contactGroup.controls['region_code'].setValue('tx');
      const submit = page.submit();
      await settle();
      const request = http.expectOne(SUBMIT);
      expect(request.request.body.contact).toMatchObject({ country_code: 'US', region_code: 'TX' });
      request.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
      await submit;
    });

    it('flags an answer over 2,000 Unicode code points with a length-specific message, and counts code points, not UTF-16 units', async () => {
      const page = await open(baseForm({ questions: [text('q-long')] }));

      page.answersGroup.controls['q0'].setValue('a'.repeat(2001));
      await page.submit();
      http.expectNone(SUBMIT);
      expect(page.fieldErrors().has('q-long')).toBe(true);
      expect(page.fieldMessages()['q-long']).toContain('2,000 characters or fewer');

      // 2,000 emoji are 4,000 UTF-16 units but exactly the limit in code points.
      page.answersGroup.controls['q0'].setValue('😀'.repeat(2000));
      const submit = page.submit();
      await settle();
      const request = http.expectOne(SUBMIT);
      request.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
      await submit;
    });
  });

  describe('a reused component (the route param changes)', () => {
    const OTHER_SETUP = '/api/events/other/register/setup';
    const OTHER_SUBMIT = '/api/events/other/register';

    it('reloads for the new event and drops everything from the previous one', async () => {
      const page = await open(baseForm({ questions: [text('q-old')] }));
      page.answersGroup.controls['q0'].setValue('typed for the first event');
      expect(page.slug()).toBe('summit');

      slug$.next(params('other'));
      expect(page.slug()).toBe('other');
      expect(page.view()).toBe('loading');
      expect(page.form()).toBeNull();
      http.expectOne(OTHER_SETUP).flush({ kind: 'form', form: baseForm({ form_revision: 'rev-other', questions: [text('q-new')] }) });
      await settle();

      expect(page.view()).toBe('form');
      expect(page.form()?.form_revision).toBe('rev-other');
      expect(page.answersGroup.controls['q0'].value).toBe(''); // the first event's answer did not carry over

      const submit = page.submit();
      await settle();
      http.expectOne(OTHER_SUBMIT).flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
      await submit;
    });

    it('ignores a setup answer for the previous event that arrives late', async () => {
      const page = create();
      const first = http.expectOne(SETUP);

      slug$.next(params('other'));
      http.expectOne(OTHER_SETUP).flush({ kind: 'form', form: baseForm({ form_revision: 'rev-other' }) });
      await settle();
      first.flush({ kind: 'registered', eventName: 'Summit', confirmationNumber: 'CONF-OLD' });
      await settle();

      expect(page.view()).toBe('form');
      expect(page.form()?.form_revision).toBe('rev-other');
    });

    it('stops polling the previous event', async () => {
      const page = await open(baseForm());
      vi.useFakeTimers();

      const submit = page.submit();
      await vi.advanceTimersByTimeAsync(0);
      http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'awaiting_confirmation', next_action: 'check_status' });
      await vi.advanceTimersByTimeAsync(0);
      expect(page.view()).toBe('confirming');

      slug$.next(params('other'));
      http.expectOne(OTHER_SETUP).flush({ kind: 'form', form: baseForm() });
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(2000);
      await submit;

      http.expectNone('/api/events/summit/register/status/r1');
      expect(page.view()).toBe('form');
    });
  });

  describe('confirmation header (#8035)', () => {
    const details = { eventName: 'Summit', startDate: '2027-02-02T23:00:00.000Z', endDate: '2027-02-03T03:00:00.000Z', timezone: 'America/New_York' };
    const header = (): string => {
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      return host.querySelector('[data-testid="registration-confirmation"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    };

    it('leads the registered view', async () => {
      create();
      http.expectOne(SETUP).flush({ kind: 'registered', ...details, ticketName: 'Attendee', confirmationNumber: 'CONF-1' });
      await settle();

      expect(header()).toContain("You're registered");
      expect(header()).toContain('Summit');
      expect(header()).toContain('Tuesday, February 2, 2027');
      expect(header()).toContain('Attendee');
      expect(header()).toContain('Confirmation sent to ada@example.com');
      const section = (fixture.nativeElement as HTMLElement).querySelector('section')!;
      expect(section.firstElementChild?.tagName.toLowerCase()).toBe('lfx-registration-confirmation');
    });

    it('brings the confirmation into view, from wherever the form was scrolled to', async () => {
      const page = await open(baseForm());
      const scrolled = vi.spyOn(document.documentElement, 'scrollTop', 'set');
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush({ registration_uid: 'reg-1', status: 'confirmed', next_action: 'none', confirmation_number: 'CONF-1' });
      await submit;

      expect(scrolled).toHaveBeenLastCalledWith(0);
      scrolled.mockRestore();
      http.expectOne(SETUP).flush({ kind: 'registered', ...details, confirmationNumber: 'CONF-1' });
    });

    it('brings the failure back into view when a registration is rejected after confirming', async () => {
      const page = await open(baseForm());
      const shown: (string | null)[] = [];
      Element.prototype.scrollIntoView = function (this: Element) {
        shown.push(this.getAttribute('data-testid'));
      };
      const submit = page.submit();
      await settle();
      vi.useFakeTimers();
      http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'pending', next_action: 'check_status' });
      await vi.advanceTimersByTimeAsync(2000);
      http.expectOne('/api/events/summit/register/status/r1').flush({ registration_uid: 'r1', status: 'rejected', next_action: 'submit_again' });
      await submit;
      vi.useRealTimers();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(page.view()).toBe('form');
      expect(shown).toContain('event-register-error');
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    it('leads the success view right after registering, filled from the setup read even without a cancel offer', async () => {
      const page = await open(baseForm());
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush({ registration_uid: 'reg-1', status: 'confirmed', next_action: 'none', confirmation_number: 'CONF-1' });
      await submit;
      expect(header()).toContain('Attendee');

      http.expectOne(SETUP).flush({ kind: 'registered', ...details, ticketName: 'Attendee', confirmationNumber: 'CONF-1' });
      await settle();
      expect(page.view()).toBe('confirmed');
      expect(header()).toContain('Tuesday, February 2, 2027');
    });
  });

  describe('cancelling a registration', () => {
    const CANCEL = '/api/events/summit/register/reg-1';

    async function registered(state: Record<string, unknown> = { registrationUid: 'reg-1', canCancel: true }): Promise<Page> {
      const page = create();
      http.expectOne(SETUP).flush({ kind: 'registered', eventName: 'Summit', ticketName: 'Attendee', confirmationNumber: 'CONF-1', ...state });
      await settle();
      return page;
    }

    it('offers cancelling right after a registration confirms, when the service says it can be cancelled', async () => {
      const page = await open(baseForm());
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush({ registration_uid: 'reg-1', status: 'confirmed', next_action: 'none', confirmation_number: 'CONF-1' });
      await submit;
      expect(page.view()).toBe('confirmed');

      http.expectOne(SETUP).flush({ kind: 'registered', eventName: 'Summit', confirmationNumber: 'CONF-1', registrationUid: 'reg-1', canCancel: true });
      await settle();
      expect(page.view()).toBe('registered');
      expect(page.canCancel()).toBe(true);
      expect(page.confirmationNumber()).toBe('CONF-1');
    });

    it('also offers cancelling when polling ends on a confirmation without its number', async () => {
      const page = await open(baseForm());
      vi.useFakeTimers();
      const submit = page.submit();
      await vi.advanceTimersByTimeAsync(0);
      http.expectOne(SUBMIT).flush({ registration_uid: 'reg-1', status: 'confirmed', next_action: 'none' });
      // The status keeps saying confirmed without a number until the five-minute schedule runs out.
      for (let elapsed = 0; elapsed <= 300_000; ) {
        const step = elapsed < 30_000 ? 2000 : 10_000;
        await vi.advanceTimersByTimeAsync(step);
        elapsed += step;
        for (const poll of http.match('/api/events/summit/register/status/reg-1')) {
          poll.flush({ registration_uid: 'reg-1', status: 'confirmed', next_action: 'none' });
        }
      }
      await submit;
      expect(page.view()).toBe('confirmed');

      http.expectOne(SETUP).flush({ kind: 'registered', eventName: 'Summit', confirmationNumber: 'CONF-1', registrationUid: 'reg-1', canCancel: true });
      await vi.advanceTimersByTimeAsync(0);
      expect(page.view()).toBe('registered');
      expect(page.canCancel()).toBe(true);
    });

    it('takes a confirmation number the status never carried from the setup read', async () => {
      const page = await open(baseForm());
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush({ registration_uid: 'reg-1', status: 'confirmed', next_action: 'none' });
      vi.useFakeTimers();
      // The status keeps saying confirmed without a number until the five-minute schedule runs out.
      for (let elapsed = 0; elapsed <= 310_000; elapsed += 2000) {
        await vi.advanceTimersByTimeAsync(2000);
        for (const poll of http.match('/api/events/summit/register/status/reg-1')) {
          poll.flush({ registration_uid: 'reg-1', status: 'confirmed', next_action: 'none' });
        }
      }
      await submit;
      http.expectOne(SETUP).flush({ kind: 'registered', eventName: 'Summit', confirmationNumber: 'CONF-9', canCancel: false });
      await vi.advanceTimersByTimeAsync(0);

      expect(page.view()).toBe('confirmed');
      expect(page.confirmationNumber()).toBe('CONF-9');
    });

    it('keeps the confirmation as it is when the service does not offer cancelling', async () => {
      const page = await open(baseForm());
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush({ registration_uid: 'reg-1', status: 'confirmed', next_action: 'none', confirmation_number: 'CONF-1' });
      await submit;

      http.expectOne(SETUP).flush({ kind: 'registered', eventName: 'Summit', confirmationNumber: 'CONF-1', registrationUid: 'reg-1', canCancel: false });
      await settle();
      expect(page.view()).toBe('confirmed');
      expect(page.canCancel()).toBe(false);
    });

    it('asks first, then cancels and shows the cancelled view; "Register again" reloads the page', async () => {
      const page = await registered();
      expect(page.canCancel()).toBe(true);

      await page.cancelRegistration();
      http.expectNone(CANCEL); // not before the person confirms

      page.askToCancel();
      expect(page.confirmingCancel()).toBe(true);
      const pending = page.cancelRegistration();
      const request = http.expectOne(CANCEL);
      expect(request.request.method).toBe('DELETE');
      request.flush({ registration_uid: 'reg-1', status: 'cancelled', next_action: 'none' });
      await pending;

      expect(page.view()).toBe('cancelled');
      expect(page.confirmationNumber()).toBeNull();
      expect(page.canCancel()).toBe(false);

      page.registerAgain();
      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm() });
      await settle();
      expect(page.view()).toBe('form');
    });

    it('"Keep registration" closes the question without cancelling', async () => {
      const page = await registered();
      page.askToCancel();
      page.keepRegistration();
      expect(page.confirmingCancel()).toBe(false);
      await page.cancelRegistration();
      http.expectNone(CANCEL);
      expect(page.view()).toBe('registered');
    });

    it('keeps the registration on screen while Cvent has not shown the cancellation (202), and does not offer it again', async () => {
      const page = await registered();
      page.askToCancel();
      const pending = page.cancelRegistration();
      http.expectOne(CANCEL).flush({ registration_uid: 'reg-1', status: 'confirmed', next_action: 'check_status' }, { status: 202, statusText: 'Accepted' });
      await pending;

      expect(page.view()).toBe('registered');
      expect(page.canCancel()).toBe(false);
      expect(page.cancelNotice()).toContain('being confirmed');
    });

    it('says to cancel on the event site when the service refuses (cancel_in_cvent), with its link', async () => {
      const page = await registered();
      page.askToCancel();
      const pending = page.cancelRegistration();
      http
        .expectOne(CANCEL)
        .flush(
          { error: 'This registration cannot be completed as submitted.', code: 'cancel_in_cvent', fallback_url: 'https://cvent.example/e' },
          { status: 409, statusText: 'Conflict' }
        );
      await pending;

      expect(page.view()).toBe('registered');
      expect(page.canCancel()).toBe(false);
      expect(page.cancelNotice()).toBe('This registration can only be cancelled on the event site.');
      expect(new URL(page.fallbackUrl() as string).origin).toBe('https://cvent.example');
    });

    it('drops an event-site link that is not https', async () => {
      const page = await registered();
      page.askToCancel();
      const pending = page.cancelRegistration();
      http
        .expectOne(CANCEL)
        .flush({ error: 'Conflict', code: 'cancel_in_cvent', fallback_url: 'javascript:alert(1)' }, { status: 409, statusText: 'Conflict' });
      await pending;

      expect(page.cancelNotice()).toBe('This registration can only be cancelled on the event site.');
      expect(page.fallbackUrl()).toBeNull();
    });

    it('offers cancelling again after a passing failure', async () => {
      const page = await registered();
      page.askToCancel();
      const pending = page.cancelRegistration();
      http.expectOne(CANCEL).flush({ error: 'Registration is temporarily unavailable. Please try again.' }, { status: 503, statusText: 'Unavailable' });
      await pending;

      expect(page.canCancel()).toBe(true);
      expect(page.cancelNotice()).toBe('Registration is temporarily unavailable. Please try again.');
    });

    it('offers no cancel for a registration without a uid or that the service does not let LFX cancel', async () => {
      for (const state of [{ canCancel: true }, { registrationUid: 'reg-1', canCancel: false }, {}]) {
        TestBed.resetTestingModule();
        const page = await registered(state);
        expect(page.canCancel()).toBe(false);
        page.askToCancel();
        await page.cancelRegistration();
        http.expectNone(CANCEL);
      }
    });
  });

  describe('discount codes (#6555)', () => {
    const CHECK = '/api/events/summit/register/discount-check';
    const paid = (id: string, amount = 1000) => ({
      registration_type_id: 'rt',
      admission_item_id: id,
      name: `Pass ${id}`,
      fee: { amount_minor: amount, currency: 'USD' },
      registration: 'cvent' as const,
      registration_url: 'https://cvent.example/register',
    });
    const usd = (cents: number) => ({ amount_minor: cents, currency: 'USD' });
    const free = { valid: true, route: 'native' as const, price_before: usd(1000), price_after: usd(0) };
    const owes = {
      valid: true,
      route: 'cvent' as const,
      price_before: usd(1000),
      price_after: usd(500),
      fallback_url: 'https://cvent.example/code',
      fallback_code: 'HALF',
    };

    const element = (testId: string): HTMLElement | null => {
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);
    };
    const text = (testId: string): string => element(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

    async function openPaid(query: Record<string, string> = {}, tickets = [paid('a')], discountCodes = true): Promise<Page> {
      const page = create(query);
      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm({ tickets }), discountCodes });
      await settle();
      return page;
    }

    /** The code box is on the first step; the hand-off link and the Register button are on the last. */
    const goTo = (index: number): void => {
      (fixture.componentInstance as unknown as Page).goToStep(index);
      fixture.detectChanges();
    };
    const lastStep = (): void => goTo(2);
    const href = (testId: string): string | null => element(testId)?.querySelector('a')?.getAttribute('href') ?? null;

    async function typeCode(code: string): Promise<void> {
      element('event-register-discount-open')?.click();
      fixture.detectChanges();
      const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
        '[data-testid="event-register-discount-input"] input'
      ) as HTMLInputElement;
      input.value = code;
      input.dispatchEvent(new Event('input'));
      element('event-register-discount-apply')?.click();
      await settle();
    }

    async function answer(body: object, options?: { status: number; statusText: string; headers?: Record<string, string> }): Promise<void> {
      http.expectOne(CHECK).flush(body, options);
      await settle();
    }

    it('shows no box without the flag, and never checks a code from the link', async () => {
      await openPaid({ code: 'lfxtest100' }, [paid('a')], false);
      expect(element('event-register-discount')).toBeNull();
      lastStep();
      expect(element('event-register-paid-continue')).not.toBeNull();
      http.expectNone(CHECK);
    });

    it('opens the input from "Have a code?", and a $0 code turns the paid ticket into the form with the price struck through', async () => {
      const page = await openPaid();
      expect(element('event-register-discount-input')).toBeNull();
      lastStep();
      expect(element('event-register-submit')).toBeNull();
      goTo(0);

      await typeCode(' lfxtest100 ');
      const request = http.expectOne(CHECK);
      expect(request.request.body).toEqual({ registrationTypeId: 'rt', admissionItemId: 'a', discountCode: 'LFXTEST100' });
      request.flush(free);
      await settle();

      expect(text('event-register-discount-free')).toBe('$10.00 → Free with code');
      expect(element('event-register-paid')).toBeNull();
      const submit = page.submit();
      await settle();
      const post = http.expectOne(SUBMIT);
      expect(post.request.body.discountCode).toBe('LFXTEST100');
      post.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
      await submit;
      expect(page.view()).toBe('confirmed');
    });

    it('applies ?code= on load and takes it out of the address bar', async () => {
      const replace = vi.spyOn(Location.prototype, 'replaceState');
      vi.spyOn(Location.prototype, 'path').mockReturnValue('/events/summit/register?code=lfxtest100&utm_source=x');
      await openPaid({ code: 'lfxtest100' });
      expect(replace.mock.calls[0]?.slice(0, 2)).toEqual(['/events/summit/register', 'utm_source=x']);
      const request = http.expectOne(CHECK);
      expect(request.request.body.discountCode).toBe('LFXTEST100');
      request.flush(free);
      vi.restoreAllMocks();
    });

    it('sends a code that leaves money owed to Cvent with the code to copy, and submits nothing', async () => {
      const page = await openPaid({ code: 'half' });
      await answer(owes);

      expect(text('event-register-discount-cvent')).toContain('This code leaves $5.00 to pay. Copy the code, then continue on Cvent from the last step.');
      expect(text('event-register-discount-code')).toBe('HALF');
      expect(element('event-register-discount-copy')).not.toBeNull();
      lastStep();
      expect(href('event-register-discount-continue')).toContain('https://cvent.example/code?utm_source=');
      expect(element('event-register-paid')).toBeNull();
      await page.submit();
      http.expectNone(SUBMIT);
    });

    it('hands off to the chosen ticket, on both paths, with nothing but tracking in the link', async () => {
      const chosen = { ...paid('b'), registration_url: 'https://cvent.example/ticket-b' };
      const page = await openPaid({}, [paid('a'), chosen]);
      page.ticketGroup.controls['ticket'].setValue('rt:b');
      await settle();

      const hrefOf = (testId: string) => new URL(href(testId) ?? '');
      // Next through Your details and Questions, as a person does.
      const next = async (): Promise<void> => {
        element('event-register-next')?.querySelector('button')?.click();
        await settle();
      };
      await next();
      await next();
      const plain = hrefOf('event-register-paid-continue');
      expect(plain.pathname).toBe('/ticket-b');

      // Back to the ticket step for the code, then forward again.
      goTo(0);
      await settle();
      await typeCode('half');
      await answer({ ...owes, fallback_url: chosen.registration_url });
      await next();
      await next();
      const withCode = hrefOf('event-register-discount-continue');
      expect(withCode.pathname).toBe('/ticket-b');
      for (const url of [plain, withCode]) {
        expect([...url.searchParams.keys()].filter((key) => !key.startsWith('utm_'))).toEqual([]);
        expect(url.toString().toLowerCase()).not.toContain('half');
      }
    });

    it('says an invalid code is not valid and keeps the paid handoff', async () => {
      await openPaid({ code: 'nope' });
      await answer({ valid: false, reason: 'unknown_code', route: 'cvent', price_before: usd(1000), price_after: usd(1000) });
      expect(text('event-register-discount-message')).toBe("That code isn't valid for this ticket.");
      lastStep();
      expect(element('event-register-paid-continue')).not.toBeNull();
    });

    it('says to wait when rate limited and holds Apply', async () => {
      await openPaid({ code: 'x' });
      await answer({ code: 'rate_limited' }, { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '12' } });
      expect(text('event-register-discount-message')).toBe('Too many tries, wait a minute.');
      expect((element('event-register-discount-apply') as HTMLButtonElement).disabled).toBe(true);
    });

    it('says registration is unavailable with the Cvent link when the code cannot be checked', async () => {
      await openPaid({ code: 'x' });
      await answer({ code: 'upstream_unavailable' }, { status: 503, statusText: 'Service Unavailable' });
      expect(text('event-register-discount-message')).toBe('Registration is unavailable right now');
      expect(element('event-register-discount-fallback')?.getAttribute('href')).toContain('https://cvent.example/register');
    });

    it('says why on the last step when a check fails after the person has left the first', async () => {
      await openPaid({ code: 'x' });
      lastStep();
      await answer({ code: 'upstream_unavailable' }, { status: 503, statusText: 'Service Unavailable' });
      expect(text('event-register-summary-discount-message')).toBe('Registration is unavailable right now');
      expect(element('event-register-summary-discount-fallback')?.getAttribute('href')).toContain('https://cvent.example/register');
    });

    it('hides the box when the check answers 404', async () => {
      await openPaid({ code: 'x' });
      await answer({}, { status: 404, statusText: 'Not Found' });
      expect(element('event-register-discount')).toBeNull();
      lastStep();
      expect(element('event-register-paid-continue')).not.toBeNull();
    });

    it('checks another ticket with the same code, once each', async () => {
      const page = await openPaid({ code: 'x' }, [paid('a'), paid('b', 2000)]);
      await answer(free);
      page.ticketGroup.controls['ticket'].setValue('rt:b');
      await settle();
      expect(element('event-register-discount-free')).toBeNull();
      await answer({ ...owes, price_before: usd(2000) });
      page.ticketGroup.controls['ticket'].setValue('rt:a');
      await settle();
      http.expectNone(CHECK);
      expect(element('event-register-discount-free')).not.toBeNull();
    });

    it('applies a new ?code= that arrives on the page already open', async () => {
      const query: Record<string, string> = {};
      await openPaid(query);
      query['code'] = 'late'; // the router updates the snapshot before it publishes
      query$.next({ get: () => 'late' });
      await settle();
      const request = http.expectOne(CHECK);
      expect(request.request.body.discountCode).toBe('LATE');
      request.flush(free);
    });

    it('reloads the form once when the check says the paid ticket is free now', async () => {
      await openPaid({ code: 'x' });
      const freed = { valid: false, reason: 'not_needed', route: 'native', price_before: usd(0), price_after: usd(0) };
      await answer(freed);
      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm(), discountCodes: true });
      await settle();
      lastStep();
      expect(element('event-register-submit')).not.toBeNull();
      http.expectNone(CHECK);
    });

    it('leaves a submission alone when a form reload asked for by a check fails late', async () => {
      const native = { ...paid('f', 0), registration: 'native' as const };
      const page = await openPaid({}, [paid('a'), native] as never);
      page.ticketGroup.controls['ticket'].setValue('rt:a');
      await settle();
      await typeCode('x');
      await answer({ code: 'form_changed' }, { status: 409, statusText: 'Conflict' });
      const reload = http.expectOne(SETUP);
      page.ticketGroup.controls['ticket'].setValue('rt:f');
      const submit = page.submit();
      await settle();
      const post = http.expectOne(SUBMIT);
      reload.flush({}, { status: 503, statusText: 'Unavailable' });
      await settle();
      expect(page.view()).toBe('submitting');
      post.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
      await submit;
    });

    it('checks a code that arrived during a submit once the form returns', async () => {
      const query: Record<string, string> = {};
      const native = { ...paid('f', 0), registration: 'native' as const };
      const page = await openPaid(query, [native, paid('a')] as never);
      page.ticketGroup.controls['ticket'].setValue('rt:a');
      page.ticketGroup.controls['ticket'].setValue('rt:f');
      const submit = page.submit();
      await settle();
      query['code'] = 'late';
      query$.next({ get: () => 'late' });
      page.ticketGroup.controls['ticket'].setValue('rt:a', { emitEvent: false });
      (page as unknown as { selectedTicketId: { set: (id: string) => void } }).selectedTicketId.set('rt:a');
      http.expectNone(CHECK);
      http.expectOne(SUBMIT).flush({ code: 'upstream_unavailable' }, { status: 503, statusText: 'Unavailable' });
      await submit;
      await settle();
      await answer(free);
      expect(element('event-register-discount-free')).not.toBeNull();
    });

    it('reloads for a freed ticket when the person comes back to it', async () => {
      const page = await openPaid({ code: 'x' }, [paid('a'), paid('b')]);
      const first = http.expectOne(CHECK);
      page.ticketGroup.controls['ticket'].setValue('rt:b');
      await settle();
      await (async () => {
        const second = http.expectOne(CHECK);
        first.flush({ valid: false, reason: 'not_needed', route: 'native', price_before: usd(0), price_after: usd(0) });
        second.flush(owes);
        await settle();
      })();
      http.expectNone(SETUP);
      page.ticketGroup.controls['ticket'].setValue('rt:a');
      await settle();
      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm(), discountCodes: true });
      await settle();
      lastStep();
      expect(element('event-register-submit')).not.toBeNull();
    });

    it('asks for the reload again when the first one was discarded', async () => {
      const page = await openPaid({ code: 'x' }, [paid('a'), paid('b')]);
      await answer({ valid: false, reason: 'not_needed', route: 'native', price_before: usd(0), price_after: usd(0) });
      const discarded = http.expectOne(SETUP);
      page.ticketGroup.controls['ticket'].setValue('rt:b');
      await settle();
      await answer(owes);
      discarded.flush({ kind: 'form', form: baseForm(), discountCodes: true });
      await settle();
      page.ticketGroup.controls['ticket'].setValue('rt:a');
      await settle();
      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm(), discountCodes: true });
      await settle();
      lastStep();
      expect(element('event-register-submit')).not.toBeNull();
    });

    it('reloads for the ticket picked while an earlier reload was in flight', async () => {
      const page = await openPaid({ code: 'x' }, [paid('a'), paid('b')]);
      const changed = { valid: false, reason: 'not_needed', route: 'native', price_before: usd(0), price_after: usd(0) } as const;
      await answer(changed);
      const discarded = http.expectOne(SETUP);
      page.ticketGroup.controls['ticket'].setValue('rt:b');
      await settle();
      await answer(changed);
      discarded.flush({ kind: 'form', form: baseForm(), discountCodes: true });
      await settle();
      // The ticket now selected gets its reload, from its cached answer.
      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm(), discountCodes: true });
      await settle();
      lastStep();
      expect(element('event-register-submit')).not.toBeNull();
    });

    it("keeps a later code's reload in place when an earlier code's reload fails", async () => {
      const query: Record<string, string> = { code: 'x' };
      await openPaid(query);
      const changed = { valid: false, reason: 'not_needed', route: 'native', price_before: usd(0), price_after: usd(0) } as const;
      await answer(changed);
      const earlier = http.expectOne(SETUP);
      query['code'] = 'late'; // the router updates the snapshot before it publishes
      query$.next({ get: () => 'late' });
      await settle();
      const second = http.expectOne(CHECK);
      expect(second.request.body.discountCode).toBe('LATE');
      second.flush(changed);
      await settle();
      const later = http.expectOne(SETUP);
      earlier.flush({}, { status: 503, statusText: 'Service Unavailable' });
      await settle();
      later.flush({ kind: 'form', form: baseForm({ tickets: [paid('a')] }), discountCodes: true });
      await settle();
      await answer(changed);
      // The later code already had its one reload.
      http.expectNone(SETUP);
    });

    it('says a free ticket needs no code, without checking', async () => {
      const native = { ...paid('f', 0), registration: 'native' as const };
      await openPaid({ code: 'x' }, [native, paid('a')] as never);
      http.expectNone(CHECK);
      expect(text('event-register-discount-free-ticket')).toBe('This ticket is already free.');
    });

    it('keeps the paid handoff when discounts turn off after a code was accepted elsewhere', async () => {
      const page = await openPaid({ code: 'x' }, [paid('a'), paid('b')]);
      await answer(owes);
      page.ticketGroup.controls['ticket'].setValue('rt:b');
      await settle();
      await answer({}, { status: 404, statusText: 'Not Found' });
      page.ticketGroup.controls['ticket'].setValue('rt:a');
      await settle();
      lastStep();
      expect(element('event-register-paid-continue')).not.toBeNull();
    });

    it('sends no further check while rate limited', async () => {
      const page = await openPaid({ code: 'x' }, [paid('a'), paid('b')]);
      await answer({ code: 'rate_limited' }, { status: 429, statusText: 'Too Many Requests' });
      page.ticketGroup.controls['ticket'].setValue('rt:b');
      await settle();
      http.expectNone(CHECK);
      expect(text('event-register-discount-message')).toBe('Too many tries, wait a minute.');
    });

    it('asks about the code again when a submit with it is refused, and lets that answer speak', async () => {
      const page = await openPaid({ code: 'x' });
      await answer(free);
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush({ code: 'registration_unavailable' }, { status: 409, statusText: 'Conflict' });
      await submit;
      await settle();
      await answer(owes);
      expect(page.view()).toBe('form');
      expect(element('event-register-discount-cvent')).not.toBeNull();
      expect(page.errorMessage()).toBeNull();
    });

    it.each(['inactive', 'not_applicable', 'auto_applied'])('says a %s code is not valid, names no company and offers no copy', async (reason) => {
      await openPaid({ code: 'acme' });
      await answer({ valid: false, reason, route: 'cvent', price_before: usd(1000), price_after: usd(1000) });
      expect(text('event-register-discount-message')).toBe("That code isn't valid for this ticket.");
      expect(element('event-register-discount-copy')).toBeNull();
      lastStep();
      expect(element('event-register-discount-copy')).toBeNull();
      expect(element('event-register-paid-continue')).not.toBeNull();
    });

    it('offers Copy on the last step, beside Continue on Cvent', async () => {
      await openPaid({ code: 'half' });
      await answer(owes);
      lastStep();
      expect(text('event-register-summary-code')).toContain('HALF');
      expect(element('event-register-discount-copy')).not.toBeNull();
    });

    it.each([
      ['the check could not run', { body: { code: 'upstream_unavailable' }, status: 503 }],
      ['the price is unknown', { body: { valid: false, reason: 'price_unknown', route: 'cvent', fallback_url: 'https://cvent.example/x' }, status: 200 }],
    ])('keeps the code with Copy beside the event site link when %s', async (_label, { body, status }) => {
      await openPaid({ code: 'acme' });
      await answer(body, status === 200 ? undefined : { status, statusText: 'Service Unavailable' });
      expect(text('event-register-discount-code')).toBe('ACME');
      expect(element('event-register-discount-copy')).not.toBeNull();
      lastStep();
      expect(element('event-register-summary-discount-fallback')).not.toBeNull();
      expect(text('event-register-discount-code')).toBe('ACME');
      expect(element('event-register-discount-copy')).not.toBeNull();
    });

    it('keeps the code with Copy beside Continue on Cvent when the check is rate limited', async () => {
      await openPaid({ code: 'acme' });
      await answer({ code: 'rate_limited' }, { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '12' } });
      expect(text('event-register-discount-code')).toBe('ACME');
      lastStep();
      expect(element('event-register-paid-continue')).not.toBeNull();
      expect(text('event-register-discount-code')).toBe('ACME');
    });

    it('offers no copy of a code the service refuses outright', async () => {
      await openPaid({ code: 'acme' });
      await answer({ code: 'invalid_request' }, { status: 400, statusText: 'Bad Request' });
      expect(element('event-register-discount-copy')).toBeNull();
      lastStep();
      expect(element('event-register-discount-copy')).toBeNull();
    });

    it('keeps the code with Copy when a submit sends the person to the event site', async () => {
      const page = await openPaid({ code: 'acme' });
      await answer(free);
      const submit = page.submit();
      await settle();
      http
        .expectOne(SUBMIT)
        .flush(
          { code: 'registration_rejected', next_action: 'use_fallback', fallback_url: 'https://cvent.example/site' },
          { status: 409, statusText: 'Conflict' }
        );
      await submit;
      expect(page.view()).toBe('error');
      expect(text('event-register-site-code')).toContain('ACME');
      expect(element('event-register-discount-copy')).not.toBeNull();
    });

    it('applies the code taken from the link before the app started', async () => {
      const replaceState = vi.fn();
      const win = { location: { href: 'https://lfx.example.com/events/summit/register?code=half' }, history: { state: null, replaceState } };
      captureRegisterLinkCode(win as unknown as Window);
      await openPaid();
      const request = http.expectOne(CHECK);
      expect(request.request.body.discountCode).toBe('HALF');
      request.flush(owes);
    });

    it('says the code is being applied after 15 s and never shows success before the service confirms', async () => {
      const page = await openPaid({ code: 'x' });
      await answer(free);
      vi.useFakeTimers();

      const submit = page.submit();
      await vi.advanceTimersByTimeAsync(0);
      const pending = { registration_uid: 'r1', status: 'awaiting_confirmation', next_action: 'check_status' };
      http.expectOne(SUBMIT).flush(pending, { status: 202, statusText: 'Accepted' });
      await vi.advanceTimersByTimeAsync(0);
      expect(element('event-register-applying-code')).toBeNull();
      for (let i = 0; i < 8; i++) {
        await vi.advanceTimersByTimeAsync(2000);
        http.expectOne('/api/events/summit/register/status/r1').flush(pending);
      }
      await vi.advanceTimersByTimeAsync(0);
      expect(text('event-register-applying-code')).toContain('Applying your code…');
      expect(page.view()).toBe('confirming');

      await vi.advanceTimersByTimeAsync(2000);
      http.expectOne('/api/events/summit/register/status/r1').flush({ ...pending, status: 'confirmed', next_action: 'none', confirmation_number: 'N9' });
      await submit;
      expect(page.view()).toBe('confirmed');
    });
  });

  describe('cards and steps (#7702, #7745)', () => {
    const free = {
      registration_type_id: 'rt',
      admission_item_id: 'free',
      name: 'Community',
      fee: { amount_minor: 0, currency: 'USD' },
      registration: 'native' as const,
    };
    const paid = {
      registration_type_id: 'rt',
      admission_item_id: 'paid',
      name: 'Corporate',
      fee: { amount_minor: 1000, currency: 'USD' },
      registration: 'cvent' as const,
      registration_url: 'https://cvent.example/register',
    };
    const CHECK = '/api/events/summit/register/discount-check';
    const usd = (cents: number) => ({ amount_minor: cents, currency: 'USD' });

    const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const all = (testId: string): HTMLElement[] => Array.from(host().querySelectorAll(`[data-testid="${testId}"]`));
    const one = (testId: string): HTMLElement | null => all(testId)[0] ?? null;
    const headings = (): (string | undefined)[] => Array.from(host().querySelectorAll('h2')).map((h) => h.textContent?.trim());
    const click = (testId: string): void => {
      one(testId)?.querySelector<HTMLElement>('button')?.click();
      fixture.detectChanges();
    };
    const nav = (id: string): HTMLButtonElement => one(`event-register-nav-${id}`) as HTMLButtonElement;
    const field = (key: string): HTMLInputElement => one(`event-register-contact-${key}`)?.querySelector('input') as HTMLInputElement;

    async function openWith(form: EventServiceRegistrationForm, discountCodes = false, query: Record<string, string> = {}): Promise<Page> {
      const page = create(query);
      http.expectOne(SETUP).flush({ kind: 'form', form, discountCodes });
      await settle();
      fixture.detectChanges();
      return page;
    }

    async function answerCheck(result: object): Promise<void> {
      http.expectOne(CHECK).flush(result);
      await settle();
      fixture.detectChanges();
    }

    it('shows one card per ticket with its name and price, and picks the ticket whose label is clicked', async () => {
      const page = await openWith(baseForm({ tickets: [free, paid] }));

      expect(one('event-register-ticket-card-0')?.textContent).toMatch(/Community\s*Free/);
      expect(one('event-register-ticket-card-1')?.textContent).toMatch(/Corporate\s*\$10\.00/);
      expect(one('event-register-ticket-card-0')?.getAttribute('data-selected')).toBe('true');

      host().querySelector<HTMLLabelElement>('label[for="ticket-1"]')?.click();
      fixture.detectChanges();

      expect(page.ticketGroup.controls['ticket'].value).toBe('rt:paid');
      expect(one('event-register-ticket-card-1')?.getAttribute('data-selected')).toBe('true');
    });

    it('puts the code box inside the selected paid card, and under the cards while a free ticket is selected', async () => {
      const page = await openWith(baseForm({ tickets: [free, paid] }), true);
      expect(all('event-register-discount')).toHaveLength(1);
      expect(one('event-register-ticket-card-1')?.querySelector('[data-testid="event-register-discount"]')).toBeNull();

      page.ticketGroup.controls['ticket'].setValue('rt:paid');
      fixture.detectChanges();

      expect(all('event-register-discount')).toHaveLength(1);
      expect(one('event-register-ticket-card-1')?.querySelector('[data-testid="event-register-discount"]')).not.toBeNull();
    });

    it('shows each step under its card headings, and leaves out Questions and Consents when there is nothing in them', async () => {
      const page = await openWith(baseForm({ questions: [text('q1'), consent('c1', 'Code of Conduct', true)] }));
      expect(headings()).toEqual(['Ticket']);
      click('event-register-next');
      expect(headings()).toEqual(['Your details', 'Address and contact']);
      click('event-register-next');
      expect(headings()).toEqual(['Event questions', 'Consents', 'Summary']);
      expect(page.step()).toBe(2);

      TestBed.resetTestingModule();
      const bare = await openWith(baseForm());
      bare.goToStep(2);
      fixture.detectChanges();
      expect(headings()).toEqual(['Summary']);
    });

    it('asks every checkbox and radio row to line up with the first line of its label', async () => {
      const page = await openWith(baseForm({ questions: [choice('q1', ['A', 'B']), consent('q2', 'Opt in'), consent('c1', 'Code of Conduct', true)] }));
      page.goToStep(2);
      fixture.detectChanges();
      const rows = Array.from(host().querySelectorAll('lfx-checkbox > div, lfx-radio-button > div'));

      expect(rows).toHaveLength(4);
      expect(rows.every((row) => row.classList.contains('items-start'))).toBe(true);
    });

    it('splits the contact fields into Your details and Address and contact, with both address lines full width', async () => {
      await openWith(baseForm());
      click('event-register-next');
      const card = (testId: string): HTMLElement => one(testId) as HTMLElement;
      const wide = (key: string): boolean => !!one(`event-register-contact-${key}`)?.closest('.col-span-2');

      expect(card('event-register-contact').querySelector('[data-testid="event-register-contact-company"]')).not.toBeNull();
      expect(card('event-register-contact').querySelector('[data-testid="event-register-contact-address1"]')).toBeNull();
      expect(card('event-register-address').querySelector('[data-testid="event-register-contact-country_code"]')).not.toBeNull();
      expect([wide('address1'), wide('address2'), wide('city'), wide('postal_code')]).toEqual([true, true, false, false]);
    });

    it('says once, on the Your details card, that the fields came from the profile', async () => {
      await openWith(baseForm({ contact: { first_name: 'Ada', company: 'Acme' } }));
      click('event-register-next');

      expect(one('event-register-contact-subtitle')?.textContent?.trim()).toBe('From your LFX profile.');
      expect(host().textContent?.match(/From your LFX profile/g)).toHaveLength(1);

      TestBed.resetTestingModule();
      await openWith(baseForm({ contact: {} }));
      (fixture.componentInstance as unknown as Page).goToStep(1);
      fixture.detectChanges();
      expect(one('event-register-contact-subtitle')).toBeNull();
    });

    it('is framed with the step nav while the form shows, and a narrow column in the other states', async () => {
      const page = create();
      fixture.detectChanges();
      expect(one('event-register')?.classList.contains('max-w-xl')).toBe(true);
      expect(one('event-register-nav')).toBeNull();

      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm() });
      await settle();
      fixture.detectChanges();
      expect(page.view()).toBe('form');
      expect(one('event-register-nav')).not.toBeNull();
      expect(one('event-register-exit')?.querySelector('a')).not.toBeNull();
    });

    it('marks the current step, checks the finished ones and disables the later ones', async () => {
      await openWith(baseForm());
      expect(nav('ticket').getAttribute('aria-current')).toBe('step');
      expect([nav('details').disabled, nav('questions').disabled]).toEqual([true, true]);
      expect(one('event-register-step-count')?.textContent?.trim()).toBe('Step 1 of 3 · Ticket');
      expect(one('event-register-back')).toBeNull();

      click('event-register-next');
      expect(nav('details').getAttribute('aria-current')).toBe('step');
      expect(nav('ticket').getAttribute('aria-current')).toBeNull();
      expect(nav('ticket').disabled).toBe(false);
      expect(nav('ticket').querySelector('.fa-check')).not.toBeNull();
      expect(nav('questions').disabled).toBe(true);

      nav('ticket').click();
      fixture.detectChanges();
      expect(nav('ticket').getAttribute('aria-current')).toBe('step');
      expect(nav('details').disabled).toBe(true);
    });

    it('stays on a step with a missing required field and shows its error', async () => {
      const page = await openWith(baseForm({ contact: { last_name: 'Doe' } }));
      click('event-register-next');
      click('event-register-next');

      expect(page.step()).toBe(1);
      expect(page.contactGroup.controls['first_name'].touched).toBe(true);
      expect(one('event-register-contact-first_name')?.textContent).toContain('First name is required.');
      expect(field('first_name').getAttribute('aria-invalid')).toBe('true');
      http.expectNone(SUBMIT);
    });

    it('does not ask for the questions or the consent box until the last step', async () => {
      const page = await openWith(baseForm({ questions: [text('q1', true), consent('c1', 'Code of Conduct', true)] }));
      click('event-register-next');
      click('event-register-next');
      expect(page.step()).toBe(2);
      expect(page.fieldErrors().size).toBe(0);

      click('event-register-submit');
      await settle();
      expect([...page.fieldErrors()].sort()).toEqual(['consent', 'q1']);
      http.expectNone(SUBMIT);
    });

    async function openState(form: EventServiceRegistrationForm): Promise<Page> {
      const page = create({}, StateOnlyRegisterComponent);
      http.expectOne(SETUP).flush({ kind: 'form', form });
      await settle();
      return page;
    }

    it('goes back to the earliest step with a problem when submit finds one', async () => {
      const page = await openState(baseForm());
      page.goToStep(2);
      page.contactGroup.controls['first_name'].setValue('');
      await page.submit();
      expect(page.step()).toBe(1);
      http.expectNone(SUBMIT);
    });

    it('keeps what was entered when going back', async () => {
      await openWith(baseForm());
      click('event-register-next');
      field('job_title').value = 'Engineer';
      field('job_title').dispatchEvent(new Event('input'));
      click('event-register-next');
      click('event-register-back');
      expect(field('job_title').value).toBe('Engineer');
      click('event-register-back');
      click('event-register-next');
      expect(field('job_title').value).toBe('Engineer');
    });

    it('sends a company typed by hand, as a string', async () => {
      const page = await openWith(baseForm());
      click('event-register-next');
      const input = field('company');
      expect(input.value).toBe('Example');
      input.value = 'Typed Co';
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      click('event-register-next');
      click('event-register-submit');
      await settle();

      const request = http.expectOne(SUBMIT);
      expect(request.request.body.contact.company).toBe('Typed Co');
      request.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
      await settle();
      expect(page.view()).toBe('confirmed');
    });

    it('offers Register on the last step for a free ticket, with or without a code', async () => {
      const page = await openWith(baseForm({ tickets: [free, paid] }), true, { code: 'half' });
      page.goToStep(2);
      fixture.detectChanges();

      expect(one('event-register-submit')?.textContent?.trim()).toBe('Register');
      expect(one('event-register-summary-total')?.textContent?.trim()).toBe('Free');
      expect(one('event-register-summary-code')).toBeNull();
      expect(one('event-register-paid-continue')).toBeNull();
      expect(one('event-register-discount-continue')).toBeNull();
    });

    it('offers Register when the code covers the whole price', async () => {
      const page = await openWith(baseForm({ tickets: [paid] }), true, { code: 'all' });
      await answerCheck({ valid: true, route: 'native', price_before: usd(1000), price_after: usd(0) });
      page.goToStep(2);
      fixture.detectChanges();

      expect(one('event-register-submit')).not.toBeNull();
      expect(one('event-register-summary-total')?.textContent?.trim()).toBe('Free');
      expect(one('event-register-summary-code')?.textContent?.trim()).toBe('ALL');
    });

    it('offers Continue on Cvent with the amount left when the code leaves money to pay', async () => {
      const page = await openWith(baseForm({ tickets: [paid] }), true, { code: 'half' });
      page.goToStep(2);
      fixture.detectChanges();
      expect(one('event-register-checking')?.querySelector('button')?.disabled).toBe(true);

      await answerCheck({
        valid: true,
        route: 'cvent',
        price_before: usd(1000),
        price_after: usd(500),
        fallback_url: 'https://cvent.example/code',
        fallback_code: 'HALF',
      });

      expect(one('event-register-submit')).toBeNull();
      expect(one('event-register-summary-total')?.textContent?.trim()).toBe('$5.00');
      expect(one('event-register-summary-code')?.textContent).toContain('HALF');
      const link = one('event-register-discount-continue')?.querySelector('a');
      expect(link?.textContent?.trim()).toBe('Continue on Cvent');
      expect(link?.getAttribute('href')).toContain('https://cvent.example/code?utm_source=');
    });

    it('drops the field message on going back, and keeps it when submit moved the person', async () => {
      const page = await openState(baseForm({ contact: { last_name: 'Doe' } }));
      page.goToStep(1);
      page.next();
      expect(page.errorMessage()).toBe('Please complete or shorten the highlighted fields.');
      page.goToStep(0);
      expect(page.errorMessage()).toBeNull();

      page.goToStep(2);
      await page.submit();
      expect(page.step()).toBe(1);
      expect(page.errorMessage()).toBe('Please complete or shorten the highlighted fields.');
    });

    it('keeps saying why Register is locked after going back and forth', async () => {
      const page = await openState(baseForm());
      page.goToStep(2);
      const submit = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'rejected', next_action: 'retry_later' });
      await submit;
      const message = page.errorMessage();
      expect(page.locked()).toBe(true);

      page.goToStep(1);
      page.next();
      expect(page.step()).toBe(2);
      expect(page.errorMessage()).toBe(message);
    });

    it('hides a picker list, which opens outside the page, from Session Replay', async () => {
      await openWith(baseForm());
      click('event-register-next');
      for (const [key, name] of [
        ['company', 'Company'],
        ['country_code', 'Country'],
      ]) {
        field(key).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
        fixture.detectChanges();
        await fixture.whenStable();
        const panel = document.getElementById(field(key).getAttribute('aria-controls') as string)?.closest('.ui-combobox-panel');
        expect(panel?.getAttribute('data-dd-privacy')).toBe('hidden');
        expect(panel?.getAttribute('data-dd-action-name')).toBe(name);
        field(key).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        fixture.detectChanges();
      }
    });

    it('lets an optional country be taken back', async () => {
      const page = await openWith(baseForm({ contact: { first_name: 'Ada', last_name: 'Example', country_code: 'FR' } }));
      click('event-register-next');
      field('country_code').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
      fixture.detectChanges();
      Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
        .find((option) => option.textContent?.trim() === 'None')
        ?.click();
      fixture.detectChanges();
      expect(page.contactGroup.controls['country_code'].value).toBe('');
    });

    it('starts at the first step again for another event', async () => {
      const page = await openState(baseForm());
      page.goToStep(2);
      slug$.next(params('other'));
      http.expectOne('/api/events/other/register/setup').flush({ kind: 'form', form: baseForm() });
      await settle();
      expect(page.step()).toBe(0);
    });
  });

  describe('register someone else (#7006)', () => {
    const ON_BEHALF = '/api/events/summit/register/on-behalf';
    const EMAIL = 'attendee@acme-motors.example';

    interface OtherPage extends Page {
      mode: () => string;
      attendeeGroup: FormGroup;
      modeGroup: FormGroup;
      registerSomeoneElse: () => void;
      registerAnother: () => void;
    }

    const withQuestions = baseForm({ questions: [text('diet'), consent('coc', 'Code of Conduct', true)] });
    const one = (testId: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

    async function openOther(registerOthers = true, form = baseForm(), type: typeof EventRegisterComponent = StateOnlyRegisterComponent): Promise<OtherPage> {
      const page = create({}, type) as OtherPage;
      http.expectOne(SETUP).flush({ kind: 'form', form, registerOthers });
      await settle();
      return page;
    }

    function someoneElse(page: OtherPage): void {
      page.modeGroup.controls['mode'].setValue('other');
      page.attendeeGroup.patchValue({ email: ` ${EMAIL} `, first_name: 'Sam', last_name: 'Rivera' });
    }

    async function submitOther(page: OtherPage) {
      someoneElse(page);
      const pending = page.submit();
      await settle();
      return { pending, request: http.expectOne(ON_BEHALF) };
    }

    it('shows the choice on step two, and nothing prefilled for someone else', async () => {
      const page = await openOther(true, baseForm(), EventRegisterComponent);
      page.goToStep(1);
      fixture.detectChanges();
      expect(one('event-register-mode')).not.toBeNull();
      expect(one('event-register-attendee-email')).toBeNull();

      one('event-register-mode-other')?.querySelector('input')?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(page.mode()).toBe('other');
      expect(one('event-register-attendee-email')).not.toBeNull();
      const values = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('[data-testid="event-register-content"] input'))
        .filter((input) => input.type !== 'radio')
        .map((input) => input.value);
      expect(values.length).toBeGreaterThan(5);
      expect(values.every((value) => value === '')).toBe(true);
      expect(one('event-register-contact')?.textContent).not.toContain('From your LFX profile');
    });

    it('hides the choice when the setup does not offer it', async () => {
      const page = await openOther(false, baseForm(), EventRegisterComponent);
      page.goToStep(1);
      fixture.detectChanges();
      expect(one('event-register-contact')).not.toBeNull();
      expect(one('event-register-mode')).toBeNull();
    });

    it('keeps the caller’s details apart, and drops answers and consents when who it is for changes', async () => {
      const page = await openOther(true, withQuestions);
      page.answersGroup.controls['q0'].setValue('Vegan');
      page.consentGroup.controls['agree'].setValue(true);

      page.modeGroup.controls['mode'].setValue('other');
      expect(page.answersGroup.controls['q0'].value).toBeFalsy();
      expect(page.consentGroup.controls['agree'].value).toBe(false);
      expect(page.attendeeGroup.getRawValue()).toMatchObject({ first_name: '', company: '', address1: '' });

      page.modeGroup.controls['mode'].setValue('self');
      expect(page.contactGroup.controls['first_name'].value).toBe('Jane');
    });

    it('asks for a valid email before sending anything', async () => {
      const page = await openOther();
      someoneElse(page);
      page.attendeeGroup.controls['email'].setValue('not-an-email');
      await page.submit();
      expect(page.step()).toBe(1);
      expect(page.fieldErrors().has('email')).toBe(true);
    });

    it('sends only the attendee’s details, finishes without a confirmation number and never offers cancel', async () => {
      const page = await openOther(true, baseForm(), EventRegisterComponent);
      const { pending, request } = await submitOther(page);
      expect(request.request.body.attendeeEmail).toBe(EMAIL);
      expect(request.request.body.contact).toEqual({ first_name: 'Sam', last_name: 'Rivera' });
      request.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none' });
      await pending;
      fixture.detectChanges();

      expect(page.view()).toBe('confirmed');
      expect(fixture.nativeElement.textContent).toContain("We've emailed Sam their confirmation.");
      expect(fixture.nativeElement.textContent).not.toContain(EMAIL);
      http.expectNone((r) => r.url.includes('/register/setup'));

      page.registerAnother();
      http.expectOne(`${SETUP}?for=other`).flush({ kind: 'form', form: baseForm({ contact: undefined }), registerOthers: true });
      await settle();
      expect(page.view()).toBe('form');
      expect(page.mode()).toBe('other');
      expect(page.attendeeGroup.getRawValue()).toMatchObject({ email: '', first_name: '' });
    });

    it('shows attendee_not_found on the email field', async () => {
      const page = await openOther();
      const { pending, request } = await submitOther(page);
      request.flush({ code: 'attendee_not_found' }, { status: 404, statusText: 'Not Found' });
      await pending;
      expect(page.view()).toBe('form');
      expect(page.step()).toBe(1);
      expect(page.errorMessage()).toBe("We couldn't find an LFX account for that email.");
      expect(page.fieldMessages()['email']).toBe("We couldn't find an LFX account for that email.");
    });

    it.each([
      [409, 'already_registered', "They're already registered for this event."],
      [409, 'registration_unavailable', 'upstream message'],
      [403, 'not_allowed', 'upstream message'],
    ])('ends on %i %s', async (status, code, message) => {
      const page = await openOther();
      const { pending, request } = await submitOther(page);
      request.flush({ code, error: 'upstream message', fallback_url: 'https://cvent.example/e' }, { status, statusText: 'x' });
      await pending;
      expect(page.view()).toBe('error');
      expect(page.errorMessage()).toBe(message);
      expect(page.fallbackUrl()).toContain('https://cvent.example/e');
    });

    it('offers no payment hand-off button for a paid ticket', async () => {
      const paid = {
        registration_type_id: 'rt',
        admission_item_id: 'paid',
        name: 'Corporate',
        fee: { amount_minor: 1000, currency: 'USD' },
        registration: 'cvent' as const,
        registration_url: 'https://cvent.example/register',
      };
      const page = await openOther(true, baseForm({ tickets: [paid] }), EventRegisterComponent);
      someoneElse(page);
      page.goToStep(2);
      fixture.detectChanges();
      expect(one('event-register-submit')).toBeNull();
      expect(one('event-register-paid-continue')).toBeNull();
      expect(one('event-register-other-paid')?.textContent).toContain('Registration is unavailable right now');
    });

    it('offers someone else from "You’re registered", with no choice of Myself', async () => {
      const page = create({}) as OtherPage;
      http.expectOne(SETUP).flush({ kind: 'registered', eventName: 'Summit', confirmationNumber: 'N1', registerOthers: true });
      await settle();
      fixture.detectChanges();
      expect(one('event-register-someone-else')).not.toBeNull();

      one('event-register-someone-else')?.click();
      http.expectOne(`${SETUP}?for=other`).flush({ kind: 'form', form: baseForm({ contact: undefined }), registerOthers: true });
      await settle();
      page.goToStep(1);
      fixture.detectChanges();
      expect(page.mode()).toBe('other');
      expect(one('event-register-mode')).toBeNull();
      expect(one('event-register-attendee-email')).not.toBeNull();
    });

    const paidTicket = {
      registration_type_id: 'rt',
      admission_item_id: 'paid',
      name: 'Corporate',
      fee: { amount_minor: 1000, currency: 'USD' },
      registration: 'cvent' as const,
      registration_url: 'https://cvent.example/register',
    };

    it('polls a pending registration until confirmed, keeping no confirmation number', async () => {
      const page = await openOther();
      vi.useFakeTimers();
      someoneElse(page);
      const pending = page.submit();
      await vi.advanceTimersByTimeAsync(0);
      http.expectOne(ON_BEHALF).flush({ registration_uid: 'r1', status: 'awaiting_confirmation', next_action: 'check_status' });
      await vi.advanceTimersByTimeAsync(2000);
      http.expectOne('/api/events/summit/register/status/r1').flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none' });
      await pending;
      expect(page.view()).toBe('confirmed');
      expect(page.confirmationNumber()).toBeNull();
    });

    it('says the email will follow when polling runs out', async () => {
      const page = await openOther();
      vi.useFakeTimers();
      someoneElse(page);
      const pending = page.submit();
      await vi.advanceTimersByTimeAsync(0);
      http.expectOne(ON_BEHALF).flush({ registration_uid: 'r1', status: 'awaiting_confirmation', next_action: 'check_status' });
      for (let elapsed = 0; elapsed <= 310_000; elapsed += 2000) {
        await vi.advanceTimersByTimeAsync(2000);
        for (const poll of http.match('/api/events/summit/register/status/r1')) {
          poll.flush({ registration_uid: 'r1', status: 'awaiting_confirmation', next_action: 'check_status' });
        }
      }
      await pending;
      expect(page.view()).toBe('error');
      expect(page.errorMessage()).toContain("They'll get a confirmation email");
    });

    it('speaks of them on a use_fallback outcome', async () => {
      const page = await openOther();
      const { pending, request } = await submitOther(page);
      request.flush({ registration_uid: 'r1', status: 'rejected', next_action: 'use_fallback', error_code: 'already_registered' });
      await pending;
      expect(page.errorMessage()).toBe("They're already registered for this event.");
    });

    it('suggests Myself on invalid_request only while that choice is offered', async () => {
      const page = await openOther();
      const { pending, request } = await submitOther(page);
      request.flush({ code: 'invalid_request' }, { status: 400, statusText: 'Bad Request' });
      await pending;
      expect(page.view()).toBe('form');
      expect(page.errorMessage()).toBe('Please check their details and try again. To register yourself, choose Myself.');

      page.registerSomeoneElse();
      http.expectOne(`${SETUP}?for=other`).flush({ kind: 'form', form: baseForm(), registerOthers: true });
      await settle();
      const again = await submitOther(page);
      again.request.flush({ code: 'invalid_request' }, { status: 400, statusText: 'Bad Request' });
      await again.pending;
      expect(page.errorMessage()).toBe('Please check their details and try again.');
    });

    it('does not call a paid ticket unavailable while its code is being checked', async () => {
      const page = create({ code: 'all' }) as OtherPage;
      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm({ tickets: [paidTicket] }), registerOthers: true, discountCodes: true });
      await settle();
      someoneElse(page);
      page.goToStep(2);
      fixture.detectChanges();
      expect(one('event-register-other-paid')).toBeNull();
      expect(one('event-register-other-checking')).not.toBeNull();
      http.expectOne('/api/events/summit/register/discount-check').flush({
        valid: true,
        route: 'native',
        price_before: { amount_minor: 1000, currency: 'USD' },
        price_after: { amount_minor: 0, currency: 'USD' },
      });
      await settle();
      fixture.detectChanges();
      expect(one('event-register-submit')).not.toBeNull();
    });

    it('offers someone else on the confirmation of a registration of their own that cannot be cancelled', async () => {
      const page = await openOther(true, baseForm(), EventRegisterComponent);
      const pending = page.submit();
      await settle();
      http.expectOne(SUBMIT).flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
      await pending;
      fixture.detectChanges();
      expect(page.view()).toBe('confirmed');
      expect(one('event-register-someone-else')).not.toBeNull();
    });

    it.each([
      ['rejected', 'submit_again', 'The registration could not be completed. Please check their details and try again.'],
      ['rejected', 'none', 'The registration could not be completed.'],
      ['cancelled', 'none', 'This registration was cancelled. You can register them again.'],
    ])('words a %s / %s outcome about them', async (status, nextAction, message) => {
      const page = await openOther();
      const { pending, request } = await submitOther(page);
      request.flush({ registration_uid: 'r1', status, next_action: nextAction });
      await pending;
      expect(page.errorMessage()).toBe(message);
    });

    it('keeps the event site link when a code is refused with no link of its own', async () => {
      const page = create({ code: 'bad' }) as OtherPage;
      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm({ tickets: [paidTicket] }), registerOthers: true, discountCodes: true });
      await settle();
      http.expectOne('/api/events/summit/register/discount-check').flush({
        valid: false,
        reason: 'unknown_code',
        route: 'cvent',
        price_before: { amount_minor: 1000, currency: 'USD' },
        price_after: { amount_minor: 1000, currency: 'USD' },
      });
      await settle();
      someoneElse(page);
      page.goToStep(2);
      fixture.detectChanges();
      expect(one('event-register-other-paid-link')?.getAttribute('href')).toContain('https://cvent.example/register');
    });

    it('does not blame their details for an outage', async () => {
      const page = await openOther();
      const { pending, request } = await submitOther(page);
      request.flush({ registration_uid: 'r1', status: 'rejected', next_action: 'submit_again', error_code: 'upstream_unavailable' });
      await pending;
      expect(page.errorMessage()).toBe('Registration is temporarily unavailable. Please try again.');
    });
  });

  describe('paying for a ticket here (#8131)', () => {
    const STATUS = '/api/events/summit/checkout/cs_test_1';
    const RETURN = { payment: 'success', session_id: 'cs_test_1' };
    const paidTicket = {
      registration_type_id: 'rt',
      admission_item_id: 'paid',
      name: 'Corporate',
      fee: { amount_minor: 1000, currency: 'USD' },
      registration: 'cvent' as const,
      registration_url: 'https://cvent.example/register',
    };

    interface Paying extends Page {
      paysHere: () => boolean;
      paymentRequest: () => unknown;
      onCheckoutFailed: (error: unknown) => void;
    }

    beforeEach(() => sessionStorage.clear());

    it('follows a kept checkout after a reload, and forgets it once the outcome is known', async () => {
      sessionStorage.setItem('lfx-event-payment:summit', 'cs_test_1');
      const page = create({}, StateOnlyRegisterComponent) as Paying;
      http.expectOne(STATUS).flush({ status: 'refunded' });
      await settle();
      http.expectOne(SETUP).flush({ kind: 'form', payments: true, form: baseForm({ tickets: [paidTicket] }) });
      await settle();
      expect(page.view()).toBe('error');
      expect(sessionStorage.getItem('lfx-event-payment:summit')).toBeNull();
    });

    it('leaves a kept checkout alone when registering someone else', () => {
      sessionStorage.setItem('lfx-event-payment:summit', 'cs_test_1');
      create({ for: 'other' }, StateOnlyRegisterComponent);
      http.expectNone(STATUS);
      http.match(() => true);
      expect(sessionStorage.getItem('lfx-event-payment:summit')).toBe('cs_test_1');
    });

    it('keeps the checkout reference when the visitor may not read it right now', async () => {
      sessionStorage.setItem('lfx-event-payment:summit', 'cs_test_1');
      const page = create({}, StateOnlyRegisterComponent) as Paying;
      http.expectOne(STATUS).flush({}, { status: 403, statusText: 'Forbidden' });
      await settle();
      expect(page.view()).toBe('error');
      expect(sessionStorage.getItem('lfx-event-payment:summit')).toBe('cs_test_1');
    });

    function comeBack(): Paying {
      vi.spyOn(Location.prototype, 'path').mockReturnValue('/events/summit/register?payment=success&session_id=cs_test_1&utm_source=x');
      return create(RETURN, StateOnlyRegisterComponent) as Paying;
    }

    it('takes the session id out of the address and shows the registration once the webhook made it', async () => {
      const replace = vi.spyOn(Location.prototype, 'replaceState');
      const page = comeBack();
      expect(replace).toHaveBeenCalledWith('/events/summit/register', 'utm_source=x', null);
      http.expectOne(STATUS).flush({ status: 'registered' });
      await settle();
      http.expectOne(SETUP).flush({ kind: 'registered', eventName: 'Summit', confirmationNumber: 'N1' });
      await settle();
      expect(page.view()).toBe('registered');
    });

    it.each([
      ['refunded', 'refunded'],
      ['attention', 'do not pay again'],
    ])('says what came of a %s payment', async (status, words) => {
      const page = comeBack();
      http.expectOne(STATUS).flush({ status });
      await settle();
      http.expectOne(SETUP).flush({ kind: 'form', payments: true, form: baseForm({ tickets: [paidTicket] }) });
      await settle();
      expect(page.view()).toBe('error');
      expect(page.errorMessage()?.toLowerCase()).toContain(words);
    });

    it('shows the event as it stands when the checkout is not this person’s', async () => {
      const page = comeBack();
      http.expectOne(STATUS).flush({}, { status: 404, statusText: 'Not Found' });
      await settle();
      http.expectOne(SETUP).flush({ kind: 'form', form: baseForm() });
      await settle();
      expect(page.view()).toBe('form');
    });

    async function paying(): Promise<Paying> {
      const page = create({}, StateOnlyRegisterComponent) as Paying;
      http.expectOne(SETUP).flush({ kind: 'form', payments: true, form: baseForm({ tickets: [paidTicket] }) });
      await settle();
      return page;
    }

    it('sends the checked submission with one draft id until the checkout is refused', async () => {
      const page = await paying();
      expect(page.paysHere()).toBe(true);
      const first = page.paymentRequest() as { registrationDraftId: string; admissionItemId: string };
      expect(first.admissionItemId).toBe('paid');
      expect((page.paymentRequest() as typeof first).registrationDraftId).toBe(first.registrationDraftId);
      page.onCheckoutFailed(new HttpErrorResponse({ status: 409, error: { code: 'form_changed' } }));
      http.expectOne(SETUP).flush({ kind: 'form', payments: true, form: baseForm({ tickets: [paidTicket] }) });
      await settle();
      expect((page.paymentRequest() as typeof first).registrationDraftId).not.toBe(first.registrationDraftId);
    });

    it.each([
      [409, 'not_payable'],
      [404, 'not_found'],
    ])('goes back to Cvent when the ticket cannot be paid for here (%i %s)', async (status, code) => {
      const page = await paying();
      expect(page.paymentRequest()).not.toBeNull();
      page.onCheckoutFailed(new HttpErrorResponse({ status, error: { code } }));
      expect(page.paysHere()).toBe(false);
      expect(page.errorMessage()).toContain('Continue on Cvent');
    });
  });
});
