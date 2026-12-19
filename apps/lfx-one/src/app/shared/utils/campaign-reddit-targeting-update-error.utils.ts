// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  REDDIT_TARGETING_UPDATE_CONFLICT_MESSAGE,
  REDDIT_TARGETING_UPDATE_FAILURE_FALLBACK,
  REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
} from '@lfx-one/shared/constants/campaign-reddit-targeting-update.constants';
import type { RedditTargetingReadState, RedditTargetingUpdateOutcome } from '@lfx-one/shared/interfaces';
import { redditTargetingReadFailureState, redditTargetingUpdateWithVerifyAdvice } from '@lfx-one/shared/utils/campaign-reddit-targeting-update.utils';

import { classifyCampaignWriteFailure, isBffErrorEnvelope, readCampaignWriteErrorMessage } from './campaign-write-error.utils';

/**
 * Classify a failed Reddit `PATCH /api/campaigns/:campaignId/targeting` (#7525) as a bid change is classified: a 412 is
 * `conflict` (a 428 too) and a definite 4xx in the BFF's envelope is `failed` with its message. Every 5xx is `unconfirmed`, since
 * campaign-service answers 503 for a write it could not confirm or one partially applied, and every unconfirmed
 * message says to verify in Reddit Ads Manager.
 */
export function redditTargetingUpdateFailureOutcome(error: unknown): RedditTargetingUpdateOutcome {
  if (error instanceof HttpErrorResponse && isBffErrorEnvelope(error.error) && error.status >= 500) {
    const message = readCampaignWriteErrorMessage(error.error) ?? REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED;
    return { state: 'unconfirmed', message: redditTargetingUpdateWithVerifyAdvice(message) };
  }
  // A 428 (no If-Match reached campaign-service) leaves the validator as unproven as a 412 does.
  if (error instanceof HttpErrorResponse && isBffErrorEnvelope(error.error) && error.status === 428) {
    return { state: 'conflict', message: REDDIT_TARGETING_UPDATE_CONFLICT_MESSAGE };
  }
  const outcome = classifyCampaignWriteFailure(error, {
    conflict: REDDIT_TARGETING_UPDATE_CONFLICT_MESSAGE,
    unconfirmed: REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
    failureFallback: REDDIT_TARGETING_UPDATE_FAILURE_FALLBACK,
  });
  return outcome.state === 'unconfirmed' ? { ...outcome, message: redditTargetingUpdateWithVerifyAdvice(outcome.message) } : outcome;
}

/** The panel's state after a failed read: campaign-service's 409 is not editable with its reason, never a crash (#912). */
export function redditTargetingReadFailure(error: unknown): RedditTargetingReadState {
  if (!(error instanceof HttpErrorResponse)) return redditTargetingReadFailureState(0, undefined);
  const message = isBffErrorEnvelope(error.error) ? readCampaignWriteErrorMessage(error.error) : undefined;
  return redditTargetingReadFailureState(error.status, message);
}
