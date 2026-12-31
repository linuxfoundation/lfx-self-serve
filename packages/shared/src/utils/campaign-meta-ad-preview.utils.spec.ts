// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { isMetaAdPreviewFormat, metaAdPreviewUrl } from './campaign-meta-ad-preview.utils';

describe('metaAdPreviewUrl (#7966)', () => {
  it.each([
    ["Meta's preview page", 'https://www.facebook.com/ads/api/preview_iframe.php?d=EXAMPLE', 'https://www.facebook.com/ads/api/preview_iframe.php?d=EXAMPLE'],
    ['plain http', 'http://www.facebook.com/x', ''],
    ['another host', 'https://www.facebook.com.example.com/x', ''],
    ['a host hidden behind user info', 'https://www.facebook.com@phish.example/x', ''],
    ['user info on the right host', Object.assign(new URL('https://www.facebook.com/x'), { username: 'user' }).href, ''],
    ['a port', 'https://www.facebook.com:8443/x', ''],
    ['a script', 'javascript:alert(1)', ''],
    ['no address', undefined, ''],
  ])('reads %s', (_name, value, expected) => {
    expect(metaAdPreviewUrl(value)).toBe(expected);
  });
});

describe('isMetaAdPreviewFormat (#7966)', () => {
  it.each([
    ['instagram_reels', true],
    ['INSTAGRAM_REELS', false],
    [['facebook_feed'], false],
    [undefined, false],
  ])('answers %s with %s', (value, expected) => {
    expect(isMetaAdPreviewFormat(value)).toBe(expected);
  });
});
