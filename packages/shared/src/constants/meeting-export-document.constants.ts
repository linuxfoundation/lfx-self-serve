// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingExportServerFormat } from '../interfaces';
import { lfxColors } from './colors.constants';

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

/** Meta line colour in the PDF and DOCX files. */
export const MEETING_EXPORT_META_COLOR = lfxColors.gray[500];

/** Common filesystem name limit in UTF-8 bytes, counted after the NFD normalization `sanitizeFilename()` applies. */
export const MEETING_EXPORT_FILENAME_MAX_BYTES = 255;

/** Exports one user may download per minute, per pod. */
export const MEETING_EXPORT_RATE_LIMIT_MAX = 10;

/** How long a server-generated download may take before its button shows a spinner, in ms. */
export const MEETING_EXPORT_BUSY_DELAY_MS = 300;
