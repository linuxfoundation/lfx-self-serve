// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MetaAdPreviewFormat } from '../interfaces/campaign-meta-ad-preview.interface';

// Meta's preview of an existing ad on the Optimize tab (#7966, lfx-v2-campaign-service#1132).

/** The placements offered, in order, each named as the operator reads it. Every one campaign-service accepts. */
export const META_AD_PREVIEW_FORMATS: readonly { value: MetaAdPreviewFormat; label: string }[] = [
  { value: 'facebook_feed', label: 'Facebook feed' },
  { value: 'facebook_feed_desktop', label: 'Facebook feed (desktop)' },
  { value: 'facebook_stories', label: 'Facebook Stories' },
  { value: 'facebook_reels', label: 'Facebook Reels' },
  { value: 'instagram_feed', label: 'Instagram feed' },
  { value: 'instagram_stories', label: 'Instagram Stories' },
  { value: 'instagram_reels', label: 'Instagram Reels' },
];

/** The fallback when a preview could not be read and no reason came with the failure. */
export const META_AD_PREVIEW_FAILED_MESSAGE = 'The preview could not be read. Try again, or pick another placement.';
