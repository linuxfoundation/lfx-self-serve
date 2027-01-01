// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MetaAudienceDimension, PlatformAudienceBreakdownOption } from '../interfaces/campaign-meta-audience.interface';

/** Every breakdown campaign-service's Meta audience read accepts (linuxfoundation/lfx-v2-campaign-service#1033). */
export const META_AUDIENCE_DIMENSIONS: readonly MetaAudienceDimension[] = ['age_gender', 'placement', 'country', 'region', 'device', 'hour'];

/** The breakdown sets the Meta audience panel offers (#7962). The first is campaign-service's default and sends no `dimensions`. */
export const META_AUDIENCE_BREAKDOWN_OPTIONS: readonly PlatformAudienceBreakdownOption[] = [
  { value: 'audience', label: 'Age, gender, placement', dimensions: [] },
  { value: 'location', label: 'Country, region', dimensions: ['country', 'region'] },
  { value: 'device', label: 'Device', dimensions: ['device'] },
  { value: 'hour', label: 'Hour of day', dimensions: ['hour'] },
];

/** Meta's `device_platform` values in words; any other value is shown as Meta sent it. */
export const META_AUDIENCE_DEVICE_LABELS: Readonly<Record<string, string>> = {
  mobile_app: 'Mobile app',
  mobile_web: 'Mobile web',
  desktop: 'Desktop',
};
