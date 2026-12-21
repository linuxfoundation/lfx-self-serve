// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_MEETINGS_SUPPORTED_TIME_RANGES, ORG_MEETINGS_TIME_RANGES } from '../constants/org-meetings-insights.constants';

import type { OrgLensProjectBand } from './org-lens-project-detail.interface';
import type { StatCardDeltaDirection } from './stat-card.interface';

/** Window over which Org Lens meeting-insights data is aggregated. */
export type OrgMeetingsTimeRange = (typeof ORG_MEETINGS_TIME_RANGES)[number];

/** The subset of `OrgMeetingsTimeRange` the BFF endpoints serve; the rest are rejected with 400. */
export type OrgMeetingsSupportedTimeRange = (typeof ORG_MEETINGS_SUPPORTED_TIME_RANGES)[number];

/** One selectable row in the `lfx-org-meetings-time-range` dropdown, with its computed date-range preview. */
export interface OrgMeetingsTimeRangeOption {
  value: OrgMeetingsTimeRange;
  label: string;
  /** e.g. "Apr 18, 2026 → Today" or "2021 → 2025"; omitted for options with no fixed preview (All time, Custom). */
  rangeLabel: string | null;
  /** Rendered but not selectable — the window exists in the union but has no data behind it. */
  disabled?: boolean;
}

/** Direction of a period-over-period delta, drives arrow icon + color. Same domain as `StatCardDeltaDirection`. */
export type OrgMeetingsDeltaDirection = StatCardDeltaDirection;

/** One of the four org-level KPI totals shown at the top of the page. */
export interface OrgMeetingsKpiSummary {
  employeesActive: number;
  employeesActiveDeltaLabel: string;
  employeesActiveDeltaDirection: OrgMeetingsDeltaDirection;
  meetingsAttended: number;
  meetingsAttendedDeltaLabel: string;
  meetingsAttendedDeltaDirection: OrgMeetingsDeltaDirection;
  projectsSupported: number;
  projectsSupportedDeltaLabel: string;
  projectsSupportedDeltaDirection: OrgMeetingsDeltaDirection;
  foundationsSupported: number;
  foundationsSupportedDeltaLabel: string;
  foundationsSupportedDeltaDirection: OrgMeetingsDeltaDirection;
}

/** One item folded into a spend-bar segment's trailing "others" bucket. */
export interface OrgMeetingsSpendOtherItem {
  label: string;
  /** Omitted for the trailing "+N more" row, which counts unnamed entities and has no share of its own. */
  pct?: number;
}

/** One ranked row of a "where time is spent" percentage-bar breakdown (each row its own full-width bar, per row `pct` — matches the `/meetings` attendance-bar pattern, not a single stacked composition). */
export interface OrgMeetingsSpendSegment {
  label: string;
  pct: number;
  count?: number;
  /** Itemized contents of the bucket, shown on hover when this is the trailing "others" segment. */
  others?: OrgMeetingsSpendOtherItem[];
}

/** An `OrgMeetingsSpendSegment` flagged as the trailing "others" bucket, for `lfx-org-spend-bar`. */
export interface OrgSpendBarSegment extends OrgMeetingsSpendSegment {
  isOther: boolean;
}

/** The four ranked percentage-bar breakdowns rendered by the "Where your people spend time" card. */
export interface OrgMeetingsSpendBreakdown {
  byFoundation: OrgMeetingsSpendSegment[];
  byProject: OrgMeetingsSpendSegment[];
  byMeetingType: OrgMeetingsSpendSegment[];
  byRole: OrgMeetingsSpendSegment[];
}

/**
 * One measure feeding a project's Ecosystem Influence Score, rendered as a segment of the breakdown
 * bar. Labels/measures mirror the Org Lens Project Detail ecosystem-influence cards (PR #1028):
 * Collaboration Activity, Meeting Attendance, Board Members, Committee Members, Event Attendance,
 * Event Speakers, Event Sponsorships, Meetup Attendance, Certified Individuals.
 */
export interface OrgInfluenceBreakdownSegment {
  label: string;
  /** Share of the score; null when the measure is not measured for the company (a CDP company's Event Sponsorships): "Not available", never 0. */
  pct: number | null;
}

/** An `OrgInfluenceBreakdownSegment` flagged as the Meeting Attendance measure, for highlighting. */
export interface OrgInfluenceBreakdownRow extends OrgInfluenceBreakdownSegment {
  isAttendance: boolean;
  /**
   * `label` with a cumulative qualifier appended where the measure is a standing state rather than a
   * period activity. Decorated here rather than stored, because `label` is the match key the
   * highlighting compares against.
   */
  displayLabel: string;
}

/** One row of the "How attendance drives Ecosystem Influence" accordion. */
export interface OrgInfluenceRow {
  project: string;
  projectSlug: string;
  ecosystemInfluence: number;
  /**
   * The nine displayed categories summed — the total every percentage on this row is a share of.
   * Smaller than `ecosystemInfluence`, which also carries the membership-tier component that is
   * scored but never displayed. Quoting a percentage against `ecosystemInfluence` overstates the
   * total it came from.
   */
  displayedInfluence: number;
  /** Qualitative ecosystem-influence band shown (with signal-bar icon) in place of the raw score. */
  band: OrgLensProjectBand;
  /** "#N of M"; empty when the warehouse holds no rank for an account company; null when rank is not measured for the company (a CDP company), rendered "Not available". */
  rankLabel: string | null;
  /**
   * How many companies have any recorded influence on the project across the last 2 years — a fixed
   * reconciliation reference for the Organization Dashboard's published rank, not a count for the
   * requested range. May exceed or fall below the ranked population, and is null where the project
   * has no such figure, in which case the reference must be omitted rather than rendered as zero.
   */
  rankTotalAll: number | null;
  fromAttendancePct: number;
  deltaLabel: string;
  deltaDirection: OrgMeetingsDeltaDirection;
  breakdown: OrgInfluenceBreakdownSegment[];
}

/** One bar of the band's signal-bar icon, positioned and filled per its rank. */
export interface OrgInfluenceBandBar {
  x: number;
  y: number;
  h: number;
  fillClass: string;
}

/** An `OrgInfluenceRow` enriched with display-ready band chip/bar and highlighted breakdown, as rendered by the influence accordion. */
export interface OrgInfluenceDisplayRow extends Omit<OrgInfluenceRow, 'breakdown'> {
  bandChipClass: string;
  bandLabel: string;
  bandBars: OrgInfluenceBandBar[];
  /**
   * Names the compared population, what qualified it, and the window each rendered figure covers.
   * The two populations are measured over different periods, so naming only one of them invites the
   * reader to take the fixed reference for a count of the selected window.
   */
  rankTooltip: string;
  /** Emphasis-scaled, clamped fill width for the attendance bar, precomputed so the template stays declarative. */
  attendanceBarWidth: number;
  breakdown: OrgInfluenceBreakdownRow[];
}
