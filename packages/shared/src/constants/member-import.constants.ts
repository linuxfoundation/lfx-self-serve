// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { TagSeverity } from '../interfaces/components.interface';
import type { MemberImportFieldDefinition, MemberImportNameSource, MemberImportRowStatus } from '../interfaces/member-import.interface';
import { APPOINTED_BY_OPTIONS, MEMBER_FORM_VOTING_STATUSES, MEMBER_ROLES } from './committees.constants';

/** Largest member import CSV accepted, checked before the file is read. */
export const MEMBER_IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Most nonblank data records one import accepts (client workload bound, not an upstream limit). */
export const MEMBER_IMPORT_MAX_RECORDS = 500;

/** Most addresses Add Member adds one request each; a longer list goes to the Import members preview (#7154). */
export const ADD_MEMBER_DIRECT_ADD_MAX_EMAILS = 5;

/** How long the Add Member email box must be still before the names of its addresses are looked up (#7799). */
export const ADD_MEMBER_NAME_LOOKUP_DEBOUNCE_MS = 500;

/** The two ways the Import members dialog takes its rows. */
export const MEMBER_IMPORT_INPUT_TABS = [
  { value: 'csv', label: 'Upload CSV' },
  { value: 'paste', label: 'Paste emails' },
] as const;

/** Most distinct email addresses one "Paste emails" import accepts (#7154). */
export const MEMBER_IMPORT_PASTE_MAX_EMAILS = 1_000;

/** Longest pasted text read, so a runaway paste cannot stall parsing. */
export const MEMBER_IMPORT_PASTE_MAX_CHARS = 200_000;

/** Emails per name-lookup request; a paste is looked up in sequential chunks of this size. */
export const MEMBER_NAME_LOOKUP_MAX_EMAILS = 50;

/** LF account lookups in flight per name-lookup request. Each one is an `email_to_username` and a `user_metadata.read`. */
export const MEMBER_NAME_LOOKUP_ACCOUNT_CONCURRENCY = 5;

/** Time budget for the LF account lookups of one request; addresses not reached are left for the manager to name. */
export const MEMBER_NAME_LOOKUP_ACCOUNT_BUDGET_MS = 8_000;

/** Addresses per query-service search inside one request, keeping the query string short. */
export const MEMBER_NAME_LOOKUP_QUERY_BATCH_SIZE = 25;

/** Pages read per search before giving up on the rest of the matches. */
export const MEMBER_NAME_LOOKUP_QUERY_MAX_PAGES = 5;

/** Time budget for the record searches of one request; the first failed search ends them. */
export const MEMBER_NAME_LOOKUP_QUERY_BUDGET_MS = 8_000;

/** Entries the paste preview lists when reporting what it left out. */
export const MEMBER_IMPORT_PASTE_REPORTED_INVALID_MAX = 10;

/** Per-user budget for the name-lookup route: one full 1,000-email paste is 20 requests. */
export const MEMBER_NAME_LOOKUP_RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const MEMBER_NAME_LOOKUP_RATE_LIMIT_MAX = 30;

/** Upstream `MaxLength` for a member's first or last name. */
export const MEMBER_IMPORT_NAME_MAX_LENGTH = 100;

/** File name of the "rows missing names" download of a pasted list. */
export const MEMBER_IMPORT_MISSING_NAMES_FILENAME = 'member-import-rows-missing-names.csv';

export const MEMBER_IMPORT_TEMPLATE_FILENAME = 'member-import-template.csv';

/**
 * File name of the invalid-rows recovery CSV: reversibly encoded member values plus
 * `lfx_import_encoding` and `errors` columns, ready to fix and re-import.
 */
export const MEMBER_IMPORT_INVALID_ROWS_FILENAME = 'member-import-invalid-rows.csv';

/** Reserved recovery metadata is never projected into member data. */
export const MEMBER_IMPORT_ERRORS_COLUMN = 'errors';
export const MEMBER_IMPORT_ENCODING_COLUMN = 'lfx_import_encoding';
export const MEMBER_IMPORT_RECOVERY_ENCODING = 'text-v1';
/** Readable, spreadsheet-inert encoding for formula-leading and prefix-looking recovery values. */
export const MEMBER_IMPORT_TEXT_PREFIX = 'lfx-text:';

/** Fixed page size used by the import dialog and its live page-bounds correction. */
export const MEMBER_IMPORT_PAGE_SIZE = 10;

/** Match the upstream member URL spelling before WHATWG parsing can repair malformed URLs. */
export const MEMBER_IMPORT_HTTP_URL_PATTERN = /^https?:\/\/[^\s/$.?#][^\s]*$/;

/**
 * Mirrors Angular 20 Validators.email, used by the individual member form, without an Angular runtime dependency.
 * Pattern from Angular (Copyright Google LLC, MIT): https://github.com/angular/angular/blob/20.3.15/packages/forms/src/validators.ts
 */
export const MEMBER_IMPORT_EMAIL_PATTERN =
  /^(?=.{1,254}$)(?=.{1,64}@)[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/** Display the same voting choices that member validation accepts. */
export const MEMBER_IMPORT_VOTING_STATUS_LABELS = MEMBER_FORM_VOTING_STATUSES.map(({ label }) => label).join(', ');

/** Every member-data column in template order. Headers match ignoring case, spaces, hyphens and underscores; other columns are ignored. */
export const MEMBER_IMPORT_COLUMNS = [
  'email',
  'first_name',
  'last_name',
  'job_title',
  'linkedin_profile',
  'organization_name',
  'organization_website',
  'role',
  'role_start_date',
  'role_end_date',
  'voting_status',
  'voting_start_date',
  'voting_end_date',
  'appointed_by',
] as const;

/** Template guidance derives accepted values from the same configured options used by validation. */
export const MEMBER_IMPORT_FIELDS: readonly MemberImportFieldDefinition[] = [
  { column: 'email', requiredWhen: 'always', votingOnly: false, description: 'Email address of the person to add.' },
  { column: 'first_name', requiredWhen: 'always', votingOnly: false, description: 'Up to 100 characters.' },
  { column: 'last_name', requiredWhen: 'always', votingOnly: false, description: 'Up to 100 characters.' },
  { column: 'job_title', requiredWhen: 'never', votingOnly: false, description: 'Up to 200 characters.' },
  { column: 'linkedin_profile', requiredWhen: 'never', votingOnly: false, description: 'Full LinkedIn profile URL, e.g. https://www.linkedin.com/in/…' },
  { column: 'organization_name', requiredWhen: 'organization', votingOnly: false, description: 'Up to 200 characters. Provide together with the website.' },
  { column: 'organization_website', requiredWhen: 'organization', votingOnly: false, description: 'Full https:// address. Provide together with the name.' },
  {
    column: 'role',
    requiredWhen: 'voting',
    votingOnly: false,
    description: `Allowed values: ${MEMBER_ROLES.map(({ value }) => value).join(', ')}. Not case-sensitive.`,
  },
  { column: 'role_start_date', requiredWhen: 'never', votingOnly: false, description: 'YYYY-MM-DD. Needs a role.' },
  { column: 'role_end_date', requiredWhen: 'never', votingOnly: false, description: 'YYYY-MM-DD, not before the start date. Needs a role.' },
  { column: 'voting_status', requiredWhen: 'voting', votingOnly: true, description: `${MEMBER_IMPORT_VOTING_STATUS_LABELS}. Not case-sensitive.` },
  { column: 'voting_start_date', requiredWhen: 'never', votingOnly: true, description: 'YYYY-MM-DD. Needs a voting status.' },
  { column: 'voting_end_date', requiredWhen: 'never', votingOnly: true, description: 'YYYY-MM-DD, not before the start date. Needs a voting status.' },
  {
    column: 'appointed_by',
    requiredWhen: 'never',
    votingOnly: false,
    description: `Allowed values: ${APPOINTED_BY_OPTIONS.map(({ value }) => value).join(', ')}. Not case-sensitive. Leave blank for the default.`,
  },
];

/** Derive voting-only validation from the same metadata used by the template. */
export const MEMBER_IMPORT_VOTING_COLUMNS = MEMBER_IMPORT_FIELDS.filter(({ votingOnly }) => votingOnly).map(({ column }) => column);

/** Where a pasted row's name came from, as shown in the preview. */
export const MEMBER_IMPORT_NAME_SOURCE_LABELS: Readonly<Record<MemberImportNameSource, string>> = {
  typed: 'Typed',
  account: 'LF account',
  existing_record: 'Existing record',
};

/** Tag label and severity for each import row status. */
export const MEMBER_IMPORT_STATUS_DISPLAY: Readonly<Record<MemberImportRowStatus, { label: string; severity: TagSeverity }>> = {
  ready: { label: 'Ready', severity: 'info' },
  invalid: { label: 'Invalid', severity: 'danger' },
  skipped: { label: 'Skipped', severity: 'secondary' },
  unknown: { label: 'Outcome unknown', severity: 'warn' },
  importing: { label: 'Adding…', severity: 'info' },
  added: { label: 'Added', severity: 'success' },
  failed: { label: 'Failed', severity: 'danger' },
  waiting: { label: 'Pending', severity: 'secondary' },
  not_submitted: { label: 'Not yet submitted', severity: 'secondary' },
};

/**
 * HTTP statuses after which an import sends no further rows: lost session or access, or a missing group.
 * A 429 is not fatal — the import pauses and resumes (GH-5111).
 */
export const MEMBER_IMPORT_FATAL_HTTP_STATUSES: ReadonlySet<number> = new Set([401, 403, 404]);

/** Rows sent per bulk request in a Members-tab CSV import; chunks are sent one at a time (GH-5111). */
export const MEMBER_IMPORT_BULK_CHUNK_SIZE = 25;

/** Most rows committee-service accepts in one bulk member create request (upstream `MaxLength`). */
export const MEMBER_IMPORT_BULK_CHUNK_SIZE_MAX = 100;

/** BFF upstream timeout for one bulk member create request, above the 30 s default. */
export const MEMBER_IMPORT_BULK_TIMEOUT_MS = 60_000;

/** Automatic pauses one import run may take before it stops and leaves rows for a manual retry. */
export const MEMBER_IMPORT_MAX_PAUSES = 3;

/** Backoff before resubmitting rows after a temporary, not-attempted or uncertain outcome, by pause number. */
export const MEMBER_IMPORT_PAUSE_DELAYS_MS = [15_000, 30_000, 60_000] as const;

/** Pause after a 429 whose Retry-After header is unreadable. */
export const MEMBER_IMPORT_RETRY_AFTER_DEFAULT_MS = 60_000;

/** Longest supported automatic pause; longer server deadlines stop recovery instead of being shortened. */
export const MEMBER_IMPORT_RETRY_AFTER_MAX_MS = 120_000;

/** Shortest single automatic pause, so a zero or past Retry-After never resubmits immediately. */
export const MEMBER_IMPORT_RETRY_AFTER_MIN_MS = 1_000;

/** Refetches after an import settles while indexed member totals catch up to the run's confirmed target (#5731). */
export const MEMBER_IMPORT_RECONCILE_MAX_ATTEMPTS = 6;

/** Delay between reconciliation refetches. */
export const MEMBER_IMPORT_RECONCILE_INTERVAL_MS = 400;
