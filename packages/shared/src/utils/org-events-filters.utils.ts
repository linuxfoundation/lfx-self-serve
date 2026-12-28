// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { VALID_ORG_EVENT_STATUS_VALUES } from '../constants/org-events.constants';
import {
  DEFAULT_ORG_EVENTS_PARTICIPATION,
  DEFAULT_ORG_EVENTS_SCOPE,
  ORG_EVENTS_PARTICIPATION_OPTIONS,
  ORG_EVENTS_SCOPE_OPTIONS,
  ORG_EVENTS_LOCATION_PLACEHOLDER,
} from '../constants/org-events-filters.constants';
import type { OrgEventsParticipation, OrgEventsScope } from '../interfaces/org-events-filters.interface';

/** `participation` value → "Count" option, or `null` when it is not one of the allowed values. */
export function parseOrgEventsParticipation(value: string | null | undefined): OrgEventsParticipation | null {
  return ORG_EVENTS_PARTICIPATION_OPTIONS.find((option) => option.value === value)?.value ?? null;
}

/** `eventScope` value → "Show" option, or `null` when it is not one of the allowed values. */
export function parseOrgEventsScope(value: string | null | undefined): OrgEventsScope | null {
  return ORG_EVENTS_SCOPE_OPTIONS.find((option) => option.value === value)?.value ?? null;
}

/** "Count" → `?participation=` URL value, `null` (dropped) at the default. */
export function orgEventsParticipationUrlParam(participation: OrgEventsParticipation): OrgEventsParticipation | null {
  return participation === DEFAULT_ORG_EVENTS_PARTICIPATION ? null : participation;
}

/** "Show" → `?eventScope=` URL value, `null` (dropped) at the default. */
export function orgEventsScopeUrlParam(scope: OrgEventsScope): OrgEventsScope | null {
  return scope === DEFAULT_ORG_EVENTS_SCOPE ? null : scope;
}

/**
 * The participation a read serves for a pick: `attended` and `all` only on a tab of ended events — upcoming events have no
 * attendance, so the Upcoming tab always counts registrations (and `all`, registered or attended, is registered there).
 */
export function effectiveOrgEventsParticipation(participation: OrgEventsParticipation, isPastTab: boolean): OrgEventsParticipation {
  return participation !== 'registered' && !isPastTab ? 'registered' : participation;
}

/** `status` value → the Events status filter's value, or `null` (All Statuses) when it is absent or not one of the allowed values. */
export function parseOrgEventsStatus(value: string | null | undefined): string | null {
  return value && VALID_ORG_EVENT_STATUS_VALUES.has(value) ? value : null;
}

/** A location as shown: null when unknown, the warehouse's placeholder included (#7832). */
export function cleanEventLocation(location: string | null | undefined): string | null {
  const value = location?.trim();
  return value && value.toLowerCase() !== ORG_EVENTS_LOCATION_PLACEHOLDER.toLowerCase() ? value : null;
}
