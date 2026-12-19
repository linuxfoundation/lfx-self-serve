// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  REDDIT_TARGETING_READ_FAILURE_FALLBACK,
  REDDIT_TARGETING_UPDATE_CONFLICT_MESSAGE,
  REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
  REDDIT_TARGETING_UPDATE_VERSION_MISSING_MESSAGE,
} from '@lfx-one/shared/constants/campaign-reddit-targeting-update.constants';
import { describe, expect, it } from 'vitest';

import { redditTargetingReadFailure, redditTargetingUpdateFailureOutcome } from './campaign-reddit-targeting-update-error.utils';

const httpError = (status: number, error: unknown): HttpErrorResponse => new HttpErrorResponse({ status, statusText: 'x', error });
const PARTIAL = 'the targeting change was partially applied; verify in Reddit Ads Manager before retrying';

describe('redditTargetingUpdateFailureOutcome', () => {
  it.each<[string, unknown, { state: string; message: string }]>([
    [
      'a 412',
      httpError(412, { error: 'etag mismatch', code: 'PRECONDITION_FAILED' }),
      { state: 'conflict', message: REDDIT_TARGETING_UPDATE_CONFLICT_MESSAGE },
    ],
    [
      'a 428 as a definite failure, not a conflict',
      httpError(428, { error: 'If-Match required', code: 'PRECONDITION_REQUIRED' }),
      { state: 'failed', message: REDDIT_TARGETING_UPDATE_VERSION_MISSING_MESSAGE },
    ],
    ["campaign-service's 400, verbatim", httpError(400, { error: 'unknown interest', code: 'BAD_REQUEST' }), { state: 'failed', message: 'unknown interest' }],
    ['a partially applied 503, verbatim', httpError(503, { error: PARTIAL, code: 'SERVICE_UNAVAILABLE' }), { state: 'unconfirmed', message: PARTIAL }],
    ['no answer, with the verify advice', httpError(0, null), { state: 'unconfirmed', message: REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED }],
  ])('%s', (_label, error, outcome) => {
    expect(redditTargetingUpdateFailureOutcome(error)).toEqual(outcome);
  });
});

describe('redditTargetingReadFailure', () => {
  it.each<[string, unknown, { status: string; message: string }]>([
    [
      "campaign-service's 409 as not editable",
      httpError(409, { error: 'the campaign was adopted', code: 'CONFLICT' }),
      { status: 'not-editable', message: 'the campaign was adopted' },
    ],
    ['a gateway page as the retry fallback', httpError(502, '<html>'), { status: 'failed', message: REDDIT_TARGETING_READ_FAILURE_FALLBACK }],
  ])('%s', (_label, error, state) => {
    expect(redditTargetingReadFailure(error)).toMatchObject(state);
  });
});
