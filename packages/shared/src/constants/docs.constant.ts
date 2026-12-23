// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { DocsVariantFlag } from '../interfaces';
import { MEETINGS_REDESIGN_FLAG } from './feature-flags.constants';

/**
 * Public URL prefix for the documentation portal. Every article URL is
 * composed as `DOCS_ROUTE_PREFIX + '/' + slug` (or just `DOCS_ROUTE_PREFIX`
 * for the synthetic root landing).
 */
export const DOCS_ROUTE_PREFIX = '/docs';

/**
 * Production origin for canonical URL construction in SEO head tags.
 * Used by the docs landing and article components to emit
 * `<link rel="canonical">` and OpenGraph / Twitter-card URLs that point at
 * the production deployment regardless of which preview / staging origin
 * is rendering the page.
 */
export const DOCS_CANONICAL_ORIGIN = 'https://app.lfx.dev';

/**
 * Vertical clearance (px) shared by `DocsArticleComponent`'s `ViewportScroller` offset and the
 * prose-lfx `scroll-margin-top`, so router and native `#fragment` jumps both land the heading
 * below the sticky docs topbar (63px desktop / 105px mobile).
 */
export const DOCS_ANCHOR_SCROLL_OFFSET_PX = 128;

/**
 * Canonical display order for top-level docs topics on the landing page,
 * breadcrumbs, and any taxonomy-driven UI.
 *
 * This constant is the runtime source of truth for the Angular app — the
 * generated manifest's `DocsTopic.displayOrder` is read here at render
 * time. The build pipeline (`apps/lfx-one/scripts/lib/build-manifest.mjs`)
 * keeps a synchronized in-file copy of the same list (and acknowledges
 * the duplication inline) because the build script is a Node-only `.mjs`
 * and the workspace's strict ESM resolver can't pull this TypeScript
 * source without a shared-package rebuild on every `docs:build`. The
 * lists must be updated together; the docs-coverage CI gate
 * (`docs:check-coverage`) catches drift between the markdown source tree
 * and the manifest.
 *
 * Topics not in this list (e.g. a future addition under `docs/user/`
 * whose slug isn't yet recognized) are appended in alphabetical order
 * with display orders starting at `DOCS_TAXONOMY_ORDER.length`, so the
 * build never fails just because a new topic shows up — but the ordering
 * is no longer guaranteed for that topic until the constant is updated.
 */
export const DOCS_TAXONOMY_ORDER: readonly string[] = [
  'dashboards',
  'meetings',
  'events',
  'committees',
  'mailing-lists',
  'votes',
  'surveys',
  'documents',
  'trainings',
  'badges',
  'profile',
  'account',
  'permissions',
  'company',
  'roi',
  'crowdfunding',
  'social-listening',
] as const;

/**
 * Element allowlist for docs article HTML (`DocsArticle.bodyHtml`).
 *
 * Shared by both docs HTML boundaries: the build-time sanitizer
 * (`apps/lfx-one/scripts/lib/sanitize.mjs`, which keeps an in-file copy for
 * the same Node-ESM reason as `DOCS_TAXONOMY_ORDER`) and the render-time
 * check in `DocsArticleComponent`. `sanitize.spec.mjs` asserts the two copies
 * match. The build can still emit shapes the runtime check rejects (for
 * example protocol-relative hrefs), so `docs-body-html.util.spec.ts` runs the
 * runtime check over every generated article and fails CI on any rejection.
 */
export const DOCS_HTML_ALLOWED_TAGS: readonly string[] = [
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
] as const;

/**
 * Per-element attribute allowlist for docs article HTML. Elements missing from
 * this map allow no attributes. Heading `id`s must also match
 * `DOCS_HEADING_ID_PATTERN`. Mirrored in `sanitize.mjs` (see
 * `DOCS_HTML_ALLOWED_TAGS`).
 */
export const DOCS_HTML_ALLOWED_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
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
} as const;

/** URL schemes allowed in docs article `href` values. Scheme-less internal paths (`/docs/...`) are always allowed. */
export const DOCS_HTML_ALLOWED_SCHEMES: readonly string[] = ['http', 'https', 'mailto', 'tel'] as const;

/** URL schemes allowed in docs article `<img src>` values. Scheme-less internal paths are always allowed. */
export const DOCS_HTML_ALLOWED_IMG_SCHEMES: readonly string[] = ['http', 'https'] as const;

/**
 * Shape of a heading `id` in docs article HTML: the output of `slugify()` in
 * `marked-config.mjs`. Ids of any other shape are dropped at build time and
 * rejected at render time. This keeps ids to plain slugs but does not stop
 * DOM clobbering on its own: a slug-shaped id still creates a named property
 * on `window` (a heading "Foo" becomes `window.foo`), so app code must not
 * read globals that a docs heading slug could shadow.
 */
export const DOCS_HEADING_ID_PATTERN = /^[a-z0-9-]+$/;

/** `rel` value the docs build adds to every external link in article HTML. */
export const DOCS_EXTERNAL_LINK_REL = 'noopener noreferrer';

/** `target` value the docs build adds to every external link in article HTML. */
export const DOCS_EXTERNAL_LINK_TARGET = '_blank';

/**
 * Feature flags that may gate `index.<flag>.md` article variants, by docs topic.
 * @description The server evaluates `flag` for signed-in readers of `/docs/<topic>/**` into `serverFlag`, so the first render
 * already shows the right text; a variant whose flag is not listed here is never shown.
 */
export const DOCS_VARIANT_FLAGS: readonly DocsVariantFlag[] = [{ topic: 'meetings', flag: MEETINGS_REDESIGN_FLAG, serverFlag: 'meetingsRedesign' }];
