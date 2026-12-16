// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingOccurrence } from './meeting.interface';

/**
 * Valid attachment category values
 */
export type AttachmentCategory = 'Meeting Minutes' | 'Notes' | 'Presentation' | 'Other';

/**
 * User info embedded in attachment responses
 */
export interface AttachmentUserInfo {
  /** Username of the user */
  username: string;
  /** Email address of the user */
  email: string;
  /** Display name of the user */
  name: string;
}

/**
 * Meeting attachment entity aligned with ITX proxy API response
 * @description Represents a file or link attached to a scheduled meeting
 */
export interface MeetingAttachment {
  /** Unique attachment identifier */
  uid: string;
  /** Meeting this attachment belongs to */
  meeting_id: string;
  /** Occurrence this attachment is scoped to (unix start time). Absent means it applies to every occurrence of the meeting */
  occurrence_id?: string;
  /** Where the attachment came from. 'description' marks a link lifted from the meeting description, which always applies to every occurrence and cannot be scoped */
  source?: string;
  /** Attachment type: 'file' for uploaded files, 'link' for external URLs */
  type: 'file' | 'link';
  /** Category of the attachment */
  category?: AttachmentCategory;
  /** Attachment name/title */
  name: string;
  /** Optional description */
  description?: string;
  /** External link URL (only for type='link') */
  link?: string;
  /** Whether the file has been uploaded (only for type='file') */
  file_uploaded?: boolean;
  /** Original file name (only for type='file') */
  file_name?: string;
  /** File size in bytes (only for type='file') */
  file_size?: number;
  /** Storage URL for the file (only for type='file') */
  file_url?: string;
  /** Upload status: 'ongoing' | 'completed' | 'failed' (only for type='file') */
  file_upload_status?: string;
  /** MIME type of the file (only for type='file') */
  file_content_type?: string;
  /** Timestamp when attachment was created */
  created_at: string;
  /** User who created the attachment */
  created_by?: AttachmentUserInfo;
  /** Timestamp when attachment was last updated */
  updated_at?: string;
  /** User who last updated the attachment */
  updated_by?: AttachmentUserInfo;
}

/**
 * Past meeting attachment entity aligned with ITX proxy API response
 * @description Represents a file or link attached to a past meeting occurrence
 */
export interface PastMeetingAttachment {
  /** Unique attachment identifier */
  uid: string;
  /** Hyphenated meeting and occurrence ID (e.g., "12343245463-1630560600000") */
  meeting_and_occurrence_id: string;
  /** ID of the originating active meeting */
  meeting_id: string;
  /** Attachment type: 'file' for uploaded files, 'link' for external URLs */
  type: 'file' | 'link';
  /** Category of the attachment */
  category?: AttachmentCategory;
  /** Attachment name/title */
  name: string;
  /** Optional description */
  description?: string;
  /** External link URL (only for type='link') */
  link?: string;
  /** Whether the file has been uploaded (only for type='file') */
  file_uploaded?: boolean;
  /** Original file name (only for type='file') */
  file_name?: string;
  /** File size in bytes (only for type='file') */
  file_size?: number;
  /** Storage URL for the file (only for type='file') */
  file_url?: string;
  /** Upload status: 'ongoing' | 'completed' | 'failed' (only for type='file') */
  file_upload_status?: string;
  /** MIME type of the file (only for type='file') */
  file_content_type?: string;
  /** Timestamp when attachment was created */
  created_at: string;
  /** User who created the attachment */
  created_by?: AttachmentUserInfo;
  /** Timestamp when attachment was last updated */
  updated_at?: string;
  /** User who last updated the attachment */
  updated_by?: AttachmentUserInfo;
}

/**
 * Display metadata for a file attachment based on its extension
 */
export interface FileTypeDisplay {
  /** Font Awesome icon class */
  icon: string;
  /** Tailwind background color class */
  bgColor: string;
  /** Tailwind text color class */
  textColor: string;
  /** Short uppercase label (e.g. 'PDF', 'DOCX') */
  label: string;
}

/**
 * A link attachment as the meeting details drawer lists it
 */
export interface MeetingMaterialLink {
  /** Attachment uid */
  uid: string;
  /** Link title */
  name: string;
  /** Validated http(s) URL, or null when the stored link is unusable */
  url: string | null;
  /** Host shown under the title, without `www.`; empty when the URL is the title */
  host: string;
}

/**
 * Request body for creating a link-type attachment
 */
export interface CreateLinkAttachmentRequest {
  /** Must be 'link' */
  type: 'link';
  /** Category of the attachment — defaults to 'Other' if omitted */
  category?: AttachmentCategory;
  /** Name/title of the attachment */
  name: string;
  /** Optional description */
  description?: string;
  /** External URL to link */
  link: string;
  /** Scope the attachment to one occurrence. Omit for all occurrences */
  occurrence_id?: string;
}

/**
 * Request body for creating a file-type attachment record
 * (used after the file has been uploaded via presigned URL)
 */
export interface CreateFileAttachmentRequest {
  /** Must be 'file' */
  type: 'file';
  /** Category of the attachment — required by the meeting service */
  category: AttachmentCategory;
  /** Name/title of the attachment */
  name: string;
  /** Optional description */
  description?: string;
  /** Scope the attachment to one occurrence. Omit for all occurrences */
  occurrence_id?: string;
}

/**
 * Union type for creating any attachment
 */
export type CreateMeetingAttachmentRequest = CreateLinkAttachmentRequest | CreateFileAttachmentRequest;

/**
 * Request body for updating an existing attachment.
 * The meeting service performs a full replacement — type, category, and name
 * must always be provided.
 */
export interface UpdateMeetingAttachmentRequest {
  /** Attachment type — required */
  type: 'file' | 'link';
  /** Attachment category — required */
  category: AttachmentCategory;
  /** Attachment name/title — required */
  name: string;
  /** Optional description */
  description?: string;
  /** External URL (for link type) */
  link?: string;
  /** Occurrence to scope the attachment to. The update replaces the scope, so omitting it makes the attachment apply to all occurrences */
  occurrence_id?: string;
}

/**
 * Request body for generating a presigned upload URL
 */
export interface PresignAttachmentRequest {
  /** File name with extension */
  name: string;
  /** File size in bytes */
  file_size: number;
  /** MIME type of the file */
  file_type: string;
  /** Optional description */
  description?: string;
  /** Optional attachment category */
  category?: AttachmentCategory;
  /** Scope the attachment to one occurrence. Omit for all occurrences */
  occurrence_id?: string;
}

/**
 * Response from the presign endpoint
 * Contains the presigned S3 URL and the created attachment record
 */
export interface PresignAttachmentResponse {
  /** UUID of the created (pending) attachment */
  uid: string;
  /** Meeting or past meeting ID */
  meeting_id?: string;
  /** Occurrence this attachment is scoped to (unix start time). Absent means it applies to every occurrence of the meeting */
  occurrence_id?: string;
  /** Presigned S3 URL to upload the file to via HTTP PUT */
  file_url: string;
  /** Attachment type */
  type: 'file';
  /** Attachment category */
  category?: AttachmentCategory;
  /** Attachment name */
  name: string;
  /** Original file name */
  file_name: string;
  /** File size in bytes */
  file_size: number;
  /** Upload status (will be 'ongoing' until S3 event confirms the upload) */
  file_upload_status: string;
  /** MIME type */
  file_content_type?: string;
  /** Creation timestamp */
  created_at: string;
  /** Creator info */
  created_by?: AttachmentUserInfo;
}

/**
 * Response from the attachment download URL endpoint
 */
export interface AttachmentDownloadUrlResponse {
  /** Time-limited presigned download URL */
  download_url: string;
}

/**
 * Payload emitted by MeetingMaterialsDrawerComponent on each save or link-add operation.
 * Carries enough information for parents to apply optimistic UI updates without waiting
 * for NATS propagation to the query service.
 */
export interface MaterialsChangedEvent {
  /** UIDs of attachments that were successfully deleted in this operation */
  deletedUids: string[];
  /** Newly created past-meeting attachments, ready for optimistic display */
  addedAttachments: PastMeetingAttachment[];
}

/**
 * What the meeting materials drawer opens with
 * @description Set `meetingId` for an upcoming meeting or `pastMeetingId` for a past meeting record.
 */
export interface MeetingMaterialsDrawerData {
  /** Series id of an upcoming meeting */
  meetingId?: string;
  /** Resource id of the past meeting record (`meeting_and_occurrence_id`, or the meeting id) */
  pastMeetingId?: string;
  /** Changes already saved this session, which the past record's read can lag */
  pastChanges?: MaterialsChangedEvent;
  /** The occurrence managed on an upcoming recurring meeting: it decides what is listed and the scope labels; null otherwise */
  occurrence: MeetingOccurrence | null;
  /** Whether items can be scoped to `occurrence` (upcoming and not cancelled) */
  canScopeToOccurrence: boolean;
  /** Called after every saved change to a past record, so the list behind the drawer shows it before its read catches up */
  onChanged?: (event: MaterialsChangedEvent) => void;
}

/** Outcome of saving one staged scope change in Manage Materials */
export interface MeetingAttachmentScopeResult {
  uid: string;
  ok: boolean;
  scope: AttachmentScope;
  /** The save was refused because the attachment changed after it was read for the edit (HTTP 412). */
  stale?: boolean;
}

/**
 * An existing attachment as the materials drawer lists it
 */
export interface MeetingMaterialRow {
  attachment: MeetingAttachment | PastMeetingAttachment;
  /** Staged for deletion on Save */
  deleting: boolean;
  /** Scope once staged changes are saved */
  scope: AttachmentScope;
  /** The scope differs from the saved one */
  scopeUnsaved: boolean;
  /** The organizer may switch its scope */
  canToggleScope: boolean;
}

/**
 * Temporary attachment during upload process
 * @description Represents an attachment being uploaded with status tracking
 */
export interface PendingAttachment {
  /** Temporary identifier for the pending attachment */
  id: string;
  /** Original filename */
  fileName: string;
  /** The actual File object to be uploaded */
  file: File;
  /** File size in bytes */
  fileSize: number;
  /** MIME type of the file */
  mimeType: string;
  /** Whether upload is currently in progress */
  uploading?: boolean;
  /** Whether upload completed successfully */
  uploaded?: boolean;
  /** Error message if upload failed */
  uploadError?: string;
  /** Occurrence the file is scoped to, fixed when it was queued so a later change to the scope picker cannot retarget it */
  occurrence_id?: string;
}

/**
 * Which occurrences an upcoming meeting attachment applies to
 * - `occurrence`: the single occurrence it is scoped to
 * - `series`: every occurrence of the meeting
 */
export type AttachmentScope = 'occurrence' | 'series';

/**
 * The part of an attachment that says which occurrence it is scoped to
 * @description Shared by meeting and past meeting attachments so the scope helpers serve both; an empty or missing `occurrence_id` means every occurrence.
 */
export interface OccurrenceScopedAttachment {
  /** Occurrence the attachment is scoped to (unix start time) */
  occurrence_id?: string;
}

/**
 * Scope changes that were saved, keyed by attachment uid
 * @description The value is the occurrence the attachment is now scoped to, or '' for all occurrences. Reads come from the
 * query service, which indexes asynchronously, so a read right after a save can still return the old scope.
 */
export type AttachmentScopeOverrides = ReadonlyMap<string, string>;

/**
 * Attachments added to and removed from one live meeting in this session, before a read shows them.
 * @description Reads come from the query service, which indexes asynchronously, so a read right after a save can still
 * return the list as it was.
 */
export interface MeetingAttachmentChanges {
  /** Attachments created in this session, newest last */
  added: MeetingAttachment[];
  /** UIDs of attachments deleted in this session */
  deletedUids: ReadonlySet<string>;
}

/** What a save adds to and removes from {@link MeetingAttachmentChanges}; either side may be omitted. */
export interface MeetingAttachmentChangeInput {
  /** Attachments that were created */
  added?: MeetingAttachment[];
  /** UIDs of attachments that were deleted */
  deletedUids?: string[];
}

/** {@link MeetingAttachmentChanges} keyed by meeting id */
export type MeetingAttachmentChangesByMeeting = ReadonlyMap<string, MeetingAttachmentChanges>;

/**
 * Outcome of one staged upload in the materials drawer
 * @description Keyed by the pending attachment's id; `result` is null when the upload failed.
 */
export interface MeetingAttachmentUploadResult {
  /** Id of the pending attachment that was uploaded */
  id: string;
  /** The created attachment, or null when the upload failed */
  result: PresignAttachmentResponse | null;
}
