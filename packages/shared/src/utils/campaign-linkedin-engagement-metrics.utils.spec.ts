// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { linkedInEngagementCells, linkedInEngagementColumns, linkedInEngagementFromWire } from './campaign-linkedin-engagement-metrics.utils';

const keys = (rows: Parameters<typeof linkedInEngagementColumns>[0]): string[] => linkedInEngagementColumns(rows).map((c) => c.key);

describe('linkedInEngagementFromWire', () => {
  it('keeps usable fields, a measured 0 included, and drops malformed ones', () => {
    expect(
      linkedInEngagementFromWire({
        video_views: 600,
        video_completions: 0,
        landing_page_clicks: -1,
        total_engagements: 2.5,
        document_first_quartile_completions: '9',
        reach: 250,
        frequency: 2.4,
      })
    ).toEqual({ videoViews: 600, videoCompletions: 0, reach: 250, frequency: 2.4 });
  });

  it('is undefined for an older campaign-service, an empty object and a non-object', () => {
    expect(linkedInEngagementFromWire(undefined)).toBeUndefined();
    expect(linkedInEngagementFromWire({})).toBeUndefined();
    expect(linkedInEngagementFromWire({ frequency: Number.NaN })).toBeUndefined();
    expect(linkedInEngagementFromWire([1])).toBeUndefined();
  });
});

describe('linkedInEngagementColumns', () => {
  it('adds no column when no row carries engagement', () => {
    expect(keys([{ adFormat: 'Video' }, {}])).toEqual([]);
  });

  it('shows video and document columns only for those formats, the rest when measured', () => {
    const image = { engagement: { videoViews: 0, documentReads: 0, landingPageClicks: 4, totalEngagements: 9 }, adFormat: 'Image' };
    expect(keys([image])).toEqual(['landingPageClicks', 'totalEngagements']);
    expect(keys([image, { engagement: { videoViews: 0 }, adFormat: 'Motion' }])).toEqual([
      'videoViews',
      'videoCompletions',
      'landingPageClicks',
      'totalEngagements',
    ]);
    expect(keys([{ engagement: { documentCompletions: 3, reach: 10, frequency: 1.5 } }])).toEqual([
      'documentReads',
      'documentCompletions',
      'reach',
      'frequency',
    ]);
    // campaign-service's own format segments, with every count at 0.
    expect(keys([{ engagement: { videoViews: 0 }, adFormat: 'Boost Motion' }])).toEqual(['videoViews', 'videoCompletions']);
    expect(keys([{ engagement: { documentReads: 0 }, adFormat: 'Document' }])).toEqual(['documentReads', 'documentCompletions']);
  });
});

describe('linkedInEngagementCells', () => {
  it('prints counts, "Not measured" for an unreported one and a dash where the format does not apply', () => {
    const columns = linkedInEngagementColumns([{ engagement: { videoViews: 1200 }, adFormat: 'Video' }, { engagement: { reach: 400, frequency: 2.25 } }]);
    expect(linkedInEngagementCells({ engagement: { videoViews: 1200 }, adFormat: 'Video' }, columns)).toEqual([
      '1,200',
      'Not measured',
      'Not measured',
      'Not measured',
    ]);
    expect(linkedInEngagementCells({ engagement: { reach: 400, frequency: 2.25 }, adFormat: 'Image' }, columns)).toEqual(['—', '—', '400', '2.3']);
  });
});
