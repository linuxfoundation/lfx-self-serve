// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  DOCS_EXTERNAL_LINK_REL,
  DOCS_EXTERNAL_LINK_TARGET,
  DOCS_HEADING_ID_PATTERN,
  DOCS_HTML_ALLOWED_ATTRIBUTES,
  DOCS_HTML_ALLOWED_IMG_SCHEMES,
  DOCS_HTML_ALLOWED_SCHEMES,
  DOCS_HTML_ALLOWED_TAGS,
} from '@lfx-one/shared/constants';

/**
 * Render-time check of a docs article body against the same allowlist the
 * build-time sanitizer (`scripts/lib/sanitize.mjs`) applies. Returns `true`
 * only when every node already conforms to what the build emits, so the
 * caller can trust the string (keeping heading ids for `#fragment` links).
 * Anything else returns `false` and the caller falls back to Angular's
 * built-in sanitizer.
 *
 * This only validates; it never rewrites the HTML, so the string that is
 * trusted is exactly the string that was checked.
 *
 * The body is parsed into a document created with
 * `implementation.createHTMLDocument()`. That document has no browsing
 * context, so parsing it runs no scripts and loads no images. `ownerDocument`
 * is the injected `DOCUMENT`, which is the server's DOM under SSR.
 */
export function isAllowlistedDocsBodyHtml(html: string, ownerDocument: Document): boolean {
  const inertDocument = ownerDocument.implementation.createHTMLDocument('');
  // Parse in a <div> context, the same context as the [innerHTML] host element.
  const container = inertDocument.createElement('div');
  container.innerHTML = html;
  return Array.from(container.childNodes).every(isAllowlistedNode);
}

function isAllowlistedNode(node: Node): boolean {
  if (node.nodeType === node.TEXT_NODE) {
    return true;
  }
  // Comments, processing instructions and anything else the build never emits.
  if (node.nodeType !== node.ELEMENT_NODE) {
    return false;
  }
  const element = node as Element;
  return isAllowlistedElement(element) && Array.from(element.childNodes).every(isAllowlistedNode);
}

function isAllowlistedElement(element: Element): boolean {
  // Rejects SVG/MathML elements even when their local name matches an HTML tag.
  if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
    return false;
  }
  const tag = element.localName;
  if (!DOCS_HTML_ALLOWED_TAGS.includes(tag)) {
    return false;
  }
  const allowedAttributes = DOCS_HTML_ALLOWED_ATTRIBUTES[tag] ?? [];
  const attributesAllowed = Array.from(element.attributes).every((attr) => allowedAttributes.includes(attr.name));
  if (!attributesAllowed) {
    return false;
  }

  switch (tag) {
    case 'a':
      return isAllowlistedAnchor(element);
    case 'img':
      return isAllowedUrl(element.getAttribute('src'), DOCS_HTML_ALLOWED_IMG_SCHEMES);
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const id = element.getAttribute('id');
      return id === null || DOCS_HEADING_ID_PATTERN.test(id);
    }
    default:
      return true;
  }
}

/**
 * Enforces the build's link post-processing: internal `/...` links carry no
 * `target`/`rel`, and every other link opens in a new tab with
 * `rel="noopener noreferrer"`. A bare `#fragment` href fails `isAllowedUrl`
 * because the build always resolves it against the article URL.
 */
function isAllowlistedAnchor(anchor: Element): boolean {
  const href = anchor.getAttribute('href');
  if (!isAllowedUrl(href, DOCS_HTML_ALLOWED_SCHEMES)) {
    return false;
  }
  if (href !== null && isInternalPath(href)) {
    return !anchor.hasAttribute('target') && !anchor.hasAttribute('rel');
  }
  return anchor.getAttribute('target') === DOCS_EXTERNAL_LINK_TARGET && anchor.getAttribute('rel') === DOCS_EXTERNAL_LINK_REL;
}

/**
 * Accepts a missing value, an internal path, or a URL whose scheme, compared
 * case-insensitively as browsers and the build's sanitize-html step both do,
 * is in `allowedSchemes`. Rejects any value containing whitespace or control
 * characters, which browsers strip or ignore when reading a URL's scheme.
 * Protocol-relative URLs, relative paths and bare fragments are rejected: the
 * build never emits them for current content, and the docs-wide spec in
 * `docs-body-html.util.spec.ts` fails if it starts to.
 */
function isAllowedUrl(value: string | null, allowedSchemes: readonly string[]): boolean {
  if (value === null) {
    return true;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000- \u007f-\u009f]/.test(value)) {
    return false;
  }
  if (isInternalPath(value)) {
    return true;
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)?.[1]?.toLowerCase();
  return scheme !== undefined && allowedSchemes.includes(scheme);
}

/** A same-origin absolute path: `/...`, but not protocol-relative `//host` or `/\host`. */
function isInternalPath(value: string): boolean {
  return value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\');
}
