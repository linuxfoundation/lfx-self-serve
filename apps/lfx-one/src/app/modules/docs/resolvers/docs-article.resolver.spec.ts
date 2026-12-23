// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, REQUEST_CONTEXT, signal, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot, UrlSegment } from '@angular/router';
import { MEETINGS_REDESIGN_FLAG } from '@lfx-one/shared/constants';
import type { DocsArticle, ServerRequestContext } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { UserService } from '@services/user.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DocsManifestService } from '../services/docs-manifest.service';
import { DOCS_ARTICLE_VARIANT_KEY, docsArticleResolver } from './docs-article.resolver';

const variant = (flag: string): NonNullable<DocsArticle['variants']>[number] => ({
  flag,
  title: 'New dashboard',
  description: 'New description',
  bodyHtml: '<p>new</p>',
  headings: [],
  lastUpdated: '2026-12-19',
});

const ARTICLE = {
  slug: 'meetings/dashboard',
  url: '/docs/meetings/dashboard',
  topic: 'meetings',
  title: 'Dashboard',
  description: 'Old description',
  bodyHtml: '<p>old</p>',
  headings: [],
  lastUpdated: '2026-12-01',
  variants: [variant(MEETINGS_REDESIGN_FLAG)],
} as unknown as DocsArticle;

describe('docsArticleResolver', () => {
  let article: DocsArticle;
  let flagOn: boolean;
  let signedIn: boolean;
  let featureFlags: { getFlagOverride: ReturnType<typeof vi.fn>; providerReady: () => boolean; getBooleanFlag: ReturnType<typeof vi.fn> };

  const resolve = async (
    platform: 'server' | 'browser',
    context: ServerRequestContext | null = null,
    before?: () => void,
    path = 'meetings/Dashboard'
  ): Promise<DocsArticle | null> => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: platform },
        { provide: REQUEST_CONTEXT, useValue: context },
        { provide: DocsManifestService, useValue: { getArticle: (slug: string) => (slug === article.slug ? article : null) } },
        { provide: FeatureFlagService, useValue: featureFlags },
        { provide: UserService, useValue: { authenticated: signal(signedIn) } },
      ],
    });
    before?.();
    const route = { url: path.split('/').map((segment) => new UrlSegment(segment, {})) } as unknown as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() => docsArticleResolver(route, {} as RouterStateSnapshot)) as Promise<DocsArticle | null> | DocsArticle | null;
  };

  beforeEach(() => {
    article = ARTICLE;
    flagOn = true;
    signedIn = true;
    featureFlags = {
      getFlagOverride: vi.fn(() => undefined),
      providerReady: () => true,
      getBooleanFlag: vi.fn(() => signal(flagOn)),
    };
  });

  it('shows a signed-in reader the variant the server evaluated on, and hands that decision to the browser', async () => {
    const resolved = await resolve('server', { auth: { authenticated: true, user: null }, flags: { meetingsRedesign: true } });

    expect(resolved).toEqual(expect.objectContaining({ title: 'New dashboard', bodyHtml: '<p>new</p>', url: '/docs/meetings/dashboard' }));
    expect(TestBed.inject(TransferState).get(DOCS_ARTICLE_VARIANT_KEY, null)).toEqual({ id: `meetings/dashboard\0${MEETINGS_REDESIGN_FLAG}`, enabled: true });
  });

  it('shows signed-out readers the main text on the server, even with the flag on', async () => {
    const resolved = await resolve('server', { auth: { authenticated: false, user: null }, flags: { meetingsRedesign: true } });

    expect(resolved?.title).toBe('Dashboard');
  });

  it("keeps the server's decision on the browser's first resolve without asking LaunchDarkly", async () => {
    flagOn = false;
    const resolved = await resolve('browser', null, () =>
      TestBed.inject(TransferState).set(DOCS_ARTICLE_VARIANT_KEY, { id: `meetings/dashboard\0${MEETINGS_REDESIGN_FLAG}`, enabled: true })
    );

    expect(resolved?.title).toBe('New dashboard');
    expect(featureFlags.getBooleanFlag).not.toHaveBeenCalled();
    expect(TestBed.inject(TransferState).hasKey(DOCS_ARTICLE_VARIANT_KEY)).toBe(false);
  });

  it('asks the flag service on later browser navigations, and only for signed-in readers', async () => {
    expect((await resolve('browser'))?.title).toBe('New dashboard');

    flagOn = false;
    expect((await resolve('browser'))?.title).toBe('Dashboard');

    flagOn = true;
    signedIn = false;
    expect((await resolve('browser'))?.title).toBe('Dashboard');
  });

  it("never shows a variant whose flag is listed for another topic than the article's", async () => {
    article = { ...ARTICLE, slug: 'votes/faq', url: '/docs/votes/faq', topic: 'votes' } as DocsArticle;
    const signedInWithFlag: ServerRequestContext = { auth: { authenticated: true, user: null }, flags: { meetingsRedesign: true } };

    expect((await resolve('browser', null, undefined, 'votes/faq'))?.title).toBe('Dashboard');
    expect((await resolve('server', signedInWithFlag, undefined, 'votes/faq'))?.title).toBe('Dashboard');
  });

  it('never shows a variant whose flag is not listed in DOCS_VARIANT_FLAGS', async () => {
    article = { ...ARTICLE, variants: [variant('unlisted-flag')] };

    expect((await resolve('browser'))?.title).toBe('Dashboard');
    expect((await resolve('server', { auth: { authenticated: true, user: null }, flags: { meetingsRedesign: true } }))?.title).toBe('Dashboard');
  });
});
