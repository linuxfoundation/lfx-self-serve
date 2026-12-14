// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES } from '../constants/campaign-email-hero-image.constants';

/** An image type the email hero upload accepts — see `CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES`. */
export type CampaignEmailHeroImageMimeType = (typeof CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES)[number];

/** Where an email hero upload stands; a finished upload is `CampaignEmailHeroImage` being held. */
export type CampaignEmailHeroUploadStatus = 'idle' | 'uploading' | 'error';

/**
 * An email hero image campaign-service stored in the project's HubSpot file manager
 * (`POST /projects/{project_id}/connection-hubspot/images`), as the BFF returns it to the browser.
 *
 * `url` is the HubSpot-hosted address the staged draft will show, which is what the survey and
 * report emails send as `hubspotConfig.heroImageUrl`. It is not rendered in this app: the browser
 * previews the file it just picked instead of fetching the hosted copy.
 */
export interface CampaignEmailHeroImage {
  url: string;
  /** The type campaign-service verified from the bytes. */
  contentType: CampaignEmailHeroImageMimeType;
  byteSize: number;
  width: number;
  height: number;
}

/**
 * The hero fields of a staged email's `hubspotConfig`, built in one place so the single send and every send of a survey
 * series carry the same three. Each is present only when it has a value: upstream reads an empty string as "blank this
 * field", and `heroLinkUrl` and `heroImageAlt` are ignored without a `heroImageUrl` anyway.
 */
export interface CampaignEmailHeroConfig {
  heroImageUrl?: string;
  heroLinkUrl?: string;
  heroImageAlt?: string;
}

/**
 * campaign-service's answer to the hero upload (`design/connection.go`), snake_case as its Goa
 * design publishes it. Every field is read through a runtime check before it becomes a
 * `CampaignEmailHeroImage`, because the BFF proxy types a body without validating it.
 */
export interface CampaignServiceEmailHeroImage {
  url?: string;
  content_type?: string;
  byte_size?: number;
  width?: number;
  height?: number;
}
