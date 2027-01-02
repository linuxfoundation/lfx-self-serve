// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Injector, Signal } from '@angular/core';

import type { MeetingVisibilityKind } from '../enums';
import type { User } from './auth.interface';
import type { FilterOption } from './filter.interface';
import type {
  Meeting,
  MeetingDashboardView,
  MeetingOccurrence,
  MeetingRegistrant,
  MeetingResponseFilter,
  MeetingRsvp,
  OccurrenceNavItem,
  PastMeeting,
  PastMeetingArtifactKind,
  PastMeetingSummary,
  PublicCalendarMeeting,
  PublicProjectMeetingsResponse,
  RsvpResponse,
  RsvpScope,
} from './meeting.interface';
import type { UiAvatarStatus, UiBadgeTone, UiBadgeVariant, UiButtonVariant } from './uikit.interface';

/** One row of the meetings home list: a single date of a meeting. */
export interface MeetingHomeRow {
  /** Stable key: the meeting id, plus the occurrence id for one date of a series. */
  key: string;
  meeting: Meeting;
  /** The occurrence this row shows; null for one-time meetings, past meetings and series without a usable occurrence list. */
  occurrence: MeetingOccurrence | null;
  /** The occurrence's own title when it has one, else the meeting title. */
  title: string;
  /** Occurrence id to act on (RSVP, links); null for one-time meetings. */
  occurrenceId: string | null;
  /** RFC3339 start of this row's date. */
  startTime: string;
  /** Duration of this row's date in minutes. */
  durationMinutes: number;
  /** The viewer's RSVP that applies to this date: null when none applies, undefined when RSVPs were not loaded. */
  myRsvp?: MeetingRsvp | null;
  /** On the Past tab: an upcoming date whose end passed but whose join buffer has not, so it keeps RSVP and Join. */
  inJoinBuffer?: boolean;
  /** With `inJoinBuffer`, the past feed's row of the same date when it has one, for its artifacts. */
  pastRow?: MeetingHomeRow;
}

/** What a meeting link names that was cancelled: one date (`?occurrence=`), or every date of the series. */
export interface MeetingPageCancelledLink {
  kind: 'occurrence' | 'series';
  /** Start of the cancelled date the link named; null for a whole series. */
  cancelledStart: string | null;
}

/** Next meeting card's join state: before the join window, inside it before the start, or under way. */
export type MeetingHomeJoinState = 'early' | 'soon' | 'live';

/** Applied filters on the meetings home list (search is kept separately). */
export interface MeetingsHomeFilters {
  /** Foundation UID: the foundation's own meetings and its non-foundation child projects'; null means all foundations. */
  foundation: string | null;
  /** Project UID; null means all projects. Takes precedence over `foundation`. */
  project: string | null;
  /** Committee UID; null means all groups. Set only in a project or foundation lens. */
  group: string | null;
  /** Group type, as {@link getMeetingGroupType} names it; null means all types. Set only in a project or foundation lens. */
  groupType: string | null;
  /** Exact `meeting_type`; null means all types. */
  meetingType: string | null;
  /** The viewer's RSVP for the row's date. */
  rsvp: MeetingResponseFilter;
  /** Keep only meetings the viewer organizes. */
  organizedByMe: boolean;
  /** Hide a series when the viewer declined every upcoming date of it; never hides meetings the viewer organizes. */
  hideDeclined: boolean;
}

/** The filters a paged past feed applies on the server; null means not filtered. */
export interface MeetingsHomePastFilters {
  projectUid: string | null;
  committeeUid: string | null;
  /** A group category the server can match; types read from group names are filtered on the loaded rows only. */
  groupType: string | null;
  meetingType: string | null;
}

/** Regex a group name is matched against when the group has no category, and the type it then reads as. */
export interface MeetingGroupTypePattern {
  pattern: RegExp;
  type: string;
}

export interface MeetingResponseFilterOption {
  label: string;
  value: MeetingResponseFilter;
}

/** A day separator on the meetings home list with the rows under it. */
export interface MeetingDayGroup {
  /** "Today", "Tomorrow"/"Yesterday", "This week", "This month", or a month name (with the year when it falls in another year). */
  label: string;
  /** Rows in this bucket across the whole list, not just the loaded page. */
  count: number;
  /** Loaded rows in this bucket. */
  rows: MeetingHomeRow[];
}

/** An applied-filter chip; removing it resets `key` to its default. */
export interface MeetingFilterChip {
  key: keyof MeetingsHomeFilters;
  /** Filter name with its colon, e.g. "Project:"; absent on chips that are only a name. */
  prefix?: string;
  label: string;
}

/** Visibility badge and tooltip copy for a meetings home row. */
export interface MeetingVisibilityInfo {
  kind: MeetingVisibilityKind;
  title: string;
  /** Tooltip description; null when the title says it all. */
  description: string | null;
  icon: string;
}

/** Where a meetings home row opens. */
export interface MeetingHomeRowLink {
  /** App-relative URL with its query string. */
  url: string;
  /** Open in a new tab, as the legacy card does for upcoming meetings. */
  newTab: boolean;
}

/** Project eyebrow of a meetings home row. */
export interface MeetingHomeRowProject {
  name: string;
  /** Logo URL; empty when the project has none. */
  logo: string;
  /** Project or foundation overview; null without a project slug. */
  url: string | null;
  /** Accessible name, e.g. "Jump to project: Kubernetes". */
  label: string;
}

/** Meeting type label and icon on a meetings home row. */
export interface MeetingHomeRowType {
  label: string;
  icon: string;
}

/** One avatar in the "Organized by" stack of a meetings home row. */
export interface MeetingHomeRowOrganizer {
  /** Normalized username or email, unique within the row. */
  key: string;
  /** Accessible name and tooltip: "You" for the viewer, else the name. */
  label: string;
  /** Display name or username; the source of the initials. */
  name: string;
  /** Photo URL; empty when the feed has none. */
  photo: string;
}

/** One date in the Pending RSVPs drawer of the meetings home page, with what its row shows. */
export interface MeetingPendingRsvpItem {
  row: MeetingHomeRow;
  project: MeetingHomeRowProject | null;
  link: MeetingHomeRowLink;
  visibilityBadges: MeetingVisibilityInfo[];
  /** Day and start time in the viewer's zone, e.g. "Thu, Oct 1 · 6:30 AM PDT". */
  when: string;
  type: MeetingHomeRowType | null;
  /** Recurring tooltip; null for a one-time meeting. */
  recurrenceTooltip: string | null;
}

/** One RSVP answer on a meetings home row: its button label, its status label and look. */
export interface MeetingRsvpChoice {
  response: RsvpResponse;
  /** Button label before answering, e.g. "Yes". */
  action: string;
  /** Status label once answered, e.g. "Going". */
  label: string;
  /** Status badge and menu icon. */
  icon: string;
  /** Yes / Maybe / No button icon. */
  buttonIcon: string;
  tone: UiBadgeTone;
}

/** Where a meetings dialog was opened; from the details drawer the dialog hides the meeting context block. */
export type MeetingDialogOrigin = 'drawer' | 'page';

/** What the recurring RSVP dialog opens with. */
export interface MeetingRsvpScopeDialogData {
  row: MeetingHomeRow;
  response: RsvpResponse;
  /** Defaults to `page`. */
  origin?: MeetingDialogOrigin;
}

/** One choice of the recurring RSVP dialog. */
export interface MeetingRsvpScopeOption {
  value: RsvpScope;
  label: string;
}

/** What the meetings home AI summary dialog opens with. */
export interface MeetingSummaryDialogData {
  row: MeetingHomeRow;
  summary: PastMeetingSummary;
  /** Gets the summary after each saved edit or approval. */
  onChange?: (summary: PastMeetingSummary) => void;
  /** Defaults to `page`. */
  origin?: MeetingDialogOrigin;
  /** Shows a summary still awaiting approval to any reader, marked Pending Review, as the meeting page does. */
  showPending?: boolean;
  /** Called after the organizer deleted the summary from the dialog, which then closes. */
  onDeleted?: () => void;
}

/** What the meetings home transcript dialog opens with. */
export interface MeetingTranscriptDialogData {
  row: MeetingHomeRow;
  /** The past meeting whose transcript file is read. */
  pastMeetingId: string;
  /** Defaults to `page`. */
  origin?: MeetingDialogOrigin;
  /** Called after the organizer deleted the transcript from the dialog, which then closes. */
  onDeleted?: () => void;
}

/** What the meetings home edit scope dialog opens with. */
export interface MeetingEditScopeDialogData {
  row: MeetingHomeRow;
  /** The meeting as just re-read; the occurrence picker lists its dates. */
  meeting: Meeting;
  /** The date the dialog opens on. */
  occurrence: MeetingOccurrence;
  /** Defaults to `page`. */
  origin?: MeetingDialogOrigin;
}

/** What the meetings home delete or cancel confirmation opens with. */
export interface MeetingDeleteDialogData {
  row: MeetingHomeRow;
  /** The date to cancel; null deletes the whole meeting. */
  occurrence: MeetingOccurrence | null;
  /** Defaults to `page`. */
  origin?: MeetingDialogOrigin;
}

/**
 * How much of a recurring meeting a cancel covers: one date, that date and every later one, or the whole series.
 * @description The same three scopes as PCC and Google Calendar's "Delete recurring event".
 */
export type MeetingCancelScope = 'occurrence' | 'following' | 'all';

/** What the delete or cancel confirmation closes with once the request succeeded. */
export interface MeetingDeleteDialogResult {
  /** A reason went out in the cancellation email to guests. */
  withReason: boolean;
  /** What was cancelled; a delete of a whole meeting is `all`. */
  scope: MeetingCancelScope;
  /** On `following`, the ids of the dates the list drops: the chosen date and every later one. */
  occurrenceIds?: string[];
}

/** What a meetings home dialog exports. */
export type MeetingExportKind = 'transcript' | 'summary';

/** File formats a meeting transcript or summary can be downloaded as. */
export type MeetingExportFormat = 'txt' | 'md' | 'docx' | 'pdf';

/** One item of a meeting dialog's Download menu. */
export interface MeetingExportFormatOption {
  format: MeetingExportFormat;
  /** Menu label, e.g. "Plain text". */
  label: string;
  /** Font Awesome classes of the item's icon. */
  icon: string;
  /** Colour class of the icon, in the format's colour. */
  iconClass: string;
  /** MIME type of the generated file. */
  mimeType: string;
}

/** A past meeting artifact a meetings home row loads on click, named for its error copy. */
export interface MeetingHomeArtifact {
  /** Lower-case name in messages, e.g. "summary". */
  noun: string;
  /** Name in a toast title, e.g. "AI Summary". */
  title: string;
}

/** What a meetings home attendance count or bar segment measures; `attendedPoor` is attendance under 50%. */
export type MeetingHomeAttendanceKind = 'yes' | 'maybe' | 'no' | 'attended' | 'attendedPoor';

/** One answer count in the meetings home attendance legend. */
export interface MeetingHomeAttendanceCount {
  kind: MeetingHomeAttendanceKind;
  /** "Yes", "Maybe" or "No". */
  label: string;
  count: number;
}

/** One coloured part of the meetings home attendance bar. */
export interface MeetingHomeAttendanceSegment {
  kind: MeetingHomeAttendanceKind;
  /** Width as a percentage of the invited count. */
  percent: number;
}

/** Attendance shown to the organizer on a meetings home row or card. */
export interface MeetingHomeAttendance {
  /** "12 of 16 attending · 75%" upcoming, "9 of 20 attended · 45%" past. */
  label: string;
  /** Spoken description of the bar. */
  ariaLabel: string;
  /** Bar segments with a count above zero. */
  segments: MeetingHomeAttendanceSegment[];
  /** Yes, Maybe and No counts, zeros included; empty for a past meeting. */
  answers: MeetingHomeAttendanceCount[];
  /** Invitees with no answer; null for a past meeting. */
  noResponse: number | null;
  /** A past meeting that fewer than half of the invitees attended. */
  poor: boolean;
}

/** An invitee's answer before a meeting, or their attendance after it, in the attendee avatar grid. */
export type MeetingAttendeeStatus = 'yes' | 'maybe' | 'no' | 'no_response' | 'attended' | 'absent';

/** Label and Tailwind fills of an attendee status. */
export interface MeetingAttendeeStatusInfo {
  /** "Yes", "No response", "Attended"... */
  label: string;
  /** Fill of the status dot on an avatar. */
  dotClass: string;
  /** Fill of the dot in the stats line. */
  legendDotClass: string;
}

/** One person in the attendee avatar grid. */
export interface MeetingAttendeeGridPerson {
  /** Registrant or participant uid. */
  id: string;
  name: string;
  /** Photo URL; empty shows initials. */
  avatarUrl: string;
  status: MeetingAttendeeStatus;
  /** "{name} · {status}", the tooltip and spoken label; the name alone when the status is hidden. */
  label: string;
  /** Set when the status is unknown, such as Absent on a one-page preview: no dot is drawn. */
  statusHidden?: boolean;
}

/** One status count in the attendee grid stats line. */
export interface MeetingAttendeeGridStat {
  status: MeetingAttendeeStatus;
  label: string;
  count: number;
}

/** Invitees ordered for the attendee avatar grid, with their counts per status. */
export interface MeetingAttendeeGrid {
  /** Ordered by status, then name A–Z. */
  people: MeetingAttendeeGridPerson[];
  /** Statuses with a count above zero, in grid order. */
  stats: MeetingAttendeeGridStat[];
}

/** How many avatars the grid shows and whether more are hidden. */
export interface MeetingAttendeeGridOverflow {
  visible: number;
  /** More people than the visible rows hold: fade the last row and offer "View all". */
  more: boolean;
}

/** An organizer's edit or approval of a past meeting summary, for the row it was opened from. */
export interface MeetingHomeSummaryChange {
  /** Key of the row the summary dialog was opened from. */
  key: string;
  summary: PastMeetingSummary;
}

/** What the meeting details drawer shows for its date: before the join window, inside it before the start, under way, or over. */
export type MeetingDetailsState = 'far' | 'soon' | 'live' | 'ended';

/** Tab of the meeting details drawer. */
export type MeetingDetailsTab = 'agenda' | 'guests';

/** Where on the meetings home page the details drawer was opened from, sent with its analytics event. */
export type MeetingDetailsEntryPoint = 'row' | 'next_card' | 'last_card' | 'pending_rsvps' | 'attendance' | 'calendar';

/** How the meeting details drawer opens. */
export interface MeetingDetailsOpenOptions {
  /** Tab to open on; Agenda & Materials by default. */
  tab?: MeetingDetailsTab;
}

/** What the meeting details drawer opens with. */
export interface MeetingDetailsDrawerData {
  row: MeetingHomeRow;
  tab: MeetingDetailsTab;
  /** The meetings home page's injector, so the drawer reaches the page's store and edit flow. */
  injector: Injector;
  /** Reopens the drawer on another row, such as an upcoming date picked from a past one. */
  open: (row: MeetingHomeRow) => void;
}

/** A meeting feature badge in the meeting details drawer, such as Recording, shown when its setting is on. */
export interface MeetingDetailsFeature {
  setting: 'recording_enabled' | 'transcript_enabled' | 'youtube_upload_enabled' | 'ai_summary_enabled';
  label: string;
  icon: string;
  /** Text colour class of the icon. */
  iconClass: string;
}

/** Which artifacts of an ended meeting exist, for its feature badges. */
export interface MeetingDetailsArtifacts {
  recording: boolean;
  transcript: boolean;
  summary: boolean;
}

/** One person in the "Organized by" line of the meeting details drawer. */
export interface MeetingDetailsOrganizer extends MeetingHomeRowOrganizer {
  /** Pre-filled `mailto:` about the meeting; null for the viewer or without a valid email. */
  mailto: string | null;
}

/** Data of the meetings home confirmation for deleting one past meeting artifact. */
export interface MeetingArtifactDeleteDialogData {
  pastMeetingId: string;
  kind: PastMeetingArtifactKind;
  /** Required for the AI summary, which upstream deletes by uid. */
  summaryUid: string | null;
  /** Runs once the delete succeeds, before the dialog closes; it does not depend on the dialog or its opener still being there. */
  onDeleted: () => void;
}

/** The artifacts of an ended date in the meeting details drawer; each is null when it does not exist or its lookup failed. */
export interface MeetingDetailsArtifactData {
  /** Share link of the largest recording session. */
  recordingUrl: string | null;
  /** Download link of the transcript file; only its presence is used. */
  transcriptUrl: string | null;
  summary: PastMeetingSummary | null;
  /** The organizer deleted the recording. */
  recordingDeleted: boolean;
  /** The organizer deleted the transcript. */
  transcriptDeleted: boolean;
}

/** Join link of a meeting date; `url` and `error` are both null while it loads or outside the join window. */
export interface MeetingJoinLink {
  url: string | null;
  /** Why the link could not be built, shown to the viewer. */
  error: string | null;
  /** Error code of a failed request, such as `NOT_REGISTERED_FOR_MEETING`. */
  code: string | null;
}

/** Role label of a person in the meeting details drawer's guest list. */
export type MeetingGuestRoleKey = 'organizer' | 'host' | 'guest';

/** A guest's RSVP answer upcoming, or attendance once the meeting has ended. */
export type MeetingGuestStatusKey = 'yes' | 'maybe' | 'no' | 'pending' | 'attended' | 'absent';

/** One person in the meeting details drawer's Guests (upcoming) or Participants (ended) list. */
export interface MeetingGuestRow {
  /** Registrant or participant uid. */
  uid: string;
  name: string;
  initials: string;
  avatarUrl: string;
  /** "Job title · Organization", either part optional. */
  meta: string;
  /** As stored; shown on participant rows. */
  email: string;
  /** http(s) LinkedIn profile URL, else null. */
  linkedinUrl: string | null;
  /** Committee voting status worth showing (not Observer or None), else null. */
  votingStatus: string | null;
  /** Voting Rep or Alternate Voting Rep. */
  votingRep: boolean;
  role: MeetingGuestRoleKey;
  /** "Organizer", "Host" or "Guest". */
  roleLabel: string;
  /** Null when the meeting does not collect RSVPs. */
  status: MeetingGuestStatusKey | null;
  /** Status circle on the guest's avatar: the RSVP answer, or attendance once ended. */
  statusBadge: UiAvatarStatus | null;
  /** Always true for registrants; a participant may have joined without an invite. */
  invited: boolean;
  /** Meeting committee uids the person belongs to; empty for a direct invite. */
  groups: string[];
  /** The signed-in viewer. */
  you: boolean;
  /** Lowercased name, meta and email, for search. */
  searchText: string;
  /** The registrant behind an upcoming row, which organizer actions send back; absent on participant rows. */
  registrant?: MeetingRegistrant;
}

/** Confirmation an organizer action on a guest row asks for. */
export interface MeetingGuestConfirm {
  heading: string;
  message: string;
  confirmLabel: string;
  icon: string;
  danger?: boolean;
}

/** Organizer actions one guest row offers. */
export interface MeetingGuestRowActions {
  resend: boolean;
  /** Make or remove host. */
  host: boolean;
  remove: boolean;
}

/** Applied guest list filters; null means all. `group` is a committee uid or `direct`. */
export interface MeetingGuestFilters {
  status: MeetingGuestStatusKey | null;
  role: MeetingGuestRoleKey | null;
  invite: 'invited' | 'uninvited' | null;
  group: string | null;
  /** `reps` keeps Voting Reps and Alternate Voting Reps. */
  voting: 'reps' | null;
}

/** One select in the guest list's Filters popover. */
export interface MeetingGuestFilterField {
  key: keyof MeetingGuestFilters;
  title: string;
  /** Label of the empty "all" option. */
  allLabel: string;
  options: FilterOption<string>[];
}

/** An applied guest filter, shown as a chip. */
export interface MeetingGuestFilterChip {
  key: keyof MeetingGuestFilters;
  /** "RSVP status:" */
  prefix: string;
  label: string;
}

/** The signed-in viewer's identity, for marking their own guest row. */
export interface MeetingGuestViewer {
  username: string | null;
  email: string | null;
}

/** Load state of the meeting details drawer's guest list. */
export interface MeetingGuestsLoad {
  status: 'loading' | 'ready' | 'error';
  rows: MeetingGuestRow[];
}

/** A date in the occurrence menu of the meeting details drawer. */
export interface MeetingDetailsOccurrenceOption {
  occurrence: OccurrenceNavItem;
  cancelled: boolean;
  /** The next date to come. */
  next: boolean;
}

/** Dates of the occurrence menu: upcoming ones in order, past ones newest first. */
export interface MeetingDetailsOccurrenceOptions {
  upcoming: MeetingDetailsOccurrenceOption[];
  past: MeetingDetailsOccurrenceOption[];
}

/** What the Register for Meeting dialog opens with. */
export interface MeetingRegisterDialogData {
  meetingId: string;
  meetingTitle: string;
  /** The signed-in user, whose profile fills the form. */
  user: User | null;
  /** The list row it was opened from, shown as the dialog's context; absent from the drawer. */
  row?: MeetingHomeRow;
}

/** What the Reconcile Attendance dialog opens with. */
export interface MeetingReconcileDialogData {
  row: MeetingHomeRow;
  /** Resource id of the past meeting being reconciled. */
  pastMeetingId: string;
  /** Called after attendee records change, so the opener reloads its participants. */
  onChange: () => void;
}

/** One page of the meetings home past feed; `pageToken` continues it when the feed is paged on the server. */
export interface MeetingsHomePastPage {
  meetings: PastMeeting[];
  pageToken?: string;
}

/** One meeting date on the meetings home calendars, upcoming or past. */
export interface MeetingCalendarEntry {
  row: MeetingHomeRow;
  past: boolean;
}

/** One meeting date on the calendar grid, whatever feed it comes from. */
export interface MeetingCalendarGridEntry {
  key: string;
  title: string;
  /** Meeting type, such as "Board"; a missing or unknown type shows as Other. */
  type: string | null;
  /** ISO start time. */
  startTime: string;
  durationMinutes: number;
  past: boolean;
}

/** One day cell of the meetings home mini calendar. */
export interface MeetingMiniCalendarDay {
  /** Local day key, `YYYY-MM-DD`; list rows carry it as `data-day`. */
  key: string;
  /** Day of the month. */
  day: number;
  inMonth: boolean;
  today: boolean;
  /** Meetings that day, soonest first; empty outside the shown month. */
  entries: MeetingCalendarEntry[];
  /** Row keys of the day's dots, one per meeting up to three. */
  dots: string[];
  /** "Thu, Oct 1". */
  label: string;
  /** Tab that lists the day's meetings: Upcoming while one of them is, else Past for today and earlier days. */
  tab: MeetingDashboardView;
}

/** One week row of the meetings home mini calendar. */
export interface MeetingMiniCalendarWeek {
  key: string;
  days: MeetingMiniCalendarDay[];
}

/** Where a meetings home calendar tooltip sits: its bottom centre, in viewport px. */
export interface MeetingCalendarTooltipAnchor {
  left: number;
  top: number;
}

/** Hover card over a meetings home calendar day. */
export interface MeetingMiniCalendarTooltip extends MeetingCalendarTooltipAnchor {
  /** Key of the day it describes. */
  day: string;
  /** Opens above the day; false when it would leave the top of the window, so it opens below. */
  above: boolean;
  head: string;
  items: { key: string; time: string; title: string }[];
  /** Meetings beyond the shown items. */
  more: number;
}

/** Layout of the meetings home calendar dialog. */
export type MeetingCalendarView = 'month' | 'week';

/** Where the calendar grid sits: filling a dialog that scrolls it, or in a page's flow. */
export type MeetingCalendarGridLayout = 'dialog' | 'page';

/** One date of the public project calendar and the feed meeting it comes from. */
export interface PublicCalendarItem {
  meeting: PublicCalendarMeeting;
  entry: MeetingCalendarGridEntry;
}

/** What a public calendar meeting modal opens with. */
export interface PublicCalendarMeetingModalData {
  meeting: PublicCalendarMeeting;
  /** The date that was clicked. */
  entry: MeetingCalendarGridEntry;
  /** Names of the meeting's public groups. */
  groups: string[];
}

/** A call to action in the public calendar meeting modal. */
export type PublicCalendarModalAction =
  | 'join'
  | 'add-to-calendar'
  | 'register'
  | 'sign-in'
  | 'sign-in-register'
  | 'sign-in-summary'
  | 'sign-in-watch'
  | 'view-summary'
  | 'watch-recording';

/** How a public calendar modal action button looks. */
export interface PublicCalendarModalActionStyle {
  label: string;
  variant: UiButtonVariant;
  icon: string;
}

/** What the viewer is and what is known about one meeting date, for the public calendar modal. */
export interface PublicCalendarModalFacts {
  signedIn: boolean;
  /** The viewer's details failed to load. */
  failed: boolean;
  past: boolean;
  live: boolean;
  restricted: boolean;
  /** Signed in: invited to a restricted meeting, or registered for a public one. */
  invited: boolean;
  /** Past: a recording exists (signed in) or is enabled (signed out). */
  recording: boolean;
  /** Past: a summary exists (signed in) or is enabled (signed out). */
  summary: boolean;
  /** Past, signed in: the viewer may see the meeting's recording and summary. */
  access: boolean;
}

/** What the public calendar modal loads about the viewer and the date once it opens. */
export interface PublicCalendarModalDetails {
  loading: boolean;
  /** The lookup failed, so nothing is known about the viewer or the date's artifacts. */
  failed: boolean;
  invited: boolean;
  /** Past, signed in: the viewer may see the meeting's recording and summary. */
  access: boolean;
  recording: boolean;
  summary: boolean;
  /** Signed in with access: the recording's share link. */
  shareUrl: string | null;
  /** Signed in: the agenda, which the feed leaves out of restricted meetings. */
  description: string;
}

/** The public calendar modal's badge, note and actions for one set of facts. */
export interface PublicCalendarModalState {
  badge: { label: string; tone: UiBadgeTone; variant: UiBadgeVariant } | null;
  note: { text: string; warning: boolean } | null;
  actions: PublicCalendarModalAction[];
}

/** The public project calendar's meetings feed while it loads, after it fails, or once loaded. */
export interface PublicCalendarFeedState {
  status: 'loading' | 'error' | 'ready';
  response: PublicProjectMeetingsResponse | null;
}

/** A meeting type and the colour its calendar chips and legend dot take. */
export interface MeetingCalendarTypeColor {
  type: string;
  /** A CSS colour, such as `var(--ui-danger-500)`. */
  color: string;
}

/** One meeting on the calendar dialog, coloured by type and by whether it is past. */
export interface MeetingCalendarChip {
  key: string;
  entry: MeetingCalendarGridEntry;
  /** "10:00 AM". */
  time: string;
  title: string;
  background: string;
  ink: string;
  bar: string;
  /** Tooltip line under the title: "Thu, Oct 1 · 10:00 AM · Board", with " · Past" for a past meeting. */
  detail: string;
}

/** A chip placed in a week view day column. */
export interface MeetingCalendarWeekEvent extends MeetingCalendarChip {
  /** Offset from midnight in px. */
  top: number;
  height: number;
  /** Lane among the overlapping events, from 0, and how many lanes they share. */
  lane: number;
  lanes: number;
}

/** Hover card over one meeting of the calendar dialog. */
export interface MeetingCalendarChipTooltip extends MeetingCalendarTooltipAnchor {
  /** Opens above the chip; false when there is no room above its visible part, so it opens below. */
  above: boolean;
  title: string;
  /** "Thu, Oct 1 · 10:00 AM · Board", as on the chip. */
  detail: string;
}

/** One day of the calendar dialog's month or week view. */
export interface MeetingCalendarDialogDay {
  key: string;
  date: Date;
  /** "Thu, Oct 1". */
  label: string;
  day: number;
  inMonth: boolean;
  today: boolean;
  /** Chips shown, soonest first; at most three in the month view. */
  chips: MeetingCalendarChip[];
  /** Meetings left out of the month view's cell. */
  more: number;
  /** Week view only: every meeting placed by start and duration. */
  events: MeetingCalendarWeekEvent[];
}

/** What the meetings home calendar dialog opens with. */
export interface MeetingCalendarDialogData {
  upcomingRows: Signal<MeetingHomeRow[]>;
  pastRows: Signal<MeetingHomeRow[]>;
  now: Signal<Date>;
  /** The project or foundation the calendar belongs to. */
  name: string;
  logoUrl: string;
  /** Opens the meeting details drawer above the dialog. */
  openMeeting: (row: MeetingHomeRow) => void;
  /** Asks for past meetings back to a local day (`YYYY-MM-DD`), the first one shown, so its past meetings can load. */
  showPastFrom: (day: string) => void;
  /** The past meetings, their first page or an older one, failed to load. */
  pastFailed: Signal<boolean>;
  /** Retries the failed past meetings, back to a local day (`YYYY-MM-DD`). */
  retryPast: (day: string) => void;
  /** The upcoming meetings failed to load. */
  upcomingFailed: Signal<boolean>;
  retryUpcoming: () => void;
  /** A date in the month to open on; the current month without one. */
  month?: Date;
}
