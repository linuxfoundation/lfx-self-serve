// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { decodeHTML } from 'entities';

import { NEWSLETTER_BODY_IMAGE_LIMIT, NEWSLETTER_IMAGE_LINK_EXTENSIONS } from '../constants/campaign.constants';
import type { AudienceContentImage, HubSpotBodyImageRequest, NewsletterBodyImageChoice, NewsletterBodyImagesStagingConfig } from '../interfaces';
import { driveFileId, normalizeDriveShareLink } from './drive-link.utils';
import { escapeHtml, extractHttpLinks } from './html-utils';

/**
 * The visible text of an image slot line: `[Image N]` or `[Image N: caption]`, as campaign-service
 * reads it (`imageSlotMarker` in `internal/platform/hubspot/content_images.go`). The slot number
 * is group 1 and the caption, when there is one, group 2.
 */
export const IMAGE_SLOT_LINE_PATTERN = /^\[\s*image\s+(\d{1,3})\s*(?::([^\]]*))?\]$/i;

/** A caption longer than this is cut: the line is a placeholder for the operator, not the alt text. */
const IMAGE_SLOT_CAPTION_LIMIT = 80;

/** The HTML of image slot N's line, with the previous image's alt text as its caption when it had one. */
export function imageSlotLine(slot: number, caption: string = ''): string {
  // A `]` would end the marker early and a tag could not be a caption, so each is dropped rather
  // than escaped; the rest is escaped like any text written into the body.
  const text = stripTags(caption, ' ')
    .replace(/[\][<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, IMAGE_SLOT_CAPTION_LIMIT)
    .trim();
  return `<p>[Image ${slot}${text === '' ? '' : `: ${escapeHtml(text)}`}]</p>`;
}

/**
 * The slot numbers of the image slot lines in a body, in the order they appear: each top-level
 * paragraph whose visible text is an `IMAGE_SLOT_LINE_PATTERN` match, exactly as campaign-service
 * reads them (`splitAtImageSlots` in `internal/platform/hubspot/content_images.go`). Tags inside
 * the paragraph (an `<em>` the sanitizer kept, say) do not hide the line; a slot line nested in
 * another element is not one, because campaign-service does not read it as one.
 */
export function imageSlotLinesIn(body: string): number[] {
  return scanBody(body)
    .paragraphs.filter((paragraph) => paragraph.topLevel && paragraph.slot !== null)
    .map((paragraph) => paragraph.slot as number);
}

/**
 * The copy with an image slot line for each of the previous issue's content images, so the staged
 * draft keeps those images where the previous issue had them (campaign-service places slot N's
 * image at the `[Image N]` line).
 *
 * Slot N is image N in reading order, and its line goes before the top-level `<h2>` section at the
 * matching share of the copy: an image that sat after 60% of the previous issue's text goes before
 * the section 60% of the way through this issue's sections (rounded; past the last one it goes at
 * the end). Every line is written at the top level of the copy, never inside another element:
 * campaign-service reads only top-level slot lines, and once a body has any slot line it leaves out
 * each previous image whose line it cannot see, so a nested line would lose that image.
 *
 * A top-level slot line already in the body is left where it is, so a regenerated or edited body is
 * not given a second line for the same slot. A slot line nested in another element (the copy
 * wrapped in a `<div>`, say) is removed, since it would reach the email as literal text, and the
 * slot gets a top-level line instead; one inside a top-level paragraph is left alone, because
 * campaign-service reads that paragraph's whole text, so removing it would empty the very line
 * that counted. More images than `NEWSLETTER_BODY_IMAGE_LIMIT` are left out,
 * as campaign-service would refuse them.
 */
export function withImageSlotLines(body: string, images: readonly AudienceContentImage[]): string {
  if (images.length === 0) return body;
  const scan = scanBody(body);
  const present = new Set(scan.paragraphs.filter((paragraph) => paragraph.topLevel && paragraph.slot !== null).map((paragraph) => paragraph.slot));
  const edits: { start: number; end: number; slot: number; html: string }[] = [];
  // The outermost removable paragraphs only: a removable paragraph's removable children go with it.
  let removedUntil = -1;
  for (const paragraph of [...scan.paragraphs].sort((a, b) => a.start - b.start)) {
    if (!paragraph.removable || paragraph.start < removedUntil) continue;
    edits.push({ start: paragraph.start, end: paragraph.end, slot: 0, html: '' });
    removedUntil = paragraph.end;
  }
  images.slice(0, NEWSLETTER_BODY_IMAGE_LIMIT).forEach((image, index) => {
    const slot = index + 1;
    if (present.has(slot)) return;
    const position = Number.isFinite(image.position) ? Math.min(Math.max(image.position, 0), 1) : 1;
    const at = Math.round(position * scan.sections.length);
    const offset = at < scan.sections.length ? scan.sections[at] : scan.end;
    edits.push({ start: offset, end: offset, slot, html: imageSlotLine(slot, image.alt ?? '') });
  });
  if (edits.length === 0) return body;
  // Removals and insertions never overlap: a removed paragraph is nested, so it lies strictly
  // inside an element, and every insertion point is at the top level. Nor does a removal change
  // which top-level lines there are: nothing inside a top-level paragraph is removed, and a
  // removed paragraph ends at its own `</p>`, so the nesting around it is unchanged.
  edits.sort((a, b) => a.start - b.start || a.slot - b.slot);
  let out = '';
  let cursor = 0;
  for (const edit of edits) {
    out += body.slice(cursor, edit.start) + edit.html;
    cursor = edit.end;
  }
  return out + body.slice(cursor);
}

/**
 * How many image slots a newsletter issue has: one for each of the previous issue's content images
 * and one for each image link in the notes past them, capped at `NEWSLETTER_BODY_IMAGE_LIMIT`.
 * The images control draws this many and the page stages choices for this many, so the two agree.
 */
export function newsletterImageSlotCount(previousImages: number, noteLinks: number): number {
  return Math.min(Math.max(previousImages, noteLinks, 0), NEWSLETTER_BODY_IMAGE_LIMIT);
}

/**
 * The image links in an issue's notes, in the order written: an address whose path ends in one of
 * `NEWSLETTER_IMAGE_LINK_EXTENSIONS` (the formats campaign-service can re-host), or a Google Drive
 * file link, each in the form campaign-service can download
 * (a Drive share link becomes its download form). The Nth is offered to image slot N.
 */
export function noteImageLinks(sourceText: unknown): string[] {
  const links: string[] = [];
  for (const link of extractHttpLinks(sourceText)) {
    if (driveFileId(link) !== '') {
      links.push(normalizeDriveShareLink(link));
      continue;
    }
    try {
      if (hasImageExtension(new URL(link).pathname)) links.push(link);
    } catch {
      // Not an address: extractHttpLinks is lenient about what it cuts out of prose.
    }
  }
  return links;
}

/**
 * The `hubspotConfig.bodyImages` a newsletter issue's image-slot choices stage with, slot N at
 * index N-1.
 *
 * A `keep` choice, and one that is not `ready`, is an empty entry: campaign-service then leaves
 * the previous issue's image in the slot. An upload names the stored asset, a link or a notes
 * link the image URL, and either carries the link and alt text only when set, so an empty one
 * keeps the previous issue's rather than blanking it. When every slot keeps, nothing is sent at
 * all: the draft keeps the previous issue's images without being told to. The choices'
 * `previewUrl` / `previewName` are the preview's, never staged.
 */
export function newsletterBodyImagesStagingConfig(choices: readonly NewsletterBodyImageChoice[]): NewsletterBodyImagesStagingConfig {
  const entries: HubSpotBodyImageRequest[] = [];
  for (const choice of [...choices].sort((a, b) => a.slot - b.slot).slice(0, NEWSLETTER_BODY_IMAGE_LIMIT)) {
    while (entries.length < choice.slot - 1) entries.push({});
    if (choice.mode === 'keep' || !choice.ready) {
      entries.push({});
      continue;
    }
    const image: HubSpotBodyImageRequest = choice.mode === 'upload' ? { assetId: choice.assetId } : { imageUrl: choice.imageUrl };
    entries.push({
      ...image,
      ...(choice.link !== '' ? { link: choice.link } : {}),
      ...(choice.alt !== '' ? { alt: choice.alt } : {}),
    });
  }
  const kept = entries.slice(0, NEWSLETTER_BODY_IMAGE_LIMIT);
  return kept.some((entry) => Object.keys(entry).length > 0) ? { bodyImages: kept } : {};
}

/*
 * The parsing below reads the body the way campaign-service does, with the tokenizer of
 * golang.org/x/net/html as `splitAtImageSlots` uses it, so the client never writes a slot line the
 * service cannot see nor misses one it can. Character references are decoded with `entities`, which
 * follows the same HTML5 table as the service's `html.UnescapeString`, the legacy references
 * written without a `;` included. The body and the notes are model and operator text, so
 * every scan walks its input once with a cursor that only moves forward: no regular expression runs
 * over unbounded input (CodeQL, #7068), and no offset is taken from a transformed copy of the input
 * (lower-casing `İ` lengthens a string, so offsets read from a lower-cased copy point into the wrong
 * place in the original).
 */

/** Elements with no end tag: they open no level of nesting (`voidElements` in campaign-service). */
const VOID_ELEMENTS: ReadonlySet<string> = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/** Elements whose content is raw text up to their own end tag, as the HTML tokenizer reads them. */
const RAW_TEXT_ELEMENTS: ReadonlySet<string> = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript']);

/** A paragraph of the body: where it is, whether it sits at the top level, and its slot number when it is a slot line. */
interface ScannedParagraph {
  start: number;
  end: number;
  topLevel: boolean;
  /** For a top-level paragraph, the slot of its line as campaign-service reads it; null for every other. */
  slot: number | null;
  /**
   * A nested slot line to lift out of the copy: a paragraph outside every top-level paragraph,
   * ended by its own `</p>`, whose text, less that of its own removable paragraphs, is a slot line.
   */
  removable: boolean;
}

/** What one read of a body says about it. */
interface BodyScan {
  /** Every paragraph that was closed, in the order it opened. */
  paragraphs: ScannedParagraph[];
  /** The offset of each top-level `<h2>` start tag, in order: where a section begins. */
  sections: number[];
  /**
   * The last offset at the top level of the body: its length, unless it ends inside an element
   * left open, an unterminated tag or comment, in which case the offset before that construct.
   * A slot line written here is read at the top level.
   */
  end: number;
}

/** An open paragraph while the body is read. */
interface OpenParagraph {
  start: number;
  depth: number;
  firstText: number;
  /** Whether it sits inside a top-level paragraph, whose text campaign-service reads as a whole. */
  insideTopLevel: boolean;
  /** The text pieces of each paragraph closed directly inside it, as [first, end) indexes into the pieces. */
  childPieces: [number, number][];
  /** Whether every paragraph closed directly inside it is removable. */
  childrenRemovable: boolean;
}

/** Reads `html` once, as campaign-service's tokenizer would: see `BodyScan`. */
function scanBody(html: string): BodyScan {
  const len = html.length;
  const paragraphs: ScannedParagraph[] = [];
  const sections: number[] = [];
  const open: OpenParagraph[] = [];
  // Every text piece read inside a paragraph, so a paragraph's text is the pieces since it opened.
  const texts: string[] = [];
  let depth = 0;
  let boundary = 0;
  let rawUntil = '';
  let i = 0;

  const addText = (from: number, to: number): void => {
    if (to <= from || open.length === 0) return;
    texts.push(decodeHTML(html.slice(from, to)));
  };
  const closeParagraphs = (end: number, closedByParagraphTag: boolean): void => {
    while (open.length > 0 && open[open.length - 1].depth >= depth) {
      const paragraph = open.pop() as OpenParagraph;
      if (paragraph.depth === 0) {
        // Read as campaign-service reads it: the whole of its text, nested paragraphs included.
        paragraphs.push({ start: paragraph.start, end, topLevel: true, slot: slotOfText(texts, paragraph.firstText, texts.length, []), removable: false });
        continue;
      }
      if (paragraph.insideTopLevel) {
        // Part of a top-level paragraph's text, so never lifted out: see `withImageSlotLines`.
        paragraphs.push({ start: paragraph.start, end, topLevel: false, slot: null, removable: false });
        continue;
      }
      // Its own text, without that of its removable paragraphs, which are lifted out with it.
      // Read only when every paragraph inside it is removable: one that is not stays, so its text
      // stays too and this paragraph is no slot line. Each text piece is read once here, by the
      // innermost paragraph that reads it, and once more by its top-level paragraph if any, so
      // the read stays linear however deep the nesting.
      const ownSlot = paragraph.childrenRemovable ? slotOfText(texts, paragraph.firstText, texts.length, paragraph.childPieces) : null;
      const removable = ownSlot !== null && closedByParagraphTag;
      paragraphs.push({ start: paragraph.start, end, topLevel: false, slot: null, removable });
      const parent = open[open.length - 1];
      if (parent !== undefined) {
        parent.childPieces.push([paragraph.firstText, texts.length]);
        parent.childrenRemovable = parent.childrenRemovable && removable;
      }
    }
  };

  while (i < len) {
    if (depth === 0) boundary = i;
    if (rawUntil !== '') {
      const close = rawTextEnd(html, i, rawUntil);
      rawUntil = '';
      if (close === -1) {
        addText(i, len);
        break;
      }
      addText(i, close);
      i = close;
      continue;
    }
    if (html.charCodeAt(i) !== 0x3c /* < */) {
      const next = html.indexOf('<', i);
      const to = next === -1 ? len : next;
      addText(i, to);
      i = to;
      if (depth === 0) boundary = i;
      continue;
    }
    const next = html.charCodeAt(i + 1);
    if (isAsciiLetter(next)) {
      const nameEnd = tagNameEnd(html, i + 1);
      const tagEnd = tagAttributesEnd(html, nameEnd);
      if (tagEnd === -1) break;
      const name = asciiLower(html.slice(i + 1, nameEnd));
      const selfClosing = tagEnd - 2 > i && html.charCodeAt(tagEnd - 2) === 0x2f; /* / */
      if (!selfClosing) {
        if (name === 'p') {
          const insideTopLevel = open.length > 0 && open[0].depth === 0;
          open.push({ start: i, depth, firstText: texts.length, insideTopLevel, childPieces: [], childrenRemovable: true });
        }
        if (name === 'h2' && depth === 0) sections.push(i);
        if (!VOID_ELEMENTS.has(name)) depth++;
        if (RAW_TEXT_ELEMENTS.has(name)) rawUntil = name;
      }
      i = tagEnd;
    } else if (next === 0x2f /* / */) {
      const after = html.charCodeAt(i + 2);
      if (isAsciiLetter(after)) {
        const nameEnd = tagNameEnd(html, i + 2);
        const tagEnd = tagAttributesEnd(html, nameEnd);
        if (tagEnd === -1) break;
        const closesParagraph = asciiLower(html.slice(i + 2, nameEnd)) === 'p';
        if (depth > 0) depth--;
        i = tagEnd;
        closeParagraphs(i, closesParagraph);
      } else if (after === 0x3e /* > */) {
        i += 3;
      } else if (i + 2 >= len) {
        addText(i, len);
        i = len;
      } else {
        const close = html.indexOf('>', i + 2);
        if (close === -1) break;
        i = close + 1;
      }
    } else if (next === 0x21 /* ! */ || next === 0x3f /* ? */) {
      const close = next === 0x21 && html.startsWith('<!--', i) ? commentEnd(html, i) : bogusCommentEnd(html, i);
      if (close === -1) break;
      i = close;
    } else {
      // A `<` that opens nothing is text.
      const following = html.indexOf('<', i + 1);
      const to = following === -1 ? len : following;
      addText(i, to);
      i = to;
    }
    if (depth === 0) boundary = i;
  }
  return { paragraphs, sections, end: boundary };
}

/**
 * The slot number of the text pieces `[first, end)`, less the `skip` ranges (ascending and apart),
 * as a slot line reads; null when they are not a slot line.
 */
function slotOfText(texts: readonly string[], first: number, end: number, skip: readonly [number, number][]): number | null {
  const pieces: string[] = [];
  let at = first;
  for (const [from, to] of skip) {
    for (; at < from; at++) pieces.push(texts[at]);
    at = Math.max(at, to);
  }
  for (; at < end; at++) pieces.push(texts[at]);
  // Whitespace collapsed as campaign-service's `visibleText` collapses it (`strings.Fields`).
  const visible = pieces.join(' ').split(/\s+/).filter(Boolean).join(' ');
  const line = IMAGE_SLOT_LINE_PATTERN.exec(visible);
  return line ? Number(line[1]) : null;
}

/** The offset just after a tag name that starts at `from`: the name runs to whitespace, `/` or `>`. */
function tagNameEnd(html: string, from: number): number {
  let at = from;
  while (at < html.length) {
    const code = html.charCodeAt(at);
    if (isTagSpace(code) || code === 0x2f || code === 0x3e) break;
    at++;
  }
  return at;
}

/**
 * The offset just after the `>` that ends a tag whose attributes start at `from`, or -1 when the
 * input ends first. A `>` inside a quoted attribute value does not end the tag, and an unclosed
 * quote runs to the end of the input, as the HTML tokenizer reads them.
 */
function tagAttributesEnd(html: string, from: number): number {
  const len = html.length;
  let at = from;
  while (at < len) {
    const code = html.charCodeAt(at);
    if (code === 0x3e /* > */) return at + 1;
    if (isTagSpace(code) || code === 0x2f /* / */) {
      at++;
      continue;
    }
    // An attribute name: its first character is taken whatever it is, then up to a separator.
    at++;
    while (at < len) {
      const c = html.charCodeAt(at);
      if (isTagSpace(c) || c === 0x2f || c === 0x3e || c === 0x3d /* = */) break;
      at++;
    }
    let value = at;
    while (value < len && isTagSpace(html.charCodeAt(value))) value++;
    if (value >= len || html.charCodeAt(value) !== 0x3d /* = */) continue;
    value++;
    while (value < len && isTagSpace(html.charCodeAt(value))) value++;
    if (value >= len) return -1;
    const quote = html.charCodeAt(value);
    if (quote === 0x22 /* " */ || quote === 0x27 /* ' */) {
      const close = html.indexOf(String.fromCharCode(quote), value + 1);
      if (close === -1) return -1;
      at = close + 1;
    } else {
      while (value < len && !isTagSpace(html.charCodeAt(value)) && html.charCodeAt(value) !== 0x3e) value++;
      at = value;
    }
  }
  return -1;
}

/**
 * The offset just after a `<!-- ... -->` comment starting at `from`, or -1 when it is not closed.
 * It ends at the first `-->` or `--!>`, and `<!-->` and `<!--->` end where they stand, as the HTML
 * tokenizer reads comments. Only the comment's own text is searched.
 */
function commentEnd(html: string, from: number): number {
  if (html.startsWith('<!-->', from)) return from + 5;
  if (html.startsWith('<!--->', from)) return from + 6;
  for (let dashes = html.indexOf('--', from + 4); dashes !== -1; dashes = html.indexOf('--', dashes + 1)) {
    if (html.charCodeAt(dashes + 2) === 0x3e /* > */) return dashes + 3;
    if (html.startsWith('!>', dashes + 2)) return dashes + 4;
  }
  return -1;
}

/** The offset just after the `>` of a `<!...>`, `<?...>` or `</...>` construct starting at `from`, or -1 when it is not closed. */
function bogusCommentEnd(html: string, from: number): number {
  const close = html.indexOf('>', from + 2);
  return close === -1 ? -1 : close + 1;
}

/** The offset of the end tag that closes raw-text element `name`, searching from `from`, or -1 when there is none. */
function rawTextEnd(html: string, from: number, name: string): number {
  for (let at = html.indexOf('</', from); at !== -1; at = html.indexOf('</', at + 2)) {
    const after = at + 2 + name.length;
    if (after >= html.length) return -1;
    const code = html.charCodeAt(after);
    if ((isTagSpace(code) || code === 0x2f || code === 0x3e) && asciiLower(html.slice(at + 2, after)) === name) return at;
  }
  return -1;
}

/** `name` with ASCII capitals lowered and every other character as it is, so a tag name keeps its length. */
function asciiLower(name: string): string {
  let out = '';
  for (let at = 0; at < name.length; at++) {
    const code = name.charCodeAt(at);
    out += code >= 0x41 && code <= 0x5a ? String.fromCharCode(code + 0x20) : name.charAt(at);
  }
  return out;
}

function isAsciiLetter(code: number): boolean {
  return (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a);
}

/** Whitespace as the HTML tokenizer separates tag parts by it: space, tab, line feed, form feed and carriage return. */
function isTagSpace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d;
}

/** Whether a link's path ends in one of `NEWSLETTER_IMAGE_LINK_EXTENSIONS`, in any letter case. */
function hasImageExtension(pathname: string): boolean {
  const dot = pathname.lastIndexOf('.');
  if (dot === -1 || pathname.indexOf('/', dot) !== -1) return false;
  return NEWSLETTER_IMAGE_LINK_EXTENSIONS.includes(asciiLower(pathname.slice(dot + 1)));
}

/** `text` with every complete `<...>` tag replaced by `replacement`; an unclosed `<` is left as it is. */
function stripTags(text: string, replacement: string): string {
  let out = '';
  let cursor = 0;
  while (cursor < text.length) {
    const open = text.indexOf('<', cursor);
    if (open === -1) break;
    const close = text.indexOf('>', open + 1);
    if (close === -1) break;
    out += text.slice(cursor, open) + replacement;
    cursor = close + 1;
  }
  return out + text.slice(cursor);
}
