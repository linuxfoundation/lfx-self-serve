// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_RECONCILIATION_GUIDANCE, CAMPAIGN_RECONCILIATION_REQUIRED_FRAGMENT } from '../constants/campaign.constants';

/** Just the parts of a settled job this module reads. */
export interface CampaignStagingFailure {
  errors: string[];
  platformResults?: { platform: string; ok: boolean; error?: string }[];
}

/**
 * Whether a message is campaign-service's refusal to dispatch over a slot whose previous create
 * was left unresolved. Substring, case-insensitive — see
 * `CAMPAIGN_RECONCILIATION_REQUIRED_FRAGMENT`.
 */
export function isCampaignReconciliationError(message: string): boolean {
  return message.toLowerCase().includes(CAMPAIGN_RECONCILIATION_REQUIRED_FRAGMENT);
}

/**
 * What a failed email staging job should SAY, or '' when the job did not fail.
 *
 * Precedence is the point of this function. campaign-service reports why a platform refused on
 * that platform's own row and leaves `errors[0]` holding only generic failure text, so reading
 * `errors[0]` first replaces the actionable reason with "campaign creation failed" and the
 * operator is left with nothing to act on. The survey sequence path already orders these two the
 * right way round; the single-send path did not, which is what this centralises so the two cannot
 * drift apart again.
 *
 * The reconciliation refusal additionally gets `CAMPAIGN_RECONCILIATION_GUIDANCE` appended: it is
 * the one failure here whose remedy lives on a DIFFERENT tab, so stating the reason alone still
 * strands the operator.
 */
export function campaignStagingErrorMessage(outcome: CampaignStagingFailure, fallback: string): string {
  const hubspot = (outcome.platformResults ?? []).find((row) => row.platform === 'hubspot');
  // An empty `error` on a failed row carries no reason, so it must not win over `errors[0]`;
  // without that guard a row that refuses with `ok: false` and no text blanks the message.
  const rowError = hubspot !== undefined && !hubspot.ok ? (hubspot.error ?? '').trim() : '';
  const failed = rowError !== '' || outcome.errors.length > 0 || (hubspot !== undefined && !hubspot.ok);
  if (!failed) {
    return '';
  }
  const message = rowError !== '' ? rowError : (outcome.errors[0] ?? '').trim() || fallback;
  if (!isCampaignReconciliationError(message)) {
    return message;
  }
  // The upstream text ends without a full stop today, but joining on one unconditionally would
  // read as ".." the day it does not.
  const separator = /[.!?]$/.test(message) ? ' ' : '. ';
  return `${message}${separator}${CAMPAIGN_RECONCILIATION_GUIDANCE}`;
}
