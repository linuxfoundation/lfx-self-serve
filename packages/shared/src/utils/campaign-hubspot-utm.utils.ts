// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HUBSPOT_UTM_TOKEN_MAX_LENGTH } from '../constants/campaign.constants';
import { HubSpotUtmTokenInput } from '../interfaces/campaign.interface';

/**
 * Read a HubSpot UTM token the operator typed because the lookup missed it (#6552).
 *
 * The token becomes `utm_campaign` on every ad's link, so only what would break that link is refused:
 * spaces, control characters and anything longer than {@link HUBSPOT_UTM_TOKEN_MAX_LENGTH}. A `|`
 * is refused too, because the campaign names split on it. The token's own spelling is otherwise
 * kept as typed, since HubSpot matches it exactly.
 *
 * A pasted tracking link is accepted as well: its `utm_campaign` value is the token.
 */
export function hubSpotUtmTokenFromInput(raw: string): HubSpotUtmTokenInput {
  let token = raw.trim();
  const fromLink = /[?&]utm_campaign=([^&#\s]*)/i.exec(token) ?? /^utm_campaign=([^&#\s]*)$/i.exec(token);
  if (fromLink) {
    try {
      token = decodeURIComponent(fromLink[1].replace(/\+/g, ' ')).trim();
    } catch {
      return { token: null, error: 'That link has a utm_campaign value that cannot be read. Paste the token itself.' };
    }
  }
  if (token === '') return { token: null, error: 'Enter the HubSpot UTM token.' };
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f]/.test(token)) return { token: null, error: 'A HubSpot UTM token has no spaces.' };
  if (token.includes('|')) return { token: null, error: 'A HubSpot UTM token cannot contain "|".' };
  if (token.length > HUBSPOT_UTM_TOKEN_MAX_LENGTH) {
    return { token: null, error: `A HubSpot UTM token is at most ${HUBSPOT_UTM_TOKEN_MAX_LENGTH} characters.` };
  }
  return { token, error: null };
}
