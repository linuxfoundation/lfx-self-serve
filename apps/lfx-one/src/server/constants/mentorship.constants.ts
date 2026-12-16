// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MentorshipAdminMenteeStatusFilter,
  MentorshipAdminMentorStatus,
  MentorshipApplicantTaskStatus,
  MentorshipMenteeStatus,
  MentorshipMentorProgramStatus,
  MentorshipMentorStatus,
  MentorshipProgramStatus,
  MentorshipUpstreamApplicationStatus,
  MentorshipUpstreamProgramMemberStatus,
  MentorshipUpstreamTaskStatus,
} from '@lfx-one/shared/interfaces';

// ---------------------------------------------------------------------------
// Mentorship service — Server-Only Constants
// ---------------------------------------------------------------------------

/** Upstream path that creates (or refreshes) the signed-in user's local mentorship record with a PUT, and reads it with a GET. */
export const MENTORSHIP_BOOTSTRAP_PATH = '/mentorship/v1/me';

/**
 * `req.appSession` key holding a random id for the current login, set by `afterCallback` in `server.ts` on every login and never
 * written afterwards. The mentorship refresh marker is keyed by it, so each login refreshes the mentorship record once.
 */
export const MENTORSHIP_SESSION_LOGIN_ID_KEY = 'mentorshipLoginId';

/**
 * How long a refresh claim blocks another refresh for the same login: long enough to cover an in-flight `PUT /me` (the API
 * client's 30s timeout), and the backoff before a failed refresh is tried again.
 */
export const MENTORSHIP_USER_SYNC_RETRY_MS = 60_000;

/** How long a completed refresh is remembered: express-openid-connect's default absolute session duration, 7 days. */
export const MENTORSHIP_USER_SYNC_DONE_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Most logins the per-replica fallback remembers while Valkey is unavailable; the oldest is dropped first. */
export const MENTORSHIP_USER_SYNC_MEMORY_MAX_ENTRIES = 10_000;

/**
 * The `error` the mentorship service returns with a 401 when the signed-in user has no local
 * record yet. Every authenticated mentorship route except `PUT /me` answers this way until
 * that call has run once for the user.
 */
export const MENTORSHIP_NOT_PROVISIONED_ERROR = 'local user is not provisioned';

/** Upstream path that lists the signed-in user's own `user_profiles` rows (filter with `profile_type`). */
export const MENTORSHIP_ME_PROFILES_PATH = `${MENTORSHIP_BOOTSTRAP_PATH}/profiles`;
export const MENTORSHIP_ME_MENTEE_PROFILE_PATH = `${MENTORSHIP_ME_PROFILES_PATH}/mentee`;
export const MENTORSHIP_ME_MENTOR_PROFILE_PATH = `${MENTORSHIP_ME_PROFILES_PATH}/mentor`;

/** Upstream path that lists the signed-in user's own applications (filter with `role`). */
export const MENTORSHIP_ME_APPLICATIONS_PATH = `${MENTORSHIP_BOOTSTRAP_PATH}/applications`;

/**
 * Upstream path for the signed-in user's own `program_members` rows (filter with `member_type`). A
 * mentor asks to join a program with a POST here and withdraws a request at `/{id}/withdraw`.
 */
export const MENTORSHIP_ME_PROGRAM_MEMBERSHIPS_PATH = `${MENTORSHIP_BOOTSTRAP_PATH}/program-memberships`;

/** Upstream path for the programs the signed-in user administers, with their program-wide counts and `admin_status`. */
export const MENTORSHIP_ME_PROGRAMS_PATH = `${MENTORSHIP_BOOTSTRAP_PATH}/programs`;

/**
 * Upstream projects root. `/{projectUid}/programs` lists every program of the project in any status, with the same rows,
 * order and filters as {@link MENTORSHIP_ME_PROGRAMS_PATH}, and with `include_subprojects=true` its sub-projects' programs
 * too (lfx-mentorship#415). The gateway checks `mentorship_program_creator` on the project: its writers, or its mentorship
 * program admins (lfx-mentorship#398).
 */
export const MENTORSHIP_PROJECTS_PATH = '/mentorship/v1/projects';

/** Upstream path for the published programs the signed-in user is an active mentor of, with their status and program-wide counts. */
export const MENTORSHIP_ME_MENTOR_PROGRAMS_PATH = `${MENTORSHIP_BOOTSTRAP_PATH}/mentor-programs`;

/** Upstream applications collection; an application's tasks live at `/{id}/tasks`. */
export const MENTORSHIP_APPLICATIONS_PATH = '/mentorship/v1/applications';

/** Upstream mentor invites; the invited mentor answers at `/{token}/accept` or `/{token}/decline`. */
export const MENTORSHIP_MENTOR_INVITES_PATH = '/mentorship/v1/mentor-invites';

/**
 * Upstream tasks collection; a mentee changes a task's status at `/{id}/submission`, and a mentor reviews it at `/{id}/review`.
 * A task's submission file is uploaded at `/{id}/file-upload`, read at `/{id}/file-download` and removed at `/{id}/file`.
 */
export const MENTORSHIP_TASKS_PATH = '/mentorship/v1/tasks';

/**
 * Timeout (ms) for a task file upload or download, matching the upstream and gateway transfer timeout, since a 20 MB file
 * can outlast the API client's 30 s default.
 */
export const MENTORSHIP_TASK_FILE_TRANSFER_TIMEOUT_MS = 120_000;

/** Upstream download headers the BFF passes on to the browser. Range support keeps a resumed download working. */
export const MENTORSHIP_TASK_FILE_DOWNLOAD_HEADERS: readonly string[] = [
  'content-type',
  'content-length',
  'content-disposition',
  'cache-control',
  'etag',
  'last-modified',
  'content-range',
  'accept-ranges',
];

/** Of those, the ones that count encoded bytes, so they are dropped when upstream compresses the body that `fetch` decodes. */
export const MENTORSHIP_TASK_FILE_ENCODED_BYTE_HEADERS: readonly string[] = ['content-length', 'content-range', 'accept-ranges'];

/** The one `Range` shape passed upstream, a single byte range; any other is dropped and the whole file is sent. */
export const MENTORSHIP_TASK_FILE_RANGE_PATTERN = /^bytes=(\d{1,15}-\d{0,15}|-\d{1,15})$/;

/**
 * Upstream programs collection. A program's terms live at `/{id}/terms/{termId}` and a term takes
 * applications at `.../applications`; each needs the program's UUID, since the gateway denies a slug.
 */
export const MENTORSHIP_PROGRAMS_PATH = '/mentorship/v1/programs';

/**
 * Statuses of the program submitter read that are expected rather than a fault, so they are logged at debug: 404 (no
 * submitter) and 401/403 (a caller who may open the page but not read its submitter).
 */
export const MENTORSHIP_PROGRAM_SUBMITTER_EXPECTED_STATUSES: readonly number[] = [401, 403, 404];

/** Upstream public mentor profiles; `/{userId}` is one mentor's programs, mentees and counts, keyed by local user id. */
export const MENTORSHIP_MENTORS_PATH = '/mentorship/v1/mentors';

/** Page size for upstream mentorship list reads: the largest `limit` the service accepts. */
export const MENTORSHIP_LIST_PAGE_SIZE = 100;

/** Most pages one upstream mentorship list read follows, so a list that never ends cannot loop forever. */
export const MENTORSHIP_LIST_MAX_PAGES = 50;

/** Most query-service reads one enroll project-picker page spends filling itself when access filtering leaves pages short. */
export const MENTORSHIP_LF_PROJECT_MAX_READS = 5;

/** Largest project-picker page a caller may ask for; a larger `limit` is cut to this, a non-positive one raised to 1. */
export const MENTORSHIP_LF_PROJECT_MAX_LIMIT = 50;

/** Page size for a program's applications: the largest `limit` upstream accepts there, which resets anything above it to 10. */
export const MENTORSHIP_PROGRAM_APPLICATIONS_PAGE_SIZE = 50;

/** Most term task reads the mentor program detail runs at once. */
export const MENTORSHIP_MENTOR_TERM_TASK_READ_CONCURRENCY = 5;

/** Most term task reads the mentee export runs at once. */
export const MENTORSHIP_ADMIN_TERM_TASK_READ_CONCURRENCY = 5;

/** Longest search text the admin reads send upstream; anything longer is cut. */
export const MENTORSHIP_ADMIN_SEARCH_MAX_LENGTH = 100;

/** Most applications one upstream applications read returns; upstream resets a larger `limit` to 10. */
export const MENTORSHIP_ADMIN_APPLICATIONS_MAX_LIMIT = 50;

/** Most rows one upstream tasks or terms read returns; upstream resets a larger `limit` to 20. */
export const MENTORSHIP_ADMIN_TASKS_MAX_LIMIT = 100;
export const MENTORSHIP_ADMIN_TERMS_MAX_LIMIT = 100;

/**
 * How an upstream application status reads on the admin mentee tabs. `hold` is an administrator's hold on an
 * application still under review, so it reads as pending.
 */
export const MENTORSHIP_ADMIN_APPLICATION_STATUS_MAP: Readonly<Record<MentorshipUpstreamApplicationStatus, MentorshipMenteeStatus>> = {
  pending: 'pending',
  hold: 'pending',
  accepted: 'accepted',
  declined: 'declined',
  withdrawn: 'withdrawn',
  graduated: 'graduated',
  dropped_out: 'dropped_out',
  removed: 'removed',
  admin_withdrawn: 'admin_withdrawn',
};

/**
 * The upstream `status` of each admin mentee status filter. Upstream splits `pending` on the prerequisite tasks:
 * `applied` while one is outstanding, `tasks_submitted` once every one is submitted or complete (or there are none).
 */
export const MENTORSHIP_ADMIN_MENTEE_STATUS_FILTER_TO_UPSTREAM: Readonly<Record<MentorshipAdminMenteeStatusFilter, string>> = {
  pending: 'pending',
  applied: 'applied',
  'tasks-completed': 'tasks_submitted',
  accepted: 'accepted',
  declined: 'declined',
  withdrawn: 'withdrawn',
  graduated: 'graduated',
  dropped_out: 'dropped_out',
  removed: 'removed',
  admin_withdrawn: 'admin_withdrawn',
};

/**
 * Upstream application statuses an admin may withdraw on the mentee's behalf; upstream's withdraw-for-mentee takes only
 * `pending`. An accepted mentee's mentorship ends without graduating instead, as `admin_withdrawn` among others. `hold`
 * is a legacy status upstream no longer stores, so its entry is never reached.
 */
export const MENTORSHIP_ADMIN_WITHDRAWABLE_STATUSES: readonly MentorshipUpstreamApplicationStatus[] = ['pending', 'hold'];

/**
 * How a program's own status reads on its page when the program is not published. A published program reads its
 * status from its terms (`mentorshipPublishedProgramStatus`). The header route has no `admin_status`, so the BFF maps
 * the status itself; any other value reads as pending review and is flagged as unknown.
 */
export const MENTORSHIP_ADMIN_UNPUBLISHED_PROGRAM_STATUS: Readonly<Record<string, MentorshipProgramStatus>> = {
  pending: 'pending-review',
  rejected: 'rejected',
  hidden: 'hidden',
};

/**
 * How upstream groups a published program by its terms, as the BFF shows it: the published values of the admin list's
 * `admin_status` and the mentor list's `status`.
 */
export const MENTORSHIP_PUBLISHED_PROGRAM_STATUS_BY_UPSTREAM: Readonly<Record<string, MentorshipMentorProgramStatus>> = {
  accepting: 'accepting',
  in_progress: 'in-progress',
  upcoming: 'upcoming',
  completed: 'completed',
};

/** Upstream `admin_status` of an administered program, as the BFF shows it. Upstream groups the program status with its terms. */
export const MENTORSHIP_ADMIN_PROGRAM_STATUS_BY_UPSTREAM: Readonly<Record<string, MentorshipProgramStatus>> = {
  ...MENTORSHIP_PUBLISHED_PROGRAM_STATUS_BY_UPSTREAM,
  pending_review: 'pending-review',
  rejected: 'rejected',
  hidden: 'hidden',
};

/**
 * How an upstream program member status reads on the admin Mentors tab. Upstream stores an accepted mentor as `approved`.
 */
export const MENTORSHIP_ADMIN_MENTOR_STATUS_MAP: Readonly<Record<string, MentorshipAdminMentorStatus>> = {
  requested: 'requested',
  pending: 'pending',
  invited: 'invited',
  approved: 'approved',
  declined: 'declined',
  withdrawn: 'withdrawn',
};

/** Application statuses a mentor's program counts as its mentees. */
export const MENTORSHIP_MENTOR_PROGRAM_MENTEE_STATUSES: readonly MentorshipUpstreamApplicationStatus[] = ['accepted', 'graduated'];

/** Most application task reads the mentee applications read, and the mentor program detail's fallback, run at once. */
export const MENTORSHIP_MENTEE_TASK_READ_CONCURRENCY = 5;

/** Most applications one task create reads and writes at once; upstream has no batch create. */
export const MENTORSHIP_TASK_CREATE_CONCURRENCY = 3;

/**
 * How an application's status reads on a mentor's program detail. `hold` is an administrator's hold on an
 * application still under review, so the mentor sees it as pending.
 */
export const MENTORSHIP_MENTOR_PROGRAM_APPLICATION_STATUS_MAP: Readonly<Record<MentorshipUpstreamApplicationStatus, MentorshipMenteeStatus>> = {
  pending: 'pending',
  hold: 'pending',
  accepted: 'accepted',
  declined: 'declined',
  withdrawn: 'withdrawn',
  graduated: 'graduated',
  dropped_out: 'dropped_out',
  removed: 'removed',
  admin_withdrawn: 'admin_withdrawn',
};

/** How an upstream task status reads on a mentor's program detail. */
export const MENTORSHIP_MENTOR_PROGRAM_TASK_STATUS_MAP: Readonly<Record<MentorshipUpstreamTaskStatus, MentorshipApplicantTaskStatus>> = {
  incomplete: 'pending',
  in_progress: 'in-progress',
  submitted: 'submitted',
  complete: 'completed',
};

/** How a task status an admin or mentor picks is written upstream: the reverse of `MENTORSHIP_MENTOR_PROGRAM_TASK_STATUS_MAP`. */
export const MENTORSHIP_TASK_STATUS_TO_UPSTREAM: Readonly<Record<MentorshipApplicantTaskStatus, MentorshipUpstreamTaskStatus>> = {
  pending: 'incomplete',
  'in-progress': 'in_progress',
  submitted: 'submitted',
  completed: 'complete',
};

/** Application statuses whose tasks the mentee views track; every other status is a past application. */
export const MENTORSHIP_MENTEE_TASK_TRACKED_STATUSES: readonly MentorshipUpstreamApplicationStatus[] = ['pending', 'accepted', 'graduated'];

/** Application History lists these statuses first, in this order; every other status follows. */
export const MENTORSHIP_MENTEE_HISTORY_STATUS_ORDER: readonly MentorshipUpstreamApplicationStatus[] = ['graduated', 'accepted', 'pending'];

/**
 * How a mentor's own program membership status reads on their request list. `requested` is the
 * mentor's own ask and `pending` an administrator's hold, so both are still waiting on the program,
 * and `approved` is an accepted mentor. `invited` is left out: an invitation is not a
 * request the mentor raised, so those rows are listed as invitations instead.
 */
export const MENTORSHIP_MENTOR_REQUEST_STATUS_MAP: Readonly<Partial<Record<MentorshipUpstreamProgramMemberStatus, MentorshipMentorStatus>>> = {
  requested: 'pending',
  pending: 'pending',
  approved: 'approved',
  declined: 'declined',
  withdrawn: 'withdrawn',
};
