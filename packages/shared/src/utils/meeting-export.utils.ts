// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingExportKind, TranscriptCue } from '../interfaces';
import { slugifyEventName } from './event.utils';
import { formatTranscriptCueLine } from './meeting-export-document.utils';

/** `sanitizeFilename()` length limit, counted after the NFD normalization it applies. */
const MAX_EXPORT_FILENAME_LENGTH = 255;

const EXPORT_TITLE_SUFFIX: Record<MeetingExportKind, string> = { transcript: 'Transcript', summary: 'AI Summary' };

/** Title line of an exported file, e.g. "TSC weekly sync — Transcript". */
export function getMeetingExportTitle(meetingTitle: string, kind: MeetingExportKind): string {
  return `${meetingTitle.trim() || 'Meeting'} — ${EXPORT_TITLE_SUFFIX[kind]}`;
}

/**
 * File name of an exported transcript or summary: `{YYYY-MM-DD}_{title-slug}_{kind}.{ext}`, e.g. `2026-09-25_tsc-weekly-sync_transcript.txt`.
 * @description The date is the occurrence's local date and is left out when unknown; the slug keeps accented and non-Latin letters.
 */
export function getMeetingExportFilename(startTime: string, meetingTitle: string, kind: MeetingExportKind, extension: string): string {
  const start = new Date(startTime);
  const date = Number.isNaN(start.getTime())
    ? ''
    : `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}_`;
  const suffix = `_${kind}.${extension}`;
  const slug = truncateByNfdLength(slugifyEventName(meetingTitle), MAX_EXPORT_FILENAME_LENGTH - date.length - suffix.length).replace(/-+$/, '');
  return `${date}${slug || 'meeting'}${suffix}`;
}

/** Plain-text transcript: the title in capitals, the meta line, a blank line, then `[HH:MM:SS] Speaker: text` per cue. */
export function buildMeetingTranscriptText(meetingTitle: string, meta: string, cues: readonly TranscriptCue[]): string {
  const header = [getMeetingExportTitle(meetingTitle, 'transcript').toUpperCase(), ...(meta ? [meta] : []), ''];
  const lines = cues.map(formatTranscriptCueLine);
  return `${[...header, ...lines].join('\n')}\n`;
}

/** Markdown summary: `# {title}`, the meta line in italics, then the saved summary markdown unchanged. */
export function buildMeetingSummaryMarkdown(meetingTitle: string, meta: string, markdown: string): string {
  const header = [`# ${getMeetingExportTitle(meetingTitle, 'summary')}`, ...(meta ? [`_${meta}_`] : [])];
  const body = [...header, markdown].join('\n\n');
  return body.endsWith('\n') ? body : `${body}\n`;
}

/** Keeps whole code points of `text` while its NFD form fits `maxLength` UTF-16 units. */
function truncateByNfdLength(text: string, maxLength: number): string {
  let length = 0;
  let result = '';
  for (const char of text) {
    length += char.normalize('NFD').length;
    if (length > maxLength) break;
    result += char;
  }
  return result;
}
