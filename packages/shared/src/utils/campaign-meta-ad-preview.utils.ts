// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_AD_PREVIEW_FORMATS } from '../constants/campaign-meta-ad-preview.constants';
import type { MetaAdPreviewFormat } from '../interfaces/campaign-meta-ad-preview.interface';

/** Whether a `format` from the wire is a placement campaign-service previews. */
export function isMetaAdPreviewFormat(value: unknown): value is MetaAdPreviewFormat {
  return META_AD_PREVIEW_FORMATS.some((format) => format.value === value);
}

/** Meta's preview address when it is `https` on www.facebook.com, with no user info or port; `''` for anything else, so no other link is ever offered. */
export function metaAdPreviewUrl(value: unknown): string {
  if (typeof value !== 'string' || !URL.canParse(value)) return '';
  const url = new URL(value);
  const trusted = url.protocol === 'https:' && url.host === 'www.facebook.com' && url.username === '' && url.password === '';
  return trusted ? url.href : '';
}
