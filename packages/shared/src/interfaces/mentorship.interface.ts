// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MENTORSHIP_APPLICANT_DISPLAY_STATUSES,
  MENTORSHIP_APPLICANT_TASK_STATUSES,
  MENTORSHIP_CURRENT_MENTEE_ACTIONS,
  MENTORSHIP_MENTEE_STATUSES,
  MENTORSHIP_MENTOR_STATUSES,
  MENTORSHIP_PROGRAM_REVIEW_DECISIONS,
  MENTORSHIP_UPSTREAM_PROGRAM_STATUSES,
} from '../constants/mentorship.constants';
import type { PaginatedResponse } from './api.interface';

/** Wizard step keys for `/mentorship/admin/enroll`. */
export type MentorshipEnrollStep = 'details' | 'setup' | 'prerequisites';

/** A mentorship term row on the enroll setup step. */
export interface MentorshipProgramTerm {
  id: string;
  name: string;
  /** ISO `YYYY-MM-01` built from the term dialog start month + start year. */
  startDate: string;
  /** ISO `YYYY-MM-01` built from the term dialog end month + end year. */
  endDate: string;
  /** ISO `YYYY-MM-DD` application window start. */
  applicationStartDate: string;
  /** ISO `YYYY-MM-DD` application window end. */
  applicationEndDate: string;
}

/** Payload for the enroll add/edit term dialog. */
export interface MentorshipTermFormDialogData {
  mode: 'add' | 'edit';
  term?: MentorshipProgramTerm;
}

/** Application material row on the enroll prerequisites step. */
export interface MentorshipPrerequisite {
  id: string;
  name: string;
  description: string;
  required: boolean;
  requireFile?: boolean;
  challengeUrl?: string;
  /** Admin-authored extra material, rendered as an editable card. */
  custom?: boolean;
  /** ISO `YYYY-MM-DD` due date — used by custom prerequisites. */
  dueDate?: string;
}

/**
 * State held by the enroll wizard. `logoPreviewUrl` is a browser-only `blob:` URL for the picker;
 * validation uses `MentorshipEnrollValidationInput` (the form minus the preview field).
 */
export interface MentorshipEnrollForm {
  importProgramId: string;
  name: string;
  projectId: string;
  technologies: string[];
  description: string;
  repositoryUrl: string;
  websiteUrl: string;
  ciiProjectId: string;
  codeOfConductUrl: string;
  logoFileName: string;
  logoPreviewUrl: string;
  skills: string[];
  terms: MentorshipProgramTerm[];
  prerequisites: MentorshipPrerequisite[];
  termsAccepted: boolean;
  /** The "Accept mentor requests" setting; off for a new program. */
  acceptMentorRequests: boolean;
  /** The answer to "This program pays a stipend". `null` until the admin answers: nothing is pre-selected for a new program. */
  isPaid: boolean | null;
}

/**
 * Validation shape for `getMentorshipEnrollStepErrors`. Omits the browser-only
 * `logoPreviewUrl` so the validator never depends on a transient blob URL.
 */
export type MentorshipEnrollValidationInput = Omit<MentorshipEnrollForm, 'logoPreviewUrl'>;

/** Field-keyed validation errors for a single enroll wizard step. */
export interface MentorshipEnrollFieldErrors {
  name?: string;
  projectId?: string;
  technologies?: string;
  description?: string;
  repositoryUrl?: string;
  websiteUrl?: string;
  codeOfConductUrl?: string;
  logoFileName?: string;
  ciiProjectId?: string;
  skills?: string;
  terms?: string;
  prerequisites?: string;
  challengeUrl?: string;
  termsAccepted?: string;
  isPaid?: string;
}

/** Linux Foundation project option for the enroll project picker. */
export interface MentorshipLfProject {
  id: string;
  name: string;
  /** Required by the upstream create body as `projectSlug`. */
  slug: string;
  logoUrl?: string;
}

/** One lazy-load page of LF projects; `page_token` is the cursor for the next page and is left out once the list is exhausted. */
export type MentorshipLfProjectsResponse = PaginatedResponse<MentorshipLfProject>;

/** Query of `GET /api/mentorship/lf-projects`, the enroll wizard's project picker. */
export interface MentorshipLfProjectsQuery {
  search?: string;
  pageToken?: string;
  limit?: number;
  /** Only this project's direct sub-projects: the Foundation lens wizard offers its foundation's sub-projects (lfx-mentorship#398). */
  parentUid?: string;
}

/** Result of the program-name availability lookup. */
export interface MentorshipNameAvailability {
  available: boolean;
}

export type MentorshipNameLookupStatus = 'idle' | 'loading' | 'available' | 'taken' | 'unavailable';

/** Date-field errors from the add/edit term dialog. */
export interface MentorshipTermDateErrors {
  startDate?: string;
  endDate?: string;
  applicationStartDate?: string;
  applicationEndDate?: string;
}

/** Result of looking up a CII Best Practices badge by project ID. */
export interface MentorshipCiiBadge {
  projectId: string;
  badgeLevel: string;
}

export type MentorshipCiiLookupStatus = 'idle' | 'loading' | 'valid' | 'invalid' | 'unavailable';

/** Mentor lifecycle on the Mentors tab. No `graduated` (mentors don't graduate). */
export type MentorshipMentorStatus = (typeof MENTORSHIP_MENTOR_STATUSES)[number];

/** Mentee lifecycle on the Current Mentees / Past Mentees tabs. An accepted mentee is `accepted` (a mentor is `approved`), and only mentees reach `graduated`. */
export type MentorshipMenteeStatus = (typeof MENTORSHIP_MENTEE_STATUSES)[number];

/** A page on the public mentorship site: a program's, or a mentee's or mentor's public profile. */
export type MentorshipPublicPage = 'programs' | 'mentees' | 'mentors';

/** Shared row fields consumed by the admin program-detail people tables. */
export interface MentorshipProgramPersonBase {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  /** Upstream user id, which keys the person's public page; absent when upstream sent no UUID. */
  userId?: string;
}

/** Mentee row on the admin Past Mentees tab and the mentor program-detail tables. */
export interface MentorshipProgramMentee extends MentorshipProgramPersonBase, MentorshipApplicationProgress {
  termName: string;
  /** Reviewer note shared with the program's admins and mentors. */
  note?: string;
  /** Assigned tasks loaded with the mentee; drives the View Tasks expansion. */
  tasks?: MentorshipApplicantTask[];
}

/**
 * Payload for the reviewer-note dialog, which serves any program-detail person row —
 * Current Mentees and Applicants both open it. Carries no id: the parent opens the
 * dialog and already holds the person it asked about, so echoing an id back would only
 * offer a second, divergent source for the same fact.
 */
export interface MentorshipNoteDialogData {
  personName: string;
  note: string;
}

export type MentorshipTaskFormMode = 'create' | 'edit';

/** Minimum mentee shape the task-form dialog needs for the multi-mentee assignee list. */
export interface MentorshipTaskDialogAssignee {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string;
}

/**
 * Dialog config passed via `DialogService.open(..., { data })`.
 *
 * In `create` mode the caller passes at least one mentee in `mentees` and preselects it
 * via `preselectedMenteeIds`. The assignee list is hidden when `mentees.length === 1`
 * (single-mentee flow); it renders as a multi-select when the Mentees-tab group-create
 * flow passes more than one.
 *
 * In `edit` mode `mentees` is empty (a task's assignee is not editable here) and `task`
 * seeds the form.
 */
export interface MentorshipTaskFormDialogData {
  mode: MentorshipTaskFormMode;
  mentees: MentorshipTaskDialogAssignee[];
  preselectedMenteeIds: string[];
  task?: {
    id: string;
    name: string;
    description: string;
    dueOn?: string;
    requiresFileSubmission: boolean;
    status: MentorshipApplicantTaskStatus;
  };
}

/**
 * Value emitted by the task-form dialog on save. `taskId` is present in edit mode so
 * the caller can route the write to `PUT` vs. `POST`; `assignedMenteeIds` carries the
 * single preselected id in single-mentee mode and every checked id in multi mode.
 * `status` is only present in edit mode (upstream creates a task as `incomplete`, which reads as pending).
 */
export interface MentorshipTaskFormValue {
  taskId?: string;
  name: string;
  description: string;
  dueOn?: string;
  requiresFileSubmission: boolean;
  assignedMenteeIds: string[];
  status?: MentorshipApplicantTaskStatus;
}

/** Row action on the admin Current Mentees tab. */
export type MentorshipCurrentMenteeAction = (typeof MENTORSHIP_CURRENT_MENTEE_ACTIONS)[number];

/**
 * Status as shown on the admin Current Mentees and mentor Applicants tables. `applied` and `tasks-completed` are both the
 * `pending` wire status, split by whether every prerequisite task has been submitted.
 */
export type MentorshipApplicantDisplayStatus = (typeof MENTORSHIP_APPLICANT_DISPLAY_STATUSES)[number];

/**
 * The stored status of an application plus the prerequisite progress that splits its
 * `pending` state into Applied / Tasks Completed. Every application-shaped row derives
 * its display status from these three fields and nothing else.
 */
export interface MentorshipApplicationProgress {
  status: MentorshipMenteeStatus;
  /** Prerequisite tasks the applicant has submitted out of `tasksTotal`. */
  tasksSubmitted?: number;
  tasksTotal?: number;
}

/** An application the same person holds on another program, listed alongside this one. */
export interface MentorshipApplicantOtherApplication extends MentorshipApplicationProgress {
  /** The program's id; the row links to the program's public page on the mentorship site. */
  programId: string;
  /** Short program name; the full name is too long for the column. */
  programName: string;
}

/** Emitted by a program-detail tab when a row asks to open its reviewer note. */
export interface MentorshipNoteRequest {
  personId: string;
  personName: string;
  /** The note the row arrived with, for a tab whose rows the page does not hold. */
  note?: string;
}

/**
 * One entry in a program-detail row's action menu, already resolved to what the menu
 * renders. `value` is the action key the menu hands back when the entry is picked.
 */
export interface MentorshipRowAction {
  value: string;
  label: string;
  icon: string;
  /** When set, the entry is a link to this URL (e.g. a `mailto:`) and is not handed back on pick. */
  url?: string;
}

/** Display fields for a row's reviewer-note line, resolved from the session's drafts. */
export interface MentorshipNoteDisplay {
  hasNote: boolean;
  /** The note itself when there is one, otherwise the "Add note" prompt. */
  noteLabel: string;
}

/** Status of one assigned task in the Applicants tab tasks sub-table. */
export type MentorshipApplicantTaskStatus = (typeof MENTORSHIP_APPLICANT_TASK_STATUSES)[number];

/** One assigned task shown when an applicant row expands on the Applicants tab. */
export interface MentorshipApplicantTask {
  id: string;
  name: string;
  description: string;
  status: MentorshipApplicantTaskStatus;
  /** When true, the row can be hidden via "Hide Prerequisite Tasks". */
  prerequisite: boolean;
  /** ISO date or date-time (`YYYY-MM-DD` or full `toISOString()`) behind the Tasks Dates column. */
  createdOn: string;
  /** ISO date or date-time. The Tasks-tab relative label needs time precision; older rows may be date-only. */
  updatedOn: string;
  /** ISO `YYYY-MM-DD` when set; omitted for prerequisite tasks with no fixed due date. */
  dueOn?: string;
  /** Whether the mentee uploaded a file, which the admin or mentor downloads through `GET /api/mentorship/tasks/:taskId/file`. */
  hasSubmission?: boolean;
  /**
   * Whether completing this task requires the mentee to upload a file. Set by the
   * task-form dialog; distinct from `hasSubmission`, which reports whether the mentee
   * has actually submitted one.
   */
  requiresFileSubmission?: boolean;
}

/**
 * Body of `POST /api/mentorship/tasks`, from the admin and mentor program details: one task, created once for each accepted
 * mentee's application. `dueDate` is a date-only `YYYY-MM-DD`. The assignee, term and owner come from upstream, never from the browser.
 */
export interface MentorshipTaskCreateRequest {
  applicationIds: string[];
  name: string;
  description: string;
  dueDate?: string;
  requiresFileSubmission?: boolean;
}

/** Response of `POST /api/mentorship/tasks`: the application ids whose task was created, and those whose was not. */
export interface MentorshipTaskCreateResponse {
  created: string[];
  failed: string[];
}

/**
 * Body of `PATCH /api/mentorship/tasks/:taskId`, from the admin and mentor program details. Every field is optional and an absent one
 * is left unchanged, but at least one is required: the status select sends `status` alone, the edit dialog sends whichever fields it
 * changed. `dueDate` is a date-only `YYYY-MM-DD`, and an empty string clears it. `requiresFileSubmission` turns the mentee's file
 * requirement on or off.
 */
export interface MentorshipTaskUpdate {
  name?: string;
  description?: string;
  dueDate?: string;
  requiresFileSubmission?: boolean;
  status?: MentorshipApplicantTaskStatus;
}

/** Resolved display fields for one row in the applicant tasks sub-table. */
export interface MentorshipApplicantTaskRow extends MentorshipApplicantTask {
  statusLabel: string;
  statusBadgeClass: string;
  createdLabel: string;
  dueLabel: string;
  updatedLabel: string;
  canDownload: boolean;
}

/** Application row on the admin mentee tabs — a mentee row plus its application metadata. */
export interface MentorshipProgramApplicant extends MentorshipProgramMentee {
  /** Id of the application's term. The mentee tabs split on it, since two of a program's terms can share a name. */
  termId: string;
  /** ISO `YYYY-MM-DD` dates behind the Application Dates column. */
  createdOn: string;
  updatedOn: string;
  otherApplications?: MentorshipApplicantOtherApplication[];
}

// -- Program review (approver approve/reject email link) ---------------------

/**
 * Program status as the mentorship service stores it. Distinct from the admin-list
 * `MentorshipProgramStatus`, which is a BFF display grouping.
 */
export type MentorshipUpstreamProgramStatus = (typeof MENTORSHIP_UPSTREAM_PROGRAM_STATUSES)[number];

/** The two statuses a program review can move a `pending` program to. */
export type MentorshipProgramDecisionStatus = Extract<MentorshipUpstreamProgramStatus, 'published' | 'rejected'>;

/** The `?decision=` value on an approve/reject email link. */
export type MentorshipProgramReviewDecision = (typeof MENTORSHIP_PROGRAM_REVIEW_DECISIONS)[number];

/**
 * The upstream program fields the BFF reads: a program-review decision reads the id, name and
 * status, and the mentee apply page reads the name and project name.
 */
export interface MentorshipUpstreamProgram {
  id: string;
  name: string;
  status: MentorshipUpstreamProgramStatus;
  /** Name of the program's LF project; absent when the program has none. */
  project_name?: string;
  /** When the program was submitted (ISO timestamp). */
  created_on?: string;
}

/**
 * Upstream `GET /mentorship/v1/programs/{id}/submitter`: the user who submitted the program. Only the program's admins
 * and the approver team may read it, since it carries the email. Upstream omits a field the user has no value for.
 */
export interface MentorshipUpstreamProgramSubmitter {
  lfid: string;
  name?: string;
  email?: string;
  avatar_url?: string;
}

/**
 * The user who submitted a program, as the admin program page and the review page show it. `name` falls back to the
 * LFID; `email` is `null` when unknown, and `avatarUrl` is `null` unless it is an http(s) URL.
 */
export interface MentorshipProgramSubmitter {
  name: string;
  email: string | null;
  avatarUrl: string | null;
}

/** Upstream body for `POST /mentorship/v1/programs/{id}/decision`. */
export interface MentorshipUpstreamProgramDecisionRequest {
  status: MentorshipProgramDecisionStatus;
}

/**
 * Upstream `GET /mentorship/v1/programs/{id}/catalog`: the program as its public page shows it.
 * Only the fields the review page reads are listed; upstream omits an unset optional field.
 */
export interface MentorshipUpstreamProgramCatalog extends MentorshipUpstreamProgram {
  description?: string;
  logo_url?: string;
  repo_link?: string;
  code_of_conduct?: string;
  cii_project_id?: string;
  skills?: string[] | null;
}

/**
 * Response body from `GET /api/mentorship/program-review/:programId`: the program as the reviewer
 * sees it, whatever its status. `hasDetails` is `false` when only its status, name and project are
 * known. Status values and their lifecycle are documented on `MENTORSHIP_UPSTREAM_PROGRAM_STATUSES`.
 * Links are `null` unless they are http(s) URLs, and the CII id is `null` unless it is numeric, so
 * the page can bind them as they are.
 */
export interface MentorshipProgramReview {
  id: string;
  name: string;
  status: MentorshipUpstreamProgramStatus;
  projectName: string | null;
  /** Rich-editor HTML; the page sanitizes it before rendering. */
  description: string | null;
  logoUrl: string | null;
  repoUrl: string | null;
  codeOfConductUrl: string | null;
  ciiProjectId: string | null;
  skills: string[];
  /** When the program was submitted (ISO timestamp); `null` when upstream did not send it. */
  createdOn: string | null;
  /** Who submitted the program; `null` when it could not be read. */
  submitter: MentorshipProgramSubmitter | null;
  /**
   * `false` when upstream's catalog does not serve the program (it serves only pending and published
   * ones), so only its status, name and project are known; the page then leaves out the details.
   */
  hasDetails: boolean;
}

/** Response body from `POST /api/mentorship/program-review/:programId/decision`: the status the decision recorded. */
export type MentorshipProgramDecisionResult = Pick<MentorshipUpstreamProgram, 'id' | 'name' | 'status'>;

/** Request body for `POST /api/mentorship/program-review/:programId/decision`. */
export interface MentorshipProgramDecisionRequest {
  decision: MentorshipProgramReviewDecision;
}

/** What the program-review page shows. `ready` renders the program, whatever its status. */
export type MentorshipProgramReviewState = 'loading' | 'ready' | 'forbidden' | 'not-found' | 'invalid-link' | 'error';

/** The program-review page's current state and the program it is showing, when known. */
export interface MentorshipProgramReviewView {
  state: MentorshipProgramReviewState;
  program: MentorshipProgramReview | null;
}

/** The review card's step for a pending program: the Approve / Reject choice, or confirming a reject. */
export type MentorshipProgramReviewStep = 'choosing' | 'rejecting';

/**
 * A note the review card shows after a decision did not go through: `conflict` when another
 * reviewer decided first (409) and the page read the status they recorded, `stale` when another
 * reviewer decided first but that status could not be read yet, and `failed` when the decision was
 * not recorded and can be retried.
 */
export type MentorshipProgramReviewNotice = 'conflict' | 'failed' | 'stale';

/** How a submitted decision settled: the view to show and the note to show with it. */
export interface MentorshipProgramReviewOutcome {
  view: MentorshipProgramReviewView;
  notice: MentorshipProgramReviewNotice | null;
}

/** The program id and decision read from a program-review link. */
export interface MentorshipProgramReviewLink {
  programId: string;
  decision: MentorshipProgramReviewDecision | null;
}

/** How a failed mentor or mentee registration submit is shown. */
export type MentorshipRegisterSubmitFailureKind = 'field-errors' | 'profile-exists' | 'read-only' | 'conflict' | 'ineligible' | 'error';

/** Result of `mapMentorshipRegisterFailure`: banner copy plus, for 'field-errors', the mapped field errors. */
export interface MentorshipRegisterSubmitFailure<TFieldErrors extends object> {
  kind: MentorshipRegisterSubmitFailureKind;
  /** Banner / toast copy. For 'field-errors' this is the first field message. */
  message: string;
  /** Present only for kind 'field-errors'; contains only keys listed in the caller's `fieldKeys`. */
  fieldErrors?: TFieldErrors;
}

/** What differs between the mentor and mentee register pages when a save fails. */
export interface MentorshipRegisterFailureOptions<TFieldErrors extends object> {
  /** The code the BFF puts on its 409 when the profile already exists. */
  profileExistsCode: string;
  profileExistsMessage: string;
  /** The form fields a server 400 can name; any other field in `errors[]` is ignored. */
  fieldKeys: readonly (keyof TFieldErrors)[];
  /** Copy for a 422. Without it a 422 gets the fallback message, since the page has no eligibility statements to point at. */
  ineligibleMessage?: string;
}

// -- Admin enroll: create a program -------------------------------------------

/**
 * One term in the create body. No `id` (upstream generates it) and dates are date-only `YYYY-MM-DD`, which upstream stores
 * at 00:00 UTC. Upstream needs `endDate` after `startDate`, and `applicationEndDate` strictly after `applicationStartDate`
 * (a same-day window is refused) and no later than the end of the `endDate` month; the window may run into the term.
 */
export interface MentorshipEnrollCreateTerm {
  name: string;
  startDate: string;
  endDate: string;
  applicationStartDate: string;
  applicationEndDate: string;
}

/** One prerequisite in the create body. `dueDate` is a date-only `YYYY-MM-DD` or `null`. */
export interface MentorshipEnrollCreatePrerequisite {
  name: string;
  description: string;
  /** Whether the admin picked this prerequisite. Upstream saves only `true` items and drops a `false` one without an error. */
  required: boolean;
  requireFile: boolean;
  dueDate: string | null;
  /** `false` for a standard prerequisite, `true` for one the admin wrote. A missing flag is read as `false`. */
  custom: boolean;
}

/**
 * Request body for `POST /api/mentorship/admin/programs`, sent on to upstream `POST /mentorship/v1/programs` as is. It has no
 * `status`, `logoUrl` or term `id`: upstream sets the status to `pending`, and the logo goes up in a second call.
 */
export interface MentorshipEnrollCreateRequest {
  projectId: string;
  projectSlug: string;
  projectName: string;
  projectLogoUrl?: string;
  name: string;
  description: string;
  repositoryUrl: string;
  websiteUrl?: string;
  codeOfConductUrl?: string;
  ciiProjectId?: string;
  /** The wizard's Technologies, joined with `', '`. Upstream keeps it apart from `skills`. */
  industry?: string;
  skills: string[];
  terms: MentorshipEnrollCreateTerm[];
  prerequisites: MentorshipEnrollCreatePrerequisite[];
  termsAccepted: true;
  /** The "Accept mentor requests" setting. Left out, a new program starts with it off and an update leaves it as it is. */
  acceptMentorRequests?: boolean;
  /**
   * The answer to "This program pays a stipend". Upstream requires it on create, so the BFF refuses a create without it; left out
   * of an update, the saved answer stays.
   */
  isPaid?: boolean;
}

/**
 * A saved open term in the edit wizard. `term` is the term as the wizard holds it, its term dates moved to the first of their month
 * for the month pickers; `stored` holds the dates upstream has, which Update sends back as they are while the admin leaves the
 * term's dates alone, so an edit elsewhere never moves them.
 */
export interface MentorshipEnrollSavedTerm {
  term: MentorshipProgramTerm;
  stored: Pick<MentorshipProgramTerm, 'startDate' | 'endDate' | 'applicationStartDate' | 'applicationEndDate'>;
}

/** One open term in the update body: `id` names a saved open term to change, and a term without one is created. */
export interface MentorshipEnrollUpdateTerm extends MentorshipEnrollCreateTerm {
  id?: string;
}

/**
 * Request body for `PATCH /api/mentorship/admin/programs/:programId`: the create body's program fields, without terms acceptance,
 * and `terms` as the program's full set of open terms. An open term left out is deleted, and closed terms are never sent; a
 * program with no open terms leaves `terms` out. The logo goes through its own route.
 */
export type MentorshipEnrollUpdateRequest = Omit<MentorshipEnrollCreateRequest, 'terms' | 'termsAccepted'> & { terms?: MentorshipEnrollUpdateTerm[] };

/**
 * One prerequisite as upstream stores it in a program's `task_templates`. `submitFile` is `'required'` when the mentee must attach a file,
 * and `custom` is `true` for one the admin wrote rather than a standard one.
 */
export interface MentorshipUpstreamTaskTemplate {
  name: string;
  description: string;
  submitFile: 'required' | null;
  dueDate: string | null;
  custom: boolean;
}

/** One open term in the upstream program update: RFC 3339 instants in UTC, and `id` only for a saved term. */
export interface MentorshipUpstreamOpenTerm {
  id?: string;
  name: string;
  start_date_time: string;
  end_date_time: string;
  application_start_date: string;
  application_end_date: string;
}

/**
 * Upstream body for `PATCH /mentorship/v1/programs/{id}`, a partial merge with snake_case keys. Every optional text field is
 * sent, `''` when blank, so an admin can clear it. `terms`, when sent, replaces the program's open terms in the same transaction.
 */
export interface MentorshipUpstreamProgramUpdate {
  name: string;
  description: string;
  repo_link: string;
  website_url: string;
  code_of_conduct: string;
  cii_project_id: string;
  industry: string;
  skills: string[];
  task_templates: MentorshipUpstreamTaskTemplate[];
  project_uid: string;
  project_slug: string;
  project_name: string;
  project_logo_url: string;
  terms?: MentorshipUpstreamOpenTerm[];
  /** Sent only when set, so a partial update leaves the "Accept mentor requests" setting as it is. */
  accept_mentor_requests?: boolean;
  /** Sent only when set, so a partial update leaves the "This program pays a stipend" answer as it is. */
  is_paid?: boolean;
}

/**
 * What the program looked like when the edit wizard opened. Validation compares against it, so a date the program already had
 * stays valid after it has passed.
 */
export interface MentorshipEnrollEditBaseline {
  terms: MentorshipProgramTerm[];
  prerequisites: MentorshipPrerequisite[];
}

/** Response from `POST /api/mentorship/admin/programs`: what the wizard keeps so a failed logo upload can retry without a second create. */
export interface MentorshipEnrollProgramRef {
  id: string;
  /** Falls back to `id` when upstream returns no slug. */
  slug: string;
  status: string;
}

/** Response from `POST /api/mentorship/admin/programs/:programId/logo`. */
export interface MentorshipProgramLogoUploadResult {
  logoUrl: string;
}

/**
 * The calls one Submit makes, in order. There is no review step: create already leaves the program `pending`. An edit's Update
 * makes `update` (the program fields and its open terms in one call), then `logo`.
 */
export type MentorshipEnrollSubmitStep = 'create' | 'update' | 'logo';

export type MentorshipEnrollSubmitPhase = 'idle' | 'creating' | 'updating' | 'uploading-logo' | 'failed' | 'done';

/** Shown in the wizard after a failed submit. `step` says which write failed; `message` is the banner text. */
export interface MentorshipEnrollSubmitFailure {
  step: MentorshipEnrollSubmitStep;
  message: string;
}

/** The upstream fields the BFF reads from the program a create returns. */
export interface MentorshipUpstreamCreatedProgram {
  id: string;
  slug?: string;
  status: string;
}

/** Upstream body from `POST /mentorship/v1/programs/{id}/logo-upload`. */
export interface MentorshipUpstreamLogoUpload {
  public_url: string;
  filename: string;
  content_type: string;
  size: number;
}

/**
 * Upstream body from `GET /mentorship/v1/programs/{id}/enroll-template`. Upstream omits an empty `prerequisites`, and a
 * prerequisite's `description`, `submitFile` and `dueDate` are `null` when unset.
 */
export interface MentorshipUpstreamEnrollTemplate {
  program: {
    id: string;
    name: string;
    description?: string | null;
    repo_link?: string | null;
    website_url?: string | null;
    code_of_conduct?: string | null;
    cii_project_id?: string | null;
    /** Comma-separated Technologies. */
    industry?: string | null;
    project_uid?: string | null;
    project_slug?: string | null;
    project_name?: string | null;
    project_logo_url?: string | null;
    logo_url?: string | null;
    accept_mentor_requests?: boolean;
    is_paid?: boolean;
  };
  skills?: string[] | null;
  /** The program's stored task templates, passed through as they are, so their keys are camelCase unlike `program`'s. */
  prerequisites?: { name: string; description?: string | null; submitFile?: string | null; dueDate?: string | null; custom?: boolean | null }[] | null;
}

/** Response from `GET /api/mentorship/admin/programs/:programId/enroll-template`: what the wizard copies from an existing program. */
export interface MentorshipEnrollImport {
  name: string;
  /** `null` when the template has no project uid. */
  project: MentorshipLfProject | null;
  description: string;
  repositoryUrl: string;
  websiteUrl: string;
  codeOfConductUrl: string;
  ciiProjectId: string;
  technologies: string[];
  skills: string[];
  prerequisites: MentorshipPrerequisite[];
  /** The program's current logo, `''` when it has none. Import leaves it out; the edit wizard shows it. */
  logoUrl: string;
  /** The program's "Accept mentor requests" setting. Import leaves it out, so a new program starts with it off; the edit wizard shows it. */
  acceptMentorRequests: boolean;
  /** The program's "This program pays a stipend" answer. Import leaves it out, so a new program starts unanswered; the edit wizard shows it. */
  isPaid: boolean;
}
