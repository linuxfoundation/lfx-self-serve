// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FORMATION_PIPELINE_STAGE_LABELS, FORMATION_PIPELINE_STAGE_SEVERITY } from '../constants/formation-pipeline.constants';
import { MY_FORMATIONS_COPY } from '../constants/formation.constants';
import type { DecoratedMyFormationRow, MyFormationRow } from '../interfaces/my-formations.interface';
import { formatIsoDateLabel } from './date-time.utils';
import { getPipelineLaunch } from './formation-pipeline.utils';

/**
 * The date a next-meeting timestamp falls on, in UTC so the server render and the browser agree (no hydration mismatch), or
 * "No meeting scheduled" when there is none or the value is not a date.
 */
export function formatNextMeetingLabel(start: string | null | undefined): string {
  if (!start || Number.isNaN(Date.parse(start))) {
    return MY_FORMATIONS_COPY.noMeeting;
  }
  return formatIsoDateLabel(new Date(start).toISOString().slice(0, 10));
}

/** Epoch ms of a launch date; an unset or unparseable date sorts last. */
function launchTime(date: string | null | undefined): number {
  const time = date ? Date.parse(date) : Number.NaN;
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

/** Soonest expected launch first, an unset launch last, ties by name — the order a caller scans "what is coming up" in. */
export function compareMyFormationRows(a: MyFormationRow, b: MyFormationRow): number {
  const launchA = launchTime(a.announcement_date);
  const launchB = launchTime(b.announcement_date);
  if (launchA !== launchB) {
    return launchA < launchB ? -1 : 1;
  }
  return a.name.localeCompare(b.name, 'en');
}

/** Adds the display strings the table renders to a row. `now` is injectable so the relative launch label is testable. */
export function decorateMyFormationRow(row: MyFormationRow, now: Date = new Date()): DecoratedMyFormationRow {
  const launch = getPipelineLaunch(row.announcement_date, now, row.stage);
  return {
    ...row,
    stageLabel: FORMATION_PIPELINE_STAGE_LABELS[row.stage],
    stageSeverity: FORMATION_PIPELINE_STAGE_SEVERITY[row.stage],
    launchLabel: launch.dateLabel,
    launchRelativeLabel: launch.relativeLabel,
    launchOverdue: launch.overdue,
    nextMeetingLabel: formatNextMeetingLabel(row.next_meeting_start),
    openAriaLabel: MY_FORMATIONS_COPY.openFormationAriaLabel(row.name),
  };
}
