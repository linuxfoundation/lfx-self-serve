// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CommitteeReference } from './committee.interface';
import type { SurveyStatus } from '../enums/survey.enum';
import type { UiTone } from './uikit.interface';

/**
 * Minimal shape required to evaluate the effective survey status.
 * @description Decoupled from `Survey`/`UserSurvey` so both interfaces (and any
 * future survey-shaped value) can be passed without forcing a `Pick<>` at
 * every call site or coupling status helpers to either interface's evolution.
 */
export interface SurveyStatusInput {
  survey_status: string | null | undefined;
  survey_cutoff_date: string | null | undefined;
}

/**
 * Minimal shape required to evaluate the display status, which adds the
 * `response_status` override on top of {@link SurveyStatusInput}.
 */
export interface SurveyDisplayStatusInput extends SurveyStatusInput {
  response_status?: string | null;
}

/**
 * User's survey participation
 * @description Represents a user's participation in a survey - aligns with lfx-pcc IndividualSurveyResponse
 */
export interface UserSurvey {
  /** Unique survey identifier */
  survey_id: string;
  /** Display title of the survey */
  survey_title: string;
  /** Current status of the survey (raw API value, may be uppercase like 'OPEN'/'SENT' or null; use getEffectiveSurveyStatus to normalize) */
  survey_status: string | null;
  /** Associated committees with allowed voting statuses */
  committees: CommitteeReference[];
  /** Survey deadline/cutoff date */
  survey_cutoff_date: string;
  /** User's response status (raw API value, may be uppercase or null; lowercase and compare to `SurveyResponseStatus` when normalizing this field) */
  response_status: string | null;
  /** Timestamp when user submitted their response (null if not responded) */
  response_datetime: string | null;
}

/**
 * Committee reference within a survey entity
 * @description Committee data with response metrics and NPS scores
 */
export interface SurveyCommittee {
  /** Committee ID */
  committee_id: string;
  /** Committee UID */
  committee_uid: string;
  /** Committee display name */
  committee_name: string;
  /** Project ID */
  project_id: string;
  /** Project UID */
  project_uid: string;
  /** Project display name */
  project_name: string;
  /** Total recipients for this committee */
  total_recipients: number;
  /** Total responses from this committee */
  total_responses: number;
  /** NPS score value */
  nps_value: number;
  /** Number of detractors */
  num_detractors: number;
  /** Number of passives */
  num_passives: number;
  /** Number of promoters */
  num_promoters: number;
}

/**
 * Survey dashboard entity
 * @description Represents a survey in the dashboard/list view from the query service
 */
export interface Survey {
  /** Unique survey identifier */
  uid: string;
  /** Display title of the survey */
  survey_title: string;
  /** Current status of the survey */
  survey_status: string;
  /** Survey deadline/cutoff date. May be null when the upstream detail fetch
   * fails and the row is rendered from a stub (see getMySurveys fallback). */
  survey_cutoff_date: string | null;
  /** Scheduled send date (denormalized from survey_response in Me lens) */
  survey_send_date?: string | null;
  /** Whether this is an NPS survey */
  is_nps_survey: boolean;
  /** Whether this is a project-level survey */
  is_project_survey: boolean;
  /** Associated committees */
  committees: SurveyCommittee[];
  /** Caller-scoped effective writer access to any associated committee, stamped by the BFF survey list only. False for non-drafts or unresolved access; never an upstream grant. */
  committee_writer?: boolean;
  /** Primary project UID (flattened from committees[0] and stamped by the BFF on both list rows and the detail response — upstream sends no top-level project_uid) */
  project_uid?: string;
  /** Project display name (BFF-enriched on list rows and the authenticated detail response) */
  project_name?: string;
  /** Project URL slug (BFF-enriched on list rows and the authenticated detail response) */
  project_slug?: string;
  /** Whether the owning project is a foundation (BFF-enriched; absent when the lookup fails — consumers treat undefined as "tier unknown") */
  is_foundation?: boolean;
  /** Parent project UID (BFF-enriched on list rows for Me-lens foundation filtering; not set on the detail response) */
  parent_project_uid?: string;
  /** Committee category */
  committee_category: string;
  /** Total responses received */
  total_responses: number;
  /** Total recipients */
  total_recipients: number;
  /** Creation timestamp */
  created_at: string;
  /** Last modification timestamp */
  last_modified_at: string;
  /** Name of the creator */
  creator_name: string;
  /** Response collection status (e.g., 'closed' when responses are no longer accepted) */
  response_status?: string;
  /** Top-level NPS score from detail API (-100 to +100) */
  nps_value?: number;
  /** Number of promoters from detail API */
  num_promoters?: number;
  /** Number of passives from detail API */
  num_passives?: number;
  /** Number of detractors from detail API */
  num_detractors?: number;
  /** Personalized SurveyMonkey response link for the current user (present only in the Me lens; populated from survey_response records) */
  survey_link?: string;
  /** survey_response UID — present only in the Me lens; identifies the specific response record this row was built from (one row per survey × committee) */
  response_uid?: string;
  /** Subject of the email sent to recipients, with template placeholders (detail API only) */
  email_subject?: string;
  /** HTML body of the email sent to recipients, with template placeholders such as `{{.FirstName}}` (detail API only) */
  email_body?: string;
  /** Plain-text body of the email sent to recipients (detail API only) */
  email_body_text?: string;
}

/**
 * Surveys-table row view model: a `Survey` stamped with its display status and per-row canonical
 * edit link (GH-1569). `editCommands`/`editQueryParams` derive from the survey's owning tier, not
 * the viewer's active lens; unenriched rows (undefined `is_foundation`) carry the flat path,
 * which `lensRedirectGuard` prefixes.
 */
export type SurveyTableRow = Survey & {
  /** Cutoff/case-normalized status the badge, filter, and sort all agree on */
  displayStatus: SurveyStatus;
  /** Canonical edit-link commands (e.g. ['/', 'foundation', 'surveys', uid, 'edit']) */
  editCommands: string[];
  /** Edit-link query params: the row's own project slug + committee scope */
  editQueryParams: Record<string, string>;
  /** Display name of the primary committee, or null when the survey has none */
  groupName: string | null;
  /** Canonical group details commands for the primary committee; null when the survey has no committee uid */
  groupCommands: string[] | null;
  /** Group-link query params: the row's own project slug, so the group opens in its project context */
  groupQueryParams: Record<string, string> | null;
};

/** Row action of the redesigned group Surveys table. */
export type GroupSurveyAction = 'edit' | 'take' | 'update' | 'results';

/** Row of the redesigned group Surveys table, precomputed for the template. */
export interface GroupSurveyRow extends Record<string, unknown> {
  uid: string;
  survey: SurveyTableRow;
  typeLabel: string;
  /** Null for a draft, which has no responses yet. */
  responses: { count: number; of: number } | null;
  statusLabel: string;
  statusTone: UiTone;
  /** The main button; drafts also get Delete for managers. */
  action: GroupSurveyAction | null;
  canDelete: boolean;
}

/**
 * A single choice/free-text answer selected by the respondent for a question.
 * @description Shape mirrors the v2-indexed SurveyMonkeyAnswer published by lfx-v2-survey-service.
 */
export interface MySurveyAnswer {
  choice_id?: string;
  text?: string;
}

/**
 * A question + the respondent's answers for that question.
 */
export interface MySurveyQuestionAnswer {
  question_id?: string;
  question_text?: string;
  question_family?: string;
  question_subtype?: string;
  answers?: MySurveyAnswer[];
}

/**
 * The current user's submitted response to a survey. Read-only payload backing
 * the "View My Response" drawer on the Me lens.
 */
export interface MySurveyResponse {
  uid: string;
  survey_uid: string;
  response_datetime?: string;
  /** Personalized SurveyMonkey link — used for "Update Response" on an open survey */
  survey_link?: string;
  /** Populated for NPS surveys */
  nps_value?: number;
  /** Populated for standard SurveyMonkey surveys */
  survey_monkey_question_answers?: MySurveyQuestionAnswer[];
}

/**
 * A survey_response record as returned by the query service, including
 * survey-level fields denormalized onto responses at index time. Respondents
 * don't hold survey:{uid}:viewer so a secondary /surveys/{uid} fetch would
 * 403 for them — these fields make the My Surveys list renderable from a
 * single query service call.
 */
export interface SurveyResponseRecord {
  uid: string;
  survey_uid: string;
  response_datetime?: string;
  survey_link?: string;
  /** Invitee email — carried by the index; the identity match key for pending-action reads (GH-2987). */
  email?: string;
  /** Invitee LF username — can be absent, so identity reads OR-match it with `email`. */
  username?: string;
  survey_title: string;
  survey_status: string;
  survey_send_date?: string;
  survey_cutoff_date?: string;
  is_nps_survey: boolean;
  is_project_survey: boolean;
  committee_category: string;
  committee_name: string;
  creator_name: string;
  survey_created_at: string;
  survey_last_modified_at: string;
  total_responses: number;
  total_recipients: number;
  project?: {
    project_uid?: string;
    id?: string;
    name?: string;
  };
  committee_uid?: string;
  committee_id?: string;
}

/**
 * Organization attached to a per-recipient survey response.
 * @description Mirrors `SurveyResponseOrg` from lfx-v2-survey-service.
 */
export interface SurveyResponseOrg {
  /** Organization ID */
  id?: string;
  /** Organization name */
  name?: string;
}

/**
 * Project a per-recipient survey response belongs to.
 * @description Mirrors `SurveyResponseProj` from lfx-v2-survey-service (V2 UUIDs).
 */
export interface SurveyResponseProj {
  /** Project UID (V2) */
  uid?: string;
  /** Project name */
  name?: string;
}

/**
 * An individual survey response submitted by (or pending from) a single recipient.
 * @description Mirrors `SurveyResponseItem` from lfx-v2-survey-service's
 * `GET /surveys/{survey_uid}/responses`. Backs the per-recipient Responses view.
 * The question-answer shape is shared with {@link MySurveyResponse} — both come
 * from the same v2-indexed SurveyMonkey payload — so it reuses
 * {@link MySurveyQuestionAnswer} rather than redefining an identical type.
 */
export interface SurveyResponseItem {
  /** Response identifier */
  id: string;
  /** Survey identifier */
  survey_uid: string;
  /** Personal survey link for the recipient */
  survey_link?: string;
  /** Committee UID (V2) this response belongs to */
  committee_uid?: string;
  /** Recipient email address */
  email?: string;
  /** Recipient first name */
  first_name?: string;
  /** Recipient last name */
  last_name?: string;
  /** Linux Foundation username */
  username?: string;
  /** Recipient's role in the committee */
  role?: string;
  /** Recipient's job title */
  job_title?: string;
  /** Recipient's membership tier */
  membership_tier?: string;
  /** Recipient's voting status */
  voting_status?: string;
  /** Recipient's organization */
  organization?: SurveyResponseOrg;
  /** Project this response belongs to */
  project?: SurveyResponseProj;
  /** Delivery/response state: Responded, Clicked, Opened, Delivered, Failed, Pending */
  response_status?: string;
  /** When the response record was created (RFC3339) */
  created_at?: string;
  /** When the recipient submitted their response (RFC3339); absent until responded */
  response_datetime?: string;
  /** Last time the survey email was received (RFC3339) */
  last_received_time?: string;
  /** Count of reminder emails received */
  num_automated_reminders_received?: number;
  /** NPS score given (0-10) */
  nps_value?: number;
  /** SurveyMonkey respondent identifier */
  survey_monkey_respondent_id?: string;
  /** Per-question answers submitted by the recipient */
  survey_monkey_question_answers?: MySurveyQuestionAnswer[];
  /** SES message identifier */
  ses_message_id?: string;
  /** Whether SES delivery succeeded */
  ses_delivery_successful?: boolean;
  /** SES bounce type (Undetermined, Permanent, Transient) */
  ses_bounce_type?: string;
  /** SES bounce subtype */
  ses_bounce_subtype?: string;
  /** SES bounce diagnostic code */
  ses_bounce_diagnostic_code?: string;
  /** Whether a spam complaint was filed */
  ses_complaint_exists?: boolean;
  /** SES complaint type */
  ses_complaint_type?: string;
  /** When the complaint was filed (RFC3339) */
  ses_complaint_date?: string;
  /** Whether the recipient opened the email */
  ses_email_opened?: boolean;
  /** Last email open time (RFC3339) */
  ses_email_opened_last_time?: string;
  /** Whether the recipient clicked the survey link */
  ses_link_clicked?: boolean;
  /** Last survey link click time (RFC3339) */
  ses_link_clicked_last_time?: string;
}

/**
 * Pagination metadata for a page of survey responses.
 * @description Mirrors `SurveyResponsePageMeta` from lfx-v2-survey-service.
 */
export interface SurveyResponsePageMeta {
  /** Opaque cursor for the next page; empty string on the last page */
  page_token?: string;
  /** Total number of pages */
  total_pages?: number;
  /** Total responses across all pages */
  total_results?: number;
  /** Number of results per page */
  per_page?: number;
}

/**
 * A paginated page of individual survey responses per recipient.
 * @description Mirrors `SurveyResponsesPage` from lfx-v2-survey-service's
 * `GET /surveys/{survey_uid}/responses`.
 */
export interface SurveyResponsesPage {
  /** List of per-recipient responses */
  data: SurveyResponseItem[];
  /** Pagination metadata */
  meta: SurveyResponsePageMeta;
}

/**
 * NPS breakdown data
 * @description Breakdown of NPS responses into promoters, passives, and detractors
 */
export interface NpsBreakdown {
  /** Number of promoters (score 9-10) */
  promoters: number;
  /** Number of passives (score 7-8) */
  passives: number;
  /** Number of detractors (score 0-6) */
  detractors: number;
  /** Number of non-responses */
  nonResponses: number;
}

/**
 * Survey comment from a participant
 * @description Represents an individual comment submitted with a survey response
 */
export interface SurveyComment {
  /** Unique comment identifier */
  id: string;
  /** Comment text content */
  comment: string;
  /** Timestamp when comment was submitted */
  submitted_at: string;
}

/**
 * Survey participation statistics
 * @description Statistics about survey participation and response rates
 */
export interface SurveyParticipationStats {
  /** Total number of eligible participants */
  eligibleParticipants: number;
  /** Total number of responses received */
  totalResponses: number;
  /** Participation rate as a percentage (0-100) */
  participationRate: number;
}

/**
 * Recipient engagement counts and rates for a survey
 * @description Aggregated from every per-recipient response row. Rates are whole
 * percentages (0-100): delivery over recipients, open and click over delivered,
 * comment over responded.
 */
export interface SurveyEngagementRates {
  recipients: number;
  delivered: number;
  opened: number;
  clicked: number;
  responded: number;
  commented: number;
  deliveryRate: number;
  openRate: number;
  clickRate: number;
  commentRate: number;
}

/**
 * Which invitation-email stages one recipient reached
 * @description Derived from SES flags and the delivery status; a later stage implies the earlier ones.
 */
export interface SurveyEmailStages {
  delivered: boolean;
  opened: boolean;
  clicked: boolean;
}

/**
 * Project-level values substituted into a sent survey email
 * @description Values the survey row does not carry: staff names come from project settings.
 */
export interface SurveyEmailRenderContext {
  projectName?: string;
  executiveDirectorName?: string;
  programManagerName?: string;
  projectLogo?: string;
}

/**
 * A survey email rendered for one recipient
 */
export interface RenderedSurveyEmail {
  /** Plain-text subject */
  subject: string;
  /** HTML body with recipient values HTML-escaped */
  html: string;
}

/**
 * Email bodies sent to the survey service when creating a survey
 */
export interface SurveyEmailBodies {
  /** HTML body with Go template placeholders */
  html: string;
  /** Plain-text body with Go template placeholders */
  text: string;
}

/**
 * Data handed to the sent-email dialog
 */
export interface SurveySentEmailDialogData {
  survey: Survey;
  response: SurveyResponseItem;
}

/**
 * NPS Gauge size options
 * @description Available size presets for the NPS gauge component
 */
export type NpsGaugeSize = 'small' | 'medium' | 'large';

/**
 * NPS band for an individual score (not the aggregate -100..+100 NPS).
 * @description promoter = 9-10, passive = 7-8, detractor = 0-6.
 */
export type NpsBand = 'promoter' | 'passive' | 'detractor';

// ============================================================================
// Survey API Request Interfaces
// ============================================================================

/**
 * Request body for creating a survey
 * @description Aligns with LFX v2 survey service API contract
 * @see https://github.com/linuxfoundation/lfx-v2-survey-service
 */
export interface CreateSurveyRequest {
  /** SurveyMonkey template ID (required) */
  survey_monkey_id: string;
  /** Survey title (required) */
  survey_title: string;
  /** Whether to send immediately (required) */
  send_immediately: boolean;
  /** Scheduled send date in ISO 8601 format (required when send_immediately is false) */
  survey_send_date: string;
  /** Survey cutoff/close date in ISO 8601 format (required) */
  survey_cutoff_date: string;
  /** Reminder frequency in days (required) */
  survey_reminder_rate_days: number;
  /** Email subject line (required) */
  email_subject: string;
  /** HTML email body (required) */
  email_body: string;
  /** Plain text email body (required) */
  email_body_text: string;
  /** V2 committee UID (required) */
  committee_uid: string;
  /** Whether committee voting members are eligible (required) */
  committee_voting_enabled: boolean;
  /** Whether this is a project-level survey (false for committee-level surveys) */
  is_project_survey?: boolean;
  /** Stage filter for survey audience (optional) */
  stage_filter?: string;
  /** Username of the creator (enriched server-side from OIDC session) */
  creator_username?: string;
  /** Display name of the creator (enriched server-side from OIDC session) */
  creator_name?: string;
  /** Auth0 user ID of the creator (enriched server-side from OIDC session) */
  creator_id?: string;
}

// ============================================================================
// Survey Manage Form Interfaces
// ============================================================================

/**
 * Survey manage mode
 * @description Determines if we're creating or editing a survey
 */
export type SurveyManageMode = 'create' | 'edit';

/**
 * Survey type for survey creation
 * @description Determines the type of survey being created
 */
export type SurveyType = 'nps' | 'standard';

/**
 * Survey reminder frequency
 * @description How often to send reminder emails
 */
export type SurveyReminderFrequency = 'none' | 'once' | 'weekly' | 'daily';

/**
 * Survey distribution method
 * @description When the survey should be distributed
 */
export type SurveyDistributionMethod = 'immediate' | 'scheduled';

/**
 * Survey reminder type
 * @description How reminders should be sent
 */
export type SurveyReminderType = 'automatic' | 'manual';

/**
 * Survey form data structure
 * @description Represents the form data for creating/editing a survey
 */
export interface SurveyFormData {
  // Step 1: Audience & Type
  /** Title of the survey */
  title: string;
  /** Selected committees/groups */
  committees: CommitteeReference[];
  /** Target audience filter (who receives the survey) */
  audience: string;
  /** Selected survey template */
  surveyTemplate: string;

  // Step 2: Timing & Reminders
  /** Distribution method (immediate or scheduled) */
  distributionMethod: SurveyDistributionMethod;
  /** Scheduled date (only when distributionMethod is 'scheduled') */
  scheduledDate: Date | null;
  /** Survey cutoff/close date */
  cutoffDate: Date | null;
  /** Reminder type (automatic or manual) */
  reminderType: SurveyReminderType;
  /** Reminder frequency setting (only when reminderType is 'automatic') */
  reminderFrequency: SurveyReminderFrequency;

  // Step 3: Email Draft
  /** Email subject line */
  emailSubject: string;
  /** Email body content */
  emailBody: string;
}

/**
 * Survey review form values
 * @description Raw form values extracted for the review step display
 */
export interface SurveyReviewFormValue {
  /** Selected survey template */
  surveyTemplate: string;
  /** Selected committees/groups */
  committees: CommitteeReference[];
  /** Distribution method (immediate or scheduled) */
  distributionMethod: SurveyDistributionMethod;
  /** Scheduled date (only when distributionMethod is 'scheduled') */
  scheduledDate: Date | null;
  /** Survey cutoff/close date */
  cutoffDate: Date | null;
  /** Reminder type (automatic or manual) */
  reminderType: SurveyReminderType;
  /** Reminder frequency value as string */
  reminderFrequency: string;
  /** Email subject line */
  emailSubject: string;
  /** Email body content */
  emailBody: string;
}

/**
 * SurveyMonkey survey template
 * @description Upstream `GET /surveys/templates` item (lfx-v2-survey-service, proxied from ITX)
 */
export interface SurveyTemplate {
  /** SurveyMonkey survey ID, sent as `survey_monkey_id` on create */
  id: string;
  /** Template title */
  title: string;
  /** SurveyMonkey nickname (may be empty) */
  nickname?: string;
  /** SurveyMonkey API link (may be empty) */
  href?: string;
}

/**
 * Survey template dropdown option
 * @description A {@link SurveyTemplate} mapped for the NPS Survey Template select
 */
export interface SurveyTemplateOption {
  /** Template title */
  label: string;
  /** SurveyMonkey survey ID */
  value: string;
}

/**
 * Survey wizard template-list state
 * @description Load status plus title-sorted options for the template picker and review step
 */
export interface SurveyTemplatesState {
  /** Fetch status */
  status: 'loading' | 'ready' | 'error';
  /** Options sorted by title; empty unless `status` is `ready` */
  options: SurveyTemplateOption[];
}

/**
 * Survey wizard template-list authorization target
 * @description Query scope for `GET /api/surveys/templates`; upstream admits a project writer or a committee writer
 */
export interface SurveyTemplateAccessTarget {
  /** Project UID (v2) the survey belongs to */
  projectUid: string;
  /** Committee UID (v2) for a committee writer, when the wizard has one */
  committeeUid: string | null;
}

/**
 * Survey email audience
 * @description Which default email draft a template gets. ITX templates carry no category, so it is derived from the template title.
 */
export type SurveyEmailAudience = 'general' | 'maintainer';

/**
 * Survey email draft
 * @description Default subject and body the wizard's Email Draft step starts from
 */
export interface SurveyEmailDraft {
  /** Email subject line */
  subject: string;
  /** Plain-text email body with template variables */
  body: string;
}

/**
 * Survey review data for display
 * @description Formatted data for the review step
 */
export interface SurveyReviewData {
  /** Display title */
  title: string;
  /** Committee/group name */
  committeeName: string;
  /** Audience description */
  audienceLabel: string;
  /** Survey type label */
  surveyTypeLabel: string;
  /** Formatted close date */
  closeDateFormatted: string;
  /** Reminder frequency label */
  reminderLabel: string;
  /** Email subject */
  emailSubject: string;
  /** Email body preview */
  emailBodyPreview: string;
}

/**
 * Combined survey status type
 * @description Represents the combined state of survey status and response status
 */
export type CombinedSurveyStatus = 'open' | 'submitted' | 'closed';

/**
 * Request body for `POST /api/surveys/:uid/reminders`
 * @description `recipient_ids` are response row ids (`SurveyResponseItem.id`), as upstream `bulk_resend` expects.
 */
export interface SendSurveyRemindersRequest {
  recipient_ids: string[];
}

/**
 * Result of a reminder send
 */
export interface SendSurveyRemindersResult {
  recipient_count: number;
}

/**
 * A committee member who would receive the survey on a resync
 * @description Mirrors `ITXPreviewRecipient` from lfx-v2-survey-service.
 */
export interface SurveyResyncRecipient {
  user_id: string;
  email: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  role?: string;
}

/**
 * A committee a resync would send to
 * @description Mirrors `ExcludedCommittee` from lfx-v2-survey-service.
 */
export interface SurveyResyncCommittee {
  project_uid?: string;
  project_name?: string;
  committee_uid?: string;
  committee_name?: string;
  committee_category?: string;
}

/**
 * Who a resync would add, from upstream `preview_send`
 */
export interface SurveyResyncPreview {
  affected_recipients: SurveyResyncRecipient[];
  affected_committees: SurveyResyncCommittee[];
}

/**
 * Data handed to the survey reminder dialog
 */
export interface SurveyReminderDialogData {
  survey: Survey;
  /** Non-respondents offered for a reminder; all start selected */
  recipients: SurveyResponseItem[];
}

/**
 * Data handed to the resync recipients dialog
 */
export interface SurveyResyncDialogData {
  survey: Survey;
  /** The active project's committees on this survey; each is previewed and resynced on its own */
  committeeUids: string[];
}

/**
 * Which committees a resync from the active project may touch
 * @description Always explicit: the drawer's survey detail is project-filtered, so it can't prove it
 * holds every committee on the survey, and a whole-survey resync is never sent from the UI.
 */
export interface SurveyResyncScope {
  committeeUids: string[];
}
