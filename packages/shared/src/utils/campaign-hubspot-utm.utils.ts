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
  const fromLink = /[?&]utm_campaign=([^&#]*)/i.exec(token) ?? /^utm_campaign=([^&#]*)/i.exec(token);
  if (fromLink) {
    try {
      token = decodeURIComponent(fromLink[1].replace(/\+/g, ' '));
    } catch {
      return { token: null, error: 'That link has a utm_campaign value that cannot be read. Paste the token itself.' };
    }
  }
  if (!fromLink && /^[a-z][a-z0-9+.-]*:\/\/|[?&]/i.test(token)) {
    return { token: null, error: 'That link has no utm_campaign. Paste the token itself.' };
  }
  if (token === '') return { token: null, error: 'Enter the HubSpot UTM token.' };
  if (/\s/.test(token)) return { token: null, error: 'A HubSpot UTM token has no spaces.' };
  // Control characters (Unicode Cc, C1 included) and format characters (Cf: zero-width, direction
  // marks and isolates, the byte-order mark), the invisible ones a paste can carry.
  if (/[\p{Cc}\p{Cf}]/u.test(token)) {
    return { token: null, error: 'That token holds a hidden character. Type it again rather than pasting it.' };
  }
  if (token.includes('|')) return { token: null, error: 'A HubSpot UTM token cannot contain "|".' };
  if (token.length > HUBSPOT_UTM_TOKEN_MAX_LENGTH) {
    return { token: null, error: `A HubSpot UTM token is at most ${HUBSPOT_UTM_TOKEN_MAX_LENGTH} characters.` };
  }
  return { token, error: null };
}

/**
 * The HubSpot UTM token a brief request carries (#7041): the one the Plan tab holds, picked from the matches, typed, or
 * matched to the edition. With it, brief generation uses that token instead of looking the event up again by its scraped
 * name, a lookup that can miss the campaign the operator picked or create a second one.
 *
 * Only a value that cannot be a token is refused: anything but a string, blank, longer than
 * {@link HUBSPOT_UTM_TOKEN_MAX_LENGTH}, or holding a control or invisible character. A token HubSpot returned is kept as
 * it came, so the typed-token rules ({@link hubSpotUtmTokenFromInput}) do not apply. `null` means the request carries
 * none, and generation looks the event up as before.
 */
export function campaignBriefHubSpotToken(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const token = value.trim();
  if (token === '' || token.length > HUBSPOT_UTM_TOKEN_MAX_LENGTH || /[\p{Cc}\p{Cf}]/u.test(token)) return null;
  return token;
}
