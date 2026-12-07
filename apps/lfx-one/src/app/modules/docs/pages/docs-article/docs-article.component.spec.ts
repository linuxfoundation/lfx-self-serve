// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Location, ViewportScroller } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { DOCS_ANCHOR_SCROLL_OFFSET_PX } from '@lfx-one/shared/constants';
import type { DocsArticle } from '@lfx-one/shared/interfaces';
import { defer, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DocsManifestService } from '../../services/docs-manifest.service';
import { DocsArticleComponent } from './docs-article.component';

/**
 * Pins three contracts:
 *
 * 1. The lifecycle of the docs-scoped ViewportScroller offset — a global
 *    side effect set for the article route. If the reset is lost (e.g. the
 *    component is later reused by a RouteReuseStrategy and teardown stops
 *    firing), every other route's anchor scrolling shifts by the same amount
 *    with no e2e catching it. Assertions are behavior-level: they hold whether
 *    teardown is `ngOnDestroy` or `DestroyRef.onDestroy`.
 * 2. The `handleAnchorClick` navigation contract — same-article fragment
 *    clicks route through the router (or scroll directly when the fragment
 *    is already active), modifier clicks fall through to native handling,
 *    and a bare `#frag` is deliberately NOT resolved at runtime: raw-HTML
 *    fragment rewriting happens at build time in sanitize.mjs, and these
 *    pins fail if a refactor silently reintroduces a runtime dependency the
 *    e2e suite can't see (no raw-HTML bare-`#` content exists in docs/user).
 * 3. The render-time HTML boundary — a body that passes the allowlist check
 *    is trusted (heading ids survive for `#fragment` links); any other body
 *    goes through Angular's sanitizer, so nothing script-bearing reaches the
 *    DOM as live markup.
 *
 * Body anchors are located by `title`, an attribute both the docs allowlist
 * and Angular's sanitizer keep, so lookups work on either render path.
 */

/** One anchor per click-path case, in the shape the docs build emits. */
const CLICK_PATH_BODY = [
  '<p><a title="same-page" href="/docs/topic/article#section">same page</a></p>',
  '<p><a title="cross-article" href="/docs/other/article#other">cross article</a></p>',
].join('');

/** Builds a renderable article around `bodyHtml`. */
function buildArticle(bodyHtml: string): DocsArticle {
  return {
    slug: 'topic/article',
    url: '/docs/topic/article',
    sourcePath: 'docs/user/topic/article/index.md',
    topic: 'topic',
    title: 'Article',
    description: 'An article',
    bodyHtml,
    headings: [],
    bodyText: '',
    lastUpdated: '2026-01-01T00:00:00.000Z',
    breadcrumb: [],
    siblings: [],
    isTopicLanding: false,
  };
}

describe('DocsArticleComponent', () => {
  let setOffset: ReturnType<typeof vi.fn>;
  let scrollToAnchor: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let routeSnapshot: { fragment: string | null };
  let article: DocsArticle;

  beforeEach(async () => {
    setOffset = vi.fn();
    scrollToAnchor = vi.fn();
    navigateByUrl = vi.fn();
    routeSnapshot = { fragment: null };
    article = buildArticle(CLICK_PATH_BODY);

    await TestBed.configureTestingModule({
      imports: [DocsArticleComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { data: defer(() => of({ article })), snapshot: routeSnapshot } },
        { provide: Router, useValue: { navigate: vi.fn(), navigateByUrl } },
        { provide: Location, useValue: { back: vi.fn() } },
        { provide: HttpClient, useValue: { get: vi.fn() } },
        { provide: DocsManifestService, useValue: { getArticle: vi.fn(), getTopics: vi.fn(() => []) } },
        { provide: ViewportScroller, useValue: { setOffset, getScrollPosition: vi.fn(() => [0, 0]), scrollToPosition: vi.fn(), scrollToAnchor } },
      ],
    }).compileComponents();
  });

  function renderedBody(fixture: ComponentFixture<DocsArticleComponent>): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('[data-testid="docs-article-body"]') as HTMLElement;
  }

  function bodyAnchor(fixture: ComponentFixture<DocsArticleComponent>, title: string): HTMLAnchorElement {
    const anchor = renderedBody(fixture).querySelector(`a[title="${title}"]`);
    expect(anchor, `anchor "${title}" rendered inside the article body`).toBeInstanceOf(HTMLAnchorElement);
    return anchor as HTMLAnchorElement;
  }

  function dispatchClick(anchor: HTMLAnchorElement, init: MouseEventInit = {}): MouseEvent {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
    anchor.dispatchEvent(event);
    return event;
  }

  it('applies the docs anchor offset on create and resets it on destroy', () => {
    const fixture = TestBed.createComponent(DocsArticleComponent);
    expect(setOffset).toHaveBeenCalledWith([0, DOCS_ANCHOR_SCROLL_OFFSET_PX]);

    fixture.destroy();
    expect(setOffset).toHaveBeenLastCalledWith([0, 0]);
  });

  it('routes a plain click on a same-article fragment link through the router', () => {
    const fixture = TestBed.createComponent(DocsArticleComponent);
    const event = dispatchClick(bodyAnchor(fixture, 'same-page'));

    expect(navigateByUrl).toHaveBeenCalledWith('/docs/topic/article#section');
    expect(event.defaultPrevented).toBe(true);
    expect(scrollToAnchor).not.toHaveBeenCalled();
  });

  it('routes a plain click on a cross-article docs link through the router', () => {
    const fixture = TestBed.createComponent(DocsArticleComponent);
    const event = dispatchClick(bodyAnchor(fixture, 'cross-article'));

    expect(navigateByUrl).toHaveBeenCalledWith('/docs/other/article#other');
    expect(event.defaultPrevented).toBe(true);
    expect(scrollToAnchor).not.toHaveBeenCalled();
  });

  it('scrolls directly instead of navigating when re-clicking the active fragment', () => {
    routeSnapshot.fragment = 'section';
    const fixture = TestBed.createComponent(DocsArticleComponent);
    const event = dispatchClick(bodyAnchor(fixture, 'same-page'));

    expect(scrollToAnchor).toHaveBeenCalledWith('section');
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('lets modifier clicks fall through to native handling untouched', () => {
    const fixture = TestBed.createComponent(DocsArticleComponent);
    const anchor = bodyAnchor(fixture, 'same-page');
    const event = dispatchClick(anchor, { ctrlKey: true });

    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(scrollToAnchor).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(anchor.getAttribute('href')).toBe('/docs/topic/article#section');
  });

  it('does not resolve a bare #fragment at runtime — rewriting is the build-time boundary', () => {
    // The build never emits a bare `#frag`, so this body takes the
    // Angular-sanitizer render path, which keeps the href as-is.
    article = buildArticle('<p><a title="bare" href="#section">bare fragment</a></p>');
    const fixture = TestBed.createComponent(DocsArticleComponent);
    const anchor = bodyAnchor(fixture, 'bare');
    const event = dispatchClick(anchor);

    // `#section` is not a docs path, so the interceptor leaves it alone: no
    // SPA navigation, no preventDefault, no DOM rewrite. If this pin breaks
    // because runtime fragment resolution came back, sanitize.mjs is no
    // longer the single rewrite boundary.
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(scrollToAnchor).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(anchor.getAttribute('href')).toBe('#section');
  });

  describe('render-time HTML boundary', () => {
    it('keeps slug-shaped heading ids when the body matches the docs allowlist', () => {
      article = buildArticle('<h2 id="getting-started">Getting started</h2><p>Intro</p>');
      const fixture = TestBed.createComponent(DocsArticleComponent);

      expect(renderedBody(fixture).querySelector('h2')?.getAttribute('id')).toBe('getting-started');
    });

    it('renders a body outside the allowlist through Angular sanitization', () => {
      article = buildArticle(
        [
          '<h2 id="getting-started">Getting started</h2>',
          '<p onclick="void 0">Paragraph</p>',
          '<p><a title="scheme" href="javascript:void(0)">Link</a></p>',
          '<img src="/images/docs/example.png" alt="Example" onerror="void 0">',
          '<script>void 0</script>',
        ].join('')
      );
      const fixture = TestBed.createComponent(DocsArticleComponent);
      const body = renderedBody(fixture);

      expect(body.textContent).toContain('Paragraph');
      expect(body.querySelector('script')).toBeNull();
      const handlerAttributes = Array.from(body.querySelectorAll('*')).flatMap((el) => el.getAttributeNames().filter((name) => name.startsWith('on')));
      expect(handlerAttributes).toEqual([]);
      expect(bodyAnchor(fixture, 'scheme').getAttribute('href')).not.toMatch(/^javascript:/i);
      // The fallback path never trusts the string, so heading ids are dropped too.
      expect(body.querySelector('h2')?.hasAttribute('id')).toBe(false);
    });

    it('drops a heading id outside the slug shape', () => {
      article = buildArticle('<h2 id="Not A Slug">Heading</h2>');
      const fixture = TestBed.createComponent(DocsArticleComponent);

      const heading = renderedBody(fixture).querySelector('h2');
      expect(heading?.textContent).toBe('Heading');
      expect(heading?.hasAttribute('id')).toBe(false);
    });
  });
});
