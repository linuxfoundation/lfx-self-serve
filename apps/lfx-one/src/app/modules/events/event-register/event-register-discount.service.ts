// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import {
  EVENT_REGISTER_DISCOUNT_FREE_TICKET_MESSAGE,
  EVENT_REGISTER_DISCOUNT_INVALID_MESSAGE,
  EVENT_REGISTER_DISCOUNT_RATE_LIMITED_MESSAGE,
  EVENT_REGISTER_DISCOUNT_UNAVAILABLE_MESSAGE,
} from '@lfx-one/shared/constants';
import { EventRegisterDiscountOutcome, EventRegisterDiscountView, EventServiceDiscountCheckResult, EventServiceFormTicket } from '@lfx-one/shared/interfaces';
import { firstValueFrom } from 'rxjs';

/**
 * The discount code of one register page (#6555): the code applied, and what the event service said about it for each ticket. Provided by the
 * page component, so it outlives the page's view switches. The code goes to the BFF in the request body only and is never logged.
 */
@Injectable()
export class EventRegisterDiscountService {
  private readonly http = inject(HttpClient);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly form = new FormGroup({ code: new FormControl<string>('', { nonNullable: true }) });
  public readonly enabled = signal(false);
  public readonly open = signal(false);
  public readonly cooldown = signal(false);
  public readonly appliedCode = signal('');
  private readonly outcomes = signal<ReadonlyMap<string, EventRegisterDiscountOutcome>>(new Map());
  private readonly pending = signal<ReadonlySet<string>>(new Set());
  private slug = '';
  /** Bumped whenever the code or the event changes: an answer for an earlier one is dropped. */
  private epoch = 0;
  private cooldownTimer: ReturnType<typeof setTimeout> | undefined;

  public constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.cooldownTimer));
  }

  public reset(slug: string): void {
    this.slug = slug;
    this.enabled.set(false);
    this.open.set(false);
    clearTimeout(this.cooldownTimer);
    this.cooldown.set(false);
    this.form.reset({ code: '' });
    this.appliedCode.set('');
    this.forget();
  }

  /** The code from the register link: filled in and applied once the form is shown to a person with the box. */
  public prefill(raw: string | null): void {
    const code = this.normalize(raw);
    if (code) {
      this.form.controls.code.setValue(code);
      this.appliedCode.set(code);
      this.open.set(true);
    }
  }

  /** Drops every answer: the form was reloaded, so prices may have changed. */
  public forget(): void {
    this.epoch += 1;
    this.outcomes.set(new Map());
    this.pending.set(new Set());
  }

  /** Applies what is typed. An empty box removes the code. */
  public apply(): void {
    if (this.cooldown()) {
      return;
    }
    const code = this.normalize(this.form.controls.code.value);
    this.form.controls.code.setValue(code);
    this.forget();
    this.appliedCode.set(code);
  }

  /**
   * Asks about the applied code for this ticket, unless there is already an answer. Returns `form_changed` when the page must reload the form:
   * the service says so, or it says a ticket the form still prices is free now.
   */
  public async check(ticket: EventServiceFormTicket | null): Promise<'form_changed' | void> {
    const code = this.appliedCode();
    // The check is a POST with the person's own token and a per-person limit: never from the server render.
    if (!this.isBrowser || !this.enabled() || !code || ticket?.registration !== 'cvent') {
      return;
    }
    const key = this.keyOf(ticket);
    const known = this.outcomes().get(key);
    if (known && 'result' in known) {
      // A reload this answer asked for may have been skipped, the person having moved on: ask for it again.
      return known.result.reason === 'not_needed' ? 'form_changed' : undefined;
    }
    if (this.pending().has(key)) {
      return;
    }
    if (this.cooldown()) {
      this.setOutcome(key, { problem: EVENT_REGISTER_DISCOUNT_RATE_LIMITED_MESSAGE, fallbackUrl: null });
      return;
    }
    const epoch = this.epoch;
    this.pending.update((set) => new Set(set).add(key));
    this.setOutcome(key, null);
    try {
      const result = await firstValueFrom(
        this.http.post<EventServiceDiscountCheckResult>(`/api/events/${encodeURIComponent(this.slug)}/register/discount-check`, {
          registrationTypeId: ticket.registration_type_id,
          admissionItemId: ticket.admission_item_id,
          discountCode: code,
        })
      );
      if (epoch === this.epoch) {
        this.setOutcome(key, { result });
        if (result.reason === 'not_needed') {
          return 'form_changed';
        }
      }
    } catch (error) {
      if (epoch === this.epoch) {
        return this.onCheckError(error, key, ticket);
      }
    } finally {
      if (epoch === this.epoch) {
        this.pending.update((set) => new Set([...set].filter((k) => k !== key)));
      }
    }
  }

  /** The code to submit with this ticket: only one the service says brings it to zero. */
  public codeFor(ticket: EventServiceFormTicket | null): string | null {
    if (!ticket || !this.enabled()) {
      return null;
    }
    const outcome = this.outcomes().get(this.keyOf(ticket));
    if (!outcome || !('result' in outcome)) {
      return null;
    }
    const { valid, route, price_after } = outcome.result;
    return valid && route === 'native' && price_after.amount_minor === 0 ? this.appliedCode() : null;
  }

  public view(
    ticket: EventServiceFormTicket | null,
    format: (fee: EventServiceFormTicket['fee']) => string,
    cventUrl: (url: string | undefined) => string | null
  ): EventRegisterDiscountView {
    if (!ticket || !this.enabled() || !this.appliedCode()) {
      return { kind: 'none' };
    }
    if (ticket.registration !== 'cvent') {
      return { kind: 'free_ticket', text: EVENT_REGISTER_DISCOUNT_FREE_TICKET_MESSAGE };
    }
    const key = this.keyOf(ticket);
    if (this.pending().has(key)) {
      return { kind: 'checking' };
    }
    const outcome = this.outcomes().get(key);
    if (!outcome) {
      return { kind: 'none' };
    }
    if ('problem' in outcome) {
      // A 400 is the service refusing the code; any other problem means it was never looked at.
      const unjudged = outcome.problem !== EVENT_REGISTER_DISCOUNT_INVALID_MESSAGE;
      return { kind: 'message', text: outcome.problem, fallbackUrl: cventUrl(outcome.fallbackUrl ?? undefined), code: unjudged ? this.appliedCode() : '' };
    }
    const { result } = outcome;
    if (this.codeFor(ticket)) {
      return { kind: 'free_with_code', before: format(result.price_before) };
    }
    if (result.reason === 'not_needed') {
      return { kind: 'free_ticket', text: EVENT_REGISTER_DISCOUNT_FREE_TICKET_MESSAGE };
    }
    if (result.reason === 'price_unknown') {
      return { kind: 'message', text: EVENT_REGISTER_DISCOUNT_UNAVAILABLE_MESSAGE, fallbackUrl: cventUrl(result.fallback_url), code: this.appliedCode() };
    }
    if (!result.valid) {
      return { kind: 'message', text: EVENT_REGISTER_DISCOUNT_INVALID_MESSAGE, fallbackUrl: null, code: '' };
    }
    return { kind: 'pay_on_cvent', due: format(result.price_after), url: cventUrl(result.fallback_url), code: result.fallback_code ?? this.appliedCode() };
  }

  private onCheckError(error: unknown, key: string, ticket: EventServiceFormTicket): 'form_changed' | void {
    const http = error instanceof HttpErrorResponse ? error : null;
    const body = http?.error && typeof http.error === 'object' ? (http.error as Record<string, unknown>) : {};
    if (http?.status === 404) {
      // Discounts are off for this person or event: the box goes away, and with it everything the code said.
      this.enabled.set(false);
      this.appliedCode.set('');
      this.forget();
      return;
    }
    if (body['code'] === 'form_changed') {
      return 'form_changed';
    }
    if (http?.status === 429) {
      this.setOutcome(key, { problem: EVENT_REGISTER_DISCOUNT_RATE_LIMITED_MESSAGE, fallbackUrl: null });
      this.startCooldown(Number(http.headers.get('Retry-After')) || 60);
      return;
    }
    if (http?.status === 400) {
      this.setOutcome(key, { problem: EVENT_REGISTER_DISCOUNT_INVALID_MESSAGE, fallbackUrl: null });
      return;
    }
    const fallbackUrl = typeof body['fallback_url'] === 'string' ? body['fallback_url'] : (ticket.registration_url ?? null);
    this.setOutcome(key, { problem: EVENT_REGISTER_DISCOUNT_UNAVAILABLE_MESSAGE, fallbackUrl });
  }

  private setOutcome(key: string, outcome: EventRegisterDiscountOutcome | null): void {
    this.outcomes.update((map) => {
      const next = new Map(map);
      if (outcome) {
        next.set(key, outcome);
      } else {
        next.delete(key);
      }
      return next;
    });
  }

  private startCooldown(seconds: number): void {
    clearTimeout(this.cooldownTimer);
    this.cooldown.set(true);
    this.cooldownTimer = setTimeout(() => this.cooldown.set(false), Math.min(Math.max(seconds, 1), 300) * 1000);
  }

  private keyOf(ticket: EventServiceFormTicket): string {
    return `${ticket.registration_type_id}:${ticket.admission_item_id}`;
  }

  private normalize(raw: string | null | undefined): string {
    return (raw ?? '').trim().toUpperCase();
  }
}
