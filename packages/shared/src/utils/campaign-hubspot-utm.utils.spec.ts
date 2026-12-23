// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { HUBSPOT_UTM_TOKEN_MAX_LENGTH } from '../constants/campaign.constants';
import { campaignBriefHubSpotToken, hubSpotUtmTokenFromInput } from './campaign-hubspot-utm.utils';

describe('hubSpotUtmTokenFromInput', () => {
  it.each([
    ['kubecon-eu-2027', 'kubecon-eu-2027'],
    ['  KubeCon_EU_2027 ', 'KubeCon_EU_2027'],
    ['https://events.example.com/register?utm_source=google&utm_campaign=kubecon-eu-2027&utm_medium=cpc', 'kubecon-eu-2027'],
    ['utm_campaign=kubecon%2Deu%2D2027', 'kubecon-eu-2027'],
    ['utm_campaign=kubecon-eu-2027&utm_source=google', 'kubecon-eu-2027'],
  ])('reads %j as %j', (raw, token) => {
    expect(hubSpotUtmTokenFromInput(raw)).toEqual({ token, error: null });
  });

  it.each([
    ['', 'Enter the HubSpot UTM token.'],
    ['   ', 'Enter the HubSpot UTM token.'],
    ['https://events.example.com/?utm_campaign=&utm_source=google', 'Enter the HubSpot UTM token.'],
    ['kubecon eu 2027', 'A HubSpot UTM token has no spaces.'],
    ['https://events.example.com/?utm_campaign=kubecon+eu', 'A HubSpot UTM token has no spaces.'],
    ['https://events.example.com/?utm_campaign=kubecon eu', 'A HubSpot UTM token has no spaces.'],
    ['https://events.example.com/?utm_campaign=%20kubecon-eu-2027', 'A HubSpot UTM token has no spaces.'],
    ['https://events.example.com/?utm_campaign=kubecon-eu-2027%09', 'A HubSpot UTM token has no spaces.'],
    ['https://events.example.com/register', 'That link has no utm_campaign. Paste the token itself.'],
    ['kubecon\u200beu', 'That token holds a hidden character. Type it again rather than pasting it.'],
    ['kubecon\u0085eu', 'That token holds a hidden character. Type it again rather than pasting it.'],
    ['kubecon\u2066eu', 'That token holds a hidden character. Type it again rather than pasting it.'],
    ['kubecon|eu', 'A HubSpot UTM token cannot contain "|".'],
    ['x'.repeat(HUBSPOT_UTM_TOKEN_MAX_LENGTH + 1), `A HubSpot UTM token is at most ${HUBSPOT_UTM_TOKEN_MAX_LENGTH} characters.`],
    ['https://events.example.com/?utm_campaign=%E0%A4%A', 'That link has a utm_campaign value that cannot be read. Paste the token itself.'],
  ])('refuses %j', (raw, error) => {
    expect(hubSpotUtmTokenFromInput(raw)).toEqual({ token: null, error });
  });
});

describe('campaignBriefHubSpotToken', () => {
  it('takes the token as the Plan tab holds it, trimmed', () => {
    expect(campaignBriefHubSpotToken(' KubeCon-EU-2027 ')).toBe('KubeCon-EU-2027');
    expect(campaignBriefHubSpotToken('KubeCon EU 2027')).toBe('KubeCon EU 2027');
  });

  it.each([undefined, null, 42, '', '   ', 'kubecon\u200beu', 'kubecon\u0000eu', 'x'.repeat(HUBSPOT_UTM_TOKEN_MAX_LENGTH + 1)])(
    'reads %j as no token',
    (value) => {
      expect(campaignBriefHubSpotToken(value)).toBeNull();
    }
  );
});
