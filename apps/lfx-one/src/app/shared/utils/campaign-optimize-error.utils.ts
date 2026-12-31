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
  ERROR_CODES,
  CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED_CODE,
  CAMPAIGN_CONVERSION_PERFORMANCE_READ_CONFLICT_FALLBACK,
  CAMPAIGN_CONVERSION_PERFORMANCE_READ_ERRORS,
  CAMPAIGN_CONVERSION_PERFORMANCE_READ_FALLBACK,
  CAMPAIGN_CONVERSION_PERFORMANCE_UNAVAILABLE_MESSAGE,
  CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED_CODE,
  CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_CONFLICT_FALLBACK,
  CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_ERRORS,
  CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_FALLBACK,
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
import type {
  CampaignAdoptFailure,
  CampaignConversionPerformancePanelState,
  CampaignGoogleConversionsByActionPanelState,
  CampaignCreativePerformancePanelState,
  PerCampaignPerformanceReadCopy,
  CampaignLiveMetricsState,
} from '@lfx-one/shared/interfaces';

import { classifyCampaignWriteFailure, isBffErrorEnvelope, isImpersonationReadOnlyRefusal, readCampaignWriteErrorMessage } from './campaign-write-error.utils';

/**
 * What the live-settings drawer says when the readback fails. Mapped by status to a fixed sentence,
 * except a 409, whose reasons (unprovisioned, another ad account, unknown provenance, an unusable
 * connection) only campaign-service's own sentence tells apart; that sentence is taken only from the
 * BFF's `{ error, code }` envelope, never from a proxy's page.
 */
export function campaignSettingsReadErrorMessage(error: unknown): string {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  const body: unknown = error instanceof HttpErrorResponse ? error.error : undefined;
  if (status === 409) {
    return (isBffErrorEnvelope(body) ? readCampaignWriteErrorMessage(body) : undefined) ?? CAMPAIGN_SETTINGS_READ_CONFLICT_FALLBACK;
  }
  return Object.prototype.hasOwnProperty.call(CAMPAIGN_SETTINGS_READ_ERRORS, status) ? CAMPAIGN_SETTINGS_READ_ERRORS[status] : CAMPAIGN_SETTINGS_READ_FALLBACK;
}

/**
 * A row's live counters state when the read fails. A 400 from campaign-service says the platform has
 * no metrics read (or cannot serve the window): `unsupported`, a property of the row, not an error.
 * A 400 that is the BFF's OWN validation (`code: VALIDATION_ERROR`) says nothing about the platform,
 * so it is an `error` the operator can retry, worded with the BFF's own field message.
 * A 409's reasons (not created on the platform yet, no data in the window, another account, unknown
 * provenance) only campaign-service's own sentence tells apart, so it is kept, taken only from the
 * BFF's `{ error, code }` envelope; every other status maps to a fixed sentence.
 */
export function campaignLiveMetricsFailureState(error: unknown): CampaignLiveMetricsState {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  const body: unknown = error instanceof HttpErrorResponse ? error.error : undefined;
  if (status === 400) {
    if ((body as { code?: unknown } | null)?.code === ERROR_CODES.VALIDATION_ERROR) {
      return { status: 'error', counters: null, message: readCampaignWriteErrorMessage(body) ?? CAMPAIGN_LIVE_METRICS_READ_FALLBACK };
    }
    return { status: 'unsupported', counters: null, message: CAMPAIGN_LIVE_METRICS_UNSUPPORTED_MESSAGE };
  }
  if (status === 409) {
    const message = (isBffErrorEnvelope(body) ? readCampaignWriteErrorMessage(body) : undefined) ?? CAMPAIGN_LIVE_METRICS_READ_CONFLICT_FALLBACK;
    return { status: 'error', counters: null, message };
  }
  const message = Object.prototype.hasOwnProperty.call(CAMPAIGN_LIVE_METRICS_READ_ERRORS, status)
    ? CAMPAIGN_LIVE_METRICS_READ_ERRORS[status]
    : CAMPAIGN_LIVE_METRICS_READ_FALLBACK;
  return { status: 'error', counters: null, message };
}

/**
 * What the Ad Strength check (#7137) says when its read fails. A 409's reasons (not created yet,
 * another account, unknown provenance, an unusable connection) and a 404's (no connection, or the
 * campaign gone from Google) only campaign-service's own sentence tells apart, so it is kept, taken
 * only from the BFF's `{ error, code }` envelope; every other status maps to a fixed sentence.
 */
export function campaignAdStrengthReadErrorMessage(error: unknown): string {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  const body: unknown = error instanceof HttpErrorResponse ? error.error : undefined;
  if (status === 409) {
    return (isBffErrorEnvelope(body) ? readCampaignWriteErrorMessage(body) : undefined) ?? CAMPAIGN_AD_STRENGTH_READ_CONFLICT_FALLBACK;
  }
  // campaign-service's 404 is either "no Google Ads connection" or "Google no longer holds this
  // campaign" (removed or deleted upstream); only its sentence tells them apart. The BFF's own
  // flag-off 404 carries its own code and gets the fixed sentence.
  if (status === 404 && isBffErrorEnvelope(body) && (body as { code?: unknown }).code !== CAMPAIGN_AD_STRENGTH_NOT_SERVED_CODE) {
    const relayed = readCampaignWriteErrorMessage(body);
    if (relayed) {
      return relayed;
    }
  }
  return Object.prototype.hasOwnProperty.call(CAMPAIGN_AD_STRENGTH_READ_ERRORS, status)
    ? CAMPAIGN_AD_STRENGTH_READ_ERRORS[status]
    : CAMPAIGN_AD_STRENGTH_READ_FALLBACK;
}

/**
 * What a per-campaign performance table (LinkedIn's creative and conversions-by-rule tables, Google's
 * conversions-by-action table) shows when its read fails. A deployment that does not
 * serve the read yet — the BFF's own not-served 404 for THIS read (its flag off, or a campaign-service
 * predating the route) or a 501 — is `unavailable`: a quiet note and no button, never an error. A 409's
 * and campaign-service's own 404's sentence is kept, taken only from the BFF's envelope; every other
 * status maps to a fixed sentence.
 */
function perCampaignReadFailure(error: unknown, copy: PerCampaignPerformanceReadCopy): { status: 'unavailable' | 'error'; table: null; message: string } {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  const body: unknown = error instanceof HttpErrorResponse ? error.error : undefined;
  const code = isBffErrorEnvelope(body) ? (body as { code?: unknown }).code : undefined;
  if (status === 501 || (status === 404 && copy.notServedCode !== undefined && code === copy.notServedCode)) {
    return { status: 'unavailable', table: null, message: copy.unavailable };
  }
  // The BFF's own field refusal names what was wrong; it is not the upstream "<platform> campaigns only" 400.
  if (status === 400 && code === ERROR_CODES.VALIDATION_ERROR) {
    return { status: 'error', table: null, message: readCampaignWriteErrorMessage(body) ?? copy.fallback };
  }
  const relayed = (status === 409 || status === 404) && isBffErrorEnvelope(body) ? readCampaignWriteErrorMessage(body) : undefined;
  if (relayed) {
    return { status: 'error', table: null, message: relayed };
  }
  if (status === 409) {
    return { status: 'error', table: null, message: copy.conflictFallback };
  }
  const message = Object.prototype.hasOwnProperty.call(copy.errors, status) ? copy.errors[status] : copy.fallback;
  return { status: 'error', table: null, message };
}

/** What the creative table (#7535) shows when its read fails (lfx-v2-campaign-service#917). */
export function campaignCreativePerformanceFailureState(error: unknown): CampaignCreativePerformancePanelState {
  return perCampaignReadFailure(error, {
    notServedCode: CAMPAIGN_CREATIVE_PERFORMANCE_NOT_SERVED_CODE,
    unavailable: CAMPAIGN_CREATIVE_PERFORMANCE_UNAVAILABLE_MESSAGE,
    errors: CAMPAIGN_CREATIVE_PERFORMANCE_READ_ERRORS,
    fallback: CAMPAIGN_CREATIVE_PERFORMANCE_READ_FALLBACK,
    conflictFallback: CAMPAIGN_CREATIVE_PERFORMANCE_READ_CONFLICT_FALLBACK,
  });
}

/** What a Meta campaign's daily table (#7965) says when its read fails (lfx-v2-campaign-service#1009). */
export function campaignMetaDailyFailureMessage(error: unknown): string {
  return perCampaignReadFailure(error, {
    unavailable: CAMPAIGN_META_DAILY_READ_FALLBACK,
    errors: CAMPAIGN_META_DAILY_READ_ERRORS,
    fallback: CAMPAIGN_META_DAILY_READ_FALLBACK,
    conflictFallback: CAMPAIGN_META_DAILY_READ_CONFLICT_FALLBACK,
  }).message;
}

/** What the conversions-by-rule table (#7556) shows when its read fails (lfx-v2-campaign-service#938). */
export function campaignConversionPerformanceFailureState(error: unknown): CampaignConversionPerformancePanelState {
  return perCampaignReadFailure(error, {
    notServedCode: CAMPAIGN_CONVERSION_PERFORMANCE_NOT_SERVED_CODE,
    unavailable: CAMPAIGN_CONVERSION_PERFORMANCE_UNAVAILABLE_MESSAGE,
    errors: CAMPAIGN_CONVERSION_PERFORMANCE_READ_ERRORS,
    fallback: CAMPAIGN_CONVERSION_PERFORMANCE_READ_FALLBACK,
    conflictFallback: CAMPAIGN_CONVERSION_PERFORMANCE_READ_CONFLICT_FALLBACK,
  });
}

/** What the Google conversions-by-action table (#7570) shows when its read fails (lfx-v2-campaign-service#952). */
export function campaignGoogleConversionsByActionFailureState(error: unknown): CampaignGoogleConversionsByActionPanelState {
  return perCampaignReadFailure(error, {
    notServedCode: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_NOT_SERVED_CODE,
    unavailable: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_UNAVAILABLE_MESSAGE,
    errors: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_ERRORS,
    fallback: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_FALLBACK,
    conflictFallback: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_READ_CONFLICT_FALLBACK,
  });
}

/**
 * What the act dialog says when the campaign-ref resolve fails. A 404 is the BFF's own "route not
 * served here" (the resolve answers an unowned id with a 200 and no matches, never a 404).
 */
export function campaignActResolveErrorMessage(error: unknown): string {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  if (status === 404) {
    return CAMPAIGN_ACT_RESOLVE_UNAVAILABLE_MESSAGE;
  }
  if (status === 400) {
    return CAMPAIGN_ACT_RESOLVE_INVALID_ID_MESSAGE;
  }
  return CAMPAIGN_ACT_RESOLVE_FAILED_MESSAGE;
}

/**
 * Classify a failed `POST /api/campaigns/adopt` for the adopt dialog.
 *
 * Whether the adoption may have been recorded is decided by the shared `classifyCampaignWriteFailure`,
 * as for every other campaign write: a definite refusal only in the BFF's envelope, and anything
 * nobody answered (`CAMPAIGN_ADOPT_OUTCOME_UNCONFIRMED`, a proxy's page, no response) `unconfirmed`.
 * A definite refusal is then mapped by status to `CAMPAIGN_ADOPT_FAILURE_COPY`, so each documented
 * answer (400 malformed or unapproved, 404 proven absent, 409 slot taken / bound elsewhere / foreign
 * account / no usable connection, 503 not verifiable) says what to do next. A 400 or 409 also keeps
 * campaign-service's own sentence as `detail`, because only it says WHICH of those reasons applied.
 * The BFF's impersonation refusal (a 403 with code `IMPERSONATION_READ_ONLY`, #7508) is decided by that code before
 * the status map, and gets `CAMPAIGN_ADOPT_FAILURE_COPY.impersonating` rather than the 403's permission copy.
 */
export function campaignAdoptFailure(error: unknown, platformLabel: string): CampaignAdoptFailure {
  const outcome = classifyCampaignWriteFailure(error, {
    unconfirmed: CAMPAIGN_ADOPT_OUTCOME_UNCONFIRMED,
    failureFallback: CAMPAIGN_ADOPT_FAILURE_COPY.default.message,
  });
  if (outcome.state === 'unconfirmed') {
    return { state: 'unconfirmed', title: CAMPAIGN_ADOPT_UNCONFIRMED_TITLE, message: outcome.message, detail: '' };
  }

  const status = error instanceof HttpErrorResponse ? error.status : 0;
  if (isImpersonationReadOnlyRefusal(error)) {
    const { title, message } = CAMPAIGN_ADOPT_FAILURE_COPY.impersonating;
    return { state: 'failed', title, message, detail: '' };
  }
  const key = String(status);
  const copy =
    key === '400' || key === '403' || key === '404' || key === '409' || key === '503' ? CAMPAIGN_ADOPT_FAILURE_COPY[key] : CAMPAIGN_ADOPT_FAILURE_COPY.default;
  const message = copy.message.replaceAll('{platform}', platformLabel);
  const detail = (key === '400' || key === '409') && outcome.message !== CAMPAIGN_ADOPT_FAILURE_COPY.default.message ? outcome.message : '';
  return { state: 'failed', title: copy.title, message, detail };
}
