// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ɵDominoAdapter as DominoAdapter } from '@angular/platform-server';
import { describe, expect, it } from 'vitest';

import { docsManifest } from '../generated/docs-manifest';
import { isAllowlistedDocsBodyHtml } from './docs-body-html.util';

function check(html: string): boolean {
  return isAllowlistedDocsBodyHtml(html, document);
}

describe('isAllowlistedDocsBodyHtml', () => {
  it('accepts every article and article variant in the generated docs manifest', () => {
    // A failure here means the build emits markup the render-time check
    // rejects, so that article would render without heading ids and its
    // #fragment links would stop working.
    const rejected = Object.values(docsManifest.articles)
      .flatMap((article) => [
        { id: article.sourcePath, bodyHtml: article.bodyHtml },
        ...(article.variants ?? []).map((variant) => ({ id: `${article.sourcePath} (${variant.flag})`, bodyHtml: variant.bodyHtml })),
      ])
      .filter((body) => !check(body.bodyHtml))
      .map((body) => body.id);

    expect(rejected).toEqual([]);
  });

  it('accepts the prose, table and code shapes the docs build emits', () => {
    expect(check('')).toBe(true);
    expect(check('<p>Text with <strong>bold</strong>, <em>em</em> and <code>code</code>.</p>')).toBe(true);
    expect(check('<ul><li>One</li></ul><ol><li>Two</li></ol><blockquote><p>Quote</p></blockquote>')).toBe(true);
    expect(check('<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>B</td></tr></tbody></table>')).toBe(true);
    expect(check('<pre><code class="language-bash">yarn</code></pre><hr><p>a<br>b</p>')).toBe(true);
    expect(check('<figure><img src="/images/docs/a.png" alt="A"><figcaption>A</figcaption></figure>')).toBe(true);
    expect(check('<img src="https://example.org/a.png" alt="A" width="10" height="10" title="A">')).toBe(true);
  });

  it('accepts slug-shaped heading ids and headings without an id', () => {
    expect(check('<h2 id="getting-started">Getting started</h2><h3 id="step-2">Step 2</h3><h4>Plain</h4>')).toBe(true);
  });

  it('rejects heading ids outside the slug shape', () => {
    expect(check('<h2 id="Getting Started">x</h2>')).toBe(false);
    expect(check('<h2 id="UPPER_case">x</h2>')).toBe(false);
    expect(check('<h2 id="">x</h2>')).toBe(false);
  });

  it('accepts internal links without target or rel', () => {
    expect(check('<a href="/docs/meetings">x</a>')).toBe(true);
    expect(check('<a href="/docs/topic/article#section" title="t">x</a>')).toBe(true);
  });

  it('rejects internal links that carry target or rel', () => {
    expect(check('<a href="/docs/meetings" target="_blank">x</a>')).toBe(false);
    expect(check('<a href="/docs/meetings" rel="noopener noreferrer">x</a>')).toBe(false);
  });

  it('accepts external links only with the build-added target and rel', () => {
    expect(check('<a href="https://example.org" target="_blank" rel="noopener noreferrer">x</a>')).toBe(true);
    expect(check('<a href="mailto:someone@example.org" target="_blank" rel="noopener noreferrer">x</a>')).toBe(true);
    expect(check('<a href="tel:+15555550100" target="_blank" rel="noopener noreferrer">x</a>')).toBe(true);
    expect(check('<a href="https://example.org">x</a>')).toBe(false);
    expect(check('<a href="https://example.org" target="_blank" rel="noopener">x</a>')).toBe(false);
    expect(check('<a href="https://example.org" target="_self" rel="noopener noreferrer">x</a>')).toBe(false);
  });

  it('compares URL schemes case-insensitively, as the build sanitizer does', () => {
    expect(check('<a href="HTTPS://example.org" target="_blank" rel="noopener noreferrer">x</a>')).toBe(true);
    expect(check('<a href="Mailto:someone@example.org" target="_blank" rel="noopener noreferrer">x</a>')).toBe(true);
    expect(check('<img src="HTTP://example.org/a.png" alt="A">')).toBe(true);
    expect(check('<img src="DATA:image/png;base64,AAAA" alt="x">')).toBe(false);
  });

  it('rejects hrefs the build never emits', () => {
    const external = 'target="_blank" rel="noopener noreferrer"';
    expect(check(`<a href="#section" ${external}>x</a>`)).toBe(false);
    expect(check(`<a href="//example.org" ${external}>x</a>`)).toBe(false);
    expect(check(`<a href="/\\example.org" ${external}>x</a>`)).toBe(false);
    expect(check(`<a href="relative/path" ${external}>x</a>`)).toBe(false);
    expect(check(`<a href="javascript:void(0)" ${external}>x</a>`)).toBe(false);
    expect(check(`<a href="JAVASCRIPT:void(0)" ${external}>x</a>`)).toBe(false);
    expect(check(`<a href="data:text/plain,x" ${external}>x</a>`)).toBe(false);
    expect(check(`<a href=" https://example.org" ${external}>x</a>`)).toBe(false);
    expect(check(`<a href="java&#9;script:void(0)" ${external}>x</a>`)).toBe(false);
  });

  it('rejects image sources outside http(s) and internal paths', () => {
    expect(check('<img src="data:image/png;base64,AAAA" alt="x">')).toBe(false);
    expect(check('<img src="mailto:someone@example.org" alt="x">')).toBe(false);
    expect(check('<img src="//example.org/a.png" alt="x">')).toBe(false);
  });

  it('rejects elements outside the allowlist', () => {
    expect(check('<script>void 0</script>')).toBe(false);
    expect(check('<p>ok</p><iframe src="https://example.org"></iframe>')).toBe(false);
    expect(check('<div>x</div>')).toBe(false);
    expect(check('<style>p{}</style>')).toBe(false);
    expect(check('<form><input></form>')).toBe(false);
  });

  it('rejects raw-text and template elements whose content parses differently elsewhere', () => {
    expect(check('<noscript><p>x</p></noscript>')).toBe(false);
    expect(check('<template><p>x</p></template>')).toBe(false);
    expect(check('<textarea><p>x</p></textarea>')).toBe(false);
  });

  it('rejects attributes outside the per-element allowlist', () => {
    expect(check('<p onclick="void 0">x</p>')).toBe(false);
    expect(check('<img src="/images/docs/a.png" alt="x" onerror="void 0">')).toBe(false);
    expect(check('<p style="color:red">x</p>')).toBe(false);
    expect(check('<p class="x">x</p>')).toBe(false);
    expect(check('<a href="/docs" id="x">x</a>')).toBe(false);
    expect(check('<span data-x="1">x</span>')).toBe(false);
  });

  it('rejects nested markup outside the allowlist', () => {
    expect(check('<ul><li><p>ok <em><span onclick="void 0">x</span></em></p></li></ul>')).toBe(false);
  });

  it('rejects non-HTML namespaces and comments', () => {
    expect(check('<svg><a href="/docs">x</a></svg>')).toBe(false);
    expect(check('<math><mi>x</mi></math>')).toBe(false);
    expect(check('<p>ok</p><!-- note -->')).toBe(false);
  });
});

/**
 * Under SSR the component passes the server's DOCUMENT (Angular's domino
 * fork), not a browser document. These cases pin that the check walks domino
 * nodes the same way, so an allowlisted body passes and nothing else does.
 */
describe('isAllowlistedDocsBodyHtml with the server DOM', () => {
  const serverDocument = new DominoAdapter().createHtmlDocument();
  const checkOnServer = (html: string): boolean => isAllowlistedDocsBodyHtml(html, serverDocument);

  it('accepts an allowlisted body', () => {
    expect(checkOnServer('<h2 id="getting-started">Hi</h2><p><a href="/docs/x">x</a></p>')).toBe(true);
    expect(checkOnServer('<a href="https://example.org" target="_blank" rel="noopener noreferrer">x</a>')).toBe(true);
  });

  it('rejects markup outside the allowlist, including nested under allowed elements', () => {
    expect(checkOnServer('<p onclick="void 0">x</p>')).toBe(false);
    expect(checkOnServer('<script>void 0</script>')).toBe(false);
    expect(checkOnServer('<ul><li><p><em><span onclick="void 0">x</span></em></p></li></ul>')).toBe(false);
    expect(checkOnServer('<p><strong><div>x</div></strong></p>')).toBe(false);
    expect(checkOnServer('<a href="javascript:void(0)" target="_blank" rel="noopener noreferrer">x</a>')).toBe(false);
    expect(checkOnServer('<h2 id="Not A Slug">x</h2>')).toBe(false);
    expect(checkOnServer('<p>ok</p><!-- note -->')).toBe(false);
    expect(checkOnServer('<svg><a href="/docs">x</a></svg>')).toBe(false);
  });
});
