// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';

import { checkSameOriginJsonWrite, resolveLfxSiteOrigin } from './same-origin-request.helper';

describe('same-origin-request.helper', () => {
  const siteOrigin = 'https://lfx.example.org';

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('resolveLfxSiteOrigin', () => {
    it('returns the normalized origin from PCC_BASE_URL', () => {
      vi.stubEnv('PCC_BASE_URL', 'https://lfx.example.org/projects?foo=bar');
      expect(resolveLfxSiteOrigin()).toBe('https://lfx.example.org');

      vi.stubEnv('PCC_BASE_URL', 'http://localhost:4200/');
      expect(resolveLfxSiteOrigin()).toBe('http://localhost:4200');
    });

    it.each([undefined, '', 'not-a-url', '///missing-host'])('fails closed and returns null for invalid PCC_BASE_URL (%s)', (raw) => {
      if (raw === undefined) {
        vi.stubEnv('PCC_BASE_URL', '');
        delete process.env['PCC_BASE_URL'];
      } else {
        vi.stubEnv('PCC_BASE_URL', raw);
      }

      expect(resolveLfxSiteOrigin()).toBeNull();
    });
  });

  describe('checkSameOriginJsonWrite', () => {
    it.each([
      {
        name: 'allows JSON with Sec-Fetch-Site: same-origin and matching Origin',
        input: { contentType: 'application/json', origin: siteOrigin, secFetchSite: 'same-origin', siteOrigin },
        expected: { allowed: true, json: true, sameOrigin: true, originMatches: true },
      },
      {
        name: 'allows JSON with charset parameter and Sec-Fetch-Site: same-origin without Origin',
        input: { contentType: 'APPLICATION/JSON; charset=utf-8', origin: undefined, secFetchSite: 'same-origin', siteOrigin },
        expected: { allowed: true, json: true, sameOrigin: true, originMatches: false },
      },
      {
        name: 'allows JSON without Sec-Fetch-Site when Origin matches siteOrigin exactly',
        input: { contentType: 'application/json', origin: siteOrigin, secFetchSite: undefined, siteOrigin },
        expected: { allowed: true, json: true, sameOrigin: true, originMatches: true },
      },
      {
        name: 'refuses non-JSON content types even when Sec-Fetch-Site and Origin match',
        input: { contentType: 'text/plain; charset=utf-8', origin: siteOrigin, secFetchSite: 'same-origin', siteOrigin },
        expected: { allowed: false, json: false, sameOrigin: true, originMatches: true },
      },
      {
        name: 'refuses form-encoded content type',
        input: { contentType: 'application/x-www-form-urlencoded', origin: siteOrigin, secFetchSite: 'same-origin', siteOrigin },
        expected: { allowed: false, json: false, sameOrigin: true, originMatches: true },
      },
      {
        name: 'refuses missing Content-Type header',
        input: { contentType: undefined, origin: siteOrigin, secFetchSite: 'same-origin', siteOrigin },
        expected: { allowed: false, json: false, sameOrigin: true, originMatches: true },
      },
      {
        name: 'refuses Sec-Fetch-Site: same-site (sibling subdomain isolation)',
        input: { contentType: 'application/json', origin: 'https://mos.example.org', secFetchSite: 'same-site', siteOrigin },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: false },
      },
      {
        name: 'refuses Sec-Fetch-Site: same-site even without Origin',
        input: { contentType: 'application/json', origin: undefined, secFetchSite: 'same-site', siteOrigin },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: false },
      },
      {
        name: 'refuses Sec-Fetch-Site: cross-site',
        input: { contentType: 'application/json', origin: 'https://evil.test', secFetchSite: 'cross-site', siteOrigin },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: false },
      },
      {
        name: 'refuses Sec-Fetch-Site: none',
        input: { contentType: 'application/json', origin: undefined, secFetchSite: 'none', siteOrigin },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: false },
      },
      {
        name: 'refuses empty Sec-Fetch-Site even when Origin matches',
        input: { contentType: 'application/json', origin: siteOrigin, secFetchSite: '', siteOrigin },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: true },
      },
      {
        name: 'refuses Sec-Fetch-Site: same-origin when Origin header mismatches',
        input: { contentType: 'application/json', origin: 'https://other.example.org', secFetchSite: 'same-origin', siteOrigin },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: false },
      },
      {
        name: 'refuses Sec-Fetch-Site: same-origin when Origin header is null string',
        input: { contentType: 'application/json', origin: 'null', secFetchSite: 'same-origin', siteOrigin },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: false },
      },
      {
        name: 'refuses missing Sec-Fetch-Site with mismatched Origin',
        input: { contentType: 'application/json', origin: 'http://lfx.example.org', secFetchSite: undefined, siteOrigin },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: false },
      },
      {
        name: 'refuses missing Sec-Fetch-Site and missing Origin',
        input: { contentType: 'application/json', origin: undefined, secFetchSite: undefined, siteOrigin },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: false },
      },
      {
        name: 'fails closed when siteOrigin is null even with same-origin headers',
        input: { contentType: 'application/json', origin: siteOrigin, secFetchSite: 'same-origin', siteOrigin: null },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: false },
      },
      {
        name: 'fails closed when siteOrigin is empty string',
        input: { contentType: 'application/json', origin: '', secFetchSite: 'same-origin', siteOrigin: '' },
        expected: { allowed: false, json: true, sameOrigin: false, originMatches: false },
      },
    ])('$name', ({ input, expected }) => {
      expect(checkSameOriginJsonWrite(input)).toEqual(expected);
    });
  });
});
