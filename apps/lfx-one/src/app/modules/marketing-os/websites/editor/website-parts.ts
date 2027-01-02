// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { WEBSITE_EDITOR_SEARCH_LABELS } from '@lfx-one/shared/constants/marketing-os-websites-editor.constants';
import type {
  WebsiteBlock,
  WebsiteField,
  WebsiteInline,
  WebsitePage,
  WebsitePart,
  WebsiteValue,
} from '@lfx-one/shared/interfaces/marketing-os-websites-editor.interface';

/** Preserve document order and opaque part IDs, including nested lists, columns and image captions. */
export function pageParts(view: WebsitePage): WebsitePart[] {
  const rows: WebsitePart[] = [];
  function outside(id: string, label: string, kind: WebsitePart['kind'], text: string): void {
    rows.push({ id, label, kind, editable: view.parts.includes(id), value: { type: 'plain', text } });
  }
  outside('title', view.item.type === 'post' ? 'Post title' : 'Page title', 'title', view.title);
  if (view.summary || view.parts.includes('summary')) outside('summary', 'Summary', 'summary', view.summary);
  function visit(block: WebsiteBlock): void {
    const add = (value: WebsiteValue, kind: WebsitePart['kind'] = block.type, id = block.parts[0], label = block.label) => {
      rows.push({ id: id ?? block.id, kind, label, editable: !!id && kind !== 'locked', value });
    };
    switch (block.type) {
      case 'heading':
      case 'list-item':
      case 'paragraph':
        add({ type: 'rich', text: block.text });
        break;
      case 'button':
        add({ type: 'button', label: block.text, href: block.href });
        break;
      case 'picture':
        add(block.picture);
        if (block.caption) add({ type: 'rich', text: block.caption }, 'caption', block.parts[1], block.label + ' caption');
        break;
      case 'locked':
        add({ type: 'plain', text: block.text });
        break;
    }
    if ('children' in block) block.children?.forEach(visit);
  }
  if (view.sections?.length) outside('layout', 'Section order', 'layout', view.sections.join('\n'));
  view.blocks.forEach(visit);
  for (const key of Object.keys(WEBSITE_EDITOR_SEARCH_LABELS) as (keyof WebsitePage['search'])[]) {
    const text = view.search[key];
    if (text !== undefined) outside('search:' + key, WEBSITE_EDITOR_SEARCH_LABELS[key], 'search', text);
  }
  return rows;
}

function inlineWords(pieces: WebsiteInline[]): string {
  return pieces
    .map((piece) => {
      if (piece.type === 'text') return piece.text;
      if (piece.type === 'break') return '\n';
      const words = inlineWords(piece.children);
      return piece.type === 'link' ? words + ' (' + piece.href + ')' : words;
    })
    .join('');
}

/** Never inject a site's markup or navigate to a destination supplied in an edit. */
export function wording(value: WebsiteValue): string {
  switch (value.type) {
    case 'plain':
      return value.text;
    case 'rich':
      return inlineWords(value.text);
    case 'button':
      return inlineWords(value.label) + '\n' + value.href;
    case 'picture':
      return value.name.startsWith('WordPress image ') ? value.name : value.name + '\nAlt text: ' + (value.alt || '(empty)');
  }
}

/** Edit individual text runs without flattening formatting, moving a link or dropping a fixed shortcode. */
export function fieldsOf(part: WebsitePart, value: WebsiteValue): WebsiteField[] {
  if (part.kind === 'layout' || (part.kind === 'picture' && part.id.startsWith('sc.'))) return [];
  const fields: WebsiteField[] = [];
  function field(key: string, label: string, text: string, limit = 20000, singleLine = false): void {
    fields.push({ key, label, value: text, limit, singleLine });
  }
  function walk(pieces: WebsiteInline[], path: string, label: string): void {
    if (!pieces.length) field(path + '0', label, '');
    pieces.forEach((piece, i) => {
      const key = path + i;
      if (piece.type === 'break' || (piece.type === 'kept' && piece.fixed)) return;
      if (piece.type === 'text') return field(key, label, piece.text);
      const labels = { italic: 'Italic text', bold: 'Bold text', link: 'Link text', kept: label };
      walk(piece.children, key + '.', labels[piece.type]);
      if (piece.type === 'link') field(key + '@', 'Link address', piece.href, 2048, true);
    });
  }
  switch (value.type) {
    case 'plain':
      if (part.kind === 'title') field('text', part.label, value.text, 300, true);
      else if (part.kind === 'search') field('text', part.label, value.text, 600, true);
      else field('text', part.label, value.text);
      break;
    case 'rich':
      walk(value.text, '', part.label);
      break;
    case 'button':
      walk(value.label, '', 'Button label');
      field('href', 'Button address', value.href, 2048, true);
      break;
    case 'picture':
      field('alt', 'Alt text', value.alt, 500);
      break;
  }
  return fields;
}

export function replaceField(value: WebsiteValue, key: string, next: string): WebsiteValue {
  function walk(pieces: WebsiteInline[], path = ''): WebsiteInline[] {
    if (!pieces.length && key === path + '0') return [{ type: 'text', text: next }];
    return pieces.map((piece, i) => {
      const at = path + i;
      if (piece.type === 'text') return at === key ? { ...piece, text: next } : piece;
      if (piece.type === 'break' || (piece.type === 'kept' && piece.fixed)) return piece;
      if (piece.type === 'link' && key === at + '@') return { ...piece, href: next };
      return { ...piece, children: walk(piece.children, at + '.') };
    });
  }
  switch (value.type) {
    case 'plain':
      return { ...value, text: next };
    case 'rich':
      return { ...value, text: walk(value.text) };
    case 'button':
      return key === 'href' ? { ...value, href: next } : { ...value, label: walk(value.label) };
    case 'picture':
      return { ...value, alt: next };
  }
}
