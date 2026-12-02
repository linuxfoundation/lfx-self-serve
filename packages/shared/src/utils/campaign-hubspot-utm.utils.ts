// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HUBSPOT_UTM_TOKEN_MAX_LENGTH } from '../constants/campaign.constants';
import { HubSpotUtmTokenInput } from '../interfaces/campaign.interface';

/**
 * Read a HubSpot UTM token the operator typed because the lookup missed it (#6552).
 *
 * The token becomes `utm_campaign` on every ad's link, so only what would break that link is refused:
 * spaces, control and invisible characters, and anything longer than
 * {@link HUBSPOT_UTM_TOKEN_MAX_LENGTH}. A `|` is refused too, because the campaign names split on
 * it. The token's own spelling is otherwise kept as typed, since HubSpot matches it exactly.
 *
 * A pasted tracking link is accepted as well: its `utm_campaign` value is the token. A link without
 * one, such as the registration page itself, is refused rather than used whole as the token.
 */
export function hubSpotUtmTokenFromInput(raw: string): HubSpotUtmTokenInput {
  let token = raw.trim();
  const fromLink = /[?&]utm_campaign=([^&#]*)/i.exec(token) ?? /^utm_campaign=([^&#]*)$/i.exec(token);
  if (fromLink) {
    try {
      token = decodeURIComponent(fromLink[1].replace(/\+/g, ' ')).trim();
    } catch {
      return { token: null, error: 'That link has a utm_campaign value that cannot be read. Paste the token itself.' };
    }
  }
  if (!fromLink && /^[a-z][a-z0-9+.-]*:\/\/|[?&]/i.test(token)) {
    return { token: null, error: 'That link has no utm_campaign. Paste the token itself.' };
  }
  if (token === '') return { token: null, error: 'Enter the HubSpot UTM token.' };
  if (/\s/.test(token)) return { token: null, error: 'A HubSpot UTM token has no spaces.' };
  // Control characters, and the invisible ones (zero-width, direction marks) a paste can carry.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060\ufeff]/.test(token)) {
    return { token: null, error: 'That token holds a hidden character. Type it again rather than pasting it.' };
  }
  if (token.includes('|')) return { token: null, error: 'A HubSpot UTM token cannot contain "|".' };
  if (token.length > HUBSPOT_UTM_TOKEN_MAX_LENGTH) {
    return { token: null, error: `A HubSpot UTM token is at most ${HUBSPOT_UTM_TOKEN_MAX_LENGTH} characters.` };
  }
  return { token, error: null };
}
