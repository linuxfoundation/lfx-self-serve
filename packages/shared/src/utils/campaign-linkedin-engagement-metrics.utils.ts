// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_CREATIVE_PERFORMANCE_NOT_MEASURED } from '../constants/campaign-creative-performance.constants';
import {
  LINKEDIN_ENGAGEMENT_COLUMNS,
  LINKEDIN_ENGAGEMENT_DOCUMENT_KEYS,
  LINKEDIN_ENGAGEMENT_NOT_APPLICABLE,
  LINKEDIN_ENGAGEMENT_VIDEO_KEYS,
  LINKEDIN_ENGAGEMENT_WIRE_KEYS,
} from '../constants/campaign-linkedin-engagement.constants';
import type { LinkedInEngagement, LinkedInEngagementColumn, LinkedInEngagementColumnKey, LinkedInEngagementRowSource } from '../interfaces/campaign.interface';

// LinkedIn engagement on the Monitor panel and the Optimize creative table (#7549, lfx-v2-campaign-service#931).

/**
 * campaign-service's `engagement` object, checked: a count is kept only when it is a non-negative safe integer,
 * frequency only when it is a finite non-negative number. `undefined` when nothing in it is usable, including an
 * older campaign-service that sends no object at all.
 */
export function linkedInEngagementFromWire(raw: unknown): LinkedInEngagement | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const wire = raw as Record<string, unknown>;
  const out: LinkedInEngagement = {};
  for (const key of Object.keys(LINKEDIN_ENGAGEMENT_WIRE_KEYS) as LinkedInEngagementColumnKey[]) {
    const value = wire[LINKEDIN_ENGAGEMENT_WIRE_KEYS[key]];
    const usable =
      key === 'frequency'
        ? typeof value === 'number' && Number.isFinite(value) && value >= 0
        : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
    if (usable) {
      out[key] = value as number;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The engagement columns a LinkedIn table shows (#7549), in display order:
 * - the video columns when any row is a video ad, the document columns when any row is a document ad (see
 *   {@link linkedInEngagementRowFormats}): LinkedIn may report 0 for counts that do not apply, so those are not
 *   evidence;
 * - every other column when any row measured it.
 * Empty when no row carries engagement (an older campaign-service), so the table is as it was.
 */
export function linkedInEngagementColumns(rows: readonly LinkedInEngagementRowSource[]): LinkedInEngagementColumn[] {
  if (!rows.some((row) => row.engagement)) {
    return [];
  }
  const anyVideo = rows.some((row) => linkedInEngagementRowFormats(row).video);
  const anyDocument = rows.some((row) => linkedInEngagementRowFormats(row).document);
  return LINKEDIN_ENGAGEMENT_COLUMNS.filter((column) => {
    if (LINKEDIN_ENGAGEMENT_VIDEO_KEYS.includes(column.key)) {
      return anyVideo;
    }
    if (LINKEDIN_ENGAGEMENT_DOCUMENT_KEYS.includes(column.key)) {
      return anyDocument;
    }
    return rows.some((row) => row.engagement?.[column.key] !== undefined);
  });
}

/**
 * Whether a row is a video ad and whether it is a document ad: its stated format names it (campaign-service writes a
 * video campaign's format segment as `Motion` or `Boost Motion`, a document's as `Document`), or it reported a video
 * (document) count above 0, which only that format delivers.
 */
export function linkedInEngagementRowFormats(row: LinkedInEngagementRowSource): { video: boolean; document: boolean } {
  const format = (row.adFormat ?? '').toLowerCase();
  const above = (keys: readonly LinkedInEngagementColumnKey[]): boolean => keys.some((key) => (row.engagement?.[key] ?? 0) > 0);
  return {
    video: /video|motion/.test(format) || above(LINKEDIN_ENGAGEMENT_VIDEO_KEYS),
    document: format.includes('document') || above(LINKEDIN_ENGAGEMENT_DOCUMENT_KEYS),
  };
}

/**
 * One row's text for each of `columns`, in order: the count, "Not measured" when LinkedIn did not report it, and a
 * dash for a video or document column on a row of another format. Frequency keeps one decimal.
 */
export function linkedInEngagementCells(row: LinkedInEngagementRowSource, columns: readonly LinkedInEngagementColumn[]): string[] {
  const formats = linkedInEngagementRowFormats(row);
  return columns.map(({ key }) => {
    if ((LINKEDIN_ENGAGEMENT_VIDEO_KEYS.includes(key) && !formats.video) || (LINKEDIN_ENGAGEMENT_DOCUMENT_KEYS.includes(key) && !formats.document)) {
      return LINKEDIN_ENGAGEMENT_NOT_APPLICABLE;
    }
    const value = row.engagement?.[key];
    if (value === undefined) {
      return CAMPAIGN_CREATIVE_PERFORMANCE_NOT_MEASURED;
    }
    return key === 'frequency' ? value.toFixed(1) : value.toLocaleString('en-US');
  });
}
