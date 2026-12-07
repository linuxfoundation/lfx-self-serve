// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MEETING_EXPORT_META_MAX_LENGTH, MEETING_EXPORT_SERVER_FORMATS } from '../constants';
import type { MeetingExportBlock, MeetingExportServerFormat, TranscriptCue } from '../interfaces';

/** `[HH:MM:SS] Speaker: text`, or `[HH:MM:SS] text` when the cue names no speaker. */
export function formatTranscriptCueLine(cue: TranscriptCue): string {
  return cue.speaker ? `[${cue.timestamp}] ${cue.speaker}: ${cue.text}` : `[${cue.timestamp}] ${cue.text}`;
}

/**
 * Summary markdown as export blocks: `#` headings, `-`/`*` bullets, every other non-blank line a paragraph.
 * Emphasis and code markers are removed only where they wrap text, so `__dirname` and `2**10` stay as written.
 */
export function summaryMarkdownToBlocks(markdown: string): MeetingExportBlock[] {
  const blocks: MeetingExportBlock[] = [];
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Match only the marker and slice the rest, so no pattern backtracks over long whitespace runs.
    const heading = /^#{1,6}\s/.exec(line);
    const bullet = /^[-*]\s/.exec(line);
    if (heading) {
      pushBlock(blocks, 'heading', line.slice(heading[0].length));
    } else if (bullet) {
      pushBlock(blocks, 'bullet', line.slice(bullet[0].length));
    } else {
      pushBlock(blocks, 'paragraph', line);
    }
  }
  return blocks;
}

/** The meta query value as printable text: control characters dropped, whitespace collapsed, length capped. */
export function sanitizeMeetingExportMeta(value: string | null | undefined): string {
  if (!value) return '';
  const cleaned = value
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Cap by code point so an emoji at the limit is never split into a lone surrogate.
  return Array.from(cleaned).slice(0, MEETING_EXPORT_META_MAX_LENGTH).join('');
}

export function isMeetingExportServerFormat(value: unknown): value is MeetingExportServerFormat {
  return MEETING_EXPORT_SERVER_FORMATS.includes(value as MeetingExportServerFormat);
}

function pushBlock(blocks: MeetingExportBlock[], type: MeetingExportBlock['type'], text: string): void {
  // Code spans become placeholders, so emphasis markers inside them stay as written.
  const spans: string[] = [];
  const masked = maskCodeSpans(text, spans);
  const stripped = EMPHASIS_MARKERS.reduce(stripMarkerPairs, masked);
  const plain = stripped.replace(CODE_SPAN_PLACEHOLDER, (char) => spans[char.charCodeAt(0) - CODE_SPAN_BASE] ?? char).trim();
  if (plain) blocks.push({ type, text: plain });
}

// Longer markers first, so `***` and `**` are not read as single stars.
const EMPHASIS_MARKERS = ['***', '___', '**', '__', '*', '_'] as const;
const WORD_CHAR = /[\p{L}\p{N}_]/u;
// Private-use characters stand in for code spans while emphasis is stripped.
const CODE_SPAN_BASE = 0xe000;
const CODE_SPAN_PLACEHOLDER = /[\uE000-\uF8FF]/g;

/** Replaces each backtick pair with a placeholder and keeps its contents in `spans`; a lone backtick stays as text. */
function maskCodeSpans(text: string, spans: string[]): string {
  let result = '';
  let from = 0;
  let open = text.indexOf('`');
  while (open !== -1 && spans.length < 0xf8ff - CODE_SPAN_BASE) {
    const close = text.indexOf('`', open + 1);
    if (close === -1) break;
    result += text.slice(from, open) + String.fromCharCode(CODE_SPAN_BASE + spans.length);
    spans.push(text.slice(open + 1, close));
    from = close + 1;
    open = text.indexOf('`', from);
  }
  return result + text.slice(from);
}

/**
 * Removes `marker` pairs that wrap text; one forward pass, no regex backtracking.
 * @description Like CommonMark, `_` and `__` only open and close at word boundaries, so `snake_case` stays as written.
 */
function stripMarkerPairs(text: string, marker: string): string {
  const underscore = marker[0] === '_';
  const isWord = (char: string | undefined): boolean => char !== undefined && WORD_CHAR.test(char);
  const isSpace = (char: string | undefined): boolean => char === undefined || /\s/.test(char);
  // A marker touching another of its characters is part of a longer run, e.g. the stars in `2**10`.
  const isRun = (at: number): boolean => text[at - 1] === marker[0] || text[at + marker.length] === marker[0];
  let result = '';
  let from = 0;
  let open = text.indexOf(marker);
  while (open !== -1) {
    const opens = !isRun(open) && !(underscore && isWord(text[open - 1])) && !isSpace(text[open + marker.length]);
    if (!opens) {
      open = text.indexOf(marker, open + 1);
      continue;
    }
    let close = text.indexOf(marker, open + marker.length);
    while (close !== -1 && (isRun(close) || isSpace(text[close - 1]) || (underscore && isWord(text[close + marker.length])))) {
      close = text.indexOf(marker, close + 1);
    }
    // A close never depends on its opener, so with none ahead no later opener can match either.
    if (close === -1) break;
    result += text.slice(from, open) + text.slice(open + marker.length, close);
    from = close + marker.length;
    open = text.indexOf(marker, from);
  }
  return result + text.slice(from);
}
