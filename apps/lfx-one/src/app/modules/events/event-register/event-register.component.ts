// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { QrCodeComponent } from '@app/shared/components/qr-code/qr-code.component';
import { UserService } from '@app/shared/services/user.service';
import { REGISTRATION_TRACKING_KEYS, REGISTRATION_TRACKING_UTM_PREFIX } from '@lfx-one/shared/constants';
import { RegistrationAnswerInput, RegistrationPageSetup, RegistrationSubmitResponse, RegistrationTracking } from '@lfx-one/shared/interfaces';
import { firstValueFrom } from 'rxjs';

type PageState = 'loading' | 'form' | 'unavailable' | 'submitting' | 'done';

/**
 * Minimal native registration page (#6529): Attendee ticket, prefilled details, event questions, Submit, then the
 * confirmation number and a plain QR of it. Marketing query keys (utm_*, click ids, ref) are forwarded untouched in
 * the submit body; the server decides what reaches Cvent's referenceId.
 */
@Component({
  selector: 'lfx-event-register',
  imports: [QrCodeComponent],
  templateUrl: './event-register.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventRegisterComponent {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly userService = inject(UserService);

  protected readonly slug = this.route.snapshot.paramMap.get('slug') ?? '';
  protected readonly state = signal<PageState>('loading');
  protected readonly setup = signal<RegistrationPageSetup | null>(null);
  protected readonly result = signal<RegistrationSubmitResponse | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly email = computed(() => this.userService.user()?.email ?? '');
  protected readonly firstName = signal(this.userService.user()?.given_name ?? '');
  protected readonly lastName = signal(this.userService.user()?.family_name ?? '');
  private readonly answers = signal<Record<string, RegistrationAnswerInput>>({});

  public constructor() {
    void this.load();
  }

  protected setAnswer(questionId: string, value: string, isChoice: boolean): void {
    this.answers.update((current) => ({ ...current, [questionId]: isChoice ? { questionId, choiceIds: value ? [value] : [] } : { questionId, text: value } }));
  }

  protected async submit(): Promise<void> {
    if (this.state() !== 'form') {
      return;
    }
    this.errorMessage.set(null);
    this.state.set('submitting');
    try {
      const response = await firstValueFrom(
        this.http.post<RegistrationSubmitResponse>(`/api/events/${encodeURIComponent(this.slug)}/register`, {
          firstName: this.firstName(),
          lastName: this.lastName(),
          answers: Object.values(this.answers()),
          tracking: this.readTracking(),
        })
      );
      this.result.set(response);
      this.state.set('done');
    } catch (error) {
      this.errorMessage.set(this.messageFor(error));
      this.state.set('form');
    }
  }

  private async load(): Promise<void> {
    try {
      this.setup.set(await firstValueFrom(this.http.get<RegistrationPageSetup>(`/api/events/${encodeURIComponent(this.slug)}/register/setup`)));
      this.state.set('form');
    } catch (error) {
      this.errorMessage.set(this.messageFor(error));
      this.state.set('unavailable');
    }
  }

  private readTracking(): RegistrationTracking {
    const tracking: RegistrationTracking = {};
    const params = this.route.snapshot.queryParamMap;
    for (const key of params.keys) {
      const value = params.get(key);
      if (value && (key.startsWith(REGISTRATION_TRACKING_UTM_PREFIX) || (REGISTRATION_TRACKING_KEYS as readonly string[]).includes(key))) {
        tracking[key] = value;
      }
    }
    return tracking;
  }

  private messageFor(error: unknown): string {
    const body = error instanceof HttpErrorResponse ? error.error : null;
    // The BFF error envelope is `{ error, code, path }`: `error` is the client-safe copy.
    const message = body && typeof body === 'object' && typeof body.error === 'string' ? body.error : null;
    return message ?? 'Something went wrong. Please try again.';
  }
}
