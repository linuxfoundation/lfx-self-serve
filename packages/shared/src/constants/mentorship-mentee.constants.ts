// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MentorshipMenteeApplyBlockedReason,
  MentorshipMenteeApplyBlockedState,
  MentorshipMenteeApplyUpstreamErrorState,
  MentorshipMenteeDemographicRow,
  MentorshipMenteeRegisterFieldErrors,
  MentorshipMenteeStipendStep,
} from '../interfaces/mentorship-mentee.interface';
import type { MentorshipRegisterFailureOptions } from '../interfaces/mentorship.interface';
import { COUNTRIES } from './countries.constants';

export const MENTORSHIP_MENTEE_REGISTER_TITLE = 'Become a Mentee';

/**
 * Split around the `*` so the template can render it in red, matching how every
 * required-field marker elsewhere on this form is styled.
 */
export const MENTORSHIP_MENTEE_REGISTER_SUBTITLE_PREFIX = 'Register as a mentee to apply for LFX mentorship programs. Fields marked ';
export const MENTORSHIP_MENTEE_REGISTER_SUBTITLE_SUFFIX = ' are required.';

/** Tells the mentee who can see their details, on the register form and in the profile edit drawer. */
export const MENTORSHIP_MENTEE_PROFILE_NOTICE =
  'Program Admins and mentors of the programs you apply to can see your mentee profile, email, country of residence and the other programs you applied to. If you are accepted, your name, picture, Introduction, skills and profile links are shown on the public site. Your mentee profile is separate from your LFX profile.';

export const MENTORSHIP_MENTEE_INTRODUCTION_INTRO =
  'This information is displayed on your mentee profile page. Your name, email and avatar come from your LFX profile.';
/** Canonical Introduction prompts — register placeholder and profile-edit list both derive from this. */
export const MENTORSHIP_MENTEE_PROFILE_ABOUT_PROMPTS = [
  'What is your current status, are you a student/transitioning into a new career?',
  'What are your goals and aspirations?',
  'Why are you interested in this mentorship opportunity?',
  'Tell us something that makes you unique as an applicant.',
] as const;
export const MENTORSHIP_MENTEE_INTRODUCTION_PLACEHOLDER = MENTORSHIP_MENTEE_PROFILE_ABOUT_PROMPTS.join('\n');

/** Matches `MENTORSHIP_MENTOR_INTRODUCTION_MAX`, since both feed the same kind of rich-text field. */
export const MENTORSHIP_MENTEE_INTRODUCTION_MAX = 3000;

export const MENTORSHIP_MENTEE_SKILLS_INTRO = 'Tell us about your current skills and the skills you want to grow, so we can match you with the right mentor.';
export const MENTORSHIP_MENTEE_SKILLS_HAVE_LABEL = 'What skills do you currently have?';
export const MENTORSHIP_MENTEE_SKILLS_WANT_LABEL = 'What skills would you like to improve?';
export const MENTORSHIP_MENTEE_ADDITIONAL_NOTES_LABEL = 'Anything else you want mentors to know?';
export const MENTORSHIP_MENTEE_ADDITIONAL_NOTES_PLACEHOLDER = 'Share any other context that would help a mentor get to know you.';

/** The Country card: on register, in the profile edit drawer, and on the profile details card. */
export const MENTORSHIP_MENTEE_COUNTRY_TITLE = 'Country';
export const MENTORSHIP_MENTEE_COUNTRY_INTRO =
  'Tell us the country you live in. The Linux Foundation HR team uses it to set your stipend amount on programs that pay one. Program Admins and mentors of the programs you apply to can see it.';
export const MENTORSHIP_MENTEE_COUNTRY_LABEL = 'Country of residence';
export const MENTORSHIP_MENTEE_COUNTRY_PLACEHOLDER = 'Select your country';
export const MENTORSHIP_MENTEE_COUNTRY_REQUIRED_MESSAGE = 'Select your country of residence.';
export const MENTORSHIP_MENTEE_COUNTRY_UNKNOWN_MESSAGE = 'Select a country from the list.';
/** The codes a mentee country may hold: the assigned ISO 3166-1 alpha-2 codes the dropdown offers, derived from `COUNTRIES`. */
export const MENTORSHIP_MENTEE_COUNTRY_CODES: ReadonlySet<string> = new Set<string>(COUNTRIES.map((country) => country.value));
export const MENTORSHIP_MENTEE_ADDITIONAL_NOTES_MAX = 1000;

export const MENTORSHIP_MENTEE_DEMOGRAPHICS_TITLE = 'Demographics';
export const MENTORSHIP_MENTEE_DEMOGRAPHICS_INTRO =
  'Optional and purely voluntary. Answers are confidential, are not shared with mentors, and are used only for aggregate diversity reporting.';

/** Identical consent text every demographic row's checkbox shows, per LFXV2 privacy copy. */
export const MENTORSHIP_MENTEE_DEMOGRAPHIC_CONSENT_LABEL = 'I consent to use of this information for the purpose listed above.';

export const MENTORSHIP_MENTEE_DEMOGRAPHICS_REMOVAL_NOTE_PREFIX = 'You may request removal of this information from Mentorship at any time by writing to ';
export const MENTORSHIP_MENTEE_DEMOGRAPHICS_REMOVAL_EMAIL = 'privacy@linuxfoundation.org';

/** The persisted opt-out token shared by every demographic row's answer dropdown (#1509). */
export const MENTORSHIP_MENTEE_DEMOGRAPHIC_PREFER_NOT_TO_SAY = 'preferNotToSay';

/**
 * The five demographic questions, each pairing a consent checkbox with its answer
 * dropdown so the section can `@for` over one data-driven list instead of five
 * hand-written blocks. Question text is reproduced verbatim from the program's
 * demographic survey; `value`s are the persisted contract (#1509) — normalised as
 * compact tokens rather than the display copy, so a future rewording of a label does
 * not silently invalidate stored answers. `MENTORSHIP_MENTEE_DEMOGRAPHIC_PREFER_NOT_TO_SAY`
 * repeats on every row so callers can filter opt-outs uniformly.
 */
export const MENTORSHIP_MENTEE_DEMOGRAPHIC_ROWS: MentorshipMenteeDemographicRow[] = [
  {
    consentControl: 'ageConsent',
    answerControl: 'age',
    question: 'How old are you?',
    options: [
      { text: '19 or younger', value: '-19' },
      { text: '20-39', value: '20-39' },
      { text: '40-60', value: '40-60' },
      { text: '61 or older', value: '61+' },
      { text: `I don't want to provide`, value: MENTORSHIP_MENTEE_DEMOGRAPHIC_PREFER_NOT_TO_SAY },
    ],
  },
  {
    consentControl: 'raceEthnicityConsent',
    answerControl: 'raceEthnicity',
    question: 'What is your racial or ethnic identity?',
    options: [
      { text: 'American Indian or Alaska Native', value: 'americanIndianOrAlaskaNative' },
      { text: 'Asian', value: 'asian' },
      { text: 'Black or African American', value: 'blackOrAfricanAmerican' },
      { text: 'Hispanic or Latino', value: 'hispanicOrLatino' },
      { text: 'Native Hawaiian or Other Pacific Islander', value: 'nativeHawaiianOrPacificIslander' },
      { text: 'White', value: 'white' },
      { text: 'Two or more races', value: 'twoOrMoreRaces' },
      { text: `I don't want to provide`, value: MENTORSHIP_MENTEE_DEMOGRAPHIC_PREFER_NOT_TO_SAY },
    ],
  },
  {
    consentControl: 'genderConsent',
    answerControl: 'gender',
    question: 'Which gender do you identify with?',
    options: [
      { text: 'Male', value: 'male' },
      { text: 'Female', value: 'female' },
      { text: 'Non-binary', value: 'nonBinary' },
      { text: `I don't want to provide`, value: MENTORSHIP_MENTEE_DEMOGRAPHIC_PREFER_NOT_TO_SAY },
    ],
  },
  {
    consentControl: 'incomeConsent',
    answerControl: 'income',
    question: 'Which socioeconomic class do you identify with?',
    options: [
      { text: 'Working class', value: 'workingClass' },
      { text: 'Lower middle class', value: 'lowerMiddleClass' },
      { text: 'Upper middle class', value: 'upperMiddleClass' },
      { text: 'Upper class', value: 'upperClass' },
      { text: `I don't want to provide`, value: MENTORSHIP_MENTEE_DEMOGRAPHIC_PREFER_NOT_TO_SAY },
    ],
  },
  {
    consentControl: 'educationConsent',
    answerControl: 'education',
    question: 'What is your education level?',
    options: [
      { text: 'Some high school', value: 'someHighSchool' },
      { text: 'Some college/technical training', value: 'someCollege' },
      { text: 'Completed college', value: 'college' },
      { text: `Completed master's degree`, value: 'masters' },
      { text: 'Completed Ph.D.', value: 'phd' },
      { text: `I don't want to provide`, value: MENTORSHIP_MENTEE_DEMOGRAPHIC_PREFER_NOT_TO_SAY },
    ],
  },
];

export const MENTORSHIP_MENTEE_ELIGIBILITY_TITLE = 'Eligibility Requirements';
export const MENTORSHIP_MENTEE_ELIGIBILITY_INTRO = 'Confirm each of the following before submitting your mentee registration.';

export const MENTORSHIP_MENTEE_AGE_ELIGIBLE_LABEL = 'I am at least 18 years of age, or will be by the time the mentorship program starts.';
export const MENTORSHIP_MENTEE_WORK_AUTHORIZED_LABEL = 'I am eligible to work in the country I reside in for the duration of the mentorship.';
export const MENTORSHIP_MENTEE_NO_DUPLICATE_PROFILE_LABEL =
  'I do not have another mentee profile on the LFX Mentorship platform and am not participating in another Linux Foundation mentorship program. Doing so will disqualify me from the program.';

export const MENTORSHIP_MENTEE_TERMS_INTRO =
  'Before you submit your mentee registration to the LFX Platform, review and accept the terms and conditions below.';

export const MENTORSHIP_MENTEE_EXPORT_DISCLAIMER =
  'At this moment we are not accepting applications from a person or entity restricted by U.S. export controls or sanction programs, or a resident of Cuba, Iran, North Korea, Syria, Sudan, Russian Federation or Crimea region of Ukraine.';

/** Success-toast copy shown once the mentee profile has been saved to the mentorship platform. */
export const MENTORSHIP_MENTEE_SUBMIT_SUCCESS_SUMMARY = 'Profile created';
export const MENTORSHIP_MENTEE_SUBMIT_SUCCESS_DETAIL = 'Your mentee profile has been saved.';

/** Error code the BFF puts on the 409 returned when a mentee profile already exists. */
export const MENTORSHIP_MENTEE_PROFILE_EXISTS_ERROR_CODE = 'MENTEE_PROFILE_EXISTS';

/**
 * Mentee-specific failure-banner copy for a rejected registration submit. The conflict, read-only and
 * fallback copy both register forms share is `MENTORSHIP_REGISTER_ERROR_*` in `mentorship.constants.ts`.
 */
export const MENTORSHIP_MENTEE_REGISTER_ERROR_PROFILE_EXISTS = 'You already have a mentee profile, so we did not overwrite it.';
export const MENTORSHIP_MENTEE_REGISTER_PROFILE_EXISTS_CONTINUE = 'Go to my mentee dashboard';
export const MENTORSHIP_MENTEE_REGISTER_ERROR_INELIGIBLE = 'We could not accept your registration. Please confirm the eligibility statements and try again.';

/** The form fields a server 400 can name; anything else in `errors[]` is ignored rather than shown against a field that does not exist. */
export const MENTORSHIP_MENTEE_REGISTER_FIELD_KEYS: readonly (keyof MentorshipMenteeRegisterFieldErrors)[] = [
  'introduction',
  'skillsHave',
  'skillsWant',
  'country',
  'ageEligible',
  'workAuthorized',
  'noDuplicateProfile',
  'complianceAccepted',
  'termsAccepted',
];

/** How `mapMentorshipRegisterFailure` classifies a rejected Become a Mentee submit. */
export const MENTORSHIP_MENTEE_REGISTER_FAILURE_OPTIONS: MentorshipRegisterFailureOptions<MentorshipMenteeRegisterFieldErrors> = {
  profileExistsCode: MENTORSHIP_MENTEE_PROFILE_EXISTS_ERROR_CODE,
  profileExistsMessage: MENTORSHIP_MENTEE_REGISTER_ERROR_PROFILE_EXISTS,
  fieldKeys: MENTORSHIP_MENTEE_REGISTER_FIELD_KEYS,
  ineligibleMessage: MENTORSHIP_MENTEE_REGISTER_ERROR_INELIGIBLE,
};

// ---------------------------------------------------------------------------
// Mentee shell page — tab metadata, overview, and tasks
// ---------------------------------------------------------------------------

import type {
  MentorshipMenteeApplicationHistoryStatus,
  MentorshipMenteeApplicationStatus,
  MentorshipMenteePastOutcome,
  MentorshipMenteeProfileResponse,
  MentorshipMenteeTaskStatus,
  MentorshipMenteeUpdatableTaskStatus,
  MentorshipUpstreamApplicationStatus,
} from '../interfaces/mentorship-mentee.interface';

// ---------------------------------------------------------------------------
// Tab config — My Tasks is always shown and renders its own empty state
// ---------------------------------------------------------------------------

export const MENTORSHIP_MENTEE_TABS = [
  { value: 'overview' as const, label: 'Overview' },
  { value: 'tasks' as const, label: 'My Tasks' },
  { value: 'profile' as const, label: 'Mentee Profile' },
] as const;

/**
 * The Stipend tab (linuxfoundation/lfx-mentorship#521), last in the row and shown only to a mentee with an accepted or graduated
 * application on a program that pays a stipend. Graduated counts because the second installment is claimed after graduation.
 */
export const MENTORSHIP_MENTEE_STIPEND_TAB = { value: 'stipend' as const, label: 'Stipend' } as const;

/** How many months after the term's end month the Stipend tab stays (linuxfoundation/lfx-mentorship#551). */
export const MENTORSHIP_MENTEE_STIPEND_TAB_MONTHS = 6;

// ---------------------------------------------------------------------------
// Stipend tab — the same text for every paid program: no amounts, dates or payment status
// ---------------------------------------------------------------------------

export const MENTORSHIP_MENTEE_STIPEND_TITLE = 'Your program pays a stipend';
export const MENTORSHIP_MENTEE_STIPEND_INTRO = 'You claim it yourself in Expensify, the tool the Linux Foundation uses to pay stipends.';
export const MENTORSHIP_MENTEE_STIPEND_STEPS_TITLE = 'How to claim your stipend';
/** The claim steps, in order. The step with `linksGetPaid` ends with a link to the Get Paid guide. */
export const MENTORSHIP_MENTEE_STIPEND_STEPS: readonly MentorshipMenteeStipendStep[] = [
  { title: 'Get a satisfactory evaluation', description: 'You claim each installment after a satisfactory evaluation.' },
  { title: 'Submit an expense report in Expensify', description: 'One report per installment.', linksGetPaid: true },
  { title: 'Your Program Admin approves it', description: 'Then the Linux Foundation pays you.' },
];
export const MENTORSHIP_MENTEE_STIPEND_GUIDES_TITLE = 'Guides';
export const MENTORSHIP_MENTEE_STIPEND_CONTACT = 'Questions about the stipend of your program? Contact your Program Admin.';
export const MENTORSHIP_MENTEE_STIPEND_EXPENSIFY_LABEL = 'Open Expensify';
export const MENTORSHIP_EXPENSIFY_URL = 'https://www.expensify.com';
export const MENTORSHIP_MENTEE_STIPEND_GET_PAID_LABEL = 'Get Paid';
export const MENTORSHIP_MENTEE_STIPEND_GET_PAID_DESCRIPTION = 'Step-by-step guide to the expense report';
export const MENTORSHIP_MENTEE_STIPEND_AMOUNTS_LABEL = 'Stipend Amounts by Country';
export const MENTORSHIP_MENTEE_STIPEND_AMOUNTS_DESCRIPTION = 'Guideline amounts by country of residence';
/** Paths of the stipend guides on the mentorship site, joined to its base with `buildMentorshipDocsUrl`. */
export const MENTORSHIP_STIPEND_GET_PAID_PATH = '/docs/stipends/get-paid';
export const MENTORSHIP_STIPEND_AMOUNTS_PATH = '/docs/stipends/stipend-amounts';

// ---------------------------------------------------------------------------
// Shell labels
// ---------------------------------------------------------------------------

export const MENTORSHIP_MENTEE_SHELL_TITLE = 'My Mentorship';
export const MENTORSHIP_MENTEE_FIND_PROGRAM_LABEL = 'Find a Program';
export const MENTORSHIP_MENTEE_TASKS_URL = '/mentorship/mentee/tasks';

// ---------------------------------------------------------------------------
// Overview — empty phase
// ---------------------------------------------------------------------------

export const MENTORSHIP_MENTEE_EMPTY_TITLE = "You haven't applied to a program yet";
export const MENTORSHIP_MENTEE_EMPTY_SUBTITLE =
  'Browse open programs and apply to up to three in a term. Your applications, prerequisite tasks and decisions will show up here.';
export const MENTORSHIP_MENTEE_OVERVIEW_LOAD_ERROR = 'We could not load your mentee overview. Please retry.';

// ---------------------------------------------------------------------------
// Overview — applicant phase
// ---------------------------------------------------------------------------

export const MENTORSHIP_MENTEE_APPLICANT_BANNER_TITLE_SUFFIX_SINGULAR = 'application under review';
export const MENTORSHIP_MENTEE_APPLICANT_BANNER_TITLE_SUFFIX_PLURAL = 'applications under review';
export const MENTORSHIP_MENTEE_APPLICANT_BANNER_BODY =
  'Program admins review submissions after the application window closes. Finish the prerequisite tasks to be considered.';
export const MENTORSHIP_MENTEE_APPLICANT_BANNER_LIMIT_SUFFIX =
  ' You can hold three applications at a time and you are at the limit — withdraw one before you apply to another program.';
export const MENTORSHIP_MENTEE_APPLICATION_LIMIT = 3;

export const MENTORSHIP_MENTEE_APPLICATION_STATUS_LABELS: Record<MentorshipMenteeApplicationStatus, string> = {
  active: 'Active',
  graduated: 'Graduated',
  'awaiting-review': 'Awaiting Review',
  'in-progress': 'In Progress',
};

/**
 * Runtime Tailwind class map for the application status badge. Spread into the
 * Tailwind safelist, since these tokens live outside the app's `content` glob.
 */
export const MENTORSHIP_MENTEE_APPLICATION_STATUS_CLASSES: Record<MentorshipMenteeApplicationStatus, string> = {
  active: 'bg-blue-50 text-blue-700',
  graduated: 'bg-violet-50 text-violet-700',
  'awaiting-review': 'bg-amber-50 text-amber-700',
  'in-progress': 'bg-emerald-50 text-emerald-700',
};

/** Display order of the application cards on the Overview and My Tasks tabs. */
export const MENTORSHIP_MENTEE_APPLICATION_STATUS_ORDER: readonly MentorshipMenteeApplicationStatus[] = [
  'active',
  'graduated',
  'awaiting-review',
  'in-progress',
];

/**
 * Progress label per card status. An accepted (active) or graduated card counts its
 * non-prerequisite tasks; a pending card counts its prerequisite tasks.
 */
export const MENTORSHIP_MENTEE_APPLICATION_PROGRESS_LABELS: Record<MentorshipMenteeApplicationStatus, string> = {
  active: 'Tasks',
  graduated: 'Tasks',
  'awaiting-review': 'Prerequisite Tasks',
  'in-progress': 'Prerequisite Tasks',
};

/**
 * Upstream application statuses that land in Past Applications, and the outcome each
 * one shows. `pending`, `accepted` and `graduated` are absent because they render as cards.
 * A mentorship ended without graduating is shown by its real status, so the mentee can tell
 * whether they may apply again.
 */
export const MENTORSHIP_MENTEE_PAST_OUTCOME_BY_STATUS: Partial<Record<MentorshipUpstreamApplicationStatus, MentorshipMenteePastOutcome>> = {
  declined: 'not-selected',
  withdrawn: 'withdrawn',
  hold: 'on-hold',
  dropped_out: 'dropped-out',
  removed: 'removed',
  admin_withdrawn: 'admin-withdrawn',
};

export const MENTORSHIP_MENTEE_PAST_OUTCOME_LABELS: Record<MentorshipMenteePastOutcome, string> = {
  'not-selected': 'Not selected',
  withdrawn: 'Withdrawn',
  'on-hold': 'On Hold',
  'dropped-out': 'Dropped out',
  removed: 'Removed',
  'admin-withdrawn': 'Withdrawn by admin',
};

/** Runtime Tailwind class map for the past-outcome badge. Spread into the Tailwind safelist. */
export const MENTORSHIP_MENTEE_PAST_OUTCOME_CLASSES: Record<MentorshipMenteePastOutcome, string> = {
  'not-selected': 'bg-red-100 text-red-600',
  withdrawn: 'bg-gray-100 text-gray-600',
  'on-hold': 'bg-blue-100 text-blue-700',
  'dropped-out': 'bg-red-100 text-red-600',
  removed: 'bg-red-100 text-red-600',
  'admin-withdrawn': 'bg-gray-100 text-gray-600',
};

export const MENTORSHIP_MENTEE_WITHDRAW_LABEL = 'Withdraw';
export const MENTORSHIP_MENTEE_WITHDRAW_CANCEL_LABEL = 'Cancel';
export const MENTORSHIP_MENTEE_WITHDRAW_CONFIRM_HEADER = 'Withdraw Application';
export const MENTORSHIP_MENTEE_WITHDRAW_CONFIRM_MESSAGE = 'Are you sure you want to withdraw this application? Its mentors will no longer review it.';
export const MENTORSHIP_MENTEE_WITHDRAW_SUCCESS_SUMMARY = 'Application withdrawn';
export const MENTORSHIP_MENTEE_WITHDRAW_SUCCESS_DETAIL = 'Your application has been withdrawn.';
export const MENTORSHIP_MENTEE_WITHDRAW_ERROR_SUMMARY = 'Could not withdraw the application';
export const MENTORSHIP_MENTEE_WITHDRAW_ERROR_FALLBACK = 'Something went wrong. Please try again.';
export const MENTORSHIP_MENTEE_WITHDRAW_TOAST_LIFE = 5000;

/**
 * The code the BFF's impersonation guard (`blockDuringImpersonation`) puts on its 403. That 403
 * says nothing about the application, so the mentee pages that write (withdraw, apply) show the
 * server's message and leave what is on screen as it is.
 */
export const MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE = 'IMPERSONATION_READ_ONLY';

/**
 * Withdraw failures that mean the mentee's view of the application is out of date, keyed by
 * status: 409 is upstream refusing a transition out of anything but `pending`, 403 is the
 * applicant check failing, and 404 is an application that no longer exists. The page shows
 * this copy and re-reads the applications; any other status shows the fallback and keeps them.
 */
export const MENTORSHIP_MENTEE_WITHDRAW_STALE_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  403: 'You can no longer withdraw this application. Your applications have been refreshed.',
  404: 'This application no longer exists. Your applications have been refreshed.',
  409: 'This application is no longer pending, so it cannot be withdrawn. Your applications have been refreshed.',
};
export const MENTORSHIP_MENTEE_COMPLETION_LETTER_LABEL = 'Email me my completion letter';
export const MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_SUMMARY = 'Completion letter sent';
export const MENTORSHIP_MENTEE_COMPLETION_LETTER_SUCCESS_DETAIL = 'We sent your completion letter to the email address on your account.';
export const MENTORSHIP_MENTEE_COMPLETION_LETTER_ERROR_SUMMARY = 'Could not send the completion letter';
export const MENTORSHIP_MENTEE_COMPLETION_LETTER_ERROR_FALLBACK = 'Something went wrong. Please try again.';
export const MENTORSHIP_MENTEE_COMPLETION_LETTER_TOAST_LIFE = 5000;

/**
 * Completion letter failures that mean the mentee's view of the application is out of date, keyed
 * by status: 404 is an application that is no longer theirs or no longer exists, and 409 is
 * upstream refusing an application that is no longer graduated. The page shows this copy and
 * re-reads the applications; any other status shows the message the BFF sent (or the fallback when
 * it sent none a person wrote) and keeps them.
 */
export const MENTORSHIP_MENTEE_COMPLETION_LETTER_STALE_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  404: 'This application no longer exists. Your applications have been refreshed.',
  409: 'This application is no longer graduated, so it has no completion letter. Your applications have been refreshed.',
};
export const MENTORSHIP_MENTEE_VIEW_TASKS_LABEL = 'View Tasks';
export const MENTORSHIP_MENTEE_PAST_APPLICATIONS_TITLE = 'Past Applications';

// ---------------------------------------------------------------------------
// Tasks tab — unified task status labels, classes, and dropdown options
// ---------------------------------------------------------------------------

export const MENTORSHIP_MENTEE_TASK_STATUS_LABELS: Record<MentorshipMenteeTaskStatus, string> = {
  pending: 'To Do',
  incomplete: 'To Do',
  in_progress: 'In Progress',
  submitted: 'Submitted',
  complete: 'Submitted',
};

export const MENTORSHIP_MENTEE_TASK_STATUS_CLASSES: Record<MentorshipMenteeTaskStatus, string> = {
  pending: 'bg-gray-100 !text-gray-600',
  incomplete: 'bg-gray-100 !text-gray-600',
  in_progress: 'bg-blue-100 !text-blue-700',
  submitted: 'bg-emerald-100 !text-emerald-700',
  complete: 'bg-emerald-100 !text-emerald-700',
};

/**
 * Selectable task statuses in the dropdown (every card) — the single source of
 * truth for which statuses a mentee can pick. `incomplete` / `complete` are
 * backend aliases that collapse onto these three.
 */
export const MENTORSHIP_MENTEE_TASK_SELECTABLE_STATUSES: readonly MentorshipMenteeTaskStatus[] = ['pending', 'in_progress', 'submitted'];

/** Dropdown options for the task status selector (every card). Labels derived from the label map so edits propagate. */
export const MENTORSHIP_MENTEE_TASK_STATUS_OPTIONS: { value: MentorshipMenteeTaskStatus; label: string }[] = MENTORSHIP_MENTEE_TASK_SELECTABLE_STATUSES.map(
  (value) => ({ value, label: MENTORSHIP_MENTEE_TASK_STATUS_LABELS[value] })
);

/**
 * Filter chip options on an accepted application's My Tasks card. `null` value = show all.
 * Derived from `MENTORSHIP_MENTEE_TASK_STATUS_OPTIONS` (the single source of truth
 * for selectable statuses) plus a leading "All" chip, so new status options
 * propagate here automatically.
 */
export const MENTORSHIP_MENTEE_TASK_FILTER_OPTIONS: { value: MentorshipMenteeTaskStatus | null; label: string }[] = [
  { value: null, label: 'All' },
  ...MENTORSHIP_MENTEE_TASK_STATUS_OPTIONS,
];

/** Natural case — the template applies the `uppercase` Tailwind class for display. */
export const MENTORSHIP_MENTEE_TASKS_TAB_PREREQUISITE_LABEL = 'Prerequisite Tasks';

export const MENTORSHIP_MENTEE_TASKS_EMPTY_TITLE = 'No tasks yet';
export const MENTORSHIP_MENTEE_TASKS_EMPTY_SUBTITLE = 'Tasks from the programs you apply to will appear here. Browse open programs to get started.';
export const MENTORSHIP_MENTEE_TASKS_LOAD_ERROR = 'Could not load your tasks. Please retry.';
export const MENTORSHIP_MENTEE_TASKS_APPLICATION_EMPTY = 'No tasks for this application yet.';

// ---------------------------------------------------------------------------
// Tasks tab — status change (PATCH /mentorship/v1/tasks/{id}/submission)
// ---------------------------------------------------------------------------

/**
 * The only statuses a mentee can request: `pending → in_progress`, `in_progress → submitted` and
 * `submitted → in_progress` (until the reviewer completes the task). `incomplete` and `complete` are
 * reviewer-only, and anything else is a 409 upstream. The BFF never sends `file`: uploading a file marks
 * the task submitted on its own, and the stored file satisfies upstream's file check on a status change.
 */
export const MENTORSHIP_MENTEE_UPDATABLE_TASK_STATUSES: readonly MentorshipMenteeUpdatableTaskStatus[] = ['in_progress', 'submitted'];
export const MENTORSHIP_MENTEE_TASK_STATUS_TOAST_LIFE = 5000;
export const MENTORSHIP_MENTEE_TASK_STATUS_SUCCESS_SUMMARY = 'Task updated';
export const MENTORSHIP_MENTEE_TASK_STATUS_SUCCESS_DETAIL = 'Your task status has been saved.';
export const MENTORSHIP_MENTEE_TASK_STATUS_ERROR_SUMMARY = 'Could not update task';
export const MENTORSHIP_MENTEE_TASK_STATUS_ERROR_FALLBACK = 'We could not update this task right now. Please try again.';

/**
 * Statuses where the local view is stale, so the applications are re-read after the toast. A 400 counts:
 * the row only sends a task id and a status it has already validated, so in practice it is upstream's
 * file-required check, which means the cached task no longer says whether a file is stored or needed.
 */
export const MENTORSHIP_MENTEE_TASK_STATUS_STALE_STATUSES: readonly number[] = [400, 403, 404, 409];

/**
 * Status-change failures with their own copy, keyed by status. A 400 is either the BFF rejecting the
 * request or upstream's file-required check, which the client cannot tell apart, so its copy covers both;
 * the BFF's past-due 400 carries `MENTORSHIP_MENTEE_TASK_PAST_DUE_ERROR_CODE` and shows its own message.
 * A 403 can come from the gateway's assignee check or the service's; the OpenFGA assignee tuple is written
 * asynchronously, so a valid assignee may see one just after the task is created. The stale statuses
 * (400, 403, 404, 409) re-read the applications; any other status shows the fallback and keeps them.
 */
export const MENTORSHIP_MENTEE_TASK_STATUS_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  400: 'This task could not be updated. If it needs a file, upload one first. Your tasks have been refreshed.',
  403: 'You do not have permission to update this task right now. If it is assigned to you, try again in a moment. Your tasks have been refreshed.',
  404: 'This task no longer exists. Your tasks have been refreshed.',
  409: 'This task has already moved on, so your change was not applied. Your tasks have been refreshed.',
};

/**
 * Error code on the BFF's 400 when a mentee submits a task after its due date. Upstream enforces no
 * deadline, so the BFF checks the task's own `due_date` (the end of that date in UTC−12) before forwarding.
 */
export const MENTORSHIP_MENTEE_TASK_PAST_DUE_ERROR_CODE = 'TASK_PAST_DUE';
export const MENTORSHIP_MENTEE_TASK_PAST_DUE_MESSAGE = 'The due date for this task has passed, so it can no longer be submitted or reopened.';
/** The same 400 code, on a file upload or removal after the due date. */
export const MENTORSHIP_MENTEE_TASK_FILE_PAST_DUE_MESSAGE = 'The due date for this task has passed, so its file can no longer change.';

// ---------------------------------------------------------------------------
// Task submission files
// ---------------------------------------------------------------------------

/** Upstream's cap on a task file (20 MiB). The picker, the BFF's raw body parser and upstream all use it. */
export const MENTORSHIP_MENTEE_TASK_FILE_MAX_BYTES = 20 * 1024 * 1024;
/** Extensions the picker offers and the BFF accepts. Upstream decides from the bytes: PDF, DOC, DOCX or UTF-8 text. */
export const MENTORSHIP_MENTEE_TASK_FILE_EXTENSIONS: readonly string[] = ['.pdf', '.doc', '.docx', '.txt'];
export const MENTORSHIP_MENTEE_TASK_FILE_ACCEPT = MENTORSHIP_MENTEE_TASK_FILE_EXTENSIONS.join(',');
/** The browser sends the raw bytes with this type, and the BFF's parser reads no other; upstream ignores the type it is sent. */
export const MENTORSHIP_MENTEE_TASK_FILE_UPLOAD_CONTENT_TYPE = 'application/octet-stream';
/**
 * Request header that carries the file's name, URI-encoded. A header rather than a query value, because the request
 * logger writes the URL on every line and a mentee's file name often carries their own name.
 */
export const MENTORSHIP_MENTEE_TASK_FILE_NAME_HEADER = 'X-File-Name';
export const MENTORSHIP_MENTEE_TASK_FILE_TOO_LARGE_MESSAGE = 'The file is larger than 20 MB.';
export const MENTORSHIP_MENTEE_TASK_FILE_TYPE_MESSAGE = 'Upload a PDF, DOC, DOCX or plain-text file.';
export const MENTORSHIP_MENTEE_TASK_FILE_UPLOAD_SUCCESS_SUMMARY = 'File uploaded';
/** Upstream marks the task submitted with every upload. */
export const MENTORSHIP_MENTEE_TASK_FILE_UPLOAD_SUCCESS_DETAIL = 'Your file has been saved and the task marked as submitted.';
export const MENTORSHIP_MENTEE_TASK_FILE_UPLOAD_ERROR_SUMMARY = 'Could not upload file';
export const MENTORSHIP_MENTEE_TASK_FILE_REMOVE_SUCCESS_SUMMARY = 'File removed';
export const MENTORSHIP_MENTEE_TASK_FILE_REMOVE_SUCCESS_DETAIL = 'Your file has been removed.';
export const MENTORSHIP_MENTEE_TASK_FILE_REMOVE_ERROR_SUMMARY = 'Could not remove file';
export const MENTORSHIP_MENTEE_TASK_FILE_ERROR_FALLBACK = 'We could not change this file right now. Please try again.';

/**
 * Upload and removal failures with their own copy, keyed by status. A 400 is an empty or unreadable file, or the BFF's
 * past-due check, which carries `MENTORSHIP_MENTEE_TASK_PAST_DUE_ERROR_CODE` and shows its own message. A 409 is a
 * completed task's file, or removing a submitted task's file, which can only be replaced. A 503 means object storage is
 * not configured upstream.
 */
export const MENTORSHIP_MENTEE_TASK_FILE_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  400: 'This file could not be uploaded. Choose a file that is not empty.',
  403: 'You do not have permission to change this file. Your tasks have been refreshed.',
  404: 'This task no longer exists. Your tasks have been refreshed.',
  409: 'This file can no longer change that way. Your tasks have been refreshed.',
  413: MENTORSHIP_MENTEE_TASK_FILE_TOO_LARGE_MESSAGE,
  415: MENTORSHIP_MENTEE_TASK_FILE_TYPE_MESSAGE,
  503: 'File uploads are unavailable right now. Please try again later.',
};

/** File failures that mean the cached task is out of date, so the applications are re-read after the toast. */
export const MENTORSHIP_MENTEE_TASK_FILE_STALE_STATUSES: readonly number[] = [403, 404, 409];

/**
 * Reasons a status option is unavailable. They are read by assistive tech; the file-required and past-due
 * ones also show on screen. The past-due hint also describes the disabled Upload button.
 */
export const MENTORSHIP_MENTEE_TASK_HINT_FILE_REQUIRED = 'This task needs a file before it can be submitted. Upload one first.';
export const MENTORSHIP_MENTEE_TASK_HINT_PAST_DUE = 'The due date has passed, so this task can no longer be submitted.';
export const MENTORSHIP_MENTEE_TASK_HINT_START_FIRST = 'Start the task before submitting it.';
export const MENTORSHIP_MENTEE_TASK_HINT_LOCKED = 'Completed tasks can only be changed by your mentor.';
export const MENTORSHIP_MENTEE_TASK_HINT_SUBMITTED_PAST_DUE = 'The due date has passed, so this submission can no longer be reopened.';

// ---------------------------------------------------------------------------
// Profile tab constants
// ---------------------------------------------------------------------------

export const MENTORSHIP_MENTEE_PROFILE_DETAILS_TITLE = 'Mentee Profile';
export const MENTORSHIP_MENTEE_PROFILE_EDIT_LABEL = 'Edit Mentee Profile';
export const MENTORSHIP_MENTEE_PROFILE_ABOUT_LABEL = 'Introduction';
export const MENTORSHIP_MENTEE_PROFILE_SKILLS_HAVE_LABEL = 'Skills';
export const MENTORSHIP_MENTEE_PROFILE_SKILLS_WANT_LABEL = 'Areas to Improve';
export const MENTORSHIP_MENTEE_PROFILE_NOTES_LABEL = 'Additional Notes';
export const MENTORSHIP_MENTEE_PROFILE_ABOUT_EMPTY = 'No introduction added yet.';
export const MENTORSHIP_MENTEE_PROFILE_SKILLS_EMPTY = 'No skills added yet.';
export const MENTORSHIP_MENTEE_PROFILE_SKILLS_WANT_EMPTY = 'No areas to improve added yet.';
export const MENTORSHIP_MENTEE_PROFILE_NOTES_EMPTY = 'No additional notes added yet.';
export const MENTORSHIP_MENTEE_PROFILE_COUNTRY_EMPTY = 'No country added yet.';

// ---------------------------------------------------------------------------
// Mentee apply page — `/mentorship/mentee/apply?programId=&programTermId=`
// ---------------------------------------------------------------------------

/** Router `state` key set after a validated registration so the apply guard allows that one return trip. */
export const MENTORSHIP_MENTEE_PROFILE_CREATED_STATE = 'menteeProfileCreated';

export const MENTORSHIP_MENTEE_APPLY_TITLE_PREFIX = 'Apply to ';
export const MENTORSHIP_MENTEE_APPLY_PROFILE_TITLE = 'Your Mentee Profile';
export const MENTORSHIP_MENTEE_APPLY_PROFILE_SUBTITLE =
  'Your introduction, skills and links are used from your mentee profile and shared with the mentors reviewing this application.';

export const MENTORSHIP_MENTEE_APPLY_DEMOGRAPHICS_OPTIONAL = '(optional)';
export const MENTORSHIP_MENTEE_APPLY_DEMOGRAPHICS_INTRO =
  'Collected only for aggregate diversity reporting. Kept confidential, never shared with mentors reviewing this application.';
export const MENTORSHIP_MENTEE_APPLY_DEMOGRAPHICS_EDIT_LABEL = 'Edit Demographics';
export const MENTORSHIP_MENTEE_APPLY_DEMOGRAPHICS_EMPTY = 'Not provided';

/** `aria-labelledby` target for the demographics edit drawer header — shared between the `[pt]` override and the header title element. */
export const MENTORSHIP_MENTEE_DEMOGRAPHICS_EDIT_DRAWER_TITLE_ID = 'mentorship-mentee-demographics-edit-drawer-title';

/** Short column labels for the apply-page demographics summary. Order matches the design grid. */
export const MENTORSHIP_MENTEE_APPLY_DEMOGRAPHIC_FIELDS = [
  { answerControl: 'age', label: 'Age' },
  { answerControl: 'raceEthnicity', label: 'Racial or Ethnic Identity' },
  { answerControl: 'gender', label: 'Gender' },
  { answerControl: 'income', label: 'Socioeconomic Class' },
  { answerControl: 'education', label: 'Education Level' },
] as const;

export const MENTORSHIP_MENTEE_APPLY_BEFORE_TITLE = 'Before You Apply';
export const MENTORSHIP_MENTEE_APPLY_BEFORE_INTRO = 'Confirm each of the following. All five are required to submit your application.';
export const MENTORSHIP_MENTEE_APPLY_PUBLICITY_NOTE =
  'If you are accepted, the program may display and share portions of your profile information to publicize your participation.';
export const MENTORSHIP_MENTEE_APPLY_REMAINING_LABEL = 'remaining';
export const MENTORSHIP_MENTEE_APPLY_SUBMIT_LABEL = 'Submit Application';
export const MENTORSHIP_MENTEE_APPLY_CANCEL_LABEL = 'Cancel';
export const MENTORSHIP_MENTEE_APPLY_CONFIRMATION_COUNT = 5;

export const MENTORSHIP_MENTEE_APPLY_MISSING_TITLE = 'This application link is incomplete';
export const MENTORSHIP_MENTEE_APPLY_MISSING_SUBTITLE = 'Open the apply link from the mentorship program so the program and term are included.';
export const MENTORSHIP_MENTEE_APPLY_LOAD_ERROR_TITLE = 'Could not load this application';
export const MENTORSHIP_MENTEE_APPLY_LOAD_ERROR_FALLBACK = 'We could not load this application. Please retry.';

export const MENTORSHIP_MENTEE_APPLY_SUCCESS_SUMMARY = 'Application submitted';
export const MENTORSHIP_MENTEE_APPLY_SUCCESS_DETAIL = 'Your application has been submitted. You can follow it from your overview.';
export const MENTORSHIP_MENTEE_APPLY_ERROR_SUMMARY = 'Could not submit the application';
export const MENTORSHIP_MENTEE_APPLY_ERROR_FALLBACK = 'Something went wrong. Please try again.';
export const MENTORSHIP_MENTEE_APPLY_TOAST_LIFE = 5000;

/** Copy for each state the apply page shows in place of the form. */
export const MENTORSHIP_MENTEE_APPLY_BLOCKED_STATES: Readonly<Record<MentorshipMenteeApplyBlockedReason, MentorshipMenteeApplyBlockedState>> = {
  'not-found': {
    icon: 'fa-light fa-magnifying-glass',
    title: 'This program term could not be found',
    subtitle: 'The link may be out of date, or the program is no longer available.',
  },
  closed: {
    icon: 'fa-light fa-calendar-xmark',
    title: 'This term is not accepting applications',
    subtitle: 'Applications for this term are closed or have not opened yet.',
  },
  'already-applied': {
    icon: 'fa-light fa-circle-check',
    title: 'You already applied to this term',
    subtitle: 'You have an application for this term, so you cannot apply again. Your applications are on your overview.',
  },
};

/**
 * Upstream statuses on the apply-target read or the submit that mean the form cannot be used,
 * keyed by status. 400 is an id that is not a UUID, 403 a program the mentee cannot view, 404 a
 * term that is not in the program, 422 an applicant or term that fails an eligibility rule (the
 * term is outside its application window, no mentee profile, reapply limit, too many applications
 * under review, ...), and 409 an
 * existing application for the term (pending, decided or declined; upstream does not say which).
 * `MENTORSHIP_MENTEE_APPLY_UPSTREAM_ERROR_STATES` refines the state when the message names the rule.
 * Any other status keeps the form and reports the failure.
 */
export const MENTORSHIP_MENTEE_APPLY_BLOCKED_REASON_BY_STATUS: Readonly<Record<number, MentorshipMenteeApplyBlockedReason>> = {
  400: 'not-found',
  403: 'not-found',
  404: 'not-found',
  409: 'already-applied',
  422: 'closed',
};

/**
 * Clearer copy for the specific rules the mentorship service refuses an application on, matched
 * against its error message (`lfx-mentorship` `ApplicationService.Create` and the repository's
 * `checkCanApply`). Upstream sends `{ error }` with the sentinel's text in front of the reason
 * ("eligibility criteria not met: create a mentee profile, ..."), which is not written for a
 * reader, so the page shows this copy instead. The first entry whose `match` the message contains
 * wins; a message no entry matches keeps the status's state from `MENTORSHIP_MENTEE_APPLY_BLOCKED_STATES`.
 * Upstream's 409 currently answers with a bare "conflict", so its two entries only take effect once
 * the service forwards the reason.
 */
export const MENTORSHIP_MENTEE_APPLY_UPSTREAM_ERROR_STATES: readonly MentorshipMenteeApplyUpstreamErrorState[] = [
  {
    match: 'create a mentee profile',
    state: {
      icon: 'fa-light fa-user-pen',
      title: 'Complete your mentee profile first',
      subtitle: 'You need a mentee profile, with the eligibility criteria confirmed, before you can apply to a program.',
    },
  },
  {
    match: 'reapplication limit reached',
    state: {
      icon: 'fa-light fa-ban',
      title: 'You can no longer apply to this term',
      subtitle: 'You have withdrawn from this term too many times, so you cannot apply to it again.',
    },
  },
  {
    match: 'reapplication is not permitted from a declined application',
    state: {
      icon: 'fa-light fa-ban',
      title: 'You cannot reapply to this term',
      subtitle: 'Your earlier application to this term was declined, so you cannot apply to it again.',
    },
  },
  {
    match: 'an application for this term already exists',
    state: {
      icon: 'fa-light fa-circle-check',
      title: 'You already applied to this term',
      subtitle: 'You have an application for this term, so you cannot apply again. Your applications are on your overview.',
    },
  },
  {
    match: 'already holds an accepted mentorship',
    state: {
      icon: 'fa-light fa-user-check',
      title: 'You are already in a mentorship',
      subtitle: 'You are still accepted into a mentorship, so you cannot apply to another one until its Program Admin resolves it, even if its term has ended.',
    },
  },
  {
    match: 'applications under review',
    state: {
      icon: 'fa-light fa-layer-group',
      title: 'You have reached the application limit',
      subtitle: 'You can have up to 3 applications under review at a time. Withdraw one from your overview before applying to another term.',
    },
  },
  {
    match: 'already graduated from a mentorship',
    state: {
      icon: 'fa-light fa-graduation-cap',
      title: 'You have already graduated from a mentorship',
      subtitle: 'Mentees who have graduated from a mentorship cannot apply to another one.',
    },
  },
  {
    match: 'dropped out of an earlier mentorship',
    state: {
      icon: 'fa-light fa-ban',
      title: 'You dropped out of an earlier mentorship',
      subtitle: 'Mentees who dropped out of a mentorship cannot apply to another one. Contact the Program Admin of that program if this is a mistake.',
    },
  },
  {
    match: 'removed from an earlier mentorship',
    state: {
      icon: 'fa-light fa-ban',
      title: 'You were removed from an earlier mentorship',
      subtitle: 'Mentees who were removed from a mentorship cannot apply to another one. Contact the Program Admin of that program if this is a mistake.',
    },
  },
  {
    match: 'application window has not opened yet',
    state: {
      icon: 'fa-light fa-calendar-clock',
      title: 'Applications have not opened yet',
      subtitle: 'The application window for this term has not opened yet. Please check back once it opens.',
    },
  },
  {
    match: 'application window has closed',
    state: {
      icon: 'fa-light fa-calendar-xmark',
      title: 'Applications for this term have closed',
      subtitle: 'The application window for this term has ended, so it is no longer taking applications.',
    },
  },
  {
    match: 'applications are not open for this program',
    state: {
      icon: 'fa-light fa-calendar-xmark',
      title: 'This program is not accepting applications',
      subtitle: 'The program is not open for applications right now.',
    },
  },
];

/**
 * Copy for the mentee profile edit drawer — the slide-in panel opened from the
 * "Edit Mentee Profile" button. Drawer-only labels: the Become a Mentee register form keeps its
 * own intro / skill copy. Introduction uses the register rich editor and its introduction rule.
 */
export const MENTORSHIP_MENTEE_PROFILE_ABOUT_INTRO = 'Your background, goals, and what makes you a good fit for a mentorship. Answer the following:';
export const MENTORSHIP_MENTEE_PROFILE_SKILLS_INTRO =
  'Enter your current skills as well as skills you would like to improve, so mentors can match you with the right program.';
export const MENTORSHIP_MENTEE_PROFILE_SKILLS_HAVE_EDIT_LABEL = 'What skills are you currently proficient in?';
export const MENTORSHIP_MENTEE_PROFILE_SKILLS_WANT_EDIT_LABEL = 'What areas do you want to improve in?';
export const MENTORSHIP_MENTEE_PROFILE_SAVE_LABEL = 'Save Changes';
export const MENTORSHIP_MENTEE_PROFILE_CANCEL_LABEL = 'Cancel';

/** Ceiling the profile drawer validators and the BFF share for each demographic answer. */
export const MENTORSHIP_MENTEE_DEMOGRAPHIC_VALUE_MAX_LENGTH = 100;

/** Which upstream column each demographics row is stored in, in the profile update's camelCase keys. */
export const MENTORSHIP_MENTEE_DEMOGRAPHIC_GROUPS = {
  demographics: ['age', 'gender', 'raceEthnicity'],
  socioeconomics: ['income', 'education'],
} as const;

/** Keys of the upstream `skill_set` column the mentee profile update owns; any other stored key is kept on save. */
export const MENTORSHIP_UPSTREAM_MENTEE_SKILL_SET_KEYS = ['skills', 'improvementSkills', 'comments'] as const;

/** Top-level keys the profile update accepts. Anything else is a 400. */
export const MENTORSHIP_MENTEE_PROFILE_UPDATE_KEYS = ['introduction', 'skillSet', 'demographics', 'socioeconomics', 'country'] as const;
export const MENTORSHIP_MENTEE_SKILL_SET_KEYS = ['skillsHave', 'skillsWant', 'additionalNotes'] as const;

/** Copy per status; 403 is intentionally absent (the BFF impersonation guard authors its own message). */
export const MENTORSHIP_MENTEE_PROFILE_SAVE_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  400: 'Some of your changes could not be saved. Review them and try again.',
  404: 'We could not find your mentee profile. Refresh the page and try again.',
  409: 'Your mentee profile could not be updated because of a conflict. Refresh the page and try again.',
};
export const MENTORSHIP_MENTEE_PROFILE_SAVE_ERROR_FALLBACK = 'We could not save your changes. Please try again.';
export const MENTORSHIP_MENTEE_PROFILE_SAVE_SUCCESS_SUMMARY = 'Profile updated';
export const MENTORSHIP_MENTEE_DEMOGRAPHICS_SAVE_SUCCESS_SUMMARY = 'Demographics updated';
export const MENTORSHIP_MENTEE_PROFILE_SAVE_TOAST_LIFE = 5000;

export const MENTORSHIP_MENTEE_APPLICATION_HISTORY_TITLE = 'Application History';
export const MENTORSHIP_MENTEE_APPLICATION_HISTORY_EMPTY_TITLE = 'No application history yet';
export const MENTORSHIP_MENTEE_APPLICATION_HISTORY_EMPTY_SUBTITLE = 'Programs you apply to will appear here once you submit your first application.';
export const MENTORSHIP_MENTEE_APPLICATION_HISTORY_VIEW_LABEL = 'View program';
export const MENTORSHIP_MENTEE_APPLICATION_HISTORY_WITHDRAW_LABEL = 'Withdraw application';

/**
 * Application History badge copy. Labels are display-only — stored values stay the
 * `applications.status` enum (`pending`, `declined`, never `in-review` / `rejected`).
 */
export const MENTORSHIP_MENTEE_APPLICATION_HISTORY_STATUS_LABELS = {
  pending: 'In Review',
  accepted: 'Accepted',
  declined: 'Not Selected',
  withdrawn: 'Withdrawn',
  graduated: 'Graduated',
  dropped_out: 'Dropped out',
  removed: 'Removed',
  admin_withdrawn: 'Withdrawn by admin',
  hold: 'On Hold',
} as const satisfies Record<MentorshipMenteeApplicationHistoryStatus, string>;

/**
 * Runtime Tailwind class map for the Application History status badge. The tokens live
 * outside the app's `content` glob, so this map's values are also spread into the
 * Tailwind safelist — a status/class change here cannot silently lose styling.
 */
export const MENTORSHIP_MENTEE_APPLICATION_HISTORY_STATUS_BADGE_CLASSES = {
  pending: 'bg-amber-50 text-amber-700',
  accepted: 'bg-emerald-50 text-emerald-700',
  declined: 'bg-gray-100 text-gray-600',
  withdrawn: 'bg-gray-100 text-gray-600',
  graduated: 'bg-emerald-50 text-emerald-700',
  dropped_out: 'bg-red-50 text-red-700',
  removed: 'bg-red-50 text-red-700',
  admin_withdrawn: 'bg-gray-100 text-gray-600',
  hold: 'bg-blue-50 text-blue-700',
} as const satisfies Record<MentorshipMenteeApplicationHistoryStatus, string>;

/**
 * Neutral fallback when `applications.status` is not in the enum map. Must not
 * reuse declined/withdrawn classes, or an unknown future status would look like
 * "Not Selected".
 */
export const MENTORSHIP_MENTEE_APPLICATION_HISTORY_STATUS_UNKNOWN_BADGE_CLASS = 'bg-slate-100 text-slate-700';

export const EMPTY_MENTORSHIP_MENTEE_PROFILE_RESPONSE: MentorshipMenteeProfileResponse = {
  profile: { aboutMe: '', skillsHave: [], skillsWant: [] },
  history: [],
};

/** Opens the contact dialog from an accepted or graduated application card (lfx-mentorship#509). */
export const MENTORSHIP_MENTEE_CONTACT_LABEL = 'Contact Mentors/Admin';
export const MENTORSHIP_MENTEE_CONTACT_DIALOG_HEADER = 'Contact mentors or Program Admin';
export const MENTORSHIP_MENTEE_CONTACT_DIALOG_WIDTH = '36rem';
export const MENTORSHIP_MENTEE_CONTACT_INTRO = 'Your message is emailed with your name and email address, so they can reply to you directly.';
export const MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_LABEL = 'To';
export const MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_PLACEHOLDER = 'Choose mentors or Program Admin';
export const MENTORSHIP_MENTEE_CONTACT_MESSAGE_LABEL = 'Message';
export const MENTORSHIP_MENTEE_CONTACT_MESSAGE_PLACEHOLDER = 'Write your message';
export const MENTORSHIP_MENTEE_CONTACT_SEND_LABEL = 'Send';
export const MENTORSHIP_MENTEE_CONTACT_CANCEL_LABEL = 'Cancel';
export const MENTORSHIP_MENTEE_CONTACT_RETRY_LABEL = 'Try again';
/** The longest message upstream accepts, in characters. */
export const MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX = 2000;
/** The most mentors one message may name. Upstream refuses more; programs have at most a dozen. */
export const MENTORSHIP_MENTEE_CONTACT_MENTORS_MAX = 50;
/** The dropdown value standing for the Program Admin; mentors use their member ID, a UUID, so they cannot clash. */
export const MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE = 'program-admin';
/** The Program Admin is listed by role only: their name is never shown to mentees. */
export const MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_LABEL = 'Program Admin';
/** Role shown after each mentor's name in the recipient list, e.g. "Ada Lovelace (Mentor)". */
export const MENTORSHIP_MENTEE_CONTACT_MENTOR_ROLE = 'Mentor';
export const MENTORSHIP_MENTEE_CONTACT_NOBODY = 'This program has no mentors or Program Admin to contact. Please contact Support.';
export const MENTORSHIP_MENTEE_CONTACT_LOAD_ERROR = 'Could not load who you can contact. Please try again.';
export const MENTORSHIP_MENTEE_CONTACT_SUCCESS_SUMMARY = 'Message sent';
export const MENTORSHIP_MENTEE_CONTACT_SUCCESS_DETAIL = 'Your message was emailed. Replies will come to the email address on your account.';
export const MENTORSHIP_MENTEE_CONTACT_ERROR_SUMMARY = 'Could not send the message';
export const MENTORSHIP_MENTEE_CONTACT_ERROR_FALLBACK = 'Something went wrong. Please try again.';
/** A 400 after the dialog validated the form means the recipients changed since the dialog loaded them. */
export const MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_CHANGED = 'Who you can contact has changed. Please check the recipients and send again.';
export const MENTORSHIP_MENTEE_CONTACT_UNAVAILABLE = 'The email could not be sent. Please try again later.';
/** Upstream accepts one message per application every 2 minutes and answers a repeat with 429. */
export const MENTORSHIP_MENTEE_CONTACT_TOO_SOON =
  'You sent a message about this application a moment ago. Please wait a couple of minutes before sending another.';
/**
 * A lost connection, a timeout (status 0, 504, or a BFF error with `transport: true`) leaves delivery unknown: the email
 * may already have gone. The dialog warns instead of inviting a retry that could email the recipients twice.
 */
export const MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_SUMMARY = 'Message not confirmed';
export const MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_DETAIL =
  "We couldn't confirm your message was sent. Please check with the recipients before sending it again.";
/** HTTP statuses that leave a send's delivery unknown: no response at all (0) or a gateway timeout (504). */
export const MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_STATUSES: readonly number[] = [0, 504];
export const MENTORSHIP_MENTEE_CONTACT_TOAST_LIFE = 5000;

/**
 * Contact failures that mean the mentee's view of the application is out of date, keyed by status: 404 is an
 * application that is no longer theirs or no longer exists, and 409 is one that is no longer accepted or graduated.
 * The dialog closes, shows this copy and re-reads the applications.
 */
export const MENTORSHIP_MENTEE_CONTACT_STALE_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  404: 'This application no longer exists. Your applications have been refreshed.',
  409: 'This application is no longer accepted or graduated, so you cannot contact its mentors or Program Admin. Your applications have been refreshed.',
};
