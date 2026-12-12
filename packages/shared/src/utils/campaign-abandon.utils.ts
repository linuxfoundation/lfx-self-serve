// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_ABANDON_CONFLICT_FALLBACK,
  CAMPAIGN_ABANDON_ERRORS,
  CAMPAIGN_ABANDON_FALLBACK,
  CAMPAIGN_ABANDONABLE_STATUSES,
} from '../constants/campaign-optimize.constants';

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
 * What the Abandon control says when abandon fails. A 409 keeps campaign-service's own sentence when
 * there is one (`relayed`); a 404 that is campaign-service's own (the row is gone) keeps it too.
 * Every other status maps to a fixed sentence.
 */
export function campaignAbandonErrorMessage(status: number, relayed?: string): string {
  if ((status === 409 || status === 404) && relayed) {
    return relayed;
  }
  if (status === 409) {
    return CAMPAIGN_ABANDON_CONFLICT_FALLBACK;
  }
  return Object.prototype.hasOwnProperty.call(CAMPAIGN_ABANDON_ERRORS, status) ? CAMPAIGN_ABANDON_ERRORS[status] : CAMPAIGN_ABANDON_FALLBACK;
}
