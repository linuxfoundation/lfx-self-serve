// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgLensGroupsResponse, OrgLensGroupSummary } from '@lfx-one/shared/interfaces';

/**
 * The Groups page response of a company: the groups most seat holders first, then by name, with the response-level totals.
 * `totalSeats` is passed in because it is a different figure from the sum of the rows' `org_seat_count` (distinct holders):
 * it counts seat records, so one person holding seats on two groups is two seats.
 */
export function toGroupsResponse(groups: OrgLensGroupSummary[], totalSeats: number): OrgLensGroupsResponse {
  groups.sort((a, b) => b.org_seat_count - a.org_seat_count || a.name.localeCompare(b.name));
  return { groups, total_groups: groups.length, total_seats: totalSeats };
}
