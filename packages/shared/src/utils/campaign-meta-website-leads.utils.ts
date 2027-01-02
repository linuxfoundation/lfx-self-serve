// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_WEBSITE_LEAD_EVENTS, META_WEBSITE_LEADS_PIXEL_ID_PATTERN, META_WEBSITE_LEADS_PIXEL_ID_REQUIRED } from '../constants/campaign.constants';
import type { MetaAdOptions, MetaConfigRefusal } from '../interfaces/campaign.interface';
import { metaAdOptionLabel, metaConfigRecord, metaConfigText, metaValueHeld } from './campaign-meta-ad-options.utils';

/**
 * A Meta website leads campaign (#8095): the `leads` objective with a `conversionEvent`, which counts a pixel's event on the
 * registration page in place of a lead form. One set of rules for the Implement tab and the create route, as
 * campaign-service v1.0.80 has them (`CheckWebsiteLeads`, lfx-v2-campaign-service#1134).
 */

/** Whether `raw` asks for one: its pixel needs `global_marketing_ops`, as campaign-service requires. */
export function metaWebsiteLeadsNamed(raw: unknown): boolean {
  const meta = metaConfigRecord(raw);
  return metaConfigText(meta?.['objective']).toLowerCase() === 'leads' && metaValueHeld(meta?.['conversionEvent']);
}

/** Whether the draft's conversion event takes the place of the lead form. `replaced` is whether a custom conversion or a phone number already does. */
export function metaWebsiteLeadsChosen(options: MetaAdOptions, objective: string, replaced: boolean): boolean {
  return !replaced && metaWebsiteLeadsNamed({ objective, conversionEvent: options.conversionEvent });
}

/** Why the conversion event of a website leads create cannot be sent, or `null`. Its pixel is {@link metaWebsiteLeadsPixelRefusal}. */
export function metaWebsiteLeadsRefusal(raw: unknown, manualBidding: boolean): MetaConfigRefusal | null {
  if (!metaWebsiteLeadsNamed(raw)) return null;
  const meta = metaConfigRecord(raw);
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.conversionEvent', message });
  if (!META_WEBSITE_LEAD_EVENTS.includes(metaConfigText(meta?.['conversionEvent']).toUpperCase())) {
    return refuse(`Conversion event on the leads objective must be one of ${META_WEBSITE_LEAD_EVENTS.map(metaAdOptionLabel).join(', ')}.`);
  }
  if (metaValueHeld(meta?.['leadFormId'])) return refuse("A conversion event can't be used with a lead form. Remove one of the two.");
  return manualBidding ? refuse('A conversion event on the leads objective cannot be used with manual bidding. Choose automatic bidding.') : null;
}

/** Why the pixel of a website leads create cannot be sent, or `null`: campaign-service needs a numeric id of at most 20 digits. */
export function metaWebsiteLeadsPixelRefusal(raw: unknown): MetaConfigRefusal | null {
  if (!metaWebsiteLeadsNamed(raw) || META_WEBSITE_LEADS_PIXEL_ID_PATTERN.test(metaConfigText(metaConfigRecord(raw)?.['pixelId']))) return null;
  return { field: 'metaConfig.pixelId', message: META_WEBSITE_LEADS_PIXEL_ID_REQUIRED };
}
