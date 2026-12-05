// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  LINKEDIN_FILE_EXTENSIONS,
  LINKEDIN_FILE_TYPES_LABEL,
  LINKEDIN_HTML_BLOCK_TAGS,
  LINKEDIN_HTML_NON_TEXT_TAGS,
  LINKEDIN_HTML_OPTION_END_TAGS,
  LINKEDIN_LINK_CONTENT_TYPES,
  LINKEDIN_SOURCE_MAX_BYTES,
  LINKEDIN_SOURCE_TIMEOUT_MS,
} from '@lfx-one/shared/constants';
import { LinkedinForm } from '@lfx-one/shared/interfaces';
import { Request } from 'express';
import { Tokenizer } from 'htmlparser2';

import { logger } from './logger.service';

import { ServiceValidationError } from '../errors';
import { fetchSafeUrl } from '../helpers/url-validation';

/** Bounded UTF-8 ingestion. Reuses the DNS-pinned, private-address-refusing HTTPS fetcher. */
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
      const text = result.contentType === 'text/html' || result.contentType === 'application/xhtml+xml' ? this.htmlToText(result.html) : result.html;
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
        content_text: this.checkedText(name.toLowerCase().endsWith('.html') ? this.htmlToText(decoded) : decoded),
      };
    }
    if (source === 'text') return { content_source: source, content_text: this.checkedText(answers['content_text']) };
    return this.invalid('Choose pasted text, a link or a file.');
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
   * unmatched end tags make it quadratic in the page. Flags stand in for the implied closes that change
   * the text: an unclosed cell before the next cell, row or table, and an unclosed `option` before the
   * next option or the end of its list. Other unclosed elements can only change how many line breaks
   * separate two blocks.
   */
  private htmlToText(html: string): string {
    const parts: string[] = [];
    let tag = '';
    // A non-text element being skipped, and how many of that name are open inside it.
    let skipping: string | null = null;
    let skipDepth = 0;
    let cellOpen = false;
    const endCell = (): void => {
      if (cellOpen) {
        parts.push('\t');
        cellOpen = false;
      }
    };
    const open = (name: string): void => {
      if (skipping === 'option') {
        // Options do not nest: the next one starts while the last is still skipped, and a group ends it.
        if (name === 'optgroup') skipping = null;
      } else if (skipping !== null) {
        skipDepth += name === skipping ? 1 : 0;
      } else if (LINKEDIN_HTML_NON_TEXT_TAGS.has(name)) {
        skipping = name;
        skipDepth = 1;
      } else if (name === 'td' || name === 'th') {
        endCell();
        cellOpen = true;
      } else if (LINKEDIN_HTML_BLOCK_TAGS.has(name)) {
        if (name === 'tr' || name === 'table') endCell();
        parts.push('\n');
      }
    };
    const close = (name: string): void => {
      if (skipping === 'option') {
        if (LINKEDIN_HTML_OPTION_END_TAGS.has(name)) skipping = null;
      } else if (skipping !== null) {
        if (name === skipping && --skipDepth === 0) skipping = null;
      } else if (name === 'td' || name === 'th') {
        cellOpen = false;
        parts.push('\t');
      } else if (LINKEDIN_HTML_BLOCK_TAGS.has(name)) {
        if (name === 'tr' || name === 'table') endCell();
        parts.push('\n');
      }
    };
    const tokenizer = new Tokenizer(
      { xmlMode: false, decodeEntities: true },
      {
        onopentagname: (start, end) => {
          tag = html.slice(start, end).toLowerCase();
        },
        onopentagend: () => open(tag),
        onselfclosingtag: () => open(tag),
        onclosetag: (start, end) => close(html.slice(start, end).toLowerCase()),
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
    tokenizer.write(html);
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
