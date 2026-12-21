// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_NEGATIVE_CRITERION_ID_PATTERN,
  GOOGLE_SHARED_NEGATIVE_LIST_PATTERN,
  MAX_GOOGLE_NEGATIVE_REMOVALS,
  MAX_GOOGLE_SHARED_NEGATIVE_LIST_CHANGES,
} from '../constants/campaign-google-negatives.constants';
import type {
  CampaignServiceGoogleNegativeKeywordRemovals,
  CampaignServiceGoogleSharedNegativeListChanges,
  GoogleNegativeEditOutcome,
  GoogleNegativeKeywordRemovalRequest,
  GoogleSharedNegativeListChangeRequest,
} from '../interfaces/campaign-google-negatives.interface';

// Deep-imported like the G28 keyword-add files, not re-exported from the utils barrel. The rules of the Google negatives editor on Optimize (G29, #7573).

const OUTCOMES: readonly GoogleNegativeEditOutcome[] = ['APPLIED', 'ALREADY_PRESENT', 'FAILED', 'UNCONFIRMED'];

/** Whether a row offers **Negatives**: the flag is on and the campaign is a Google Search campaign. */
export function googleNegativesOfferedFor(enabled: boolean, platform: unknown, variant: unknown): boolean {
  return enabled && platform === 'google-ads' && (variant === undefined || variant === null || variant === 'default' || variant === 'search');
}

/** Whether `list` is an array of distinct strings matching `pattern`, at most `max` long. */
function distinctMatching(list: unknown, pattern: RegExp, max: number): list is string[] {
  return (
    Array.isArray(list) && list.length <= max && list.every((item) => typeof item === 'string' && pattern.test(item)) && new Set(list).size === list.length
  );
}

/** The BFF's reading of a removal body `{ briefId, criterionIds }`, or the field at fault. */
export function readGoogleNegativeRemovalBody(body: unknown): GoogleNegativeKeywordRemovalRequest | { field: string; message: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { field: 'body', message: 'request body must be a JSON object' };
  const { briefId, criterionIds } = body as { briefId?: unknown; criterionIds?: unknown };
  if (typeof briefId !== 'string' || briefId.trim() === '') return { field: 'briefId', message: 'briefId is required' };
  if (!distinctMatching(criterionIds, GOOGLE_NEGATIVE_CRITERION_ID_PATTERN, MAX_GOOGLE_NEGATIVE_REMOVALS) || criterionIds.length === 0) {
    return { field: 'criterionIds', message: `criterionIds must be 1 to ${MAX_GOOGLE_NEGATIVE_REMOVALS} distinct Google criterion ids` };
  }
  return { briefId: briefId.trim(), criterionIds };
}

/** The BFF's reading of an attach / detach body `{ briefId, attach?, detach? }`, or the field at fault. */
export function readGoogleSharedListChangeBody(body: unknown): GoogleSharedNegativeListChangeRequest | { field: string; message: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { field: 'body', message: 'request body must be a JSON object' };
  const { briefId, attach = [], detach = [] } = body as { briefId?: unknown; attach?: unknown; detach?: unknown };
  if (typeof briefId !== 'string' || briefId.trim() === '') return { field: 'briefId', message: 'briefId is required' };
  const message = `must be at most ${MAX_GOOGLE_SHARED_NEGATIVE_LIST_CHANGES} distinct customers/<id>/sharedSets/<id> names`;
  if (!distinctMatching(attach, GOOGLE_SHARED_NEGATIVE_LIST_PATTERN, MAX_GOOGLE_SHARED_NEGATIVE_LIST_CHANGES))
    return { field: 'attach', message: `attach ${message}` };
  if (!distinctMatching(detach, GOOGLE_SHARED_NEGATIVE_LIST_PATTERN, MAX_GOOGLE_SHARED_NEGATIVE_LIST_CHANGES))
    return { field: 'detach', message: `detach ${message}` };
  if (attach.length + detach.length === 0) return { field: 'attach', message: 'name at least one list to attach or detach' };
  if (attach.some((list) => detach.includes(list))) return { field: 'detach', message: 'a list cannot be attached and detached at once' };
  return { briefId: briefId.trim(), attach, detach };
}

/** Whether campaign-service's removal answer can be read positionally against the criterion ids sent. */
export function googleNegativeRemovalAnswerReadable(
  campaignId: string,
  sent: readonly string[],
  answer: CampaignServiceGoogleNegativeKeywordRemovals | null | undefined
): boolean {
  return (
    !!answer &&
    answer.campaign_id === campaignId &&
    Array.isArray(answer.results) &&
    answer.results.length === sent.length &&
    answer.results.every((result, i) => result?.criterion_id === sent[i] && OUTCOMES.includes(result.outcome))
  );
}

/** Whether campaign-service's attach / detach answer can be read positionally: the attaches in order, then the detaches. */
export function googleSharedListChangeAnswerReadable(
  campaignId: string,
  sent: { attach: readonly string[]; detach: readonly string[] },
  answer: CampaignServiceGoogleSharedNegativeListChanges | null | undefined
): boolean {
  const expected = [...sent.attach.map((name) => ({ name, action: 'attach' })), ...sent.detach.map((name) => ({ name, action: 'detach' }))];
  return (
    !!answer &&
    answer.campaign_id === campaignId &&
    Array.isArray(answer.results) &&
    answer.results.length === expected.length &&
    answer.results.every((result, i) => result?.resource_name === expected[i].name && result.action === expected[i].action && OUTCOMES.includes(result.outcome))
  );
}

/**
 * One sentence for the outcomes of a negatives write, by what happened: done (APPLIED or ALREADY_PRESENT), refused by
 * Google, never sent, or unconfirmed. `noun` names the items ("negative keyword", "list change").
 */
export function summarizeGoogleNegativeEdit(results: readonly { outcome: GoogleNegativeEditOutcome; error_code?: string }[], noun: string): string {
  const count = (n: number): string => `${n} ${noun}${n === 1 ? '' : 's'}`;
  const done = results.filter((r) => r.outcome === 'APPLIED' || r.outcome === 'ALREADY_PRESENT').length;
  const unconfirmed = results.filter((r) => r.outcome === 'UNCONFIRMED').length;
  const notSent = results.filter((r) => r.outcome === 'FAILED' && r.error_code === 'NOT_SENT').length;
  const refused = results.filter((r) => r.outcome === 'FAILED' && r.error_code !== 'NOT_SENT').length;
  const parts: string[] = [];
  if (done > 0) parts.push(`${count(done)} done`);
  if (refused > 0) parts.push(`${count(refused)} refused by Google`);
  if (notSent > 0) parts.push(`${count(notSent)} not sent; try again`);
  if (unconfirmed > 0) parts.push(`${count(unconfirmed)} unconfirmed; reload to check before retrying`);
  return parts.length > 0 ? `${parts.join(', ')}.` : '';
}
