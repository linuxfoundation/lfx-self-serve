// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingCommittee } from './meeting.interface';
import { AuditUserProfile, DocumentKind, ProjectDocumentSource, ProjectDocumentType } from './project.interface';
import type { PastMeetingArtifactTombstone } from './meeting.interface';

/** Source type for My Documents page */
export type MyDocumentSource = 'link' | 'meeting' | 'file' | 'recording' | 'transcript' | 'summary' | 'mailing_list' | 'committee' | 'project';

// ─── Query Result Shapes ─────────────────────────────────────────────────────

/** Raw shape returned by query service for `committee_link` resource type */
export interface CommitteeLinkQueryResult {
  uid: string;
  name: string;
  url?: string;
  created_at?: string;
  committee_uid?: string;
}

/**
 * Raw shape returned by query service for `committee_document` resource type. It is tagged with `committee_uid` (there is
 * no `project_uid` tag) and, when the file is in a folder, `folder_uid` — the tag the folder-empty check filters on.
 */
export interface CommitteeDocumentQueryResult {
  uid: string;
  name: string;
  file_name?: string;
  file_size?: number;
  content_type?: string;
  description?: string;
  committee_uid?: string;
  folder_uid?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: AuditUserProfile;
  /** Legacy flat username field; retained for transitional indexer records. */
  uploaded_by_username?: string;
}

/** Raw shape returned by query service for `groupsio_artifact` resource type */
export interface GroupsIOArtifactQueryResult {
  artifact_id: string;
  group_id: number;
  project_uid?: string;
  committee_uid?: string;
  type?: string;
  /** Display name set in LFX; takes precedence over `filename`/`link_url`, which mirror Groups.io and are never edited. */
  name?: string;
  filename?: string;
  link_url?: string;
  download_url?: string;
  media_type?: string;
  last_posted_at?: string;
  /** Groups.io IDs of the messages that carried this artifact; each is the `message_id` of a `groupsio_mailing_list_message`. */
  message_ids?: number[];
  /** Groups.io ID of the most recent message that carried this artifact. */
  last_posted_message_id?: number;
  created_at: string;
  /** Last change in LFX (a rename, for instance); used to tell whether a rename made on this page is newer than the fetched row. */
  updated_at?: string;
  /** Set when the artifact was soft deleted in LFX. Soft-deleted artifacts stay indexed, so lists must skip them. */
  deleted_at?: string;
}

/** Raw shape returned by query service for `groupsio_mailing_list_message` resource type */
export interface GroupsIOMessageQueryResult {
  message_id: string;
  group_id?: number;
  subject?: string;
  sender_name?: string;
  /** Position of the message within its group; the number in the Groups.io message URL. */
  msg_num?: number;
  /** Groups.io host of the list, e.g. `groups.io`; a custom domain for lists hosted on one. */
  group_domain?: string;
  /** Groups.io group name of the list; a subgroup is `parent+subgroup`. */
  group_name?: string;
  /** When the email was sent (RFC3339). */
  created_at?: string;
}

/** The email an emailed file arrived in. Every field is optional: the message record can lag the artifact. */
export interface MailingListMaterialEmail {
  subject?: string;
  sender_name?: string;
  /** When the email was sent (RFC3339). */
  sent_at?: string;
  /** Link to the message on Groups.io; readable only by people who can read that list there. */
  url?: string;
}

/**
 * A file or link emailed to a governing board's mailing list, shown with the meeting occurrence it arrived for.
 * It is a read-time view of a `groupsio_artifact`, not a copy: deleting the artifact removes it here.
 */
export interface MailingListMeetingMaterial {
  artifact_id: string;
  name: string;
  type: 'file' | 'link';
  /** Where to open the file or link. */
  url?: string;
  media_type?: string;
  /** Title of the mailing list it was sent to. */
  mailing_list_name?: string;
  /** When it was emailed (RFC3339): the send that placed it, or for minutes placed by their name the latest known one. */
  received_at: string;
  email?: MailingListMaterialEmail;
}

/** The materials of one meeting occurrence, and how many more were left out by the display limit. */
export interface MailingListMeetingMaterials {
  materials: MailingListMeetingMaterial[];
  omitted_count: number;
}

/** Which of an artifact's emails is shown with a meeting: the one in its window, or the latest for minutes naming its date. */
export interface MailingListArtifactMatch {
  /** When that email was received (RFC3339). */
  received_at: string;
  /** Whether it is the latest send of the artifact rather than its first. */
  latest_send: boolean;
}

/** Raw shape returned by query service for `v1_meeting_registrant` resource type */
export interface MeetingRegistrantQueryResult {
  meeting_id: string;
}

/** Raw shape returned by query service for `v1_past_meeting_participant` resource type */
export interface PastMeetingParticipantQueryResult {
  meeting_and_occurrence_id: string;
}

/** Raw shape returned by query service for `v1_past_meeting_transcript` resource type */
export interface PastMeetingTranscriptQueryResult extends PastMeetingArtifactTombstone {
  id: string;
  meeting_and_occurrence_id: string;
  meeting_id: string;
  title: string;
  start_time: string;
  created_at: string;
  recording_files?: { file_type?: string; download_url?: string }[];
  sessions?: { share_url?: string }[];
}

/** Raw shape returned by query service for `v1_past_meeting_summary` resource type */
export interface PastMeetingSummaryQueryResult extends PastMeetingArtifactTombstone {
  id: string;
  meeting_and_occurrence_id: string;
  meeting_id: string;
  summary_title?: string;
  zoom_meeting_topic?: string;
  summary_start_time?: string;
  created_at: string;
  /** Consolidated markdown of the summary (indexer contract field) */
  content?: string;
  /** Edited markdown content, takes precedence over content when present */
  edited_content?: string;
}

/** Raw shape returned by query service for `v1_past_meeting_recording` resource type */
export interface PastMeetingRecordingQueryResult extends PastMeetingArtifactTombstone {
  id: string;
  meeting_and_occurrence_id: string;
  meeting_id: string;
  title: string;
  start_time: string;
  created_at: string;
  recording_files?: { file_type?: string; play_url?: string }[];
  sessions?: { share_url?: string }[];
}

/**
 * Unified document row for the My Documents table.
 * Aggregates attachments across groups, meetings, and mailing lists.
 */
export interface MyDocumentItem {
  /** Unique identifier (source:uid) */
  id: string;
  /** Display name of the document */
  name: string;
  /** Where the document came from */
  source: MyDocumentSource;
  /** Foundation display name */
  foundationName: string;
  /** Foundation UID — undefined when the source has no associated foundation */
  foundationUid?: string;
  /** Committee/group name or meeting title */
  groupOrMeetingName: string;
  /** Committee UID or meeting ID */
  groupOrMeetingUid: string;
  /** ISO date string for display */
  date: string;
  /** URL for link-type documents */
  url?: string;
  /** Attachment UID for download */
  attachmentUid?: string;
  /** Meeting ID for upcoming meeting attachments */
  meetingId?: string;
  /** Past meeting occurrence ID for past meeting attachments */
  pastMeetingId?: string;
  /** Mailing list (groups.io) ID for mailing list attachments */
  mailingListId?: string;
  /** Mailing list UID for mailing list attachments — the id the mailing list details page opens by, unlike the numeric groups.io `mailingListId`; absent when the list could not be resolved */
  mailingListUid?: string;
  /** Whether the viewer has writer access on the mailing list a mailing list artifact belongs to. Gates the row's Rename and Delete actions. */
  mailingListWritable?: boolean;
  /** File extension or MIME type for icon display (e.g., 'pdf', 'pptx') */
  fileType?: string;
  /** Raw markdown content for summary-type documents — used by the preview dialog */
  summaryContent?: string;
  /** Summary record UID — used by the preview dialog to support edit/approve actions */
  summaryUid?: string;
  /** Parent folder UID — present for committee links/files that live inside a folder */
  parentUid?: string;
  /** When true, the row is rendered with an indent to indicate it sits inside a parent folder */
  isChild?: boolean;
  /**
   * When true, the row represents a folder (container). The table renders the name as a
   * clickable button that emits `folderOpen` instead of opening a URL.
   */
  isFolder?: boolean;
  /** Number of items inside this folder — shown next to the folder name when isFolder is true */
  childCount?: number;
  /**
   * Direct BFF download endpoint for files served by lfx-self-serve itself (with proper
   * Content-Disposition). When set, the download button navigates here instead of routing
   * through the generic /api/documents/download proxy that fetches external URLs.
   */
  downloadUrl?: string;
  /** Display name of the user who shared/uploaded the document, when available. */
  uploadedBy?: string;
  /**
   * Source subsystem for project-lens documents — used by the project-source
   * filter dropdown. Undefined for Me-lens documents.
   */
  projectDocumentSource?: ProjectDocumentSource;
  /** What the document is (file, link, recording, ...) — drives the label next to the name. Unset for folders. */
  documentKind?: DocumentKind;
  /**
   * Set by a page on the rows it can manage through its own group or project API, to the type to send
   * (`folder`, `link` or `file`). Unset on rows it can't (meetings, mailing lists, another entity's
   * documents), so the table offers no row actions for them.
   */
  manageableType?: ProjectDocumentType;
}

/** Where a document row's group, meeting or mailing list name opens. */
export interface DocumentSourceLink {
  /** What the name refers to — only a group page honours the documents page's back state. */
  kind: 'group' | 'meeting' | 'past_meeting' | 'mailing_list';
  /** Router commands for the details page; the flat path, which the lens redirect guard resolves to the entity's tier. */
  commands: string[];
}

/** A documents-table row with its source link worked out once, so the template never calls a method per row. */
export interface MyDocumentTableRow extends MyDocumentItem {
  /** Null when the row has no named source to open, or the table is already on that group's page. */
  sourceLink: DocumentSourceLink | null;
}

/** What a document row's main action does: open a folder, open a URL, download, or preview a summary. */
export type DocumentPrimaryActionKind = 'folder' | 'open' | 'download' | 'preview';

/** The first item of a document row's "…" menu. */
export interface DocumentPrimaryAction {
  kind: DocumentPrimaryActionKind;
  label: string;
  icon: string;
  /** True for a summary with no text to preview yet. */
  disabled: boolean;
}

/** Row of the redesigned group Documents table, precomputed for the template. */
export interface GroupDocumentRow extends Record<string, unknown> {
  id: string;
  doc: MyDocumentItem;
  icon: string;
  iconClass: string;
  /** A link's URL or a folder's item count; empty for none. */
  detail: string;
  sourceLink: DocumentSourceLink | null;
  /** Source tag; null for folders. */
  sourceLabel: string | null;
  /** Recording, transcript or summary, shown beside the "Meeting" source; null otherwise. */
  kindLabel: string | null;
  sharedBy: string;
  primary: DocumentPrimaryAction | null;
  /** Rename and Delete are offered. */
  manageable: boolean;
  /** "Move to…" is offered. */
  movable: boolean;
}

/** The span of time, `from` exclusive and `to` inclusive, whose emailed files belong to one meeting occurrence. */
export interface MailingListMaterialsWindow {
  from: number;
  to: number;
}

/** The occurrence the mailing-list materials are collected for. */
export interface MailingListMaterialsMeeting {
  meetingId: string;
  title?: string;
  committees: MeetingCommittee[] | undefined;
  startIso: string;
  timezone?: string;
  /** Set when the meeting's series could not be read, so its scheduled dates are unknown. */
  seriesUnread?: boolean;
}

/** A board mailing list the materials are read from. */
export interface MailingListMaterialsList {
  name: string | undefined;
  /** The meeting's governing boards the list belongs to. */
  boardUids: string[];
}

/** One date another meeting of the governing boards is held. */
export interface MailingListMaterialsBoardMeeting {
  start: string;
  /** The calendar date (`YYYY-MM-DD`) where the meeting is held. */
  date: string;
  /** The meeting's governing boards that hold it. */
  boardUids: string[];
}

/** What the mailing-list materials section reads: a past meeting, or one occurrence of a scheduled meeting. */
export interface MailingListMaterialsSource {
  pastMeetingId?: string;
  meetingId?: string;
  occurrenceId?: string;
}

/** One emailed material as the section renders it, with its icon resolved once instead of in the template. */
export interface MailingListMaterialRow extends MailingListMeetingMaterial {
  icon: string;
}
