// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  META_AD_ADD_CONFLICT_MESSAGE,
  META_AD_ADD_FAILURE_FALLBACK,
  META_AD_ADD_INCOMPLETE_CODE,
  META_AD_ADD_INCOMPLETE_MESSAGE,
  META_AD_ADD_NOT_CREATED_MARKER,
  META_AD_ADD_UNCONFIRMED_CODE,
  META_AD_ADD_UNCONFIRMED_OUTCOME,
  META_AD_CONFLICT_MESSAGE,
  META_AD_FAILURE_FALLBACK,
  META_AD_PAUSE_RECORD_UNCONFIRMED_CODE,
  META_AD_SET_CONFLICT_MESSAGE,
  META_AD_SET_FAILURE_FALLBACK,
  META_AD_SET_PAUSE_RECORD_UNCONFIRMED_CODE,
  META_AD_SET_PRE_SEND_REFUSAL_STATUSES,
  META_AD_SET_UNCONFIRMED_MESSAGE,
  META_AD_UNCONFIRMED_MESSAGE,
} from '@lfx-one/shared/constants';
import type { CampaignBudgetOutcome, MetaAdAddFailure } from '@lfx-one/shared/interfaces';

import { classifyCampaignWriteFailure, isBffErrorEnvelope, readCampaignWriteErrorMessage } from './campaign-write-error.utils';

/**
 * Classify a failed `POST /api/campaigns/:id/meta-ad-sets/:adSetId/status`, through the shared
 * `classifyCampaignWriteFailure` so the ad-set lever cannot drift from the budget and bid levers:
 *
 * - **412** in the BFF's envelope: `conflict` — the campaign changed since it was loaded and
 *   nothing was changed.
 * - Any other **4xx** in the envelope (a **409** included): `failed`, the BFF's message verbatim.
 *   campaign-service's 409s name the remedy ("pause it here first", "activate it in Meta Ads
 *   Manager", "the status WAS changed on Meta, but ...").
 * - An outcome nobody could confirm — `META_AD_SET_STATUS_UNCONFIRMED`, a response that is not the
 *   BFF's envelope (no answer, a gateway page) — is `unconfirmed`, stated in this UI's words: may
 *   or may not have been applied, reload to verify. The one exception keeps the BFF's own sentence:
 *   `META_AD_SET_PAUSE_RECORD_UNCONFIRMED`, where Meta's status is known and only the
 *   deliberate-pause RECORD is in doubt.
 * - Everything else (a definite 503 saying nothing was changed) is `failed`, verbatim.
 */
export function metaAdSetFailureOutcome(error: unknown): CampaignBudgetOutcome {
  return classifyMetaStatusFailure(error, {
    conflict: META_AD_SET_CONFLICT_MESSAGE,
    unconfirmed: META_AD_SET_UNCONFIRMED_MESSAGE,
    failureFallback: META_AD_SET_FAILURE_FALLBACK,
    recordCode: META_AD_SET_PAUSE_RECORD_UNCONFIRMED_CODE,
  });
}

/**
 * Classify a failed `POST /api/campaigns/:id/meta-ad-sets/:adSetId/ads/:adId/status` (one ad),
 * exactly as `metaAdSetFailureOutcome` does for an ad set, in the ad's words; its record-only code
 * is `META_AD_PAUSE_RECORD_UNCONFIRMED`. Whether the validator is still known after a failure is
 * the same question for both levers (`metaAdSetWriteLeftValidatorKnown`).
 */
export function metaAdFailureOutcome(error: unknown): CampaignBudgetOutcome {
  return classifyMetaStatusFailure(error, {
    conflict: META_AD_CONFLICT_MESSAGE,
    unconfirmed: META_AD_UNCONFIRMED_MESSAGE,
    failureFallback: META_AD_FAILURE_FALLBACK,
    recordCode: META_AD_PAUSE_RECORD_UNCONFIRMED_CODE,
  });
}

/**
 * Classify a failed `POST /api/campaigns/:id/meta-ads` (#7960). `META_AD_ADD_INCOMPLETE`, whatever its status, means the ad
 * exists, and `META_AD_ADD_UNCONFIRMED`, whatever its status (a 409 included), that it may. A BFF answer that says no ad was
 * created is a definite failure, though the shared classifier would read its "UNCONFIRMED" (about the creative or an upload)
 * as an ad that may exist. Everything else goes through the shared `classifyCampaignWriteFailure`.
 */
export function metaAdAddFailure(error: unknown): MetaAdAddFailure {
  const body: unknown = error instanceof HttpErrorResponse ? error.error : undefined;
  const code = isBffErrorEnvelope(body) ? (body as { code: string }).code : undefined;
  if (code === META_AD_ADD_INCOMPLETE_CODE) {
    return { state: 'incomplete', message: META_AD_ADD_INCOMPLETE_MESSAGE };
  }
  if (code === META_AD_ADD_UNCONFIRMED_CODE) {
    return { state: 'unconfirmed', message: META_AD_ADD_UNCONFIRMED_OUTCOME.message };
  }
  const message = isBffErrorEnvelope(body) ? readCampaignWriteErrorMessage(body) : undefined;
  if (message !== undefined && META_AD_ADD_NOT_CREATED_MARKER.test(message)) {
    return { state: 'failed', message };
  }
  return classifyCampaignWriteFailure(error, {
    conflict: META_AD_ADD_CONFLICT_MESSAGE,
    unconfirmed: META_AD_ADD_UNCONFIRMED_OUTCOME.message,
    failureFallback: META_AD_ADD_FAILURE_FALLBACK,
  });
}

function classifyMetaStatusFailure(
  error: unknown,
  words: { conflict: string; unconfirmed: string; failureFallback: string; recordCode: string }
): CampaignBudgetOutcome {
  const outcome = classifyCampaignWriteFailure(error, words);
  if (outcome.state !== 'unconfirmed') {
    return outcome;
  }
  const body: unknown = error instanceof HttpErrorResponse ? error.error : undefined;
  const recordOnly = isBffErrorEnvelope(body) && (body as { code: string }).code === words.recordCode;
  return { state: 'unconfirmed', message: recordOnly ? outcome.message : words.unconfirmed };
}

/**
 * Whether a failed ad-set write leaves the campaign row's version KNOWN, so the validator the row
 * already holds is still the one to send. Only two kinds of answer prove that:
 *
 * - a **412** in the BFF's envelope — a stale validator is refused before anything is sent;
 * - a **pre-send refusal** in the BFF's envelope — 400 (malformed), 401/403 (not allowed), 404 (no
 *   campaign or connection), 422 and 428 (no validator) are all answered before campaign-service
 *   takes the write lock.
 *
 * Everything else may have bumped the version: an unconfirmed outcome, a **409** (one says the
 * status WAS changed on Meta while the row moved; others settle or withdraw the deliberate-pause
 * record), a definite **503** (some settle the record after Meta's answer), any 5xx, and any
 * response that is not the BFF's envelope. Those leave the validator unknown.
 */
export function metaAdSetWriteLeftValidatorKnown(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse) || !isBffErrorEnvelope(error.error)) {
    return false;
  }
  return error.status === 412 || META_AD_SET_PRE_SEND_REFUSAL_STATUSES.has(error.status);
}
