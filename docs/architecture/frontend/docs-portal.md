<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Docs Portal Architecture

> Public-facing user documentation served at `/docs` from authored markdown.
> Source feature: [`specs/001-public-docs-portal`](../../../specs/001-public-docs-portal). Tracking: LFXV2-2001.

## Goals

- **Publicly reachable.** No auth on `/docs/**`, `/sitemap.xml`, or `/robots.txt`. Indexable by crawlers and Intercom.
- **Authored in markdown.** Single source of truth: `index.md` files under `docs/user/<topic>/<slug>/`.
- **LFX-native styling.** Reading experience matches the rest of the product (Inter, brand blues, prose-lfx typography preset).
- **Discoverable.** Topic landing pages, full-text search, in-app docs icon, sitemap parity.
- **Bookmarkable.** Stable lowercase URLs, no query strings, never reshuffled by client routing.

## Build pipeline

The pipeline is plain Node.js, lives under [`apps/lfx-one/scripts/`](../../../apps/lfx-one/scripts/), and is chained directly into `start`, `build*`, `watch`, `test`, and `check-types` via `&&` in `apps/lfx-one/package.json`. Type checking generates the gitignored manifest before invoking TypeScript, so it works on a clean checkout:

```text
docs/user/**/index.md
        │
        ▼  walk-source.mjs        (gray-matter front-matter, YAML/JSON only; mtime capture)
        ▼  marked-config.mjs      (custom renderer: link rewrite + heading IDs)
        ▼  sanitize.mjs           (sanitize-html allowlist + external link rel; re-checked at render time)
        ▼  build-manifest.mjs     (DocsArticle / DocsTopic / DocsTaxonomyNode)
        ▼  build-search-index.mjs (MiniSearch index + entries map)
        ▼  build-sitemap.mjs      (lastmod from per-article mtimes)
        ▼  build-docs.mjs         (orchestrator + URL-shape assertion)
        │
        ├─▶ src/app/modules/docs/generated/docs-manifest.ts   (consumed by Angular at build)
        ├─▶ public/assets/docs/search-index.json              (lazy-loaded by DocsSearchService)
        └─▶ dist-docs/sitemap.xml                             (served by sitemap.route.ts)
```

The pipeline is **idempotent (R17)**: `generatedAt` derives from the maximum source `mtime`, never `Date.now()`. CI re-runs `docs:build` twice and SHA-256-compares the artifacts (`docs:check-idempotence`).

The app's [Turbo package configuration](../../../apps/lfx-one/turbo.json) adds `$TURBO_ROOT$/docs/user/**` to the cached `build`, `build:development`, `build:production`, `build:staging`, `test`, and `check-types` inputs. It preserves default package inputs, environment-file globs, and inherited task dependencies and outputs. A documentation-only edit therefore invalidates the app tasks that generate the manifest, search index, and sitemap without invalidating the shared package's tasks. `start` and `watch` remain uncached.

### CI gates

`docs:check` chains every gate; CI invokes the same script:

| Step        | Script                   | Enforces                                                                                              |
| ----------- | ------------------------ | ----------------------------------------------------------------------------------------------------- |
| build       | `docs:build`             | URL shape `^/docs(?:/[a-z0-9-]+)*$` (US4 / FR-024)                                                    |
| validate    | `docs:validate`          | Manifest + search index conform to JSON Schemas in `specs/001-public-docs-portal/contracts/` (FR-031) |
| coverage    | `docs:check-coverage`    | Every `index.md` indexed; every leaf article ≤ 2 hops from `/docs` (FR-010, SC-010)                   |
| sitemap     | `docs:check-sitemap`     | Sitemap URLs ≡ manifest article URLs (SC-003a)                                                        |
| idempotence | `docs:check-idempotence` | Two consecutive builds produce byte-identical artifacts (R17)                                         |

### Article HTML boundary

`DocsArticle.bodyHtml` reaches the DOM through `[innerHTML]` on `DocsArticleComponent`, and it is checked twice:

1. **Build time.** [`sanitize.mjs`](../../../apps/lfx-one/scripts/lib/sanitize.mjs) runs the `sanitize-html` allowlist: a fixed set of prose, list, table and code elements, per-element attributes, `http`/`https`/`mailto`/`tel` hrefs, and heading `id`s matching `^[a-z0-9-]+$`. It also resolves bare `#fragment` hrefs against the article URL and adds `target="_blank" rel="noopener noreferrer"` to external links.
2. **Render time.** `DocsArticleComponent` passes each body to [`isAllowlistedDocsBodyHtml`](../../../apps/lfx-one/src/app/modules/docs/utils/docs-body-html.util.ts) before trusting it. The check parses the body into an inert document (no browsing context, so nothing runs or loads) and accepts it only if every node matches what the build emits: allowlisted HTML elements and attributes, slug-shaped heading ids, allowed URL schemes or internal `/` paths, no comments, and the link `target`/`rel` invariants. It works under SSR as well as in the browser.
   - A body that passes is bound with `bypassSecurityTrustHtml`, so heading ids reach the DOM and `#fragment` deep-links work. Angular's own sanitizer drops every `id`, which is why the trusted path exists.
   - A body that fails is passed through Angular's sanitizer (`SecurityContext.HTML`) instead. It still renders, but without heading ids.

The runtime never trusts the manifest only because the build ran. Both checks read the same allowlist: `DOCS_HTML_*` and `DOCS_HEADING_ID_PATTERN` in [`docs.constant.ts`](../../../packages/shared/src/constants/docs.constant.ts). `sanitize.mjs` keeps an in-file copy because it runs as plain Node ESM, and `sanitize.spec.mjs` fails if the copies drift. `docs-body-html.util.spec.ts` runs the render-time check over every article in the generated manifest, so a build change that would cost real articles their deep-links fails CI instead of degrading silently.

No runtime sanitizer library was added: `sanitize-html` pulls in `postcss`, and DOMPurify needs a DOM shim on the server. A per-article hash was also considered and rejected, because it travels with the manifest it protects and cannot catch a faulty sanitize step.

## Routing

`/docs` is a sibling top-level route in [`app.routes.ts`](../../../apps/lfx-one/src/app/app.routes.ts), lazily loading `DocsLayoutComponent` and `DOCS_ROUTES`. It does **not** sit under the auth-guarded shell — that's deliberate.

```text
/docs                 → DocsLandingComponent
/docs/not-found       → DocsNotFoundComponent (HTTP 404 via app.routes.server.ts)
/docs/<slug...>       → DocsArticleComponent (resolved by docsArticleResolver)
```

The Express side carries matching `auth: 'public'` rules in [`auth.middleware.ts`](../../../apps/lfx-one/src/server/middleware/auth.middleware.ts) for `/docs`, `/sitemap.xml`, and `/robots.txt`, all registered before the catch-all so anonymous SSR works without a redirect to login.

### URL normalization contract (T045 / FR-024)

Manifest slugs are emitted **canonical** (lowercase kebab, no leading/trailing slash). [`docsArticleResolver`](../../../apps/lfx-one/src/app/modules/docs/resolvers/docs-article.resolver.ts) normalizes the request side identically — so `/docs/MEETINGS`, `/docs/meetings/`, and `/docs//meetings` all collapse to the same `getArticle('meetings')` call. The build asserts the URL shape; the resolver enforces the canonical form at runtime.

## Layout switching

`DocsLayoutComponent` is **auth-aware** (FR-014). It reads `UserService.authenticated()` and renders one of two left rails:

- **Authenticated** → `NavbarComponent` (`lfx-navbar`, the full app navigation including the Documentation footer action — in the account menu instead while the navbar is collapsed to its rail). The content gutter follows the navbar's docked width through `NavbarCollapseService.gutterClass()`, and on a non-touch device the navbar (not the mobile top bar) shows at every width.
- **Anonymous** → `DocsSidebarNavComponent` (LF logo, docs icon, "What's New" + sign-in CTAs that carry `returnTo=<current-url>`).

The main content area is identical in both states — only the rail swaps. This means a logged-in user reading docs gets the full app navbar; an anonymous visitor gets a focused docs shell that converts via the sign-in button.

## Search

`DocsSearchService` (`providedIn: 'root'`) lazy-loads `/assets/docs/search-index.json` on the first call to `search()`. SSR-safe: the service short-circuits when not in the browser. The MiniSearch options at runtime mirror the build-time options exactly — drift between the two would silently degrade ranking quality:

| Field    | Boost |
| -------- | ----- |
| title    | 3     |
| headings | 2     |
| tags     | 2     |
| body     | 1     |

`DocsSearchComponent` debounces the input, owns keyboard navigation (`ArrowUp/Down/Enter/Esc`), and renders snippets that highlight match terms via the MiniSearch result metadata. The empty state surfaces a "no results" message — never an empty dropdown.

## Component map

| Path                                                                                                                               | Role                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| [`app/layouts/docs-layout`](../../../apps/lfx-one/src/app/layouts/docs-layout)                                                     | Auth-aware shell                                     |
| [`modules/docs/pages/docs-landing`](../../../apps/lfx-one/src/app/modules/docs/pages/docs-landing)                                 | `/docs` topic-card grid + search                     |
| [`modules/docs/pages/docs-article`](../../../apps/lfx-one/src/app/modules/docs/pages/docs-article)                                 | `/docs/<slug>` article + breadcrumb + siblings + SEO |
| [`modules/docs/pages/docs-not-found`](../../../apps/lfx-one/src/app/modules/docs/pages/docs-not-found)                             | `/docs/not-found` (HTTP 404)                         |
| [`modules/docs/components/docs-search`](../../../apps/lfx-one/src/app/modules/docs/components/docs-search)                         | Reactive search input + listbox                      |
| [`modules/docs/components/docs-topic-card`](../../../apps/lfx-one/src/app/modules/docs/components/docs-topic-card)                 | Branded topic surface for the landing grid           |
| [`modules/docs/components/docs-sidebar-nav`](../../../apps/lfx-one/src/app/modules/docs/components/docs-sidebar-nav)               | Public minimal left rail                             |
| [`modules/docs/services/docs-manifest.service.ts`](../../../apps/lfx-one/src/app/modules/docs/services/docs-manifest.service.ts)   | Synchronous lookup over the generated manifest       |
| [`modules/docs/services/docs-search.service.ts`](../../../apps/lfx-one/src/app/modules/docs/services/docs-search.service.ts)       | Lazy MiniSearch loader + snippet helper              |
| [`modules/docs/resolvers/docs-article.resolver.ts`](../../../apps/lfx-one/src/app/modules/docs/resolvers/docs-article.resolver.ts) | Slug normalization + `/docs/not-found` fallback      |

## Flag-gated variants

An article can carry a second text for readers who have a feature flag on, so a flagged redesign can ship its own docs without changing what everyone else reads.

- **Authoring.** Put `index.<flag>.md` next to the article's `index.md`, e.g. `docs/user/meetings/dashboard/index.meetings-redesign.md`. It takes the same front-matter. The flag must be listed in `DOCS_VARIANT_FLAGS` (`docs.constant.ts`) under the article's topic; a variant of an unlisted flag is never shown, and the build warns about it (`build-manifest.mjs` mirrors the list as `DOCS_VARIANT_FLAG_TOPICS`, kept in step by its spec).
- **Build.** `walk-source.mjs` reads the file as a record with `variantFlag`; `build-manifest.mjs` renders it like an article and attaches it to the article's `variants` (title, description, body HTML, headings, last updated). A variant without an `index.md` beside it fails the build. The article keeps its URL, topic, breadcrumb and siblings, and the search index, sitemap and coverage check read only the main text.
- **Who sees it.** The page shows it only to signed-in readers with the flag on. Signed-out readers, crawlers and the Intercom help center, which crawls the public pages, always get the main text. This gates what is rendered, not who can read it: variant text ships in the public docs bundle like every article, so never put anything in a variant that must not be public.
- **Runtime.** `docsArticleResolver` picks the variant. On the server, `resolveSsrFlags` evaluates the topic's flag for signed-in readers of `/docs/<topic>/**` into `ServerRequestFlags`, and the resolver hands its decision to the browser in TransferState, so hydration never swaps texts. Later client navigations ask `FeatureFlagService` once it is ready. A non-production QA override travels as the same cookie the meetings pages use.
- **At general availability.** Replace `index.md` with the variant's text, delete the variant file, and drop the flag from `DOCS_VARIANT_FLAGS` when no variants use it.

## Contracts

- [`docs-manifest.schema.json`](../../../specs/001-public-docs-portal/contracts/docs-manifest.schema.json) — manifest shape (Draft 2020-12).
- [`search-index.schema.json`](../../../specs/001-public-docs-portal/contracts/search-index.schema.json) — search-index file shape.
- [`docs.interface.ts`](../../../packages/shared/src/interfaces/docs.interface.ts) — TypeScript mirror of the schemas, consumed by both the build script and the Angular runtime.
- [`docs.constant.ts`](../../../packages/shared/src/constants/docs.constant.ts) — `DOCS_ROUTE_PREFIX`, `DOCS_TAXONOMY_ORDER`, the article HTML allowlist (`DOCS_HTML_*`, `DOCS_HEADING_ID_PATTERN`), and `DOCS_VARIANT_FLAGS`.

## Adding content

1. Drop a new `index.md` under `docs/user/<topic>/<slug>/` (the `<topic>` directory must already exist; topics are deliberately curated).
2. Front-matter is optional. Title falls back to the first H1; description falls back to a body snippet (FR-028).
3. Run `yarn start` (or `yarn build`) — `yarn docs:build` is chained explicitly into `start`, `build`, `build:development`, `build:production`, `build:staging`, `watch`, and `test` via `&&`, so the manifest, search index, and sitemap regenerate before Angular compiles. There is no `predev` / `prebuild` hook (Yarn 4 under `turbo run` does not fire `pre*` lifecycle hooks). To regenerate just the docs artifacts without invoking Angular, run `yarn docs:build` directly.
4. Run `yarn docs:check` before pushing — fails loud on missing manifest entry, schema drift, sitemap drift, or non-deterministic output.

Removing or renaming a slug is a breaking change for bookmarks. The not-found page surfaces a topic recovery list to soften that — see `docs-not-found.component.html`.

## Related rules

- [`.claude/rules/styling.md`](../../../.claude/rules/styling.md) — brand color tokens.
- [`.claude/rules/ssr-safety.md`](../../../.claude/rules/ssr-safety.md) — `isPlatformBrowser` guard pattern (search service follows it).
- [`.claude/rules/component-organization.md`](../../../.claude/rules/component-organization.md) — signal initialization + DELETE → CREATE rule.
