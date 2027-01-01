// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MEETING_ALLOWED_VOTING_STATUSES } from '../constants/committees.constants';
import type { PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS } from '../constants/meeting-registrant.constants';
import type {
  MEETING_COMPOSER_SECTIONS,
  MEETING_REMOVAL_SOURCES,
  PAST_MEETING_SORT,
  MEETING_FEATURE_BY_KEY,
  PUBLIC_MEETING_INCLUDE_GUEST_FACTS,
  PUBLIC_MEETING_INCLUDE_JOIN_PAGE,
  PUBLIC_PAST_MEETING_INCLUDE_HOSTS,
} from '../constants/meeting.constants';
import type { PUBLIC_ANONYMOUS_LIVE_MEETING_KEYS } from '../constants/public-live-meeting.constants';
import type { PUBLIC_ANONYMOUS_PAST_MEETING_KEYS } from '../constants/public-past-meeting.constants';
import type { ArtifactVisibility, MeetingType, MeetingVisibility, RecurrenceType, CancelOnCommitteeRemoval } from '../enums';
import type { BadgeSeverity, TagSeverity } from './components.interface';
import type { MeetingAttachment, PresignAttachmentResponse } from './meeting-attachment.interface';
import type { UiChoiceboxIconTone } from './uikit.interface';

// ============================================================================
// V1 Legacy Summary Interfaces (still used by transformV1SummaryToV2)
// ============================================================================

/**
 * V1 Legacy summary detail item
 * @description Structure for individual summary topics in v1 format
 */
export interface V1SummaryDetail {
  /** Topic label */
  label: string;
  /** Summary content for this topic */
  summary: string;
}

/**
 * V1 Past Meeting Summary data structure
 * @description Raw V1 summary data before transformation to V2 format
 */
export interface V1PastMeetingSummary {
  id: string;
  meeting_id?: string;
  occurrence_id?: string;
  meeting_and_occurrence_id?: string;
  zoom_meeting_uuid?: string;
  zoom_meeting_topic?: string;
  zoom_meeting_host_id?: string;
  zoom_meeting_host_email?: string;
  zoom_webhook_event?: string;

  // V1 summary content structure
  summary_title?: string;
  summary_overview?: string;
  summary_details?: V1SummaryDetail[];
  next_steps?: string[];

  // V1 edited content
  edited_summary_overview?: string;
  edited_summary_details?: V1SummaryDetail[] | null;
  edited_next_steps?: string[] | null;

  // Timestamps
  summary_created_time?: string;
  summary_start_time?: string;
  summary_end_time?: string;
  summary_last_modified_time?: string;
  modified_at?: string;

  // Status
  approved?: boolean;
  requires_approval?: boolean;
  email_sent?: boolean;
  password?: string;
}

// ============================================================================
// V2 Meeting Interfaces
// ============================================================================

/**
 * Meeting recurrence configuration
 * @description Defines how and when a meeting repeats (compatible with Zoom API)
 */
export interface MeetingRecurrence {
  /** End date/time for the recurrence pattern (ISO string) */
  end_date_time?: string;
  /** Number of times the meeting should repeat before ending */
  end_times?: number;
  /** Day of the month for monthly recurrence (1-31) */
  monthly_day?: number;
  /** Week of the month for monthly recurrence (1-4, -1 for last week) */
  monthly_week?: number;
  /** Day of the week for monthly recurrence (1-7, Sunday=1) */
  monthly_week_day?: number;
  /** Interval between recurrences (e.g., 1=every week, 2=every other week) */
  repeat_interval: number;
  /** Type of recurrence pattern */
  type: RecurrenceType;
  /** Comma-separated days of week for weekly recurrence (1-7, Sunday=1) */
  weekly_days?: string;
}

/**
 * Important link associated with a meeting
 * @description External links relevant to the meeting (agendas, documents, etc.)
 */
export interface ImportantLink {
  /** Unique identifier for the link */
  id?: string;
  /** Display title for the link */
  title: string;
  /** URL of the external resource */
  url: string;
}

/**
 * Important link form value with attachment tracking
 * @description Form-specific interface for managing important links with attachment UIDs
 */
export interface ImportantLinkFormValue {
  /** Unique identifier for the form control */
  id: string;
  /** Display title for the link */
  title: string;
  /** URL of the external resource */
  url: string;
  /** Attachment UID (null for new links, present for existing link attachments) */
  uid: string | null;
}

/**
 * Committee associated with a meeting
 * @description Basic committee information for meeting association
 */

/** Voting-status values accepted by the meeting API for committee associations */
export type MeetingAllowedVotingStatus = (typeof MEETING_ALLOWED_VOTING_STATUSES)[number];

/** One group a meeting belongs to, with its canonical group-details link for the meeting card. */
export interface MeetingGroupLink {
  uid: string;
  name: string;
  /** Group-details link commands from the meeting's own project tier; null when the group has no uid to open, or the card is already on that group's page. */
  commands: string[] | null;
}

/**
 * Committee payload for meeting API requests
 * @description Committee structure used in create/update meeting requests
 */
export interface MeetingCommittee {
  /** Unique identifier for the committee */
  uid: string;
  /** Allowed voting statuses for committee members (meeting API snake_case vocabulary) */
  allowed_voting_statuses?: MeetingAllowedVotingStatus[];
  /** Committee name */
  name?: string;
}

/**
 * User info embedded in meeting responses (the meeting creator / organizer).
 * @description Mirrors the upstream ITX `created_by` shape returned on the indexed
 * `v1_meeting` projection. Used to display the meeting organizer's name.
 */
export interface MeetingUserInfo {
  /** Display name of the user — omitted when the upstream audit stamper falls back to a degraded profile */
  name?: string;
  /** LFID username of the user */
  username: string;
  /** Email address of the user */
  email: string;
  /** Profile picture URL */
  profile_picture?: string;
}

/**
 * The meeting owner — the single user responsible for a meeting, settable on create/update
 * (unlike `created_by`, which is stamped server-side from the JWT).
 * @description Mirrors the User Reference shape on the indexed `v1_meeting` projection.
 * ITX defaults it to the creator on creation; omitting it on update preserves the stored
 * owner (there is no way to unset one). Meetings that predate the field carry a zero-valued
 * owner (all fields empty strings), which consumers must treat as absent.
 */
export interface MeetingOwner {
  /** Unique user ID (response/index only — not accepted on request payloads) */
  user_id?: string;
  /** LFID username of the user */
  username?: string;
  /** Email address of the user */
  email?: string;
  /** Display name of the user */
  name?: string;
  /** Profile picture URL */
  profile_picture?: string;
}

/**
 * The `owner` shape accepted by the ITX create/update meeting payloads (`ITXUser` — no
 * `user_id`). Omit the field entirely to keep the default (creator on create, stored
 * owner on update).
 */
export type MeetingOwnerInput = Pick<MeetingOwner, 'username' | 'name' | 'email' | 'profile_picture'>;

/**
 * A single organizer entry for the "Organized by" chip — a display name plus an optional
 * `mailto:` link (absent when the organizer record has no email → rendered as plain text).
 */
export interface MeetingOrganizerLink {
  /** Stable identity for `@for` tracking (username, else email, else name) — names can collide. */
  key: string;
  /** Display name (full name, falling back to username, then email). */
  name: string;
  /** True when this organizer is the current viewer (rendered as "you", never a mailto link). */
  isYou: boolean;
  /** Pre-filled `mailto:` URL, or null when the organizer has no email. */
  mailto: string | null;
}

/**
 * The resolved view model for a meeting's "Organized by" chip: the primary organizer, any
 * overflow (for the "+N" popover), and the total count.
 */
export interface MeetingOrganizerChipModel {
  /** Total number of organizers. */
  count: number;
  /** The primary (first) organizer shown inline. */
  primary: MeetingOrganizerLink;
  /** Additional organizers listed in the "+N" popover. */
  overflow: MeetingOrganizerLink[];
}

/** Visible status wording for a guest row. `Invite declined` is a calendar/Zoom invite decline, not an RSVP. */
export type RegistrantStatusLabel = 'Accepted' | 'Declined' | 'Invite declined' | 'Maybe' | 'Pending' | 'Needs reconfirmation';

/** Role label a guest carries in the guest panel: a listed organizer, a Meeting Host who isn't one, or neither. */
export type MeetingGuestRole = 'organizer' | 'host' | null;

/**
 * Minimal host-candidate shape for the organizer host-fallback derivation.
 * Satisfied structurally by both {@link MeetingRegistrant} and {@link PastMeetingParticipant}.
 */
export interface MeetingHostCandidate {
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
  email?: string | null;
  avatar_url?: string | null;
  host?: boolean;
}

/** Indexed v1_meeting zoom_config; AI flags use ai_companion_enabled / ai_summary_require_approval vs top-level ai_summary_enabled / require_ai_summary_approval. */
export interface MeetingZoomConfig {
  /** Zoom numeric meeting ID */
  meeting_id?: string;
  /** Zoom meeting passcode */
  passcode?: string;
  /** Whether Zoom AI Companion (AI summary) is enabled */
  ai_companion_enabled?: boolean | null;
  /** Whether AI summaries require approval before publishing */
  ai_summary_require_approval?: boolean | null;
}

export interface Meeting {
  // API Response fields - not in create payload
  /** Unique identifier for the meeting */
  id: string;
  /** Timestamp when meeting was created */
  created_at: string;
  /** Timestamp when meeting was last updated */
  modified_at: string;
  /** Write access permission for current user (response only) */
  organizer?: boolean;
  /**
   * Whether the current user may review, edit and approve this past meeting's AI summary (response only).
   * Maps to the FGA relation `v1_past_meeting#summary_approver` (`organizer or host`), which the meeting
   * service's summary PUT rule also checks. Wider than `organizer`: a Meeting Host holds it without being
   * able to update or delete the meeting. Only set on past-meeting responses; readers go through
   * `canReviewPastMeetingSummary`, which also accepts `organizer`.
   */
  can_review_summary?: boolean;
  /**
   * The meeting creator, used to display the organizer's name (response only).
   * Present on the indexed `v1_meeting` list projection; the ITX detail payload and
   * webhook-created past meetings omit it, so the BFF enriches those paths by joining
   * back to the live `v1_meeting` record. Absent when the creator is a service account
   * (e.g. `zoom.webhooks`) or the series meeting no longer exists.
   */
  created_by?: MeetingUserInfo;
  /**
   * The meeting owner (see {@link MeetingOwner}). Preferred over `created_by` for the
   * organizer display; fall back to `created_by` when absent or zero-valued. Present on
   * ITX detail responses and the indexed `v1_meeting` projection; `v1_past_meeting`
   * records never carry it, so the BFF enriches past meetings by joining back to the
   * live `v1_meeting` record.
   */
  owner?: MeetingOwner;

  // Required API fields
  /** UUID of the LF project */
  project_uid: string;
  /** Meeting start time in RFC3339 format */
  start_time: string;
  /** Meeting duration in minutes (0-600) */
  duration: number;
  /** Meeting timezone (e.g., "America/New_York") */
  timezone: string;
  /** Meeting title */
  title: string;
  /** Meeting description */
  description: string;
  // Optional API fields
  /** Currently only "Zoom" is supported */
  platform?: string;
  /** For recurring meetings */
  recurrence: MeetingRecurrence | null;
  /** Associated committees with voting statuses */
  committees: MeetingCommittee[];
  /** "Board", "Maintainers", "Technical", etc. */
  meeting_type: string | null;
  /** "public" or "private" */
  visibility: MeetingVisibility | null;
  /** Boolean for invitation-only meetings */
  restricted: boolean | null;
  /** Enable meeting recording */
  recording_enabled: boolean | null;
  /** Enable transcription */
  transcript_enabled: boolean | null;
  /** YouTube upload integration */
  youtube_upload_enabled: boolean | null;
  /**
   * Share the guest list with guests in LFX. Calendar invites never list other guests, whatever
   * this is set to — each guest's invite names only the recipient. Board meetings can never
   * opt in — `isShowMeetingAttendeesLocked` disables the control and the BFF forces the field off on
   * write. A restricted (invite-only) meeting can opt in like any other (#5438), and a write that omits
   * the field keeps the stored value. In LFX it also decides whether an invitee who is not an
   * organizer can see the guest list: `GET /api/meetings/:uid/my-meeting-registrants` returns `[]`
   * to them when it is off, and always for Board meetings, whatever they store; the meeting card,
   * meeting page and details drawer hide their guest lists to match.
   * `GET /api/meetings/:uid/registrants` (tolerant listing) and `GET /api/meetings/:uid/rsvp`
   * apply the same rule. Past-meeting participants ignore it and go to organizers and the people on
   * them instead, so meetings already held keep their attendance (#2827).
   */
  show_meeting_attendees?: boolean | null;
  /**
   * Whether LFX invite-response (RSVP) tracking is enabled for this meeting.
   * ITX GET `/itx/meetings/:uid` returns this field (omitted when false via Go `omitempty`).
   * False/absent for meetings created before the January 2024 invite-responses release.
   * Self Serve must hide RSVP counts/UI when this is not true
   * (linuxfoundation/lfx-self-serve-ops#4, GH-1951).
   */
  is_invite_responses_enabled?: boolean;
  /**
   * Indexed `v1_meeting` name for the same flag as `is_invite_responses_enabled`.
   * The BFF maps this onto `is_invite_responses_enabled` via
   * `normalizeIndexedMeetingInviteResponses`; UI should read the latter.
   */
  use_new_invite_email_address?: boolean;
  /** Who can access meeting artifacts (recordings, transcripts, AI summaries) */
  artifact_visibility: ArtifactVisibility | null;
  /** Per-meeting override for cancelling registration on committee removal; "inherit" defers to the project default */
  cancel_on_committee_removal: CancelOnCommitteeRemoval | null;
  /** Minutes before meeting registrants can join */
  early_join_time_minutes?: number;
  /** Array of organizer usernames */
  organizers: string[];
  /** Meeting access password for private/restricted meetings */
  password: string | null;
  /** Whether Zoom AI Companion summary is enabled for the meeting */
  ai_summary_enabled?: boolean | null;
  /** Whether AI summary requires approval before being shared */
  require_ai_summary_approval?: boolean | null;
  /** Whether an automatic reminder email is sent to participants before the meeting starts */
  auto_email_reminder_enabled?: boolean | null;
  /** Minutes before the meeting start time to send the reminder email (120-1440) */
  auto_email_reminder_time?: number | null;
  /** Nested Zoom config from the indexed query-service projection (source for ai_summary_enabled on list views) */
  zoom_config?: MeetingZoomConfig | null;

  /** 6-digit Zoom host key */
  host_key?: string;
  /** Whether the current user may view host_key (organizer OR project writer OR committee writer). Response-only. */
  can_view_host_key?: boolean;
  /** Zoom meeting passcode */
  passcode?: string;

  // Fields NOT in API - likely response-only
  /** Invited to meeting (response only) */
  invited: boolean;
  /**
   * The viewer is invited to the meeting through a committee (response only).
   * @description True when any of the viewer's registrations for this meeting was added from a committee. It only
   * words the Remove Yourself confirmation, which tells the viewer the committee will not invite them again.
   * Unset when the viewer is not invited.
   */
  invited_via_committee?: boolean;
  /**
   * Total registrant count. Public meeting detail sets it for non-organizer invitees by default, and for
   * organizers and invitees with `include=join_page` or `include=guest_facts`, from count-only queries so the
   * page can show how many are invited without loading the guest list. When the request names an `occurrence_id`,
   * it is that date's total instead: guests invited to every date plus those invited to that date alone (#7449).
   * Unset when a count query fails: public meeting detail drops the count ITX puts on the meeting (#7738).
   * `GET /api/meetings/:id` instead passes through ITX's whole-series count, which can differ from the guest list.
   */
  registrant_count?: number;
  /**
   * The meeting's host-flagged registrants (response only), with `include=join_page` on public meeting detail.
   * Only organizers or email/username invitees (including primary-email fallback) of a meeting that shares
   * its guest list receive it; verified-alias-only invitees do not. Public past-meeting detail also sets it, from the
   * host participants, for organizers and the people on the participant list. Unset when the query fails.
   */
  roster_hosts?: MeetingHostCandidate[];
  /**
   * Whether the viewer may open the guest list (response only), with `include=join_page` on public meeting detail's
   * full-access tiers: organizers, or email/username invitees (including primary-email fallback) of a meeting that shares
   * its guest list. False for a verified-alias-only invitee, whom `/my-meeting-registrants` gives an empty list. Unset elsewhere.
   */
  can_view_guests?: boolean;
  /**
   * Series timeline for a recurring meeting (response only). Public meeting detail with `include=join_page`
   * sets it on full-access tiers with the same body as `/occurrences`. Unset when the query fails.
   */
  series_timeline?: PublicMeetingOccurrencesResponse;
  /** Count fields (response only) — omitted when list endpoints skip per-meeting enrichment; callers must handle undefined. */
  individual_registrants_count?: number;
  /** Count fields (response only) — omitted when list endpoints skip per-meeting enrichment; callers must handle undefined. */
  committee_members_count?: number;
  /** Count fields (response only) — omitted when list endpoints skip per-meeting enrichment; callers must handle undefined. */
  registrants_accepted_count?: number;
  /** Count fields (response only) — omitted when list endpoints skip per-meeting enrichment; callers must handle undefined. */
  registrants_declined_count?: number;
  /** Count fields (response only) — omitted when list endpoints skip per-meeting enrichment; callers must handle undefined. */
  registrants_pending_count?: number;
  /** Participant count for past meetings (response only) */
  participant_count?: number;
  /** Attended count for past meetings (response only) */
  attended_count?: number;
  /** Guest responses for the date a row without an occurrence shows; organizers only, with `include=attendance`. */
  rsvp_summary?: MeetingRsvpSummary;
  /** Meeting occurrences */
  occurrences: MeetingOccurrence[];
  /** RFC3339 start time of the next upcoming occurrence (server-computed by the meeting service).
   * Present on both the query-service list payload and the ITX detail payload; empty or absent when
   * no future occurrence exists. Lets recurring cards show the next scheduled date instead of the
   * series origin (`start_time`) when the list payload's `occurrences` array isn't usable. */
  next_occurrence_start_time?: string;
  /** Schedule changes after which RSVPs recorded earlier no longer apply to the dates they cover.
   * Present on the ITX detail payload and the indexed meeting record; absent when the schedule never changed. */
  response_resets?: MeetingResponseReset[];
  /**
   * Cancelled occurrence IDs — the canonical `occurrence_id` keys (each the occurrence start
   * as a 10-digit Unix-second timestamp, per the upstream meeting-service contract; distinct
   * from the 13-digit Unix-millisecond timestamps the UI builds for past-meeting URLs and
   * `meeting_and_occurrence_id`).
   *
   * The meetings LIST endpoint signals occurrence cancellation this way and leaves each
   * occurrence's `status` unset, whereas the single-meeting endpoint instead marks the
   * occurrence with `status: 'cancel'`. Both signals must be honoured so a cancelled
   * occurrence is dropped consistently across the card (list) and detail (single) views —
   * see `getActiveOccurrences` (LFXV2-2057).
   */
  cancelled_occurrences?: string[];
  /** Effective viewer's RSVP, enriched by /api/user/meetings only.
   * Null confirms no response; undefined means enrichment was unavailable (or another endpoint).
   * A date-scoped response may not apply to the meeting's current/next occurrence. */
  my_rsvp?: MeetingRsvp | null;
  /** The viewer's latest answer for the shown date that a schedule change has since made stale. Set only when `my_rsvp` is
   * null, so the UI can say the answer needs reconfirmation and what it was. */
  my_previous_rsvp?: MeetingRsvp | null;
  /** Effective viewer's active registration UIDs, enriched by /api/user/meetings only.
   * An empty array confirms no active registration; undefined means enrichment was unavailable. */
  my_registrant_ids?: string[];
  /** Viewer's RSVPs from active registrations, enriched by /api/user/meetings and public meeting detail with
   * `include=join_page` for invitees when invite responses are enabled; [] confirms none, undefined means unavailable. */
  my_rsvps?: MeetingRsvp[];
  /** Project name — populated on query-service list payloads; on the authenticated detail
   * response (`GET /api/meetings/:uid`) it is populated via BFF enrichment and is
   * absent when that enrichment fails (and from the raw ITX detail payload). */
  project_name?: string;
  /** Project slug — populated on query-service list payloads; on the authenticated detail
   * response (`GET /api/meetings/:uid`) it is populated via BFF enrichment and is
   * absent when that enrichment fails (and from the raw ITX detail payload). */
  project_slug?: string;
  /** Whether the project is a foundation (top-level entity) */
  is_foundation?: boolean;
  /** Parent project UID (for subprojects under a foundation) */
  parent_project_uid?: string;
  /** Project logo URL from BFF project enrichment; else the payload's own value, else empty */
  project_logo_url?: string;
}

/**
 * Meeting occurrence entity with meeting details
 * @description Represents a specific occurrence of a recurring meeting
 */
export interface MeetingOccurrence {
  /** Unique identifier for the occurrence */
  occurrence_id: string;
  /** Meeting title */
  title?: string;
  /** Meeting description */
  description?: string;
  /** Meeting start time in RFC3339 format */
  start_time: string;
  /** Meeting duration in minutes (0-600) */
  duration: number;
  /** Occurrence status ("available" or "cancel") */
  status?: string;
  /** Cancellation flag on the query-service `v1_meeting` index, where `status` is unset */
  is_cancelled?: boolean;
  /** Total registrant count for this occurrence */
  registrant_count?: number;
  /** "Yes" responses for this occurrence; set by the v1_meeting index only */
  response_count_yes?: number;
  /** "No" responses for this occurrence; set by the v1_meeting index only */
  response_count_no?: number;
  /**
   * Per-occurrence recurrence override. When a recurring meeting's cadence changes from a
   * specific occurrence onwards, Zoom records it as an `all_following` update and the
   * meeting-service's occurrence calculator stamps the new pattern (e.g. `repeat_interval: 3`
   * for quarterly) onto the ANCHOR occurrence of that segment (LFXV2-2066). When present it
   * supersedes the meeting's top-level `recurrence` for the cadence label — see
   * `resolveOccurrenceRecurrence`. Only the query-service (list/index) payload populates this;
   * it is null/absent on non-anchor occurrences and on the live ITX detail payload, which does
   * not compute the effective recurrence.
   */
  recurrence?: MeetingRecurrence | null;
  /** Guest responses for this date; organizers only, with `include=attendance`. */
  rsvp_summary?: MeetingRsvpSummary;
  /**
   * Set only when this occurrence's effective time comes from a single-occurrence override (a
   * moved occurrence) rather than the series' base recurrence pattern. Absent for every other
   * occurrence, including the first occurrence of a new all-following schedule — that's a visible
   * schedule change, not a silent one. Present on the live ITX detail payload this app's meeting
   * GET actually hydrates from (linuxfoundation/lfx-v2-meeting-service#386); not yet populated on
   * the indexed query-service payload (linuxfoundation/lfx-v2-meeting-service#385 is the list-view
   * half of the same feature). See linuxfoundation/lfx-self-serve-ops#2143.
   */
  overridden?: OccurrenceOverrideInfo;
}

/** A single-occurrence override's original (pre-move) time — see {@link MeetingOccurrence.overridden}. */
export interface OccurrenceOverrideInfo {
  /** The occurrence ID (unix timestamp as string) this override replaced */
  original_occurrence_id: string;
  /** original_occurrence_id resolved to RFC3339 */
  original_start_time: string;
}

/**
 * Meeting with occurrence information
 * @description Combines meeting details with a specific occurrence for display and sorting purposes
 */
export interface MeetingWithOccurrence {
  /** Meeting details */
  meeting: Meeting;
  /** Specific occurrence of the meeting */
  occurrence: MeetingOccurrence;
  /** Timestamp for sorting meetings chronologically (milliseconds since epoch) */
  sortTime: number;
  /** Unique tracking key combining meeting uid and occurrence id */
  trackId: string;
}

export interface CreateMeetingRequest {
  // Required API fields
  project_uid: string; // UUID of the LF project
  start_time: string; // Meeting start time in RFC3339 format
  duration: number; // Meeting duration in minutes (0-600)
  timezone: string; // Meeting timezone (e.g., "America/New_York")
  title: string; // Meeting title
  description: string; // Meeting description

  // Optional API fields
  platform?: string; // Currently only "Zoom" is supported
  recurrence?: MeetingRecurrence; // For recurring meetings
  committees?: MeetingCommittee[]; // Associated committees with voting statuses
  meeting_type?: string; // "Board", "Maintainers", "Technical", etc.
  visibility?: MeetingVisibility; // "public" or "private"
  restricted?: boolean; // Boolean for invitation-only meetings
  recording_enabled?: boolean; // Enable meeting recording
  transcript_enabled?: boolean; // Enable transcription
  youtube_upload_enabled?: boolean; // YouTube upload integration
  show_meeting_attendees?: boolean; // Share the guest list with guests in LFX; see Meeting.show_meeting_attendees for the full rule
  artifact_visibility?: ArtifactVisibility; // Who can access meeting artifacts
  cancel_on_committee_removal?: CancelOnCommitteeRemoval; // Per-meeting override for cancel-on-committee-removal; "inherit" defers to the project default
  early_join_time_minutes?: number; // Minutes before meeting registrants can join
  organizers?: string[]; // Array of organizer email addresses
  owner?: MeetingOwnerInput; // Meeting owner; omit to default to the creator
  ai_summary_enabled?: boolean; // Whether Zoom AI Companion summary is enabled
  require_ai_summary_approval?: boolean; // Whether AI summary requires approval before sharing
  auto_email_reminder_enabled?: boolean; // Whether an automatic reminder email is sent to participants
  auto_email_reminder_time?: number; // Minutes before the meeting start time to send the reminder email (120-1440)
}

export interface UpdateMeetingRequest {
  // Required API fields
  project_uid: string; // UUID of the LF project
  start_time: string; // Meeting start time in RFC3339 format
  duration: number; // Meeting duration in minutes (0-600)
  timezone: string; // Meeting timezone (e.g., "America/New_York")
  title: string; // Meeting title
  description?: string; // Meeting description

  // Optional API fields
  platform?: string; // Currently only "Zoom" is supported
  recurrence?: MeetingRecurrence | null; // For recurring meetings
  committees?: MeetingCommittee[]; // Associated committees with voting statuses
  meeting_type?: string | null; // "Board", "Maintainers", "Technical", etc.
  visibility?: MeetingVisibility | null; // "public" or "private"
  restricted?: boolean | null; // Boolean for invitation-only meetings
  recording_enabled?: boolean | null; // Enable meeting recording
  transcript_enabled?: boolean | null; // Enable transcription
  youtube_upload_enabled?: boolean | null; // YouTube upload integration
  show_meeting_attendees?: boolean | null; // Share the guest list with guests in LFX; see Meeting.show_meeting_attendees for the full rule
  artifact_visibility?: ArtifactVisibility | null; // Who can access meeting artifacts
  cancel_on_committee_removal?: CancelOnCommitteeRemoval | null; // Per-meeting override for cancel-on-committee-removal; "inherit" defers to the project default
  early_join_time_minutes?: number; // Minutes before meeting registrants can join
  organizers?: string[]; // Array of organizer email addresses
  owner?: MeetingOwnerInput; // Meeting owner; omit to preserve the stored owner (cannot be unset)
  ai_summary_enabled?: boolean | null; // Whether Zoom AI Companion summary is enabled
  require_ai_summary_approval?: boolean | null; // Whether AI summary requires approval before sharing
  auto_email_reminder_enabled?: boolean | null; // Whether an automatic reminder email is sent to participants
  auto_email_reminder_time?: number | null; // Minutes before the meeting start time to send the reminder email (120-1440)
}

export interface DeleteMeetingRequest {
  deleteType?: 'single' | 'series';
}

/**
 * Meeting settings update request
 * @description Structure for updating meeting settings via PUT /meetings/{uid}/settings
 */
export interface MeetingSettingsRequest {
  /** Array of organizer usernames */
  organizers?: string[];
}

/**
 * Interface representing a meeting agenda template
 */
export interface MeetingTemplate {
  /** Unique identifier for the template */
  id: string;
  /** Template title displayed to users */
  title: string;
  /** Structured markdown content for the agenda */
  content: string;
  /** Meeting type this template is designed for */
  meetingType: MeetingType;
  /** Estimated duration in minutes */
  estimatedDuration: number;
}

/**
 * Interface representing a group of templates for a specific meeting type
 */
export interface MeetingTemplateGroup {
  /** Meeting type for this group */
  meetingType: MeetingType;
  /** Array of templates for this meeting type */
  templates: MeetingTemplate[];
}

/**
 * Dropdown option for the "import registrants from a meeting" picker (LFXV2-2607).
 * `label` is the display string (title + date); `title` is kept separately so
 * import summaries can name the meeting cleanly.
 */
export interface MeetingSelectOption {
  /** Meeting id passed to the registrants fetch */
  value: string;
  /** Display label, e.g. "Q3 Roadmap — Jul 3, 2026" */
  label: string;
  /** Bare meeting title, for summary copy */
  title: string;
}

/**
 * Result of pulling invite-ready emails off a meeting's registrant list.
 * `emails` is de-duplicated (case-insensitive, first-seen casing preserved);
 * `skippedNoEmail` counts registrants that carried no usable email.
 */
export interface RegistrantEmailExtraction {
  /** Unique, trimmed registrant emails ready to feed the invite flow */
  emails: string[];
  /** Count of registrants skipped because they had no email */
  skippedNoEmail: number;
}

/** Whether a guest's attendance is required or optional */
export type MeetingGuestAttendance = 'required' | 'optional';

/**
 * Meeting registrant information from microproxy service
 * @description Individual registrant/guest for a meeting
 */
export interface MeetingRegistrant {
  /** Unique identifier for the registrant (auto-generated) */
  uid: string;
  /** Meeting UUID this registrant belongs to */
  meeting_id: string;
  /** Registrant's email address */
  email: string;
  /** Registrant's first name */
  first_name: string;
  /** Registrant's last name */
  last_name: string;
  /** Whether this registrant has host access */
  host: boolean;
  /** `optional` for an optional guest; absent means required */
  attendance?: MeetingGuestAttendance;
  /** Registrant's job title */
  job_title: string | null;
  /** Registrant's organization name */
  org_name: string | null;
  /** Specific occurrence ID to invite to */
  occurrence_id: string | null;
  /** LF membership status (read-only) */
  org_is_member: boolean;
  /** Project membership status (read-only) */
  org_is_project_member: boolean;
  /** Registrant's avatar URL */
  avatar_url: string | null;
  /** Registrant's LFID username */
  username: string | null;
  /**
   * The LF user the registrant is linked to, as the index stores it. Upstream treats it as immutable, so an
   * update has to send it back as it is; leaving it out reads as a change and fails with "user_id cannot be changed".
   */
  user_id?: string | null;
  /** Registrant's LinkedIn profile URL */
  linkedin_profile: string | null;
  /** Creation timestamp */
  created_at: string;
  /** Last update timestamp */
  updated_at: string;

  // Fields NOT in API - likely response-only
  /** Registrant's type */
  type: 'direct' | 'committee';
  /**
   * Committee this registrant was added from (present when `type` is `committee`).
   * Upstream returns the v1 committee SFID; the BFF normalizes it back to the **v2** UID on enriched
   * reads (`include_committee=true`, and every `/my` registrant response except `preview=true`, which
   * skips enrichment and always returns the raw SFID) so the field means the same thing in both
   * directions. Treat the normalization as best-effort rather than guaranteed — an
   * enriched response still returns the raw SFID when the meeting has no committees, when the whole
   * v1↔v2 mapping comes back empty, when this particular SFID has no v2 counterpart, or when
   * enrichment throws (the BFF logs a warning and serves the unenriched rows with a 200 rather than
   * failing the listing). Code that matches this field against a v2 committee UID should degrade
   * gracefully on a miss rather than assume one can't happen.
   */
  committee_uid?: string | null;
  /** Committee name (resolved from committee_uid) - response only */
  committee_name?: string | null;
  /** Committee role (e.g., "Member", "Chair", "Co-chair") - response only */
  committee_role?: string | null;
  /** Committee category (e.g., "Technical", "Board", "Marketing") - response only */
  committee_category?: string | null;
  /** Committee member voting status - response only */
  committee_voting_status?: string | null;
  /** Committee member appointed by - response only */
  committee_appointed_by?: string | null;
  /** Registrant's invite accepted status */
  invite_accepted: boolean | null;
  /** Registrant's attended status */
  attended: boolean | null;
  /** Registrant's RSVP (only included when include_rsvp=true) */
  rsvp?: MeetingRsvp | null;
  /** The registrant's latest answer for the requested date that a schedule change has since made stale; set only when `rsvp` is null. */
  previous_rsvp?: MeetingRsvp | null;
}

/**
 * UI surface a viewer removed themselves from a meeting on.
 * Derived from the {@link MEETING_REMOVAL_SOURCES} constant so the union stays in sync with it.
 */
export type MeetingRemovalSource = (typeof MEETING_REMOVAL_SOURCES)[number];

/** Server-resolved outcomes of removing the authenticated user's meeting registrations. */
export interface MeetingRegistrationRemovalResult {
  /** Registrant IDs whose upstream deletes succeeded. */
  removed_registrant_ids: string[];
  /** Registrant IDs whose upstream deletes failed and remain invited. */
  remaining_registrant_ids: string[];
  /** Raw RSVP history for server-confirmed remaining IDs after partial removal. Omitted when unavailable; [] means no history. */
  remaining_rsvps?: MeetingRsvp[];
}

/**
 * Outcome of adding the signed-in user to a meeting's guests from a meeting card.
 * @description `added` when the invite was saved, with the registrant the API returned; `already-listed` when the
 * confirmed roster already has the user, so nothing was posted; `unavailable` when the user could not be resolved as a
 * guest: their profile has no email or no first and last name, or the meeting-invite email lookup failed or timed out.
 */
export interface MeetingSelfInviteResult {
  status: 'added' | 'already-listed' | 'unavailable';
  /** The saved registrant, present only for `added`. */
  registrant?: MeetingRegistrant;
  /** Matching roster rows for `already-listed`, used to reconcile an external re-invitation without replacing the count baseline. */
  registrants?: MeetingRegistrant[];
}

/** A confirmed organizer-side self-row delete, reconciled against the drawer's complete roster. */
export interface MeetingSelfRegistrationRemovalEvent {
  meeting_id: string;
  /** IDs successfully deleted through the organizer's guest drawer. */
  removed_registrant_ids: string[];
  /** Other matching registrations in the complete roster; these were not necessarily deletion attempts. */
  remaining_registrant_ids: string[];
}

/** Guest changes the drawer saved while it had no loaded list to share, for the card to apply to its own (#7903). */
export interface MeetingUnlistedGuestChanges {
  added: MeetingRegistrant[];
  removed_registrant_ids: string[];
}

/**
 * Registrants matched by the signed-in user's other verified emails.
 */
export interface MeetingRegistrantsByVerifiedEmails {
  /** Matches ordered by email priority (meeting-invite preference first). */
  registrants: MeetingRegistrant[];
  /** True when nothing matched and an email source was unavailable. */
  lookupFailed: boolean;
}

/**
 * What a public self-registration (`POST /public/api/meetings/register`) actually returns.
 * @description Narrower than `MeetingRegistrant`. The route is mounted on the optional-auth `/public/api`
 * surface, but the handler itself requires a session and a bearer token, so the caller is an authenticated
 * self-registrant — anonymous registration is not supported here. What the narrowing withholds is therefore
 * roster context rather than access: the reply is an allowlist of the registrant's own record
 * (`PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS`) rather than the whole upstream row, which also carries committee
 * attribution, attendance and the admins who last touched it. Every key is optional because the response omits
 * a key upstream did not return rather than stating it as `undefined` — "the write response didn't say" and
 * "upstream stored nothing" are different answers, and only omission preserves the distinction.
 */
export type PublicMeetingRegistrationResponse = Partial<Pick<MeetingRegistrant, (typeof PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS)[number]>>;

/** Which dates a guest added from a recurring meeting's guest list is invited to */
export type GuestInviteScope = 'all' | 'occurrence';

/**
 * Request payload for creating a meeting registrant
 * @description Data required to add a new registrant to a meeting
 */
export interface CreateMeetingRegistrantRequest {
  /*
   * Every optional field is typed without `| null`: upstream declares them all as non-nullable
   * optional `string`s in `CreateItxRegistrantRequestBody`. Keeping `null` out of the type is what
   * makes omission enforceable at compile time rather than a convention each caller has to remember. A
   * create has nothing to clear, so omission loses no meaning — unlike
   * `UpdateMeetingRegistrantRequest`, where `null` is how an update erases a stored value.
   *
   * `MeetingService.toUpstreamRegistrantBody` does drop a nullish `org_name`, `avatar_url` or
   * `occurrence_id` on the way out — but it exists to serve the rename, not to launder this type, and
   * it doesn't cover `job_title`, `username` or `committee_uid`. (The public self-registration path
   * narrows harder still, but only because it's a trust boundary; nothing else shares that treatment.)
   * Treat the type as the guard.
   *
   * Note that three of these names differ from the wire: the BFF renames `org_name` → `org`,
   * `avatar_url` → `profile_picture` and `occurrence_id` → `occurrence` before proxying, so this
   * interface follows the app's read model (the v1 query-service index) rather than the ITX body.
   */
  /** UUID of the meeting */
  meeting_id: string;
  /** User's email address */
  email: string;
  /** User's first name */
  first_name: string;
  /** User's last name */
  last_name: string;
  /** Whether user should have host access */
  host?: boolean;
  /** `optional` for an optional guest; omitted means required */
  attendance?: MeetingGuestAttendance;
  /** User's job title */
  job_title?: string;
  /** User's organization */
  org_name?: string;
  /** Specific occurrence ID to invite to (blank = all occurrences) */
  occurrence_id?: string;
  /** User's avatar URL */
  avatar_url?: string;
  /** User's LFID */
  username?: string;
  /**
   * Committee this registrant was added from, as a **v2** committee UID.
   * Upstream stores a v1 committee SFID and derives `type: 'committee'` from it, so the BFF
   * resolves v2 → v1 before proxying. Omit for a directly-added guest, as for every other optional
   * field on this body.
   */
  committee_uid?: string;
}

/**
 * Request payload for updating a meeting registrant
 * @description Data required for PUT request to update an existing registrant
 */
export interface UpdateMeetingRegistrantRequest {
  /*
   * The PUT reuses `CreateItxRegistrantRequestBody`, so the BFF renames `org_name`, `avatar_url` and
   * `occurrence_id` on the way out (see `MeetingService.toUpstreamRegistrantBody`).
   *
   * Three known gaps, all pre-dating that rename:
   *
   * - `null` does not erase. Every field upstream declares is declared non-nullable, and
   *   `MeetingService.getChangedFields` nulls `job_title` and the three renamed fields whenever they are
   *   blank, so the BFF omits a `null` rather than sending one — for `job_title` under its own name, for
   *   the renamed fields by skipping the rename. `username` is never nulled: it goes back as stored or is left out. Clearing a stored organization or job title
   *   therefore doesn't take effect. Fixing it needs upstream to say how these fields are erased —
   *   don't guess between `null` and `''`; `occurrence` already gives blank its own meaning
   *   ("blank = all occurrences").
   * - `linkedin_profile` is not declared upstream at all, under this or any other name, so Goa discards
   *   it. The registrant form still validates it and still reports success. Tracked separately.
   * - There is no `committee_uid`, deliberately, and the omission is not symmetric with
   *   {@link CreateMeetingRegistrantRequest}. Attribution is settled when a registrant is added and
   *   an update cannot move one between groups: `MeetingController.stripCommitteeUid` removes the key
   *   before forwarding, and `updateMeetingRegistrants` resolves no v2 → v1 UID, so a client that
   *   sent one anyway would at best have it dropped and at worst store a v2 UID upstream. The
   *   consequence is that a group downgrade is one-way — a guest whose `committee_uid` was lost on
   *   the way in cannot be re-attributed by re-saving, only by removing and re-adding them, which is
   *   why `getMeetingCommitteeUids` fails the whole batch rather than letting one through as
   *   `direct`.
   */
  /** UUID of the meeting (required) */
  meeting_id: string;
  /** User's email address (required) */
  email: string;
  /** User's first name (required) */
  first_name: string;
  /** User's last name (required) */
  last_name: string;
  /** Whether user should have host access */
  host?: boolean;
  /** `optional` for an optional guest; omitted on update keeps the stored value */
  attendance?: MeetingGuestAttendance;
  /** User's job title */
  job_title?: string | null;
  /** User's organization */
  org_name?: string | null;
  /** Specific occurrence ID to invite to */
  occurrence_id?: string | null;
  /** User's avatar URL */
  avatar_url?: string | null;
  /** User's LFID */
  username?: string | null;
  /** The LF user the registrant is linked to; sent back unchanged, because upstream rejects an update that changes it. */
  user_id?: string;
  /** User's LinkedIn profile URL */
  linkedin_profile?: string | null;
}

/**
 * State types for tracking registrant changes
 */
export type RegistrantState = 'existing' | 'new' | 'modified' | 'deleted';

/**
 * Enhanced meeting registrant with state tracking
 * @description Extends MeetingRegistrant with metadata for local state management
 */
export interface MeetingRegistrantWithState extends MeetingRegistrant {
  /** Current state of this registrant */
  state: RegistrantState;
  /** Original data from API (for existing registrants) */
  originalData?: MeetingRegistrant;
  /** Temporary ID for new registrants (starts with 'temp_') */
  tempId?: string;
  /** RSVP response status for this registrant */
  rsvpStatus?: RsvpResponse;
  /** Added through "Add myself"; the only guest whose LFID and avatar go on the create body */
  selfAdded?: boolean;
  /** Set by the composer when the organizer explicitly toggles Meeting Host, so a duplicate-mode guest-load retry can tell a real edit from an untouched default even when the edited value equals the default */
  hostEdited?: boolean;
  /** Set by the composer when the organizer explicitly changes attendance, so a duplicate-mode guest-load retry can tell a real edit from an untouched default even when the edited value equals the default */
  attendanceEdited?: boolean;
}

/**
 * The signed-in user as a meeting guest, for the guest editors' "Add myself" action
 * @description Built by `buildMeetingSelfGuest` from the session claims, the combined profile, the
 * meeting-invite email preference and the current employer. `email` is the address the invite goes
 * to; `matchEmails` holds the addresses those lookups returned, which `isMeetingSelfGuestListed`
 * checks together with `username` to hide the action once the user is on the list.
 */
export interface MeetingSelfGuest {
  /** Invite address: the meeting-invite preference, else the profile's primary email, else the session email */
  email: string;
  /** First name, or `''` when no source has one */
  first_name: string;
  /** Last name, or `''` when no source has one */
  last_name: string;
  /** Job title from the profile metadata */
  job_title: string | null;
  /** Current employer, else the profile's organization */
  org_name: string | null;
  /** LFID */
  username: string | null;
  /** Avatar URL */
  avatar_url: string | null;
  /** The user's emails the lookups returned (invite, primary, session), lower-cased and de-duplicated */
  matchEmails: string[];
}

/**
 * A guest list row, with every derived string precomputed
 * @description The composer's guest list is projected into these once per `guests()` change rather
 * than recomputed per binding: the frontend checklist bars method calls in render-time expressions,
 * and the display name alone was read three times per row (label, tooltip, remove button's
 * accessible name). `trackId` is the identity the `@for` tracks on — a saved guest has a `uid`, one
 * added in this session only has a `tempId`.
 */
export interface ComposerGuestRow {
  /** The registrant this row renders, for the handlers and the fields read directly. */
  guest: MeetingRegistrantWithState;
  /** `uid` when saved, `tempId` while pending, and the row's position when a guest carries neither. */
  trackId: string;
  /** Avatar initials, from the name when known and the email otherwise. */
  initials: string;
  /** `first last` with empty parts dropped; `''` for a hydrated registrant that has neither name. */
  displayName: string;
  /** `email · org`, collapsing to just the email when the org is unknown. */
  secondaryLine: string;
  /**
   * The remove button's accessible name: the display name, the email when there is no name, and
   * the literal `guest` when a registrant arrives carrying neither.
   */
  removeLabel: string;
  /** The host toggle's accessible name, built from the same name as `removeLabel` and flipping with the guest's host flag. */
  hostLabel: string;
  /** The host toggle's tooltip: `Make host`, or `Remove host` when the guest already is one. */
  hostTooltip: string;
  /**
   * Single-occurrence edit only: which occurrences the guest is invited to — `All occurrences` or
   * `This occurrence`. `null` everywhere else, where every guest shares the same scope.
   */
  scopeLabel: string | null;
  /**
   * Whether the row offers a remove button. While editing one occurrence, only guests invited to it alone
   * can be removed: upstream cannot exclude a series guest from a single occurrence, so those are read-only.
   */
  removable: boolean;
}

/** A guest row in the redesigned composer: the shared row plus the `You` badge and the line after the email. */
export interface ComposerRedesignGuestRow extends ComposerGuestRow {
  /** Whether the guest is the signed-in user. */
  isSelf: boolean;
  /** `{email} · {meta}`: how the guest got here (group, series) or who they are, with empty parts dropped. */
  subline: string;
  /** Whether the row offers to resend the guest's invite: an edit, with the guest saved upstream. */
  canResend: boolean;
  /** Whether a resend for this guest is in flight. */
  resending: boolean;
}

/** An address read from a pasted guest list, with the display name from a `Name <email>` entry ('' when there was none). */
export interface NamedEmailAddress {
  name: string;
  email: string;
}

/** What a chip in the composer's guests input stands for: a directory person, an address not in the directory, or text that isn't an address. */
export type ComposerGuestChipKind = 'person' | 'email' | 'invalid';

/** A chip in the composer's guests input, carrying what the guest list needs once it is added. */
export interface ComposerGuestChip {
  kind: ComposerGuestChipKind;
  /** The address as typed or found; the chip's identity, compared without case. */
  email: string;
  first_name: string;
  last_name: string;
  job_title: string | null;
  org_name: string | null;
  username: string | null;
  /** The person's name for a `person` chip, the address otherwise. */
  label: string;
  initials: string;
}

/** A directory person in the guests input's dropdown. */
export interface ComposerGuestOption {
  email: string;
  name: string;
  /** `email · company`, without the company when it is unknown. */
  subline: string;
  initials: string;
  /** Already on the meeting: shown ticked and can't be picked. */
  invited: boolean;
  /** In the field as a chip. */
  selected: boolean;
  /** Linked to an LF account: has a username. */
  lfAccount: boolean;
  chip: ComposerGuestChip;
}

/** A group in the redesigned composer's picker or its selected list. */
export interface ComposerGroupRow {
  uid: string;
  name: string;
  /** `{category} · {n} members`, with unknown parts dropped. */
  meta: string;
  /** Whether the voting-status filter applies to this group. */
  voting: boolean;
  /** Font Awesome class for the group's category. */
  icon: string;
  /** Emails of the group's members no longer on the guest list; set only when some are missing. */
  missing?: string[];
}

/** A selected group's members against the guest list. */
export interface ComposerGroupRoster {
  total: number;
  /** Emails of members who are not invited. */
  missing: string[];
}

/** Where a composer menu opens from its trigger, and how tall it may grow there. */
export interface ComposerMenuPlacement {
  /** Whether it opens above the trigger. */
  up: boolean;
  /** Height cap in px, so it stays inside the visible part of the step. */
  maxHeight: number;
}

/** The vertical extent of an element on screen, in px. */
export interface ComposerMenuSpan {
  top: number;
  bottom: number;
}

/** The icon chip on a redesigned composer access tile (visibility or join restriction). */
export interface ComposerAccessIcon {
  /** Icon at rest. */
  icon: string;
  /** Icon once the tile is chosen. */
  checkedIcon: string;
  /** Chip fill once the tile is chosen. */
  tone: UiChoiceboxIconTone;
}

/**
 * Guest removals since the last add or dismiss, kept so they can be undone together
 * @description Removal has no confirm step, so this is the way back from misclicks. Undo puts back the
 * list as it was before the first removal, so it is only offered while nothing but these removals has
 * changed it: `signature` is the list right after the latest one, and `committeeKey` the selected groups.
 */
export interface ComposerGuestRemovalBatch {
  /** The guest list, and the suppressed group emails, before the first removal. */
  before: MeetingRegistrantWithState[];
  suppressedBefore: Set<string>;
  /** Row identities and states, in order, right after the latest removal. */
  signature: string;
  /** The selected group uids and voting filters at the first removal. */
  committeeKey: string;
  /** Names read back in the notice, oldest first. */
  labels: string[];
  /** Track id of the first removed guest, which gets focus back after Undo; `null` for a keyless row. */
  focusTrackId: string | null;
}

/**
 * A resource-link row, with the strings the list renders already read off the control
 * @description Links live in an `important_links` FormArray of FormGroups, and the row template read
 * four values off each control on every change-detection pass. Projecting the array into these once
 * per change keeps the lookups in the component, where the dependency can be named.
 */
export interface ComposerLinkRow {
  /** The row identity the `@for` tracks on — a UUID assigned when the link is added or hydrated. */
  id: string;
  /** The link's display title, as the organizer typed it. */
  title: string;
  /** The destination, rendered under the title and repeated as that line's tooltip. */
  url: string;
}

/**
 * Batch update request for meeting registrants
 * @description Request payload for updating multiple registrants at once
 */
export interface BatchUpdateMeetingRegistrantsRequest {
  /** Array of registrants to update with their UIDs and change data */
  registrants: { uid: string; changes: UpdateMeetingRegistrantRequest }[];
}

/**
 * Batch delete request for meeting registrants
 * @description Request payload for deleting multiple registrants at once
 */
export interface BatchDeleteMeetingRegistrantsRequest {
  /** Array of registrant UIDs to delete */
  registrantUids: string[];
}

/**
 * Pending changes summary for registrants
 */
export interface RegistrantPendingChanges {
  /** Registrants to be created via API */
  toAdd: CreateMeetingRegistrantRequest[];
  /** Registrants to be updated via API */
  toUpdate: { uid: string; changes: UpdateMeetingRegistrantRequest }[];
  /** Registrant UIDs to be deleted via API */
  toDelete: string[];
}

/**
 * Individual operation result for batch operations
 */
export interface RegistrantOperationResult<T = unknown> {
  /** Success indicator */
  success: boolean;
  /** Result data if successful */
  data?: T;
  /** Error information if failed */
  error?: {
    message: string;
    code?: string;
    details?: unknown;
  };
  /** Original input data for context */
  input?: unknown;
}

/**
 * Batch operation response for registrant operations
 */
export interface BatchRegistrantOperationResponse<T = unknown> {
  /** Array of successful results */
  successes: T[];
  /** Array of failed operations with error details */
  failures: Array<{
    input: unknown;
    error: {
      message: string;
      code?: string;
      details?: unknown;
    };
  }>;
  /** Summary counts */
  summary: {
    total: number;
    successful: number;
    failed: number;
  };
  /**
   * Guests added successfully but without the link to the group they were picked from.
   * @description Present only on a registrant create that had such guests. The meeting's committee link could not be
   * made (the group is not attached to the meeting, or has no v1 counterpart upstream), so each guest was added as a
   * direct guest. The organizer needs to be told, because re-saving the meeting does not restore the link (PCC-1745).
   */
  without_group?: GuestWithoutGroup[];
}

/**
 * A guest added to a meeting without the group link they were picked with
 */
export interface GuestWithoutGroup {
  /** Email of the guest as sent in the request */
  email: string;
  /** v2 UID of the group the guest was picked from */
  committee_uid: string;
  /** Name of the group, when the meeting carries it */
  committee_name?: string;
}

/**
 * A guest the BFF stripped the group link from before the create, with the position and the reason.
 * @description Server-side working shape behind `GuestWithoutGroup`; `index` lines it up with the batch results.
 */
export interface RegistrantWithoutGroup extends GuestWithoutGroup {
  /** Position of the guest in the registrants sent upstream */
  index: number;
  /** `no_v1_mapping`: the group is on the meeting but has no v1 counterpart. `not_in_meeting`: the UID is not one of the meeting's groups. */
  reason: 'no_v1_mapping' | 'not_in_meeting';
}

/**
 * Response for meeting join URL endpoint
 * @description Contains the join URL for a specific meeting
 */
export interface MeetingJoinURL {
  /** Meeting join URL */
  link: string;
}

/**
 * Extended recurrence pattern for UI form handling
 * @description Extends MeetingRecurrence with UI-specific fields for custom pattern configuration
 */
export interface CustomRecurrencePattern extends MeetingRecurrence {
  /** UI helper: Type of recurrence pattern for form display */
  patternType?: 'daily' | 'weekly' | 'monthly';
  /** UI helper: Selected days for weekly patterns (0=Sunday, 1=Monday, etc.) - converted to/from weekly_days */
  weeklyDaysArray?: number[];
  /** UI helper: Monthly recurrence type for form display */
  monthlyType?: 'dayOfMonth' | 'dayOfWeek';
  /** UI helper: When the recurrence should end for form display */
  endType?: 'never' | 'date' | 'occurrences';
}

/**
 * Recurrence summary for display purposes
 * @description Human-readable description of the recurrence pattern
 */
export interface RecurrenceSummary {
  /** Main description (e.g., "Every 2 weeks on Monday, Wednesday") */
  description: string;
  /** End description (e.g., "Until December 31, 2024" or "For 10 occurrences") */
  endDescription: string;
  /** Full summary combining both */
  fullSummary: string;
}

/**
 * Meeting session information
 * @description Individual session within a meeting (typically for past meetings)
 */
export interface MeetingSession {
  /** Session unique identifier */
  uid: string;
  /** Session start time */
  start_time: string;
  /** Session end time */
  end_time: string;
}

/**
 * Past meeting interface
 * @description Extended meeting interface with additional fields specific to past meetings
 */
export interface PastMeeting extends Meeting {
  /** Scheduled start time for past meetings */
  scheduled_start_time: string;
  /** Scheduled end time for past meetings */
  scheduled_end_time: string;
  /** Original meeting UID (different from uid which is the past meeting occurrence UID) */
  meeting_id: string;
  /** The specific occurrence ID for recurring meetings */
  occurrence_id: string;
  /** Composite meeting and occurrence ID (e.g., "99152950841-1630560600000"); used as the canonical id downstream */
  meeting_and_occurrence_id?: string;
  /** Attendance tally; organizers only, with `include=attendance`. */
  attendance_summary?: PastMeetingAttendanceSummary;
  /** Platform-specific meeting ID (e.g., Zoom meeting ID) */
  platform_meeting_id: string;
  /** Array of session objects with start/end times */
  sessions: MeetingSession[];
  /** Whether the requesting user attended this meeting — populated by /api/user/past-meetings and /api/past-meetings when a signed-in user is present */
  user_attended?: boolean;
  /** Whether a recording with a share URL is viewable by the user — /api/user/past-meetings?include=artifacts only; undefined when the lookup failed */
  has_recording?: boolean;
  /** Share URL of the largest recording session when `has_recording` is true — /api/user/past-meetings?include=artifacts only */
  recording_share_url?: string;
  /** Whether a transcript the viewer can read and open exists — `include=artifacts` past-meeting reads only; false when the lookup failed */
  has_transcript?: boolean;
  /** Whether an AI summary with content is visible to the viewer (organizers include awaiting approval) — /api/user/past-meetings?include=artifacts only; undefined when the lookup failed */
  has_ai_summary?: boolean;
  /** Whether that summary still awaits the viewing organizer's approval — /api/user/past-meetings?include=artifacts only, set with `has_ai_summary` */
  ai_summary_awaiting_approval?: boolean;
  /** Uid of the summary those flags describe — /api/user/past-meetings?include=artifacts only, set with `has_ai_summary` */
  ai_summary_uid?: string;
  /** Whether the organizer deleted the recording — /api/user/past-meetings?include=artifacts only */
  recording_deleted?: boolean;
  /** Whether the organizer deleted the AI summary — /api/user/past-meetings?include=artifacts only */
  ai_summary_deleted?: boolean;
}

/** Angular router target for navigating to a specific meeting occurrence. */
export interface MeetingOccurrenceRoute {
  path: string[];
  queryParams?: Record<string, string>;
}

/** Options when building a meeting occurrence route. */
export interface BuildMeetingOccurrenceRouteOptions {
  password?: string;
  /** Canonical past-meeting composite id (`meeting_and_occurrence_id`); skips `{id}-{timestamp}` suffixing. */
  pastMeetingResourceId?: string;
}

/**
 * Minimal projection of a v1_past_meeting record for occurrence navigation
 * @description Timestamps only — safe to expose on the public occurrences endpoint
 */
export interface PastOccurrenceSummary {
  /** Composite meeting and occurrence ID (e.g., "99152950841-1630560600000") */
  meeting_and_occurrence_id: string;
  /** Scheduled start time of the past occurrence */
  scheduled_start_time: string;
  /** Scheduled end time of the past occurrence */
  scheduled_end_time?: string;
}

/**
 * Minimal projection of a live occurrence for the public occurrences endpoint
 * @description Timestamps and status only — titles, descriptions, and counts are
 * deliberately excluded from the public payload
 */
export type MeetingOccurrenceSummary = Pick<MeetingOccurrence, 'occurrence_id' | 'start_time' | 'duration' | 'status'>;

/**
 * Series timeline for the public meeting occurrences endpoint
 * @description Past occurrences from v1_past_meeting records plus a minimal
 * projection of the live series' current/future occurrences
 */
export interface PublicMeetingOccurrencesResponse {
  /** Past occurrences, ascending by scheduled start time */
  past: PastOccurrenceSummary[];
  /** Current/future occurrences (minimal projection); empty when the series no longer exists */
  future: MeetingOccurrenceSummary[];
  /** Cancelled occurrence IDs from the live series (10-digit Unix-second keys) */
  cancelled_occurrences?: string[];
}

/**
 * Occurrence navigation entry on the meeting join page
 * @description A live/future occurrence, or a past occurrence when the
 * composite meeting_and_occurrence_id is present
 */
export interface OccurrenceNavItem extends MeetingOccurrence {
  /** Composite past-meeting ID — present only for past occurrences; links directly to /meetings/{id} */
  meeting_and_occurrence_id?: string;
}

/**
 * Past meeting participant information
 * @description Individual participant who was invited/attended a past meeting
 */
export interface PastMeetingParticipant {
  /** Unique identifier for the participant */
  uid: string;
  /** Original meeting UUID this participant belongs to */
  meeting_id: string;
  /** Composite meeting and occurrence ID (e.g., "99152950841-1630560600000") */
  meeting_and_occurrence_id: string;
  /** Past meeting UUID for the specific occurrence */
  past_meeting_id: string;
  /** Participant's email address */
  email: string;
  /** Participant's first name */
  first_name: string;
  /** Participant's last name */
  last_name: string;
  /** Whether participant has host access */
  host: boolean;
  /** Participant's job title */
  job_title?: string;
  /** Participant's organization name */
  org_name?: string;
  /** Whether participant actually attended the meeting */
  is_attended: boolean;
  /** Whether participant was invited to the meeting */
  is_invited: boolean;
  /** Whether the attendee record has been verified (attendee only) */
  is_verified?: boolean;
  /** Whether the attendee could not be matched to any known user (attendee only) */
  is_unknown?: boolean;
  /** Whether the attendee record was last updated via AI reconciliation (attendee only) */
  is_ai_reconciled?: boolean;
  /** Whether the attendee was automatically matched to an invitee by name (attendee only) */
  is_auto_matched?: boolean;
  /** Zoom display name of the attendee (attendee only) */
  zoom_user_name?: string;
  /** Full name of the invitee the attendee was matched to (attendee only) */
  mapped_invitee_name?: string;
  /** LF membership status */
  org_is_member: boolean;
  /** Project membership status */
  org_is_project_member: boolean;
  /** Participant's avatar URL */
  avatar_url?: string;
  /** Participant's username */
  username?: string;
  /** Creation timestamp */
  created_at: string;
  /** Last update timestamp */
  updated_at: string;
}

/**
 * Past meeting participant enriched with committee membership data from meeting registrants
 */
export interface EnrichedPastMeetingParticipant extends PastMeetingParticipant {
  /**
   * All committee UIDs this participant belongs to (from committee member data) — used to
   * match the group filter. An array because a participant can sit on multiple committees;
   * the singular `committee_*` display fields below reflect the first/primary committee.
   */
  committee_uids?: string[] | null;
  /** Committee name (from committee member data) */
  committee_name?: string | null;
  /** Role within the committee (from committee member data) */
  committee_role?: string | null;
  /** Voting status within the committee (from committee member data) */
  committee_voting_status?: string | null;
  /** Committee category (from committee member data) */
  committee_category?: string | null;
}

/**
 * Request payload sent to the ITX past-meeting participant create endpoint
 * @description POST /itx/past_meetings/{past_meeting_id}/participants — creates an invitee
 *   record (when `is_invited` is true), an attendee record (when `is_attended` is true), or both
 */
export interface ITXCreatePastMeetingParticipantRequest {
  /** Email address */
  email?: string;
  /** First name */
  first_name?: string;
  /** Last name */
  last_name?: string;
  /** LF SSO username */
  username?: string;
  /** LF user ID (Salesforce ID) */
  lf_user_id?: string;
  /** Organization name */
  org_name?: string;
  /** Job title */
  job_title?: string;
  /** Whether org has LF membership */
  org_is_member?: boolean;
  /** Whether org has project membership */
  org_is_project_member?: boolean;
  /** Associated committee UUID */
  committee_id?: string;
  /** Role within committee */
  committee_role?: string;
  /** Voting status in committee */
  committee_voting_status?: string;
  /** URL to profile picture */
  avatar_url?: string;
  /** Whether the participant was invited/registered — creates an invitee record if true */
  is_invited?: boolean;
  /** Whether the participant attended — creates an attendee record if true */
  is_attended?: boolean;
  /** Whether the attendee has been verified (attendee only) */
  is_verified?: boolean;
  /** Whether the attendee is marked as unknown (attendee only) */
  is_unknown?: boolean;
  /** Whether the attendee record was created via AI reconciliation (attendee only) */
  is_ai_reconciled?: boolean;
  /** Whether the attendee name was auto-matched to a registrant's email (attendee only) */
  is_auto_matched?: boolean;
  /** Zoom display name of the attendee (attendee only) */
  zoom_user_name?: string;
  /** Full name of the invitee the attendee was matched to (attendee only) */
  mapped_invitee_name?: string;
  /** Array of session objects with join/leave times (attendee only) */
  sessions?: ITXParticipantSession[];
}

/**
 * Request payload sent to the ITX past-meeting participant update endpoint
 * @description PUT /itx/past_meetings/{past_meeting_id}/participants/{participant_id} — updates
 *   invitee and/or attendee records as needed; setting `is_invited`/`is_attended` to false
 *   deletes the corresponding record
 */
export interface ITXUpdatePastMeetingParticipantRequest {
  /** Optional invitee ID to use directly (avoids ID mapping lookup) */
  invitee_id?: string;
  /** Optional attendee ID to use directly (avoids ID mapping lookup) */
  attendee_id?: string;
  /** Whether the participant is invited (if false, the invitee record is deleted) */
  is_invited?: boolean;
  /** Whether the participant attended (if false, the attendee record is deleted) */
  is_attended?: boolean;
  /** Email address (used when creating a missing invitee/attendee record) */
  email?: string;
  /** LF SSO username (used when creating a missing invitee/attendee record) */
  username?: string;
  /** LF user ID (used when creating a missing invitee/attendee record) */
  lf_user_id?: string;
  /** First name (required for invitee updates) */
  first_name?: string;
  /** Last name (required for invitee updates) */
  last_name?: string;
  /** Organization name */
  org_name?: string;
  /** Job title */
  job_title?: string;
  /** Role within committee */
  committee_role?: string;
  /** Voting status in committee */
  committee_voting_status?: string;
  /** Whether the attendee has been verified (attendee only) */
  is_verified?: boolean;
  /** Whether the attendee is marked as unknown (attendee only) */
  is_unknown?: boolean;
  /** Whether the attendee record was updated via AI reconciliation (attendee only) */
  is_ai_reconciled?: boolean;
  /** Whether the attendee name was auto-matched to a registrant's email (attendee only) */
  is_auto_matched?: boolean;
  /** Zoom display name of the attendee (attendee only) */
  zoom_user_name?: string;
  /** Full name of the invitee the attendee was matched to (attendee only) */
  mapped_invitee_name?: string;
}

/**
 * A single Zoom join/leave interval for an attendee, as returned by the ITX past-meeting
 * participant write endpoints
 */
export interface ITXParticipantSession {
  /** Zoom participant UUID */
  participant_uuid?: string;
  /** Session join timestamp (RFC3339) */
  join_time?: string;
  /** Session leave timestamp (RFC3339) */
  leave_time?: string;
  /** Reason for leaving */
  leave_reason?: string;
}

/**
 * Response shape from the ITX past-meeting participant create/update endpoints
 * @description Unified invitee/attendee view returned by the write endpoints — distinct from
 *   {@link PastMeetingParticipant} (the read-model projection indexed by the query service),
 *   most notably using `id` rather than `uid` as the primary identifier
 */
export interface ITXPastMeetingParticipantResult {
  /** Participant identifier (invitee_id or attendee_id or both) */
  id: string;
  /** Invitee record UUID (if is_invited is true) */
  invitee_id?: string;
  /** Attendee record UUID (if is_attended is true) */
  attendee_id?: string;
  /** Past meeting ID (meeting_id-occurrence_id) */
  past_meeting_id: string;
  /** Meeting ID */
  meeting_id: string;
  /** Primary email address */
  email?: string;
  /** First name */
  first_name?: string;
  /** Last name */
  last_name?: string;
  /** LF SSO username */
  username?: string;
  /** LF user ID (Salesforce ID) */
  lf_user_id?: string;
  /** Organization name */
  org_name?: string;
  /** Job title */
  job_title?: string;
  /** Whether org has LF membership */
  org_is_member?: boolean;
  /** Whether org has project membership */
  org_is_project_member?: boolean;
  /** URL to profile picture */
  avatar_url?: string;
  /** Committee UID (if the participant is a committee member) */
  committee_id?: string;
  /** Committee role (e.g. "Member", "Chair") */
  committee_role?: string;
  /** Whether the participant is a committee member */
  is_committee_member?: boolean;
  /** Committee voting status */
  committee_voting_status?: string;
  /** Whether the participant was invited/registered to this past meeting */
  is_invited?: boolean;
  /** Whether the participant attended this past meeting */
  is_attended?: boolean;
  /** Whether the attendee has been verified (attendee only) */
  is_verified?: boolean;
  /** Whether the attendee is marked as unknown (attendee only) */
  is_unknown?: boolean;
  /** Whether the attendee record was updated via AI reconciliation (attendee only) */
  is_ai_reconciled?: boolean;
  /** Whether the attendee name was auto-matched to a registrant's email (attendee only) */
  is_auto_matched?: boolean;
  /** Zoom display name of the attendee (attendee only) */
  zoom_user_name?: string;
  /** Full name of the invitee the attendee was matched to (attendee only) */
  mapped_invitee_name?: string;
  /** Zoom join/leave sessions for this attendee (attendee only) */
  sessions?: ITXParticipantSession[];
  /** Average attendance percentage across the series (attendee only) */
  average_attendance?: number;
  /** Creation timestamp (RFC3339) */
  created_at?: string;
  /** Creator user info */
  created_by?: MeetingUserInfo;
  /** Last modified timestamp (RFC3339) */
  modified_at?: string;
  /** Last modifier user info */
  modified_by?: MeetingUserInfo;
}

/**
 * How confidently an attendance-reconciliation match was made.
 * `high` may be auto-applied; `medium`/`low`/`none` are always queued for admin review —
 * `none` must never be silently auto-tagged as unknown (see GH-1672, PCC-1452 root cause).
 */
export type AttendanceReconciliationConfidence = 'high' | 'medium' | 'low' | 'none';

/** Which layer of the candidate pool a reconciliation candidate came from. */
export type AttendanceReconciliationCandidateSource = 'invitee' | 'committee_member' | 'prior_attendee';

/**
 * A known-identity candidate an unverified attendee can be matched against. Assembled from
 * three sources (occurrence invitees, project committee members, previously-verified attendees
 * of prior occurrences in the same series) — a single-source pool was PCC's root cause for its
 * high "unknown" rate (PCC-1452): an attendee who joined without being an invitee on that exact
 * occurrence had zero candidates and was unmatchable by construction.
 */
export interface AttendanceReconciliationCandidate {
  /** Stable identifier for this candidate within one reconciliation run (not a persisted UID) */
  candidate_id: string;
  source: AttendanceReconciliationCandidateSource;
  email?: string;
  username?: string;
  lf_user_id?: string;
  first_name?: string;
  last_name?: string;
  org_name?: string;
}

/** Outcome of attempting to match one unverified attendee against the candidate pool. */
export interface AttendanceReconciliationResult {
  /** The attendee record's `id` (attendee_id) from ITXPastMeetingParticipantResult / participant uid */
  attendee_id: string;
  zoom_user_name?: string;
  confidence: AttendanceReconciliationConfidence;
  method: 'deterministic' | 'ai';
  matched_candidate?: AttendanceReconciliationCandidate;
  /** True when this match was written back via updatePastMeetingParticipant */
  auto_applied: boolean;
}

/** Response from POST /api/past-meetings/:uid/reconcile. */
export interface ReconcilePastMeetingParticipantsResponse {
  results: AttendanceReconciliationResult[];
  candidate_pool_size: number;
  auto_applied_count: number;
  needs_review_count: number;
  /**
   * True when one or more candidate-pool sources (committee members, a prior occurrence's
   * participants) failed to fetch and were silently dropped rather than included. High-confidence
   * auto-apply is disabled for a degraded pool — a missing source could hide the true match for a
   * candidate that would otherwise auto-apply incorrectly, so results are queued for review instead.
   */
  pool_degraded: boolean;
}

/** Attendance filter for the past-meeting participant list. */
export type PastParticipantAttendanceFilter = 'all' | 'attended' | 'absent';
/** Invitation filter for the past-meeting participant list. */
export type PastParticipantInvitationFilter = 'all' | 'invited' | 'uninvited';

/**
 * Filter criteria for the past-meeting participant list.
 * @description Mirrors the upcoming-registrant filters, mapped to the fields a past
 *   participant actually carries: attendance (`is_attended`), invitation (`is_invited`),
 *   and committee association (`committee_uids`, from enrichment).
 */
export interface PastParticipantFilters {
  /** Free-text query matched against name, email, and organization. */
  search?: string;
  /** Attendance filter: `all`, `attended` (is_attended), or `absent` (not attended). */
  attendance?: PastParticipantAttendanceFilter;
  /** Invitation filter: `all`, `invited` (is_invited), or `uninvited` (not invited). */
  invitation?: PastParticipantInvitationFilter;
  /** Committee UID to filter by, or `all` for no committee filter. */
  group?: string;
}

/**
 * Result of canceling a meeting occurrence
 * @description Contains the result of canceling a meeting occurrence
 */
export interface MeetingCancelOccurrenceResult {
  confirmed: boolean;
  error?: string;
}

/** Request body for canceling a single occurrence of a recurring meeting, or deleting a whole meeting */
export interface CancelMeetingOccurrenceRequest {
  /** Note included in the cancellation emails sent to guests */
  note?: string;
}

/**
 * Request body for editing a single occurrence of a recurring meeting
 * @description Carries no `recurrence`: upstream rejects one unless `all_following_occurrences` is set,
 * which would widen the change from this occurrence to every later one. `title` and `description`
 * are sent only when changed, so an untouched field keeps following the series.
 */
export interface UpdateMeetingOccurrenceRequest {
  /** New start time of the occurrence in RFC3339 format */
  start_time: string;
  /** New duration of the occurrence in minutes */
  duration: number;
  /** Title for this occurrence only (upstream `topic`) */
  title?: string;
  /** Agenda for this occurrence only (upstream `agenda`). Upstream drops an empty value, so it can't be cleared. */
  description?: string;
}

/**
 * Result of rescheduling a meeting occurrence
 * @description `start_time` is the occurrence's new start, which is also its new occurrence id
 */
export interface MeetingRescheduleOccurrenceResult {
  confirmed: boolean;
  start_time?: string;
  error?: string;
}

/**
 * Which part of a recurring meeting an edit applies to
 */
export type RecurringMeetingEditScope = 'occurrence' | 'series';

/**
 * Result of the recurring meeting edit scope dialog
 */
export interface RecurringMeetingEditScopeResult {
  proceed: boolean;
  scope: RecurringMeetingEditScope;
  /** The occurrence picked in the dialog — set whenever `scope` is `'occurrence'` and `proceed` is true. */
  occurrenceId?: string;
}

/** Which part of a recurring meeting a delete applies to. */
export type MeetingDeleteType = 'occurrence' | 'series';

/** Result of the recurring meeting delete scope dialog. */
export interface MeetingDeleteTypeResult {
  deleteType: MeetingDeleteType;
  /**
   * The occurrence picked in the dialog's picker.
   * @description Set for `'occurrence'`; omitted for `'series'`.
   */
  occurrenceId?: string;
}

/**
 * One row of the occurrence picker shared by the edit and delete scope dialogs.
 * @description `value` is the occurrence id; `label` is its start in the series' own timezone.
 */
export interface MeetingOccurrenceOption {
  label: string;
  value: string;
}

/**
 * Recording session information
 * @description Individual session within a past meeting recording
 */
export interface RecordingSession {
  /** Session start time */
  start_time: string;
  /** Shareable URL for the recording */
  share_url: string;
  /** Total size of the session in bytes */
  total_size: number;
  /** Session UUID */
  uuid: string;
}

/**
 * Recording file information
 * @description Individual recording file from a meeting session
 */
export interface RecordingFile {
  /** Unique identifier for the recording file */
  id: string;
  /** Download URL for the recording file */
  download_url: string;
  /** Play URL for the recording file */
  play_url: string;
  /** File size in bytes */
  file_size: number;
  /** File type (e.g., MP4, M4A, CHAT, TRANSCRIPT) */
  file_type: string;
  /** Recording type (e.g., shared_screen_with_speaker_view, audio_only) */
  recording_type: string;
  /** Recording start time */
  recording_start: string;
  /** Recording end time */
  recording_end: string;
  /** Recording status */
  status: string;
  /** Platform-specific meeting ID */
  platform_meeting_id: string;
}

/** A past meeting artifact an organizer can delete. */
export type PastMeetingArtifactKind = 'recording' | 'transcript' | 'summary';

/** What this session last did to a past meeting's transcript. */
export type PastMeetingTranscriptChange = 'deleted' | 'restored';

/** How a past meeting artifact is named in buttons, tooltips and confirmations. */
export interface PastMeetingArtifactCopy {
  /** Sentence-start name, e.g. "AI summary". */
  title: string;
  /** Mid-sentence name, e.g. "AI summary" or "recording". */
  noun: string;
}

/** Confirmation copy for deleting one past meeting artifact. */
export interface PastMeetingArtifactDeleteConfirmation {
  header: string;
  message: string;
  acceptLabel: string;
}

/**
 * Deletion marker on a past meeting artifact. lfx-v2-meeting-service keeps the indexed record after an
 * organizer deletes the artifact, with its links and content stripped, so the UI can say it was deleted.
 */
export interface PastMeetingArtifactTombstone {
  /** When the organizer deleted the artifact; absent while it exists. */
  deleted_at?: string;
  /** The organizer who deleted it; the index keeps only these fields, never the email or profile picture. */
  deleted_by?: PastMeetingArtifactDeletedBy;
}

/** User reference of the organizer who deleted a past meeting artifact, as lfx-v2-meeting-service indexes it. */
export interface PastMeetingArtifactDeletedBy {
  user_id?: string;
  username?: string;
  name?: string;
}

/** One past meeting artifact an organizer asked to delete. */
export interface PastMeetingArtifactDeleteRequest {
  kind: PastMeetingArtifactKind;
  /** Past meeting resource id (`meeting_and_occurrence_id` when set). */
  pastMeetingUid: string;
  /** Uid of the summary; required when `kind` is `summary`. */
  summaryUid?: string;
}

/** The artifacts an organizer can restore: Zoom has no restore for an AI summary, so only the recording and the transcript. */
export type PastMeetingArtifactRestoreKind = Exclude<PastMeetingArtifactKind, 'summary'>;

/** One deleted past meeting artifact an organizer asked to restore. */
export interface PastMeetingArtifactRestoreRequest {
  kind: PastMeetingArtifactRestoreKind;
  /** Past meeting resource id (`meeting_and_occurrence_id` when set). */
  pastMeetingUid: string;
}

/** Review status badge on a past meeting's AI summary button, e.g. "Approved" or "Pending". */
export interface PastMeetingSummaryStatusBadge {
  label: string;
  severity: BadgeSeverity;
}

/** What an artifact dialog closes with once the organizer deleted its artifact. */
export interface PastMeetingArtifactDeletedResult {
  deleted: PastMeetingArtifactKind;
}

/**
 * Past meeting recording information
 * @description Recording data for a completed past meeting
 */
export interface PastMeetingRecording extends PastMeetingArtifactTombstone {
  /** Unique identifier for the recording */
  uid: string;
  /** Past meeting UID this recording belongs to */
  past_meeting_id: string;
  /** Platform (e.g., Zoom) */
  platform: string;
  /** Platform-specific meeting ID */
  platform_meeting_id: string;
  /** Number of recording files */
  recording_count: number;
  /** Array of recording files */
  recording_files: RecordingFile[];
  /** Array of recording sessions */
  sessions: RecordingSession[];
  /** Total size of all recordings in bytes */
  total_size: number;
  /** Creation timestamp */
  created_at: string;
  /** Last update timestamp */
  updated_at: string;
}

/**
 * Past meeting transcript information
 * @description Transcript data for a completed past meeting. Transcripts are a
 * separate query-service resource (v1_past_meeting_transcript) from recordings —
 * they are NOT part of PastMeetingRecording.recording_files.
 */
export interface PastMeetingTranscript extends PastMeetingArtifactTombstone {
  /** Resource id (equals meeting_and_occurrence_id for transcripts) */
  id?: string;
  /** Original meeting UID */
  meeting_id?: string;
  /** Composite meeting + occurrence id */
  meeting_and_occurrence_id?: string;
  /** Transcript title */
  title?: string;
  /**
   * Transcript-related files, each carrying a download URL. The viewable
   * transcript is the TRANSCRIPT/CC file (resolved by getPastMeetingTranscriptUrl);
   * the array may also include non-transcript files such as a TIMELINE.
   */
  recording_files?: RecordingFile[];
  /** Recording sessions carrying the shareable URL */
  sessions?: RecordingSession[];
}

/**
 * The fetched, viewable content of a past meeting transcript.
 * @description Server-fetched body of the transcript file (WebVTT) so the UI can
 * render it inline instead of triggering a download.
 */
export interface PastMeetingTranscriptContent {
  /** Raw transcript file content (WebVTT) */
  content: string;
}

/**
 * A single parsed transcript cue.
 * @description One spoken line parsed from a WebVTT transcript.
 */
export interface TranscriptCue {
  /** Cue start time, trimmed to HH:MM:SS */
  timestamp: string;
  /** Speaker name (empty when the cue has no speaker prefix) */
  speaker: string;
  /** Spoken text */
  text: string;
}

/** A transcript cue with its speaker's photo resolved once, for the transcript dialog. */
export interface TranscriptCueRow extends TranscriptCue {
  /** Photo URL from the matching participant, or empty for initials. */
  photo: string;
}

/**
 * Summary data for a past meeting
 * @description Contains the AI-generated summary content and metadata
 */
export interface SummaryData {
  /** Summary title */
  title: string;
  /** AI-generated summary content in markdown format */
  content: string;
  /** User-edited summary content (can be empty) */
  edited_content: string;
  /** Zoom document URL for the summary */
  doc_url: string;
  /** Summary generation start time */
  start_time: string;
  /** Summary generation end time */
  end_time: string;
}

/**
 * Zoom configuration for meeting summary
 * @description Platform-specific configuration for Zoom summaries
 */
export interface ZoomSummaryConfig {
  /** Zoom meeting ID */
  meeting_id: string;
  /** Zoom meeting UUID */
  meeting_uuid: string;
}

/**
 * Past meeting summary information
 * @description AI-generated summary data for a completed past meeting
 */
export interface PastMeetingSummary extends PastMeetingArtifactTombstone {
  /** Unique identifier for the summary */
  uid: string;
  /** Original meeting UID */
  meeting_id: string;
  /** Past meeting UID this summary belongs to */
  past_meeting_id: string;
  /** Platform (e.g., Zoom) */
  platform: string;
  /** Whether the summary has been approved */
  approved: boolean;
  /** Whether the summary requires approval before viewing */
  requires_approval: boolean;
  /** Whether notification email was sent */
  email_sent: boolean;
  /** Access password for the summary */
  password: string;
  /** Summary content and metadata */
  summary_data: SummaryData;
  /** Zoom-specific configuration (optional) */
  zoom_config?: ZoomSummaryConfig;
  /** Creation timestamp */
  created_at: string;
  /** Last update timestamp */
  updated_at: string;
}

/**
 * Update past meeting summary request
 * @description Request payload for updating a past meeting summary's edited content and approval status
 */
export interface UpdatePastMeetingSummaryRequest {
  /** Updated summary content (HTML/text) - optional when only approving */
  edited_content?: string;
  /** Approval status - optional when only editing content */
  approved?: boolean;
}

/**
 * RSVP response type
 * @description User's response to a meeting invitation
 */
export type RsvpResponse = 'accepted' | 'maybe' | 'declined';

/**
 * RSVP scope type
 * @description Defines which occurrences of a recurring meeting the RSVP applies to
 */
export type RsvpScope = 'single' | 'all' | 'this_and_following';

/**
 * Guest responses for one upcoming meeting date, as the meeting page counts them
 * @description `invited` = `yes` + `maybe` + `no` + `no_response`.
 */
export interface MeetingRsvpSummary {
  /** Registrants invited to the meeting */
  invited: number;
  /** Guests who answered Yes */
  yes: number;
  /** Guests who answered Maybe */
  maybe: number;
  /** Guests who answered No */
  no: number;
  /** Guests with no answer for this date */
  no_response: number;
}

/** A meeting's RSVP summaries keyed by the home row's occurrence id, `''` for a row without one */
export type MeetingRsvpSummaries = Record<string, MeetingRsvpSummary>;

/**
 * The viewer's RSVPs and active registrations, as the BFF reads them to set `my_rsvp` on a meeting list
 */
export interface ViewerRsvpLookup {
  /** Every RSVP of the viewer, by identity and by registrant id */
  userRsvps: MeetingRsvp[];
  /** The viewer's active registrations */
  activeRegistrants: {
    /** Registrant uids */
    uids: Set<string>;
    /** Meetings the viewer is registered to */
    meetingIds: Set<string>;
    /** Meetings the viewer is registered to through a committee */
    committeeMeetingIds: Set<string>;
    /** Registrant uids by meeting id */
    uidsByMeeting: Map<string, string[]>;
  };
}

/**
 * Guest responses of one upcoming meeting the viewer organizes, for its meetings-home rows
 * @description `rsvp_summary` is the count of the row without an occurrence; `occurrences` is keyed by occurrence id.
 */
export interface MeetingRsvpSummaryPatch {
  /** Count for the series or one-off row, when the meeting has one */
  rsvp_summary?: MeetingRsvpSummary;
  /** Counts of the occurrence rows, by occurrence id */
  occurrences: MeetingRsvpSummaries;
}

/**
 * Response of GET /api/meetings/rsvp-summaries
 * @description Keyed by meeting id; meetings the viewer does not organize, or whose lookup failed, are left out.
 */
export interface MeetingRsvpSummariesResponse {
  data: Record<string, MeetingRsvpSummaryPatch>;
}

/**
 * One meetings-home row of a meeting the viewer organizes, as the BFF tallies it
 */
export interface MeetingRsvpSummaryRow {
  /** The row's occurrence id, `''` for a row without one */
  key: string;
  /** Whether the row shows an entry of `occurrences` (else the summary goes on the meeting) */
  onOccurrence: boolean;
}

/**
 * Per-viewer cache of attendance summaries keyed by meeting id
 * @description Each entry keeps its own write time so entries expire independently.
 */
export type CachedMeetingAttendance<T> = Record<string, { at: number; value: T }>;

/**
 * Attendance of one past meeting, as the meeting page counts it
 */
export interface PastMeetingAttendanceSummary {
  /** Participant records: invited guests plus anyone who joined uninvited */
  invited: number;
  /** Participants who joined */
  attended: number;
}

/**
 * RSVP counts by response type
 * @description Aggregated counts of RSVPs grouped by response
 */
export interface RsvpCounts {
  /** Number of accepted RSVPs */
  accepted: number;
  /** Number of declined RSVPs */
  declined: number;
  /** Number of maybe RSVPs */
  maybe: number;
  /** Total number of RSVPs */
  total: number;
}

/** A meeting's `response_resets` with the date a one-off meeting's answers are judged against (its own start). */
export interface MeetingResponseResets {
  resets: MeetingResponseReset[];
  /** Set for a non-recurring meeting only; recurring meetings are judged per requested occurrence. */
  oneOffOccurrenceId?: string;
}

/**
 * A schedule change after which RSVPs recorded before `reset_at` no longer apply to the dates it covers.
 * Calendar apps ask guests to answer again after such a change without telling LFX, so the stored answers are
 * kept but ignored once a reset covers their date.
 */
export interface MeetingResponseReset {
  /** First date covered, as an occurrence id (Unix seconds; milliseconds are accepted) */
  from_occurrence_id: string;
  /** SEQUENCE of the updated invite that asked guests to confirm again. A response counts only if it answered an invite
   * with at least this SEQUENCE. Absent on resets recorded before sequences were tracked, which fall back to `reset_at`. */
  ics_sequence?: number;
  /** When true only `from_occurrence_id` is covered; otherwise that date and every later one */
  single_occurrence?: boolean;
  /** RFC3339 time the reset was recorded; only used to judge resets that carry no `ics_sequence` */
  reset_at: string;
}

/**
 * Meeting RSVP information
 * @description User's RSVP response for a meeting
 */
export interface MeetingRsvp {
  /** Unique identifier for the RSVP */
  id: string;
  /** Meeting UUID this RSVP belongs to */
  meeting_id: string;
  /** Combined meeting and occurrence identifier (e.g., "95156357074" or "95156357074_1707321600000") */
  meeting_and_occurrence_id?: string;
  /** User's registrant ID */
  registrant_id: string;
  /** User's username */
  username: string;
  /** User's display name */
  name?: string;
  /** User's email address */
  email: string;
  /** User's RSVP response */
  response_type: RsvpResponse;
  /** Scope of the RSVP (which occurrences it applies to) */
  scope: RsvpScope;
  /** Occurrence ID (empty string when no specific occurrence) */
  occurrence_id?: string;
  /** Creation timestamp */
  created_at: string;
  /** Last modification timestamp (API field name) */
  modified_at?: string;
  /** Last update timestamp (alias for modified_at) */
  updated_at?: string;
  /** Timestamp of the RSVP response */
  response_date?: string;
  /** SEQUENCE of the invite this response answered; absent when unknown (older records, or a reply that did not say) */
  ics_sequence?: number | null;
}

/**
 * Request payload for creating a meeting RSVP
 * @description Data required to create or update a meeting RSVP
 */
export interface CreateMeetingRsvpRequest {
  /** User's registrant ID (optional - backend derives from username if not provided) */
  registrant_id?: string;
  /** User's username (optional - backend derives from authenticated user if not provided) */
  username?: string;
  /** User's email (optional - backend derives from authenticated user if not provided) */
  email?: string;
  /** The specific occurrence ID to RSVP for (optional) */
  occurrence_id?: string;
  /** Scope of the RSVP */
  scope: RsvpScope;
  /** User's RSVP response */
  response: RsvpResponse;
}

/**
 * Failed RSVP submission
 * @description Error emitted by the frontend RSVP submit flow; `message` is ready to show to the user
 */
export interface MeetingRsvpSubmitError {
  /** User-facing reason the RSVP was not saved */
  message: string;
  /** HTTP status of the failed request, absent when the request was never sent */
  status?: number;
}

// ============================================================================
// ITX Meeting Response Interfaces (Goa endpoint shape)
// ============================================================================

/**
 * Request payload sent to the ITX meeting response endpoint
 * @description POST /itx/meetings/{meeting_id}/responses
 */
export interface ITXCreateMeetingResponseRequest {
  /** User's RSVP response */
  response: RsvpResponse;
  /** Scope of the RSVP */
  scope: RsvpScope;
  /** User's registrant ID */
  registrant_id: string;
  /** Occurrence ID for recurring meetings; the upstream meeting-service concatenates it with the meeting ID when calling ITX */
  occurrence_id?: string;
}

/**
 * Response shape from the ITX meeting response endpoint
 * @description Result returned by POST /itx/meetings/{meeting_id}/responses
 */
export interface ITXMeetingResponseResult {
  /** Unique identifier for the response */
  id: string;
  /** Meeting ID this response belongs to */
  meeting_id: string;
  /** User's registrant ID */
  registrant_id: string;
  /** User's username */
  username: string;
  /** User's email address */
  email: string;
  /** User's RSVP response */
  response: RsvpResponse;
  /** Scope of the RSVP */
  scope: RsvpScope;
  /** Occurrence ID (for recurring meetings) */
  occurrence_id?: string;
  /** Creation timestamp */
  created_at: string;
  /** Last update timestamp */
  updated_at: string;
  /** SEQUENCE of the invite the response answers; absent when unknown */
  ics_sequence?: number;
}

// ============================================================================
// URL Metadata Interfaces (for resource link resolution)
// ============================================================================

/** Single URL metadata result */
export interface UrlMetadata {
  /** The original URL */
  url: string;
  /** Extracted page title, or null if unavailable */
  title: string | null;
  /** Domain name (without www prefix) */
  domain: string;
}

/** Request body for POST /api/url-metadata */
export interface UrlMetadataRequest {
  urls: string[];
}

/** Response body for POST /api/url-metadata */
export interface UrlMetadataResponse {
  results: UrlMetadata[];
}

/**
 * Slim parent (foundation) project context nested in {@link PublicMeetingProject} — resolved
 * server-side (LFXV2-3266) so anonymous visitors on public meeting pages get foundation
 * attribution without the client needing an authenticated `/api/projects/:uid` call.
 */
export type PublicMeetingParentProject = {
  uid: string;
  name: string;
  slug: string;
};

/**
 * Slim project context returned alongside public meeting endpoints.
 * Only the fields needed for the join page — callers must not assume
 * any other project fields are present.
 */
export type PublicMeetingProject = {
  name: string;
  slug: string;
  logo_url: string;
  uid: string;
  parent_uid: string;
  /** Resolved foundation project (LFXV2-3266). `null` when top-level, unresolvable, or `Formation - Confidential` without a grant (#7834). */
  parent: PublicMeetingParentProject | null;
};

/**
 * Anonymous full-access past-meeting detail, projected through `PUBLIC_ANONYMOUS_PAST_MEETING_KEYS`.
 * Fields absent upstream are omitted rather than returned as `undefined`.
 */
export type PublicAnonymousPastMeeting = Partial<Pick<PastMeeting, (typeof PUBLIC_ANONYMOUS_PAST_MEETING_KEYS)[number]>>;

/**
 * Response from public past meeting endpoint
 * @description Returns meeting details with tiered access — full_access indicates whether
 * the user has permission to view enrichment data (summary, recording, attachments)
 * via the existing authenticated endpoints
 */
export interface PublicPastMeetingResponse {
  meeting: PastMeeting | PublicAnonymousPastMeeting;
  /** `null` when the project is `Formation - Confidential` and the caller has no grant on it (#7834). */
  project: PublicMeetingProject | null;
  full_access: boolean;
}

/**
 * Anonymous/guest-access live meeting detail, projected through `PUBLIC_ANONYMOUS_LIVE_MEETING_KEYS`.
 * Fields absent upstream are omitted rather than returned as `undefined`.
 */
export type PublicAnonymousLiveMeeting = Partial<Pick<Meeting, (typeof PUBLIC_ANONYMOUS_LIVE_MEETING_KEYS)[number]>>;

/** An `include` value of public meeting detail; `join_page` carries the guest facts too (#6978). */
export type PublicMeetingInclude = typeof PUBLIC_MEETING_INCLUDE_JOIN_PAGE | typeof PUBLIC_MEETING_INCLUDE_GUEST_FACTS;

/** An `include` value of public past meeting detail: `hosts` returns only the host participants (#6979). */
export type PublicPastMeetingInclude = typeof PUBLIC_PAST_MEETING_INCLUDE_HOSTS;

/**
 * Response from the public live/upcoming meeting endpoint.
 * @description Returns meeting details with tiered access — `full_access` indicates whether the
 * caller has an authenticated session with real access to the meeting (organizer, invitee, or
 * member), as opposed to an anonymous visitor or a guest who only has the shared password. A
 * private meeting reached without `full_access` returns only the fields in
 * `PUBLIC_ANONYMOUS_LIVE_MEETING_KEYS` (title + enough context to join as a guest) — no agenda,
 * materials, or date/time. `can_join` is a server-computed substitute for the join-window check the
 * client can no longer run itself once `start_time`/`early_join_time_minutes` are stripped from a
 * non-full-access response — it reuses the same window the controller already enforces before
 * issuing a join URL, so the client's Join button state matches what the server will actually allow.
 */
export interface PublicMeetingResponse {
  meeting: Meeting | PublicAnonymousLiveMeeting;
  /** `null` when the project is `Formation - Confidential` and the caller has no grant on it (#7834). */
  project: PublicMeetingProject | null;
  full_access: boolean;
  can_join: boolean;
}

/** What the redesigned `/meetings/:id` page shows: a state of its own, the details, or a hand-off to the legacy page. */
export type MeetingPageView = 'loading' | 'error' | 'details' | 'fallback';

/** Which `/meetings/:id` page the server rendered, handed to the browser so hydration picks the same one. */
export interface MeetingPageRedesignDecision {
  /** The `:id` route param the decision was made for. */
  id: string;
  enabled: boolean;
}

/**
 * SSR-serialized state for the meeting join page (GH-2041), following the same TransferState
 * pattern as {@link PublicProfilePageState}: seeds the client's first paint from the server's
 * resolved branch so hydration keeps the SSR-rendered meeting on screen while the client
 * confirms it with its own fetch, instead of tearing it down for a blank/skeleton state until
 * that refetch resolves. `loadedViaPastMeetingId` / `pastMeetingFullAccess` / `liveMeetingFullAccess`
 * are carried alongside `meeting` because `MeetingJoinComponent.initializeMeeting()` sets them as
 * side effects of the same fetch — seeding the meeting alone would lose the past-meeting/full-access
 * branch on hydration.
 * `meeting` is `null` and `meetingLoadFailed` is `true` when the server's fetch failed without a
 * not-found redirect (a 5xx/network failure). The server renders the loading skeleton rather than an
 * error, and the client hydrates to that same skeleton while its own fetch retries; the error view
 * appears only if the client's attempts fail too (#5907).
 */
export interface MeetingJoinPageState {
  meeting: (Meeting & { project: PublicMeetingProject | null }) | null;
  loadedViaPastMeetingId: boolean;
  pastMeetingFullAccess: boolean;
  liveMeetingFullAccess: boolean;
  liveMeetingCanJoin: boolean;
  meetingLoadFailed: boolean;
}

/**
 * Parsed section from an AI-generated meeting summary
 * @description Represents a structured section extracted from markdown `##` headings
 * in meeting summaries, with visual styling metadata for display
 */
export interface SummarySection {
  /** Section heading text (from ## heading) */
  heading: string;
  /** Section body content (markdown between headings) */
  content: string;
  /** Font Awesome icon class for the section */
  icon: string;
  /** Tailwind border-left color class */
  borderColor: string;
  /** Tailwind text color class for the icon */
  iconColor: string;
}

/**
 * Meeting type color configuration
 * @description Defines colors, icons, and styling for meeting type badges and borders
 */
export interface MeetingTypeConfig {
  /** Display label for the meeting type */
  label: string;
  /** Background color class (e.g., bg-violet-100) */
  bgColor: string;
  /** Text color class - 600 shade (e.g., text-violet-600) */
  textColor: string;
  /** Text color class - 500 shade (e.g., text-violet-500) for alternate styling */
  textColorAlt: string;
  /** Border color class - 500 shade (e.g., border-violet-500) */
  borderColor: string;
  /** Border color class - 300 shade (e.g., border-violet-300) for lighter borders */
  borderColorLight: string;
  /** Font Awesome icon class */
  icon: string;
  /** CSS class for tag badge color override (e.g., tag-meeting-board) */
  tagStyleClass: string;
}

/**
 * Meeting type badge interface
 * @description Structure for meeting type badge display
 */
export interface MeetingTypeBadge {
  label: string;
  className: string;
  severity?: TagSeverity;
  styleClass?: string;
  icon?: string;
}

/**
 * Query-service `sort` value for the `v1_past_meeting` resource type.
 * Derived from the {@link PAST_MEETING_SORT} constant so the union stays in sync with it.
 */
export type PastMeetingSort = (typeof PAST_MEETING_SORT)[keyof typeof PAST_MEETING_SORT];

/** Time period shown by the meeting dashboard. */
export type MeetingDashboardView = 'upcoming' | 'past';

/** Personal response filter, independent of time and organizer selection. */
export type MeetingResponseFilter = 'all' | 'pending' | 'accepted' | 'maybe' | 'declined';

/**
 * Client-side filter criteria applied to the Me lens meeting lists (My Meetings), which are
 * fetched once and filtered in the browser rather than re-queried per filter change.
 */
export interface MeLensMeetingFilters {
  /** Case-insensitive substring matched against the meeting title. */
  searchQuery: string;
  /** Exact `meeting_type` match; null means all types. */
  meetingType: string | null;
  /** Foundation project UID — matches the foundation itself and its non-foundation children. */
  foundation: string | null;
  /** Project UID; takes precedence over `foundation` when both are set. */
  project: string | null;
  /** Time period; response filters apply only to upcoming meetings. */
  view: MeetingDashboardView;
  responseFilter: MeetingResponseFilter;
  organizedByMe: boolean;
  /** Canonical viewer username/LFID for owner-first organizer matching; null never matches. */
  viewerUsername: string | null;
  /** Explicitly hide all-date declines, except meetings organized by the viewer. */
  hideDeclined: boolean;
}

/**
 * One face in the fixed-height attendee preview on a meeting card.
 * @description Built from either a registrant or an RSVP row, so only display fields are carried.
 */
export interface MeetingAttendeePreviewPerson {
  /** Stable key for `@for` tracking (registrant uid, RSVP id, or email). */
  key: string;
  /** Display name shown in the tooltip; falls back to the email. */
  name: string;
  /** Profile picture URL; the avatar falls back to the first initial when absent. */
  avatarUrl: string | null;
}

/**
 * Public-safe meeting projection for the anonymous project calendar feed
 * @description Allowlisted rendering and navigation fields only. `GET /public/api/projects/:id/meetings`
 * builds this shape field-by-field rather than deleting known-sensitive keys off a full `Meeting`, so
 * credentials (`password`, `passcode`, `host_key`, `zoom_config`) and organizer PII (`created_by`,
 * `owner`, `organizers`) stay out of the anonymous payload even as new `Meeting` fields land upstream
 * (LFXV2-2802). Mirrors the minimal-projection contract of `PublicMeetingOccurrencesResponse`.
 */
export interface PublicCalendarMeeting {
  /** Meeting UID of the live series, or of the originating series for a past-meeting row */
  id: string;
  /** Series title — also used for every occurrence, since per-occurrence titles are not published */
  title: string;
  /** Series start time in RFC3339 format */
  start_time: string;
  /** Duration in minutes */
  duration: number;
  /** IANA timezone (e.g. "America/New_York") */
  timezone: string;
  /** Meeting type (e.g. "Board", "Technical"); drives chip colour and the type label */
  meeting_type: string | null;
  /** Invite-only: listed on the calendar, but only invited guests can join */
  restricted: boolean;
  /** Series recurrence pattern; null for a one-time meeting and on past-occurrence rows, which carry none upstream */
  recurrence: MeetingRecurrence | null;
  /** Agenda; only on live-series rows of non-restricted meetings, matching `GET /public/api/meetings/:id` */
  description?: string;
  /** RFC3339 start of the next upcoming occurrence with schedule edits applied; live-series rows only. Anchors date expansion when `occurrences` is empty. */
  next_occurrence_start_time?: string;
  /** Occurrence timestamps and status only — no titles, descriptions, or registrant counts; see `isMeetingOccurrenceCancelled` for cancelled ones */
  occurrences?: MeetingOccurrenceSummary[];
  /** Cancelled occurrence IDs from the live series (10-digit Unix-second keys) */
  cancelled_occurrences?: string[];
  /** Scheduled start of a past occurrence; present only on `v1_past_meeting` rows */
  scheduled_start_time?: string;
  /** Composite past-meeting id (e.g. "99152950841-1630560600000"); present only on `v1_past_meeting` rows */
  meeting_and_occurrence_id?: string;
  /**
   * Committee UIDs this meeting is associated with — opaque identifiers used to filter, label, and
   * color-code the public calendar.
   *
   * Restricted server-side to committees the public group directory lists, and never accompanied by a
   * name. A PUBLIC meeting can be tied to a non-public committee; publishing that UID would let an
   * anonymous caller correlate meetings by a group the directory deliberately hides, and the name would
   * label the feed with that hidden group. Clients resolve display names from
   * `GET /public/api/projects/:id/groups`, so a withheld UID would have been unusable to them anyway.
   *
   * Not a claim that a non-public committee's name is unreachable everywhere: `GET /public/api/meetings/:id`
   * still returns `committees[].name` to anonymous callers for a PUBLIC, non-restricted meeting. Narrowing
   * that endpoint is a separate change against a pre-existing surface.
   */
  committee_uids?: string[];
}

/**
 * Response envelope returned by `GET /public/api/projects/:id/meetings`
 * @description The public calendar page's meeting list — PUBLIC-visibility meetings only, upcoming
 * and past combined, optionally scoped to one committee via the `committee` query param
 */
export interface PublicProjectMeetingsResponse {
  /** Credential- and PII-free meeting projections; see {@link PublicCalendarMeeting} */
  meetings: PublicCalendarMeeting[];
  /** Number of entries in `meetings` */
  total: number;
  /** Slim project envelope; `name` is empty and `logo_url` null for an unknown or non-discoverable UID. Transient UID lookup failures return an error, not this envelope. */
  project: { uid: string; name: string; logo_url: string | null };
}

/** Confidence-driven tab in the attendance reconciliation drawer */
export type AttendanceReconciliationTab = 'needs-review' | 'unmatched' | 'auto-matched';

/** Outcome of one batched registrant operation (add / update / delete) issued on composer submit. */
export interface MeetingRegistrantOperationResult {
  type: 'add' | 'update' | 'delete';
  success: number;
  failed: number;
  /** Guests added without their group link; only set on an `add` where the server reported some (PCC-1745). */
  withoutGroup?: GuestWithoutGroup[];
}

/** Aggregated outcome of the attachment deletions, file uploads, and link creations run on submit. */
export interface MeetingAttachmentOperationResults {
  deletions: { successes: number; failures: string[] };
  uploads: { successes: PresignAttachmentResponse[]; failures: { fileName: string; error: unknown }[] };
  links: { successes: MeetingAttachment[]; failures: { linkName: string; error: unknown }[] };
}

/** Whether the meeting composer is creating a new meeting, editing an existing one, or duplicating a past/existing one into a new draft. */
export type MeetingComposerMode = 'create' | 'edit' | 'duplicate';

/**
 * Identifier of a meeting composer section.
 * Derived from {@link MEETING_COMPOSER_SECTIONS} so the union stays in sync with the rail order.
 */
export type MeetingComposerSectionId = (typeof MEETING_COMPOSER_SECTIONS)[number]['id'];

/**
 * A single meeting composer section as rendered by the rail.
 * @description Derived from {@link MEETING_COMPOSER_SECTIONS} rather than restated, so adding a
 * section or renaming one of its fields fails the build here instead of drifting silently.
 */
export type MeetingComposerSection = (typeof MEETING_COMPOSER_SECTIONS)[number];

/** One row of the redesigned composer's start-time list. */
export interface MeetingTimeSlot {
  /** 12-hour label, e.g. `9:30 AM`. */
  label: string;
  /** Value written to `startTime`; a stored time keeps its own spelling. */
  value: string;
  /** Minutes after midnight, for ordering and matching. */
  minuteOfDay: number;
}

/**
 * A rail row's derived display state for one composer section.
 * @description `complete` is "visited and valid", for every section including the optional ones. The
 * rail validates an optional section because optional describes what the organizer may leave empty,
 * not what they may leave wrong: Platform & features carries reminder validators and Agenda &
 * resources an agenda-length one, and either can hold a value that blocks the save. Visitation is the
 * other half because Date & schedule validates straight out of its own defaults, and a check mark on
 * a section nobody has opened claims work that did not happen. It excludes the active row, which
 * renders its own state.
 */
export interface MeetingComposerRailRow {
  section: MeetingComposerSection;
  active: boolean;
  /** Done and reachable — never set on the active row. */
  complete: boolean;
  /** Visited required section that isn't valid yet — drives the row's attention dot. */
  needsAttention: boolean;
  /**
   * Whether the row can be jumped to.
   * @description Create mode only walks forward one section at a time: a section the organizer hasn't
   * reached yet is inert. Always `true` in edit mode, where the rail is free navigation.
   */
  reachable: boolean;
  isLast: boolean;
}

/** Form control keys of {@link MEETING_FEATURE_BY_KEY}. */
export type MeetingFeatureKey = keyof typeof MEETING_FEATURE_BY_KEY;

/** One feature the composer preview can list, keyed by the form control that turns it on. */
export interface MeetingComposerPreviewFeature {
  control: MeetingFeatureKey;
  label: string;
  icon: string;
}

/** Day/month pair for the composer preview's date chip — placeholder glyphs until a date is picked. */
export interface MeetingComposerPreviewDateChip {
  day: string;
  month: string;
}

/** The composer preview's organizer line and the full list of names behind it. */
export interface MeetingComposerPreviewOrganizer {
  /** `Organized by You +2` */
  label: string;
  /** Every name the label stands for, comma-separated. */
  tip: string;
}

/** A guest as the composer preview's organizer line reads it. */
export interface MeetingComposerPreviewHost {
  name: string;
  email: string;
  host: boolean;
}

/** A label + icon pair rendered as one row in the composer preview. */
export interface MeetingComposerPreviewRow {
  label: string;
  icon: string;
  /** Set only where the icon renders as a filled chip (visibility), matching its card in the form. */
  color?: string;
}

/** Options for `MeetingComposerFormService.initialize()` that differ between composer surfaces. */
export interface MeetingComposerInitOptions {
  /** Create only: recording and AI summary start on. Meant for the redesigned modal; the drawer leaves it off. */
  featureDefaultsOn?: boolean;
}

/**
 * What the meeting composer was opened with.
 * @description Set by whichever entry point calls `MeetingComposerService.open()` — a dashboard
 * button, a meeting card's edit action, a group's meetings tab, or a `/meetings/...` deep link.
 */
export interface MeetingComposerContext {
  mode: MeetingComposerMode;
  /**
   * Required in edit mode — the meeting being edited.
   * @description Also used by duplicate mode when the source is an upcoming (live) meeting;
   * use `sourcePastMeetingUid` instead when the source is a past meeting.
   */
  meetingUid?: string;
  /**
   * Duplicate mode only: the past meeting record to seed the form from, when the source is a
   * past meeting rather than a live one. Guests are still fetched from the source's live
   * `meeting_id`, not from past-meeting attendance.
   */
  sourcePastMeetingUid?: string;
  /** Group/committee the meeting is scoped to; in create mode it pre-fills and locks the committees field. */
  committeeUid?: string;
  /**
   * Project the meeting belongs to, when the entry point knows it.
   * @description Takes precedence over the ambient project context, which resolves asynchronously.
   */
  projectUid?: string;
  /** Section to land on; defaults to the first section. Ignored by the quick create dialog. */
  section?: MeetingComposerSectionId;
  /** Surface to open — the full drawer (default) or the quick create dialog. */
  variant?: MeetingComposerVariant;
  /** Meeting type the quick create dialog opens pre-selected with, so its template prefill runs immediately. */
  meetingType?: MeetingType;
  /**
   * Edit mode only: the single occurrence of a recurring meeting to edit, instead of the whole series.
   * @description Narrows the drawer to what upstream's occurrence update accepts — title, date and time,
   * duration and agenda — and saves through `PUT /meetings/:uid/occurrences/:occurrenceId`.
   */
  occurrenceId?: string;
}

/**
 * Which part of a recurring meeting an open composer edit changes, as its header banner states it.
 * @description `label` is the occurrence's saved start in the series timezone. Absent for a create and
 * for a one-off meeting, which have no scope to state.
 */
export interface MeetingComposerEditScope {
  kind: RecurringMeetingEditScope;
  /** Set for `occurrence` only. */
  label?: string;
}

/** What the redesigned composer's scope note says an edit changes. */
export interface MeetingComposerScopeNote {
  /** `single` is a one-time meeting; the other two are the scopes of a recurring one. */
  kind: 'single' | RecurringMeetingEditScope;
  /** Title of the meeting as loaded. */
  title: string;
  /** Saved start of the meeting or occurrence; absent for a series. */
  label?: string;
}

/** An occurrence moved off its pattern date, as the composer's whole-series save warning lists it. */
export interface MeetingComposerMovedOccurrence {
  occurrenceId: string;
  /** Short date it was scheduled on, in the meeting's time zone. */
  originalDate: string;
  /** Short date it was moved to. */
  currentDate: string;
}

/** What the redesigned composer's delete dialog shows about the meeting it deletes. */
export interface MeetingComposerDeleteDialogData {
  meeting: Meeting;
  /** Registered guests the delete notifies, as saved; `null` when the meeting carries no count. */
  guestCount: number | null;
}

/** Project the redesigned composer names above its title. */
export interface MeetingComposerProjectLabel {
  name: string;
  logoUrl: string;
}

/** Options for the show-attendees lock (`isShowMeetingAttendeesLocked` and its helpers). */
export interface ShowMeetingAttendeesLockOptions {
  /**
   * Let restricted (invite-only) meetings opt in — only board meetings lock.
   * @description Meeting composer only. Every read of a stored meeting keeps the default rule, so
   * existing meetings are unaffected.
   */
  allowRestricted?: boolean;
}

/** Composer surface: the full sectioned drawer, or the condensed quick create dialog. */
export type MeetingComposerVariant = 'drawer' | 'quick';

/**
 * Why an edit-mode hydration failed, and therefore whether retrying can help.
 * @description `denied` is a 403: access was lost, and the same request will keep failing, so the
 * drawer must not offer a retry — but the meeting is still there, so it must not be announced as
 * missing either. `retryable` is everything else — a 5xx or a network blip — where the fetch is
 * worth running again and calling it "not found" would be a lie. Restores the split the full-page
 * editor carried for #2037. A 404 is neither: the meeting genuinely isn't there, so the composer
 * closes rather than describing a failure, which is that issue's other criterion.
 */
export type MeetingComposerLoadFailure = 'retryable' | 'denied';

/**
 * What the post-create toast needs to run its actions.
 * @description Creating no longer navigates anywhere, so the toast is the only route back to the meeting
 * that was just created.
 */
export interface MeetingComposerToastData {
  meetingUid: string;
  meetingTitle: string;
  /** Router URL of the meeting's public join page. */
  meetingUrl: string;
  /**
   * Router navigation state that page needs — the access password, for a private or restricted meeting.
   * @description Navigation state rather than a query param: the join page turns a private or
   * restricted meeting away without its password, but the password is a shared secret and a query
   * param writes it into the address bar, the browser history, the `Referer` header of anything the
   * page later loads, and any proxy log in between. Router state travels in the History API entry
   * instead, so the organizer's click still opens the meeting while the secret stays out of the URL.
   * Absent when the meeting has no password.
   */
  meetingLinkState?: Record<string, string>;
}

/** Dialog data for the composer's manual guest entry dialog. */
export interface ManualGuestDialogData {
  /** Values carried over from the search field, when the directory result was incomplete. */
  prefill?: Record<string, unknown> | null;
}

/** What the manual guest dialog returns on submit; `undefined` when dismissed. */
export interface ManualGuestDialogResult {
  guest: Record<string, unknown>;
}

/** What the composer's add-link dialog returns on submit; `undefined` when dismissed. */
export interface MeetingLinkDialogResult {
  title: string;
  url: string;
}

/**
 * Extra per-row fields the Create Meeting dropdown renders alongside the label and icon a PrimeNG
 * `MenuItem` already carries.
 * @description Deliberately free of any PrimeNG import so it can live here — the dropdown component
 * intersects it with `MenuItem` at the boundary and reads these fields from the menu's `item`
 * template. The dropdown is a descriptive picker rather than a plain list, so each row needs
 * supporting copy and its own icon tile, neither of which `MenuItem` can express.
 */
export interface MeetingCreateMenuRow {
  /** Supporting copy shown under the row's title. */
  description: string;
  /** Tailwind classes for the row's icon tile — background plus icon colour. */
  tileClass: string;
  /** `data-testid` for the row, since the template replaces PrimeNG's own item markup. */
  testId: string;
}

/**
 * How the Create Meeting dropdown lines up with the control that opened it.
 * @description PrimeNG only ever left-aligns a popup menu, which throws a panel this wide off the
 * page when the trigger sits on the right — so the dropdown positions itself, and each entry point
 * says which edge it wants. `'right'` suits a trigger whose own right edge is the layout's edge (the
 * meetings dashboard's Create Meeting button); `'center'` suits a narrow trigger sitting inside a
 * column, where hanging the whole panel off to one side reads as belonging to something else.
 */
export type MeetingCreateMenuAlign = 'right' | 'center';

/**
 * Options for a project-scoped meetings query.
 * @description With `includeSubProjects`, a foundation or parent project's meetings also include
 * those of every project beneath it (GH-5566); the server resolves the tree under the caller's own
 * access. Off by default, so callers that need one project's meetings only are unaffected.
 * `pageSize` asks for larger pages, for feeds that walk every page (the dashboard calendar and stat
 * tiles), so a rolled-up foundation does not hit their page cap.
 */
export interface MeetingProjectQueryOptions {
  includeSubProjects?: boolean;
  pageSize?: number;
  /** With `includeSubProjects`: limit the roll-up to these project UIDs (each must be in the tree). */
  projectUids?: string[];
  /** With `includeSubProjects` and no `projectUids`: only the root's own meetings, the dashboard's default view. */
  rootOnly?: boolean;
  /** With `includeSubProjects`: only meetings of this group (committee UID). */
  committeeUid?: string | null;
  /** With `includeSubProjects`: only meetings of groups with this category. */
  groupType?: string | null;
}

/**
 * Filters a roll-up meetings query narrows its project tree by (GH-5566).
 * @description Parsed server-side from `project_uids`, `committee_uid` and `group_type`; all combine.
 */
export interface MeetingRollupFilters {
  projectUids?: string[];
  committeeUid?: string;
  groupType?: string;
}

/** A project offered by the roll-up Project filter. */
export interface MeetingRollupProjectOption {
  uid: string;
  name: string;
  slug: string;
}

/** A group offered by the roll-up Group filter; `category` also feeds the Group type filter. */
export interface MeetingRollupGroupOption {
  uid: string;
  name: string;
  category: string | null;
  project_uid: string;
}

/** Options for the roll-up filters of a foundation or parent project's meetings list. */
export interface MeetingRollupFilterOptions {
  projects: MeetingRollupProjectOption[];
  groups: MeetingRollupGroupOption[];
  /**
   * Whether `projects` lists the whole tree: the walk missed no branch and every resolved project's details
   * loaded. Only then does checking every listed project mean "all projects"; otherwise it stays a subset.
   */
  complete: boolean;
}

/**
 * A user's saved project selection for one roll-up root (GH-5566).
 * @description `null` when nothing is saved, so the page shows only the root's own meetings; an empty
 * list is a saved choice of all projects.
 */
export interface MeetingRollupProjectsPreference {
  project_uids: string[] | null;
}

/** Saves a user's project selection for one roll-up root; an empty list records all projects. */
export interface MeetingRollupProjectsPreferenceRequest {
  root_project_uid: string;
  project_uids: string[];
}
