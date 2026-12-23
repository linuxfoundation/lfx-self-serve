// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_ABANDON_CONFLICT_FALLBACK,
  CAMPAIGN_ABANDON_ERRORS,
  CAMPAIGN_ABANDON_FALLBACK,
  CAMPAIGN_ABANDON_IMPERSONATING_MESSAGE,
  CAMPAIGN_ABANDONABLE_STATUSES,
} from '../constants/campaign-optimize.constants';
import { IMPERSONATION_READ_ONLY_ERROR_CODE } from '../constants/newsletter-member-benefit.constants';

/**
 * The `If-Match` to abandon an "Already created" row with (#7148), or undefined when the row offers
 * no Abandon. A row qualifies when its create was left unresolved (a reconciliation marker) and it
 * carries the brief and the etag the write is scoped to. Whether its create job has finished is
 * campaign-service's to judge: it answers 409 while the job is still running.
 */
export function campaignAbandonEtag(campaign: { status: string; brief_id?: string | null; etag?: string | null }): string | undefined {
  if (!CAMPAIGN_ABANDONABLE_STATUSES.includes(campaign.status) || !campaign.brief_id || !campaign.etag) {
    return undefined;
  }
  return campaign.etag;
}

/**
 * Whether a failed abandon was in fact SAVED (#7148). With `X-Sync`, campaign-service answers 502
 * (the index rejected the update) or 504 (the index did not confirm it in time) after the row is
 * already abandoned, with its own error body: `code` the status as text, and a `message`. A 502 or
 * 504 without that body is a gateway's, sent before anything was saved, and is a failure.
 */
export function campaignAbandonSaved(status: number, body: unknown): boolean {
  if (status !== 502 && status !== 504) {
    return false;
  }
  if (!body || typeof body !== 'object') {
    return false;
  }
  const { code, message } = body as { code?: unknown; message?: unknown };
  return code === String(status) && typeof message === 'string';
}

/**
 * What the Abandon control says when abandon fails. A 409 keeps campaign-service's own sentence when
 * there is one (`relayed`); a 404 that is campaign-service's own (the row is gone) keeps it too.
 * The BFF's impersonation refusal (`code` IMPERSONATION_READ_ONLY, #7508) gets its own sentence, since the
 * 403 one names a role. Every other status maps to a fixed sentence.
 */
export function campaignAbandonErrorMessage(status: number, relayed?: string, code?: unknown): string {
  if (status === 403 && code === IMPERSONATION_READ_ONLY_ERROR_CODE) {
    return CAMPAIGN_ABANDON_IMPERSONATING_MESSAGE;
  }
  if ((status === 409 || status === 404) && relayed) {
    return relayed;
  }
  if (status === 409) {
    return CAMPAIGN_ABANDON_CONFLICT_FALLBACK;
  }
  return Object.prototype.hasOwnProperty.call(CAMPAIGN_ABANDON_ERRORS, status) ? CAMPAIGN_ABANDON_ERRORS[status] : CAMPAIGN_ABANDON_FALLBACK;
}
