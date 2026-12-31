// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ProjectFunding } from '../enums/project-funding.enum';
import type { ProjectStage } from '../enums/project-stage.enum';
import type { TagSeverity } from './components.interface';
import type { FormationLeadContact } from './formation-sources.interface';

export interface Project {
  uid: string;
  slug: string;
  description: string;
  name: string;
  /** Response-only — write access for the current user. */
  writer?: boolean;
  /**
   * Response-only — present only when the caller requested the meeting_coordinator check
   * (`?meeting_coordinator=true`) and the user is not already a writer.
   *
   * - `true`      — user holds the `meeting_coordinator` role on this project.
   * - `false`     — check ran clean; user does not hold the role.
   * - `undefined` — check was not requested, was skipped (user is a writer), or failed
   *   transiently. Do NOT treat as a definitive role denial.
   */
  meetingCoordinator?: boolean;
  /**
   * Response-only — present only when the caller requested the auditor check (`?auditor=true`)
   * and the user is not already a writer.
   *
   * - `true`      — user holds the `auditor` role on this project.
   * - `false`     — check ran clean; user does not hold the role.
   * - `undefined` — check was not requested, was skipped (user is a writer), or failed
   *   transiently. Do NOT treat as a definitive role denial.
   */
  auditor?: boolean;
  public: boolean;
  parent_uid: string;
  stage: ProjectStage | string;
  category: string;
  /** Upstream Goa enum — optional to tolerate records indexed before the attribute was rolled out. */
  funding?: ProjectFunding;
  funding_model: string[];
  charter_url: string;
  legal_entity_type: string;
  legal_entity_name: string;
  legal_parent_uid: string;
  autojoin_enabled: boolean;
  formation_date: string;
  /** Present on the upstream record; optional because older query-service projections omit it. */
  entity_dissolution_date?: string;
  entity_formation_document_url?: string;
  logo_url: string;
  repository_url: string;
  website_url: string;
  created_at: string;
  updated_at: string;
  mailing_list_count: number;
}

export type ProjectQueryResponse = Project[];

/**
 * Role-check options for the client `ProjectService.getProject` / `getProjectStrict` lookups.
 * Each flag maps to a `GET /api/projects/:slug` query param: `meetingCoordinator` →
 * `?meeting_coordinator=true`, `auditor` → `?auditor=true`, `strictWriter` →
 * `?strict_writer=true` (a failure-preserving writer check).
 */
export interface ProjectRoleCheckOptions {
  meetingCoordinator?: boolean;
  auditor?: boolean;
  strictWriter?: boolean;
}

/**
 * project-service `POST /projects` body (`CreateProjectRequestBody`) — only the fields the BFF sends when a
 * project application is accepted (#1995). `name`, `slug`, `description` and `parent_uid` are required upstream.
 */
export interface CreateProjectRequest {
  name: string;
  slug: string;
  description: string;
  parent_uid: string;
  mission_statement?: string;
  repository_url?: string;
  website_url?: string;
  stage?: ProjectStage;
  legal_entity_type?: string;
  category?: string;
}

export interface UserInfo {
  name: string;
  email: string;
  username?: string;
  avatar?: string;
}

/** Partial user profile on upstream document audit-user fields (`created_by` / `updated_by`). */
export interface AuditUserProfile {
  name?: string;
  email?: string;
  username?: string;
  avatar?: string;
}

export interface ProjectSettings {
  uid: string;
  announcement_date: string;
  writers: UserInfo[];
  auditors: UserInfo[];
  meeting_coordinators?: UserInfo[];
  executive_director?: UserInfo | null;
  program_manager?: UserInfo | null;
  opportunity_owner?: UserInfo | null;
  /** UID of the project's formation committee; absent or empty when not marked. */
  formation_committee_uid?: string | null;
  /** UID of the project's formation mailing list; absent or empty when not marked. */
  formation_mailing_list_uid?: string | null;
  /** The project's Formation Lead (#7827); absent when not set. */
  formation_lead?: FormationLeadContact | null;
  created_at: string;
  updated_at: string;
}

/**
 * Whether the caller may read `GET /projects/:uid/settings` for one project.
 * `canRead` is true for a writer or a confirmed auditor. False is a denial or a failed
 * check, not an empty settings document. The uid tags the answer so a previous project's
 * grant cannot authorize the next project's settings read (GH-2794).
 */
export interface ProjectSettingsAccess {
  uid: string;
  canRead: boolean;
}

export interface ProjectStaffRowConfig {
  key: keyof Pick<ProjectSettings, 'executive_director' | 'program_manager' | 'opportunity_owner'>;
  label: string;
  icon: string;
}

/**
 * Staff card row view-model
 * @description A staff row config joined with the assigned person (if any) and
 * whether the role is editable from Self Serve
 */
export interface ProjectStaffRow extends ProjectStaffRowConfig {
  /** Person currently assigned to the role — null/undefined when unassigned */
  user: UserInfo | null | undefined;
  /** Whether the role can be edited from Self Serve (false only for Opportunity Owner — managed in PCC/Salesforce) */
  editable: boolean;
}

export interface ProjectSlugToIdResponse {
  uid: string;
  slug: string;
  exists: boolean;
}

export interface ProjectContext {
  uid: string;
  name: string;
  slug: string;
  /** Present for sub-projects, absent for top-level foundations. */
  parent_uid?: string;
  logoUrl?: string;
}

/**
 * Meeting-authoring permission paired with the context it was resolved against.
 *
 * The two travel together because a consumer watching for *lost* access has to tell a genuine
 * revocation apart from the active context simply moving to another project. Read separately, the
 * uid updates a tick before its answer does, so the previous project's answer briefly reads as the
 * new project's — and a cross-project move is indistinguishable from a revocation.
 */
export interface MeetingWriteAccess {
  /** `''` while no context is active. */
  contextUid: string;
  canWrite: boolean;
}

export type ProjectDocumentType = 'file' | 'link' | 'folder';

/** What a non-folder document is, as shown in the label bubble next to its name. */
export type DocumentKind = 'file' | 'link' | 'recording' | 'transcript' | 'summary';

/** Label bubble and name-column icon for a {@link DocumentKind}. */
export interface DocumentKindTag {
  value: string;
  severity: TagSeverity;
  /** Font Awesome classes for the icon shown before the document name. */
  icon: string;
}

/**
 * Subsystem a project-lens document was sourced from.
 * Used by the BFF to carry attribution and by the UI to drive source filtering.
 */
export type ProjectDocumentSource = 'project' | 'committee' | 'mailing_list' | 'meeting' | 'recording' | 'transcript' | 'summary';

/**
 * Document types accepted by the JSON `POST /projects/:uid/documents` create endpoint.
 * Files are uploaded via a separate multipart endpoint, not this one — keep this union
 * narrow so misuse (sending `type: 'file'` to the JSON endpoint) is caught at compile time.
 */
export type CreateProjectDocumentType = 'link' | 'folder';

/**
 * A document or resource link associated with a project.
 */
export interface ProjectDocument {
  uid: string;
  type: ProjectDocumentType;
  name: string;
  /**
   * URL for `link`-type documents only. Files are not downloaded via this field —
   * use the BFF endpoint `/api/projects/:uid/documents/:documentId/download` (exposed
   * to the UI as `MyDocumentItem.downloadUrl`) so the upstream-streamed
   * `Content-Disposition` controls the filename.
   */
  url?: string;
  /** Optional description */
  description?: string;
  /** MIME type or file extension (files only) */
  mime_type?: string;
  /** File size in bytes (files only) */
  file_size?: number;
  /** ISO date string of creation */
  created_at?: string;
  /** ISO date string of last update */
  updated_at?: string;
  /** UID of the user who created the document */
  created_by?: string;
  uploaded_by?: string;
  /** Parent folder UID (for nested documents) */
  parent_uid?: string;
  /** Project UID this document belongs to */
  project_uid?: string;
  /** Subsystem this document was sourced from (project, committee, meeting, etc.) */
  document_source?: ProjectDocumentSource;
  /**
   * File vs link for rows whose `type` is always 'link' upstream (meeting attachments, mailing list
   * artifacts). Left unset where `type` or `document_source` already says what the row is.
   */
  document_kind?: DocumentKind;
  /** Display name of the source entity (committee name, meeting title, etc.) */
  document_source_name?: string;
  /** Committee UID — set on committee_document rows so the UI can build a download URL */
  committee_uid?: string;
  /** Mailing list UID — set on mailing list rows whose list resolved, so the UI can open the list's details page (the numeric groups.io id is not what that page opens by) */
  mailing_list_uid?: string;
  /** Whether the viewer has writer access on the mailing list a mailing list artifact belongs to. */
  mailing_list_writable?: boolean;
  /** Past meeting id (`meeting_and_occurrence_id`) — set on recording, transcript and summary rows so the UI can open the past meeting details */
  past_meeting_id?: string;
  /** Summary UID — set on past_meeting_summary rows for the preview dialog */
  summary_uid?: string;
  /** Raw markdown summary content — set on past_meeting_summary rows for the preview dialog */
  summary_content?: string;
}

/** Request body for creating a project document (folder or link). */
export interface CreateProjectDocumentRequest {
  type: CreateProjectDocumentType;
  name: string;
  /** Required for type 'link' */
  url?: string;
  description?: string;
  /** Parent folder UID (to place a link inside a folder) */
  parent_uid?: string;
}

/**
 * Request body for renaming and/or moving a group or project document, link or folder with
 * `PATCH .../documents/:documentId?type=file|link|folder`. At least one field is required, and a field left out
 * is left as it is.
 */
export interface UpdateDocumentRequest {
  /** New display name. */
  name?: string;
  /** Folder to move into, or `null` for the root. Not accepted for a folder, which cannot be moved. */
  parent_uid?: string | null;
}

/**
 * What a page remembers of a rename or move it made, to lay over a fetched list that may not have caught up. It is built from
 * the returned document, with both `name` and `parent_uid` every time: a patch holding only the edited field would carry the
 * other field's older value under the newer `updated_at` and revive it over someone else's change. The BFF omits an absent
 * folder from its JSON, so the pages store that as `null` (the root).
 */
export interface DocumentUpdatePatch {
  /** The name it was renamed to. */
  name?: string;
  /** The folder it was moved into, or `null` for the root. */
  parent_uid?: string | null;
  /** When the update happened, as the service stamped it; a fetched copy stamped later wins over the patch. */
  updated_at?: string;
}

/** The editable fields of a group or project document, link or folder as the upstream services return them. */
export interface UpstreamDocumentRecord {
  name: string;
  /** Links only. */
  url?: string;
  description?: string;
  /** The folder the record sits in; absent at the root. */
  folder_uid?: string;
}

/**
 * Multipart upload payload for a project file document.
 * The actual `File` is sent separately via FormData / raw body — this interface
 * captures the metadata sent alongside it.
 */
export interface UploadProjectDocumentRequest {
  /** Display name for the document (max 500 chars) */
  name: string;
  /** Original file name (max 500 chars) */
  file_name: string;
  /** MIME type of the uploaded file */
  content_type: string;
  /**
   * File size in bytes. **BFF-only** — used to validate the request body
   * length against the client-reported size. Not forwarded to upstream
   * (upstream UploadProjectDocumentRequestBody has no `file_size` field).
   */
  file_size: number;
  /** Optional description (max 2000 chars) */
  description?: string;
  /**
   * Optional folder UID to nest the file inside a project folder.
   * When omitted, the file lands at the project root.
   */
  folder_uid?: string;
}

/** Upstream response shape returned by the project-service file upload endpoint. */
export interface ProjectDocumentUpstreamResponse {
  uid: string;
  name: string;
  file_name: string;
  file_size: number;
  content_type: string;
  description?: string;
  /** The folder the file sits in; absent at the root. */
  folder_uid?: string;
  project_uid?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: AuditUserProfile;
  /** Legacy flat username field; retained for transitional indexer records. */
  uploaded_by_username?: string;
}

/**
 * Query-service shape for an indexed `project_document` resource. Files are not exposed
 * via a list endpoint upstream; they're discovered via the indexer (subject
 * `lfx.index.project_document`). Tag conventions mirror `committee_document`:
 *   - `project_document_uid:{uid}` — single-document lookup
 *   - `project_uid:{projectUID}`   — list all documents for a project
 *   - `content_type:{contentType}` — filter by MIME type
 *   - `uploaded_by:{username}`     — filter by uploader
 */
export interface ProjectDocumentQueryResult {
  uid: string;
  name: string;
  file_name?: string;
  file_size?: number;
  content_type?: string;
  description?: string;
  project_uid?: string;
  folder_uid?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: AuditUserProfile;
  /** Legacy flat username field; retained for transitional indexer records. */
  uploaded_by_username?: string;
}

export interface PendingSurveyRow {
  SURVEY_ID: string;
  SURVEY_TITLE: string;
  SURVEY_STATUS: string;
  SURVEY_COHORT_DATE: string;
  SURVEY_CUTOFF_DATE: string;
  COMMITTEE_ID: string;
  COMMITTEE_NAME: string;
  COMMITTEE_CATEGORY: string;
  PROJECT_ID: string;
  PROJECT_SLUG: string;
  PROJECT_NAME: string;
  RESPONSE_ID: string;
  RESPONSE_DATE: string;
  FIRST_NAME: string;
  LAST_NAME: string;
  EMAIL: string;
  ACCOUNT_ID: string;
  ACCOUNT_NAME: string;
  ORGANIZATION_ID: string;
  ORGANIZATION_NAME: string;
  RESPONSE_TYPE: string;
  SURVEY_LINK: string;
}

/**
 * Reduced boolean summary of the caller's `writer` grants — whether at least one writable project
 * satisfies `computeIsFoundation`, and whether at least one does not.
 *
 * `GET /api/projects/writer-summary` returns the complete answer for `WriterGrantsService`
 * (#6419): `ProjectService.getCompleteWriterSummary` covers direct, inherited (one level below a
 * direct grant) and global-team grants in one ROOT check, one check per direct grant (early exit)
 * and a capped number of inherited checks, cached per user on the
 * server. There is no client-side sweep.
 */
export interface WriterSummary {
  hasWriterFoundation: boolean;
  hasWriterProject: boolean;
  /**
   * Set on a `GET /api/projects/writer-summary` answer when a lookup step failed (the ROOT probe or
   * an inherited-grant listing/check) while a boolean is still `false`, so that `false` is
   * unconfirmed (#6419). The `true` values are still confirmed: `WriterGrantsService` keeps them and
   * still offers a retry.
   */
  incomplete?: boolean;
}

/**
 * Response of GET /public/api/projects/:identifier/summary: the branding the login-free vote page shows.
 * Allowlisted fields only; no user data, and nothing that maps a vote to a project.
 */
export interface PublicProjectSummary {
  name: string;
  slug: string;
  logo_url: string | null;
  is_foundation: boolean;
}

/**
 * `PUT /api/projects/:uid/formation-record` body (#5134). Every key is optional and only keys that
 * are present change upstream — the BFF merges them onto the raw stored project and PUTs the full
 * object back. Null or an empty string clears the five non-stage fields; a null stage is rejected. `legal_parent_uid` and announcement date
 * are intentionally not editable here.
 */
export interface UpdateFormationRecordRequest {
  stage?: ProjectStage | string;
  legal_entity_name?: string | null;
  legal_entity_type?: string | null;
  formation_date?: string | null;
  entity_dissolution_date?: string | null;
  entity_formation_document_url?: string | null;
}

/** The editable formation-record fields as normalized (trimmed, never null) strings — the shape the edit drawer compares baseline and current values in. */
export type FormationRecordValues = Record<keyof UpdateFormationRecordRequest, string>;
