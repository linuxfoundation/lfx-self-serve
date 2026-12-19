// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// Google Display frequency cap at create (G13, #7531): campaign-service's `googleAdsConfig.frequencyCap`
// (linuxfoundation/lfx-v2-campaign-service#920), behind its own `GOOGLE_ADS_FREQUENCY_CAP_ENABLED` and this app's
// `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_FREQUENCY_CAP`. At most `impressions` ads of the campaign shown to one person
// per day, week or month, sent as the Display campaign's frequency cap.
// ---------------------------------------------------------------------------

/**
 * The Google channels that take a frequency cap. Display only: campaign-service refuses it on every other channel,
 * Demand Gen included, until a validateOnly probe shows Google accepts it there (lfx-v2-campaign-service#920).
 */
export const GOOGLE_CHANNELS_WITH_FREQUENCY_CAP = ['display'] as const;

/** The time units campaign-service accepts, in its exact spelling. */
export const GOOGLE_FREQUENCY_CAP_TIME_UNITS = ['day', 'week', 'month'] as const;

/** What the Implement tab calls each {@link GOOGLE_FREQUENCY_CAP_TIME_UNITS} value. */
export const GOOGLE_FREQUENCY_CAP_TIME_UNIT_LABELS: Readonly<Record<(typeof GOOGLE_FREQUENCY_CAP_TIME_UNITS)[number], string>> = {
  day: 'per day',
  week: 'per week',
  month: 'per month',
};

/** campaign-service's bounds on `impressions`, inclusive (`MinFrequencyCapImpressions`, `MaxFrequencyCapImpressions`). */
export const GOOGLE_FREQUENCY_CAP_MIN = 1;
export const GOOGLE_FREQUENCY_CAP_MAX = 1000;

/** The cap the input starts at when the operator turns it on: three a day. */
export const DEFAULT_GOOGLE_FREQUENCY_CAP = { impressions: 3, timeUnit: 'day' } as const;
