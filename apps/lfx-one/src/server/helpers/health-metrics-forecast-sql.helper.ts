// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** The registration forecast view: one row per event, registration type, model and day before the event. */
export const HEALTH_METRICS_REGISTRATION_FORECAST_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATION_FORECAST';

/**
 * Keeps one forecast row per event, aliased `f`: the first registration type, the first model, and the latest day. The
 * Events tab and the Overview read the same row, so an event's forecast status agrees on both.
 */
export const HEALTH_METRICS_FORECAST_ROW_PER_EVENT =
  'QUALIFY ROW_NUMBER() OVER (PARTITION BY f.event_id ORDER BY f.event_registration_type ASC NULLS LAST, f.pred_type ASC, f.days_to_event ASC) = 1';
