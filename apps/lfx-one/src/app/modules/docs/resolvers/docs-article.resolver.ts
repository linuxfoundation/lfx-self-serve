// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformServer } from '@angular/common';
import { inject, makeStateKey, PLATFORM_ID, REQUEST, REQUEST_CONTEXT, TransferState } from '@angular/core';
import { ResolveFn, UrlSegment } from '@angular/router';
import { DOCS_VARIANT_FLAGS } from '@lfx-one/shared/constants';
import type { DocsArticle, DocsArticleVariant, DocsVariantFlag, MeetingPageRedesignDecision, ServerRequestContext } from '@lfx-one/shared/interfaces';
import { mirrorOverridesToCookie, readCookieOverride, resolveFlag } from '@shared/guards/meeting-page-redesign.guard';
import { FeatureFlagService } from '@services/feature-flag.service';
import { UserService } from '@services/user.service';

import { DocsManifestService } from '../services/docs-manifest.service';

/** The variant flags the server decided for an article, read once by the browser's first resolve of the same article. */
export const DOCS_ARTICLE_VARIANT_KEY = makeStateKey<MeetingPageRedesignDecision>('docsArticleVariant');

/**
 * Functional resolver for `/docs/**` article routes.
 *
 * Reads the catch-all route segments, joins them into a slug, normalizes
 * (trim leading/trailing slashes, lowercase, collapse repeated slashes), and
 * looks up the corresponding `DocsArticle` via `DocsManifestService`.
 *
 * On hit: returns the article — `DocsArticleComponent` consumes it via
 * `route.snapshot.data['article']`.
 *
 * On miss: returns `null` so `DocsArticleComponent` renders not-found inline at
 * the original URL; SSR sets `reqContext.notFound` to emit a real 404 (like `/u/`).
 *
 * URL normalization (FR / R: SC-008): trailing slash, mixed case, and
 * doubled slashes all resolve to the same canonical slug. The manifest is
 * generated lower-case so we lower-case the request side once here.
 *
 * Variants: an article with `index.<flag>.md` variants shows the first one whose flag is on for a signed-in reader;
 * signed-out readers, crawlers and Intercom always get the main text. The server decides from `ServerRequestContext.flags`
 * and hands the decision over in TransferState, so hydration never swaps texts; later navigations ask `FeatureFlagService`.
 */
export const docsArticleResolver: ResolveFn<DocsArticle | null> = (route) => {
  const manifest = inject(DocsManifestService);
  const platformId = inject(PLATFORM_ID);
  const reqContext = inject(REQUEST_CONTEXT, { optional: true }) as ServerRequestContext | null;

  const slug = normalizeSlug(route.url);
  const article = manifest.getArticle(slug);
  if (!article) {
    // Miss → render not-found in place (no route change). During SSR, signal the
    // handler to emit a real HTTP 404 at the originally-requested path.
    if (isPlatformServer(platformId) && reqContext) {
      reqContext.notFound = true;
    }
    return null;
  }
  if (!article.variants?.length) {
    return article;
  }

  const transferState = inject(TransferState);
  if (isPlatformServer(platformId)) {
    const request = inject(REQUEST, { optional: true });
    const signedIn = !!reqContext?.auth?.authenticated;
    const variant = article.variants.find((entry) => signedIn && serverFlag(article.topic, entry, reqContext, request));
    transferState.set(DOCS_ARTICLE_VARIANT_KEY, { id: `${slug}\0${variant?.flag ?? ''}`, enabled: !!variant });
    return withVariant(article, variant);
  }

  mirrorOverridesToCookie();
  const decided = transferState.get(DOCS_ARTICLE_VARIANT_KEY, null);
  if (decided) {
    transferState.remove(DOCS_ARTICLE_VARIANT_KEY);
    const [decidedSlug, decidedFlag] = decided.id.split('\0');
    if (decidedSlug === slug) {
      return withVariant(article, decided.enabled ? article.variants.find((entry) => entry.flag === decidedFlag) : undefined);
    }
  }
  if (!inject(UserService).authenticated()) {
    return article;
  }
  return pickVariant(inject(FeatureFlagService), article).then((variant) => withVariant(article, variant));
};

/** The server's answer for a variant's flag: a non-production QA cookie first, else the request's LaunchDarkly evaluation. */
function serverFlag(topic: string, variant: DocsArticleVariant, context: ServerRequestContext | null, request: Request | null): boolean {
  const gate = variantGate(topic, variant);
  if (!gate) return false;
  return readCookieOverride(request, gate.flag) ?? context?.flags?.[gate.serverFlag] ?? false;
}

/** The first variant whose flag is listed for the article's topic and on in the browser. */
async function pickVariant(featureFlagService: FeatureFlagService, article: DocsArticle): Promise<DocsArticleVariant | undefined> {
  const variants = article.variants ?? [];
  for (const variant of variants) {
    if (!variantGate(article.topic, variant)) continue;
    if (await resolveFlag(featureFlagService, variant.flag, 'docsArticleResolver')) return variant;
  }
  return undefined;
}

/** The `DOCS_VARIANT_FLAGS` entry for a variant: its flag, listed under the article's topic, which the server evaluates for. */
function variantGate(topic: string, variant: DocsArticleVariant): DocsVariantFlag | undefined {
  return DOCS_VARIANT_FLAGS.find((entry) => entry.flag === variant.flag && entry.topic === topic);
}

function withVariant(article: DocsArticle, variant: DocsArticleVariant | undefined): DocsArticle {
  if (!variant) return article;
  const { title, description, bodyHtml, headings, lastUpdated } = variant;
  return { ...article, title, description, bodyHtml, headings, lastUpdated };
}

function normalizeSlug(segments: UrlSegment[]): string {
  return segments
    .map((s) => s.path)
    .filter((p) => p.length > 0)
    .join('/')
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
}
