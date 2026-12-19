// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  REDDIT_AUDIENCE_BREAKDOWN_OPTIONS,
  REDDIT_AUDIENCE_DIMENSIONS,
  REDDIT_AUDIENCE_MAX_DIMENSIONS,
  REDDIT_AUDIENCE_PLACEMENT_LABELS,
} from '../constants/campaign-optimize.constants';
import type { RedditAudienceBreakdown, RedditAudienceDimension } from '../interfaces/campaign-optimize.interface';

/**
 * Reddit audience breakdowns on the Monitor (lfx-v2-campaign-service#866 placement, region, DMA and interest; #879 the
 * daily trend). campaign-service reads at most three breakdowns per request, named in `dimensions`; these helpers
 * decide what the panel asks for and how a value reads.
 */

/**
 * The `dimensions` query a browser sent the BFF, checked against campaign-service's contract: `undefined` when none
 * was sent (campaign-service reads its default three), the distinct known dimensions in order when every value is one,
 * and `null` when the query is unusable (an unknown, empty or repeated value, a non-string, or more than three), so the
 * BFF refuses it before any round trip.
 */
export function redditAudienceDimensionsFromQuery(raw: unknown): RedditAudienceDimension[] | null | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const values = Array.isArray(raw) ? raw : [raw];
  if (values.length === 0 || values.length > REDDIT_AUDIENCE_MAX_DIMENSIONS) {
    return null;
  }
  const known = values.filter((v): v is RedditAudienceDimension => typeof v === 'string' && (REDDIT_AUDIENCE_DIMENSIONS as readonly string[]).includes(v));
  return known.length === values.length && new Set(known).size === known.length ? known : null;
}

/** The dimensions a breakdown set reads; the default set sends none, so campaign-service reads its default three. */
export function redditAudienceBreakdownDimensions(value: RedditAudienceBreakdown): readonly RedditAudienceDimension[] {
  return REDDIT_AUDIENCE_BREAKDOWN_OPTIONS.find((option) => option.value === value)?.dimensions ?? [];
}

/** A Reddit bucket value as the panel labels it: placements in words, everything else as Reddit sent it. */
export function redditAudienceValueLabel(dimension: string, value: string): string {
  return dimension === 'placement' ? (REDDIT_AUDIENCE_PLACEMENT_LABELS[value] ?? value) : value;
}
