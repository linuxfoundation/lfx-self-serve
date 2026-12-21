// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { RedditConfigRefusal } from '../interfaces/campaign.interface';
import { foldKey } from './campaign-linkedin-config.utils';

/**
 * The Reddit lead generation objective (#7563): `redditConfig.objective` `lead_generation`, which campaign-service creates
 * as Reddit's LEAD_GENERATION objective, an offsite lead campaign optimizing toward the pixel's LEAD event (cs#946). Held
 * to campaign-service's `checkRedditLeadGeneration` gate (`internal/dispatch/reddit_lead_generation.go`). Like every
 * objective other than conversions, it takes no `conversionEvent` or `attributionWindow`, which their own checks refuse.
 */

const KEY = 'objective';
const LEAD_GENERATION = 'lead_generation';

/**
 * Why the create route refuses `raw`'s objective, or `null`: `lead_generation` while this deployment cannot send it
 * (`enabled`), refused, never dropped. campaign-service decodes keys ignoring case, so a case variant of the key holding
 * the value asks for it too. Any other objective, or none, is left to campaign-service.
 */
export function redditLeadGenerationRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  if (enabled || raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const config = raw as Record<string, unknown>;
  const requested = Object.keys(config).some((key) => foldKey(key) === KEY && config[key] === LEAD_GENERATION);
  if (!requested) return null;
  return {
    field: `redditConfig.${KEY}`,
    message: 'The Reddit Lead Generation objective is not enabled on this deployment. Choose another objective and create again.',
  };
}
