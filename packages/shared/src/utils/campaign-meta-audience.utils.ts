// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_AUDIENCE_DEVICE_LABELS } from '../constants/campaign-meta-audience.constants';
import { countryName } from './campaign-google-brief-check.utils';

/** A Meta country, region, device or hour as the audience panel labels it (#7962); a value it does not know stays as sent. */
export function metaAudienceValueLabel(dimension: string, value: string): string {
  if (dimension === 'country') return countryName(value) || value;
  if (dimension === 'device') return Object.hasOwn(META_AUDIENCE_DEVICE_LABELS, value) ? META_AUDIENCE_DEVICE_LABELS[value] : value;
  // Meta names an hour "09:00:00 - 09:59:59".
  if (dimension === 'hour') return /^(\d{2}:00):00 - /.exec(value)?.[1] ?? value;
  return value;
}
