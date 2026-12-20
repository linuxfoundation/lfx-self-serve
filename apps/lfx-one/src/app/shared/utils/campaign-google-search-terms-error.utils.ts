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
import type { CampaignGoogleSearchTermsPanelState } from '@lfx-one/shared/interfaces';

import { isBffErrorEnvelope, readCampaignWriteErrorMessage } from './campaign-write-error.utils';

/**
 * What the search terms panel (#7555) shows when its read fails. Kept out of `campaign-optimize-error.utils`
 * so only the deferred panel loads it. A deployment that does not serve the read yet — the BFF's own
 * not-served 404 (its flag off, or a campaign-service predating lfx-v2-campaign-service#935) or a 501 — is
 * `unavailable`: a quiet note and no button, never an error. A 409's and campaign-service's own 404's
 * sentence is kept, taken only from the BFF's envelope; every other status maps to a fixed sentence.
 */
export function campaignGoogleSearchTermsFailureState(error: unknown): CampaignGoogleSearchTermsPanelState {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  const body: unknown = error instanceof HttpErrorResponse ? error.error : undefined;
  const code = isBffErrorEnvelope(body) ? (body as { code?: unknown }).code : undefined;
  if (status === 501 || (status === 404 && code === CAMPAIGN_GOOGLE_SEARCH_TERMS_NOT_SERVED_CODE)) {
    return { status: 'unavailable', table: null, message: CAMPAIGN_GOOGLE_SEARCH_TERMS_UNAVAILABLE_MESSAGE };
  }
  const relayed = (status === 409 || status === 404) && isBffErrorEnvelope(body) ? readCampaignWriteErrorMessage(body) : undefined;
  if (relayed) {
    return { status: 'error', table: null, message: relayed };
  }
  if (status === 409) {
    return { status: 'error', table: null, message: CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_CONFLICT_FALLBACK };
  }
  const message = Object.hasOwn(CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_ERRORS, status)
    ? CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_ERRORS[status]
    : CAMPAIGN_GOOGLE_SEARCH_TERMS_READ_FALLBACK;
  return { status: 'error', table: null, message };
}
