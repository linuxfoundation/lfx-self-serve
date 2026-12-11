// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { QrCodeComponent } from '@app/shared/components/qr-code/qr-code.component';
import {
  EventRegisterPageState,
  EventServiceAnswer,
  EventServiceContactDetails,
  EventServiceFormQuestion,
  EventServiceFormTicket,
  EventServiceRegistrationForm,
  EventServiceRegistrationStatus,
} from '@lfx-one/shared/interfaces';
import { firstValueFrom } from 'rxjs';

type PageView = 'loading' | 'form' | 'submitting' | 'confirming' | 'confirmed' | 'registered' | 'unavailable' | 'error';

const TRACKING_KEY = /^(utm_[a-z0-9_]+|ref|gclid|fbclid|msclkid|li_fat_id|twclid|ttclid|dclid)$/i;
const CONTACT_FIELDS: { key: keyof EventServiceContactDetails; label: string; required?: boolean; max: number }[] = [
  { key: 'first_name', label: 'First name', required: true, max: 30 },
  { key: 'last_name', label: 'Last name', required: true, max: 50 },
  { key: 'company', label: 'Company', max: 100 },
  { key: 'job_title', label: 'Job title', max: 100 },
];
/** Status polling: every 2s for the first 30s, then every 10s up to 5 minutes (event service Frontend integration guide, step 4). */
const POLL_FAST_MS = 2000;
const POLL_FAST_WINDOW_MS = 30_000;
const POLL_SLOW_MS = 10_000;
const POLL_TOTAL_MS = 300_000;

/**
 * Native registration page. Everything goes through the BFF to lfx-v2-event-service: setup (settings, "already registered", form),
 * submit (one Idempotency-Key per attempt, reused on retry) and a status poll. Paid tickets are not registered here: the page shows the price and
 * sends the person to the service's Cvent link. Answers, contact details and the confirmation number are never logged or sent to analytics.
 */
@Component({
  selector: 'lfx-event-register',
  imports: [QrCodeComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-register.component.html',
})
export class EventRegisterComponent {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyed = signal(false);

  protected readonly slug = this.route.snapshot.paramMap.get('slug') ?? '';
  protected readonly view = signal<PageView>('loading');
  protected readonly form = signal<EventServiceRegistrationForm | null>(null);
  protected readonly selectedTicketId = signal('');
  protected readonly contact = signal<EventServiceContactDetails>({});
  protected readonly answers = signal<Record<string, string[]>>({});
  protected readonly cooldown = signal(false);
  protected readonly fieldErrors = signal<Set<string>>(new Set());
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly fallbackUrl = signal<string | null>(null);
  protected readonly confirmationNumber = signal<string | null>(null);
  protected readonly registeredTicketName = signal<string | null>(null);
  protected readonly contactFields = CONTACT_FIELDS;

  protected readonly selectedTicket = computed<EventServiceFormTicket | null>(() => {
    const id = this.selectedTicketId();
    return this.form()?.tickets.find((t) => this.ticketKey(t) === id) ?? null;
  });
  protected readonly isPaidTicket = computed(() => this.selectedTicket()?.registration === 'cvent');

  /** One per attempt: reused when the same submission is retried, replaced when the person edits or the service rejected the attempt. */
  private idempotencyKey: string | null = null;

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.destroyed.set(true));
    void this.load();
  }

  protected formatFee(ticket: EventServiceFormTicket): string {
    if (ticket.fee.amount_minor === 0) {
      return 'Free';
    }
    const digits = new Intl.NumberFormat('en-US', { style: 'currency', currency: ticket.fee.currency }).resolvedOptions().maximumFractionDigits ?? 2;
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: ticket.fee.currency }).format(ticket.fee.amount_minor / 10 ** digits);
  }

  /** Link for a paid ticket: the service's Cvent page with the campaign parameters kept. The sign-in hop is Cvent's / LFX's own. */
  protected paidHandoffUrl(): string | null {
    const raw = this.selectedTicket()?.registration_url;
    if (!raw) {
      return null;
    }
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:') {
        return null;
      }
      for (const [key, value] of Object.entries(this.readAttribution())) {
        url.searchParams.set(key, value);
      }
      return url.toString();
    } catch {
      return null;
    }
  }

  /** The service keys a ticket by the registration type AND admission item pair; an admission item alone is not unique. */
  protected ticketKey(ticket: EventServiceFormTicket): string {
    return `${ticket.registration_type_id}:${ticket.admission_item_id}`;
  }

  protected selectTicket(id: string): void {
    if (this.view() === 'submitting') {
      return; // an edit now would be discarded by the in-flight attempt and would drop its idempotency key
    }
    this.selectedTicketId.set(id);
    this.idempotencyKey = null;
  }

  protected setContact(key: keyof EventServiceContactDetails, value: string): void {
    if (this.view() === 'submitting') {
      return; // an edit now would be discarded by the in-flight attempt and would drop its idempotency key
    }
    this.contact.update((c) => ({ ...c, [key]: value }));
    this.idempotencyKey = null;
  }

  protected setText(question: EventServiceFormQuestion, value: string): void {
    if (this.view() === 'submitting') {
      return; // an edit now would be discarded by the in-flight attempt and would drop its idempotency key
    }
    this.answers.update((a) => ({ ...a, [question.id]: value.trim() ? [value] : [] }));
    this.idempotencyKey = null;
  }

  protected setChoice(question: EventServiceFormQuestion, choiceText: string, checked: boolean): void {
    if (this.view() === 'submitting') {
      return; // an edit now would be discarded by the in-flight attempt and would drop its idempotency key
    }
    this.answers.update((current) => {
      const existing = current[question.id] || [];
      let next: string[];
      if (question.type === 'SingleChoice') {
        next = checked ? [choiceText] : [];
      } else if (checked) {
        next = [...new Set([...existing, choiceText])];
      } else {
        next = existing.filter((v) => v !== choiceText);
      }
      return { ...current, [question.id]: next };
    });
    this.idempotencyKey = null;
  }

  protected textValue(question: EventServiceFormQuestion): string {
    return this.answers()[question.id]?.[0] ?? '';
  }

  protected isChosen(question: EventServiceFormQuestion, choiceText: string): boolean {
    return (this.answers()[question.id] ?? []).includes(choiceText);
  }

  protected hasError(id: string): boolean {
    return this.fieldErrors().has(id);
  }

  protected async submit(): Promise<void> {
    const form = this.form();
    const ticket = this.selectedTicket();
    if (this.view() !== 'form' || this.cooldown() || !form || !ticket || ticket.registration !== 'native') {
      return;
    }
    const missing = this.validate(form);
    this.fieldErrors.set(missing);
    if (missing.size > 0) {
      this.errorMessage.set('Please complete or shorten the highlighted fields.');
      return;
    }
    this.errorMessage.set(null);
    this.view.set('submitting');
    this.idempotencyKey ??= crypto.randomUUID();

    const answers: EventServiceAnswer[] = form.questions
      .map((q) => ({ question_id: q.id, values: this.answers()[q.id] ?? [] }))
      .filter((a) => a.values.length > 0);
    // Only the fields the person can see and correct are submitted; hidden prefill (address) is left to the service's profile fallback.
    const shown = new Set<string>(CONTACT_FIELDS.map((f) => f.key));
    const contact = Object.fromEntries(Object.entries(this.contact()).filter(([k, v]) => shown.has(k) && typeof v === 'string' && v.trim() !== ''));
    const attribution = this.readAttribution();

    try {
      const result = await firstValueFrom(
        this.http.post<EventServiceRegistrationStatus>(
          `/api/events/${encodeURIComponent(this.slug)}/register`,
          {
            registrationTypeId: ticket.registration_type_id,
            admissionItemId: ticket.admission_item_id,
            formRevision: form.form_revision,
            answers,
            contact,
            ...(Object.keys(attribution).length > 0 ? { attribution } : {}),
          },
          { headers: { 'Idempotency-Key': this.idempotencyKey } }
        )
      );
      await this.follow(result);
    } catch (error) {
      this.handleSubmitError(error);
    }
  }

  private async load(): Promise<void> {
    try {
      const state = await firstValueFrom(this.http.get<EventRegisterPageState>(`/api/events/${encodeURIComponent(this.slug)}/register/setup`));
      this.applyState(state);
    } catch (error) {
      this.errorMessage.set(this.messageFor(error));
      this.view.set('error');
    }
  }

  /** Shows what the setup says; also used after a form_changed reload, where the person may now be registered or the event closed. */
  private applyState(state: EventRegisterPageState): void {
    switch (state.kind) {
      case 'registered':
        this.confirmationNumber.set(state.confirmationNumber);
        this.registeredTicketName.set(state.ticketName ?? null);
        this.view.set('registered');
        return;
      case 'unavailable':
        this.fallbackUrl.set(state.fallbackUrl ?? null);
        this.view.set('unavailable');
        return;
      case 'form': {
        const previous = this.selectedTicketId();
        const keep = state.form.tickets.some((t) => this.ticketKey(t) === previous);
        const preferred = state.form.tickets.find((t) => t.registration === 'native') ?? state.form.tickets[0];
        const before = new Map((this.form()?.questions ?? []).map((q) => [q.id, q]));
        this.answers.update((a) => {
          const kept: Record<string, string[]> = {};
          for (const q of state.form.questions) {
            const values = a[q.id];
            const old = before.get(q.id);
            if (!values || !old || old.type !== q.type) {
              continue;
            }
            // Choice answers survive only while the choice is still offered; text answers survive as typed.
            kept[q.id] = q.choices.length > 0 ? values.filter((v) => q.choices.some((c) => c.text === v)) : values;
          }
          return kept;
        });
        this.form.set(state.form);
        if (Object.keys(this.contact()).length === 0) {
          this.contact.set({ ...(state.form.contact ?? {}) });
        }
        if (!keep) {
          this.selectedTicketId.set(preferred ? this.ticketKey(preferred) : '');
        }
        this.view.set('form');
        return;
      }
    }
  }

  /** 200 confirmed ends here; anything else polls the status until confirmed, rejected or the schedule runs out. */
  private async follow(initial: EventServiceRegistrationStatus): Promise<void> {
    let status = initial;
    const started = Date.now();
    this.view.set(status.status === 'confirmed' && status.next_action !== 'check_status' ? 'confirmed' : 'confirming');
    while (!this.destroyed()) {
      // confirmed with next_action check_status means a cancellation is still pending: keep polling before showing the confirmation.
      if (status.status === 'confirmed' && status.next_action !== 'check_status') {
        this.confirmationNumber.set(status.confirmation_number ?? null);
        this.view.set('confirmed');
        return;
      }
      // failed_needs_attention with next_action check_status is still being established by the service: keep polling.
      if (['rejected', 'cancelled'].includes(status.status) || (status.status === 'failed_needs_attention' && status.next_action !== 'check_status')) {
        this.onRejected(status);
        return;
      }
      const elapsed = Date.now() - started;
      if (elapsed >= POLL_TOTAL_MS) {
        this.errorMessage.set('We are still confirming your registration. Keep this page open or come back to it later to check.');
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, elapsed < POLL_FAST_WINDOW_MS ? POLL_FAST_MS : POLL_SLOW_MS));
      try {
        status = await firstValueFrom(
          this.http.get<EventServiceRegistrationStatus>(
            `/api/events/${encodeURIComponent(this.slug)}/register/status/${encodeURIComponent(initial.registration_uid)}`
          )
        );
      } catch (error) {
        // 401/403/404 will not get better by waiting (expired session, not this person's attempt): stop and say so.
        // Anything else is transient: keep waiting on the same schedule.
        if (error instanceof HttpErrorResponse && [401, 403, 404].includes(error.status)) {
          this.errorMessage.set(
            error.status === 401 ? 'Your session expired. Please sign in again to check your registration.' : 'We could not check this registration.'
          );
          this.view.set('error');
          return;
        }
      }
    }
  }

  private onRejected(status: EventServiceRegistrationStatus): void {
    this.fallbackUrl.set(status.fallback_url ?? null);
    this.idempotencyKey = null;
    if (status.status === 'cancelled') {
      // The service allows registering again after a cancellation: restore the form with a note, not a failure.
      this.errorMessage.set('This registration was cancelled. You can register again.');
      this.view.set('form');
      return;
    }
    this.applyNextAction(status.next_action, null);
  }

  /** Follows the service's `next_action`: use_fallback is terminal (the handoff link), retry_later waits, submit_again returns to the form. */
  private applyNextAction(action: string | undefined, retryAfterSeconds: number | null): void {
    if (action === 'use_fallback') {
      this.errorMessage.set('Registration for this event continues on the event site.');
      this.view.set('error');
      return;
    }
    if (action === 'retry_later') {
      this.errorMessage.set('Registration is busy right now. Please try again in a moment.');
      this.startCooldown(retryAfterSeconds ?? 30);
    } else if (action === 'submit_again') {
      this.errorMessage.set('Your registration could not be completed. Please check your answers and try again.');
    } else {
      // none / check_status / unknown: the service did not mark this retryable, so the page does not invite another attempt.
      this.errorMessage.set('Your registration could not be completed.');
      this.view.set('error');
      return;
    }
    this.view.set('form');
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

  private handleSubmitError(error: unknown): void {
    const http = error instanceof HttpErrorResponse ? error : null;
    const body = http?.error && typeof http.error === 'object' ? (http.error as Record<string, unknown>) : {};
    const code = typeof body['code'] === 'string' ? body['code'] : '';
    if (typeof body['fallback_url'] === 'string') {
      this.fallbackUrl.set(body['fallback_url']);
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
      this.applyNextAction(typeof body['next_action'] === 'string' ? body['next_action'] : undefined, null);
      return;
    }
    this.errorMessage.set(this.messageFor(error));
    if (http?.status === 429) {
      this.startCooldown(this.retryAfterSeconds(http.headers.get('Retry-After')));
    }
    const terminal = code === 'registration_unavailable' || code === 'impersonation_not_allowed' || code === 'IMPERSONATION_READ_ONLY';
    // 503 and network errors keep the key (retry is safe); everything else returns to the form.
    this.view.set(terminal ? 'error' : 'form');
  }

  private async reloadFormKeepingAnswers(): Promise<void> {
    try {
      this.applyState(await firstValueFrom(this.http.get<EventRegisterPageState>(`/api/events/${encodeURIComponent(this.slug)}/register/setup`)));
    } catch (error) {
      // Keep the filled form and the old revision: the person can submit again, which re-reads the form server-side.
      this.errorMessage.set(this.messageFor(error));
      this.view.set('form');
    }
  }

  private validate(form: EventServiceRegistrationForm): Set<string> {
    const missing = new Set<string>();
    for (const field of CONTACT_FIELDS) {
      const value = this.contact()[field.key] ?? '';
      // Limits are the event service's (first name 30, last name 50, company and job title 100).
      if ((field.required && !value.trim()) || value.length > field.max) {
        missing.add(field.key);
      }
    }
    for (const question of form.questions) {
      if (question.required && (this.answers()[question.id] ?? []).length === 0) {
        missing.add(question.id);
      }
    }
    return missing;
  }

  private readAttribution(): Record<string, string> {
    const out: Record<string, string> = {};
    const params = this.route.snapshot.queryParamMap;
    for (const key of params.keys) {
      const value = params.get(key);
      if (value && TRACKING_KEY.test(key)) {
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
