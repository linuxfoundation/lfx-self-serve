// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { HubSpotCampaignCreateRequest, NewsletterHeaderImageChoice } from '../interfaces';

/** The hero fields of a staging config a newsletter's header choice fills. */
export type NewsletterHeaderStagingConfig = Pick<HubSpotCampaignCreateRequest, 'heroAssetId' | 'heroImageUrl' | 'heroLinkUrl' | 'heroImageAlt'>;

/**
 * The `hubspotConfig` fields a newsletter issue's header choice stages with.
 *
 * Keep sends nothing: campaign-service then leaves the previous issue's header as it is. An
 * upload names the stored asset, a link names the image URL (already in its download form for a
 * Drive file), and either carries the link and alt text only when they are set, so an empty one
 * keeps the previous issue's rather than blanking it. A choice that is not `ready` sends nothing
 * either; the Stage button is held until it is, so this is belt and braces. The choice's
 * `previewUrl` / `previewName` are the preview's, never staged: a `blob:` URL means nothing to
 * campaign-service.
 */
export function newsletterHeaderStagingConfig(choice: NewsletterHeaderImageChoice): NewsletterHeaderStagingConfig {
  if (choice.mode === 'keep' || !choice.ready) return {};
  const image: NewsletterHeaderStagingConfig = choice.mode === 'upload' ? { heroAssetId: choice.assetId } : { heroImageUrl: choice.imageUrl };
  return {
    ...image,
    ...(choice.link !== '' ? { heroLinkUrl: choice.link } : {}),
    ...(choice.alt !== '' ? { heroImageAlt: choice.alt } : {}),
  };
}
