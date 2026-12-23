// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EMAIL_HERO_PREVIEW_HOSTS, HUBSPOT_CONTENT_HOST_PATTERN } from '@lfx-one/shared/constants';

/**
 * The URL when a newsletter image preview may load it, '' otherwise: https on a HubSpot content
 * host, or, when `eventHosts` is set (a link the operator gave), one of the Foundation's own event
 * hosts the page's hero preview trusts too. Binding any other `src` would make the operator's
 * browser fetch it, so any other host is named instead (`imageHostOf`). The one rule the header
 * and image-slot controls share.
 */
export function trustedImagePreviewUrl(value: string, eventHosts: boolean): string {
  try {
    const url = new URL(value);
    const trusted = HUBSPOT_CONTENT_HOST_PATTERN.test(url.hostname) || (eventHosts && EMAIL_HERO_PREVIEW_HOSTS.has(url.hostname));
    return url.protocol === 'https:' && trusted ? url.href : '';
  } catch {
    return '';
  }
}

/** The host of an http(s) URL, '' for anything else: what an image is called when it is not loaded. */
export function imageHostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}
