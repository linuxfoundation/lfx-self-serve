// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { EventServiceRegistrationForm } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

// The component keeps its state in protected members; the spec drives it the way the template does.
interface Page {
  view: () => string;
  answers: () => Record<string, string[]>;
  contact: () => Record<string, string>;
  setContact: (key: string, value: string) => void;
  setChoice: (question: unknown, text: string, checked: boolean) => void;
  setText: (question: unknown, value: string) => void;
  submit: () => Promise<void>;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
}

describe('EventRegisterComponent', () => {
  let http: HttpTestingController;

  async function open(form: EventServiceRegistrationForm): Promise<Page> {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: new Map([['slug', 'summit']]), queryParamMap: { keys: [], get: () => null } } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const component = TestBed.createComponent(EventRegisterComponent).componentInstance as unknown as Page;
    http.expectOne(SETUP).flush({ kind: 'form', form });
    await settle();
    return component;
  }

  beforeEach(() => vi.useRealTimers());
  afterEach(() => {
    vi.useRealTimers();
    http?.verify();
  });

  it('blocks edits while a submit is in flight and reuses the same Idempotency-Key when a 503 is retried', async () => {
    const page = await open(baseForm());

    const first = page.submit();
    await settle();
    const firstRequest = http.expectOne(SUBMIT);
    const key = firstRequest.request.headers.get('Idempotency-Key');
    expect(key).toBeTruthy();

    page.setContact('company', 'Edited while pending');
    expect(page.contact()['company']).toBe('Example');

    firstRequest.flush({ code: 'upstream_unavailable' }, { status: 503, statusText: 'Service Unavailable' });
    await first;
    expect(page.view()).toBe('form');

    const retry = page.submit();
    await settle();
    const retryRequest = http.expectOne(SUBMIT);
    expect(retryRequest.request.headers.get('Idempotency-Key')).toBe(key);
    retryRequest.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' });
    await retry;
    expect(page.view()).toBe('confirmed');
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

  it('submits only the contact fields the page shows', async () => {
    const page = await open(baseForm());

    const submit = page.submit();
    await settle();
    const request = http.expectOne(SUBMIT);
    expect(request.request.body.contact).toEqual({ first_name: 'Jane', last_name: 'Doe', company: 'Example' });
    request.flush({ registration_uid: 'r1', status: 'confirmed', next_action: 'none' });
    await submit;
  });

  it('after form_changed keeps an answer only while its choice exists and its question type is unchanged', async () => {
    const choice = (id: string, texts: string[]) => ({
      id,
      text: id,
      type: 'SingleChoice' as const,
      choices: texts.map((text) => ({ text })),
      required: false,
    });
    const text = (id: string) => ({ id, text: id, type: 'OpenEndedTextOneLine' as const, choices: [], required: false });
    const page = await open(baseForm({ questions: [choice('q1', ['A', 'B']), text('q2'), choice('q3', ['A'])] }));

    page.setChoice({ id: 'q1', type: 'SingleChoice' }, 'B', true);
    page.setText({ id: 'q2' }, 'typed');
    page.setChoice({ id: 'q3', type: 'SingleChoice' }, 'A', true);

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

    expect(page.answers()['q1']).toEqual([]);
    expect(page.answers()['q2']).toEqual(['typed']);
    expect(page.answers()['q3']).toBeUndefined();
    expect(page.view()).toBe('form');
  });
});
