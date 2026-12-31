// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_NUMERIC_ID_PATTERN } from '../constants/campaign.constants';
import type { MetaCustomConversionOption, MetaCustomConversionsResult } from '../interfaces/campaign.interface';
import { metaConfigRecord } from './campaign-meta-ad-options.utils';

/**
 * campaign-service's custom conversion read (`GET /projects/{project_id}/meta-ads/custom-conversions`), camel-cased, or
 * `null` when unreadable (no `custom_conversions` array). One Meta reports as archived or unavailable is left out, since
 * a new campaign should not optimize for it; a state Meta did not report is unknown, so that one stays. A row with a
 * non-numeric id is dropped, a repeated id offered once, and upstream order (by name) kept.
 */
export function metaCustomConversionsFromPayload(payload: unknown): MetaCustomConversionsResult | null {
  const body = metaConfigRecord(payload);
  if (!body || !Array.isArray(body['custom_conversions'])) return null;
  const seen = new Set<string>();
  const customConversions: MetaCustomConversionOption[] = [];
  for (const item of body['custom_conversions'] as unknown[]) {
    const row = metaConfigRecord(item);
    const id = row?.['id'];
    if (!row || typeof id !== 'string' || !META_NUMERIC_ID_PATTERN.test(id) || seen.has(id)) continue;
    if (row['is_archived'] === true || row['is_unavailable'] === true) continue;
    seen.add(id);
    const eventType = row['custom_event_type'];
    customConversions.push({
      id,
      name: typeof row['name'] === 'string' ? row['name'] : '',
      ...(typeof eventType === 'string' && eventType !== '' ? { eventType } : {}),
    });
  }
  return { accountId: typeof body['account_id'] === 'string' ? body['account_id'] : '', customConversions };
}
