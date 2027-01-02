// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { brandKitPortraitContrast, escapeHtml, stripResourceLoadingHtml } from '@lfx-one/shared/utils';
import { parseDocument } from 'htmlparser2';

/** An editor uses these allow-listed parts only. The original markup is never attached to the app DOM. */
export class EmailPart {
  public readonly children: EmailPart[] = [];
  public colspan?: string;
  public rowspan?: string;
  public style = '';
  public text = '';
  public start = -1;
  public end = -1;
  public prefix = '';
  public suffix = '';

  public constructor(public readonly tag: string) {}

  /** Preserve indentation and inline spaces outside the edited words, even with entities and duplicate text. */
  public locate(source: string, start: number, end: number): void {
    const raw = source.slice(start, end);
    let left = 0;
    let right = 0;
    while (left < raw.length && /[ \t\r\n]/.test(raw[left])) left++;
    while (right < raw.length - left && /[ \t\r\n]/.test(raw[raw.length - 1 - right])) right++;
    this.start = start + left;
    this.end = end - right;
    this.prefix = left ? ' ' : '';
    this.suffix = right ? ' ' : '';
    this.text = this.text.slice(left, this.text.length - right);
  }
}

/** Splice only the original text ranges. A literal "<" typed in an edit can never create markup. */
export function editedEmail(source: string, changes: ReadonlyMap<EmailPart, string>): string {
  const pieces: string[] = [];
  let cursor = 0;
  for (const [part, value] of [...changes].sort(([a], [b]) => a.start - b.start)) {
    if (part.start < cursor || part.end <= part.start || part.end > source.length) throw new Error('Invalid email text range');
    pieces.push(source.slice(cursor, part.start), escapeHtml(value));
    cursor = part.end;
  }
  return pieces.join('') + source.slice(cursor);
}

/** Parse without a browser DOM. No original tag, attribute or CSS declaration goes straight to the frame. */
export function emailPreview(source: string, onePager = false) {
  if (source.length > 200_000) return null;
  const document = parseDocument(source, { withStartIndices: true, withEndIndices: true });
  const parts: EmailPart[] = [];
  let nodes = 0;
  let hasCopy = false;

  function render(children: typeof document.children, target: EmailPart[], ink: string, paper: string, depth: number): string {
    if (depth > 48) throw new Error('Email nesting limit');
    return children
      .map((node) => {
        if (++nodes > 5000) throw new Error('Email size limit');
        if (node.type === 'text') {
          const part = new EmailPart('text');
          part.text = node.data;
          if (node.data.trim() && node.startIndex !== null && node.endIndex !== null) {
            part.locate(source, node.startIndex, node.endIndex + 1);
            hasCopy = true;
          }
          target.push(part);
          return escapeHtml(node.data);
        }
        if (node.type !== 'tag') return '';
        const { name, attribs } = node;
        if (name === 'img') {
          const alt = new EmailPart('text');
          alt.text = attribs['alt'] ?? '';
          target.push(alt);
          return escapeHtml(alt.text);
        }
        if (['head', 'title', 'iframe', 'object', 'svg', 'math', 'form', 'textarea', 'template', 'noscript'].includes(name)) return '';
        if (!/^(body|div|p|span|a|h[1-6]|b|strong|em|i|u|s|blockquote|ol|ul|li|table|thead|tbody|tr|td|th|br|hr)$/.test(name)) {
          return render(node.children, target, ink, paper, depth + 1);
        }
        let tag = name;
        if (name === 'body') tag = 'div';
        if (name === 'a') tag = 'span';
        const styles = new Map<string, string>();
        for (const declaration of (attribs['style'] ?? '').split(';')) {
          const colon = declaration.indexOf(':');
          if (colon > 0) styles.set(declaration.slice(0, colon).trim().toLowerCase(), declaration.slice(colon + 1).trim());
        }
        const background = hex(styles.get('background-color') ?? styles.get('background') ?? attribs['bgcolor']);
        const surface = background ?? paper;
        let color = hex(styles.get('color')) ?? ink;
        if (brandKitPortraitContrast(color, surface) < 4.5) {
          color = brandKitPortraitContrast('#ffffff', surface) >= 4.5 ? '#ffffff' : '#000000';
        }
        const css = ['color:' + color];
        if (background) css.push('background-color:' + background);
        const align = styles.get('text-align') ?? attribs['align'] ?? '';
        if (/^(left|right|center|justify)$/i.test(align)) css.push('text-align:' + align);
        for (const [key, value] of styles) {
          if (
            /^(padding|margin)(-top|-bottom|-left|-right)?$|^border-radius$/.test(key) &&
            /^(?:0|[0-9]{1,2}px|auto)(?:\s+(?:0|[0-9]{1,2}px|auto)){0,3}$/.test(value)
          )
            css.push(key + ':' + value);
          if (key === 'font-size' && /^(1[4-9]|[23]\d|40)px$/.test(value)) css.push(key + ':' + value);
          // An arbitrary font name could select a downloadable @font-face in the editor's host.
          if (key === 'font-family' && value.length <= 100) {
            const fonts = value
              .split(',')
              .map((font) => font.trim().replace(/^(['"])(.*)\1$/, '$2'))
              .filter((font) => /^(Arial|Helvetica|Georgia|Tahoma|Verdana|Times New Roman|Courier New|Trebuchet MS|sans-serif|serif|monospace)$/i.test(font));
            if (fonts.length) css.push('font-family:' + fonts.join(','));
          }
          if (key === 'font-weight' && /^(bold|normal|[4-9]00)$/.test(value)) css.push(key + ':' + value);
          if (key === 'max-width' && /^[3-7]\d\dpx$/.test(value)) css.push(key + ':' + value);
        }
        const width = styles.get('width') ?? attribs['width'] ?? '';
        if (tag === 'table' && /^[3-7]\d\d(px)?$/.test(width) && !styles.has('max-width')) css.push('max-width:' + parseInt(width, 10) + 'px');
        const part = new EmailPart(tag);
        target.push(part);
        let spans = '';
        if (tag === 'td' || tag === 'th') {
          if (/^([1-9]\d?|100)%$/.test(width)) css.push('width:' + width);
          for (const key of ['colspan', 'rowspan'] as const) {
            if (/^([1-9]|1[0-2])$/.test(attribs[key])) {
              part[key] = attribs[key];
              spans += ' ' + key + '="' + attribs[key] + '"';
            }
          }
        }
        part.style = css.join(';');
        const open = '<' + tag + spans + ' style="' + escapeHtml(part.style) + '">';
        if (tag === 'br' || tag === 'hr') return open;
        return open + render(node.children, part.children, color, surface, depth + 1) + '</' + tag + '>';
      })
      .join('');
  }

  // Reapply the shared email policy with no approved link destinations. Never use the original HTML as a fallback.
  let rendered: string;
  try {
    rendered = render(document.children, parts, '#222222', '#ffffff', 0);
  } catch {
    return null;
  }
  const body = stripResourceLoadingHtml(rendered, []);
  if (!hasCopy || !body) return null;
  const html = `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<style>
body{margin:0;background:white;color:black;font:16px/1.55 Arial,sans-serif;overflow-wrap:anywhere}
body>div,body>table{max-width:680px;margin:auto}
*{box-sizing:border-box}table{width:100%;table-layout:fixed;border-spacing:0;margin-inline:auto}
td,th{padding:0}h1,h2,h3{line-height:1.3}span[style*="padding"]{display:inline-block;max-width:100%}
@media(max-width:480px){table,div{padding-inline:0!important;margin-inline:auto!important}td[style*="padding"],th[style*="padding"]{padding-inline:16px!important}h1{font-size:22px!important}}
${onePager ? '@media(max-width:480px){div[style*="padding"]{padding-inline:14px!important}}@media print{*{print-color-adjust:exact}h1,h2,h3{break-after:avoid}p,li{break-inside:avoid}}' : ''}
</style></head><body>${body}</body></html>`;
  return { html, parts };
}

function hex(value?: string): string | null {
  if (!value) return null;
  if (/^white$/i.test(value)) return '#ffffff';
  if (/^black$/i.test(value)) return '#000000';
  if (/^#[\da-f]{3}$/i.test(value)) return value.replace(/[\da-f]/gi, '$&$&');
  return /^#[\da-f]{6}$/i.test(value) ? value : null;
}
