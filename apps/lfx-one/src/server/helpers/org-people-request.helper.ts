// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  DEFAULT_ORG_EMPLOYMENT,
  DEFAULT_ORG_MAINTAINERS,
  DEFAULT_ORG_EVENTS_PARTICIPATION,
  ORG_EMPLOYMENT_OPTIONS,
  ORG_MAINTAINERS_OPTIONS,
  ORG_LENS_TIME_RANGES,
  PERSON_KEY_PATTERN,
} from '@lfx-one/shared/constants';
import type { OrgAllEmployeesResponse, OrgEmploymentFilter, OrgLensTimeRange, OrgMaintainersFilter, OrgProjectScope } from '@lfx-one/shared/interfaces';
import { isOrgLensTimeRange, normalizeLegacyOrgLensTimeRange, parseOrgEmploymentFilter, parseOrgMaintainersFilter } from '@lfx-one/shared/utils';
import type { Request } from 'express';

import { ServiceValidationError } from '../errors';
import { logger } from '../services/logger.service';
import type { OrgPeopleEventAttendeesService } from '../services/org-people-event-attendees.service';

/**
 * Validate a People time-range query param (`range` / `timeRange`): missing → `null` (each caller picks its default);
 * the legacy `12mo` → `365d`; any other unknown value → 400 (mirrors `parseEntityType` / `assertHealthMetricsRange`).
 */
export function parsePeopleTimeRange(raw: string | undefined, field: string, operation: string): OrgLensTimeRange | null {
  if (!raw) {
    return null;
  }
  const range = normalizeLegacyOrgLensTimeRange(raw);
  if (!isOrgLensTimeRange(range)) {
    throw ServiceValidationError.forField(field, `Invalid ${field} value. Allowed: ${ORG_LENS_TIME_RANGES.join(', ')}`, { operation });
  }
  return range;
}

/** Validate the Contributors `employment` query param: missing → everyone; an unknown value → 400 (mirrors `parseOrgCommitFilters`). */
export function parseContributorsEmployment(raw: string | undefined, operation: string): OrgEmploymentFilter {
  if (!raw) {
    return DEFAULT_ORG_EMPLOYMENT;
  }
  const employment = parseOrgEmploymentFilter(raw);
  if (employment === null) {
    throw ServiceValidationError.forField(
      'employment',
      `Invalid employment value. Allowed: ${ORG_EMPLOYMENT_OPTIONS.map((option) => option.value).join(', ')}`,
      {
        operation,
      }
    );
  }
  return employment;
}

/** Validate the Contributors `maintainers` query param (lfx-self-serve#7359): missing → all contributors; `only` → maintainers only; an unknown value → 400. */
export function parseContributorsMaintainers(raw: string | undefined, operation: string): OrgMaintainersFilter {
  if (!raw) {
    return DEFAULT_ORG_MAINTAINERS;
  }
  const maintainers = parseOrgMaintainersFilter(raw);
  if (maintainers === null) {
    throw ServiceValidationError.forField(
      'maintainers',
      `Invalid maintainers value. Allowed: ${ORG_MAINTAINERS_OPTIONS.map((option) => option.value).join(', ')}`,
      { operation }
    );
  }
  return maintainers;
}

export function assertPersonKey(personKey: string | undefined, operation: string): asserts personKey is string {
  if (!personKey || typeof personKey !== 'string') {
    throw ServiceValidationError.forField('personKey', 'personKey path parameter is required', { operation });
  }
  if (!PERSON_KEY_PATTERN.test(personKey)) {
    throw ServiceValidationError.forField('personKey', 'Invalid personKey format', { operation });
  }
}

/**
 * The All Employees Event Attendees tile is the number the People -> Event Attendees tab shows as Attendees at its defaults
 * (company-email registrations, registered or attended; lfx-self-serve#4598, #5158, #5582): the same warehouse summary row, through the same reader and
 * cache entry, so the two cannot drift. Events are LF constructs, so the Non-LF project scope keeps the listed-employee count
 * (`undefined`), as does the unranged roster read. A summary that cannot be read gives `null`, which marks the tile unavailable
 * instead of counting something else; it never fails the roster, and it never rejects.
 */
export async function readEventAttendeesTotal(
  req: Request,
  operation: string,
  eventAttendeesService: OrgPeopleEventAttendeesService,
  orgUid: string,
  range: OrgLensTimeRange | null,
  projectScope: OrgProjectScope
): Promise<number | null | undefined> {
  if (range === null || projectScope === 'non_lf') {
    return undefined;
  }
  try {
    const { attendeesCount } = await eventAttendeesService.readSummary(orgUid, range, DEFAULT_ORG_EVENTS_PARTICIPATION);
    return attendeesCount;
  } catch (error) {
    logger.warning(req, operation, 'Event attendee summary read failed, the tile is marked unavailable', {
      err: error,
      org_uid: orgUid,
    });
    return null;
  }
}

export function withEventAttendeesTotal(response: OrgAllEmployeesResponse, eventAttendeesTotal: number | null | undefined): OrgAllEmployeesResponse {
  if (eventAttendeesTotal === undefined) {
    return response;
  }
  return eventAttendeesTotal === null
    ? { ...response, eventAttendeesTotal }
    : { ...response, eventAttendeesTotal, stats: { ...response.stats, eventAttendees: eventAttendeesTotal } };
}
