// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MENTORSHIP_ACTIVITY_ACTION_FILTERS,
  MENTORSHIP_ACTIVITY_DATE_PRESETS,
  MENTORSHIP_ACTIVITY_OBJECT_TYPES,
} from '../constants/mentorship-activity.constants';

/** An audited Mentorship type as query-service names it. */
export type MentorshipActivityObjectType = (typeof MENTORSHIP_ACTIVITY_OBJECT_TYPES)[keyof typeof MENTORSHIP_ACTIVITY_OBJECT_TYPES];

/** The upstream action of a history entry. */
export type MentorshipHistoryAction = 'created' | 'updated' | 'deleted';

/**
 * A user actor's profile in a query-service history entry (lfx-v2-query-service `docs/audit-history-query.md`). `name` and
 * `avatar_url` come from a best-effort live lookup and are null when it fails; `username` is the retained identity.
 */
export interface MentorshipHistoryActorProfile {
  availability: 'available' | 'deleted' | 'unavailable';
  name: string | null;
  avatar_url: string | null;
  email: string | null;
  username: string | null;
}

/** Who made a change: `user:<principal>` or `service:<client>`. Service actors have no profile. */
export interface MentorshipHistoryAttribution {
  actor_ref: string;
  effective_actor_ref?: string;
  actor_profile?: MentorshipHistoryActorProfile;
  actor_verified?: boolean;
}

/** The before and after snapshots of a mutation. A projection-only entry has none. */
export interface MentorshipHistoryContent {
  schema?: string;
  representation?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

/** One entry of `GET /query/resources/history`. */
export interface MentorshipHistoryEvent {
  event_id: string;
  resource: { type: string; uid: string };
  action: MentorshipHistoryAction;
  occurred_at: string;
  resource_revision?: number;
  attribution: MentorshipHistoryAttribution;
  content?: MentorshipHistoryContent | null;
}

/** One page of `GET /query/resources/history`, oldest first; `page_token` is present while more hits remain. */
export interface MentorshipHistoryPage {
  events?: MentorshipHistoryEvent[];
  page_token?: string;
}

/** What a row is about, which the tab words as "the program", "term", "mentor" or "Program Admin". */
export type MentorshipActivitySubject = 'program' | 'term' | 'mentor' | 'program-admin';

export type MentorshipActivityActorKind = 'person' | 'service' | 'system';

/** Who made a change, as the tab shows them. */
export interface MentorshipActivityActor {
  kind: MentorshipActivityActorKind;
  displayName: string;
  avatarUrl: string | null;
}

/**
 * One changed field of an edit. `value` has `before` and `after`; `text` has the full plain text of both; `changed-only`
 * says only that it changed; `set` lists what was `added` and `removed`.
 *
 * Every string here is what a program admin typed. Show it as text only (`{{ }}` interpolation): never as HTML, and never
 * as a link, since Website and Repository are not checked to be http(s) URLs.
 */
export interface MentorshipActivityFieldChange {
  field: string;
  label: string;
  kind: 'value' | 'text' | 'changed-only' | 'set';
  /** `date`: `before` and `after` are ISO dates for the tab to format in the viewer's locale. */
  format?: 'date';
  before?: string | null;
  after?: string | null;
  added?: string[];
  removed?: string[];
}

/** One row of the program Activity tab. */
export interface MentorshipProgramActivity {
  id: string;
  occurredAt: string;
  subject: MentorshipActivitySubject;
  /**
   * The term's name, or the member's display name (their LF username when it cannot be looked up); "Email invitation" for a
   * member with no username; null for the program.
   */
  objectName: string | null;
  action: MentorshipHistoryAction;
  label: string;
  actor: MentorshipActivityActor;
  changes: MentorshipActivityFieldChange[];
}

/** A value of the action filter, such as `term-closed`. */
export type MentorshipActivityActionFilter = (typeof MENTORSHIP_ACTIVITY_ACTION_FILTERS)[number]['options'][number]['value'];

/** The Activity tab's filters. `from` and `to` are inclusive RFC 3339 instants, which the browser derives from local dates. */
export interface MentorshipActivityQuery {
  action?: MentorshipActivityActionFilter;
  from?: string;
  to?: string;
}

/** `GET /api/mentorship/admin/programs/:programId/activity`: the matching rows, newest first. */
export interface MentorshipActivityResponse {
  data: MentorshipProgramActivity[];
  /**
   * True when the history exceeds the read limit (`MENTORSHIP_ACTIVITY_MAX_PAGES`). Query-service returns the oldest
   * entries first, so the newest ones are the ones missing; the tab says so rather than look complete.
   */
  truncated?: true;
}

/** `GET /api/mentorship/admin/programs/:programId/activity/access`. */
export interface MentorshipActivityAccess {
  canView: boolean;
}

/** A value of the Activity tab's date filter. */
export type MentorshipActivityDatePreset = (typeof MENTORSHIP_ACTIVITY_DATE_PRESETS)[number]['value'];

/** The rows of one local day, under its heading ("Today", "Yesterday", or the date). */
export interface MentorshipActivityDayGroup {
  key: string;
  label: string;
  rows: MentorshipProgramActivity[];
}

/** A changed field as the tab shows it, with its old and new values already formatted. */
export interface MentorshipActivityChangeView extends MentorshipActivityFieldChange {
  beforeText: string;
  afterText: string;
}

/** One Activity row as the tab renders it: everything precomputed, so the template only reads values. */
export interface MentorshipActivityRowView {
  id: string;
  occurredAt: string;
  /** "2 hours ago" today, the clock time on earlier days. */
  timeLabel: string;
  /** The full date and time, for the hover title. */
  timeTitle: string;
  actorName: string;
  actorAvatarUrl: string | null;
  actorInitials: string;
  /** A gear for "System", a robot for another service, else empty: the avatar shows initials. */
  actorIcon: string;
  actorAvatarClass: string;
  /** "Edited term", "Approved the program", "Request approved for mentor". */
  phrase: string;
  objectName: string | null;
  isEmailInvitation: boolean;
  /** "Show 7 changes"; the toggle reads "Hide changes" once open. */
  showChangesLabel: string;
  changes: MentorshipActivityChangeView[];
}

/** One day of rows under its heading. */
export interface MentorshipActivityDayView {
  key: string;
  label: string;
  rows: MentorshipActivityRowView[];
}

/** What the Activity tab has to show: a read in flight, a failed read, or the rows. */
export type MentorshipActivityLoad = { status: 'loading' } | { status: 'error' } | { status: 'loaded'; rows: MentorshipProgramActivity[]; truncated: boolean };
