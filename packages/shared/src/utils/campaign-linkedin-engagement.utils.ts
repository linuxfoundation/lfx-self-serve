// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  LINKEDIN_ENGAGEMENT_FORMAT_CHOICES,
  LINKEDIN_ENGAGEMENT_OBJECTIVE,
  LINKEDIN_OBJECTIVE_FIELD,
  LINKEDIN_TARGET_AMOUNT_FIELD,
} from '../constants/campaign.constants';
import type { CampaignBiddingConfig, LinkedInConfigKeyRefusal, LinkedInObjectiveDraft } from '../interfaces/campaign.interface';

/**
 * The LinkedIn Engagement objective for image, video and carousel ads (linuxfoundation/lfx-v2-campaign-service#836),
 * mirroring campaign-service's checks (`linkedinEngagementObjective` in `internal/dispatch/linkedin_engagement.go`, the
 * target cost arm of `linkedinObjective`, and `ValidateEngagement` in `internal/platform/linkedin/engagement.go`), so a
 * create campaign-service would refuse is refused here first, with a field to point at; and what the Implement tab
 * offers and holds for it.
 */

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** The formats an Engagement create cannot take: LinkedIn lists neither Text Ads nor a boosted post under Engagement. */
const ENGAGEMENT_REFUSED_FORMATS: readonly unknown[] = ['text', 'boost'];

/**
 * Why `raw`'s `engagement` objective cannot be sent, or `null` (campaign-service#836). Typed runtime checks, since the
 * create route has no body validator. Any other objective, or none, is not this check's. Refused:
 *
 * - the objective while this deployment cannot send it (`enabled`): refused, never dropped, since the legacy creator
 *   ignores it and would create a Website visits campaign;
 * - a `bidding.targetAmount`, present at all: campaign-service has not checked a target under ENGAGEMENT;
 * - `format: "text"` or `"boost"`; and `format: "document"`, which is an engagement ad with the objective omitted, so
 *   campaign-service refuses `engagement` for it;
 * - a manual bid: an Engagement campaign optimises for engagement clicks with automatic bidding only.
 *
 * Messages never echo a caller value.
 */
export function linkedInEngagementRefusal(raw: unknown, enabled: boolean): LinkedInConfigKeyRefusal | null {
  const config = plainRecord(raw);
  if (!config || config['objective'] !== LINKEDIN_ENGAGEMENT_OBJECTIVE) return null;
  if (!enabled) {
    return {
      field: LINKEDIN_OBJECTIVE_FIELD,
      message: 'The LinkedIn Engagement objective is not enabled on this deployment. Reload the page and create again.',
    };
  }
  const bidding = plainRecord(config['bidding']);
  if (bidding !== null && 'targetAmount' in bidding) {
    return { field: LINKEDIN_TARGET_AMOUNT_FIELD, message: 'The Engagement objective takes no target cost. Remove it.' };
  }
  if (config['format'] === 'document') {
    return { field: LINKEDIN_OBJECTIVE_FIELD, message: 'A document ad is an engagement ad by default. Leave the objective on its default for a document.' };
  }
  if (ENGAGEMENT_REFUSED_FORMATS.includes(config['format'])) {
    return { field: 'linkedInConfig.format', message: 'The Engagement objective runs image, video and carousel ads. Choose one of those formats.' };
  }
  if (bidding?.['strategy'] === 'manual') {
    return { field: LINKEDIN_OBJECTIVE_FIELD, message: 'The Engagement objective takes automatic bidding only. Choose Automatic.' };
  }
  return null;
}

/** Whether the draft's objective is Engagement, offered or not. While it is, the tab offers no target cost. */
export function linkedInEngagementChosen(draft: LinkedInObjectiveDraft): boolean {
  return draft.objective === LINKEDIN_ENGAGEMENT_OBJECTIVE;
}

/** Whether the objective picker offers Engagement: on an explicit yes, and only for an image, video or carousel ad. */
export function linkedInEngagementOffered(available: boolean, format: string): boolean {
  return available && (LINKEDIN_ENGAGEMENT_FORMAT_CHOICES as readonly string[]).includes(format);
}

/**
 * Why Engagement holds Create, or `null`: a choice this deployment no longer offers is held rather than dropped, and
 * otherwise the request the tab would send (with its bidding and format) is checked by `linkedInEngagementRefusal`, as the
 * create route will.
 */
export function linkedInEngagementCreateRefusal(context: { available: boolean; bidding?: CampaignBiddingConfig; format?: string }): string | null {
  if (!context.available) return 'LinkedIn Ads: the Engagement objective is not available right now. Choose another campaign objective.';
  const request = {
    objective: LINKEDIN_ENGAGEMENT_OBJECTIVE,
    ...(context.bidding ? { bidding: context.bidding } : {}),
    ...(context.format ? { format: context.format } : {}),
  };
  const refused = linkedInEngagementRefusal(request, true);
  return refused === null ? null : `LinkedIn Ads: ${refused.message}`;
}
