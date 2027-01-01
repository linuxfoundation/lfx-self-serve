// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_LEAD_FORM_ID_PATTERN } from '../constants/campaign.constants';
import type { MetaConfigRefusal } from '../interfaces/campaign.interface';

/**
 * A partner every Meta ad names beside the connection's Page (#7985), as campaign-service's `NormalizePartner` has it
 * (lfx-v2-campaign-service#1224). Whether the Page is the connection's own only campaign-service can tell, before it creates anything.
 */

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Why `meta`'s partner cannot be sent, or `null`: each id's shape, the campaign's own Instagram account, then a promoted post. Blank is none. */
export function metaPartnerRefusal(meta: Record<string, unknown>): MetaConfigRefusal | null {
  const accounts = [
    { key: 'partnerPageId', label: "partner's Facebook Page" },
    { key: 'partnerInstagramUserId', label: "partner's Instagram account" },
  ] as const;
  for (const { key, label } of accounts) {
    const value = meta[key];
    if (value === undefined || value === null) continue;
    const refuse = (message: string): MetaConfigRefusal => ({ field: `metaConfig.${key}`, message });
    if (typeof value !== 'string') return refuse(`The ${label} must be text.`);
    const id = value.trim();
    if (id === '') continue;
    // The same shape as a lead form id: digits, at most 20.
    if (!META_LEAD_FORM_ID_PATTERN.test(id)) return refuse(`The ${label} must be its id, a number of up to 20 digits. A name or a link does not work.`);
    if (key === 'partnerInstagramUserId' && id === text(meta['instagramUserId'])) {
      return refuse("The partner's Instagram account can't be the campaign's own. Enter the partner's, or clear it.");
    }
    if (text(meta['boostPost']) !== '') return refuse("A campaign that promotes an existing Facebook post can't name a partner. Remove one of the two.");
    if (text(meta['boostInstagramMedia']) !== '')
      return refuse("A campaign that promotes an existing Instagram post can't name a partner. Remove one of the two.");
  }
  return null;
}
