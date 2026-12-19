// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE,
  LINKEDIN_TARGETING_READ_FAILURE_FALLBACK,
  LINKEDIN_TARGETING_READ_FORBIDDEN_MESSAGE,
  LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE,
  LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
} from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { linkedInTargetingReadFailureMessage, linkedInTargetingUpdateFailureOutcome } from './campaign-linkedin-targeting-update-error.utils';

const httpError = (status: number, error: unknown): HttpErrorResponse => new HttpErrorResponse({ status, statusText: 'x', error });
const UNCONFIRMED =
  'the campaign targeting change is unconfirmed — it may or may not have been applied on LinkedIn; verify the targeting in Campaign Manager before retrying';
const DEFINITE = 'the campaign targeting could not be changed on the ad platform; the campaign was not modified';
const ADOPTED = "this campaign's targeting cannot be changed here: it was adopted — change it in LinkedIn Campaign Manager";

describe('linkedInTargetingUpdateFailureOutcome', () => {
  it.each<[string, HttpErrorResponse, { state: string; message: string }]>([
    [
      'a 412',
      httpError(412, { error: 'etag mismatch', code: 'PRECONDITION_FAILED' }),
      { state: 'conflict', message: LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE },
    ],
    ["campaign-service's 409, verbatim", httpError(409, { error: ADOPTED, code: 'CONFLICT' }), { state: 'failed', message: ADOPTED }],
    ["campaign-service's unconfirmed 503", httpError(503, { error: UNCONFIRMED, code: 'SERVICE_UNAVAILABLE' }), { state: 'unconfirmed', message: UNCONFIRMED }],
    ["campaign-service's definite 503", httpError(503, { error: DEFINITE, code: 'SERVICE_UNAVAILABLE' }), { state: 'failed', message: DEFINITE }],
    [
      "campaign-service's 500 after the platform write",
      httpError(500, { error: 'Internal server error', code: 'INTERNAL_ERROR' }),
      { state: 'unconfirmed', message: 'Internal server error' },
    ],
    [
      "the BFF's segment-role check, before any upstream call",
      httpError(503, { error: LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE, code: 'LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE' }),
      { state: 'failed', message: LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE },
    ],
    ['a gateway page', httpError(504, '<html>Gateway Timeout</html>'), { state: 'unconfirmed', message: LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED }],
  ])('%s', (_label, error, expected) => {
    expect(linkedInTargetingUpdateFailureOutcome(error)).toEqual(expected);
  });
});

describe('linkedInTargetingReadFailureMessage (#7505)', () => {
  const SHAPE = 'LinkedIn reports a targetingCriteria shape the update cannot represent';
  it.each<[string, unknown, string]>([
    ['a 403', httpError(403, { error: 'requires global_marketing_ops', code: 'FORBIDDEN' }), LINKEDIN_TARGETING_READ_FORBIDDEN_MESSAGE],
    ["campaign-service's 409, verbatim", httpError(409, { error: SHAPE, code: 'CONFLICT' }), SHAPE],
    ['LinkedIn unreachable', httpError(503, { error: 'LinkedIn could not be read', code: 'SERVICE_UNAVAILABLE' }), LINKEDIN_TARGETING_READ_FAILURE_FALLBACK],
    ['a gateway page', httpError(404, '<html>Not Found</html>'), LINKEDIN_TARGETING_READ_FAILURE_FALLBACK],
    ['not an HTTP error', new Error('boom'), LINKEDIN_TARGETING_READ_FAILURE_FALLBACK],
  ])('%s', (_label, error, expected) => {
    expect(linkedInTargetingReadFailureMessage(error)).toBe(expected);
  });
});
