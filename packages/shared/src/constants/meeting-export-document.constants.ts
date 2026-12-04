// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingExportServerFormat } from '../interfaces';

/** Formats the BFF export endpoints accept. */
export const MEETING_EXPORT_SERVER_FORMATS: readonly MeetingExportServerFormat[] = ['pdf', 'docx'];

/** Longest meta line the export endpoints print. */
export const MEETING_EXPORT_META_MAX_LENGTH = 300;

/** Response content type per server-generated format. */
export const MEETING_EXPORT_CONTENT_TYPES: Record<MeetingExportServerFormat, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/** PDF layout in points: US Letter margins, font sizes and the bullet text indent. */
export const MEETING_EXPORT_PDF_LAYOUT = { margin: 56, titleSize: 15, bodySize: 10, bulletIndent: 12 } as const;

/** Meta line colour in the PDF and DOCX files (Tailwind gray-500). */
export const MEETING_EXPORT_META_COLOR = '#6b7280';

/** How long a server-generated download may take before its button shows a spinner, in ms. */
export const MEETING_EXPORT_BUSY_DELAY_MS = 300;
