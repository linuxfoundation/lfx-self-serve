// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  MENTORSHIP_MENTEE_COMPLETION_LETTER_ERROR_FALLBACK,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_STALE_ERROR_MESSAGES,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_DETAIL,
  MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_SUMMARY,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { MessageService } from 'primeng/api';
import { Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MenteeCompletionLetterService } from './mentee-completion-letter.service';

describe('MenteeCompletionLetterService', () => {
  const APPLICATION_ID = '6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

  let service: MenteeCompletionLetterService;
  let add: ReturnType<typeof vi.fn>;
  let sendMenteeCompletionLetter: ReturnType<typeof vi.fn<(id: string) => Observable<void>>>;
  let clearMenteeCaches: ReturnType<typeof vi.fn>;

  const httpError = (status: number, error: unknown = null) => new HttpErrorResponse({ status, error });

  beforeEach(() => {
    add = vi.fn();
    sendMenteeCompletionLetter = vi.fn(() => of(undefined));
    clearMenteeCaches = vi.fn();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        MenteeCompletionLetterService,
        { provide: MessageService, useValue: { add } },
        { provide: MentorshipMenteeService, useValue: { sendMenteeCompletionLetter, clearMenteeCaches } },
      ],
    });

    service = TestBed.inject(MenteeCompletionLetterService);
  });

  it('sends the letter, toasts success, marks the application sent and re-reads nothing', () => {
    service.send(APPLICATION_ID);

    expect(sendMenteeCompletionLetter).toHaveBeenCalledWith(APPLICATION_ID);
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_SUMMARY,
        detail: MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_DETAIL,
      })
    );
    expect(service.sentIds().has(APPLICATION_ID)).toBe(true);
    expect(service.sendingId()).toBeNull();
    expect(clearMenteeCaches).not.toHaveBeenCalled();
  });

  it('does not send the same letter twice from one page', () => {
    service.send(APPLICATION_ID);
    service.send(APPLICATION_ID);

    expect(sendMenteeCompletionLetter).toHaveBeenCalledTimes(1);
  });

  it('marks the application busy while the send is in flight and ignores another request', () => {
    const pending = new Subject<void>();
    sendMenteeCompletionLetter.mockReturnValueOnce(pending);

    service.send(APPLICATION_ID);
    expect(service.sendingId()).toBe(APPLICATION_ID);

    service.send('another-application');
    expect(sendMenteeCompletionLetter).toHaveBeenCalledTimes(1);

    pending.next();
    pending.complete();
    expect(service.sendingId()).toBeNull();
    expect(service.sentIds().has(APPLICATION_ID)).toBe(true);
  });

  it.each([404, 409])('shows the stale copy for a %i and re-reads the applications', (status) => {
    sendMenteeCompletionLetter.mockReturnValueOnce(throwError(() => httpError(status, { error: 'upstream text' })));

    service.send(APPLICATION_ID);

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: MENTORSHIP_MENTEE_COMPLETION_LETTER_STALE_ERROR_MESSAGES[status] }));
    expect(clearMenteeCaches).toHaveBeenCalledTimes(1);
    expect(service.sentIds().size).toBe(0);
    expect(service.sendingId()).toBeNull();
  });

  it('shows the server message for the impersonation 403 and keeps the applications', () => {
    const message = 'This action is not available while impersonating a user';
    sendMenteeCompletionLetter.mockReturnValueOnce(throwError(() => httpError(403, { error: message, code: 'IMPERSONATION_READ_ONLY' })));

    service.send(APPLICATION_ID);

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: message }));
    expect(clearMenteeCaches).not.toHaveBeenCalled();
  });

  it('shows the server message for the 429 cooldown and lets the mentee try again', () => {
    const message = 'too many requests: the completion letter was sent in the last 10 minutes; try again later';
    sendMenteeCompletionLetter.mockReturnValueOnce(throwError(() => httpError(429, { error: message, code: 'TOO_MANY_REQUESTS' })));

    service.send(APPLICATION_ID);

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: message }));
    expect(clearMenteeCaches).not.toHaveBeenCalled();
    expect(service.sentIds().size).toBe(0);
  });

  it.each([
    [0, null],
    [500, null],
    [500, { error: 'internal server error', code: 'INTERNAL_ERROR' }],
    [503, { error: 'upstream unavailable', code: 'SERVICE_UNAVAILABLE' }],
  ])('shows the fallback for a %i with no message a person wrote and lets the mentee try again', (status, body) => {
    sendMenteeCompletionLetter.mockReturnValueOnce(throwError(() => httpError(status, body)));

    service.send(APPLICATION_ID);

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: MENTORSHIP_MENTEE_COMPLETION_LETTER_ERROR_FALLBACK }));
    expect(clearMenteeCaches).not.toHaveBeenCalled();

    service.send(APPLICATION_ID);
    expect(sendMenteeCompletionLetter).toHaveBeenCalledTimes(2);
  });
});
