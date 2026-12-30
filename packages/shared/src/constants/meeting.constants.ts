// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ArtifactVisibility, MeetingType, MeetingVisibility, CancelOnCommitteeRemoval } from '../enums';
import type {
  AttachmentCategory,
  CardSelectorOption,
  ComposerAccessIcon,
  MeetingResponseResets,
  MeetingTypeConfig,
  MeetingComposerPreviewFeature,
  MeetingComposerSectionId,
  MeetingTimeSlot,
  RsvpResponse,
  ShowMeetingAttendeesLockOptions,
} from '../interfaces';
import { lfxColors } from './colors.constants';

/** A meeting with no schedule changes on record: no answer is judged stale. */
export const NO_RESPONSE_RESETS: MeetingResponseResets = { resets: [] };

/** Every valid RSVP answer; used to reject an acknowledgement whose answer is missing or unrecognised. */
export const RSVP_RESPONSES: readonly RsvpResponse[] = ['accepted', 'maybe', 'declined'];

/** Gaps between bounded post-invite feed refreshes: 1s, 5s and 15s after a successful add or explicit retry. */
export const MEETING_SELF_INVITE_RECONCILIATION_DELAYS_MS = [1000, 4000, 10000] as const;

/**
 * Service-account usernames/emails that own `created_by` on system-created meetings
 * (e.g. Zoom webhook events). These are not real people and must never be shown as
 * the meeting organizer — the organizer derivation skips them.
 */
export const MEETING_ORGANIZER_SKIP_IDENTIFIERS = ['zoom.webhooks', 'zoom.events'];

/**
 * Upper bound on registrants a single "import from a meeting" (LFXV2-2607) can pull in. A sync
 * BFF fetch-then-invite-fan-out for a large roster (100s-1000s of registrants) risks timeouts and
 * confusing partial-failure states — the same failure mode that broke this feature in PCC. Above
 * this, the import is refused rather than attempted; see meeting.controller.ts:getMeetingRegistrants.
 */
export const IMPORT_REGISTRANTS_MAX = 50;

/**
 * Upper bound on registrants a single batch add/update/delete request may carry
 * (`POST`/`PUT`/`DELETE /api/meetings/:uid/registrants`). Each item becomes one upstream write, so an
 * uncapped array let one authenticated request start an unbounded number of upstream calls
 * (CWE-770, lfx-self-serve-ops#439). The BFF rejects a longer array with a 400 before any upstream
 * call; the frontend `MeetingService` splits larger saves into sequential requests at or under this.
 */
export const MEETING_REGISTRANT_BATCH_MAX = 100;

/**
 * Registrants per request when the frontend `MeetingService` splits a larger batch save.
 * @description Deliberately below MEETING_REGISTRANT_BATCH_MAX: the BFF runs the first item alone and
 * the rest MEETING_REGISTRANT_BATCH_CONCURRENCY at a time, so one request costs
 * 1 + ceil((n - 1) / 5) serial upstream rounds — 21 at the cap, 6 at this size. Against the ingress
 * read timeout (ingress-nginx defaults to 60s), six rounds fit while a round averages under 10s; 21 needed
 * under about 2.9s.
 */
export const MEETING_REGISTRANT_CLIENT_CHUNK_SIZE = 25;

/**
 * Max concurrent upstream registrant writes the BFF runs for one batch request.
 * @description Bounds the per-request fan-out in `MeetingController.processRegistrantOperations`, which
 * previously fired every item at once. Matches `COMMITTEE_INVITE_CONCURRENCY`, which caps the
 * comparable committee-invite fan-out against the same v2 services.
 */
export const MEETING_REGISTRANT_BATCH_CONCURRENCY = 5;

/**
 * Host-key visibility window — minutes before meeting start when the key becomes visible.
 * Mirrors PCC's showHostKey() logic. The Zoom host key is account-level and can change
 * leading up to a meeting, so exposing it too early risks showing a stale value.
 */
export const HOST_KEY_EARLY_MINUTES = 70;

/**
 * Host-key visibility window — minutes after meeting end when the key is no longer visible.
 * Mirrors PCC's showHostKey() logic.
 */
export const HOST_KEY_LATE_MINUTES = 40;

/**
 * Available meeting platforms and their configurations
 * @description Defines the supported platforms for hosting meetings
 */
export const MEETING_PLATFORMS = [
  {
    value: 'Zoom',
    label: 'Zoom',
    description: 'Video conferencing with recording and chat features',
    available: true,
    icon: 'fa-light fa-video',
    color: lfxColors.blue[500],
  },
  {
    value: 'Microsoft Teams',
    label: 'Microsoft Teams',
    description: 'Integrated collaboration with Office 365',
    available: false,
    icon: 'fa-light fa-desktop',
    color: lfxColors.gray[500],
  },
  {
    value: 'In-Person',
    label: 'In-Person',
    description: 'Physical meeting location',
    available: false,
    icon: 'fa-light fa-location-dot',
    color: lfxColors.gray[500],
  },
];

/**
 * Available meeting features that can be enabled/disabled, keyed by the form control they drive
 * @description Feature toggles for recording, transcripts, AI features, etc.
 */
export const MEETING_FEATURE_BY_KEY = {
  recording_enabled: {
    key: 'recording_enabled',
    icon: 'fa-light fa-video',
    title: 'Enable Recording',
    description: 'Record the meeting for those who cannot attend live',
    recommended: true,
    color: lfxColors.blue[500],
  },
  zoom_ai_enabled: {
    key: 'zoom_ai_enabled',
    icon: 'fa-light fa-microchip-ai',
    title: 'AI Meeting Summary',
    description: 'Generate key takeaways and action items automatically',
    recommended: true,
    color: lfxColors.emerald[500],
  },
  transcript_enabled: {
    key: 'transcript_enabled',
    icon: 'fa-light fa-file-lines',
    title: 'Generate Transcripts',
    description: 'Automatically create searchable text transcripts',
    recommended: false,
    color: lfxColors.violet[500],
  },
  youtube_upload_enabled: {
    key: 'youtube_upload_enabled',
    icon: 'fa-light fa-upload',
    title: 'YouTube Auto-upload',
    description: "Automatically publish recordings to your project's YouTube channel",
    recommended: false,
    color: lfxColors.red[500],
  },
  auto_email_reminder_enabled: {
    key: 'auto_email_reminder_enabled',
    icon: 'fa-light fa-bell',
    title: 'Send reminder email to participants',
    description: 'Automatically send a reminder email to all participants before the meeting starts',
    recommended: false,
    color: lfxColors.amber[500],
  },
};

/** Sentence-case feature names the redesigned composer shows, keyed like {@link MEETING_FEATURE_BY_KEY}. */
export const MEETING_COMPOSER_FEATURE_LABELS: Record<keyof typeof MEETING_FEATURE_BY_KEY, string> = {
  recording_enabled: 'Enable recording',
  zoom_ai_enabled: 'AI meeting summary',
  transcript_enabled: 'Generate transcripts',
  youtube_upload_enabled: 'YouTube auto-upload',
  auto_email_reminder_enabled: 'Send reminder email to participants',
};

/** Icons the redesigned composer shows in place of {@link MEETING_FEATURE_BY_KEY}'s, keyed the same way. */
export const MEETING_COMPOSER_FEATURE_ICONS: Partial<Record<keyof typeof MEETING_FEATURE_BY_KEY, string>> = {
  zoom_ai_enabled: 'fa-light fa-sparkles',
};

/**
 * Artifact visibility control options
 * @description Defines who can access meeting artifacts (recordings, transcripts, AI summaries)
 */
export const ARTIFACT_VISIBILITY_OPTIONS = [
  { label: 'Meeting Hosts Only', value: ArtifactVisibility.MEETING_HOSTS },
  { label: 'Meeting Guests', value: ArtifactVisibility.MEETING_PARTICIPANTS },
  { label: 'Public', value: ArtifactVisibility.PUBLIC },
];

/**
 * Cancel-on-committee-removal per-meeting override options
 * @description Lets a meeting override the project default for whether committee removal cancels
 * registration on this (public) meeting
 */
export const CANCEL_ON_COMMITTEE_REMOVAL_OPTIONS = [
  { label: 'Use project default', value: CancelOnCommitteeRemoval.INHERIT },
  { label: 'Cancel registration', value: CancelOnCommitteeRemoval.CANCEL },
  { label: 'Keep registration', value: CancelOnCommitteeRemoval.KEEP },
];

/**
 * Meeting visibility card-selector options
 * @description Controls who can find the meeting in calendars and listings (maps to the `visibility` API field).
 * `fa-solid` rather than the app's usual `fa-light`: these render as ~10px glyphs inside a tinted chip —
 * white-on-colour when selected — and at that size the light stroke thins out until the shape stops being
 * readable. Solid is the only heavier weight actually available: the Font Awesome kit loaded in
 * `index.html` ships the Light (300) and Solid (900) faces only, so `fa-regular` sets no font-weight of
 * its own and falls back to the Light face — a no-op here. Same reason applies to
 * {@link MEETING_JOIN_RESTRICTION_OPTIONS}.
 */
export const MEETING_VISIBILITY_OPTIONS: CardSelectorOption<MeetingVisibility>[] = [
  {
    label: 'Public',
    value: MeetingVisibility.PUBLIC,
    info: {
      icon: 'fa-solid fa-globe',
      description: 'Listed on the public project calendar and discoverable in the app',
      color: lfxColors.emerald[500],
    },
  },
  {
    label: 'Private',
    value: MeetingVisibility.PRIVATE,
    info: {
      icon: 'fa-solid fa-eye-slash',
      description: 'Hidden from the public calendar; only guests with the meeting link can find it',
      color: lfxColors.gray[500],
    },
  },
];

/**
 * Meeting join restriction card-selector options
 * @description Controls who can join the meeting (maps to the `restricted` API field)
 */
export const MEETING_JOIN_RESTRICTION_OPTIONS: CardSelectorOption<boolean>[] = [
  {
    label: 'Anyone with the link',
    value: false,
    info: {
      icon: 'fa-solid fa-link',
      description: 'Anyone who has the meeting link can join',
      color: lfxColors.blue[500],
    },
  },
  {
    label: 'Invited guests only',
    value: true,
    info: {
      icon: 'fa-solid fa-lock',
      description: 'Only invited guests can join',
      color: lfxColors.amber[500],
    },
  },
];

/** Icon chips of the redesigned composer's visibility tiles, by visibility. */
export const MEETING_COMPOSER_VISIBILITY_ICONS: Record<MeetingVisibility, ComposerAccessIcon> = {
  [MeetingVisibility.PUBLIC]: { icon: 'fa-light fa-globe', checkedIcon: 'fa-solid fa-globe', tone: 'success' },
  [MeetingVisibility.PRIVATE]: { icon: 'fa-light fa-lock', checkedIcon: 'fa-solid fa-lock', tone: 'neutral' },
};

/** Icon chips of the redesigned composer's join restriction tiles, by the `restricted` value as a string. */
export const MEETING_COMPOSER_JOIN_ICONS: Record<string, ComposerAccessIcon> = {
  false: { icon: 'fa-light fa-link', checkedIcon: 'fa-solid fa-link', tone: 'accent' },
  true: { icon: 'fa-light fa-shield-halved', checkedIcon: 'fa-solid fa-shield-halved', tone: 'danger' },
};

/**
 * Meeting type color mappings
 * @description Maps meeting types to their associated colors, icons, and styling for UI display
 */
export const MEETING_TYPE_CONFIGS: Record<string, MeetingTypeConfig> = {
  technical: {
    label: 'Technical',
    bgColor: 'bg-violet-100',
    textColor: 'text-violet-600',
    textColorAlt: 'text-violet-500',
    borderColor: 'border-violet-500',
    borderColorLight: 'border-violet-300',
    icon: 'fa-light fa-code',
    tagStyleClass: 'tag-meeting-technical',
  },
  maintainers: {
    label: 'Maintainers',
    bgColor: 'bg-blue-100',
    textColor: 'text-blue-600',
    textColorAlt: 'text-blue-500',
    borderColor: 'border-blue-500',
    borderColorLight: 'border-blue-300',
    icon: 'fa-light fa-gear',
    tagStyleClass: 'tag-meeting-maintainers',
  },
  board: {
    label: 'Board',
    bgColor: 'bg-red-100',
    textColor: 'text-red-600',
    textColorAlt: 'text-red-500',
    borderColor: 'border-red-500',
    borderColorLight: 'border-red-300',
    icon: 'fa-light fa-user-check',
    tagStyleClass: 'tag-meeting-board',
  },
  marketing: {
    label: 'Marketing',
    bgColor: 'bg-emerald-100',
    textColor: 'text-emerald-600',
    textColorAlt: 'text-emerald-500',
    borderColor: 'border-emerald-500',
    borderColorLight: 'border-emerald-300',
    icon: 'fa-light fa-chart-line-up',
    tagStyleClass: 'tag-meeting-marketing',
  },
  legal: {
    label: 'Legal',
    bgColor: 'bg-amber-100',
    textColor: 'text-amber-600',
    textColorAlt: 'text-amber-500',
    borderColor: 'border-amber-500',
    borderColorLight: 'border-amber-300',
    icon: 'fa-light fa-scale-balanced',
    tagStyleClass: 'tag-meeting-legal',
  },
  other: {
    label: 'Other',
    bgColor: 'bg-gray-100',
    textColor: 'text-gray-600',
    textColorAlt: 'text-gray-500',
    borderColor: 'border-gray-500',
    borderColorLight: 'border-gray-300',
    icon: 'fa-light fa-calendar-days',
    tagStyleClass: 'tag-meeting-other',
  },
};

/**
 * Selectable meeting types, in composer order.
 * @description Drives the Details & Access type dropdown. Label and icon come from
 * `MEETING_TYPE_CONFIGS` so the dropdown never disagrees with the tag rendered on meeting cards;
 * `MeetingType.NONE` is deliberately absent because it is not a user-selectable value.
 */
export const MEETING_TYPE_OPTIONS: CardSelectorOption<MeetingType>[] = [
  {
    label: MEETING_TYPE_CONFIGS[MeetingType.BOARD.toLowerCase()].label,
    value: MeetingType.BOARD,
    info: {
      icon: MEETING_TYPE_CONFIGS[MeetingType.BOARD.toLowerCase()].icon,
      description: 'Governance meetings for project direction, funding, and strategic decisions',
      color: lfxColors.red[500],
    },
  },
  {
    label: MEETING_TYPE_CONFIGS[MeetingType.MAINTAINERS.toLowerCase()].label,
    value: MeetingType.MAINTAINERS,
    info: {
      icon: MEETING_TYPE_CONFIGS[MeetingType.MAINTAINERS.toLowerCase()].icon,
      description: 'Regular sync meetings for core maintainers to discuss project health',
      color: lfxColors.blue[500],
    },
  },
  {
    label: MEETING_TYPE_CONFIGS[MeetingType.MARKETING.toLowerCase()].label,
    value: MeetingType.MARKETING,
    info: {
      icon: MEETING_TYPE_CONFIGS[MeetingType.MARKETING.toLowerCase()].icon,
      description: 'Community growth, outreach, and marketing strategy meetings',
      color: lfxColors.emerald[500],
    },
  },
  {
    label: MEETING_TYPE_CONFIGS[MeetingType.TECHNICAL.toLowerCase()].label,
    value: MeetingType.TECHNICAL,
    info: {
      icon: MEETING_TYPE_CONFIGS[MeetingType.TECHNICAL.toLowerCase()].icon,
      description: 'Technical discussions, architecture decisions, and development planning',
      color: lfxColors.violet[500],
    },
  },
  {
    label: MEETING_TYPE_CONFIGS[MeetingType.LEGAL.toLowerCase()].label,
    value: MeetingType.LEGAL,
    info: {
      icon: MEETING_TYPE_CONFIGS[MeetingType.LEGAL.toLowerCase()].icon,
      description: 'Legal compliance, licensing, and policy discussions',
      color: lfxColors.amber[500],
    },
  },
  {
    label: MEETING_TYPE_CONFIGS[MeetingType.OTHER.toLowerCase()].label,
    value: MeetingType.OTHER,
    info: {
      icon: MEETING_TYPE_CONFIGS[MeetingType.OTHER.toLowerCase()].icon,
      description: "General project meetings that don't fit other categories",
      color: lfxColors.gray[500],
    },
  },
];

/** Meeting types a maintainer may create. */
export const MAINTAINER_MEETING_TYPES: readonly MeetingType[] = [MeetingType.MAINTAINERS, MeetingType.TECHNICAL, MeetingType.OTHER];

/**
 * Default meeting type configuration
 * @description Fallback configuration for unrecognized meeting types
 */
export const DEFAULT_MEETING_TYPE_CONFIG: MeetingTypeConfig = {
  label: 'Meeting',
  bgColor: 'bg-gray-100',
  textColor: 'text-gray-400',
  textColorAlt: 'text-gray-400',
  borderColor: 'border-gray-400',
  borderColorLight: 'border-gray-300',
  icon: 'fa-light fa-calendar-days',
  tagStyleClass: 'tag-meeting-other',
};

// ============================================================================
// Meeting Form Configuration Constants
// ============================================================================

/**
 * Sections of the meeting composer, in rail order.
 * @description `required` gates create-mode progression and nothing else: `sectionAdvanceLimit()`
 * stops both the rail and the footer's Next at the first required section that is not valid yet, so
 * the organizer cannot walk past a section the meeting cannot be created without. Save is a separate
 * question, gated on whole-form validity — an optional section holding an invalid control blocks it
 * just the same, which is why `isSectionValid` and `sectionNeedsAttention` deliberately do not read
 * this flag. Optional means the organizer may leave the section empty, not that whatever they put
 * there goes unvalidated.
 */
export const MEETING_COMPOSER_SECTIONS = [
  { id: 'details-access', label: 'Details & Access', icon: 'fa-light fa-circle-info', required: true },
  { id: 'date-schedule', label: 'Date & schedule', icon: 'fa-light fa-calendar-days', required: true },
  { id: 'platform-features', label: 'Platform & features', icon: 'fa-light fa-video', required: false },
  { id: 'guests', label: 'Invite guests', icon: 'fa-light fa-users', required: false },
  { id: 'agenda-resources', label: 'Agenda & resources', icon: 'fa-light fa-list-check', required: false },
] as const;

/** One-line description under each section title in the redesigned composer. */
export const MEETING_COMPOSER_SECTION_DESCRIPTIONS: Record<MeetingComposerSectionId, string> = {
  'details-access': 'Name the meeting, pick its type and decide who can find and join it.',
  'date-schedule': 'When it starts, how long it runs and whether it repeats.',
  'platform-features': 'Where the meeting happens and what gets captured for people who can’t attend live.',
  guests: 'Add people one by one, or invite a whole group at once.',
  'agenda-resources': 'Share the plan and any material guests should look at beforehand.',
};

/** What an occurrence edit leaves out of each section, shown at the end of the section in the redesigned composer. */
export const MEETING_COMPOSER_OCCURRENCE_NOTES: Partial<Record<MeetingComposerSectionId, string>> = {
  'details-access': 'Meeting type, organizer, visibility and join restriction apply to every occurrence, so they’re not shown here.',
  'date-schedule': 'Timezone, early join and how often the meeting repeats apply to every occurrence, so they’re not shown here.',
  guests: 'Groups, and guests invited to every occurrence, belong to the series, so they can’t be changed here.',
  'agenda-resources': 'Documents and links are shared by every occurrence, so they’re not shown here.',
};

/**
 * Sections the quick create dialog puts in front of the organizer.
 * @description Everything the dialog's two columns cover — platform and features are the one section
 * it leaves entirely at its form defaults. "Switch to advanced mode" marks these visited in the drawer
 * it hands off to, because the rail and the preview both read `visitedSections` as "has the organizer
 * seen this yet", and the dialog is where they saw it.
 */
export const MEETING_QUICK_CREATE_SECTIONS = ['details-access', 'date-schedule', 'guests', 'agenda-resources'] as const;

/**
 * Sections the composer shows when editing a single occurrence of a recurring meeting.
 * @description Upstream's occurrence update takes only a title, start time, duration and agenda, so the
 * section holding nothing but series-level settings — platform and features — is left out. Guests stay:
 * series guests read-only, while a guest can be invited to, or removed from, this occurrence alone. The sections kept here hide their own series-level
 * fields (access, recurrence, groups, and documents and links, which upstream cannot scope to an
 * occurrence).
 */
export const MEETING_COMPOSER_OCCURRENCE_SECTIONS = ['details-access', 'date-schedule', 'guests', 'agenda-resources'] as const;

/**
 * UI surfaces a viewer can remove themselves from a meeting on.
 * @description Sent with the self-removal request and logged by the BFF so removals can be broken
 * down by where they came from. A value outside this list is logged as `unknown`.
 */
export const MEETING_REMOVAL_SOURCES = ['meeting-card', 'meeting-join', 'email-link', 'meetings-home'] as const;

/**
 * Feature rows the composer preview lists, in display order.
 * @description Only the labels are the preview's own — shorter wording than the section's toggle
 * titles. Controls and icons come from {@link MEETING_FEATURE_BY_KEY}, so renaming a feature key
 * breaks the build here rather than silently dropping the row.
 */
export const MEETING_COMPOSER_PREVIEW_FEATURES: MeetingComposerPreviewFeature[] = (
  [
    { control: 'recording_enabled', label: 'Recording' },
    { control: 'zoom_ai_enabled', label: 'AI meeting summary' },
    { control: 'transcript_enabled', label: 'Transcript' },
    { control: 'youtube_upload_enabled', label: 'Auto-upload to YouTube' },
    { control: 'auto_email_reminder_enabled', label: 'Reminder email' },
  ] as const
).map(({ control, label }) => ({ control, label, icon: MEETING_FEATURE_BY_KEY[control].icon }));

/**
 * Where the composer's post-create uikit toast renders.
 * @description Not the app-wide top-right `p-toast` slot, where the composer's own partial-save warning
 * is emitted immediately before this success message, so the success toast could cover the warning that
 * matters more. Bottom-right also suits an action-bearing toast, which is conventionally a snackbar slot.
 */
export const MEETING_COMPOSER_TOAST_POSITION = 'bottom-right';

/**
 * Default meeting duration in minutes
 * @description Standard meeting length when no custom duration is specified
 */
export const DEFAULT_DURATION = 60;

/**
 * Minimum early join time in minutes
 * @description Earliest time guests can join before the scheduled start
 */
export const MIN_EARLY_JOIN_TIME = 10;

/**
 * Maximum early join time in minutes
 * @description Latest time guests can join before the scheduled start
 */
export const MAX_EARLY_JOIN_TIME = 60;

/**
 * YouTube API maximum video title length
 * @description The YouTube Data API rejects titles longer than 100 characters
 */
export const YOUTUBE_MAX_TITLE_LENGTH = 100;

/**
 * Characters consumed by the date suffix appended to the YouTube video title
 * @description The upload handler appends " - DD/MM/YYYY" (13 chars) to the meeting title
 */
export const YOUTUBE_TITLE_DATE_SUFFIX_LENGTH = 13;

/**
 * Maximum meeting title length when YouTube uploads are enabled
 * @description Derived from the YouTube API limit minus the auto-appended date suffix.
 * A title exceeding this limit will cause an invalidTitle error on upload.
 */
export const YOUTUBE_MAX_MEETING_TITLE_LENGTH = YOUTUBE_MAX_TITLE_LENGTH - YOUTUBE_TITLE_DATE_SUFFIX_LENGTH;

/**
 * Title length at which the composer's YouTube counter turns amber
 * @description Warns while the title is still valid, so the user can trim it before hitting the limit.
 */
export const YOUTUBE_MEETING_TITLE_WARNING_LENGTH = Math.floor(YOUTUBE_MAX_MEETING_TITLE_LENGTH * 0.9);

/**
 * Default early join time in minutes
 * @description Standard early join window for new meetings
 */
export const DEFAULT_EARLY_JOIN_TIME = 10;

/**
 * Minimum reminder email lead time in hours
 * @description Earliest the automatic reminder email can be sent before the meeting starts
 */
export const MIN_EMAIL_REMINDER_HOURS = 2;

/**
 * Maximum reminder email lead time in hours
 * @description Latest the automatic reminder email can be sent before the meeting starts
 */
export const MAX_EMAIL_REMINDER_HOURS = 24;

/**
 * Minimum minutes component of the reminder email lead time
 * @description Lower bound for the minutes field alongside the reminder hours
 */
export const MIN_EMAIL_REMINDER_MINUTES = 0;

/**
 * Maximum minutes component of the reminder email lead time
 * @description Upper bound for the minutes field; a full hour rolls into the hours field
 */
export const MAX_EMAIL_REMINDER_MINUTES = 59;

/**
 * Default reminder email lead time in hours
 * @description Standard reminder window for meetings when the reminder is first enabled
 */
export const DEFAULT_EMAIL_REMINDER_HOURS = 24;

/**
 * Default reminder email lead time minutes component
 * @description Minutes component of the reminder window; forced to 0 when hours is 24
 */
export const DEFAULT_EMAIL_REMINDER_MINUTES = 0;

/**
 * Maximum reminder email lead time in total minutes
 * @description Upstream ITX limit for auto_email_reminder_time (24 hours)
 */
export const MAX_EMAIL_REMINDER_TIME = 1440;

/**
 * Tooltip text for the send reminder email feature
 * @description Explains the automatic reminder email behavior and its 2-24 hour window
 */
export const EMAIL_REMINDER_TOOLTIP =
  'Automatically send a reminder email to all participants before the meeting starts. ' +
  'You can set the reminder time between 2 and 24 hours before the meeting. When set to 24 hours, minutes are automatically set to 0.';

/**
 * Validation keys on the reminder-minutes control that all resolve to the same message
 * @description `required`, `pattern`, `min` and `max` each mean the field is not a whole number
 * between 0 and 59, which is what the one error line under the input says. Named here so the
 * component subscribes once instead of testing four keys separately in the template.
 */
export const REMINDER_MINUTES_ERROR_KEYS = ['required', 'pattern', 'min', 'max'] as const;

/** Redesigned composer: one note on every feature that needs recording. */
export const RECORDING_REQUIRED_NOTE = 'Turn on recording to use this';

/** Redesigned composer: suffix on a platform that is not available yet. */
export const MEETING_PLATFORM_SOON_SUFFIX = ' (Soon)';

/**
 * Why a recording-gated feature toggle can't be switched on yet, keyed by its form control
 * @description Transcripts and YouTube upload are both produced from the Zoom recording, so each row
 * states its own dependency next to the control it disables rather than sharing one line under the list.
 */
export const RECORDING_DEPENDENCY_NOTES = {
  transcript_enabled: 'Transcripts need recording enabled.',
  youtube_upload_enabled: 'YouTube uploads need recording enabled.',
} as const;

/**
 * Zoom API codes for weekdays (Monday through Friday)
 * @description String format used by Zoom API: '2,3,4,5,6' where 1=Sunday, 2=Monday, etc.
 */
export const WEEKDAY_CODES = '2,3,4,5,6';

/**
 * Default meeting platform
 * @description Primary platform used for hosting meetings
 */
export const DEFAULT_MEETING_TOOL = 'Zoom';

/**
 * Default artifact visibility level
 * @description Who can access meeting artifacts (recordings, transcripts, AI summaries) by default
 */
export const DEFAULT_ARTIFACT_VISIBILITY = 'meeting_participants';

/**
 * Default repeat interval for recurring meetings
 * @description How often recurring meetings repeat (1 = every occurrence)
 */
export const DEFAULT_REPEAT_INTERVAL = 1;

// ============================================================================
// Time Calculation Constants
// ============================================================================

/**
 * Number of hours in a day
 * @description Standard 24-hour day
 */
export const HOURS_IN_DAY = 24;

/**
 * Number of minutes in an hour
 * @description Standard 60-minute hour
 */
export const MINUTES_IN_HOUR = 60;

/**
 * Number of seconds in a minute
 * @description Standard 60-second minute
 */
export const SECONDS_IN_MINUTE = 60;

/**
 * Number of milliseconds in a second
 * @description Standard 1000ms = 1 second
 */
export const MS_IN_SECOND = 1000;

/**
 * Number of milliseconds in one hour
 * @description Calculated as: 60 minutes × 60 seconds × 1000 milliseconds = 3,600,000 ms
 */
export const MS_IN_HOUR = MINUTES_IN_HOUR * SECONDS_IN_MINUTE * MS_IN_SECOND;

/**
 * Number of days in a week
 * @description Standard 7-day week
 */
export const DAYS_IN_WEEK = 7;

/**
 * Number of milliseconds in one day
 * @description Calculated as: 24 hours × 60 minutes × 60 seconds × 1000 milliseconds = 86,400,000 ms
 * @example Used for date arithmetic: `new Date(date.getTime() + MS_IN_DAY)` adds one day
 */
export const MS_IN_DAY = HOURS_IN_DAY * MINUTES_IN_HOUR * SECONDS_IN_MINUTE * MS_IN_SECOND;

// ============================================================================
// Form Validation and Navigation Constants
// ============================================================================

/**
 * Meeting form step indices
 * @description Zero-based step numbers for form navigation and validation
 * @readonly
 */
export const MEETING_FORM_STEPS = {
  /** Step 0: Select meeting type and basic settings */
  MEETING_TYPE: 0,
  /** Step 1: Configure meeting details (title, time, duration, etc.) */
  MEETING_DETAILS: 1,
  /** Step 2: Choose platform and enable features */
  PLATFORM_FEATURES: 2,
  /** Step 3: Add resources and review summary */
  RESOURCES_SUMMARY: 3,
  /** Step 4: Manage meeting guests and send invitations */
  MANAGE_GUESTS: 4,
};

/**
 * Recurrence type string mappings
 * @description Maps recurrence types to their string identifiers used in forms and API
 * @readonly
 */
export const RECURRENCE_MAPPINGS = {
  /** No recurrence - single meeting */
  NONE: 'none',
  /** Repeats every day */
  DAILY: 'daily',
  /** Repeats every week on the same day */
  WEEKLY: 'weekly',
  /** Repeats Monday through Friday only */
  WEEKDAYS: 'weekdays',
  /** Repeats monthly on the nth occurrence of the weekday */
  MONTHLY_NTH: 'monthly_nth',
  /** Repeats monthly on the last occurrence of the weekday */
  MONTHLY_LAST: 'monthly_last',
};

// ============================================================================
// Custom Recurrence Pattern Options
// ============================================================================

/**
 * Pattern type options for custom recurrence
 * @description Available recurrence patterns (daily, weekly, monthly)
 */
export const RECURRENCE_PATTERN_TYPE_OPTIONS = [
  { label: 'Days', value: 'daily' },
  { label: 'Weeks', value: 'weekly' },
  { label: 'Months', value: 'monthly' },
];

/**
 * End condition options for custom recurrence
 * @description How the recurring meetings should end
 */
export const RECURRENCE_END_TYPE_OPTIONS = [
  { label: 'Never', value: 'never' },
  { label: 'On date', value: 'date' },
  { label: 'After number of occurrences', value: 'occurrences' },
];

/**
 * Monthly recurrence type options
 * @description Whether to repeat by day of month or day of week
 */
export const RECURRENCE_MONTHLY_TYPE_OPTIONS = [
  { label: 'Day of month', value: 'dayOfMonth' },
  { label: 'Day of week', value: 'dayOfWeek' },
];

/**
 * Days of the week for recurrence selection
 * @description Complete list of weekdays with display labels and values
 */
export const RECURRENCE_DAYS_OF_WEEK = [
  { label: 'Sun', value: 0, fullLabel: 'Sunday' },
  { label: 'Mon', value: 1, fullLabel: 'Monday' },
  { label: 'Tue', value: 2, fullLabel: 'Tuesday' },
  { label: 'Wed', value: 3, fullLabel: 'Wednesday' },
  { label: 'Thu', value: 4, fullLabel: 'Thursday' },
  { label: 'Fri', value: 5, fullLabel: 'Friday' },
  { label: 'Sat', value: 6, fullLabel: 'Saturday' },
];

/**
 * Weekly ordinals for monthly recurrence patterns
 * @description Which occurrence of the weekday in the month (1st, 2nd, 3rd, 4th, last)
 */
export const RECURRENCE_WEEKLY_ORDINALS = [
  { label: '1st', value: 1 },
  { label: '2nd', value: 2 },
  { label: '3rd', value: 3 },
  { label: '4th', value: 4 },
  { label: 'Last', value: -1 },
];

// ============================================================================
// Feature Toggle Configurations
// ============================================================================

/**
 * Recurring meeting feature configuration
 * @description Feature toggle config for recurring meeting option
 */
export const RECURRING_MEETING_FEATURE = {
  key: 'isRecurring',
  icon: 'fa-light fa-repeat',
  title: 'Recurring Meeting',
  description: 'This meeting repeats on a schedule',
  recommended: false,
  color: lfxColors.blue[500],
};

/**
 * Send reminder email feature configuration
 * @description Feature toggle config for the automatic participant reminder email. An alias into
 * {@link MEETING_FEATURE_BY_KEY} rather than a second definition: the composer preview lists a row
 * per enabled feature off that map, so a reminder config living outside it is a toggle the preview
 * cannot see.
 */
export const EMAIL_REMINDER_FEATURE = MEETING_FEATURE_BY_KEY.auto_email_reminder_enabled;

/**
 * Restricted meeting feature configuration
 * @description Feature toggle config for restricted meeting access
 */
export const RESTRICTED_MEETING_FEATURE = {
  key: 'restricted',
  icon: 'fa-light fa-shield',
  title: 'Restricted Meeting',
  description: 'Restrict access to invited guests only',
  recommended: false,
  color: lfxColors.red[500],
};

/** Guests past this many get a filter over the redesigned composer's guest list. */
export const COMPOSER_GUEST_FILTER_THRESHOLD = 10;

/** Most addresses from one paste or entry that the composer's guests input looks up in the directory. */
export const COMPOSER_GUEST_LOOKUP_LIMIT = 50;

/**
 * Show meeting attendees feature configuration
 * @description Feature toggle config for sharing the guest list with guests in LFX: the guest list
 * on the meeting card and meeting page, which the BFF withholds from non-organizers when this is off.
 * Calendar invites never list other guests, whatever this is set to.
 */
export const SHOW_MEETING_ATTENDEES_FEATURE = {
  key: 'show_meeting_attendees',
  icon: 'fa-light fa-users',
  title: 'Show attendees to guests',
  description: 'Let guests see who else is invited, and who has accepted, on the meeting in LFX',
  recommended: false,
  color: lfxColors.blue[500],
};

/** Note shown when the attendees toggle is locked off for board or restricted meetings. */
export const SHOW_MEETING_ATTENDEES_LOCKED_NOTE = 'Not available for board or restricted meetings';

/** Note the meeting v2 composer shows, where only board meetings lock the toggle (`allowRestricted`). */
export const SHOW_MEETING_ATTENDEES_BOARD_LOCKED_NOTE = 'Not available for board meetings';

/** The meeting v2 composer's attendee-lock rule: board meetings only. */
export const COMPOSER_ATTENDEE_LOCK: ShowMeetingAttendeesLockOptions = { allowRestricted: true };

// ============================================================================
// Meeting Duration Options
// ============================================================================

/** Character limit for the meeting agenda (`description`) */
export const MEETING_AGENDA_MAX_LENGTH = 2000;

/** Native cap on the meeting title input in the redesigned composer; the API sets none. */
export const MEETING_TITLE_MAX_LENGTH = 150;

/** Character limit for the note sent with a cancelled occurrence or deleted meeting (matches the upstream ITX cap) */
export const MEETING_OCCURRENCE_CANCEL_NOTE_MAX_LENGTH = 4000;

/** Agenda length at which the character counter turns amber */
export const MEETING_AGENDA_WARNING_LENGTH = 1800;

/**
 * Character limit for each free-text descriptor fed to the AI agenda helper — the goal and the
 * meeting title alike.
 * Both are interpolated straight into the model prompt, so they need a ceiling of their own —
 * `express.json`'s body limit is far too coarse to bound a prompt.
 */
export const MEETING_AGENDA_PROMPT_MAX_LENGTH = 1000;

/**
 * Character ceiling for each free-text field a caller may set on itself when registering for a public
 * meeting (`POST /public/api/meetings/register`).
 *
 * That route has no express-validator and is optional-auth — so it runs with or without a session —
 * and it always forwards upstream under an M2M token. Without a ceiling here the only bound on a name
 * or organization is `express.json`'s body limit —
 * megabytes, applied to the whole body rather than per field. 255 is generous for every field it
 * bounds and small enough that nothing unbounded reaches upstream or the logs.
 *
 * Two rules, both keyed off this one number. The free-text fields — first/last name, job title,
 * organization — are truncated at the cap. The identifiers, `meeting_id`, `email` and `occurrence_id`,
 * are rejected with a validation error instead, since truncating one would turn an unusable value into
 * a different, valid-looking one: a lookup against the wrong meeting, an invite sent to the wrong
 * address, or a registration scoped to the wrong occurrence.
 */
export const PUBLIC_REGISTRATION_FIELD_MAX_LENGTH = 255;

/**
 * Human labels for the public-registration fields the route rejects by name.
 *
 * The rejection's top-level message is the one string the registration modal shows, so it is read by
 * someone filling in a form, not by someone reading a request body — `email` there says "Email
 * address", not the wire key. `errors[]` stays keyed by the wire name for anything reading the
 * fields programmatically.
 *
 * `meeting_id` and `occurrence_id` are in the map even though no form field corresponds to them:
 * they can only be wrong if a caller built the request itself, and that caller is still better served
 * by a name it can recognize than by silence.
 */
export const PUBLIC_REGISTRATION_FIELD_LABELS = {
  meeting_id: 'Meeting ID',
  occurrence_id: 'Occurrence ID',
  email: 'Email address',
  first_name: 'First name',
  last_name: 'Last name',
} as const;

/** Lower bound for the custom meeting duration, in minutes */
export const MIN_CUSTOM_DURATION = 5;

/**
 * Upper bound for a meeting duration, in minutes (10 hours)
 * @description Matches the meeting service's own `duration` maximum (`Maximum(600)` in
 * lfx-v2-meeting-service `design/itx_types.go`) and what PCC allows. Used by the meeting composer,
 * the reschedule-occurrence dialog and the BFF occurrence-update check.
 */
export const MAX_MEETING_DURATION = 600;

/**
 * Duration chips for the meeting composer's Date & Schedule section
 * @description `custom` reveals the `customDuration` control; `MeetingComposerFormService` owns that
 * control's `MIN_CUSTOM_DURATION` / `MAX_MEETING_DURATION` validators.
 */
export const MEETING_DURATION_CHIP_OPTIONS = [
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '45 min', value: 45 },
  { label: '1 hour', value: 60 },
  { label: '90 min', value: 90 },
  { label: '2 hours', value: 120 },
  { label: 'Custom', value: 'custom' },
];

/**
 * Early-join chips for the meeting composer's Date & Schedule section
 * @description Every value sits inside [MIN_EARLY_JOIN_TIME, MAX_EARLY_JOIN_TIME], so picking a chip
 * can never put the control in an invalid state.
 */
export const EARLY_JOIN_CHIP_OPTIONS = [
  { label: '10 min', value: 10 },
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '1 hour', value: 60 },
];

/**
 * Tooltip text explaining the early-join window
 */
export const EARLY_JOIN_TOOLTIP = 'Allow guests to join the meeting early. Useful for informal networking before the official start time.';

/** Start-time rows for the redesigned composer: every 15 minutes from 12:00 AM to 11:45 PM. */
export const MEETING_START_TIME_SLOTS: readonly MeetingTimeSlot[] = Array.from({ length: 96 }, (_, index) => {
  const minuteOfDay = index * 15;
  const hours = Math.floor(minuteOfDay / 60);
  const label = `${hours % 12 || 12}:${String(minuteOfDay % 60).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
  return { label, value: label, minuteOfDay };
});

// ============================================================================
// Template Re-exports
// ============================================================================

/**
 * Pre-defined meeting templates
 * @description Re-exported from meeting-templates/index.ts for convenient access
 */
export { MEETING_TEMPLATES } from './meeting-templates';

// ============================================================================
// Latest Past Meetings Fast-Path
// ============================================================================

/**
 * Over-fetch size for the "latest past meetings" fast-path (Me-lens dashboard card).
 * @description The `v1_past_meeting` index includes meetings as soon as they START (not when
 * they END), so rows at the top of `sort=name_desc` may be in-progress. The aggregator
 * over-fetches this many rows, drops ongoing meetings by filtering on each meeting's
 * effective end time (`scheduled_end_time` when present, otherwise start time + duration),
 * then slices down to `LATEST_PAST_MEETINGS_RETURN_LIMIT`. The buffer (FETCH - RETURN) bounds
 * the number of concurrently-ongoing meetings we tolerate near the head of the sort — if
 * more than that many are ongoing for a single user, we return fewer than the limit rather
 * than paginating full history.
 */
export const LATEST_PAST_MEETINGS_FETCH_SIZE = 10;

/**
 * Maximum rows returned by the "latest past meetings" fast-path after the ongoing-meeting
 * filter. Five is the row count surfaced by the dashboard Last Meeting / past-meetings card.
 */
export const LATEST_PAST_MEETINGS_RETURN_LIMIT = 5;

/** Max concurrent query-service batches when flagging recordings or AI summaries on the Me-lens past feed. */
export const PAST_MEETING_ARTIFACT_LOOKUP_CONCURRENCY = 5;

/** `include` value that makes GET /api/user/past-meetings and /api/past-meetings add `has_recording` / `recording_share_url` / `has_ai_summary` / `has_transcript`. */
export const USER_PAST_MEETINGS_INCLUDE_ARTIFACTS = 'artifacts';

/** `include` value that makes the user and project meeting lists (upcoming and past) add organizer attendance summaries. */
export const USER_MEETINGS_INCLUDE_ATTENDANCE = 'attendance';

/** `include` value that makes GET /api/meetings add the viewer's `my_rsvp` / `my_rsvps` / `my_registrant_ids`, as the user feed always does. */
export const MEETINGS_INCLUDE_VIEWER_RSVP = 'viewer_rsvp';

/** `include` value that opts public meeting detail into the legacy join page's count, hosts, own RSVPs and timeline. */
export const PUBLIC_MEETING_INCLUDE_JOIN_PAGE = 'join_page';

/** `include` value that opts public meeting detail into only the count, hosts and guest-list eligibility, as the meetings-list drawer needs (#6978). */
export const PUBLIC_MEETING_INCLUDE_GUEST_FACTS = 'guest_facts';

/** `include` value that makes public past meeting detail return only the host participants, without the counts, for a row that already carries them (#6979). */
export const PUBLIC_PAST_MEETING_INCLUDE_HOSTS = 'hosts';

/** People an ended date's avatar row reads before Participants is opened: the drawer grid's 8 columns by its 2 rows (#6978). */
export const PAST_MEETING_PARTICIPANT_PREVIEW_SIZE = 16;

/** Largest `page_size` `GET /api/past-meetings/:uid/participants` accepts for a single-page read. */
export const PAST_MEETING_PARTICIPANTS_PAGE_SIZE_MAX = 100;

/** Most meeting ids one GET /api/meetings/rsvp-summaries request accepts. */
export const MEETING_RSVP_SUMMARIES_MAX_IDS = 50;

/** Shape of a meeting id a query-service tag may carry. */
export const MEETING_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Meetings per query-service request when loading organizer attendance summaries. */
export const MEETING_ATTENDANCE_BATCH_SIZE = 25;

/** Max concurrent attendance batches per feed request. */
export const MEETING_ATTENDANCE_CONCURRENCY = 4;

/**
 * Max concurrent per-meeting recording fetches for dashboard "Recordings Available" counts.
 */
export const MEETING_RECORDING_COUNT_FETCH_CONCURRENCY = 8;

/**
 * Rolling window, in days, for the My Meetings "Next 7 Days" stat. Counts individual
 * occurrences rather than series, so a weekly series contributes one per week.
 */
export const MY_MEETINGS_STATS_WINDOW_DAYS = 7;

/**
 * Faces shown in a meeting card's attendee preview before collapsing the rest into "+N".
 * Keeps the card a fixed height regardless of guest count; the full list opens in a drawer.
 */
export const MEETING_ATTENDEE_PREVIEW_LIMIT = 5;

/**
 * Max concurrent attachment writes — deletes, file uploads, link creates — in one composer save.
 * @description These fan out over whatever the organizer queued, with no upper bound of their own:
 * a save carrying twenty documents opened twenty simultaneous multipart uploads against the
 * gateway. Matches `DOCUMENT_UPLOAD_CONCURRENCY`, which caps the same upload endpoint from the
 * documents module; kept as its own name because it also covers the delete and link-create passes,
 * which are not uploads.
 */
export const MEETING_ATTACHMENT_WRITE_CONCURRENCY = 3;

/** Session cache TTL for past-meeting recording fetches; balances dedupe vs post-processing staleness. */
export const PAST_MEETING_RECORDING_CACHE_TTL_MS = 5 * 60 * 1000;

/** How often, and how many times, a restored recording's lookup is repeated while the search index still lacks its link (about a minute). */
export const RESTORED_RECORDING_LINK_RETRY_MS = 10 * 1000;
export const RESTORED_RECORDING_LINK_RETRIES = 6;

/** Shown on the disabled Recording button while a restored recording's link is still coming back. */
export const RESTORED_RECORDING_PENDING_TOOLTIP = 'Restored. The link can take a minute to appear. If it does not, refresh the page.';

/**
 * Short TTL for the meeting-detail cache — just long enough for the writerGuard
 * project probe and the composer's immediate edit-mode hydration to share one request, without
 * serving stale data across edits (write paths evict explicitly).
 */
export const MEETING_DETAIL_CACHE_TTL_MS = 10 * 1000;

// ============================================================================
// Past Meeting Sort Values
// ============================================================================

/**
 * Query-service `sort` values for the `v1_past_meeting` resource type.
 * @description The meeting-service indexer populates `sort_name` with the meeting's RFC3339 UTC
 * `start_time` (not the literal meeting title), so `NAME_DESC` sorts most-recent-first.
 */
export const PAST_MEETING_SORT = {
  NAME_DESC: 'name_desc',
  NAME_ASC: 'name_asc',
  UPDATED_DESC: 'updated_desc',
  UPDATED_ASC: 'updated_asc',
} as const;

// ============================================================================
// Attendance Reconciliation (GH-1672 / PCC-1452 port)
// ============================================================================

/**
 * Max prior occurrences of a meeting series scanned when assembling the candidate pool's
 * "previously-verified attendee" source. Unbounded series history would mean an unbounded
 * number of per-occurrence participant fetches for a single reconcile call; recent occurrences
 * carry the most relevant identity signal anyway (attendance patterns and org affiliation
 * change over time), so older ones aren't worth the extra roundtrips.
 */
export const RECONCILIATION_MAX_PRIOR_OCCURRENCES = 10;

/**
 * Max ambiguous attendees sent to the LLM in a single reconcileAttendees call. Bounds prompt
 * size and keeps each call within AI_REQUEST_CONFIG's reconciliation timeout; a meeting with more
 * ambiguous attendees than this is chunked into multiple calls dispatched concurrently (not one
 * unbounded prompt), with each chunk independently degrading to `confidence: 'none'` on failure.
 */
export const RECONCILIATION_MAX_ATTENDEES_PER_AI_CALL = 30;

/**
 * Max chunk-dispatch calls to the AI service run concurrently for one reconcile request. Without
 * a cap, a very large occurrence (many chunks) would fire all of them at once against the shared
 * LiteLLM proxy, which is exactly the kind of unbounded burst PCC's own reconciliation feature
 * never guarded against.
 */
export const RECONCILIATION_MAX_CONCURRENT_AI_CALLS = 3;

/**
 * Max candidates sent per AI chunk. The full pool (invitees + committee members + prior
 * occurrences) can be large; sending all of it in every chunk's prompt scales prompt size with
 * pool size on top of attendee count. Candidates are ranked by relevance (deterministic-pass
 * near-misses first) and truncated to this count per chunk.
 */
export const RECONCILIATION_MAX_CANDIDATES_PER_AI_CALL = 50;

/**
 * Matches recording/notetaker bot display names (e.g. "Libby's Notetaker (Otter.ai)", "Otter.ai",
 * "Fireflies.ai Notetaker") so they can be excluded from reconciliation entirely — a bot is a tool
 * riding along on the call, not a person needing identity verification, and it has no reason to be
 * offered as a match candidate or queued for admin review against a real attendee.
 *
 * The generic "notetaker" alternative is restricted to the possessive `<Name>'s Notetaker` form
 * (straight or curly apostrophe) rather than a bare `\bnotetaker\b` substring match — every named
 * product below already covers its own bot regardless of the word "notetaker", so an unrestricted
 * match would wrongly exclude a real attendee whose display name merely contains that word, e.g.
 * "Alice (Notetaker)".
 *
 * Fathom/Gong/Grain are matched only when the bare product name is the *entire* (trimmed) display
 * name — see `isNotetakerBot`'s `.trim()` — rather than as a substring anywhere in it, unlike the
 * other tools here. Those three are also plausible real first/last names, and these bots' Zoom
 * display name is typically just the bare product word with nothing else, so anchoring to the
 * whole string still catches the bot while not excluding, e.g., an attendee named "Grain Adeyemi".
 * Grain's default Zoom display name is "Grain Recorder", so "recorder" is accepted alongside
 * "notetaker" as the optional suffix for these three.
 *
 * Otter.ai/Fireflies.ai/Read.ai allow optional whitespace around the dot (`\s*\.?\s*`) rather than
 * just an optional dot — Read AI's own bot joins Zoom as "Read AI Notetaker" (space-separated, no
 * dot at all), which a dot-only pattern misses entirely.
 */
export const RECONCILIATION_BOT_NAME_PATTERN =
  /['’]s\s+notetaker\b|\botter\s*\.?\s*ai\b|\bfireflies\s*\.?\s*ai\b|\btl;?dv\b|\bread\s*\.?\s*ai\b|\bavoma\b|^fathom(\.?(ai|video))?\s*(notetaker|recorder)?$|^gong(\.?io)?\s*(notetaker|recorder)?$|^grain(\.?com)?\s*(notetaker|recorder)?$/i;

/**
 * The `AttachmentCategory` (`meeting-attachment.interface.ts`) value CommitteeActivityService's
 * notes_added leg treats as a note. A single source of truth for both the upstream `filters_all`
 * term-clause value and the client-side re-filter comparison — see fetchNotesAddedEvents's own
 * comment for why both need to agree on the exact same string (LFXV2-3077).
 */
export const NOTES_ATTACHMENT_CATEGORY: AttachmentCategory = 'Notes';

/** How often the meeting page re-reads the wall clock so time-gated UI (join window, ended) updates without a reload. */
export const MEETING_CLOCK_TICK_MS = 5_000;

/** How long after an Edit meeting save the meeting details read the invited total once more, since newly added guests index shortly after (#7452). */
export const MEETING_RECENTLY_SAVED_WINDOW_MS = 15_000;

/** Router navigation state that sends a `/meetings/:id` visit to the legacy page when the redesigned one can't serve it. */
export const MEETING_PAGE_LEGACY_STATE = 'meetingPageLegacy';

/** Copy of the meeting page's cancelled notes, kept in one place so it can change without touching the page. `{date}` is the cancelled date. */
export const MEETING_PAGE_CANCELLED_COPY = {
  occurrence: 'This occurrence on {date} was cancelled',
  series: 'All occurrences of this meeting were cancelled',
} as const;

/**
 * How many upcoming meetings the dashboard meetings card lets a user page through, starting from the
 * meeting it opens on. Fixed rather than a setting so there is nothing to store per user.
 */
export const DASHBOARD_UPCOMING_MEETINGS_PAGE_LIMIT = 5;

/** Height in px past which the meeting details drawer collapses the agenda behind Show more. */
export const MEETING_DETAILS_AGENDA_COLLAPSED_PX = 200;

/** Primary materials the meeting details drawer lists before Show more. */
export const MEETING_DETAILS_VISIBLE_FILES = 5;

/** How recent an attachment change must be for the materials to show as Updated. */
export const MEETING_MATERIALS_UPDATED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Shown when an attachment's scope change was refused because the attachment changed after it was read for the edit. */
export const MEETING_ATTACHMENT_STALE_WRITE_MESSAGE = 'An attachment was changed by someone else while saving, so its scope was not updated. Please try again.';

/**
 * How many days ahead of its last start (or of its creation, if it was never started) a meeting may be
 * scheduled. Zoom deletes a meeting that is not started for about 12 months, with no warning, and the
 * meetings API refuses a start beyond this limit. Keep in sync with `DefaultZoomExpiryHorizonDays` in
 * itx-service-zoom; the API is the source of truth (PCC-1739).
 */
export const ZOOM_EXPIRY_HORIZON_DAYS = 360;

/** Part of the sentence the meetings API puts in its 400 when it refuses a start beyond the Zoom expiry limit. */
export const ZOOM_EXPIRY_REFUSAL_MARKER = 'not started for 12 months';

/** Shown on the schedule form as a notice, and as the error when a start is beyond the limit. Same wording as PCC. */
export const ZOOM_EXPIRY_MESSAGE = `Zoom deletes meetings that are not started for 12 months, so a meeting can't be scheduled or moved more than ${ZOOM_EXPIRY_HORIZON_DAYS} days ahead.`;
