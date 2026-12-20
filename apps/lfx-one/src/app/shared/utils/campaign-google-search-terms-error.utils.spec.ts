// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  CAMPAIGN_GOOGLE_SEARCH_TERMS_NOT_SERVED_CODE,
  CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_CONFLICT_FALLBACK,
  CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_ERRORS,
  CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_FALLBACK,
  CAMPAIGN_GOOGLE_SEARCH_TERMS_UNAVAILABLE_MESSAGE,
} from '@lfx-one/shared/constants/campaign-google-search-terms.constants';
import { describe, expect, it } from 'vitest';

import { campaignGoogleSearchTermsFailureState } from './campaign-google-search-terms-error.utils';

const httpError = (status: number, error: unknown): HttpErrorResponse => new HttpErrorResponse({ status, statusText: 'x', error });

describe('campaignGoogleSearchTermsFailureState (#7555)', () => {
  it.each([
    [
      'the BFF not-served 404 (flag off, or a campaign-service without the route)',
      httpError(404, { error: 'Route not found', code: CAMPAIGN_GOOGLE_SEARCH_TERMS_NOT_SERVED_CODE }),
    ],
    ['a 501', httpError(501, null)],
  ])('reads %s as unavailable, not an error', (_name, error) => {
    expect(campaignGoogleSearchTermsFailureState(error)).toEqual({
      status: 'unavailable',
      table: null,
      message: CAMPAIGN_GOOGLE_SEARCH_TERMS_UNAVAILABLE_MESSAGE,
    });
  });

  it.each([409, 404])("keeps campaign-service's sentence from a BFF envelope %i", (status) => {
    const message = 'Google holds no live campaign with this id';
    expect(campaignGoogleSearchTermsFailureState(httpError(status, { error: message, code: 'X' })).message).toBe(message);
  });

  it.each([
    ['a 409 with no envelope', httpError(409, 'Conflict'), CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_CONFLICT_FALLBACK],
    ['a 503', httpError(503, { error: 'upstream words', code: 'X' }), CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_ERRORS[503]],
    ['an unmapped status', httpError(502, null), CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_FALLBACK],
    ['a non-HTTP error', new Error('boom'), CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_FALLBACK],
  ])('maps %s to a fixed sentence', (_name, error, message) => {
    expect(campaignGoogleSearchTermsFailureState(error)).toEqual({ status: 'error', table: null, message });
  });
});
