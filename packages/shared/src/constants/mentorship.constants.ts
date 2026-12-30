// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MentorshipApplicantDisplayStatus,
  MentorshipApplicantTaskStatus,
  MentorshipCurrentMenteeAction,
  MentorshipMenteeStatus,
  MentorshipMentorStatus,
  MentorshipProgramDecisionStatus,
  MentorshipProgramReviewDecision,
  MentorshipUpstreamProgramStatus,
} from '../interfaces/mentorship.interface';
import type {
  MentorshipAdminDecisionOutcome,
  MentorshipAdminDecisionRefusal,
  MentorshipAdminDecisionStatus,
  MentorshipAdminMenteeStatusFilter,
  MentorshipAdminMenteeTab,
  MentorshipAdminMentorAction,
  MentorshipAdminMentorStatus,
  MentorshipAdminProgramTabCounts,
  MentorshipEndMentorshipReason,
  MentorshipProgramsResponse,
  MentorshipProgramStatus,
  MentorshipTermRowStatus,
  MentorshipUpstreamReasonMessage,
} from '../interfaces/mentorship-admin.interface';

/**
 * How long after the end of a deadline date's UTC day the deadline closes: 12 hours, until the date has ended in UTC−12, the
 * last timezone on Earth, so a mentee anywhere can work through the whole date (linuxfoundation/lfx-mentorship#536). It
 * applies to task due dates and term application windows, as upstream closes the window at the same instant.
 */
export const MENTORSHIP_DEADLINE_GRACE_MS = 12 * 60 * 60 * 1000;

/**
 * Allowed program statuses, in the order the admin filter dropdown renders them.
 */
export const MENTORSHIP_PROGRAM_STATUSES = ['accepting', 'in-progress', 'upcoming', 'pending-review', 'completed', 'rejected', 'hidden'] as const;

/** Human-readable labels for each program status (used by badge + filter). */
export const MENTORSHIP_PROGRAM_STATUS_LABELS: Record<MentorshipProgramStatus, string> = {
  accepting: 'Accepting',
  'in-progress': 'In Progress',
  upcoming: 'Upcoming',
  'pending-review': 'Pending Review',
  completed: 'Completed',
  rejected: 'Rejected',
  hidden: 'Hidden',
};

/**
 * Tailwind classes for the program-status badge on the admin card.
 * Keep the shape identical to `CROWDFUNDING`'s per-status badge classes so a
 * future shared status-pill component can consume both maps unchanged.
 */
export const MENTORSHIP_PROGRAM_STATUS_BADGE_CLASSES: Record<MentorshipProgramStatus, string> = {
  accepting: 'bg-emerald-100 text-emerald-700',
  'in-progress': 'bg-blue-100 text-blue-700',
  upcoming: 'bg-violet-100 text-violet-700',
  'pending-review': 'bg-amber-100 text-amber-700',
  completed: 'bg-gray-100 text-gray-600',
  rejected: 'bg-red-100 text-red-700',
  hidden: 'bg-slate-100 text-slate-600',
};

/** Deterministic avatar-tile palette cycled by (title.charCodeAt(0) % length). */
export const MENTORSHIP_PROGRAM_AVATAR_PALETTE: string[] = [
  'rounded-xl bg-blue-100 !text-blue-700',
  'rounded-xl bg-violet-100 !text-violet-700',
  'rounded-xl bg-emerald-100 !text-emerald-700',
  'rounded-xl bg-amber-100 !text-amber-700',
  'rounded-xl bg-rose-100 !text-rose-700',
  'rounded-xl bg-indigo-100 !text-indigo-700',
];

export const EMPTY_MENTORSHIP_PROGRAMS_RESPONSE: MentorshipProgramsResponse = {
  data: [],
  total: 0,
};

/** Admin program-list page size. Passed as `limit` on `GET /api/mentorship/admin/programs`. */
export const MENTORSHIP_PROGRAM_PAGE_SIZE = 12;

/** Most programs one `GET /api/mentorship/admin/programs` page may return; the BFF rejects a larger `limit`. */
export const MENTORSHIP_PROGRAMS_MAX_LIMIT = 50;

/** The Me lens Admin program list; a program's page is `/{programId}` under it and the enroll wizard is `/enroll`. */
export const MENTORSHIP_ADMIN_PATH = '/mentorship/admin';
/** The mentor's My Programs list; one program's page is this plus its id. */
export const MENTORSHIP_MENTOR_PROGRAMS_PATH = '/mentorship/mentor/programs';

/** The Project lens Mentorship Programs list (lfx-mentorship#398), laid out like {@link MENTORSHIP_ADMIN_PATH}. */
export const MENTORSHIP_PROJECT_PROGRAMS_PATH = '/project/mentorship';

/** The Foundation lens Mentorship Programs list: the foundation's programs and its sub-projects', laid out like the Project lens's. */
export const MENTORSHIP_FOUNDATION_PROGRAMS_PATH = '/foundation/mentorship';

export const MENTORSHIP_ADMIN_PROGRAMS_EMPTY_MESSAGE = 'Enroll a program to get started.';
export const MENTORSHIP_PROJECT_PROGRAMS_TITLE = 'Mentorship Programs';
export const MENTORSHIP_PROJECT_PROGRAMS_EMPTY_MESSAGE = 'This project has no mentorship programs yet.';
export const MENTORSHIP_FOUNDATION_PROGRAMS_EMPTY_MESSAGE = 'This foundation and its projects have no mentorship programs yet.';
export const MENTORSHIP_PROJECT_PROGRAMS_NO_ACCESS_TITLE = 'No access to this project’s programs';
export const MENTORSHIP_PROJECT_PROGRAMS_NO_ACCESS_MESSAGE = 'You need Manage access on this project to see its mentorship programs.';
export const MENTORSHIP_FOUNDATION_PROGRAMS_NO_ACCESS_TITLE = 'No access to this foundation’s programs';
export const MENTORSHIP_FOUNDATION_PROGRAMS_NO_ACCESS_MESSAGE =
  'You need Manage access on this foundation to see the mentorship programs of it and its projects.';

/** The two mentee tabs of an admin program page; `type` on `GET /api/mentorship/admin/programs/:programId/mentees`. */
export const MENTORSHIP_ADMIN_MENTEE_TABS = ['current', 'past'] as const;

/** Admin mentee tab page size. Passed as `limit` on `GET /api/mentorship/admin/programs/:programId/mentees`. */
export const MENTORSHIP_ADMIN_MENTEES_PAGE_SIZE = 10;

/** Most mentees one `GET /api/mentorship/admin/programs/:programId/mentees` page may return; the BFF rejects a larger `limit`. */
export const MENTORSHIP_ADMIN_MENTEES_MAX_LIMIT = 50;

/** Pause after the last keystroke before the Current Mentees search is sent upstream. */
export const MENTORSHIP_ADMIN_MENTEES_SEARCH_DEBOUNCE_MS = 300;

/** Shown in a tab count badge whose read failed. */
export const MENTORSHIP_ADMIN_COUNT_UNAVAILABLE_LABEL = '–';

export const MENTORSHIP_ADMIN_MENTEES_LOAD_ERROR_MESSAGE = 'We could not load the mentees. Try again.';
export const MENTORSHIP_ADMIN_TASKS_LOAD_ERROR_MESSAGE = 'We could not load the tasks. Try again.';
export const MENTORSHIP_ADMIN_PROGRAM_LOAD_ERROR_MESSAGE = 'We could not load this program. Try again.';
export const MENTORSHIP_ADMIN_PROGRAM_NO_ACCESS_TITLE = 'No access to this program';
export const MENTORSHIP_ADMIN_PROGRAM_NO_ACCESS_MESSAGE = 'You do not have permission to manage this program.';

/** Attendance types an admin picks when accepting an application; `attendance_type` upstream. */
export const MENTORSHIP_ATTENDANCE_TYPES = ['full_time', 'part_time'] as const;

/**
 * Statuses that end an accepted mentee's mentorship without graduating them, one per answer to "Why did the mentee not
 * graduate?". Each needs a note with the reason. `declined` is for a mentee accepted by mistake.
 */
export const MENTORSHIP_END_MENTORSHIP_STATUSES = ['dropped_out', 'removed', 'admin_withdrawn', 'declined'] as const;

/**
 * Statuses an admin may set through `PATCH …/applications/:applicationId/status`; Withdraw has its own route. `pending`
 * re-opens a declined or withdrawn application.
 */
export const MENTORSHIP_ADMIN_DECISION_STATUSES = ['pending', 'accepted', 'declined', 'graduated', 'dropped_out', 'removed', 'admin_withdrawn'] as const;

/** The statuses an admin must give a note for, whatever the application's current status. */
export const MENTORSHIP_ADMIN_NOTE_REQUIRED_STATUSES: readonly MentorshipAdminDecisionStatus[] = ['dropped_out', 'removed', 'admin_withdrawn'];

/**
 * The answers of the End without graduating dialog, in option order. Only Dropped out and Removed stop the mentee
 * applying to another mentorship, as graduating does (upstream `checkMenteeAvailable`). Upstream emails the mentee for
 * Withdrawn by admin (the withdrawn email) and Declined (the decline email) only.
 */
export const MENTORSHIP_ADMIN_END_MENTORSHIP_REASONS: readonly MentorshipEndMentorshipReason[] = [
  { status: 'dropped_out', reason: 'The mentee left or stopped responding', canApplyAgain: false, emailsMentee: false },
  { status: 'removed', reason: 'We asked the mentee to stop due to poor performance', canApplyAgain: false, emailsMentee: false },
  { status: 'admin_withdrawn', reason: "A reason outside the mentee's control", canApplyAgain: true, emailsMentee: true },
  { status: 'declined', reason: 'The mentee was accepted by mistake', canApplyAgain: true, emailsMentee: true },
];

/** Character cap on the optional additional note of the End without graduating dialog. */
export const MENTORSHIP_ADMIN_END_MENTORSHIP_ADDITIONAL_NOTE_MAX = 500;

/**
 * Character cap on the note sent with a status change, which upstream appends to the reviewer note: room for the longest
 * End without graduating reason, a space, and the additional note. Kept well under `MENTORSHIP_MENTEE_NOTE_MAX` so the
 * note it grows stays editable.
 */
export const MENTORSHIP_ADMIN_STATUS_NOTE_MAX =
  Math.max(...MENTORSHIP_ADMIN_END_MENTORSHIP_REASONS.map((option) => option.reason.length)) + 1 + MENTORSHIP_ADMIN_END_MENTORSHIP_ADDITIONAL_NOTE_MAX;

export const MENTORSHIP_ATTENDANCE_TYPE_LABELS: Record<(typeof MENTORSHIP_ATTENDANCE_TYPES)[number], string> = {
  full_time: 'Full time',
  part_time: 'Part time',
};

/** Shown when a decision hits a 409: the application moved on, so the list reloads. */
export const MENTORSHIP_ADMIN_APPLICATION_CHANGED_MESSAGE = 'This application changed. The list has been refreshed.';
/** Shown when an accept hits a 422 whose reason `MENTORSHIP_ADMIN_DECISION_REFUSED_REASONS` does not know. */
export const MENTORSHIP_ADMIN_ACCEPT_REFUSED_MESSAGE =
  "This application can't be accepted: the program is hidden, the term is closed, or the mentee is already accepted in another mentorship.";
/** Graduate confirmation warning; `{count}` is the number of tasks not yet Submitted or Completed. */
export const MENTORSHIP_ADMIN_GRADUATE_TASK_WARNING_TEMPLATE = "{count} tasks aren't Submitted or Completed.";
export const MENTORSHIP_ADMIN_GRADUATE_TASK_WARNING_SINGULAR_TEMPLATE = "{count} task isn't Submitted or Completed.";

/** Copy of the Current Mentees decision dialogs and toasts. */
export const MENTORSHIP_ADMIN_ACCEPT_DIALOG_HEADER = 'Accept Application';
export const MENTORSHIP_ADMIN_ACCEPT_ATTENDANCE_LABEL = 'Attendance type';
export const MENTORSHIP_ADMIN_ACCEPT_ATTENDANCE_REQUIRED_MESSAGE = 'Choose an attendance type to accept the application.';
export const MENTORSHIP_ADMIN_DECLINE_CONFIRM_MESSAGE = 'Decline this application? The mentee is told it was declined.';
export const MENTORSHIP_ADMIN_WITHDRAW_CONFIRM_MESSAGE = "Withdraw this application on the mentee's behalf?";
export const MENTORSHIP_ADMIN_GRADUATE_CONFIRM_MESSAGE = 'Graduate this mentee?';
export const MENTORSHIP_ADMIN_UNDO_GRADUATION_CONFIRM_MESSAGE =
  'Undo this graduation? The mentee goes back to Accepted and no email is sent. Their graduation email has already gone out.';
/** Shown when Undo graduation hits a 422 whose reason `MENTORSHIP_ADMIN_DECISION_REFUSED_REASONS` does not know. */
export const MENTORSHIP_ADMIN_UNDO_GRADUATION_REFUSED_MESSAGE =
  "This graduation can't be undone: the program is hidden, the term is closed, or the mentee is already accepted in another mentorship.";
export const MENTORSHIP_ADMIN_END_MENTORSHIP_DIALOG_HEADER = 'End Without Graduating';
export const MENTORSHIP_ADMIN_END_MENTORSHIP_REASON_LABEL = 'Why did the mentee not graduate?';
export const MENTORSHIP_ADMIN_END_MENTORSHIP_REASON_REQUIRED_MESSAGE = 'Choose a reason to continue.';
export const MENTORSHIP_ADMIN_END_MENTORSHIP_NOTE_LABEL = 'Additional note';
export const MENTORSHIP_ADMIN_END_MENTORSHIP_NOTE_HINT =
  "Optional. The reason is added to the private note, followed by this note. Don't include health or family details: the program's mentors can read this note.";
export const MENTORSHIP_ADMIN_END_MENTORSHIP_CAN_APPLY_AGAIN = 'Can apply again';
export const MENTORSHIP_ADMIN_END_MENTORSHIP_CANNOT_APPLY_AGAIN = "Can't apply again";
export const MENTORSHIP_ADMIN_END_MENTORSHIP_EMAILS_MENTEE = 'Mentee is emailed';
export const MENTORSHIP_ADMIN_END_MENTORSHIP_NO_EMAIL = 'No email';
/** Undo confirmation on a mentorship ended without graduating; `{status}` is the status label, such as "Dropped out". */
export const MENTORSHIP_ADMIN_UNDO_END_CONFIRM_TEMPLATE = 'Undo "{status}"? The mentee goes back to Accepted and no email is sent.';
/** Shown when Undo on an ended mentorship hits a 422 whose reason `MENTORSHIP_ADMIN_DECISION_REFUSED_REASONS` does not know. */
export const MENTORSHIP_ADMIN_UNDO_END_REFUSED_MESSAGE =
  "This mentee can't go back to Accepted: the program is hidden, the term is closed, or the mentee is already accepted in another mentorship.";
export const MENTORSHIP_ADMIN_REOPEN_CONFIRM_MESSAGE = 'Re-open this application? It goes back to review, and no email is sent.';
/** Shown when Re-open hits a 409: the application changed, or the mentee has since applied to the term again. */
export const MENTORSHIP_ADMIN_REOPEN_CONFLICT_MESSAGE =
  "This application can't be re-opened: it changed, or the mentee has applied to this term again. The list has been refreshed.";
/** Shown when Re-open hits a 422 whose reason `MENTORSHIP_ADMIN_DECISION_REFUSED_REASONS` does not know. */
export const MENTORSHIP_ADMIN_REOPEN_REFUSED_MESSAGE =
  "This application can't be re-opened: the program is hidden, the term is closed, or the mentee already has three applications under review.";
export const MENTORSHIP_ADMIN_DECLINE_BY_TERM_HEADER = 'Decline by Term';
export const MENTORSHIP_ADMIN_DECLINE_BY_TERM_MESSAGE = "Decline every pending application in the term you pick. Accepted mentees aren't affected.";
export const MENTORSHIP_ADMIN_DECLINE_BY_TERM_NO_TERMS_MESSAGE = 'There is no open term to decline applications in.';
export const MENTORSHIP_ADMIN_DECLINE_BY_TERM_TERM_LABEL = 'Term';
export const MENTORSHIP_ADMIN_DECLINE_BY_TERM_REQUIRED_MESSAGE = 'Choose a term to continue.';
export const MENTORSHIP_ADMIN_DECLINE_BY_TERM_CONFIRM_TEMPLATE = 'Decline all pending applications in {term}? You can re-open them only one at a time.';
/** `{count}` is the number of applications the bulk decline reported. */
export const MENTORSHIP_ADMIN_DECLINE_BY_TERM_DONE_TEMPLATE = '{count} applications declined';
export const MENTORSHIP_ADMIN_DECLINE_BY_TERM_DONE_SINGULAR_TEMPLATE = '1 application declined';
export const MENTORSHIP_ADMIN_DECISION_DONE_MESSAGES = {
  accepted: 'Application accepted',
  declined: 'Application declined',
  withdrawn: 'Application withdrawn',
  graduated: 'Mentee graduated',
  ungraduated: 'Graduation undone',
  reopened: 'Application re-opened',
  dropped_out: 'Mentee marked Dropped out',
  removed: 'Mentee marked Removed',
  admin_withdrawn: 'Mentee marked Withdrawn by admin',
  restored: 'Mentee back to Accepted',
} as const;
export const MENTORSHIP_ADMIN_DECISION_FAILED_MESSAGE = "The change couldn't be saved. Please try again.";
export const MENTORSHIP_ADMIN_DECISION_IN_FLIGHT_MESSAGE = 'Another change is still being saved. Try again in a moment.';

/**
 * Why the mentorship service refused a decision with a 422, matched against its error text (`lfx-mentorship`
 * `ApplicationRepository.Update`: the term-open and `checkMenteeAvailable` checks on an accept, the term-open and
 * pending-limit checks on a re-open, and `checkApplicationProgramNotHidden` on any move to pending, accepted or
 * graduated). One 422 status covers all of them, so the toast names the one upstream gave. The first entry whose
 * `match` the text contains wins. "three" is upstream's `models.MaxPendingMenteeApplications`, also stated in
 * `MENTORSHIP_ADMIN_REOPEN_REFUSED_MESSAGE` and the mentorship user docs: change them together.
 */
export const MENTORSHIP_ADMIN_DECISION_REFUSED_REASONS: readonly MentorshipUpstreamReasonMessage[] = [
  { match: 'already holds an accepted mentorship', message: 'the mentee is still accepted in another mentorship.' },
  { match: 'not open for this term', message: 'the term is closed.' },
  { match: 'program is hidden', message: 'the program is hidden. Unhide it, then try again.' },
  { match: 'applications under review', message: 'the mentee already has three applications under review.' },
];

/**
 * The decisions upstream can refuse with a 422, and how their toast reads. Decline and Withdraw are absent: upstream
 * has no 422 for them, so any 422 there gets `MENTORSHIP_ADMIN_DECISION_FAILED_MESSAGE`. Graduate's only known 422 is
 * a hidden program, so an unknown one keeps the generic copy.
 */
export const MENTORSHIP_ADMIN_DECISION_REFUSALS: Readonly<Partial<Record<MentorshipAdminDecisionOutcome, MentorshipAdminDecisionRefusal>>> = {
  accepted: { lead: "This application can't be accepted:", fallback: MENTORSHIP_ADMIN_ACCEPT_REFUSED_MESSAGE },
  graduated: { lead: "This mentee can't be graduated:", fallback: MENTORSHIP_ADMIN_DECISION_FAILED_MESSAGE },
  ungraduated: { lead: "This graduation can't be undone:", fallback: MENTORSHIP_ADMIN_UNDO_GRADUATION_REFUSED_MESSAGE },
  restored: { lead: "This mentee can't go back to Accepted:", fallback: MENTORSHIP_ADMIN_UNDO_END_REFUSED_MESSAGE },
  reopened: { lead: "This application can't be re-opened:", fallback: MENTORSHIP_ADMIN_REOPEN_REFUSED_MESSAGE },
};

/**
 * Download by Status on Current and Past Mentees: one CSV of the tab's applications (open terms for Current, closed
 * for Past), for one status or all. The header row, in column order; the BFF writes each row in the same order.
 */
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_COLUMNS = ['Name', 'Email', 'Status', 'Term', 'Tasks Submitted', 'Applied On', 'Updated On'] as const;
/** Column for a prerequisite task with a file but no name; upstream requires a name, so this is only a guard. */
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_UNNAMED_TASK_COLUMN = 'Prerequisite';
/**
 * The page a mentee export's file link opens, with the task id after it: it sends a signed-out reader to sign in, then
 * reads the file through the access check that View and Download use, and like View shows a PDF or text file in the
 * tab and downloads any other type (lfx-mentorship#530).
 */
export const MENTORSHIP_TASK_FILE_PAGE_PATH = '/mentorship/files';
/** The menu entry that downloads every status. */
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_ALL_LABEL = 'All';
/** File name stem per tab; the BFF adds the status (or `all`) and `.csv`. */
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_FILE_PREFIXES: Record<MentorshipAdminMenteeTab, string> = {
  current: 'current-mentees',
  past: 'past-mentees',
};
/** Saved under this name when the response names no file; the BFF always sends one. */
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_FALLBACK_NAME = 'mentees.csv';
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_EMPTY_SUMMARY = 'Nothing to download';
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_EMPTY_MESSAGES: Record<MentorshipAdminMenteeTab, string> = {
  current: 'No current mentees have this status.',
  past: 'No past mentees have this status.',
};
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_ERROR_SUMMARY = "Couldn't download mentees";
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_ERROR_MESSAGE = 'The download failed. Please try again.';
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_FORBIDDEN_MESSAGE = "You don't have access to this program's mentees.";
/** Set by the BFF, to the number of rows the file holds, when the export stopped at its page cap with more mentees left out. */
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_TRUNCATED_HEADER = 'X-Export-Truncated';
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_TRUNCATED_SUMMARY = 'Download incomplete';
/** `{count}` is the number of rows the file holds. */
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_TRUNCATED_TEMPLATE =
  'The file holds only the first {count} mentees: this program has more than one download can include.';
/** Set by the BFF to `true` when a term's task read stopped at its page cap, so some file link cells may be empty. */
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_FILE_LINKS_TRUNCATED_HEADER = 'X-Export-File-Links-Truncated';
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_FILE_LINKS_TRUNCATED_SUMMARY = 'Some file links are missing';
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_FILE_LINKS_TRUNCATED_MESSAGE =
  "A term has more tasks than one download can read, so some mentees' file links were left out. Their files are still on the program page.";
export const MENTORSHIP_ADMIN_MENTEES_EXPORT_TOAST_LIFE = 5000;

/** Copy of the reviewer-note save toasts on Current Mentees. */
export const MENTORSHIP_ADMIN_NOTE_SAVE_SUCCESS_SUMMARY = 'Note saved';
export const MENTORSHIP_ADMIN_NOTE_CLEAR_SUCCESS_SUMMARY = 'Note cleared';
export const MENTORSHIP_ADMIN_NOTE_SAVE_ERROR_SUMMARY = 'Could not save the note';
export const MENTORSHIP_ADMIN_NOTE_SAVE_ERROR_FALLBACK = 'Something went wrong. Please try again.';
export const MENTORSHIP_ADMIN_NOTE_TOAST_LIFE = 5000;

/** Note save failures with their own copy, keyed by the BFF's status: a 403 is a lost admin role, a 404 an application that is gone. */
export const MENTORSHIP_ADMIN_NOTE_SAVE_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  403: 'You can no longer edit notes on this program. Refresh the page and try again.',
  404: 'This application no longer exists. Refresh the page and try again.',
};

/** Task create toasts on the admin and mentor program details: their copy and how long they stay up (ms). */
export const MENTORSHIP_TASK_CREATE_SUCCESS_SUMMARY = 'Task created';
export const MENTORSHIP_TASK_CREATE_PARTIAL_SUMMARY = 'Some tasks were not created';
export const MENTORSHIP_TASK_CREATE_ERROR_SUMMARY = 'Could not create the task';
export const MENTORSHIP_TASK_CREATE_TOAST_LIFE = 5000;

/**
 * Shown when the create failed without a status of its own, such as a timeout or a 5xx. The task may still have
 * been created upstream, whose create is not idempotent, so the copy sends the caller to the row, not to a retry.
 */
export const MENTORSHIP_TASK_CREATE_ERROR_FALLBACK = "The task may not have been created. Check the mentee's row before trying again.";

/**
 * Most applications one task create request takes, so one request cannot fan out without bound. The app sends a
 * larger group in batches of this size.
 */
export const MENTORSHIP_TASK_CREATE_MAX_APPLICATIONS = 100;

/**
 * Single-mentee task create failures with their own copy, keyed by the BFF's status: a 400 is a mentee no longer
 * accepted, a 403 a caller who no longer mentors or administers the program, a 404 an application that is gone.
 */
export const MENTORSHIP_TASK_CREATE_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  400: 'This mentee can no longer be given tasks. Refresh the page and try again.',
  403: 'You can no longer create tasks on this program. Refresh the page and try again.',
  404: 'This application no longer exists. Refresh the page and try again.',
};

/** Task edit and status-change toasts on the admin and mentor program details: their copy and how long they stay up (ms). */
export const MENTORSHIP_TASK_UPDATE_ERROR_SUMMARY = 'Could not update the task';
export const MENTORSHIP_TASK_UPDATE_ERROR_FALLBACK = 'Something went wrong. The task was not changed. Please try again.';
export const MENTORSHIP_TASK_UPDATE_SUCCESS_SUMMARY = 'Task updated';
export const MENTORSHIP_TASK_UPDATE_TOAST_LIFE = 5000;

/**
 * Task update failures with their own copy, keyed by the BFF's status: a 400 is a submitted task that requires a file with none uploaded
 * (upstream's guard; shown only for a change that can trip it), a 403 a caller who no longer mentors or administers the program (or the
 * task's own assignee), a 404 a task that is gone.
 */
export const MENTORSHIP_TASK_UPDATE_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  400: 'A task that requires a file can only be submitted once a file has been uploaded for it.',
  403: 'You can no longer edit tasks on this program. Refresh the page and try again.',
  404: 'This task no longer exists. Refresh the page and try again.',
};

/** Task file downloads, for the mentee and the task's reviewers (its mentors and program admins). */
export const MENTORSHIP_TASK_FILE_DOWNLOAD_ERROR_SUMMARY = 'Could not download the file';
export const MENTORSHIP_TASK_FILE_DOWNLOAD_ERROR_FALLBACK = 'We could not download this file right now. Please try again.';
export const MENTORSHIP_TASK_FILE_DOWNLOAD_TOAST_LIFE = 5000;
/** Saved under this name when the response names no file; upstream always sends one. */
export const MENTORSHIP_TASK_FILE_DOWNLOAD_FALLBACK_NAME = 'submission';

/** Download failures with their own copy, keyed by the BFF's status. A 503 means object storage is not configured upstream. */
export const MENTORSHIP_TASK_FILE_DOWNLOAD_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  403: 'You do not have access to this file.',
  404: 'This file is no longer available. Refresh the page and try again.',
  503: 'File downloads are unavailable right now. Please try again later.',
};

/** Task file View: opens a PDF or plain-text file in a new tab, and saves any other type (DOC, DOCX) instead. */
export const MENTORSHIP_TASK_FILE_VIEW_LABEL = 'View';
export const MENTORSHIP_TASK_FILE_VIEW_ERROR_SUMMARY = 'Could not open the file';
export const MENTORSHIP_TASK_FILE_VIEW_ERROR_FALLBACK = 'We could not open this file right now. Please try again.';
export const MENTORSHIP_TASK_FILE_VIEW_DOWNLOADED_SUMMARY = 'File downloaded';
export const MENTORSHIP_TASK_FILE_VIEW_DOWNLOADED_DETAIL = 'This file type cannot be previewed in the browser, so it was downloaded instead.';
/**
 * The type a viewable file is opened as, keyed by the response's type and by the file name's extension. The bytes are
 * always re-typed to one of these: a `blob:` URL runs with this page's origin, so no other type may ever be opened.
 * Text is always opened as UTF-8 on purpose: upstream stores a text file only when its bytes are valid UTF-8 (uploads
 * and migrated legacy files alike), so a declared charset is never needed and is not trusted.
 */
export const MENTORSHIP_TASK_FILE_VIEW_TYPES: Readonly<Record<string, string>> = {
  'application/pdf': 'application/pdf',
  '.pdf': 'application/pdf',
  'text/plain': 'text/plain;charset=utf-8',
  '.txt': 'text/plain;charset=utf-8',
};
/** A response type that says nothing about the file, so its extension decides. */
export const MENTORSHIP_TASK_FILE_GENERIC_CONTENT_TYPE = 'application/octet-stream';
/** How long a viewed file's `blob:` URL is kept, so the new tab has time to load it before it is revoked. */
export const MENTORSHIP_TASK_FILE_VIEW_URL_LIFE_MS = 60_000;

/**
 * Toast `summary` shown by every mentorship register form when submit is blocked by
 * client-side validation. Shared so a copy change lands on both mentor and mentee forms
 * without one drifting away from the other — the same reuse pattern `SkillsPickerComponent`
 * and `TermsAcknowledgementComponent` follow for their labels.
 */
export const MENTORSHIP_REGISTER_WARN_SUMMARY = 'Check your registration';

/**
 * Failure-banner copy both register forms share, keyed by `MentorshipRegisterSubmitFailureKind`. The
 * profile-exists and ineligible messages are role-specific and live with each role's constants.
 */
export const MENTORSHIP_REGISTER_ERROR_CONFLICT = 'Your profile is in conflict with an existing record. Refresh the page and try again.';
export const MENTORSHIP_REGISTER_ERROR_READ_ONLY = 'You are viewing as another user, so registration is read-only.';
export const MENTORSHIP_REGISTER_ERROR_FALLBACK = 'We could not save your registration. Please try again in a moment.';

/** Ceilings every mentor and mentee skill list is held to, in the browser and the BFF. */
export const MENTORSHIP_SKILLS_MAX_ITEMS = 100;
export const MENTORSHIP_SKILL_MAX_LENGTH = 300;
export const MENTORSHIP_SKILLS_LIMIT_MESSAGE = `You can add up to ${MENTORSHIP_SKILLS_MAX_ITEMS} skills of up to ${MENTORSHIP_SKILL_MAX_LENGTH} characters each.`;
export const MENTORSHIP_TECHNOLOGIES_LIMIT_MESSAGE = `You can add up to ${MENTORSHIP_SKILLS_MAX_ITEMS} technologies of up to ${MENTORSHIP_SKILL_MAX_LENGTH} characters each.`;

/**
 * Most rows one `GET .../mentors` or `GET .../terms` page may return. The BFF rejects a larger `limit` and caps
 * its upstream read here too, since upstream resets a larger `limit` to 50.
 */
export const MENTORSHIP_ADMIN_MANAGEMENT_MAX_LIMIT = 50;

/** Most `GET .../terms` pages the Terms tab follows to read every term, so a list that never ends cannot loop forever. */
export const MENTORSHIP_ADMIN_TERMS_MAX_PAGES = 20;

/** Admin Mentors and Terms tab page size. Passed as `limit` on `GET .../mentors` and `GET .../terms`. */
export const MENTORSHIP_ADMIN_MANAGEMENT_PAGE_SIZE = 10;

export const MENTORSHIP_ADMIN_MENTORS_LOAD_ERROR_MESSAGE = 'We could not load the mentors. Try again.';
export const MENTORSHIP_ADMIN_TERMS_LOAD_ERROR_MESSAGE = 'We could not load the terms. Try again.';
export const MENTORSHIP_ADMIN_TERM_CREATED_MESSAGE = 'Term created.';
export const MENTORSHIP_ADMIN_TERM_UPDATED_MESSAGE = 'Term updated.';
export const MENTORSHIP_ADMIN_TERM_CLOSED_MESSAGE = 'Term closed.';
export const MENTORSHIP_ADMIN_TERM_REOPENED_MESSAGE = 'Term re-opened.';
export const MENTORSHIP_ADMIN_TERM_DELETED_MESSAGE = 'Term deleted.';
export const MENTORSHIP_ADMIN_TERM_WRITE_FAILED_MESSAGE = "The term couldn't be saved. Please try again.";
export const MENTORSHIP_ADMIN_TERM_WRITE_IN_FLIGHT_MESSAGE = 'Another term change is still being saved.';

/** Statuses of a program upstream holds as `published`: the ones its public page shows. */
export const MENTORSHIP_PROGRAM_PUBLISHED_STATUSES: readonly MentorshipProgramStatus[] = ['accepting', 'in-progress', 'upcoming', 'completed'];

/** Statuses a program admin may hide: every published one. A `hidden` program may be unhidden. */
export const MENTORSHIP_PROGRAM_HIDEABLE_STATUSES: readonly MentorshipProgramStatus[] = MENTORSHIP_PROGRAM_PUBLISHED_STATUSES;
export const MENTORSHIP_PROGRAM_HIDE_DESCRIPTION = 'Hide this program from public view. Mentees can no longer find it or apply.';
export const MENTORSHIP_PROGRAM_UNHIDE_DESCRIPTION = 'Make this program publicly visible again so mentees can find it and apply.';
export const MENTORSHIP_PROGRAM_HIDE_CONFIRM =
  'Are you sure you want to hide this program? It will no longer be publicly visible, and mentees will not be able to find it or apply. A program with active applications cannot be hidden.';
export const MENTORSHIP_PROGRAM_UNHIDE_CONFIRM = 'Are you sure you want to unhide this program? It will be publicly visible again.';
export const MENTORSHIP_PROGRAM_HIDDEN_MESSAGE = 'Program hidden.';
export const MENTORSHIP_PROGRAM_UNHIDDEN_MESSAGE = 'Program unhidden.';
/** Upstream answers a refused hide or unhide with one 409 for both causes, so each message names every cause it covers. */
export const MENTORSHIP_PROGRAM_HIDE_BLOCKED_MESSAGE =
  "This program can't be hidden: it has active applications, or its status has changed. The page has been refreshed.";
export const MENTORSHIP_PROGRAM_UNHIDE_BLOCKED_MESSAGE = "This program can't be made visible: its status has changed. The page has been refreshed.";
export const MENTORSHIP_PROGRAM_VISIBILITY_FAILED_MESSAGE = "The program's visibility couldn't be changed. Please try again.";

/** The "Accept mentor requests" setting, on the Mentors tab and the enroll wizard's Program Setup step. */
export const MENTORSHIP_ACCEPT_MENTOR_REQUESTS_LABEL = 'Accept mentor requests';
/** The info button's name beside the setting's switch. */
export const MENTORSHIP_ACCEPT_MENTOR_REQUESTS_INFO_LABEL = 'About Accept mentor requests';
/** The info tooltip beside the setting's switch: everything the setting does and does not change. */
export const MENTORSHIP_ACCEPT_MENTOR_REQUESTS_TOOLTIP =
  "When on, mentors can ask to join this program from their mentor profile, and you approve or decline each request on the program's Mentors tab. Requests are open only while the program is approved and visible and has a term that has not ended, so they stop by themselves after the last term ends and start again when you add the next term. Turning it off stops new requests; requests already waiting can still be approved or declined. Invitations work either way.";
/** Added to the tooltip when the setting is on but upstream says requests are not open: unpublished, or no term left. */
export const MENTORSHIP_MENTOR_REQUESTS_CLOSED_NOTE =
  "Right now mentors can't ask to join: the program must be approved and visible, with a term that has not ended.";
export const MENTORSHIP_MENTOR_REQUESTS_ON_MESSAGE = 'Mentor requests turned on.';
export const MENTORSHIP_MENTOR_REQUESTS_OFF_MESSAGE = 'Mentor requests turned off.';
export const MENTORSHIP_MENTOR_REQUESTS_SAVE_FAILED_MESSAGE = "The mentor requests setting couldn't be saved. Please try again.";

/**
 * Underline tabs on `/mentorship/admin/:programId`. Order matches the admin screenshot;
 * `countKey` names the `MentorshipAdminProgramTabCounts` field each tab's badge reads; Activity has no count. It is shown
 * only to a viewer who can read the program's history (lfx-mentorship#503), see `getMentorshipProgramDetailTabs`.
 */
export const MENTORSHIP_PROGRAM_DETAIL_TABS = [
  { value: 'current-mentees', label: 'Current Mentees', countKey: 'currentMentees' },
  { value: 'past-mentees', label: 'Past Mentees', countKey: 'pastMentees' },
  { value: 'mentors', label: 'Mentors', countKey: 'mentors' },
  { value: 'terms', label: 'Terms', countKey: 'terms' },
  { value: 'activity', label: 'Activity' },
] as const satisfies readonly { value: string; label: string; countKey?: keyof MentorshipAdminProgramTabCounts }[];

/**
 * Mentor request statuses as the mentor sees them on the Become a Mentor form. Source of the
 * `MentorshipMentorStatus` union; declaration order is the lifecycle order. The admin Mentors
 * tab reads the wider `MENTORSHIP_ADMIN_MENTOR_STATUSES` instead.
 */
export const MENTORSHIP_MENTOR_STATUSES = ['pending', 'approved', 'declined', 'withdrawn'] as const;

/**
 * Mentee lifecycle statuses an application holds on the wire.
 * Not a superset of mentor statuses: an accepted mentee is `accepted` where an accepted mentor is
 * `approved`, and only mentees reach `graduated`.
 * Declaration order is the Past Mentees status filter's option order; Current Mentees
 * filters on `MENTORSHIP_APPLICANT_DISPLAY_STATUSES` instead.
 */
export const MENTORSHIP_MENTEE_STATUSES = ['pending', 'accepted', 'declined', 'withdrawn', 'graduated', 'dropped_out', 'removed', 'admin_withdrawn'] as const;

export const MENTORSHIP_MENTOR_STATUS_LABELS: Record<MentorshipMentorStatus, string> = {
  pending: 'Invited',
  approved: 'Approved',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
};

/**
 * Mentor lifecycle on the admin Mentors tab, which reads every `program_members` status upstream keeps
 * (`approved` is the accepted mentor). Declaration order is the status filter's option order.
 */
export const MENTORSHIP_ADMIN_MENTOR_STATUSES = ['requested', 'pending', 'invited', 'approved', 'declined', 'withdrawn'] as const;

export const MENTORSHIP_ADMIN_MENTOR_STATUS_LABELS: Record<MentorshipAdminMentorStatus, string> = {
  requested: 'Requested',
  pending: 'Pending',
  invited: 'Invited',
  approved: 'Approved',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
};

export const MENTORSHIP_ADMIN_MENTOR_STATUS_BADGE_CLASSES: Record<MentorshipAdminMentorStatus, string> = {
  requested: 'bg-amber-100 text-amber-700',
  pending: 'bg-amber-100 text-amber-700',
  invited: 'bg-blue-100 text-blue-700',
  approved: 'bg-emerald-100 text-emerald-700',
  declined: 'bg-red-100 text-red-600',
  withdrawn: 'bg-gray-100 text-gray-600',
};

/** Statuses an admin may set through `PATCH …/mentors/:memberId`. Upstream allows no move out of `declined` or `withdrawn`. */
export const MENTORSHIP_ADMIN_MENTOR_UPDATE_STATUSES = ['approved', 'declined', 'withdrawn'] as const;

/** Shortest trimmed search `POST .../mentor-candidates` accepts; upstream answers 400 below it. */
export const MENTORSHIP_ADMIN_MENTOR_CANDIDATES_MIN_SEARCH_LENGTH = 2;

/** Longest trimmed search `POST .../mentor-candidates` accepts: the longest valid email address. */
export const MENTORSHIP_ADMIN_MENTOR_CANDIDATES_MAX_SEARCH_LENGTH = 254;

/**
 * The toast for an invite upstream refuses with a 422 and no known reason (an LF username with no account). A full-email
 * search that finds no one shows `MENTORSHIP_ADMIN_MENTOR_CANDIDATES_EMAIL_INVITE_MESSAGE` and offers an email invite.
 */
export const MENTORSHIP_ADMIN_MENTOR_CANDIDATES_NO_ACCOUNT_MESSAGE =
  'No LF account found. Ask them to create one at sso.linuxfoundation.org, then invite them by email or username.';

/**
 * Invite 422 reasons, matched against the mentorship service's error text (`ProgramMemberService.userByLFID`), other
 * than the LF account being missing: a 422 no entry matches keeps `MENTORSHIP_ADMIN_MENTOR_CANDIDATES_NO_ACCOUNT_MESSAGE`.
 */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_REFUSED_REASONS: readonly MentorshipUpstreamReasonMessage[] = [
  {
    match: 'belongs to another mentorship user',
    message: "This person's LF email address is already used by another Mentorship user, so they can't be invited.",
  },
];

/**
 * Shown when any other search finds no one. It can be a name or an LF username, so it does not say the account is
 * missing: name search only finds people already in Mentorship, and anyone else only by exact LF username or full email.
 */
export const MENTORSHIP_ADMIN_MENTOR_CANDIDATES_NO_MATCH_MESSAGE =
  'No one matches that search. Name search only finds people already in Mentorship; try their exact LF username or full email address.';

/** Shown in the Invite a mentor dialog when a full-email search finds no one: no LF account uses the address. */
export const MENTORSHIP_ADMIN_MENTOR_CANDIDATES_EMAIL_INVITE_MESSAGE = 'No LF account uses this email';

/** The Mentors tab button that opens the Invite a mentor dialog. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_BUTTON_LABEL = 'Invite mentor';

/** Header of the Invite a mentor dialog. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_DIALOG_HEADER = 'Invite a mentor';

/** Under the Invite a mentor dialog's header: the two ways to invite. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_DIALOG_SUBTITLE = 'Search LF users, or enter an email to invite someone new.';

/** Placeholder of the Invite a mentor dialog's search. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_SEARCH_PLACEHOLDER = 'Name, LF username or email';

/** The Invite a mentor dialog's empty state, before a search of at least two characters. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_PROMPT = 'Start typing a name, LF username or email.';

/** Leads the email invite's steps in the Invite a mentor dialog, so the admin reads them as the invitee's to do, not their own. */
export const MENTORSHIP_ADMIN_MENTOR_EMAIL_INVITE_STEPS_INTRO = 'Once you send it, the invitee will need to:';

/** The steps the invitation email lists, in order; the Invite a mentor dialog shows the same ones for an email invite, after `MENTORSHIP_ADMIN_MENTOR_EMAIL_INVITE_STEPS_INTRO`. */
export const MENTORSHIP_ADMIN_MENTOR_EMAIL_INVITE_STEPS: readonly string[] = [
  'Create an LF account with this email',
  'Set up a mentor profile',
  'Accept the invitation',
];

/** Send button of the Invite a mentor dialog with an LF user picked. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_SEND_LABEL = 'Send invite';

/** Send button of the Invite a mentor dialog when it offers an email with no LF account. */
export const MENTORSHIP_ADMIN_MENTOR_EMAIL_INVITE_SEND_LABEL = 'Send email invite';

/** Shown once an invitation is sent to an email address with no LF account. */
export const MENTORSHIP_ADMIN_MENTOR_INVITED_BY_EMAIL_MESSAGE = 'Invitation sent. They need to create an LF account with this email address to accept it.';

/** Under the address of a Mentors tab row invited by email: the invitee has no LF account yet. */
export const MENTORSHIP_ADMIN_MENTOR_ACCOUNT_PENDING_LABEL = 'Awaiting LF account';

/** Longest email address the BFF forwards on an invite. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_EMAIL_MAX_LENGTH = 254;

/** Shown, without a request, when a pasted search is longer than `MENTORSHIP_ADMIN_MENTOR_CANDIDATES_MAX_SEARCH_LENGTH`. */
export const MENTORSHIP_ADMIN_MENTOR_CANDIDATES_TOO_LONG_MESSAGE = 'That search is too long. Use at most 254 characters.';

/** Shown when the candidate search hits a 503: the account lookup is down for now. */
export const MENTORSHIP_ADMIN_MENTOR_CANDIDATES_UNAVAILABLE_MESSAGE = "Couldn't look up accounts right now. Try again.";

/** Shown when the candidate search or an invite hits a 400: upstream adds mentors only to a published program. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_UNPUBLISHED_MESSAGE = 'Mentors can only be invited to a published program.';

/** Shown when the candidate search fails for any other reason. */
export const MENTORSHIP_ADMIN_MENTOR_CANDIDATES_FAILED_MESSAGE = "Couldn't search for people. Try again.";

/** Shown once a mentor invite is sent; upstream emails it to the account's primary email. */
export const MENTORSHIP_ADMIN_MENTOR_INVITED_MESSAGE = 'Invitation sent.';

/** Shown when an invite hits a 409: the person is already invited to, or a mentor of, the program. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_CONFLICT_MESSAGE = 'This person is already on the program.';

/** Shown when an invite fails for any reason without its own message. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_FAILED_MESSAGE = "The invitation couldn't be sent. Please try again.";

/** Longest LFID the BFF forwards on an invite; LF usernames are far shorter. */
export const MENTORSHIP_ADMIN_MENTOR_INVITE_LFID_MAX_LENGTH = 100;

/** Shown when a mentor change hits a 409: the mentor's status moved on, so the list reloads. */
export const MENTORSHIP_ADMIN_MENTOR_CHANGED_MESSAGE = 'This mentor changed. The list has been refreshed.';

/**
 * Mentors tab row actions by the mentor's status, in display order. Upstream's DELETE only withdraws an approved mentor,
 * so Remove covers it. Invite again re-sends the invite, which upstream answers by setting the same row back to invited.
 */
export const MENTORSHIP_ADMIN_MENTOR_ACTIONS_BY_STATUS: Record<MentorshipAdminMentorStatus, readonly MentorshipAdminMentorAction[]> = {
  requested: [
    { key: 'accept', label: 'Approve', status: 'approved' },
    { key: 'decline', label: 'Decline', status: 'declined' },
  ],
  pending: [
    { key: 'accept', label: 'Approve', status: 'approved' },
    { key: 'decline', label: 'Decline', status: 'declined' },
  ],
  invited: [{ key: 'revoke', label: 'Revoke invite', status: 'declined' }],
  approved: [{ key: 'remove', label: 'Remove', status: 'withdrawn' }],
  declined: [{ key: 'reinvite', label: 'Invite again' }],
  withdrawn: [{ key: 'reinvite', label: 'Invite again' }],
};

export const MENTORSHIP_ADMIN_MENTOR_ACTION_CONFIRM_MESSAGES: Record<MentorshipAdminMentorAction['key'], string> = {
  accept: 'Approve this mentor for the program?',
  decline: 'Decline this mentor for the program?',
  revoke: 'Revoke this invite? The mentor can no longer accept it.',
  remove: 'Remove this mentor from the program? They can request to join again later.',
  reinvite: 'Invite this mentor again? They get a new invitation email and become Invited until they respond.',
};

export const MENTORSHIP_ADMIN_MENTOR_ACTION_SUCCESS_MESSAGES: Record<MentorshipAdminMentorAction['key'], string> = {
  accept: 'Mentor approved.',
  decline: 'Mentor declined.',
  revoke: 'Invite revoked.',
  remove: 'Mentor removed.',
  reinvite: MENTORSHIP_ADMIN_MENTOR_INVITED_MESSAGE,
};

/** Icon and colour of each Mentors tab row action. */
export const MENTORSHIP_ADMIN_MENTOR_ACTION_APPEARANCE: Record<MentorshipAdminMentorAction['key'], { icon: string; styleClass: string }> = {
  accept: { icon: 'fa-light fa-circle-check', styleClass: 'text-emerald-600 hover:text-emerald-700' },
  decline: { icon: 'fa-light fa-circle-xmark', styleClass: 'text-amber-600 hover:text-amber-700' },
  revoke: { icon: 'fa-light fa-ban', styleClass: 'text-amber-600 hover:text-amber-700' },
  remove: { icon: 'fa-light fa-user-minus', styleClass: 'text-red-600 hover:text-red-700' },
  reinvite: { icon: 'fa-light fa-paper-plane', styleClass: 'text-blue-600 hover:text-blue-700' },
};

export const MENTORSHIP_MENTEE_STATUS_LABELS: Record<MentorshipMenteeStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  graduated: 'Graduated',
  dropped_out: 'Dropped out',
  removed: 'Removed',
  admin_withdrawn: 'Withdrawn by admin',
};

export const MENTORSHIP_MENTOR_STATUS_BADGE_CLASSES: Record<MentorshipMentorStatus, string> = {
  pending: 'bg-amber-100 text-amber-700',
  approved: 'bg-emerald-100 text-emerald-700',
  declined: 'bg-red-100 text-red-600',
  withdrawn: 'bg-gray-100 text-gray-600',
};

export const MENTORSHIP_MENTEE_STATUS_BADGE_CLASSES: Record<MentorshipMenteeStatus, string> = {
  pending: 'bg-amber-100 text-amber-700',
  accepted: 'bg-emerald-100 text-emerald-700',
  declined: 'bg-red-100 text-red-600',
  withdrawn: 'bg-gray-100 text-gray-600',
  graduated: 'bg-emerald-100 text-emerald-700',
  dropped_out: 'bg-red-100 text-red-600',
  removed: 'bg-red-100 text-red-600',
  admin_withdrawn: 'bg-gray-100 text-gray-600',
};

/**
 * Statuses the mentor's Mentees tab covers: the mentees taking part, plus any who
 * graduated early. Doubles as that tab's status-filter options.
 */
export const MENTORSHIP_CURRENT_MENTEE_STATUSES: readonly MentorshipMenteeStatus[] = ['accepted', 'graduated'];

/**
 * Statuses the "Other Active Applications" column lists. Graduating counts: it says
 * the person saw a program through, which is worth showing an admin reviewing them.
 * So does a mentorship ended without graduating: Dropped out and Removed also mean the
 * mentee cannot apply again. Only the two rejections — declined and withdrawn — are left out.
 */
export const MENTORSHIP_ACTIVE_APPLICATION_STATUSES: readonly MentorshipMenteeStatus[] = [
  'pending',
  'accepted',
  'graduated',
  'dropped_out',
  'removed',
  'admin_withdrawn',
];

/**
 * Row actions on the admin Current Mentees tab. Source of the
 * `MentorshipCurrentMenteeAction` union; each status's menu order is set by
 * `MENTORSHIP_CURRENT_MENTEE_ACTIONS_BY_STATUS`.
 */
export const MENTORSHIP_CURRENT_MENTEE_ACTIONS = [
  'accept',
  'create-task',
  'graduate',
  'end-without-graduating',
  'undo-graduation',
  'undo-end',
  'reopen',
  'decline',
  'withdraw',
  'contact-mentee',
] as const;

/** Menu labels for the Current Mentees row actions — imperative, unlike the status labels. */
export const MENTORSHIP_CURRENT_MENTEE_ACTION_LABELS: Record<MentorshipCurrentMenteeAction, string> = {
  accept: 'Accept',
  'create-task': 'Create task',
  'contact-mentee': 'Contact Mentee',
  graduate: 'Graduate',
  'end-without-graduating': 'End without graduating',
  'undo-graduation': 'Undo graduation',
  'undo-end': 'Undo',
  reopen: 'Re-open',
  decline: 'Decline',
  withdraw: 'Withdraw',
};

export const MENTORSHIP_CURRENT_MENTEE_ACTION_ICONS: Record<MentorshipCurrentMenteeAction, string> = {
  accept: 'fa-light fa-circle-check',
  'create-task': 'fa-light fa-list-check',
  'contact-mentee': 'fa-light fa-envelope',
  graduate: 'fa-light fa-graduation-cap',
  'end-without-graduating': 'fa-light fa-circle-stop',
  'undo-graduation': 'fa-light fa-arrow-rotate-left',
  'undo-end': 'fa-light fa-arrow-rotate-left',
  reopen: 'fa-light fa-arrow-rotate-left',
  decline: 'fa-light fa-circle-xmark',
  withdraw: 'fa-light fa-circle-minus',
};

/**
 * Row actions each status offers on the Current Mentees tab. An application under
 * review can be decided; an accepted mentee can be given tasks, and is either
 * graduated or has their mentorship ended without graduating (which also covers
 * declining one accepted by mistake). The end states can be walked back: a graduation
 * or an ended mentorship goes back to accepted, and a declined or withdrawn
 * application is re-opened back to review. The mentee can be contacted at every status.
 */
export const MENTORSHIP_CURRENT_MENTEE_ACTIONS_BY_STATUS: Record<MentorshipMenteeStatus, readonly MentorshipCurrentMenteeAction[]> = {
  pending: ['contact-mentee', 'accept', 'decline', 'withdraw'],
  accepted: ['create-task', 'contact-mentee', 'graduate', 'end-without-graduating'],
  declined: ['contact-mentee', 'reopen'],
  withdrawn: ['contact-mentee', 'reopen'],
  graduated: ['contact-mentee', 'undo-graduation'],
  dropped_out: ['contact-mentee', 'undo-end'],
  removed: ['contact-mentee', 'undo-end'],
  admin_withdrawn: ['contact-mentee', 'undo-end'],
};

/**
 * Statuses the admin Current Mentees and mentor Applicants tables display. These are not
 * wire statuses: an application stays `pending` throughout the prerequisite work, and those
 * tables split that one status into `applied` (tasks still outstanding) and `tasks-completed`
 * (all submitted). The rest are the mentee statuses unchanged. Past Mentees shows the wire
 * status, since a closed term's pending row is history rather than review work.
 */
export const MENTORSHIP_APPLICANT_DISPLAY_STATUSES = [
  'applied',
  'tasks-completed',
  'accepted',
  'declined',
  'withdrawn',
  'graduated',
  'dropped_out',
  'removed',
  'admin_withdrawn',
] as const;

export const MENTORSHIP_APPLICANT_STATUS_LABELS: Record<MentorshipApplicantDisplayStatus, string> = {
  applied: 'Applied',
  'tasks-completed': 'Tasks Completed',
  accepted: 'Accepted',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  graduated: 'Graduated',
  dropped_out: 'Dropped out',
  removed: 'Removed',
  admin_withdrawn: 'Withdrawn by admin',
};

/**
 * The status filter values each admin mentee tab offers and the BFF accepts, in option order. Current Mentees
 * filters on the statuses its table shows; Past Mentees on the wire status, as its table shows it.
 */
export const MENTORSHIP_ADMIN_MENTEE_STATUS_FILTERS: Record<MentorshipAdminMenteeTab, readonly MentorshipAdminMenteeStatusFilter[]> = {
  current: MENTORSHIP_APPLICANT_DISPLAY_STATUSES,
  past: MENTORSHIP_MENTEE_STATUSES,
};

/** The label of every admin mentee status filter, as its tab's badge reads it. */
export const MENTORSHIP_ADMIN_MENTEE_STATUS_FILTER_LABELS: Record<MentorshipAdminMenteeStatusFilter, string> = {
  ...MENTORSHIP_MENTEE_STATUS_LABELS,
  ...MENTORSHIP_APPLICANT_STATUS_LABELS,
};

/** The shared statuses reuse the mentee classes so the two palettes can't drift apart. */
export const MENTORSHIP_APPLICANT_STATUS_BADGE_CLASSES: Record<MentorshipApplicantDisplayStatus, string> = {
  applied: 'bg-amber-100 text-amber-700',
  'tasks-completed': 'bg-blue-100 text-blue-700',
  accepted: MENTORSHIP_MENTEE_STATUS_BADGE_CLASSES.accepted,
  declined: MENTORSHIP_MENTEE_STATUS_BADGE_CLASSES.declined,
  withdrawn: MENTORSHIP_MENTEE_STATUS_BADGE_CLASSES.withdrawn,
  graduated: MENTORSHIP_MENTEE_STATUS_BADGE_CLASSES.graduated,
  dropped_out: MENTORSHIP_MENTEE_STATUS_BADGE_CLASSES.dropped_out,
  removed: MENTORSHIP_MENTEE_STATUS_BADGE_CLASSES.removed,
  admin_withdrawn: MENTORSHIP_MENTEE_STATUS_BADGE_CLASSES.admin_withdrawn,
};

/** Explains the Applied / Tasks Completed split; rendered above the Current Mentees table. */
export const MENTORSHIP_APPLICANT_STATUS_NOTE =
  'Application status stays “Applied” while a mentee works on prerequisite tasks. When all prerequisites are complete, “Tasks Completed” appears above the status and the program admin is notified by email to review the submission and make the admission decision.';

/** Status values for one row in the Applicants tab tasks sub-table. */
/**
 * Task-status progression. Ordered from `pending` → `completed`; the tuple order also
 * drives the dropdown's option order via `MENTORSHIP_APPLICANT_TASK_STATUS_OPTIONS`.
 * `completed` (terminal, reviewer-marked-done) is distinct from `submitted`
 * (mentee handed in the deliverable, awaiting review).
 */
export const MENTORSHIP_APPLICANT_TASK_STATUSES = ['pending', 'in-progress', 'submitted', 'completed'] as const;

export const MENTORSHIP_APPLICANT_TASK_STATUS_LABELS: Record<MentorshipApplicantTaskStatus, string> = {
  pending: 'Pending',
  'in-progress': 'In Progress',
  submitted: 'Submitted',
  completed: 'Completed',
};

export const MENTORSHIP_APPLICANT_TASK_STATUS_BADGE_CLASSES: Record<MentorshipApplicantTaskStatus, string> = {
  pending: 'bg-gray-100 text-gray-600',
  'in-progress': 'bg-blue-100 text-blue-700',
  submitted: 'bg-emerald-100 text-emerald-700',
  // Darker text than `submitted` (`text-emerald-800` vs `700`) for the terminal reviewed-and-closed state.
  completed: 'bg-emerald-100 text-emerald-800',
};

/**
 * Options list for the status dropdowns in the applicant-tasks-panel and the task-form
 * dialog. Derived from the tuple so the two dropdowns can't drift. Not typed as
 * `readonly` because `lfx-select.options` accepts a mutable `any[]` — TS4104 would
 * otherwise fire when this constant flows into the template binding.
 */
export const MENTORSHIP_APPLICANT_TASK_STATUS_OPTIONS: { label: string; value: MentorshipApplicantTaskStatus }[] = MENTORSHIP_APPLICANT_TASK_STATUSES.map(
  (value) => ({ label: MENTORSHIP_APPLICANT_TASK_STATUS_LABELS[value], value })
);

/** Due-date copy when a prerequisite task has no fixed calendar due date. */
export const MENTORSHIP_APPLICANT_TASK_DUE_PREREQUISITE_LABEL = 'Prerequisite Task';

export const MENTORSHIP_APPLICANT_TASKS_HIDE_PREREQUISITE_LABEL = 'Hide Prerequisite Tasks';
export const MENTORSHIP_APPLICANT_VIEW_TASKS_LABEL = 'View Tasks';
export const MENTORSHIP_APPLICANT_MINIMIZE_TASKS_LABEL = 'Minimize';

export const MENTORSHIP_TERM_ROW_STATUSES = ['open', 'closed'] as const;

export const MENTORSHIP_TERM_ROW_STATUS_LABELS: Record<MentorshipTermRowStatus, string> = {
  open: 'Open',
  closed: 'Closed',
};

export const MENTORSHIP_TERM_ROW_STATUS_BADGE_CLASSES: Record<MentorshipTermRowStatus, string> = {
  open: 'bg-emerald-100 text-emerald-700',
  closed: 'bg-gray-100 text-gray-600',
};

export const MENTORSHIP_COMING_SOON_DETAIL = 'This action is not available yet.';

export const MENTORSHIP_TERM_SHOULD_CLOSE_WARNING = 'This term should be closed because it has ended. Please close it to prevent new applications.';
export const MENTORSHIP_TERM_CANNOT_CLOSE_MESSAGE =
  'This term cannot be closed until all accepted applicants are either graduated or have their mentorship ended without graduating. Please ensure there are zero accepted applicants before closing the term.';
export const MENTORSHIP_TERM_CLOSE_CONFIRM = 'Closing this term will automatically decline all pending applications. Continue?';
export const MENTORSHIP_TERM_REOPEN_CONFIRM = 'Are you sure you want to re-open this term?';

// -- Program review (approver approve/reject email link) ---------------------

/**
 * Program statuses as the mentorship service stores them (`status` on `/mentorship/v1/programs`).
 * A program is created `pending`; approving moves it to `published` and rejecting to `rejected`.
 * A published program can later be `hidden`.
 */
export const MENTORSHIP_UPSTREAM_PROGRAM_STATUSES = ['pending', 'published', 'rejected', 'hidden'] as const;

/** Program-review page status badge copy for a program's current upstream status. */
export const MENTORSHIP_UPSTREAM_PROGRAM_STATUS_LABELS: Record<MentorshipUpstreamProgramStatus, string> = {
  pending: 'Pending review',
  published: 'Approved',
  rejected: 'Rejected',
  hidden: 'Hidden',
};

/** Tailwind classes for the program-review page status badge. */
export const MENTORSHIP_UPSTREAM_PROGRAM_STATUS_BADGE_CLASSES: Record<MentorshipUpstreamProgramStatus, string> = {
  pending: 'bg-amber-100 text-amber-800',
  published: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
  hidden: 'bg-gray-100 text-gray-700',
};

/** Tailwind classes for the dot inside the program-review page status badge. */
export const MENTORSHIP_UPSTREAM_PROGRAM_STATUS_DOT_CLASSES: Record<MentorshipUpstreamProgramStatus, string> = {
  pending: 'bg-amber-600',
  published: 'bg-emerald-600',
  rejected: 'bg-red-600',
  hidden: 'bg-gray-500',
};

/**
 * Accepted `?decision=` values on the approve/reject email link:
 * `/mentorship/program-review/<program id>?decision=approve|reject`. The parameter is optional:
 * `reject` opens the page on the reject step, and `approve` or none opens it on the choice.
 */
export const MENTORSHIP_PROGRAM_REVIEW_DECISIONS = ['approve', 'reject'] as const;

/** The upstream status each review decision moves a `pending` program to. */
export const MENTORSHIP_PROGRAM_REVIEW_DECISION_STATUS: Record<MentorshipProgramReviewDecision, MentorshipProgramDecisionStatus> = {
  approve: 'published',
  reject: 'rejected',
};
