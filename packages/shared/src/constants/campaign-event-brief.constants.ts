// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REGISTRATION_PASSTHROUGH_PARAMS } from './event-registration.constants';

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

/** How long Plan holds Proceed for the check for a saved brief, or for a listed one to open, before it counts as failed (#7859). */
export const CAMPAIGN_SAVED_BRIEF_TIMEOUT_MS = 15_000;

/** Query parameters that track a visit and never pick the event: the referral and click ids the register pages know, and the ad and email tools' own. */
export const CAMPAIGN_EVENT_TRACKING_PARAM_PATTERN = new RegExp(
  `^(utm_.+|${REGISTRATION_PASSTHROUGH_PARAMS.join('|')}|gbraid|wbraid|gad_.+|_gl|_ga|rdt_cid|igshid|mc_cid|mc_eid|_hs.+|__hs.+|hsCtaTracking)$`,
  'i'
);
