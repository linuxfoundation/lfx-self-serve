// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  CAMPAIGN_BID_DEFINITE_FAILURE_MARKER,
  LINKEDIN_SCHEDULE_UPDATE_CONFLICT_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_FAILURE_FALLBACK,
  LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
} from '@lfx-one/shared/constants';
import type { LinkedInScheduleUpdateOutcome } from '@lfx-one/shared/interfaces';
import { linkedInScheduleUpdateReadableMessage } from '@lfx-one/shared/utils';

import { classifyCampaignWriteFailure, isBffErrorEnvelope, readCampaignWriteErrorMessage } from './campaign-write-error.utils';

/**
 * Classify a failed `PATCH /api/campaigns/:campaignId/schedule` for the Optimize tab (#7462), as a bid change is
 * classified: a 412 is `conflict`; a definite 4xx in the BFF's envelope is `failed`; a 503 is `unconfirmed` unless it
 * carries campaign-service's "the campaign was not modified". Like the targeting change, any other 5xx is `unconfirmed`
 * too, because campaign-service answers 500 when LinkedIn took the new end but its row write failed.
 *
 * A `failed` message is campaign-service's refusal made readable (`linkedInScheduleUpdateReadableMessage`): its gate-off
 * 400 in plain words, its lead-in dropped, a capital and a full stop.
 */
export function linkedInScheduleUpdateFailureOutcome(error: unknown): LinkedInScheduleUpdateOutcome {
  if (error instanceof HttpErrorResponse && isBffErrorEnvelope(error.error) && error.status >= 500 && error.status !== 503) {
    return { state: 'unconfirmed', message: readCampaignWriteErrorMessage(error.error) ?? LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED };
  }
  const outcome = classifyCampaignWriteFailure(error, {
    conflict: LINKEDIN_SCHEDULE_UPDATE_CONFLICT_MESSAGE,
    unconfirmed: LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
    failureFallback: LINKEDIN_SCHEDULE_UPDATE_FAILURE_FALLBACK,
    definiteFailureMarker: CAMPAIGN_BID_DEFINITE_FAILURE_MARKER,
  });
  return outcome.state === 'failed' ? { state: 'failed', message: linkedInScheduleUpdateReadableMessage(outcome.message) } : outcome;
}
