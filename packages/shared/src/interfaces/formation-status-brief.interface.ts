// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { WeeklyBrief, WeeklyBriefThrottle } from './weekly-brief.interface';

/**
 * How the formation committee was picked (#7896): the project's marked formation committee, else its only committee, else the team has
 * to pick one, else there is none yet.
 */
export type FormationStatusCommitteeState = 'marked' | 'only' | 'choose' | 'none';

/** The parts of the current weekly brief the Formation status card shows. */
export type FormationStatusBriefText = Pick<
  WeeklyBrief,
  'state' | 'error_reason' | 'brief_text' | 'window_start' | 'window_end' | 'updated_at' | 'private_source_present' | 'revision'
> & {
  /** The distinct kinds of the brief's source refs; never their titles or excerpts. */
  source_kinds: string[];
};

/** `GET /api/formations/:projectUid/status-brief` — formation team only. */
export interface FormationStatusBriefResponse {
  committee_state: FormationStatusCommitteeState;
  /** `null` when `committee_state` is `choose` or `none`. */
  committee: { uid: string; name: string } | null;
  /** The caller is a writer of the committee, so the group page offers them Generate, Edit and Share. */
  can_edit_group: boolean;
  brief: FormationStatusBriefText | null;
  /** This week's generate and regenerate quota; `null` when there is none to report. */
  throttle: WeeklyBriefThrottle | null;
  /** The caller may email the brief to the group: a committee writer who is also a writer of its project. */
  can_share: boolean | null;
  /** `null` when it was not or could not be checked. */
  has_mailing_list: boolean | null;
  /**
   * When this week's brief was last emailed to the group, `null` when no such email is on record. Absent when it could not be checked.
   * A Slack share is not recorded anywhere, so it never appears here.
   */
  emailed_at?: string | null;
}

/** What the Formation status card is showing. `hidden` is the answer for a viewer outside the formation team. */
export type FormationStatusCardState = { status: 'loading' | 'hidden' | 'error' } | { status: 'ready'; data: FormationStatusBriefResponse };

/** The Formation status card's text, resolved from a ready response so the template only reads it. */
export interface FormationStatusCardView {
  data: FormationStatusBriefResponse;
  /** The brief's text, `null` when there is none to show. */
  text: string | null;
  /** The committee the brief is from, `''` when there is none. */
  committeeLabel: string;
  /** Shown in place of the brief when there is no text. */
  emptyMessage: string;
  /** Sunday to Saturday the brief covers, with its review status. */
  weekLabel: string;
  statusLabel: string;
  /** "Sources: ... · Updated <date>", from only what the brief carries. */
  footerLabel: string;
  /** Email share line, `null` when it could not be checked. */
  sharedLabel: string | null;
  groupLinkLabel: string;
}
