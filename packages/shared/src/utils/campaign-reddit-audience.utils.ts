// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  REDDIT_AUDIENCE_AD_DIMENSIONS,
  REDDIT_AUDIENCE_BREAKDOWN_OPTIONS,
  REDDIT_AUDIENCE_MAX_DIMENSIONS,
  REDDIT_AUDIENCE_PLACEMENT_LABELS,
} from '../constants/campaign-optimize.constants';
import type { RedditAudienceBreakdownOption } from '../interfaces/campaign-optimize.interface';

/**
 * Reddit audience breakdowns on the Monitor (lfx-v2-campaign-service#866 placement, region, DMA and interest; #879 the
 * daily trend). campaign-service reads at most three breakdowns per request, named in `dimensions`; these helpers
 * decide what the panel asks for and how a value reads.
 */

/**
 * The `dimensions` query a browser sent the BFF, checked against the `allowed` ones of its platform: `undefined` when none
 * was sent (campaign-service reads its default), the distinct known dimensions in order when every value is one,
 * and `null` when the query is unusable (an unknown, empty or repeated value, a non-string, or more than three), so the
 * BFF refuses it before any round trip. A platform whose read takes none allows none.
 */
export function audienceDimensionsFromQuery<T extends string>(raw: unknown, allowed: readonly T[]): T[] | null | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const values = Array.isArray(raw) ? raw : [raw];
  if (values.length === 0 || values.length > REDDIT_AUDIENCE_MAX_DIMENSIONS) {
    return null;
  }
  const known = values.filter((v): v is T => typeof v === 'string' && (allowed as readonly string[]).includes(v));
  return known.length === values.length && new Set(known).size === known.length ? known : null;
}

/**
 * Whether a read names a per-ad-group or per-ad breakdown (campaign-service #890), which this deployment sends only while
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_AD_RESULTS` is on (#7494). No dimensions reads the default three: never one of them.
 */
export function redditAudienceReadsAdResults(dimensions: readonly string[] | undefined): boolean {
  return (dimensions ?? []).some((dimension) => (REDDIT_AUDIENCE_AD_DIMENSIONS as ReadonlySet<string>).has(dimension));
}

/** The breakdown sets the Reddit panel offers: the ad group and ad set only where this deployment reads it (#7494). */
export function redditAudienceBreakdownOptions(adResultsEnabled: boolean): readonly RedditAudienceBreakdownOption[] {
  return adResultsEnabled
    ? REDDIT_AUDIENCE_BREAKDOWN_OPTIONS
    : REDDIT_AUDIENCE_BREAKDOWN_OPTIONS.filter((option) => !redditAudienceReadsAdResults(option.dimensions));
}

/** A Reddit bucket value as the panel labels it: placements in words, everything else as Reddit sent it. */
export function redditAudienceValueLabel(dimension: string, value: string): string {
  return dimension === 'placement' ? (REDDIT_AUDIENCE_PLACEMENT_LABELS[value] ?? value) : value;
}
