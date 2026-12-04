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
 * `**`, `__` and backticks are removed from the text.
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
  return value
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MEETING_EXPORT_META_MAX_LENGTH);
}

export function isMeetingExportServerFormat(value: unknown): value is MeetingExportServerFormat {
  return MEETING_EXPORT_SERVER_FORMATS.includes(value as MeetingExportServerFormat);
}

function pushBlock(blocks: MeetingExportBlock[], type: MeetingExportBlock['type'], text: string): void {
  const plain = text.replaceAll('**', '').replaceAll('__', '').replaceAll('`', '').trim();
  if (plain) blocks.push({ type, text: plain });
}
