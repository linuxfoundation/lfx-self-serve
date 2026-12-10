// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NEWSLETTER_BODY_IMAGE_LIMIT } from '../constants/campaign.constants';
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

/** A link whose path ends like this is an image the notes name for a slot. */
const IMAGE_LINK_PATH_PATTERN = /\.(?:png|jpe?g|gif|webp)$/i;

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
 * paragraph whose text is an `IMAGE_SLOT_LINE_PATTERN` match. Tags inside the paragraph (an
 * `<em>` the sanitizer kept, say) do not hide the line.
 */
export function imageSlotLinesIn(body: string): number[] {
  const slots: number[] = [];
  for (const inner of paragraphContents(body)) {
    // Tags out, then any stray angle bracket: the text is only matched against the slot line,
    // never written anywhere, and a slot line has none.
    const text = stripTags(inner, '')
      .replace(/[<>]/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim();
    const line = IMAGE_SLOT_LINE_PATTERN.exec(text);
    if (line) slots.push(Number(line[1]));
  }
  return slots;
}

/**
 * The copy with an image slot line for each of the previous issue's content images, so the staged
 * draft keeps those images where the previous issue had them (campaign-service places slot N's
 * image at the `[Image N]` line).
 *
 * Slot N is image N in reading order, and its line goes before the section at the matching share
 * of the copy: an image that sat after 60% of the previous issue's text goes before the section
 * 60% of the way through this issue's `<h2>` sections (rounded; past the last one it goes at the
 * end). A slot line already in the body is left where it is, so a regenerated or edited body is
 * not given a second line for the same slot, and more images than `NEWSLETTER_BODY_IMAGE_LIMIT`
 * are left out, as campaign-service would refuse them.
 */
export function withImageSlotLines(body: string, images: readonly AudienceContentImage[]): string {
  if (images.length === 0) return body;
  const present = new Set(imageSlotLinesIn(body));
  const sections = openingTagOffsets(body, 'h2');
  const insertions: { offset: number; slot: number; html: string }[] = [];
  images.slice(0, NEWSLETTER_BODY_IMAGE_LIMIT).forEach((image, index) => {
    const slot = index + 1;
    if (present.has(slot)) return;
    const position = Number.isFinite(image.position) ? Math.min(Math.max(image.position, 0), 1) : 1;
    const at = Math.round(position * sections.length);
    const offset = at < sections.length ? sections[at] : body.length;
    insertions.push({ offset, slot, html: imageSlotLine(slot, image.alt ?? '') });
  });
  if (insertions.length === 0) return body;
  insertions.sort((a, b) => a.offset - b.offset || a.slot - b.slot);
  let out = '';
  let cursor = 0;
  for (const insertion of insertions) {
    out += body.slice(cursor, insertion.offset) + insertion.html;
    cursor = insertion.offset;
  }
  return out + body.slice(cursor);
}

/**
 * The image links in an issue's notes, in the order written: an address whose path ends in an
 * image extension, or a Google Drive file link, each in the form campaign-service can download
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
      if (IMAGE_LINK_PATH_PATTERN.test(new URL(link).pathname)) links.push(link);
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
 * The scanners below replace regular expressions that CodeQL rightly flags as polynomial on
 * hostile input (`<[^>]*>` over a run of `<`, `<p(?:\s[^>]*)?>[\s\S]*?</p>` over a run of `<p\t`).
 * The body and the notes are model and operator text, so each one walks its input once, using
 * `indexOf` from a cursor that only moves forward.
 */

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

/** Whether `name` opens a tag at `at` in `lower` (already lower-cased): `<name>` or `<name` then whitespace. */
function opensTag(lower: string, at: number, name: string): boolean {
  if (!lower.startsWith(`<${name}`, at)) return false;
  const next = lower.charAt(at + name.length + 1);
  return next === '>' || /\s/.test(next);
}

/** The offsets of each `<name>` / `<name ...>` opening tag in `html`, in order; an opening with no `>` after it is not one. */
function openingTagOffsets(html: string, name: string): number[] {
  const lower = html.toLowerCase();
  const lastClose = lower.lastIndexOf('>');
  const offsets: number[] = [];
  for (let at = lower.indexOf(`<${name}`); at !== -1 && at < lastClose; at = lower.indexOf(`<${name}`, at + 1)) {
    if (opensTag(lower, at, name)) offsets.push(at);
  }
  return offsets;
}

/** The contents of each `<p ...>...</p>` in `html`, in order: from the end of the opening tag to the next `</p>`. */
function paragraphContents(html: string): string[] {
  const lower = html.toLowerCase();
  const contents: string[] = [];
  let cursor = 0;
  while (cursor < lower.length) {
    const open = lower.indexOf('<p', cursor);
    if (open === -1) break;
    if (!opensTag(lower, open, 'p')) {
      cursor = open + 2;
      continue;
    }
    const tagEnd = lower.indexOf('>', open + 2);
    if (tagEnd === -1) break;
    const close = lower.indexOf('</p>', tagEnd + 1);
    if (close === -1) break;
    contents.push(html.slice(tagEnd + 1, close));
    cursor = close + 4;
  }
  return contents;
}
