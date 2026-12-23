// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// ---------------------------------------------------------------------------
// Google campaign total budget at create (G16, #7574): campaign-service's `googleAdsConfig.lifetimeBudget`
// (linuxfoundation/lfx-v2-campaign-service#958). The rules that read these are in `campaign-google-total-budget.utils`.
// ---------------------------------------------------------------------------

/** The Google channels that take a total budget. campaign-service refuses one on Display and Video. */
export const GOOGLE_CHANNELS_WITH_TOTAL_BUDGET = ['search', 'performance-max', 'demand-gen'] as const;

/** campaign-service's flight bounds for a total budget, start and end days both counted. Demand Gen runs up to a year. */
export const GOOGLE_TOTAL_BUDGET_MIN_DAYS = 3;
export const GOOGLE_TOTAL_BUDGET_MAX_DAYS = 90;
export const GOOGLE_TOTAL_BUDGET_MAX_DAYS_DEMAND_GEN = 365;
