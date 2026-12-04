// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgAllEmployeeRow, OrgAllEmployeeStats } from '../interfaces';

/**
 * The 5 All Employees stat cards, counted over the rows the table shows so the headline matches it.
 * `activeInOss` counts only people with at least one engagement signal (governance / code activity / event /
 * training) — the stored model's Definition-2 meaning — so access-only rows merged in for the roster
 * don't inflate the "Employees Active in Open Source" headline. The code tile counts Code Contributors, people with
 * any code-contribution activity (lfx-self-serve#4160); neither tile moves with the code-count option, which only picks
 * the table's count.
 * Governance counts a seat count OR a live board/committee provenance — the provenance fallback also catches
 * any seat that arrived without a resolvable count.
 * Each card counts a person once ({@link orgAllEmployeeCountKey}): one company lists a person on one row, and a family
 * roll-up lists them once per company.
 */
export function computeOrgAllEmployeeStats(rows: readonly OrgAllEmployeeRow[]): OrgAllEmployeeStats {
  const activeInOss = new Set<string>();
  const inGovernance = new Set<string>();
  const codeContributors = new Set<string>();
  const eventAttendees = new Set<string>();
  const trainees = new Set<string>();
  for (const row of rows) {
    const key = orgAllEmployeeCountKey(row);
    const inGov = row.seatsCount > 0 || row.sources.includes('board') || row.sources.includes('committee');
    const hasCode = row.codeActivitiesCount > 0;
    const hasEvents = row.eventsCount > 0;
    const hasTraining = row.coursesCount > 0;
    if (inGov) inGovernance.add(key);
    if (hasCode) codeContributors.add(key);
    if (hasEvents) eventAttendees.add(key);
    if (hasTraining) trainees.add(key);
    if (inGov || hasCode || hasEvents || hasTraining) activeInOss.add(key);
  }
  return {
    activeInOss: activeInOss.size,
    inGovernance: inGovernance.size,
    codeContributors: codeContributors.size,
    eventAttendees: eventAttendees.size,
    trainees: trainees.size,
  };
}

/**
 * The key a card counts a row's person by. A warehouse person key, and a live-only key derived from an LF username, is the
 * same at every company of a family. A live-only row without a username is keyed by an address, which is never a key across
 * companies, so in a roll-up it is scoped to its own company.
 */
export function orgAllEmployeeCountKey(row: OrgAllEmployeeRow): string {
  if (row.organization && row.personKey.startsWith('live-') && !row.lfUsername) {
    return `${row.organization.accountId}:${row.personKey}`;
  }
  return row.personKey;
}
