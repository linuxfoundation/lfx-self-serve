// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * The program Activity tab (lfx-mentorship#503) reads Mentorship's audit history from query-service
 * (`GET /query/resources/history`). These are the three audited types it shows, as query-service names them.
 */
export const MENTORSHIP_ACTIVITY_OBJECT_TYPES = {
  PROGRAM: 'mentorship_program',
  TERM: 'mentorship_program_term',
  MEMBER: 'mentorship_program_member',
} as const;

/**
 * The actor Mentorship's own background jobs record, such as the job that closes ended terms. It is shown as "System".
 * Placeholder until the relay credential (lfx-mentorship#506) fixes Mentorship's client name; until then a background
 * change shows the client name instead, as any other service would.
 */
export const MENTORSHIP_ACTIVITY_SYSTEM_ACTOR_REF = 'service:lfx-mentorship';

export const MENTORSHIP_ACTIVITY_SYSTEM_ACTOR_NAME = 'System';

/** The name of a member with no LF username: an invitation sent by email, since snapshots hold no email address. */
export const MENTORSHIP_ACTIVITY_EMAIL_INVITATION_NAME = 'Email invitation';

/** The query-service endpoint the Activity tab reads (lfx-v2-query-service `docs/audit-history-query.md`). */
export const MENTORSHIP_ACTIVITY_HISTORY_PATH = '/query/resources/history';

/** The log operation of the program activity read, shared by its logs and errors. */
export const MENTORSHIP_ACTIVITY_OPERATION = 'get_mentorship_program_activity';

/** Raw history hits per query-service page; 100 is the endpoint's maximum. */
export const MENTORSHIP_ACTIVITY_HISTORY_PAGE_SIZE = 100;

/** Upper bound on query-service pages read for one request, so a runaway cursor cannot loop: 5,000 events. */
export const MENTORSHIP_ACTIVITY_MAX_PAGES = 50;

/** The snapshot `status` and `member_type` values the labels read, as Mentorship's backend writes them. */
export const MENTORSHIP_ACTIVITY_SNAPSHOT_VALUES = {
  PUBLISHED: 'published',
  REJECTED: 'rejected',
  HIDDEN: 'hidden',
  ARCHIVED: 'archived',
  OPEN: 'open',
  CLOSED: 'closed',
  DELETED: 'deleted',
  INVITED: 'invited',
  REQUESTED: 'requested',
  PENDING: 'pending',
  APPROVED: 'approved',
  DECLINED: 'declined',
  WITHDRAWN: 'withdrawn',
  MENTOR: 'mentor',
  PROGRAM_ADMIN: 'program_admin',
} as const;

/**
 * The fields an edit lists, per audited type, in display order, with how each is compared. `status` is left out: the row's
 * label ("Approved", "Closed", "Request approved") already says what it changed to. A field missing here is not listed.
 * - `value`: old and new text; `date`: the same, formatted in the viewer's locale by the tab; `boolean`: "Yes" or "No";
 * - `member-type`: "Mentor" or "Program Admin";
 * - `text`: the full old and new plain text, from the stored HTML; `changed-only`: only that it changed;
 * - `set`: the items added and removed; `technologies`: a set kept as one comma-separated string.
 */
export const MENTORSHIP_ACTIVITY_FIELDS = {
  [MENTORSHIP_ACTIVITY_OBJECT_TYPES.PROGRAM]: [
    { field: 'name', label: 'Name', diff: 'value' },
    { field: 'description', label: 'Description', diff: 'text' },
    { field: 'skills', label: 'Skills', diff: 'set' },
    { field: 'industry', label: 'Technologies', diff: 'technologies' },
    { field: 'website_url', label: 'Website', diff: 'value' },
    { field: 'repo_link', label: 'Repository', diff: 'value' },
    { field: 'code_of_conduct', label: 'Code of conduct', diff: 'changed-only' },
    { field: 'logo_url', label: 'Logo', diff: 'changed-only' },
    { field: 'task_templates', label: 'Task templates', diff: 'changed-only' },
    { field: 'is_paid', label: 'Paid program', diff: 'boolean' },
    { field: 'accept_applications', label: 'Accepting applications', diff: 'boolean' },
    { field: 'terms_and_conditions', label: 'Terms and conditions', diff: 'boolean' },
    { field: 'cii_project_id', label: 'CII project ID', diff: 'value' },
    // The snapshot holds the project's ID, not its name.
    { field: 'project_uid', label: 'Project', diff: 'changed-only' },
    { field: 'slug', label: 'Slug', diff: 'value' },
  ],
  [MENTORSHIP_ACTIVITY_OBJECT_TYPES.TERM]: [
    { field: 'name', label: 'Name', diff: 'value' },
    { field: 'application_start_date', label: 'Applications open', diff: 'date' },
    { field: 'application_end_date', label: 'Applications close', diff: 'date' },
    { field: 'start_date_time', label: 'Term starts', diff: 'date' },
    { field: 'end_date_time', label: 'Term ends', diff: 'date' },
  ],
  [MENTORSHIP_ACTIVITY_OBJECT_TYPES.MEMBER]: [
    { field: 'member_type', label: 'Role', diff: 'member-type' },
    { field: 'username', label: 'LF username', diff: 'value' },
  ],
} as const;

/** How a member type reads in a change. A Map, so only these keys match: a stored value is never read as a property. */
export const MENTORSHIP_ACTIVITY_MEMBER_TYPE_LABELS: ReadonlyMap<string, string> = new Map([
  ['mentor', 'Mentor'],
  ['program_admin', 'Program Admin'],
]);

/** How a boolean field reads in a change. */
export const MENTORSHIP_ACTIVITY_BOOLEAN_LABELS = { YES: 'Yes', NO: 'No' } as const;

/** Member display names: usernames looked up per request in batches of this size, within this budget (best effort). */
export const MENTORSHIP_ACTIVITY_NAME_LOOKUP_BATCH_SIZE = 8;
export const MENTORSHIP_ACTIVITY_NAME_LOOKUP_BUDGET_MS = 2000;
/** A looked-up display name is reused for this long, across requests; at most this many are kept. */
export const MENTORSHIP_ACTIVITY_NAME_CACHE_TTL_MS = 5 * 60 * 1000;
export const MENTORSHIP_ACTIVITY_NAME_CACHE_MAX_ENTRIES = 2000;

/** Every label the tab shows. Filter options match rows by these exact strings. */
export const MENTORSHIP_ACTIVITY_LABELS = {
  CREATED: 'Created',
  EDITED: 'Edited',
  DELETED: 'Deleted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  HIDDEN: 'Hidden',
  UNHIDDEN: 'Unhidden',
  ARCHIVED: 'Archived',
  CLOSED: 'Closed',
  REOPENED: 'Reopened',
  INVITED: 'Invited',
  ADDED: 'Added',
  ASKED_TO_JOIN: 'Asked to join',
  ACCEPTED_INVITATION: 'Accepted invitation',
  REQUEST_APPROVED: 'Request approved',
  DECLINED_INVITATION: 'Declined invitation',
  REQUEST_DECLINED: 'Request declined',
  WITHDREW: 'Withdrew',
  REMOVED: 'Removed',
  CHANGED: 'Changed',
} as const;

/**
 * A mentor's own membership actions. Recorded, but hidden from the tab when that mentor made them (spec FR-011);
 * they are not offered as filters either.
 */
export const MENTORSHIP_ACTIVITY_SELF_SERVICE_LABELS: readonly string[] = [
  MENTORSHIP_ACTIVITY_LABELS.ASKED_TO_JOIN,
  MENTORSHIP_ACTIVITY_LABELS.WITHDREW,
  MENTORSHIP_ACTIVITY_LABELS.ACCEPTED_INVITATION,
  MENTORSHIP_ACTIVITY_LABELS.DECLINED_INVITATION,
];

/**
 * The action filter, grouped by object. Query-service can narrow only by object type and by `created`, `updated` or
 * `deleted`, so each option names the upstream actions that can carry its label, and the server keeps the rows whose
 * label matches. A term deletion is a status change to `deleted`, and a removed mentor is either a deleted row or a
 * status change to `withdrawn`, so both options read `updated` too.
 */
export const MENTORSHIP_ACTIVITY_ACTION_FILTERS = [
  {
    group: 'Program',
    objectType: MENTORSHIP_ACTIVITY_OBJECT_TYPES.PROGRAM,
    options: [
      { value: 'program-created', label: MENTORSHIP_ACTIVITY_LABELS.CREATED, actions: ['created'] },
      { value: 'program-edited', label: MENTORSHIP_ACTIVITY_LABELS.EDITED, actions: ['updated'] },
      { value: 'program-approved', label: MENTORSHIP_ACTIVITY_LABELS.APPROVED, actions: ['updated'] },
      { value: 'program-rejected', label: MENTORSHIP_ACTIVITY_LABELS.REJECTED, actions: ['updated'] },
      { value: 'program-hidden', label: MENTORSHIP_ACTIVITY_LABELS.HIDDEN, actions: ['updated'] },
      { value: 'program-unhidden', label: MENTORSHIP_ACTIVITY_LABELS.UNHIDDEN, actions: ['updated'] },
      { value: 'program-archived', label: MENTORSHIP_ACTIVITY_LABELS.ARCHIVED, actions: ['updated'] },
    ],
  },
  {
    group: 'Term',
    objectType: MENTORSHIP_ACTIVITY_OBJECT_TYPES.TERM,
    options: [
      { value: 'term-created', label: MENTORSHIP_ACTIVITY_LABELS.CREATED, actions: ['created'] },
      { value: 'term-edited', label: MENTORSHIP_ACTIVITY_LABELS.EDITED, actions: ['updated'] },
      { value: 'term-closed', label: MENTORSHIP_ACTIVITY_LABELS.CLOSED, actions: ['updated'] },
      { value: 'term-reopened', label: MENTORSHIP_ACTIVITY_LABELS.REOPENED, actions: ['updated'] },
      { value: 'term-deleted', label: MENTORSHIP_ACTIVITY_LABELS.DELETED, actions: ['updated', 'deleted'] },
    ],
  },
  {
    group: 'Mentor or Program Admin',
    objectType: MENTORSHIP_ACTIVITY_OBJECT_TYPES.MEMBER,
    options: [
      { value: 'member-invited', label: MENTORSHIP_ACTIVITY_LABELS.INVITED, actions: ['created'] },
      { value: 'member-added', label: MENTORSHIP_ACTIVITY_LABELS.ADDED, actions: ['created'] },
      { value: 'member-request-approved', label: MENTORSHIP_ACTIVITY_LABELS.REQUEST_APPROVED, actions: ['updated'] },
      { value: 'member-request-declined', label: MENTORSHIP_ACTIVITY_LABELS.REQUEST_DECLINED, actions: ['updated'] },
      { value: 'member-removed', label: MENTORSHIP_ACTIVITY_LABELS.REMOVED, actions: ['updated', 'deleted'] },
    ],
  },
] as const;

/** The Activity tab's copy (approved design, 2026-12-14). */
export const MENTORSHIP_ACTIVITY_COPY = {
  ALL_ACTIONS: 'All actions',
  EMPTY_TITLE: 'No activity yet',
  EMPTY_SUBTITLE: 'Changes made to this program, its terms and its mentors will appear here.',
  NO_MATCH: 'No activity matches these filters',
  NO_MATCH_HINT: 'Try another action type or a wider date range.',
  CLEAR_FILTERS: 'Clear filters',
  UNAVAILABLE: "Activity couldn't be loaded right now.",
  RETRY: 'Retry',
  TRUNCATED: "Only part of this program's history could be loaded. Narrow the date range to see recent activity.",
  SHOW_CHANGE: 'Show 1 change',
  /** "Show 7 changes": the count goes between. */
  SHOW_CHANGES_PREFIX: 'Show',
  SHOW_CHANGES_SUFFIX: 'changes',
  HIDE_CHANGES: 'Hide changes',
  SHOW_FULL_TEXT: 'Show full text',
  SHOW_LESS_TEXT: 'Show less',
  LOAD_MORE: 'Load more',
  BEFORE: 'Before',
  AFTER: 'After',
  TODAY: 'Today',
  YESTERDAY: 'Yesterday',
  FROM: 'From',
  TO: 'To',
  EMPTY_VALUE: '—',
  CHANGED: 'changed',
  CHANGED_TO: 'changed to',
  ACTION_FILTER_LABEL: 'Filter by action',
  DATE_FILTER_LABEL: 'Filter by date',
} as const;

/** How often an open Activity tab refreshes its relative times and day headings ("2 minutes ago", "Today"). */
export const MENTORSHIP_ACTIVITY_CLOCK_TICK_MS = 60_000;

/** Rows the tab shows at first and adds with each "Load more", from the list already loaded. */
export const MENTORSHIP_ACTIVITY_ROWS_PER_REVEAL = 100;

/** The date filter. A preset with `days` or `months` reaches back that far from now; `custom` takes a From and To date. */
export const MENTORSHIP_ACTIVITY_DATE_PRESETS = [
  { value: 'all', label: 'All time' },
  { value: '7d', label: 'Last 7 days', days: 7 },
  { value: '30d', label: 'Last 30 days', days: 30 },
  { value: '90d', label: 'Last 90 days', days: 90 },
  { value: '12m', label: 'Last 12 months', months: 12 },
  { value: 'custom', label: 'Custom range' },
] as const;

/** How a row names what it is about: "Edited **the program**", "Closed term …", "Added mentor …", "Added Program Admin …". */
export const MENTORSHIP_ACTIVITY_SUBJECT_NOUNS = {
  program: 'the program',
  term: 'term',
  mentor: 'mentor',
  'program-admin': 'Program Admin',
} as const;

/** The avatar of an actor that is not a person, on gray: a gear for "System", a robot for another service. */
export const MENTORSHIP_ACTIVITY_SERVICE_AVATAR = {
  SYSTEM_ICON: 'fa-light fa-gear',
  SERVICE_ICON: 'fa-light fa-robot',
  CLASS: '!bg-gray-100 !text-gray-600',
} as const;

/** The action select's value for "All actions": no action filter. */
export const MENTORSHIP_ACTIVITY_ALL_ACTIONS = '';
