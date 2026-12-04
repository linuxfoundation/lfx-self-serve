// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** What a server-generated meeting export holds. */
export type MeetingExportDocumentKind = 'transcript' | 'summary';

/** Formats the BFF generates; TXT and MD are built in the browser. */
export type MeetingExportServerFormat = 'docx' | 'pdf';

/** One block of an exported document body. */
export interface MeetingExportBlock {
  type: 'heading' | 'bullet' | 'paragraph';
  /** Plain text, inline markdown markers removed. */
  text: string;
}

/** Content of an exported transcript or summary, independent of the file format. */
export interface MeetingExportDocument {
  /** `{title} — Transcript` or `{title} — AI Summary`. */
  title: string;
  /** The dialog subtitle line; empty when the caller sent none. */
  meta: string;
  blocks: MeetingExportBlock[];
}

/** A downloaded export file and the name the server gave it. */
export interface MeetingExportFile {
  blob: Blob;
  fileName: string;
}
