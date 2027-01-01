// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** A breakdown campaign-service's Meta audience read takes in `dimensions` (linuxfoundation/lfx-v2-campaign-service#1033). */
export type MetaAudienceDimension = 'age_gender' | 'placement' | 'country' | 'region' | 'device' | 'hour';

/** One set of breakdowns an audience panel offers, read together. */
export interface PlatformAudienceBreakdownOption {
  value: string;
  label: string;
  /** The `dimensions` to send; empty sends none, so campaign-service reads the platform's default. */
  dimensions: readonly string[];
}
