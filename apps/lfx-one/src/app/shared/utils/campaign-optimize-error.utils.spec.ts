// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  CAMPAIGN_ACT_RESOLVE_FAILED_MESSAGE,
  CAMPAIGN_ACT_RESOLVE_INVALID_ID_MESSAGE,
  CAMPAIGN_ACT_RESOLVE_UNAVAILABLE_MESSAGE,
  CAMPAIGN_AD_STRENGTH_NOT_SERVED_CODE,
  CAMPAIGN_AD_STRENGTH_READ_CONFLICT_FALLBACK,
  CAMPAIGN_AD_STRENGTH_READ_ERRORS,
  CAMPAIGN_AD_STRENGTH_READ_FALLBACK,
  CAMPAIGN_ADOPT_FAILURE_COPY,
  CAMPAIGN_ADOPT_OUTCOME_UNCONFIRMED,
  CAMPAIGN_ADOPT_UNCONFIRMED_TITLE,
  CAMPAIGN_LIVE_METRICS_READ_CONFLICT_FALLBACK,
  CAMPAIGN_LIVE_METRICS_READ_ERRORS,
  CAMPAIGN_LIVE_METRICS_READ_FALLBACK,
  CAMPAIGN_LIVE_METRICS_UNSUPPORTED_MESSAGE,
  CAMPAIGN_SETTINGS_READ_CONFLICT_FALLBACK,
  CAMPAIGN_SETTINGS_READ_ERRORS,
  CAMPAIGN_SETTINGS_READ_FALLBACK,
  CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED_CODE,
  CAMPAIGN_CONVERSION_PERFORMANCE_READ_CONFLICT_FALLBACK,
  CAMPAIGN_CONVERSION_PERFORMANCE_READ_ERRORS,
  CAMPAIGN_CONVERSION_PERFORMANCE_READ_FALLBACK,
  CAMPAIGN_CONVERSION_PERFORMANCE_UNAVAILABLE_MESSAGE,
  CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED_CODE,
  CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_ERRORS,
  CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_UNAVAILABLE_MESSAGE,
} from '@lfx-one/shared/constants';
import {
  CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED_CODE,
  CAMPAIGN_CREATIVE_PERFORMANCE_READ_CONFLICT_FALLBACK,
  CAMPAIGN_CREATIVE_PERFORMANCE_READ_ERRORS,
  CAMPAIGN_CREATIVE_PERFORMANCE_READ_FALLBACK,
  CAMPAIGN_CREATIVE_PERFORMANCE_UNAVAILABLE_MESSAGE,
} from '@lfx-one/shared/constants/campaign-creative-performance.constants';
import {
  CAMPAIGN_META_DAILY_READ_CONFLICT_FALLBACK,
  CAMPAIGN_META_DAILY_READ_ERRORS,
  CAMPAIGN_META_DAILY_READ_FALLBACK,
} from '@lfx-one/shared/constants/campaign-daily-performance.constants';
import { describe, expect, it } from 'vitest';

import {
  campaignActResolveErrorMessage,
  campaignAdStrengthReadErrorMessage,
  campaignAdoptFailure,
  campaignConversionPerformanceFailureState,
  campaignCreativePerformanceFailureState,
  campaignMetaDailyFailureMessage,
  campaignGoogleConversionsByActionFailureState,
  campaignLiveMetricsFailureState,
  campaignSettingsReadErrorMessage,
} from './campaign-optimize-error.utils';

const httpError = (status: number, error: unknown): HttpErrorResponse => new HttpErrorResponse({ status, statusText: 'x', error });

describe('campaignSettingsReadErrorMessage', () => {
  it.each([400, 403, 404, 500, 503])('maps a %i to its fixed sentence', (status) => {
    expect(campaignSettingsReadErrorMessage(httpError(status, { error: 'upstream words', code: 'X' }))).toBe(CAMPAIGN_SETTINGS_READ_ERRORS[status]);
  });

  // Only campaign-service's own sentence tells the 409 reasons apart, so the envelope's is kept.
  it("keeps campaign-service's sentence from a BFF envelope 409", () => {
    const message = 'this campaign belongs to a different ad account than the project connection';
    expect(campaignSettingsReadErrorMessage(httpError(409, { error: message, code: 'CONFLICT' }))).toBe(message);
  });

  it.each([
    ['a plain-text 409 from a proxy', 'Conflict'],
    ['a JSON 409 without the envelope code', { error: 'proxy conflict' }],
    ['a BFF envelope 409 with a blank message', { error: '  ', code: 'CONFLICT' }],
    ['a 409 with no body', null],
  ])('falls back to the fixed conflict sentence for %s', (_label, body) => {
    expect(campaignSettingsReadErrorMessage(httpError(409, body))).toBe(CAMPAIGN_SETTINGS_READ_CONFLICT_FALLBACK);
  });

  it.each([
    ['an unmapped status', httpError(502, { error: 'Bad Gateway', code: 'BAD_GATEWAY' })],
    ['no response', httpError(0, null)],
    ['a non-HTTP error', new Error('boom')],
  ])('falls back to the generic sentence for %s', (_label, error) => {
    expect(campaignSettingsReadErrorMessage(error)).toBe(CAMPAIGN_SETTINGS_READ_FALLBACK);
  });
});

describe('campaignActResolveErrorMessage', () => {
  it('reports a 404 as the route not being served in this deployment', () => {
    expect(campaignActResolveErrorMessage(httpError(404, { error: 'Not Found', code: 'NOT_FOUND' }))).toBe(CAMPAIGN_ACT_RESOLVE_UNAVAILABLE_MESSAGE);
  });

  it('reports a 400 as an id in the wrong format', () => {
    expect(campaignActResolveErrorMessage(httpError(400, { error: 'bad id', code: 'BAD_REQUEST' }))).toBe(CAMPAIGN_ACT_RESOLVE_INVALID_ID_MESSAGE);
  });

  it.each([
    ['a 500', httpError(500, { error: 'boom', code: 'INTERNAL_ERROR' })],
    ['a 503', httpError(503, null)],
    ['no response', httpError(0, null)],
    ['a non-HTTP error', new Error('boom')],
  ])('reports %s as a generic failed lookup', (_label, error) => {
    expect(campaignActResolveErrorMessage(error)).toBe(CAMPAIGN_ACT_RESOLVE_FAILED_MESSAGE);
  });
});

describe('campaignAdoptFailure', () => {
  const platform = 'LinkedIn Ads';

  it.each(['400', '403', '404', '409', '503'] as const)('maps a BFF envelope %s to its title and message', (key) => {
    const failure = campaignAdoptFailure(httpError(Number(key), { error: 'the campaign could not be bound', code: 'X' }), platform);
    expect(failure.state).toBe('failed');
    expect(failure.title).toBe(CAMPAIGN_ADOPT_FAILURE_COPY[key].title);
    expect(failure.message).toBe(CAMPAIGN_ADOPT_FAILURE_COPY[key].message.replaceAll('{platform}', platform));
  });

  it("maps the BFF's impersonation 403 to its own copy, not the permission one (#7508)", () => {
    expect(campaignAdoptFailure(httpError(403, { error: 'not while impersonating', code: 'IMPERSONATION_READ_ONLY' }), platform)).toEqual({
      state: 'failed',
      title: CAMPAIGN_ADOPT_FAILURE_COPY.impersonating.title,
      message: CAMPAIGN_ADOPT_FAILURE_COPY.impersonating.message,
      detail: '',
    });
  });

  it('falls back to the default copy for an unmapped definite failure', () => {
    expect(campaignAdoptFailure(httpError(500, { error: 'internal error', code: 'INTERNAL_ERROR' }), platform)).toEqual({
      state: 'failed',
      title: CAMPAIGN_ADOPT_FAILURE_COPY.default.title,
      message: CAMPAIGN_ADOPT_FAILURE_COPY.default.message,
      detail: '',
    });
  });

  it('substitutes every {platform} in the message', () => {
    expect(CAMPAIGN_ADOPT_FAILURE_COPY['409'].message.match(/\{platform\}/g)?.length).toBeGreaterThan(1);
    const { message } = campaignAdoptFailure(httpError(409, { error: 'already bound', code: 'CONFLICT' }), platform);
    expect(message).not.toContain('{platform}');
    expect(message.split(platform).length - 1).toBe(CAMPAIGN_ADOPT_FAILURE_COPY['409'].message.split('{platform}').length - 1);
  });

  // Only a 400 or 409 carries several reasons that campaign-service's sentence tells apart.
  it.each([400, 409])("keeps campaign-service's sentence as detail on a %i", (status) => {
    const message = 'the brief already has a live campaign on this platform';
    expect(campaignAdoptFailure(httpError(status, { error: message, code: 'X' }), platform).detail).toBe(message);
  });

  it.each([403, 404, 503])('leaves detail empty on a %i', (status) => {
    expect(campaignAdoptFailure(httpError(status, { error: 'the campaign could not be bound', code: 'X' }), platform).detail).toBe('');
  });

  it('leaves detail empty on a message-less 409, rather than repeating the fallback', () => {
    expect(campaignAdoptFailure(httpError(409, { error: '', code: 'CONFLICT' }), platform)).toEqual({
      state: 'failed',
      title: CAMPAIGN_ADOPT_FAILURE_COPY['409'].title,
      message: CAMPAIGN_ADOPT_FAILURE_COPY['409'].message.replaceAll('{platform}', platform),
      detail: '',
    });
  });

  // A proxy's 409 is not proof the BFF refused the adoption: the row may already be written.
  it.each([
    ['a plain-text 409 from a proxy', 409, 'Conflict'],
    ['a JSON 400 without the envelope code', 400, { error: 'bad request' }],
    ['a gateway page with no response', 0, '<html><body>Bad Gateway</body></html>'],
    ['a 502 gateway page', 502, '<html><body>Bad Gateway</body></html>'],
    ['no response at all', 0, null],
  ])('reports %s as unconfirmed', (_label, status, body) => {
    expect(campaignAdoptFailure(httpError(status, body), platform)).toEqual({
      state: 'unconfirmed',
      title: CAMPAIGN_ADOPT_UNCONFIRMED_TITLE,
      message: CAMPAIGN_ADOPT_OUTCOME_UNCONFIRMED,
      detail: '',
    });
  });

  it('keeps the words of an envelope sentence that says the outcome is unconfirmed', () => {
    const message = 'the campaign adoption is unconfirmed — it may or may not have been recorded';
    expect(campaignAdoptFailure(httpError(503, { error: message, code: 'SERVICE_UNAVAILABLE' }), platform)).toEqual({
      state: 'unconfirmed',
      title: CAMPAIGN_ADOPT_UNCONFIRMED_TITLE,
      message,
      detail: '',
    });
  });

  it("reports the BFF's own unconfirmed adoption as unconfirmed", () => {
    expect(campaignAdoptFailure(httpError(504, { error: CAMPAIGN_ADOPT_OUTCOME_UNCONFIRMED, code: 'TIMEOUT' }), platform)).toEqual({
      state: 'unconfirmed',
      title: CAMPAIGN_ADOPT_UNCONFIRMED_TITLE,
      message: CAMPAIGN_ADOPT_OUTCOME_UNCONFIRMED,
      detail: '',
    });
  });

  it('reports a non-HTTP error as unconfirmed', () => {
    expect(campaignAdoptFailure(new Error('boom'), platform).state).toBe('unconfirmed');
  });
});

describe('campaignLiveMetricsFailureState', () => {
  // A 400 is the platform having no metrics read: a standing property of the row, not a failure.
  it('reports a 400 as unsupported rather than as an error', () => {
    expect(campaignLiveMetricsFailureState(httpError(400, { error: "metrics reads are not supported for this campaign's platform", code: 'X' }))).toEqual({
      status: 'unsupported',
      counters: null,
      message: CAMPAIGN_LIVE_METRICS_UNSUPPORTED_MESSAGE,
    });
  });

  // The BFF's own validation 400 is not a statement about the platform: an error, with its field message.
  it("reports the BFF's own VALIDATION_ERROR 400 as an error, not as unsupported", () => {
    const body = { error: 'Validation failed for briefId', code: 'VALIDATION_ERROR', errors: [{ field: 'briefId', message: 'briefId must be a brief UUID' }] };
    expect(campaignLiveMetricsFailureState(httpError(400, body))).toEqual({ status: 'error', counters: null, message: 'briefId must be a brief UUID' });
  });

  it.each([403, 404, 500, 503])('maps a %i to its fixed sentence, never the upstream text', (status) => {
    expect(campaignLiveMetricsFailureState(httpError(status, { error: 'upstream words', code: 'X' }))).toEqual({
      status: 'error',
      counters: null,
      message: CAMPAIGN_LIVE_METRICS_READ_ERRORS[status],
    });
  });

  // The 409 reasons (no platform id yet, no data in the window, another account) differ only in upstream's sentence.
  it("keeps campaign-service's sentence from a BFF envelope 409, and falls back without one", () => {
    const message =
      'HubSpot has no send statistics for this email yet. It is still an unsent draft, was sent outside the selected window, or was deleted in HubSpot.';
    expect(campaignLiveMetricsFailureState(httpError(409, { error: message, code: 'CONFLICT' })).message).toBe(message);
    expect(campaignLiveMetricsFailureState(httpError(409, 'Conflict')).message).toBe(CAMPAIGN_LIVE_METRICS_READ_CONFLICT_FALLBACK);
  });

  it('falls back for an unmapped status or a non-HTTP failure', () => {
    expect(campaignLiveMetricsFailureState(httpError(502, null)).message).toBe(CAMPAIGN_LIVE_METRICS_READ_FALLBACK);
    expect(campaignLiveMetricsFailureState(new Error('socket hang up'))).toEqual({
      status: 'error',
      counters: null,
      message: CAMPAIGN_LIVE_METRICS_READ_FALLBACK,
    });
  });
});

describe('campaignAdStrengthReadErrorMessage (#7137)', () => {
  const gone = 'Google holds no live campaign with this id — it may have been removed or deleted upstream';
  it.each([
    [
      'a 409 keeps the envelope sentence',
      httpError(409, { error: 'belongs to a different ad account', code: 'CONFLICT' }),
      'belongs to a different ad account',
    ],
    ['a 409 with no envelope falls back', httpError(409, 'nope'), CAMPAIGN_AD_STRENGTH_READ_CONFLICT_FALLBACK],
    ['a campaign-service 404 keeps its sentence', httpError(404, { error: gone, code: 'NOT_FOUND' }), gone],
    ['a 404 with no envelope gets the fixed sentence', httpError(404, '<html>'), CAMPAIGN_AD_STRENGTH_READ_ERRORS[404]],
    [
      "the BFF's flag-off 404 gets the fixed sentence",
      httpError(404, { error: 'Route not found', code: CAMPAIGN_AD_STRENGTH_NOT_SERVED_CODE }),
      CAMPAIGN_AD_STRENGTH_READ_ERRORS[404],
    ],
    ['a 400 gets the fixed sentence', httpError(400, { error: 'upstream words', code: 'X' }), CAMPAIGN_AD_STRENGTH_READ_ERRORS[400]],
    ['a 503 gets the fixed sentence', httpError(503, { error: 'upstream words', code: 'X' }), CAMPAIGN_AD_STRENGTH_READ_ERRORS[503]],
    ['a network failure falls back', httpError(0, null), CAMPAIGN_AD_STRENGTH_READ_FALLBACK],
    ['a non-HTTP error falls back', new Error('boom'), CAMPAIGN_AD_STRENGTH_READ_FALLBACK],
  ])('%s', (_label, error, expected) => {
    expect(campaignAdStrengthReadErrorMessage(error)).toBe(expected);
  });
});

describe('campaignMetaDailyFailureMessage (#7965)', () => {
  it.each([
    ["campaign-service's 409 sentence", httpError(409, { error: 'another ad account', code: 'CONFLICT' }), 'another ad account'],
    ['a 409 with no readable sentence', httpError(409, 'x'), CAMPAIGN_META_DAILY_READ_CONFLICT_FALLBACK],
    ['a 404 with no readable sentence', httpError(404, null), CAMPAIGN_META_DAILY_READ_ERRORS[404]],
    ['a 503', httpError(503, null), CAMPAIGN_META_DAILY_READ_ERRORS[503]],
    ['an answer of the wrong shape', new Error('no days list'), CAMPAIGN_META_DAILY_READ_FALLBACK],
  ])('words %s', (_name, error, message) => {
    expect(campaignMetaDailyFailureMessage(error)).toBe(message);
  });
});

describe('campaignCreativePerformanceFailureState (#7535)', () => {
  it.each([
    [
      'the BFF not-served 404 (flag off, or a campaign-service without the route)',
      httpError(404, { error: 'Route not found', code: CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED_CODE }),
    ],
    ['a 501', httpError(501, null)],
  ])('reads %s as unavailable, not an error', (_name, error) => {
    expect(campaignCreativePerformanceFailureState(error)).toEqual({
      status: 'unavailable',
      table: null,
      message: CAMPAIGN_CREATIVE_PERFORMANCE_UNAVAILABLE_MESSAGE,
    });
  });

  it.each([
    [
      "campaign-service's 409 sentence",
      httpError(409, { error: 'the campaign belongs to a different ad account', code: 'CONFLICT' }),
      'the campaign belongs to a different ad account',
    ],
    [
      "campaign-service's own 404 sentence",
      httpError(404, { error: 'no linkedin connection for this project', code: 'NOT_FOUND' }),
      'no linkedin connection for this project',
    ],
    ['a 409 with no readable sentence', httpError(409, 'x'), CAMPAIGN_CREATIVE_PERFORMANCE_READ_CONFLICT_FALLBACK],
    ['a 503', httpError(503, null), CAMPAIGN_CREATIVE_PERFORMANCE_READ_ERRORS[503]],
    ['an unmapped status', httpError(418, null), CAMPAIGN_CREATIVE_PERFORMANCE_READ_FALLBACK],
    ['a non-HTTP error', new Error('boom'), CAMPAIGN_CREATIVE_PERFORMANCE_READ_FALLBACK],
  ])('shows %s as an error', (_name, error, message) => {
    expect(campaignCreativePerformanceFailureState(error)).toEqual({ status: 'error', table: null, message });
  });
});

describe('campaignConversionPerformanceFailureState (#7556)', () => {
  it("shows the BFF's own field refusal, not the LinkedIn-only sentence", () => {
    const message = 'campaignId must be a campaign UUID';
    expect(campaignConversionPerformanceFailureState(httpError(400, { error: message, code: 'VALIDATION_ERROR' }))).toEqual({
      status: 'error',
      table: null,
      message,
    });
  });

  it.each([
    [
      'the BFF not-served 404 (flag off, or a campaign-service without the route)',
      httpError(404, { error: 'Route not found', code: CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED_CODE }),
    ],
    ['a 501', httpError(501, null)],
  ])('reads %s as unavailable, not an error', (_name, error) => {
    expect(campaignConversionPerformanceFailureState(error)).toEqual({
      status: 'unavailable',
      table: null,
      message: CAMPAIGN_CONVERSION_PERFORMANCE_UNAVAILABLE_MESSAGE,
    });
  });

  it.each([
    [
      "campaign-service's 409 sentence",
      httpError(409, { error: 'the campaign belongs to a different ad account', code: 'CONFLICT' }),
      'the campaign belongs to a different ad account',
    ],
    [
      "the creative read's not-served code is not this read's",
      httpError(404, { error: 'Route not found', code: 'CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED' }),
      'Route not found',
    ],
    ['a 409 with no readable sentence', httpError(409, 'x'), CAMPAIGN_CONVERSION_PERFORMANCE_READ_CONFLICT_FALLBACK],
    ['a 503', httpError(503, null), CAMPAIGN_CONVERSION_PERFORMANCE_READ_ERRORS[503]],
    ['an unmapped status', httpError(418, null), CAMPAIGN_CONVERSION_PERFORMANCE_READ_FALLBACK],
  ])('shows %s as an error', (_name, error, message) => {
    expect(campaignConversionPerformanceFailureState(error)).toEqual({ status: 'error', table: null, message });
  });
});

describe('campaignGoogleConversionsByActionFailureState (#7570)', () => {
  it('reads its own not-served 404 as unavailable, and a 503 with its Google sentence', () => {
    const notServed = httpError(404, { error: 'Route not found', code: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED_CODE });
    expect(campaignGoogleConversionsByActionFailureState(notServed)).toEqual({
      status: 'unavailable',
      table: null,
      message: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_UNAVAILABLE_MESSAGE,
    });
    expect(campaignGoogleConversionsByActionFailureState(httpError(503, null))).toEqual({
      status: 'error',
      table: null,
      message: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_ERRORS[503],
    });
  });
});
