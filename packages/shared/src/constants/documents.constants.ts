// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TagSeverity } from '../interfaces/components.interface';
import { DocumentPrimaryAction, MyDocumentSource } from '../interfaces/my-document.interface';
import { DocumentKind, DocumentKindTag, ProjectDocumentType } from '../interfaces/project.interface';

/** Label constant for the documents feature — follows the existing COMMITTEE_LABEL, MAILING_LIST_LABEL pattern. */
export const DOCUMENT_LABEL = { singular: 'Document', plural: 'Documents' };

/** Group and project document types a writer can delete from the Documents tab. */
export const DOCUMENT_DELETE_TYPES: readonly ProjectDocumentType[] = ['file', 'link', 'folder'];

/** Group and project document types a writer can rename or move from the Documents tab. */
export const DOCUMENT_UPDATE_TYPES: readonly ProjectDocumentType[] = ['file', 'link', 'folder'];

/** The folder-picker value for "no folder". A real folder UID is a UUID, so it cannot collide. */
export const DOCUMENT_ROOT_FOLDER_VALUE = '__root__';

/** Label of the folder-picker entry that moves a document out of every folder. */
export const DOCUMENT_ROOT_FOLDER_LABEL = 'Documents (root)';

/** Longest name the committee service accepts when a group file, link or folder is updated; a longer one is refused here with a 400. */
export const COMMITTEE_DOCUMENT_NAME_MAX_LENGTH: Record<ProjectDocumentType, number> = { file: 500, link: 500, folder: 200 };

/** Longest name the project service accepts when a project file, link or folder is updated. */
export const PROJECT_DOCUMENT_NAME_MAX_LENGTH = 255;

/** Tag the indexer puts on a soft-deleted mailing list artifact. The query service has no negative filter, so the tag is how they are counted. */
export const DELETED_ARTIFACT_TAG = 'deleted:true';

/** Prefix of the uid a mailing list document row carries: `groupsio_artifact:<artifact id>`. */
export const MAILING_LIST_ARTIFACT_UID_PREFIX = 'groupsio_artifact:';

/** Message returned when a caller without writer access on a mailing list tries to rename or delete one of its documents. */
export const MAILING_LIST_ARTIFACT_WRITE_DENIED_MESSAGE = 'You do not have permission to manage documents on this mailing list';

/** Longest display name a mailing list artifact accepts when renamed; a longer one is refused with a 400. */
export const MAILING_LIST_ARTIFACT_NAME_MAX_LENGTH = 255;

/** Upstream path segment each group/project document type lives under (`/committees/{id}/folders/{uid}`, `/projects/{id}/documents/{uid}`). */
export const DOCUMENT_UPSTREAM_PATH_SEGMENTS: Record<ProjectDocumentType, string> = {
  folder: 'folders',
  link: 'links',
  file: 'documents',
};

/** Shown instead of deleting a folder that still holds links or files; shared so the UI and the BFF say the same thing. */
export const DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE = 'This folder still has documents in it. Delete or move them before deleting the folder.';

/**
 * Source types that are grouped under the "Meeting" filter option.
 * File attachments, recordings, transcripts, and summaries are all
 * produced by meetings and should match when filtering by 'meeting'.
 */
export const MEETING_GROUP_SOURCES: MyDocumentSource[] = ['file', 'recording', 'transcript', 'summary'];

/** Sources whose name is the meeting's own (e.g. "Recording", the meeting topic), so every occurrence reads the same without its date. */
export const MEETING_DATED_NAME_SOURCES: MyDocumentSource[] = ['recording', 'transcript', 'summary'];

/** Tag configuration for each My Documents source type. */
export const MY_DOCUMENT_SOURCE_TAGS: Record<MyDocumentSource, { value: string; severity: TagSeverity; icon: string; iconClass: string }> = {
  link: { value: 'Link', severity: 'success', icon: 'fa-light fa-link', iconClass: 'text-gray-400' },
  file: { value: 'File', severity: 'info', icon: 'fa-light fa-file', iconClass: 'text-gray-400' },
  committee: { value: 'Group', severity: 'info', icon: 'fa-light fa-users', iconClass: 'text-gray-400' },
  meeting: { value: 'Meeting', severity: 'secondary', icon: 'fa-light fa-calendar', iconClass: 'text-gray-400' },
  recording: { value: 'Meeting', severity: 'secondary', icon: 'fa-light fa-video', iconClass: 'text-gray-400' },
  transcript: { value: 'Meeting', severity: 'secondary', icon: 'fa-light fa-file-lines', iconClass: 'text-gray-400' },
  summary: { value: 'Meeting', severity: 'secondary', icon: 'fa-light fa-list-check', iconClass: 'text-gray-400' },
  mailing_list: { value: 'Mailing List', severity: 'warn', icon: 'fa-light fa-envelope', iconClass: 'text-gray-400' },
  project: { value: 'Project', severity: 'accent', icon: 'fa-light fa-folder', iconClass: 'text-gray-400' },
};

/** Sources that already say what the document is, for rows that don't carry an explicit `documentKind`. */
export const DOCUMENT_KIND_BY_SOURCE: Partial<Record<MyDocumentSource, DocumentKind>> = {
  file: 'file',
  link: 'link',
  recording: 'recording',
  transcript: 'transcript',
  summary: 'summary',
};

/**
 * Label bubble and name-column icon, keyed by what the document is. Folders are not a kind: they keep
 * their own amber folder icon, so a file or link inside a folder shows its own icon, not a folder.
 * The file icon here is the generic fallback; the pipe swaps in a MIME-specific one (PDF, Word, ...).
 */
export const DOCUMENT_KIND_TAGS: Record<DocumentKind, DocumentKindTag> = {
  file: { value: 'File', severity: 'info', icon: 'fa-light fa-file' },
  link: { value: 'Link', severity: 'success', icon: 'fa-light fa-link' },
  recording: { value: 'Recording', severity: 'secondary', icon: 'fa-light fa-video' },
  transcript: { value: 'Transcript', severity: 'secondary', icon: 'fa-light fa-file-lines' },
  summary: { value: 'Summary', severity: 'secondary', icon: 'fa-light fa-list-check' },
};

/** Main row action labels and icons; "open" is keyed by what is opened. */
export const DOCUMENT_PRIMARY_ACTIONS: Record<'folder' | 'link' | 'recording' | 'open' | 'download' | 'preview', Omit<DocumentPrimaryAction, 'disabled'>> = {
  folder: { kind: 'folder', label: 'Open folder', icon: 'fa-light fa-folder-open' },
  link: { kind: 'open', label: 'Open link', icon: 'fa-light fa-arrow-up-right-from-square' },
  recording: { kind: 'open', label: 'Play recording', icon: 'fa-light fa-circle-play' },
  open: { kind: 'open', label: 'Open', icon: 'fa-light fa-arrow-up-right-from-square' },
  download: { kind: 'download', label: 'Download', icon: 'fa-light fa-arrow-down-to-line' },
  preview: { kind: 'preview', label: 'Preview', icon: 'fa-light fa-eye' },
};

/** Name-column icon colour of a group document, keyed by its icon; other icons stay neutral. */
export const GROUP_DOCUMENT_ICON_CLASS: Record<string, string> = {
  'fa-solid fa-folder': 'text-ui-warning-500',
  'fa-light fa-file-pdf': 'text-ui-danger-600',
  'fa-light fa-file-excel': 'text-ui-success-600',
  'fa-light fa-file-word': 'text-ui-accent-600',
  'fa-light fa-file-lines': 'text-ui-accent-600',
  'fa-light fa-file-powerpoint': 'text-ui-warning-600',
  'fa-light fa-image': 'text-ui-warning-600',
  'fa-light fa-link': 'text-ui-accent-600',
  'fa-light fa-video': 'text-ui-accent-600',
  'fa-light fa-list-check': 'text-ui-feature-600',
};

/** Rows per page of the redesigned group Documents table. */
export const GROUP_DOCUMENTS_PAGE_SIZE = 10;
