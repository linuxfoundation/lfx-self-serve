// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Pages of an event's site that are not the event: a brief planned from `/kubecon-eu/register/` is KubeCon EU's (#7859). */
export const CAMPAIGN_EVENT_SUBPAGE_SEGMENTS: ReadonlySet<string> = new Set([
  'about',
  'agenda',
  'attend',
  'cfp',
  'contact-us',
  'faq',
  'pricing',
  'program',
  'register',
  'registration',
  'schedule',
  'speakers',
  'sponsor',
  'sponsors',
  'sponsorship',
  'travel',
  'venue',
  'venue-travel',
]);

/** Path segments that only group events, left out of a brief's slug when they sit above the event's own page. */
export const CAMPAIGN_EVENT_GROUPING_SEGMENTS: ReadonlySet<string> = new Set(['co-located-events', 'colocated-events', 'event', 'events', 'program']);

/** Query parameters that track a visit and never pick the event. */
export const CAMPAIGN_EVENT_TRACKING_PARAM_PATTERN = /^(utm_.+|gclid|fbclid|msclkid|li_fat_id|_hs.+|__hs.+|hs.+)$/i;
