// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { imageHostOf, trustedImagePreviewUrl } from './newsletter-image-preview.utils';

describe('trustedImagePreviewUrl', () => {
  const HUBSPOT = 'https://f.hubspotusercontent10.net/hubfs/1/team.png';
  const EVENTS = 'https://events.linuxfoundation.org/wp-content/banner.png';

  it('loads an https image on a HubSpot content host', () => {
    expect(trustedImagePreviewUrl(HUBSPOT, false)).toBe(HUBSPOT);
    expect(trustedImagePreviewUrl(HUBSPOT, true)).toBe(HUBSPOT);
  });

  it('loads a Foundation event host only for an operator-given link', () => {
    expect(trustedImagePreviewUrl(EVENTS, true)).toBe(EVENTS);
    expect(trustedImagePreviewUrl(EVENTS, false)).toBe('');
  });

  it('never loads plain http, another host or something that is not a URL', () => {
    expect(trustedImagePreviewUrl(HUBSPOT.replace('https:', 'http:'), true)).toBe('');
    expect(trustedImagePreviewUrl('https://cdn.example.com/keynote.png', true)).toBe('');
    expect(trustedImagePreviewUrl('https://drive.google.com/uc?export=download&id=1aB', true)).toBe('');
    expect(trustedImagePreviewUrl('not a url', true)).toBe('');
  });
});

describe('imageHostOf', () => {
  it('names the host, or nothing for a value that is not a URL', () => {
    expect(imageHostOf('https://cdn.example.com:8443/a.png')).toBe('cdn.example.com:8443');
    expect(imageHostOf('')).toBe('');
  });
});
