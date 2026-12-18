// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_BID_DEFINITE_FAILURE_MARKER,
  LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE,
  LINKEDIN_TARGETING_UPDATE_FAILURE_FALLBACK,
  LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
} from '@lfx-one/shared/constants';
import type { LinkedInTargetingUpdateOutcome } from '@lfx-one/shared/interfaces';

import { classifyCampaignWriteFailure } from './campaign-write-error.utils';

/**
 * Classify a failed `PATCH /api/campaigns/:campaignId/targeting` for the Optimize tab (#7404), as a bid change is
 * classified: a 412 is `conflict`; a definite 4xx in the BFF's envelope is `failed` with its message verbatim; a 503 is
 * `unconfirmed` unless it carries campaign-service's "the campaign was not modified", which its targeting lever shares
 * with the bid lever.
 */
export function linkedInTargetingUpdateFailureOutcome(error: unknown): LinkedInTargetingUpdateOutcome {
  return classifyCampaignWriteFailure(error, {
    conflict: LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE,
    unconfirmed: LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
    failureFallback: LINKEDIN_TARGETING_UPDATE_FAILURE_FALLBACK,
    definiteFailureMarker: CAMPAIGN_BID_DEFINITE_FAILURE_MARKER,
  });
}
