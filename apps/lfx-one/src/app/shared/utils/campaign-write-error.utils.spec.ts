// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { CAMPAIGN_RESUME_REFUSED_ADOPTED_CODE, CAMPAIGN_RESUME_REFUSED_CODE } from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { classifyCampaignWriteFailure, isBffErrorEnvelope, isCampaignResumeRefusal, isImpersonationReadOnlyRefusal } from './campaign-write-error.utils';

const httpError = (status: number, error: unknown): HttpErrorResponse => new HttpErrorResponse({ status, statusText: 'x', error });

const messages = { conflict: 'refresh first', unconfirmed: 'may have applied — verify in the platform', failureFallback: 'not changed' };
const noValidator = { unconfirmed: messages.unconfirmed, failureFallback: messages.failureFallback };

describe('classifyCampaignWriteFailure', () => {
  it.each([
    ['a 504 with plain proxy text', 504, 'upstream request timeout'],
    ['a 502 with plain proxy text', 502, 'Bad Gateway'],
    ['a 503 with plain proxy text', 503, 'no healthy upstream'],
    ['a 408 with plain proxy text', 408, 'Request Timeout'],
    ['a 500 with an HTML page', 500, '<html><body>Internal error</body></html>'],
    ['a 0 with no body', 0, null],
    ['a JSON body without the envelope code', 502, { error: 'Bad Gateway' }],
  ])('reports %s as unconfirmed', (_label, status, body) => {
    expect(classifyCampaignWriteFailure(httpError(status, body), messages)).toEqual({ state: 'unconfirmed', message: messages.unconfirmed });
    expect(classifyCampaignWriteFailure(httpError(status, body), noValidator)).toEqual({ state: 'unconfirmed', message: messages.unconfirmed });
  });

  it('reports a non-HTTP error as unconfirmed', () => {
    expect(classifyCampaignWriteFailure(new Error('boom'), messages).state).toBe('unconfirmed');
  });

  it('keeps the words of a BFF envelope 503 that carries the unconfirmed marker', () => {
    const message = 'the change is unconfirmed — it may or may not have been applied on the ad platform';
    expect(classifyCampaignWriteFailure(httpError(503, { error: message, code: 'SERVICE_UNAVAILABLE' }), messages)).toEqual({ state: 'unconfirmed', message });
  });

  it('reports a BFF definite refusal as failed, verbatim', () => {
    const message = 'the change could not be made on the ad platform; the campaign was not modified';
    expect(classifyCampaignWriteFailure(httpError(503, { error: message, code: 'SERVICE_UNAVAILABLE' }), messages)).toEqual({ state: 'failed', message });
    expect(classifyCampaignWriteFailure(httpError(400, { error: 'too low', code: 'BAD_REQUEST' }), messages)).toEqual({ state: 'failed', message: 'too low' });
  });

  it('treats a BFF 4xx as a refusal before reading its wording', () => {
    expect(classifyCampaignWriteFailure(httpError(409, { error: 'could not be confirmed', code: 'CONFLICT' }), messages).state).toBe('failed');
    expect(classifyCampaignWriteFailure(httpError(403, { error: 'Forbidden', code: 'FORBIDDEN' }), messages)).toEqual({
      state: 'failed',
      message: 'Forbidden',
    });
  });

  // A 4xx a proxy wrote did not come from the BFF, so nothing says the write was refused: the
  // status alone is not proof, and claiming "not changed" could invite a duplicate write.
  it.each([
    ['a plain-text 403', 403, 'Forbidden'],
    ['an HTML 400', 400, '<html><body>Bad Request</body></html>'],
    ['a plain-text 409', 409, 'Conflict'],
    ['a JSON 400 without the envelope code', 400, { error: 'bad request' }],
    ['a plain-text 412', 412, 'Precondition Failed'],
  ])('reports %s from a proxy as unconfirmed, never as a refusal or a conflict', (_label, status, body) => {
    expect(classifyCampaignWriteFailure(httpError(status, body), messages)).toEqual({ state: 'unconfirmed', message: messages.unconfirmed });
    expect(classifyCampaignWriteFailure(httpError(status, body), noValidator)).toEqual({ state: 'unconfirmed', message: messages.unconfirmed });
  });

  it('reports a 412 as a conflict only when the lever sends a validator', () => {
    expect(classifyCampaignWriteFailure(httpError(412, { error: 'etag', code: 'PRECONDITION_FAILED' }), messages)).toEqual({
      state: 'conflict',
      message: messages.conflict,
    });
    expect(classifyCampaignWriteFailure(httpError(412, { error: 'etag', code: 'PRECONDITION_FAILED' }), noValidator)).toEqual({
      state: 'failed',
      message: 'etag',
    });
  });

  it('with a definite-failure marker, reports a BFF 503 without it as unconfirmed', () => {
    const marked = { ...messages, definiteFailureMarker: 'was not modified' };
    expect(classifyCampaignWriteFailure(httpError(503, { error: 'Service Unavailable', code: 'SERVICE_UNAVAILABLE' }), marked)).toEqual({
      state: 'unconfirmed',
      message: messages.unconfirmed,
    });
    expect(classifyCampaignWriteFailure(httpError(503, { error: 'Service Unavailable', code: 'SERVICE_UNAVAILABLE' }), messages).state).toBe('failed');
  });
});

describe('isBffErrorEnvelope', () => {
  it.each([
    [{ error: 'x', code: 'CONFLICT' }, true],
    [{ error: 'x' }, false],
    [{ message: 'x', code: 'CONFLICT' }, false],
    ['plain text', false],
    [null, false],
    [[{ error: 'x', code: 'y' }], false],
  ])('%j → %s', (body, expected) => {
    expect(isBffErrorEnvelope(body)).toBe(expected);
  });
});

describe('isCampaignResumeRefusal', () => {
  it.each([
    ['a BFF 409 coded CAMPAIGN_RESUME_REFUSED', httpError(409, { error: 'resume it in LinkedIn Ads itself', code: CAMPAIGN_RESUME_REFUSED_CODE }), true],
    [
      'a BFF 409 coded CAMPAIGN_RESUME_REFUSED_ADOPTED',
      httpError(409, { error: 'resume it in Reddit Ads itself', code: CAMPAIGN_RESUME_REFUSED_ADOPTED_CODE }),
      true,
    ],
    ['a BFF 409 with another code', httpError(409, { error: 'refused', code: 'CLIENT_ERROR' }), false],
    ['the code on another status', httpError(412, { error: 'stale', code: CAMPAIGN_RESUME_REFUSED_CODE }), false],
    ["a proxy's plain-text 409", httpError(409, 'Conflict'), false],
    ['a non-HTTP error', new Error(CAMPAIGN_RESUME_REFUSED_CODE), false],
  ])('%s → %s', (_label, error, expected) => {
    expect(isCampaignResumeRefusal(error)).toBe(expected);
  });
});

describe('isImpersonationReadOnlyRefusal (#7508)', () => {
  it.each([
    ['a BFF 403 coded IMPERSONATION_READ_ONLY', httpError(403, { error: 'not while impersonating', code: 'IMPERSONATION_READ_ONLY' }), true],
    ['a BFF 403 with another code', httpError(403, { error: 'forbidden', code: 'FORBIDDEN' }), false],
    ['the code on another status', httpError(409, { error: 'refused', code: 'IMPERSONATION_READ_ONLY' }), false],
    ["a proxy's plain-text 403", httpError(403, 'Forbidden'), false],
  ])('%s → %s', (_label, error, expected) => {
    expect(isImpersonationReadOnlyRefusal(error)).toBe(expected);
  });
});
