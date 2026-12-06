// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  LINKEDIN_FILE_EXTENSIONS,
  LINKEDIN_FILE_TYPES_LABEL,
  LINKEDIN_HTML_BLOCK_TAGS,
  LINKEDIN_HTML_NON_TEXT_TAGS,
  LINKEDIN_HTML_OPTION_END_TAGS,
  LINKEDIN_HTML_RAW_TEXT_CLOSER_SOLIDUS_RE,
  LINKEDIN_LINK_CONTENT_TYPES,
  LINKEDIN_SOURCE_MAX_BYTES,
  LINKEDIN_SOURCE_TIMEOUT_MS,
} from '@lfx-one/shared/constants';
import { LinkedinForm } from '@lfx-one/shared/interfaces';
import { Request } from 'express';
import { Tokenizer } from 'htmlparser2';

import { logger } from './logger.service';

import { ServiceValidationError } from '../errors';
import { MktgDocumentReadGate } from '../helpers/mktg-document-read-gate.helper';
import { fetchSafeUrl } from '../helpers/url-validation';
import { getEffectiveUsername } from '../utils/auth-helper';

/**
 * Bounded UTF-8 ingestion. Reuses the DNS-pinned, private-address-refusing HTTPS fetcher. HTML is read
 * to text through the Marketing OS document read gate, so these reads share its per-user and
 * per-process limits with the other document readers.
 */
export class LinkedinSourceService {
  public async ingest(
    answers: Record<string, unknown>,
    req?: Request
  ): Promise<Pick<LinkedinForm, 'content_source' | 'content_text' | 'content_url' | 'content_file_name'>> {
    const source = answers['content_source'];
    if (source === 'url') {
      const url = answers['content_url'];
      if (typeof url !== 'string' || url.length > 2048 || /\s/.test(url)) this.invalid('Enter one public HTTPS URL.');
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        this.invalid('Enter one public HTTPS URL.');
      }
      if (parsed.username || parsed.password) this.invalid('URLs must not contain credentials.');
      const result = await fetchSafeUrl(url, AbortSignal.timeout(LINKEDIN_SOURCE_TIMEOUT_MS), {
        maxResponseBytes: LINKEDIN_SOURCE_MAX_BYTES,
        allowedContentTypes: LINKEDIN_LINK_CONTENT_TYPES,
      }).catch((error: unknown) => {
        const code =
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code)
            ? error.code
            : undefined;
        // URL queries, filesystem paths and response text may be personal.
        // Keep the transport failure classification, never its raw message.
        logger.debug(req, 'linkedin_source_fetch', 'Public source fetch failed', {
          source_failure: { name: error instanceof Error ? error.constructor.name : 'UnknownError', code },
        });
        return this.invalid('Could not fetch that public HTTPS page. Paste its text instead.');
      });
      if (!result.ok) {
        logger.debug(req, 'linkedin_source_fetch', 'Public source returned an error status', { status: result.status });
        this.invalid('The page could not be fetched. Paste its text instead.');
      }
      const text = result.contentType === 'text/html' || result.contentType === 'application/xhtml+xml' ? await this.readHtml(result.html, req) : result.html;
      return { content_source: source, content_url: url, content_text: this.checkedText(text) };
    }
    if (source === 'file') {
      const name = answers['content_file_name'];
      const encoded = answers['content_file_base64'];
      if (typeof name !== 'string' || !name.trim() || name.length > 255 || !LINKEDIN_FILE_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(`.${ext}`)))
        this.invalid(`Upload a UTF-8 ${LINKEDIN_FILE_TYPES_LABEL} file.`);
      if (
        typeof encoded !== 'string' ||
        encoded.length > Math.ceil(LINKEDIN_SOURCE_MAX_BYTES / 3) * 4 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)
      )
        this.invalid('The uploaded file is invalid or exceeds 1 MB.');
      const bytes = Buffer.from(encoded, 'base64');
      if (bytes.length > LINKEDIN_SOURCE_MAX_BYTES) this.invalid('The uploaded file exceeds 1 MB.');
      let decoded: string;
      try {
        decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        this.invalid('The file must contain readable UTF-8 text, up to 1 MB.');
      }
      return {
        content_source: source,
        content_file_name: name,
        content_text: this.checkedText(name.toLowerCase().endsWith('.html') ? await this.readHtml(decoded, req) : decoded),
      };
    }
    if (source === 'text') return { content_source: source, content_text: this.checkedText(answers['content_text']) };
    return this.invalid('Choose pasted text, a link or a file.');
  }

  /** Read HTML to text in one of the caller's read-gate slots, one parse at a time across the process. */
  private async readHtml(html: string, req?: Request): Promise<string> {
    const gate = MktgDocumentReadGate.marketing;
    const user = (req && getEffectiveUsername(req)) ?? `ip:${req?.ip ?? 'unknown'}`;
    const text = await gate.withSlot(user, () => gate.parse(() => this.htmlToText(html)));
    if (text === null) {
      logger.debug(req, 'linkedin_source_read', 'Refused an HTML source read as busy: the user has too many waiting', {});
      this.invalid('LFX One is still reading your other sources. Try again in a moment.');
    }
    return text;
  }

  private checkedText(value: unknown): string {
    if (typeof value !== 'string' || !value.trim() || value.includes('\0') || Buffer.byteLength(value, 'utf8') > LINKEDIN_SOURCE_MAX_BYTES)
      this.invalid('Supply readable content, up to 1 MB.');
    return value.trim();
  }

  /**
   * A page's visible text: a line break at each block element's start and end, a tab after each table
   * cell, and nothing from scripts, styles or form controls. Entities are decoded once, so a literal
   * `&amp;lt;` stays `&lt;`.
   *
   * One pass of htmlparser2's tokenizer, not its tree-building `Parser` (which `sanitize-html` uses): the
   * `Parser` searches its open-element stack for every end tag, so deeply nested unclosed elements and
   * unmatched end tags make it quadratic in the page. Flags and a stack of table cells stand in for the
   * implied closes that change the text: an unclosed cell before the next cell, row or table end, each
   * nested table keeping its own; an unclosed `option` before the next option, list end or form
   * control; and a self-closing tag inside `<svg>` or `<math>`. On well-formed pages and ordinary loose
   * markup the text matches the tree-building parse up to the number of line breaks between blocks.
   * Malformed nesting it does not model, such as an unclosed `option` whose container ends first, or a
   * raw-text element inside `<svg>` or `<math>`, can still keep or drop different text.
   */
  private htmlToText(html: string): string {
    const source = html.replace(LINKEDIN_HTML_RAW_TEXT_CLOSER_SOLIDUS_RE, '</$1 ');
    const parts: string[] = [];
    let tag = '';
    // The non-text element whose content is left out. A flag, not a count: script, style, textarea and
    // xmp content is raw text, so nothing opens inside it, and options do not nest.
    let skipping: string | null = null;
    // Whether the current cell of the innermost table is open, and the same for each table around it.
    let cellOpen = false;
    const outerCells: boolean[] = [];
    // Depth inside `<svg>` or `<math>`, where a trailing `/` closes the element it ends.
    let foreignDepth = 0;
    const endCell = (): void => {
      if (cellOpen) {
        parts.push('\t');
        cellOpen = false;
      }
    };
    const open = (name: string): void => {
      if (skipping === 'option' && LINKEDIN_HTML_OPTION_END_TAGS.has(name)) skipping = null;
      if (skipping !== null) return;
      if (LINKEDIN_HTML_NON_TEXT_TAGS.has(name)) {
        skipping = name;
      } else if (name === 'svg' || name === 'math') {
        foreignDepth++;
      } else if (name === 'td' || name === 'th') {
        endCell();
        cellOpen = true;
      } else if (name === 'table') {
        outerCells.push(cellOpen);
        cellOpen = false;
        parts.push('\n');
      } else if (LINKEDIN_HTML_BLOCK_TAGS.has(name)) {
        if (name === 'tr') endCell();
        parts.push('\n');
      }
    };
    const close = (name: string): void => {
      if (skipping !== null) {
        if (skipping === 'option' ? LINKEDIN_HTML_OPTION_END_TAGS.has(name) : name === skipping) skipping = null;
      } else if (name === 'svg' || name === 'math') {
        foreignDepth = Math.max(0, foreignDepth - 1);
      } else if (name === 'td' || name === 'th') {
        endCell();
      } else if (name === 'table') {
        endCell();
        cellOpen = outerCells.pop() ?? false;
        parts.push('\n');
      } else if (LINKEDIN_HTML_BLOCK_TAGS.has(name)) {
        if (name === 'tr') endCell();
        parts.push('\n');
      }
    };
    const tokenizer = new Tokenizer(
      { xmlMode: false, decodeEntities: true },
      {
        onopentagname: (start, end) => {
          tag = source.slice(start, end).toLowerCase();
        },
        onopentagend: () => open(tag),
        // HTML ignores the `/` on a non-void element (`<script/>` still opens a script); SVG and MathML do not.
        onselfclosingtag: () => {
          open(tag);
          if (foreignDepth > 0) close(tag);
        },
        onclosetag: (start, end) => close(source.slice(start, end).toLowerCase()),
        // Text is sliced from the page as written, so the `</script/` rewrite never reaches the output.
        ontext: (start, end) => {
          if (skipping === null) parts.push(html.slice(start, end));
        },
        ontextentity: (codepoint) => {
          if (skipping === null) parts.push(String.fromCodePoint(codepoint));
        },
        onattribdata: () => undefined,
        onattribentity: () => undefined,
        onattribend: () => undefined,
        onattribname: () => undefined,
        oncdata: () => undefined,
        oncomment: () => undefined,
        ondeclaration: () => undefined,
        onend: () => undefined,
        onprocessinginstruction: () => undefined,
      }
    );
    tokenizer.write(source);
    tokenizer.end();
    return parts
      .join('')
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  private invalid(message: string): never {
    throw ServiceValidationError.forField('content', message, { operation: 'linkedin_source' });
  }
}
