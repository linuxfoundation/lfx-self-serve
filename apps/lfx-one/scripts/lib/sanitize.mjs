// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import sanitizeHtml from 'sanitize-html';

/**
 * Build-time HTML allowlist for rendered docs articles (research R4).
 *
 * The build pipeline runs marked → cross-link rewriter → THIS sanitizer, then
 * stores the result in the manifest. This is the first of two boundaries: at
 * render time `DocsArticleComponent` re-checks every article body against the
 * same allowlist (`isAllowlistedDocsBodyHtml`) before trusting it via
 * `bypassSecurityTrustHtml`, so allowlisted attributes like heading ids reach
 * the DOM. A body that fails the check is rendered through Angular's built-in
 * sanitizer instead, which keeps the content but drops the heading ids, so
 * `#fragment` deep-links on that article stop working. The render-time check
 * also enforces the link post-processing below, so keep the two in step.
 *
 * The allowlist constants are exported and mirror `DOCS_HTML_*` /
 * `DOCS_HEADING_ID_PATTERN` in `@lfx-one/shared` (an in-file copy for the
 * same Node-ESM reason as `DOCS_TAXONOMY_ORDER` in build-manifest.mjs).
 * `sanitize.spec.mjs` fails if the copies drift. Never feed non-repo-authored
 * content into the manifest without revisiting this allowlist.
 *
 * Anything not in the allowlist is stripped silently. The intent is to
 * accept the prose, lists, tables, blockquotes, and inline code that show up
 * in real help content while rejecting anything script-bearing.
 */
export const ALLOWED_TAGS = [
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'hr',
  'figure',
  'figcaption',
  'a',
  'em',
  'strong',
  'img',
  'br',
  'span',
];

/**
 * Per-element attribute allowlist. Heading anchor ids are emitted by the
 * marked renderer override; their values are restricted to slugify() shape by
 * dropUnsafeHeadingId. span/code may carry a class for future syntax
 * highlighting; the rest of the allowlist ignores arbitrary classes.
 */
export const ALLOWED_ATTRIBUTES = {
  a: ['href', 'title', 'rel', 'target'],
  img: ['src', 'alt', 'title', 'width', 'height'],
  h1: ['id'],
  h2: ['id'],
  h3: ['id'],
  h4: ['id'],
  h5: ['id'],
  h6: ['id'],
  span: ['class'],
  code: ['class'],
};

/** URL schemes allowed in `href`; scheme-less paths are allowed too. */
export const ALLOWED_SCHEMES = ['http', 'https', 'mailto', 'tel'];

/** URL schemes allowed in `<img src>`; scheme-less paths are allowed too. */
export const ALLOWED_IMG_SCHEMES = ['http', 'https'];

/** `rel` / `target` added to every external link. */
export const EXTERNAL_LINK_REL = 'noopener noreferrer';
export const EXTERNAL_LINK_TARGET = '_blank';

/**
 * Heading ids must match the shape `slugify()` emits (marked-config.mjs).
 * marked passes raw-HTML headings in authored markdown through untouched, so
 * without this a hand-written `<h2 id="...">` could carry any value into the
 * DOM — a DOM-clobbering vector (a named element shadows `window.foo` /
 * `document.foo`), since the trusted render path keeps heading ids.
 */
export const SLUG_ID_PATTERN = /^[a-z0-9-]+$/;

/**
 * transformTags handler for h1-h6: drops an `id` that doesn't match
 * SLUG_ID_PATTERN, keeps everything else. Runs before allowedAttributes
 * filtering, so a surviving id still has to be allowlisted for the tag.
 */
function dropUnsafeHeadingId(tagName, attribs) {
  if (attribs.id && !SLUG_ID_PATTERN.test(attribs.id)) {
    const { id: _dropped, ...rest } = attribs;
    return { tagName, attribs: rest };
  }
  return { tagName, attribs };
}

/**
 * Sanitizes a rendered HTML body and post-processes links: bare `#fragment`
 * hrefs (raw-HTML anchors pass marked untouched) are resolved against the
 * article's own URL, and external links get `rel="noopener noreferrer"` and
 * `target="_blank"`. Internal `/docs/...` links are left as same-tab
 * navigation so the runtime click-interceptor (research R16) can convert
 * them to `Router.navigateByUrl()` calls.
 *
 * @param {string} html
 * @param {string} articleUrl  The article's own absolute `/docs/...` URL
 *   (`docsArticleUrl(slug)` in marked-config.mjs) — the base that bare
 *   `#fragment` hrefs resolve against. A surviving `#fragment` would
 *   otherwise resolve against `<base href="/">` at runtime and leave the
 *   docs page on activations the SPA click interceptor never sees
 *   (`auxclick` middle-clicks, context-menu opens, copied links).
 * @returns {string}
 */
export function sanitizeDocsHtml(html, articleUrl) {
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedSchemes: ALLOWED_SCHEMES,
    allowedSchemesByTag: { img: ALLOWED_IMG_SCHEMES },
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    transformTags: {
      h1: dropUnsafeHeadingId,
      h2: dropUnsafeHeadingId,
      h3: dropUnsafeHeadingId,
      h4: dropUnsafeHeadingId,
      h5: dropUnsafeHeadingId,
      h6: dropUnsafeHeadingId,
      a: (tagName, attribs) => {
        const href = attribs.href ?? '';
        // Bare `#fragment` — a same-page anchor from raw-HTML markdown, which
        // marked passes through untouched. Resolve it against the article's
        // own URL so every activation path (including middle-click and
        // context-menu opens, which bypass the runtime click interceptor)
        // lands on the article section instead of `<base href="/">`.
        const resolvedHref = href.startsWith('#') ? `${articleUrl}${href}` : href;
        // Protocol-relative URLs (//host or /\host) are external — don't
        // match them as internal just because they start with '/'.
        const isProtocolRelative = resolvedHref.startsWith('//') || resolvedHref.startsWith('/\\');
        const isInternal = resolvedHref.startsWith('/') && !isProtocolRelative;
        if (isInternal) {
          // Strip target/rel that may have leaked through from authored HTML;
          // keep them for external only. The internal branch implies a
          // non-empty href, so overriding it never synthesizes an attribute.
          const { target: _t, rel: _r, ...rest } = attribs;
          return { tagName, attribs: { ...rest, href: resolvedHref } };
        }
        return {
          tagName,
          attribs: {
            ...attribs,
            target: EXTERNAL_LINK_TARGET,
            rel: EXTERNAL_LINK_REL,
          },
        };
      },
    },
  });
}
