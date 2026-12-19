// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LINKEDIN_LOCATION_FACET_FIELD, LINKEDIN_LOCATION_FACETS, LINKEDIN_PERMANENT_LOCATION_FACET } from '../constants/campaign.constants';
import type { LinkedInCampaignCreateRequest, LinkedInConfigKeyRefusal, LinkedInLocationFacet } from '../interfaces/campaign.interface';

/**
 * LinkedIn's location facet (linuxfoundation/lfx-v2-campaign-service#837): whether `geoTargets` match a member's recent
 * or permanent location (`locations`, the default) or their permanent location only (`profileLocations`). The create
 * route's check mirrors campaign-service's (`checkLocationFacetShape` and `linkedinLocationFacet` in
 * `internal/dispatch/linkedin_location_facet.go`, `ValidateLocationFacet` in `internal/platform/linkedin`), and the rest
 * is what the Implement tab sends, shows and holds.
 */

/** The facet a select value or stored draft names: permanent location only when it says so exactly, else the default. */
export function linkedInLocationFacetChoice(value: unknown): LinkedInLocationFacet {
  return value === LINKEDIN_PERMANENT_LOCATION_FACET ? LINKEDIN_PERMANENT_LOCATION_FACET : 'locations';
}

/**
 * Why `raw`'s `locationFacet` cannot be sent, or `null`. Absent, nothing is checked. Refused: a value other than
 * `"locations"` or `"profileLocations"`, spelled exactly (`null` and `""` included, which campaign-service refuses rather
 * than read as the default); and either value while this deployment cannot send it (`enabled`): refused, never dropped,
 * since the legacy creator ignores it and would widen a permanent-only campaign to recent visitors. Messages never echo a
 * caller value.
 */
export function linkedInLocationFacetRefusal(raw: unknown, enabled: boolean): LinkedInConfigKeyRefusal | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || !('locationFacet' in raw)) return null;
  const facet = (raw as Record<string, unknown>)['locationFacet'];
  if (!(LINKEDIN_LOCATION_FACETS as readonly unknown[]).includes(facet)) {
    return {
      field: LINKEDIN_LOCATION_FACET_FIELD,
      message:
        'The location facet must be "locations" (recent or permanent location) or "profileLocations" (permanent location only). Omit it for the default.',
    };
  }
  if (!enabled) {
    return {
      field: LINKEDIN_LOCATION_FACET_FIELD,
      message: 'Permanent-location targeting is not enabled on this deployment. Reload the page and create again.',
    };
  }
  return null;
}

/**
 * The `locationFacet` a create sends: `profileLocations` only when chosen and on an explicit yes. The default sends
 * nothing, so a create without the choice sends what it always did (and a campaign found by name keeps its reuse).
 */
export function linkedInLocationFacetForCreate(facet: LinkedInLocationFacet, enabled: boolean | null): Pick<LinkedInCampaignCreateRequest, 'locationFacet'> {
  return facet === LINKEDIN_PERMANENT_LOCATION_FACET && enabled === true ? { locationFacet: facet } : {};
}

/** Whether the choice shows: on an explicit yes, and while permanent location only is held, so it can be set back. */
export function linkedInLocationFacetShown(facet: LinkedInLocationFacet, enabled: boolean | null): boolean {
  return enabled === true || facet === LINKEDIN_PERMANENT_LOCATION_FACET;
}

/**
 * Why the location facet holds Create, or `null`: only while permanent location only is chosen and cannot be sent (the
 * capability unread or off). Sending the create without it would target recent visitors too, so it is held, never dropped.
 */
export function linkedInLocationFacetCreateRefusal(facet: LinkedInLocationFacet, enabled: boolean | null): string | null {
  if (facet !== LINKEDIN_PERMANENT_LOCATION_FACET || enabled === true) return null;
  if (enabled === null) return "LinkedIn Ads: permanent-location targeting can't be confirmed yet. Wait for the campaign settings to load.";
  return 'LinkedIn Ads: permanent-location targeting is not available right now. Choose "Recent or permanent location".';
}
