// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  LINKEDIN_SCHEDULE_UPDATE_CONFLICT_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
  LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE,
  REDDIT_SCHEDULE_UPDATE_CONFLICT_MESSAGE,
  REDDIT_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  REDDIT_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
  REDDIT_SCHEDULE_UPDATE_VERIFY_ADVICE,
} from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { linkedInScheduleUpdateFailureOutcome } from './campaign-linkedin-schedule-update-error.utils';

const httpError = (status: number, error: unknown): HttpErrorResponse => new HttpErrorResponse({ status, statusText: 'x', error });
const GATE_OFF =
  'the requested end date is not accepted: LinkedIn end-date updates are disabled on this deployment (LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED is not "true"); ask an operator to set it, or change the end date in LinkedIn Campaign Manager';
const UNCONFIRMED =
  'the campaign end date change is unconfirmed — it may or may not have been applied on LinkedIn; verify the end date in Campaign Manager before retrying';
const DEFINITE = 'the campaign end date could not be changed on the ad platform; the campaign was not modified';

describe('linkedInScheduleUpdateFailureOutcome', () => {
  it.each<[string, HttpErrorResponse, { state: string; message: string }]>([
    [
      'a 412',
      httpError(412, { error: 'etag mismatch', code: 'PRECONDITION_FAILED' }),
      { state: 'conflict', message: LINKEDIN_SCHEDULE_UPDATE_CONFLICT_MESSAGE },
    ],
    [
      "campaign-service's gate-off 400, in plain words",
      httpError(400, { error: GATE_OFF, code: 'BAD_REQUEST' }),
      { state: 'failed', message: LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE },
    ],
    [
      "campaign-service's 409, without its lead-in",
      httpError(409, { error: "this campaign's end date cannot be changed here: the campaign is ARCHIVED on LinkedIn", code: 'CONFLICT' }),
      { state: 'failed', message: 'The campaign is ARCHIVED on LinkedIn.' },
    ],
    [
      "campaign-service's unconfirmed 503",
      httpError(503, { error: UNCONFIRMED, code: 'SERVICE_UNAVAILABLE' }),
      { state: 'unconfirmed', message: `T${UNCONFIRMED.slice(1)}.` },
    ],
    [
      "campaign-service's definite 503",
      httpError(503, { error: DEFINITE, code: 'SERVICE_UNAVAILABLE' }),
      { state: 'failed', message: 'The campaign end date could not be changed on the ad platform; the campaign was not modified.' },
    ],
    [
      "campaign-service's 500 after the LinkedIn write",
      httpError(500, { error: 'Internal server error', code: 'INTERNAL_ERROR' }),
      { state: 'unconfirmed', message: `Internal server error. ${LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE}` },
    ],
    [
      "campaign-service's 500 before LinkedIn was written",
      httpError(500, { error: 'the campaign end date could not be changed', code: 'INTERNAL_ERROR' }),
      { state: 'failed', message: 'The campaign end date could not be changed.' },
    ],
    [
      "campaign-service's 500 before the platform was written, as worded since cs#925",
      httpError(500, { error: 'the campaign dates could not be changed', code: 'INTERNAL_ERROR' }),
      { state: 'failed', message: 'The campaign dates could not be changed.' },
    ],
    ['a gateway page', httpError(504, '<html>Gateway Timeout</html>'), { state: 'unconfirmed', message: LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED }],
  ])('%s', (_label, error, expected) => {
    expect(linkedInScheduleUpdateFailureOutcome(error)).toEqual(expected);
  });

  // #7515: the same states for Reddit, in Reddit's words.
  const REDDIT_GATE_OFF =
    'the requested end date is not accepted: Reddit end-date updates are disabled on this deployment (REDDIT_SCHEDULE_UPDATE_ENABLED is not "true"); ask an operator to set it, or change the end date in Reddit Ads Manager';
  const REDDIT_UNCONFIRMED =
    "the campaign end date change is unconfirmed — it may or may not have been applied (on Reddit, possibly to only some of the campaign and its ad groups); verify the end date in the ad platform's own manager before retrying";
  it.each<[string, HttpErrorResponse, { state: string; message: string }]>([
    ['a 412', httpError(412, { error: 'etag mismatch', code: 'PRECONDITION_FAILED' }), { state: 'conflict', message: REDDIT_SCHEDULE_UPDATE_CONFLICT_MESSAGE }],
    [
      "Reddit's gate-off 400",
      httpError(400, { error: REDDIT_GATE_OFF, code: 'BAD_REQUEST' }),
      { state: 'failed', message: REDDIT_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE },
    ],
    [
      'a partially applied 503, whose own advice is kept',
      httpError(503, { error: REDDIT_UNCONFIRMED, code: 'SERVICE_UNAVAILABLE' }),
      { state: 'unconfirmed', message: `T${REDDIT_UNCONFIRMED.slice(1)}.` },
    ],
    [
      'a 500 without advice',
      httpError(500, { error: 'Internal server error', code: 'INTERNAL_ERROR' }),
      { state: 'unconfirmed', message: `Internal server error. ${REDDIT_SCHEDULE_UPDATE_VERIFY_ADVICE}` },
    ],
    ['a gateway page', httpError(504, '<html>Gateway Timeout</html>'), { state: 'unconfirmed', message: REDDIT_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED }],
  ])('Reddit: %s', (_label, error, expected) => {
    expect(linkedInScheduleUpdateFailureOutcome(error, 'reddit-ads')).toEqual(expected);
  });

  it("Meta: keeps which ad sets took the new end, and campaign-service's own advice (#7952)", () => {
    const partial =
      'the campaign end date change is not complete: the new end date is set on ad set 888; Meta refused it for ad set 889 (for example, a lifetime budget too small for the longer flight), which keeps its old end date; the campaign still records the old end date. Fix that ad set (for example, its budget) and send the same end date again, or send another date or the old one';
    expect(linkedInScheduleUpdateFailureOutcome(httpError(503, { error: partial, code: 'SERVICE_UNAVAILABLE' }), 'meta-ads')).toEqual({
      state: 'unconfirmed',
      message: `T${partial.slice(1)}.`,
    });
  });
});
