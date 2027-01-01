// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PollStatus, VoteResponseStatus } from '../enums/poll.enum';
import type { TagSeverity } from '../interfaces/components.interface';
import type { CreatePollQuestion, PollQuestion, VotesListTabDefinition } from '../interfaces/poll.interface';

import { PHONE_MEDIA_QUERY } from './viewport.constants';

/** Coalesce a tab's adjacent visible/focus notifications without delaying its initial read. */
export const VISIBILITY_POLL_WAKE_DEBOUNCE_MS = 50;

/**
 * Configurable labels for votes displayed throughout the UI
 * @description This constant allows the user-facing labels to be changed
 * while keeping all code and file names consistent
 * @readonly
 * @example
 * // Use in templates to display the label
 * <h1>{{VOTE_LABEL.plural}}</h1> // Displays "Votes"
 * <span>{{VOTE_LABEL.singular}} Name</span> // Displays "Vote Name"
 */
export const VOTE_LABEL = {
  singular: 'Vote',
  plural: 'Votes',
} as const;

/**
 * Max sequential page requests when walking cursor tokens for a direct page jump in the votes dashboard
 * @description Cursor pagination only returns the *next* page's token, so an uncached page jump (e.g. clicking
 * "last page" on a cold token cache) walks forward one request per page. This bound caps that serial walk — on
 * overflow the paginator clamps to the last reached page. Matches the meetings-dashboard cursor-walk bound.
 */
export const VOTES_PAGE_WALK_LIMIT = 10;

/**
 * Most distinct groups the votes page may select, and one list, total, summary or status-counts request may filter by (#6971, #7736)
 * @description Express (4.22.2+, `qs` `arrayLimit: 1000`) parses repeated `group` keys as an array of up to
 * 1000 values, so the parser sets no useful limit and this cap is what makes a 21st group a 400. It still
 * applies because each group adds a `filters_or` clause to the upstream query-service URL, and the votes
 * toolbar stops at the same number. An object-shaped `group` (bracketed keys such as `group[a]=`) is rejected
 * as malformed rather than scoping wrongly. `GET /api/votes` and `GET /api/votes/count` take `filters_or`
 * clauses instead of `group` and apply the same limit to distinct clauses, counted after trimming.
 */
export const VOTE_GROUP_FILTER_MAX = 20;

/**
 * Most repeated `closed_vote_uid` reconciliation IDs one status-counts request may carry; more is a 400
 * @description The query parser would accept up to 1000, so this cap is the only limit. It can stay small because
 * the IDs only confirm that just-closed votes have reached the index and never change the totals. The votes
 * dashboard shares it and skips the counts request while it tracks more closes than this.
 */
export const VOTE_STATUS_COUNT_TRACK_MAX = 20;

/** Status tabs of the redesigned Me lens votes list (#6219), in order; the first is the default. */
export const VOTES_ME_LIST_TABS: readonly VotesListTabDefinition[] = [
  { value: 'needs-vote', label: 'Needs your vote' },
  { value: 'active', label: 'Open' },
  { value: 'ended', label: 'Closed' },
  { value: 'all', label: 'All' },
];

/** Status tabs of the redesigned project and foundation votes list (#6219), in order; the first is the default. Drafts is for vote managers only. */
export const VOTES_MANAGEMENT_LIST_TABS: readonly VotesListTabDefinition[] = [
  { value: 'active', label: 'Open' },
  { value: 'disabled', label: 'Drafts' },
  { value: 'ended', label: 'Closed' },
  { value: 'all', label: 'All' },
];

/**
 * Poll status display labels
 * @description Human-readable labels for poll statuses
 */
export const POLL_STATUS_LABELS = {
  [PollStatus.ACTIVE]: 'Active',
  [PollStatus.DISABLED]: 'Disabled',
  [PollStatus.ENDED]: 'Ended',
} as const;

/**
 * Poll status severity mappings
 * @description Maps poll statuses to tag severity levels for styling
 */
export const POLL_STATUS_SEVERITY: Record<PollStatus, TagSeverity> = {
  [PollStatus.ACTIVE]: 'info',
  [PollStatus.DISABLED]: 'warn',
  [PollStatus.ENDED]: 'secondary',
} as const;

/**
 * Vote response status display labels
 * @description Human-readable labels for vote response statuses
 */
export const VOTE_RESPONSE_STATUS_LABELS = {
  [VoteResponseStatus.RESPONDED]: 'Responded',
  [VoteResponseStatus.AWAITING_RESPONSE]: 'Awaiting Response',
} as const;

/**
 * Vote response status severity mappings
 * @description Maps vote response statuses to tag severity levels for styling
 */
export const VOTE_RESPONSE_STATUS_SEVERITY: Record<VoteResponseStatus, TagSeverity> = {
  [VoteResponseStatus.RESPONDED]: 'success',
  [VoteResponseStatus.AWAITING_RESPONSE]: 'info',
} as const;

/**
 * Combined vote status labels
 * @description Combines poll status and user response into single status
 * - Open: Active poll, user has not responded
 * - Submitted: Active poll, user has responded
 * - Closed: Poll has ended (regardless of user response)
 */
export const COMBINED_VOTE_STATUS_LABELS = {
  open: 'Open',
  submitted: 'Submitted',
  closed: 'Closed',
} as const;

/**
 * Combined vote status severity mappings
 * @description Maps combined vote statuses to tag severity levels for styling
 */
export const COMBINED_VOTE_STATUS_SEVERITY = {
  open: 'info' as TagSeverity,
  submitted: 'success' as TagSeverity,
  closed: 'secondary' as TagSeverity,
} as const;

/**
 * Mock poll questions by poll ID
 * @description Mock data for vote details drawer - will be replaced by API data
 */
export const MOCK_POLL_QUESTIONS: Map<string, PollQuestion[]> = new Map([
  [
    'poll-001',
    [
      {
        question_id: 'q1-001',
        prompt: 'Do you approve the proposed Q4 2024 budget allocation?',
        type: 'single_choice',
        choices: [
          { choice_id: 'approve', choice_text: 'Approve' },
          { choice_id: 'reject', choice_text: 'Reject' },
          { choice_id: 'abstain', choice_text: 'Abstain' },
        ],
      },
    ],
  ],
  [
    'poll-002',
    [
      {
        question_id: 'q1-002',
        prompt: 'Please rank your preferences for the new maintainer candidates',
        type: 'single_choice',
        choices: [
          { choice_id: 'candidate-a', choice_text: 'Alex Johnson' },
          { choice_id: 'candidate-b', choice_text: 'Sarah Chen' },
          { choice_id: 'candidate-c', choice_text: 'Michael Roberts' },
        ],
      },
    ],
  ],
  [
    'poll-003',
    [
      {
        question_id: 'q1-003',
        prompt: 'Which location do you prefer for the annual meeting?',
        type: 'single_choice',
        choices: [
          { choice_id: 'san-francisco', choice_text: 'San Francisco, CA' },
          { choice_id: 'seattle', choice_text: 'Seattle, WA' },
          { choice_id: 'austin', choice_text: 'Austin, TX' },
          { choice_id: 'virtual', choice_text: 'Virtual Only' },
        ],
      },
    ],
  ],
  [
    'poll-004',
    [
      {
        question_id: 'q1-004',
        prompt: 'Do you approve the proposed Code of Conduct updates?',
        type: 'single_choice',
        choices: [
          { choice_id: 'approve', choice_text: 'Approve' },
          { choice_id: 'reject', choice_text: 'Reject' },
          { choice_id: 'abstain', choice_text: 'Abstain' },
        ],
      },
    ],
  ],
  [
    'poll-005',
    [
      {
        question_id: 'q1-005',
        prompt: 'Do you approve the Security Policy Amendment?',
        type: 'single_choice',
        choices: [
          { choice_id: 'approve', choice_text: 'Approve' },
          { choice_id: 'reject', choice_text: 'Reject' },
          { choice_id: 'abstain', choice_text: 'Abstain' },
        ],
      },
      {
        question_id: 'q2-005',
        prompt: 'Which security measures should be prioritized?',
        type: 'multiple_choice',
        choices: [
          { choice_id: 'two-factor', choice_text: 'Two-factor authentication' },
          { choice_id: 'audit-logs', choice_text: 'Enhanced audit logging' },
          { choice_id: 'encryption', choice_text: 'End-to-end encryption' },
          { choice_id: 'access-control', choice_text: 'Role-based access control' },
        ],
      },
    ],
  ],
]);

/**
 * Mock poll descriptions by poll ID
 * @description Mock data for vote details drawer - will be replaced by API data
 */
export const MOCK_POLL_DESCRIPTIONS: Map<string, string> = new Map([
  ['poll-001', 'This vote determines the allocation of the Q4 2024 budget across different project initiatives.'],
  ['poll-002', 'Election to select a new maintainer for the core repository. Ranked choice voting will be used.'],
  ['poll-003', 'Vote to determine the location for our upcoming annual meeting.'],
  ['poll-004', 'Vote on the proposed updates to our community Code of Conduct.'],
  ['poll-005', 'Vote on the proposed Security Policy Amendment that includes enhanced security measures.'],
]);

// ============================================================================
// Vote Form Configuration Constants
// ============================================================================

/**
 * Step titles for the vote creation/edit stepper
 * @description Array of human-readable titles for each step in the vote form
 */
export const VOTE_STEP_TITLES = ['Vote Basics', 'Vote Question', 'Review & Confirm'] as const;

/**
 * Total number of steps in the vote wizard
 * @description Must match the length of VOTE_STEP_TITLES array
 */
export const VOTE_TOTAL_STEPS = VOTE_STEP_TITLES.length;

/**
 * Vote form step indices
 * @description One-based step numbers for form navigation and validation
 * @readonly
 */
export const VOTE_FORM_STEPS = {
  /** Step 1: Basic information (title, description, group, eligibility, close date) */
  BASICS: 1,
  /** Step 2: Question configuration (question text, response type, options) */
  QUESTION: 2,
  /** Step 3: Review and confirm all settings */
  REVIEW: 3,
} as const;

/**
 * Eligible participant options for vote creation
 * @description Defines who within the selected group is eligible to vote
 * Maps to the committee_filters field in the Vote interface
 * Values align with CommitteeMemberVotingStatus enum snake_case values
 */
export const VOTE_ELIGIBLE_PARTICIPANTS = [
  { label: 'Voting Reps Only', value: 'voting_rep', description: 'Only voting representatives can participate' },
  {
    label: 'Voting Reps and Alternates',
    value: 'voting_rep,alternate_voting_rep',
    description: 'Voting reps and their alternates can participate',
  },
  { label: 'All Members of the Group', value: 'all', description: 'All members of the selected group can participate' },
] as const;

/**
 * Allow abstain options for vote creation
 * @description Defines whether participants can abstain from voting instead of selecting an option
 * Maps to the allow_abstain field in the Vote interface; defaults to 'No' (false)
 */
export const VOTE_ALLOW_ABSTAIN_OPTIONS = [
  { label: 'Yes', value: true, description: 'Voters can abstain from voting instead of selecting an option' },
  { label: 'No', value: false, description: 'Voters must select an option' },
] as const;

/**
 * Allow vote change options for vote creation (#4723)
 * @description Defines whether voters can change a submitted ballot until the vote ends
 * Maps to the allow_vote_change field in the Vote interface; defaults to 'Yes' (true)
 */
export const VOTE_ALLOW_VOTE_CHANGE_OPTIONS = [
  { label: 'Yes', value: true, description: 'Voters can change their vote until the vote ends' },
  { label: 'No', value: false, description: 'Submitted votes are final' },
] as const;

/**
 * Vote response type options
 * @description Defines how participants can respond to the vote question
 */
export const VOTE_RESPONSE_TYPES = [
  { label: 'Single selection (radio buttons)', value: 'single', description: 'Each participant will select one option' },
  { label: 'Multiple selection (checkboxes)', value: 'multiple', description: 'Participants can select multiple options' },
] as const;

/**
 * Open vote confirmation dialog configuration
 * @description Configuration for the confirmation dialog shown when opening a new vote
 */
export const OPEN_VOTE_CONFIRMATION = {
  header: 'Open Vote',
  message: 'Are you sure you want to open this vote? Once opened, notifications will be sent and voting will begin immediately.',
  acceptLabel: 'Yes, open vote',
  rejectLabel: 'Cancel',
} as const;

/** Minimum trimmed length for a vote question prompt — used by the form validator. */
export const VOTE_QUESTION_MIN_LENGTH = 10;

/** Maximum number of comment prompts allowed per vote (upstream contract limit). */
export const VOTE_COMMENT_PROMPT_MAX_COUNT = 50;

/** Maximum character length for a comment prompt's text (upstream contract limit). */
export const VOTE_COMMENT_PROMPT_MAX_LENGTH = 500;

/** Maximum character length for a voter's comment response text (upstream contract limit). */
export const VOTE_COMMENT_RESPONSE_MAX_LENGTH = 5000;

/** Maximum comment prompts rendered on the inline ballot — votes with more route to the cast drawer. */
export const VOTE_INLINE_BALLOT_MAX_COMMENT_PROMPTS = 2;

/** Default close window applied to draft votes when the user has not picked an end date. */
export const DRAFT_VOTE_DEFAULT_DURATION_DAYS = 30;

/** Default close window applied when cloning a vote whose source deadline has already passed. */
export const CLONE_VOTE_DEFAULT_DURATION_DAYS = 7;

/** Days from today a new vote's close date defaults to; a weekend result moves forward to Monday (#6104). */
export const VOTE_DEFAULT_CLOSE_DAYS = 7;

/** Eligible Participants value a new vote starts with — the "All Members of the Group" option (#6104). */
export const VOTE_DEFAULT_ELIGIBLE_PARTICIPANTS = 'all';

/** Default close time (12-hour format) for a vote's deadline when none is set yet. */
export const VOTE_DEFAULT_CLOSE_TIME = '11:59 PM';

/** Prefix applied to a cloned vote's title so it's distinguishable from the source vote before the organizer edits it. */
export const CLONE_VOTE_TITLE_PREFIX = 'Copy of ';

/** Max length for a vote's title — matches the create/edit form's `title` control validator. */
export const VOTE_TITLE_MAX_LENGTH = 200;

/** Placeholder question shipped with a draft when the user has not filled in any question yet (upstream requires `poll_questions` to be non-empty). */
export const DRAFT_VOTE_PLACEHOLDER_QUESTION: CreatePollQuestion = {
  prompt: 'Untitled question',
  type: 'single_choice',
  choices: [{ choice_text: 'Option 1' }, { choice_text: 'Option 2' }],
};

/** The phone breakpoint, under which voting surfaces switch to their phone layouts. */
export const VOTES_MOBILE_MEDIA_QUERY = PHONE_MEDIA_QUERY;
