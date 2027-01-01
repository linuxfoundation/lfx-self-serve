// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  CAMPAIGN_BID_DEFINITE_FAILURE_MARKER,
  LINKEDIN_SCHEDULE_UPDATE_CS_DEFINITE_500S,
  LINKEDIN_SCHEDULE_UPDATE_FAILURE_FALLBACK,
  LINKEDIN_SCHEDULE_UPDATE_PLATFORM,
  META_SCHEDULE_UPDATE_CS_PARTIAL_LEAD_IN,
} from '@lfx-one/shared/constants';
import type { CampaignSchedulePlatform, LinkedInScheduleUpdateOutcome } from '@lfx-one/shared/interfaces';
import { campaignScheduleUpdateCopy, campaignScheduleUpdateReadableMessage, campaignScheduleUpdateWithVerifyAdvice } from '@lfx-one/shared/utils';

import { classifyCampaignWriteFailure, isBffErrorEnvelope, readCampaignWriteErrorMessage } from './campaign-write-error.utils';

/**
 * Classify a failed `PATCH /api/campaigns/:campaignId/schedule` for the Optimize tab (#7462), as a bid change is
 * classified: a 412 is `conflict`; a definite 4xx in the BFF's envelope is `failed`; a 503 is `unconfirmed` unless it
 * carries campaign-service's "the campaign was not modified". Like the targeting change, any other 5xx is `unconfirmed`
 * too, because campaign-service answers 500 when LinkedIn took the new end but its row write failed.
 *
 * Except for campaign-service's 500 for a fault found before LinkedIn was written, which is `failed`. Its 503 for a
 * change only some of a Meta campaign's ad sets took is `unconfirmed` in its own words, which name them and what to do.
 *
 * Every message is campaign-service's made readable (`campaignScheduleUpdateReadableMessage`): its gate-off
 * 400 in plain words, its lead-in dropped, a capital and a full stop.
 *
 * `platform` (#7515) picks the wording: Reddit's gate, conflict and verify advice name Reddit Ads Manager. campaign-service
 * classifies every platform's failures the same way, so the states are the same. Absent, it is LinkedIn.
 */
export function linkedInScheduleUpdateFailureOutcome(
  error: unknown,
  platform: CampaignSchedulePlatform = LINKEDIN_SCHEDULE_UPDATE_PLATFORM
): LinkedInScheduleUpdateOutcome {
  const copy = campaignScheduleUpdateCopy(platform);
  const readable = (message: string): string => campaignScheduleUpdateReadableMessage(platform, message);
  const withVerifyAdvice = (message: string): string => campaignScheduleUpdateWithVerifyAdvice(platform, message);
  if (error instanceof HttpErrorResponse && isBffErrorEnvelope(error.error) && error.status >= 500 && error.status !== 503) {
    const message = readCampaignWriteErrorMessage(error.error);
    // campaign-service's own 500 for a fault found BEFORE LinkedIn was written: nothing changed.
    if (error.status === 500 && message !== undefined && LINKEDIN_SCHEDULE_UPDATE_CS_DEFINITE_500S.includes(message.toLowerCase())) {
      return { state: 'failed', message: readable(message) };
    }
    return { state: 'unconfirmed', message: withVerifyAdvice(readable(message ?? copy.outcomeUnconfirmed)) };
  }
  if (error instanceof HttpErrorResponse && isBffErrorEnvelope(error.error) && error.status === 503) {
    const message = readCampaignWriteErrorMessage(error.error);
    if (message?.toLowerCase().startsWith(META_SCHEDULE_UPDATE_CS_PARTIAL_LEAD_IN)) return { state: 'unconfirmed', message: readable(message) };
  }
  const outcome = classifyCampaignWriteFailure(error, {
    conflict: copy.conflictMessage,
    unconfirmed: copy.outcomeUnconfirmed,
    failureFallback: LINKEDIN_SCHEDULE_UPDATE_FAILURE_FALLBACK,
    definiteFailureMarker: CAMPAIGN_BID_DEFINITE_FAILURE_MARKER,
  });
  if (outcome.state === 'conflict') return outcome;
  const message = readable(outcome.message);
  return { state: outcome.state, message: outcome.state === 'unconfirmed' ? withVerifyAdvice(message) : message };
}
