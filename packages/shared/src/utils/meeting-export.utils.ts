// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MEETING_EXPORT_FILENAME_MAX_BYTES } from '../constants';
import type { MeetingExportKind, TranscriptCue } from '../interfaces';
import { slugifyEventName } from './event.utils';
import { formatTranscriptCueLine } from './meeting-export-document.utils';

const utf8 = new TextEncoder();

const EXPORT_TITLE_SUFFIX: Record<MeetingExportKind, string> = { transcript: 'Transcript', summary: 'AI Summary' };

/** Title line of an exported file, e.g. "TSC weekly sync — Transcript". */
export function getMeetingExportTitle(meetingTitle: string, kind: MeetingExportKind): string {
  return `${meetingTitle.trim() || 'Meeting'} — ${EXPORT_TITLE_SUFFIX[kind]}`;
}

/**
 * File name of an exported transcript or summary: `{YYYY-MM-DD}_{title-slug}_{kind}.{ext}`, e.g. `2026-09-25_tsc-weekly-sync_transcript.txt`.
 * @description The date is left out when unknown; the slug keeps accented and non-Latin letters.
 * @param timeZone - IANA zone to date the occurrence in; the runtime's local zone when omitted or empty, UTC when invalid
 */
export function getMeetingExportFilename(
  startTime: string | null | undefined,
  meetingTitle: string,
  kind: MeetingExportKind,
  extension: string,
  timeZone?: string | null
): string {
  // new Date(null) is the epoch, so a missing start time skips the date instead of reading as 1970.
  const start = startTime ? new Date(startTime) : undefined;
  const date = !start || Number.isNaN(start.getTime()) ? '' : `${formatDateKey(start, timeZone)}_`;
  const suffix = `_${kind}.${extension}`;
  const budget = MEETING_EXPORT_FILENAME_MAX_BYTES - utf8.encode(date).length - utf8.encode(suffix).length;
  const slug = truncateByNfdBytes(slugifyEventName(meetingTitle), budget).replace(/-+$/, '');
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

/** Keeps whole code points of `text` while its NFD form fits `maxBytes` UTF-8 bytes. */
function truncateByNfdBytes(text: string, maxBytes: number): string {
  let bytes = 0;
  let result = '';
  for (const char of text) {
    bytes += utf8.encode(char.normalize('NFD')).length;
    if (bytes > maxBytes) break;
    result += char;
  }
  return result;
}

/** `YYYY-MM-DD` of `date` in `timeZone` (local when omitted or empty); an invalid zone falls back to UTC. */
function formatDateKey(date: Date, timeZone: string | null | undefined): string {
  const format = (zone: string | undefined): string =>
    new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  try {
    return format(timeZone || undefined);
  } catch {
    return format('UTC');
  }
}
