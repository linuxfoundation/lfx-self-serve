// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  CAMPAIGN_BID_DEFINITE_FAILURE_MARKER,
  LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_CODE,
  LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE,
  LINKEDIN_TARGETING_READ_FAILURE_FALLBACK,
  LINKEDIN_TARGETING_READ_FORBIDDEN_MESSAGE,
  LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE,
  LINKEDIN_TARGETING_UPDATE_FAILURE_FALLBACK,
  LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
} from '@lfx-one/shared/constants';
import type { LinkedInTargetingUpdateOutcome } from '@lfx-one/shared/interfaces';

import { classifyCampaignWriteFailure, isBffErrorEnvelope, isDefiniteRefusal, readCampaignWriteErrorMessage } from './campaign-write-error.utils';

/**
 * Classify a failed `PATCH /api/campaigns/:campaignId/targeting` for the Optimize tab (#7404), as a bid change is
 * classified: a 412 is `conflict`; a definite 4xx in the BFF's envelope is `failed` with its message verbatim; a 503 is
 * `unconfirmed` unless it carries campaign-service's "the campaign was not modified", which its targeting lever shares
 * with the bid lever. Unlike a bid, any other 5xx is `unconfirmed` too, and the BFF's own audience-access 503 is `failed`.
 */
export function linkedInTargetingUpdateFailureOutcome(error: unknown): LinkedInTargetingUpdateOutcome {
  if (error instanceof HttpErrorResponse && isBffErrorEnvelope(error.error)) {
    const message = readCampaignWriteErrorMessage(error.error);
    // The BFF's own segment-role check, refused before anything was sent: a definite failure, with its reason.
    if ((error.error as { code: string }).code === LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_CODE) {
      return { state: 'failed', message: message ?? LINKEDIN_AUDIENCES_ACCESS_UNAVAILABLE_MESSAGE };
    }
    // campaign-service can answer 5xx AFTER LinkedIn applied the replacement (its row write failed), so any 5xx other
    // than the 503s classified below may have changed the targeting.
    if (error.status >= 500 && error.status !== 503) {
      return { state: 'unconfirmed', message: message ?? LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED };
    }
  }
  return classifyCampaignWriteFailure(error, {
    conflict: LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE,
    unconfirmed: LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
    failureFallback: LINKEDIN_TARGETING_UPDATE_FAILURE_FALLBACK,
    definiteFailureMarker: CAMPAIGN_BID_DEFINITE_FAILURE_MARKER,
  });
}

/**
 * What the targeting panel says when the live targeting read failed (#7505): a 403 in its own words (the read and the
 * change are both marketing ops only), a definite refusal in the BFF's envelope with its message, and anything else
 * (LinkedIn unreachable, a gateway page) as the retry fallback.
 */
export function linkedInTargetingReadFailureMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return LINKEDIN_TARGETING_READ_FAILURE_FALLBACK;
  if (error.status === 403) return LINKEDIN_TARGETING_READ_FORBIDDEN_MESSAGE;
  if (isDefiniteRefusal(error.status) && isBffErrorEnvelope(error.error)) {
    return readCampaignWriteErrorMessage(error.error) ?? LINKEDIN_TARGETING_READ_FAILURE_FALLBACK;
  }
  return LINKEDIN_TARGETING_READ_FAILURE_FALLBACK;
}
