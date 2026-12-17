// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { serverAuthoredMessage } from '@app/shared/utils/http-error.utils';
import {
  MENTORSHIP_MENTEE_COMPLETION_LETTER_ERROR_FALLBACK,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_ERROR_SUMMARY,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_STALE_ERROR_MESSAGES,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_DETAIL,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_SUMMARY,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_TOAST_LIFE,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { MessageService } from 'primeng/api';
import { finalize } from 'rxjs';

/**
 * Emails a graduate their completion letter again from a Graduated application card. Provided per
 * page, so the sending and sent state belongs to that page and resets when it is opened again.
 *
 * A success toasts and marks the application sent, which keeps its button disabled for the rest of
 * the page's life. A failure that means the page is out of date (see
 * `MENTORSHIP_MENTEE_COMPLETION_LETTER_STALE_ERROR_MESSAGES`) toasts that copy and re-reads the list.
 * Any other failure toasts the message the BFF sent (the impersonation guard's 403, upstream's 429
 * cooldown, ...), or the fallback when it sent none a person wrote, and leaves the button enabled so
 * the mentee can try again.
 */
@Injectable()
export class MenteeCompletionLetterService {
  private readonly messageService = inject(MessageService);
  private readonly menteeService = inject(MentorshipMenteeService);

  private readonly sendingIdSignal = signal<string | null>(null);
  private readonly sentIdsSignal = signal<ReadonlySet<string>>(new Set());

  /** The application whose letter is being sent, or `null`. Pages disable every letter button while set. */
  public readonly sendingId = this.sendingIdSignal.asReadonly();

  /** The applications whose letter was sent from this page. Their buttons stay disabled. */
  public readonly sentIds = this.sentIdsSignal.asReadonly();

  /** Sends the letter for the application. Ignored while another send is in flight or once it was sent. */
  public send(applicationId: string): void {
    if (this.sendingIdSignal() || this.sentIdsSignal().has(applicationId)) {
      return;
    }

    this.sendingIdSignal.set(applicationId);
    this.menteeService
      .sendMenteeCompletionLetter(applicationId)
      .pipe(finalize(() => this.sendingIdSignal.set(null)))
      .subscribe({
        next: () => {
          this.sentIdsSignal.update((ids) => new Set(ids).add(applicationId));
          this.messageService.add({
            severity: 'success',
            summary: MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_SUMMARY,
            detail: MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_DETAIL,
            life: MENTORSHIP_MENTEE_COMPLETION_LETTER_TOAST_LIFE,
          });
        },
        error: (err: HttpErrorResponse) => this.showSendError(err),
      });
  }

  private showSendError(err: HttpErrorResponse): void {
    const staleMessage = MENTORSHIP_MENTEE_COMPLETION_LETTER_STALE_ERROR_MESSAGES[err.status];
    if (staleMessage) {
      this.menteeService.clearMenteeCaches();
    }
    const detail = staleMessage ?? serverAuthoredMessage(err, MENTORSHIP_MENTEE_COMPLETION_LETTER_ERROR_FALLBACK);

    this.messageService.add({
      severity: 'error',
      summary: MENTORSHIP_MENTEE_COMPLETION_LETTER_ERROR_SUMMARY,
      detail,
      life: MENTORSHIP_MENTEE_COMPLETION_LETTER_TOAST_LIFE,
    });
  }
}
