// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MENTORSHIP_MENTEE_DEMOGRAPHIC_GROUPS } from '../constants/mentorship-mentee.constants';
import type { MentorshipLfxProfileFields, MentorshipUpstreamLfxProfileFields } from './mentorship-lfx-profile-card.interface';
import type { MentorshipRegisterSubmitFailure } from './mentorship.interface';

// ---------------------------------------------------------------------------
// Become a Mentee form types
// ---------------------------------------------------------------------------

/**
 * Become a Mentee form state. Name, email, and avatar are not here — they come from the
 * signed-in LFX account, matching the mentor form's `MentorshipMentorRegisterForm`.
 * The five demographic fields are each optional and independently
 * consent-gated — a mentee can decline any of them without blocking submission.
 */
export interface MentorshipMenteeRegisterForm {
  introduction: string;
  skillsHave: string[];
  skillsWant: string[];
  additionalNotes: string;
  /** ISO 3166-1 alpha-2 code of the mentee's country of residence; `''` until one is picked. */
  country: string;
  ageConsent: boolean;
  age: string;
  raceEthnicityConsent: boolean;
  raceEthnicity: string;
  genderConsent: boolean;
  gender: string;
  incomeConsent: boolean;
  income: string;
  educationConsent: boolean;
  education: string;
  ageEligible: boolean;
  workAuthorized: boolean;
  noDuplicateProfile: boolean;
  complianceAccepted: boolean;
  termsAccepted: boolean;
}

/**
 * Field-keyed validation errors for the Become a Mentee form. Both skills fields are
 * required — mentors get matched against the skills the mentee has AND the skills the
 * mentee wants to improve, so a blank on either side breaks that match. The demographic
 * fields have no entries: each is optional unless its consent checkbox is checked, and
 * that pairing is enforced by the demographics section itself rather than surfaced as a
 * submit-blocking error.
 */
export interface MentorshipMenteeRegisterFieldErrors {
  introduction?: string;
  skillsHave?: string;
  skillsWant?: string;
  country?: string;
  ageEligible?: string;
  workAuthorized?: string;
  noDuplicateProfile?: string;
  complianceAccepted?: string;
  termsAccepted?: string;
}

/**
 * Body of `POST /api/mentorship/mentee/profile`. Built from the register form by
 * `buildMentorshipMenteeRegisterRequest`. `demographics` carries only answers whose consent box was
 * checked; it is omitted when there are none. The five flags are the real checkbox values, validated
 * `true` by both the client and the BFF. `lfxProfile` carries the name and avatar the profile card
 * shows; it is omitted when the card had none to give. The BFF adds the primary email itself.
 */
export interface MentorshipMenteeRegisterRequest {
  introduction: string;
  skillsHave: string[];
  skillsWant: string[];
  additionalNotes: string;
  /** ISO 3166-1 alpha-2 code from `COUNTRIES`; stored upstream as `address.country`. */
  country: string;
  demographics?: MentorshipMenteeDemographics;
  ageEligible: boolean;
  workAuthorized: boolean;
  noDuplicateProfile: boolean;
  complianceAccepted: boolean;
  termsAccepted: boolean;
  lfxProfile?: MentorshipLfxProfileFields;
}

/** A failed Become a Mentee submit, as `mapMentorshipRegisterFailure` classifies it. */
export type MentorshipMenteeRegisterSubmitFailure = MentorshipRegisterSubmitFailure<MentorshipMenteeRegisterFieldErrors>;

/** One selectable option in a mentee demographic question. */
export interface MentorshipDemographicOption {
  text: string;
  value: string;
}

/** One demographic question rendered by the demographics section, driven off `MENTORSHIP_MENTEE_DEMOGRAPHIC_ROWS`. */
export interface MentorshipMenteeDemographicRow {
  /** Form control holding the checked consent, e.g. `ageConsent`. */
  consentControl: keyof MentorshipMenteeRegisterForm;
  /** Form control holding the selected answer, e.g. `age`. */
  answerControl: keyof MentorshipMenteeRegisterForm;
  question: string;
  options: MentorshipDemographicOption[];
}

// ---------------------------------------------------------------------------
// Mentee page types
// ---------------------------------------------------------------------------

/** Underline tabs on the mentee shell at `/mentorship/mentee/*`. */
export type MentorshipMenteePageTab = 'overview' | 'tasks' | 'profile' | 'stipend';

/** One step of "How to claim your stipend" on the Stipend tab. */
export interface MentorshipMenteeStipendStep {
  title: string;
  description: string;
  /** When true, the description ends with "Get Paid has the steps.", linking the guide. */
  linksGetPaid?: boolean;
}

/**
 * Unified mentee task status — used by both applicant and accepted phases.
 *
 * | Backend value  | Display label |
 * |----------------|---------------|
 * | `pending`      | To Do         |
 * | `incomplete`   | To Do         |
 * | `in_progress`  | In Progress   |
 * | `submitted`    | Submitted     |
 * | `complete`     | Submitted     |
 *
 * NOTE: These are the stored `tasks.status` values plus `pending`, the status
 * dropdown's To Do option. They intentionally differ from
 * `MentorshipApplicantTaskStatus` (the kebab-case admin/mentor vocabulary:
 * `pending` / `in-progress` / `submitted` / `completed`), which the BFF maps to and from the stored values.
 */
export type MentorshipMenteeTaskStatus = 'pending' | 'incomplete' | 'in_progress' | 'submitted' | 'complete';

// ---------------------------------------------------------------------------
// Mentee application tasks — tasks grouped by application
// ---------------------------------------------------------------------------

/** `tasks.category`. A task with no category counts as non-prerequisite. */
export type MentorshipMenteeTaskCategory = 'prerequisite' | 'non_prerequisite';

/**
 * One task on a mentee application.
 *
 * BFF mapping from `GET /mentorship/v1/applications/{id}/tasks`:
 * - `submitFile` ← `'required'` when `tasks.submit_file` is set (upstream treats any value as required), else `null`
 * - `hasFile` ← whether `tasks.file` is set (upstream sends its download route, which the browser cannot fetch)
 * - `dueDate` ← `tasks.due_date` as its UTC midnight instant, else, for a prerequisite task, the term's application
 *   close as the end of its UTC day
 * - `submittedOn` ← `tasks.updated_on` when status is `submitted` or `complete`
 * - `updatedOn` ← `tasks.updated_on`
 */
export interface MentorshipMenteeApplicationTask {
  id: string;
  /**
   * Display text. Named `name` (not `title`) to mirror the `tasks` backend shape;
   * `buildMentorshipMenteeApplicationView` maps it onto the shared `title` view field.
   */
  name: string;
  description: string;
  category: MentorshipMenteeTaskCategory;
  status: MentorshipMenteeTaskStatus;
  /** `'required'` when the task needs a file before it can be submitted, else `null`. */
  submitFile: 'required' | null;
  /** Whether a submission file is stored; it downloads through `GET /api/mentorship/tasks/:taskId/file`. */
  hasFile: boolean;
  /**
   * ISO 8601 UTC instant, rendered via `DatePipe` with `'UTC'`. The BFF turns a bare date into a UTC
   * instant (a task's own due date at the start of its day, a term's application close at the end of
   * it), since `DatePipe` reads a bare date as local midnight.
   */
  dueDate?: string;
  /**
   * ISO 8601 instant, rendered via `DatePipe` with `'UTC'` like `dueDate`. Present when the task
   * is submitted. NOTE: this is a raw instant — unlike
   * `MentorshipMenteeApplicationHistoryEntry.submittedOn`, which is a BFF pre-formatted display string.
   */
  submittedOn?: string;
  /** ISO 8601 instant of the task's last change. */
  updatedOn: string;
}

/**
 * Display-ready task row for the mentee tasks UI.
 *
 * Built by `buildMentorshipMenteeTaskView` and consumed by the shared
 * `MenteeTaskRowComponent`, so the template reads flat fields instead of
 * recomputing presentation logic in bindings.
 */
export interface MentorshipMenteeTaskView {
  id: string;
  title: string;
  description: string;
  status: MentorshipMenteeTaskStatus;
  /** `true` when the task is in a submitted/complete state. */
  submitted: boolean;
  inProgress: boolean;
  /** Tailwind badge classes for the status pill. */
  statusClass: string;
  /** A submission file is stored (renders Download, and Replace or Remove while the file can change). */
  hasUploadedFile: boolean;
  /**
   * The task needs a file to be submitted and none is stored yet. Renders Upload, and gates the `submitted`
   * option, since upstream refuses that move without the file.
   */
  requiresFile: boolean;
  /** The reviewer completed the task, so upstream refuses any change to its file. */
  fileLocked: boolean;
  /** ISO 8601 UTC date string, or `null`. Rendered via `DatePipe` with `'UTC'`. */
  dueDate: string | null;
  /**
   * True once the due date has ended in UTC−12 (`mentorshipDeadlineCutoffMs`), when the task was built. A past-due task can no longer be
   * submitted, and its file can no longer be uploaded, replaced or removed; `false` when there is no due date.
   */
  pastDue: boolean;
  /**
   * ISO 8601 UTC date string, or `null`. Named for its value (like `dueDate`/`submittedDate`),
   * not "label" — the template formats it via `DatePipe` with `'UTC'` (same contract as `dueDate`).
   */
  submittedDate: string | null;
}

/** Task statuses a mentee may request. Upstream `incomplete` and `complete` are reviewer-only. */
export type MentorshipMenteeUpdatableTaskStatus = 'in_progress' | 'submitted';

/** BFF request body for `PATCH /api/mentorship/mentee/tasks/:taskId`. Any other key (e.g. `file`) is ignored and never forwarded. */
export interface MentorshipMenteeTaskStatusUpdateRequest {
  status: MentorshipMenteeUpdatableTaskStatus;
}

/** One status option in the mentee task row dropdown (`lfx-select` reads `disabled` through `optionDisabled`). */
export interface MentorshipMenteeTaskStatusOption {
  value: string;
  label: string;
  disabled: boolean;
}

/** A task status change the mentee just saved: the status it was saved from and the one it moved to. */
export interface MentorshipMenteeTaskStatusChange {
  from: MentorshipMenteeTaskStatus;
  to: MentorshipMenteeTaskStatus;
}

/** Derived dropdown state for one task row. */
export interface MentorshipMenteeTaskStatusOptionsState {
  options: MentorshipMenteeTaskStatusOption[];
  /** True when the mentee cannot change this task at all (submitted or complete). */
  locked: boolean;
  /** Reason text for a disabled forward move or a locked row; always rendered (sr-only unless `hintVisible`); `null` when none. */
  hint: string | null;
  /** True only for the actionable file-required case, where the hint is also shown visibly. */
  hintVisible: boolean;
}

/**
 * Display-ready application card, shared by the Overview and My Tasks tabs. `tasks` holds the
 * tasks the card tracks: the prerequisite tasks for a pending application, the
 * non-prerequisite tasks for an accepted one. The counts and `progressPercent` cover those tasks.
 */
export interface MentorshipMenteeApplicationView {
  id: string;
  /** Links the program name to its public page; empty when upstream sent none. */
  programId: string;
  programName: string;
  /** Absent when the program has no LF project; the card then shows only the term. */
  projectName?: string;
  termName: string;
  /** The program's logo for the card's avatar; the program's initial shows when it is absent. */
  programLogoUrl?: string;
  status: MentorshipMenteeApplicationStatus;
  /**
   * True for an accepted or graduated application: the card tracks its non-prerequisite tasks,
   * sits in the My Tasks accepted section and offers no Withdraw.
   */
  accepted: boolean;
  statusLabel: string;
  statusBadgeClass: string;
  progressLabel: string;
  submittedCount: number;
  totalCount: number;
  /** 0–100, rounded. */
  progressPercent: number;
  /** ISO 8601 instant: the latest change to the application or any of its tasks. */
  lastUpdatedOn: string;
  tasks: MentorshipMenteeTaskView[];
}

/**
 * Mentee's own profile fields on `/mentorship/mentee/profile`.
 *
 * BFF mapping from `user_profiles` (`profile_type = mentee`) — do not invent columns:
 * - `aboutMe` ← `introduction`
 * - `skillsHave` ← `skill_set.skills`
 * - `skillsWant` ← `skill_set.improvementSkills`
 * - `additionalNotes` ← `skill_set.comments`
 * - `country` ← `address.country` (ISO 3166-1 alpha-2), absent when none is stored
 */
export interface MentorshipMenteeProfileDetails {
  aboutMe: string;
  skillsHave: string[];
  skillsWant: string[];
  additionalNotes?: string;
  country?: string;
}

/** Status on an Application History row: the stored `applications.status` value. */
export type MentorshipMenteeApplicationHistoryStatus = MentorshipUpstreamApplicationStatus;

/**
 * One Application History row: an `applications` row with `role = mentee`, joined to
 * `program_terms` + `programs`. Mentees are not `program_members`.
 *
 * - `id` ← `applications.id`
 * - `programId` ← `programs.id`, used to link the row to the program's public page
 * - `programName` ← `programs.name` (`project_uid` is not a column — do not send a project)
 * - `termName` ← `program_terms.name`
 * - `submittedOn` ← BFF-formatted `applications.created_on`
 * - `status` ← `applications.status`
 */
export interface MentorshipMenteeApplicationHistoryEntry {
  id: string;
  programId: string;
  programName: string;
  termName: string;
  /**
   * BFF pre-formatted display string (e.g. `'Jun 28, 2026'`). Rendered verbatim — no `DatePipe` needed.
   * NOTE: differs from `MentorshipMenteeApplicationTask.submittedOn`, which is a raw ISO UTC instant
   * formatted client-side. Application History is display-only, so the BFF formats it.
   */
  submittedOn: string;
  status: MentorshipMenteeApplicationHistoryStatus;
}

/**
 * Voluntary demographic answers stored with the mentee profile. Tokens match
 * `MENTORSHIP_MENTEE_DEMOGRAPHIC_ROWS` option values. A missing field, a blank
 * string, or `preferNotToSay` means the mentee did not provide that answer.
 */
export interface MentorshipMenteeDemographics {
  age?: string;
  raceEthnicity?: string;
  gender?: string;
  income?: string;
  education?: string;
}

/** Response body from `GET /api/mentorship/mentee/profile`. */
export interface MentorshipMenteeProfileResponse {
  profile: MentorshipMenteeProfileDetails;
  history: MentorshipMenteeApplicationHistoryEntry[];
  /** Absent until the mentee has saved demographics. The apply page treats that as all "Not provided". */
  demographics?: MentorshipMenteeDemographics;
}

/** Skills group of a profile update. Sent whole: upstream replaces the whole `skill_set` column. */
export interface MentorshipMenteeSkillSetUpdate {
  skillsHave: string[];
  skillsWant: string[];
  /** Blank or omitted means no notes (the upstream key is left out, which clears them). */
  additionalNotes?: string;
}

/** Age, gender and race answers. Sent whole when any row changed; an omitted row has no stored answer. */
export interface MentorshipMenteeDemographicsGroupUpdate {
  age?: string;
  gender?: string;
  raceEthnicity?: string;
}

/** Income and education answers. Sent whole when any row changed; an omitted row has no stored answer. */
export interface MentorshipMenteeSocioeconomicsGroupUpdate {
  income?: string;
  education?: string;
}

/** Body of `PATCH /api/mentorship/mentee/profile`. Only changed groups are present; at least one is required. */
export interface MentorshipMenteeProfileUpdateRequest {
  /** The rich editor's HTML, stored as sent; held to the register rule (`getMentorshipMenteeIntroductionError`). Omitted means unchanged. */
  introduction?: string;
  skillSet?: MentorshipMenteeSkillSetUpdate;
  demographics?: MentorshipMenteeDemographicsGroupUpdate;
  socioeconomics?: MentorshipMenteeSocioeconomicsGroupUpdate;
  /** ISO 3166-1 alpha-2 code from `COUNTRIES`, written to `address.country`. Omitted means unchanged. */
  country?: string;
}

/** 200 body of `PATCH /api/mentorship/mentee/profile`: the saved profile, re-mapped. History is not returned. */
export interface MentorshipMenteeProfileUpdateResponse {
  profile: MentorshipMenteeProfileDetails;
  demographics?: MentorshipMenteeDemographics;
}

/** Values the profile edit drawer hands the diff builder (`form.getRawValue()` is assignable). */
export interface MentorshipMenteeProfileFormValue {
  introduction: string;
  skillsHave: string[];
  skillsWant: string[];
  additionalNotes: string;
  country: string;
}

/** `form.getRawValue()` of the demographics drawer: `${key}Consent` booleans and `${key}` answers per `MENTORSHIP_MENTEE_DEMOGRAPHIC_ROWS`. */
export type MentorshipMenteeDemographicsFormValue = Record<string, string | boolean>;

/** A demographics column the profile update writes: a key of `MENTORSHIP_MENTEE_DEMOGRAPHIC_GROUPS`. */
export type MentorshipMenteeDemographicGroupName = keyof typeof MENTORSHIP_MENTEE_DEMOGRAPHIC_GROUPS;

/** Both ids required to open `/mentorship/mentee/apply` and to return there after registration. */
export interface MentorshipMenteeApplyIds {
  programId: string;
  programTermId: string;
}

/** Header fields for the mentee apply page, from `GET /api/mentorship/mentee/apply-target`. */
export interface MentorshipMenteeApplyTarget {
  programName: string;
  /** Empty when upstream has no LF project on the program. */
  projectName: string;
  termName: string;
  /** Whether upstream says the term takes applications now (`accepting_applications` on its apply-target read). */
  acceptingApplications: boolean;
}

/**
 * Why the apply page shows a state in place of the form: the term was not found or cannot be
 * viewed, it is not taking applications, or the mentee already has an application for it.
 */
export type MentorshipMenteeApplyBlockedReason = 'not-found' | 'closed' | 'already-applied';

/** Copy for one of the apply page's blocked states. */
export interface MentorshipMenteeApplyBlockedState {
  icon: string;
  title: string;
  subtitle: string;
}

/**
 * A blocked state chosen by the reason upstream gave for refusing an application. `match` is a
 * lowercase fragment of the mentorship service's error message, which names the rule that failed.
 */
export interface MentorshipMenteeApplyUpstreamErrorState {
  match: string;
  state: MentorshipMenteeApplyBlockedState;
}

// ---------------------------------------------------------------------------
// Mentee overview — derived from the mentee's applications
// ---------------------------------------------------------------------------

/** `'empty'` when the mentee has no applications, `'applicant'` otherwise. */
export type MentorshipMenteePhase = 'empty' | 'applicant';

/**
 * Display status on an application card, derived from the stored status and the tasks:
 * - `'active'` — application accepted
 * - `'graduated'` — application graduated; otherwise shown like an accepted one
 * - `'awaiting-review'` — application pending, every prerequisite task submitted (or none assigned)
 * - `'in-progress'` — application pending, a prerequisite task still open or its tasks not read
 */
export type MentorshipMenteeApplicationStatus = 'active' | 'graduated' | 'awaiting-review' | 'in-progress';

/** Lightweight term reference for application cards. */
export interface MentorshipMenteeTermRef {
  id: string;
  /** Display name for the term (e.g. "Fall 2026"). */
  name: string;
  /** When the term ends, as upstream sends it (ISO 8601); absent when the term has no end date. The Stipend tab hides 6 months after it. */
  endDate?: string;
}

/**
 * One of the mentee's own applications, from `GET /api/mentorship/mentee/applications`. Dates
 * are raw ISO 8601 strings; the frontend derives the display status and formats the dates.
 *
 * BFF mapping from `GET /mentorship/v1/me/applications?role=mentee`:
 * - `programName` / `programLogoUrl` ← the embedded `program`
 * - `projectName` ← the embedded `program.project_name`; absent when the program has no LF project
 * - `programIsPaid` ← the embedded `program.is_paid`
 * - `term` ← the embedded `term`; `term.endDate` ← its `end_date`
 * - `tasks` ← `GET /mentorship/v1/applications/{id}/tasks`, read only with `withTasks=true` and
 *   only for pending, accepted and graduated applications; absent otherwise, never an empty stand-in
 */
export interface MentorshipMenteeApplication {
  id: string;
  programId: string;
  programName: string;
  programLogoUrl?: string;
  projectName?: string;
  /** Whether the program pays a stipend; absent reads as unpaid. Accepted and graduated mentees of a paid program get the Stipend tab until 6 months after the term ends. */
  programIsPaid?: boolean;
  term: MentorshipMenteeTermRef;
  upstreamStatus: MentorshipUpstreamApplicationStatus;
  createdOn: string;
  updatedOn: string;
  tasks?: MentorshipMenteeApplicationTask[];
}

/** Response body from `GET /api/mentorship/mentee/applications`. */
export interface MentorshipMenteeApplicationsResponse {
  data: MentorshipMenteeApplication[];
  total: number;
}

/**
 * Outcome for a past application row.
 * - `'not-selected'` is a display-friendly alias for `applications.status = 'declined'`.
 * - `'on-hold'` is `applications.status = 'hold'`.
 * - `'dropped-out'`, `'removed'` and `'admin-withdrawn'` are a mentorship a Program Admin ended without graduating the
 *   mentee (`dropped_out`, `removed`, `admin_withdrawn`).
 */
export type MentorshipMenteePastOutcome = 'not-selected' | 'withdrawn' | 'on-hold' | 'dropped-out' | 'removed' | 'admin-withdrawn';

/** One row in the Past Applications table. */
export interface MentorshipMenteePastApplication {
  id: string;
  /** Links the program name to its public page; empty when upstream sent none. */
  programId: string;
  programName: string;
  projectName?: string;
  termName: string;
  /** ISO 8601 instant the application was submitted, rendered via `DatePipe`. */
  createdOn: string;
  outcome: MentorshipMenteePastOutcome;
  outcomeLabel: string;
  /** Tailwind classes for the outcome badge. */
  outcomeBadgeClass: string;
}

/** The mentee overview, derived from the applications by `buildMentorshipMenteeOverview`. */
export interface MentorshipMenteeOverview {
  phase: MentorshipMenteePhase;
  /** Applications still awaiting a decision. */
  pendingCount: number;
  /** Tasks not yet submitted across every card. */
  openTaskCount: number;
  /** Pending, accepted and graduated applications, ordered active → graduated → awaiting review → in progress. */
  cards: MentorshipMenteeApplicationView[];
  /** Every other application, newest first. */
  past: MentorshipMenteePastApplication[];
}

/** Response body from `GET /api/mentorship/mentee/has-profile`. */
export interface MentorshipMenteeHasProfileResponse {
  hasProfile: boolean;
}

// ---------------------------------------------------------------------------
// Upstream mentorship service shapes (`/mentorship/v1/...`) the mentee BFF reads
// ---------------------------------------------------------------------------

/** List envelope the mentorship service wraps collection responses in. */
export interface MentorshipUpstreamListResponse<T> {
  data: T[];
  meta: {
    total: number;
    limit: number;
    offset: number;
  };
}

/**
 * `applications.status` as the mentorship service stores it. Never send `rejected` (program-only)
 * or `active` (directory filter only — persisted value is `accepted`). `dropped_out`, `removed` and `admin_withdrawn`
 * end an accepted mentee's mentorship without graduating them; only a Program Admin sets them.
 */
export type MentorshipUpstreamApplicationStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'withdrawn'
  | 'graduated'
  | 'dropped_out'
  | 'removed'
  | 'admin_withdrawn'
  | 'hold';

/** `program_terms.status` as the mentorship service stores it. */
export type MentorshipUpstreamProgramTermStatus = 'open' | 'closed' | 'deleted';

/** `tasks.status` as the mentorship service stores it. */
export type MentorshipUpstreamTaskStatus = 'incomplete' | 'in_progress' | 'submitted' | 'complete';

/** Which side of the program an application or profile belongs to. */
export type MentorshipUpstreamRole = 'mentor' | 'mentee';

/** Program summary embedded on an application row. */
export interface MentorshipUpstreamApplicationProgram {
  id: string;
  name: string;
  slug: string;
  logo_url?: string;
  /** Display name of the program's LF project; absent when the program has none. */
  project_name?: string;
  /** The program's "This program pays a stipend" answer. */
  is_paid?: boolean;
}

/** Term summary embedded on an application row. Dates are ISO 8601 strings. */
export interface MentorshipUpstreamApplicationTerm {
  id: string;
  name: string;
  status: MentorshipUpstreamProgramTermStatus;
  start_date?: string;
  end_date?: string;
  application_start_date?: string;
  application_end_date?: string;
}

/** One row from `GET /mentorship/v1/me/applications`. */
export interface MentorshipUpstreamApplication {
  id: string;
  program_term_id: string;
  user_id: string;
  role: MentorshipUpstreamRole;
  status: MentorshipUpstreamApplicationStatus;
  attendance_type?: 'full_time' | 'part_time';
  tasks_submitted: boolean;
  created_on: string;
  updated_on: string;
  program?: MentorshipUpstreamApplicationProgram;
  term?: MentorshipUpstreamApplicationTerm;
}

/** Body of `GET /mentorship/v1/programs/{programID}/terms/{termID}`. */
export interface MentorshipUpstreamProgramTerm {
  id: string;
  program_id: string;
  name: string;
  status: MentorshipUpstreamProgramTermStatus;
  start_date_time?: string;
  end_date_time?: string;
  application_start_date?: string;
  application_end_date?: string;
  created_on: string;
  updated_on: string;
}

/**
 * Body of `GET /mentorship/v1/programs/{programID}/terms/{termID}/apply-target`: the names for the mentee
 * apply page and whether upstream's submit check would accept an application today.
 */
export interface MentorshipUpstreamProgramTermApplyTarget {
  program_name: string;
  project_name?: string;
  term_name: string;
  accepting_applications: boolean;
}

/** One task row from the mentorship service. `due_date` is a date-only `YYYY-MM-DD` string. */
export interface MentorshipUpstreamTask {
  id: string;
  application_id?: string;
  program_term_id?: string;
  assignee_id: string;
  owner_id?: string;
  name?: string;
  description?: string;
  category?: 'prerequisite' | 'non_prerequisite';
  status: MentorshipUpstreamTaskStatus;
  custom: boolean;
  submit_file?: string;
  file?: string;
  due_date?: string;
  created_by?: string;
  created_on: string;
  updated_on: string;
}

/** Every task on some terms of a program, and whether a term's read stopped at the page cap with tasks left out. */
export interface MentorshipTermTasksRead {
  tasks: MentorshipUpstreamTask[];
  truncated: boolean;
}

/** `skill_set` column written by the mentee register: mirrors what `mapMentorshipMenteeProfile` reads. */
export interface MentorshipUpstreamMenteeSkillSetInput {
  skills: string[];
  improvementSkills: string[];
  comments: string;
}

/** `demographics` column: age band, gender token, race/ethnicity token (option values, not labels). */
export interface MentorshipUpstreamMenteeDemographicsInput {
  age?: string;
  gender?: string;
  race?: string;
}

/** `socioeconomics` column: income band and education level tokens. */
export interface MentorshipUpstreamMenteeSocioeconomicsInput {
  income?: string;
  educationLevel?: string;
}

/**
 * The `address` column. The mentee forms own only `country` (ISO 3166-1 alpha-2, which the HR
 * acceptance notice expands to a name); the index signature carries the legacy keys (`city`,
 * `address1`, `zipCode`) a profile update keeps, because upstream replaces the column whole.
 */
export interface MentorshipUpstreamMenteeAddress {
  country: string;
  [key: string]: unknown;
}

/**
 * Body of `PUT /mentorship/v1/me/profiles/mentee`. `user_id` and `profile_type` are overridden
 * upstream from the token and path; the name, email and logo come from the LFX profile, and phone and
 * slug are intentionally not sent. A PUT to an existing profile replaces ALL columns, which is why the
 * BFF pre-checks.
 */
export interface MentorshipUpstreamMenteeProfileInput extends MentorshipUpstreamLfxProfileFields {
  introduction: string;
  terms_and_conditions: boolean;
  age_eligible: boolean;
  work_eligible: boolean;
  skill_set: MentorshipUpstreamMenteeSkillSetInput;
  address: MentorshipUpstreamMenteeAddress;
  demographics?: MentorshipUpstreamMenteeDemographicsInput;
  socioeconomics?: MentorshipUpstreamMenteeSocioeconomicsInput;
}
/** Body for `PATCH /mentorship/v1/tasks/{id}/submission`. Upstream refuses `file` here: it is written only through the file route. */
export interface MentorshipUpstreamTaskSubmissionUpdate {
  status: MentorshipMenteeUpdatableTaskStatus;
}

/** Upstream `201` from `POST /mentorship/v1/tasks/{id}/file-upload`. */
export interface MentorshipUpstreamTaskFileUpload {
  /** The multipart file name cleaned to `[A-Za-z0-9._-]`, at most 100 characters; the download returns it. */
  filename: string;
  /** The type upstream detected from the bytes, not the one the browser sent. */
  content_type: string;
  size: number;
}

/** BFF `201` from `POST /api/mentorship/mentee/tasks/:taskId/file`. */
export interface MentorshipMenteeTaskFileUploadResponse {
  fileName: string;
  contentType: string;
  size: number;
}

/**
 * Body of `GET /mentorship/v1/me/profiles/{profileType}`. The JSON columns (`address`,
 * `demographics`, `socioeconomics`, `skill_set`, `profile_links`) are free-form on the
 * service side, so they stay `unknown` until a BFF mapper narrows them.
 */
export interface MentorshipUpstreamUserProfile {
  id: string;
  user_id: string;
  profile_type: MentorshipUpstreamRole;
  slug?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  logo_url?: string;
  introduction?: string;
  terms_and_conditions: boolean;
  address?: unknown;
  demographics?: unknown;
  socioeconomics?: unknown;
  skill_set?: unknown;
  profile_links?: unknown;
  created_on: string;
  updated_on: string;
}

/**
 * The `skill_set` column as the mentee profile update writes it. The index signature carries stored keys
 * the BFF does not model, which the update keeps because upstream replaces the column whole.
 */
export interface MentorshipUpstreamMenteeSkillSet {
  skills: string[];
  improvementSkills: string[];
  comments?: string;
  [key: string]: unknown;
}

/** The `demographics` column as the mentee profile update writes it, with any stored keys the BFF does not model. */
export interface MentorshipUpstreamMenteeDemographics {
  age?: string;
  gender?: string;
  race?: string;
  [key: string]: unknown;
}

/** The `socioeconomics` column as the mentee profile update writes it, with any stored keys the BFF does not model. */
export interface MentorshipUpstreamMenteeSocioeconomics {
  income?: string;
  educationLevel?: string;
  [key: string]: unknown;
}

/**
 * Body of `PATCH /mentorship/v1/me/profiles/mentee`. Every key is optional and an omitted key keeps
 * the stored value; a present JSON column replaces the stored one whole. Never `{}` or `null`.
 */
export interface MentorshipUpstreamMenteeProfileUpdate {
  /** HTML built by the BFF. `''` clears. */
  introduction?: string;
  skill_set?: MentorshipUpstreamMenteeSkillSet;
  demographics?: MentorshipUpstreamMenteeDemographics;
  socioeconomics?: MentorshipUpstreamMenteeSocioeconomics;
  address?: MentorshipUpstreamMenteeAddress;
}

/** An approved mentor the mentee may message, as upstream `GET /applications/{id}/contacts` lists it. No email address. */
export interface MentorshipUpstreamApplicationContactMentor {
  member_id: string;
  name: string;
}

/**
 * Upstream `GET /applications/{id}/contacts`: who an accepted or graduated mentee may message — the program's
 * approved mentors, and whether it has an approved Program Admin. The admin is never named.
 */
export interface MentorshipUpstreamApplicationContacts {
  mentors: MentorshipUpstreamApplicationContactMentor[] | null;
  has_program_admin: boolean;
}

/** Upstream `POST /applications/{id}/contacts/message` body. */
export interface MentorshipUpstreamApplicationContactMessage {
  mentor_member_ids: string[];
  program_admin: boolean;
  message: string;
}

/** An approved mentor the mentee may message: the `program_members` row ID and a display name. */
export interface MentorshipMenteeContactMentor {
  memberId: string;
  name: string;
}

/** BFF `GET /api/mentorship/mentee/applications/:applicationId/contacts` response. */
export interface MentorshipMenteeContacts {
  mentors: MentorshipMenteeContactMentor[];
  hasProgramAdmin: boolean;
}

/** BFF `POST /api/mentorship/mentee/applications/:applicationId/contacts/message` body. */
export interface MentorshipMenteeContactMessageRequest {
  mentorMemberIds: string[];
  programAdmin: boolean;
  message: string;
}

/** One recipient option in the contact dialog's dropdown: a mentor's member ID, or the Program Admin value. */
export interface MentorshipMenteeContactOption {
  label: string;
  value: string;
}

/** Data the mentee Overview passes to the contact dialog. */
export interface MentorshipMenteeContactDialogData {
  applicationId: string;
  programName: string;
}
