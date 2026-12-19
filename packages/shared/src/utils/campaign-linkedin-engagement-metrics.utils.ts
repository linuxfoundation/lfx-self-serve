// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  CampaignServiceLinkedInEngagement,
  LinkedInEngagement,
  LinkedInEngagementColumn,
  LinkedInEngagementColumnKey,
  LinkedInEngagementRowSource,
} from '../interfaces/campaign.interface';

// LinkedIn engagement on the Monitor panel and the Optimize creative table (#7549, lfx-v2-campaign-service#931).
// Deliberately NOT exported from the utils barrel: the barrel is part of the initial browser bundle, which sits at
// its size budget. Import it by path.

/** What an engagement count LinkedIn did not report reads as: never 0. */
export const LINKEDIN_ENGAGEMENT_NOT_MEASURED = 'Not measured';

/** What a video or document count reads as on a row of another format. */
export const LINKEDIN_ENGAGEMENT_NOT_APPLICABLE = '—';

const WIRE_KEYS: Readonly<Record<LinkedInEngagementColumnKey, keyof CampaignServiceLinkedInEngagement>> = {
  videoViews: 'video_views',
  videoCompletions: 'video_completions',
  landingPageClicks: 'landing_page_clicks',
  totalEngagements: 'total_engagements',
  documentReads: 'document_first_quartile_completions',
  documentCompletions: 'document_completions',
  reach: 'reach',
  frequency: 'frequency',
};

/** Every column in display order, with its heading. */
const COLUMNS: readonly LinkedInEngagementColumn[] = [
  { key: 'videoViews', label: 'Video views', srLabel: '' },
  { key: 'videoCompletions', label: 'Video completions', srLabel: '' },
  { key: 'documentReads', label: 'Doc. 25%', srLabel: ' (document ad reads to 25%)' },
  { key: 'documentCompletions', label: 'Doc. completions', srLabel: ' (document ad reads to the end)' },
  { key: 'landingPageClicks', label: 'Landing page clicks', srLabel: '' },
  { key: 'totalEngagements', label: 'Engagements', srLabel: ' (every interaction with the ad)' },
  { key: 'reach', label: 'Reach', srLabel: ' (estimated unique members reached)' },
  { key: 'frequency', label: 'Frequency', srLabel: ' (impressions per member reached)' },
];

const VIDEO_KEYS: readonly LinkedInEngagementColumnKey[] = ['videoViews', 'videoCompletions'];
const DOCUMENT_KEYS: readonly LinkedInEngagementColumnKey[] = ['documentReads', 'documentCompletions'];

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
  for (const key of Object.keys(WIRE_KEYS) as LinkedInEngagementColumnKey[]) {
    const value = wire[WIRE_KEYS[key]];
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
  return COLUMNS.filter((column) => {
    if (VIDEO_KEYS.includes(column.key)) {
      return anyVideo;
    }
    if (DOCUMENT_KEYS.includes(column.key)) {
      return anyDocument;
    }
    return rows.some((row) => row.engagement?.[column.key] !== undefined);
  });
}

/**
 * Whether a row is a video ad and whether it is a document ad: its stated format names it, or it reported a video
 * (document) count above 0, which only that format delivers.
 */
export function linkedInEngagementRowFormats(row: LinkedInEngagementRowSource): { video: boolean; document: boolean } {
  const format = (row.adFormat ?? '').toLowerCase();
  const above = (keys: readonly LinkedInEngagementColumnKey[]): boolean => keys.some((key) => (row.engagement?.[key] ?? 0) > 0);
  return {
    video: format.includes('video') || above(VIDEO_KEYS),
    document: format.includes('document') || above(DOCUMENT_KEYS),
  };
}

/**
 * One row's text for each of `columns`, in order: the count, "Not measured" when LinkedIn did not report it, and a
 * dash for a video or document column on a row of another format. Frequency keeps one decimal.
 */
export function linkedInEngagementCells(row: LinkedInEngagementRowSource, columns: readonly LinkedInEngagementColumn[]): string[] {
  const formats = linkedInEngagementRowFormats(row);
  return columns.map(({ key }) => {
    if ((VIDEO_KEYS.includes(key) && !formats.video) || (DOCUMENT_KEYS.includes(key) && !formats.document)) {
      return LINKEDIN_ENGAGEMENT_NOT_APPLICABLE;
    }
    const value = row.engagement?.[key];
    if (value === undefined) {
      return LINKEDIN_ENGAGEMENT_NOT_MEASURED;
    }
    return key === 'frequency' ? value.toFixed(1) : value.toLocaleString('en-US');
  });
}
