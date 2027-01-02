// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { AuditCheck, AuditFix, AuditGroup, AuditSite } from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';
import { MarketingOsService } from '@services/marketing-os.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { briefLine, projectedScore, topicShare } from './audit-format';
import { MarketingOsWebsitesAuditComponent } from './marketing-os-websites-audit.component';

describe('Website audits', () => {
  const base = '/project/marketing-os/sites';
  const site: AuditSite = {
    id: 'public',
    address: 'https://public.example',
    name: 'Public',
    approved: true,
    canStart: true,
    canEdit: false,
    canPublish: false,
    draftSiteId: 'dev',
  };
  const dev: AuditSite = { id: 'dev', address: 'https://dev.example', name: 'Development', approved: false, canStart: false, canEdit: true, canPublish: false };
  const id = '4ed56f96-230a-42ee-970b-551691dd2f90';
  const check: AuditCheck = {
    id,
    siteId: site.id,
    home: site.address,
    status: 'finished',
    yours: true,
    startedAt: '2026-12-29',
    endedAt: '2026-12-30',
    pagesRead: 2,
    result: {
      score: { score: 50, pages: 2, missing: null, parts: [{ id: 'search', weight: 100, tests: [{ id: 'title', passed: 1, total: 2 }] }] },
      criticalPages: 0,
      criticalSite: 0,
      findings: 1,
      complete: false,
      gaps: ['page-limit'],
      staysOut: false,
      files: { robots: 'found', llms: 'missing', sitemap: 'found' },
      states: { read: 2, gone: 0, error: 0, blocked: 0, excluded: 0, failed: 0, waiting: 0 },
      topics: [{ id: 'titles', state: 'measured', pages: 1, total: 2, atLeast: false }],
    },
  };
  const group: AuditGroup = {
    rule: 'title-missing',
    severity: 'important',
    title: 'Missing title',
    fix: 'Add a title',
    why: 'Help readers.',
    count: 1,
    wholeSite: false,
  };
  const fix: AuditFix = {
    ...group,
    id: group.rule,
    test: 'title',
    gain: 50,
    shared: false,
    effort: 'quick',
    pages: 1,
    examples: [site.address + '/news/'],
    found: null,
    quote: null,
  };
  const query = '?project=example&check=' + id + '&item=' + group.rule;
  const session = signal({ role: 'admin', features: { siteEditor: true, siteAudit: true } });
  const post = vi.fn();
  const get = vi.fn();
  let harness: RouterTestingHarness;
  let running: AuditCheck | null;
  let result: AuditCheck;
  let url: string;
  let sites: AuditSite[];
  let fixes: AuditFix[];
  const find = (name: string) => document.querySelector<HTMLElement>('[data-testid="sites-' + name + '"]');
  const show = async (path: string) => {
    harness = await RouterTestingHarness.create(base + path);
    harness.detectChanges();
  };
  const click = async (name: string) => {
    const host = find(name)!;
    (host.querySelector('button') ?? host).click();
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  beforeEach(() => {
    running = null;
    result = check;
    sites = [site, dev];
    fixes = [fix];
    url = site.address + '/news/';
    session.set({ role: 'admin', features: { siteEditor: true, siteAudit: true } });
    post.mockReset();
    get.mockReset().mockImplementation((path: string, params?: Record<string, string>) => {
      switch (path) {
        case '/site-checks/sites':
          return of({ sites });
        case '/site-checks/sites/public':
          return of({ site, approved: true, canStart: true, pageLimit: 200, role: session().role, last: check, running });
        case '/site-checks/checks/' + id:
          return of({ check: result });
        case '/site-checks/checks/' + id + '/findings':
          return of({ groups: [group] });
        case '/site-checks/checks/' + id + '/fixes':
          return of({ fixes });
        case '/site-checks/checks/' + id + '/findings/title-missing':
          return of({ findings: [{ position: 0, page: url, found: 'No title', quote: '<h1>Example</h1>' }] });
        case '/site-checks/checks/' + id + '/addresses':
          return of({ addresses: params?.['unread'] === '1' ? [] : [{ position: 0, url, state: 'read' }] });
        case '/site-drafts/reviews':
          return of({ items: [{ siteId: 'dev', reviewId: 'a', itemId: 12, title: 'Review page' }] });
        case '/site-drafts/sites/dev':
          return of({ site: dev, siteId: 'dev', canEdit: true, items: [] });
        case '/site-drafts/sites/dev/items':
          return of({ total: 51, rows: params?.['page'] === '1' ? [{ id: 1, type: 'page', path: '/other/' }] : [{ id: 12, type: 'page', path: '/news/' }] });
        case '/site-checks/sites/public/preview':
        case '/site-checks/sites/dev/preview':
          return of({
            preview: {
              siteId: 'public',
              url: site.address,
              path: params?.['path'] || '/',
              dataUrl: 'data:image/jpeg;base64,/9j/',
              width: 1280,
              height: 800,
              capturedAt: '2026-04-12T10:00:00Z',
              cached: true,
            },
          });
        case '/site-checks/sites/public/aeo':
          return of({
            aeo: {
              siteId: 'public',
              siteName: site.name,
              siteUrl: site.address,
              overallScore: 80,
              seoScore: 82,
              aeoScore: 78,
              checkedAt: '2026-04-12T10:00:00Z',
              signals: [],
              crawlers: [],
              quickWins: [],
              llmsTxt: { present: false, url: site.address + '/llms.txt', suggestedContent: '' },
              sitemap: { present: true, url: site.address + '/sitemap.xml' },
              metadata: { hasCanonical: true, imagesMissingAlt: 0, staleDateMentions: [] },
              structuredData: {
                detectedTypes: [],
                missingRecommendedTypes: [],
                hasOrganization: false,
                hasWebSite: false,
                hasFaqPage: false,
                suggestedJsonLd: '',
              },
            },
          });
        case '/site-checks/sites/public/design':
          return of({ design: { siteId: 'public', siteName: site.name, siteUrl: site.address, current: null, versions: [] } });
        case '/site-drafts/sites/dev/history':
          return of({ entries: [] });
        case '/site-drafts/sites/dev/categories':
          return of({ categories: [] });
        default:
          throw new Error('Unexpected request: ' + path);
      }
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'project/marketing-os',
            children: ['sites/:siteId/pages/:pageId', 'sites/:siteId', 'sites'].map((path) => ({
              path,
              component: MarketingOsWebsitesAuditComponent,
              runGuardsAndResolvers: 'paramsOrQueryParamsChange' as const,
              canDeactivate: [(component: MarketingOsWebsitesAuditComponent | null) => component?.canLeave() ?? true],
            })),
          },
        ]),
        { provide: MarketingOsService, useValue: { session, get, post, failure: (_: unknown, message: string) => ({ message, status: 0 }) } },
      ],
    });
  });

  it('lists approved sites and routes pending reviews to their assigned development page', async () => {
    await show('?project=example');
    expect(find('open')?.getAttribute('href')).toBe(base + '/public?project=example');
    expect(document.querySelectorAll('[data-testid="sites-open"]')).toHaveLength(1);
    expect(find('review')?.getAttribute('href')).toBe(base + '/dev/edit/12?project=example&type=page&review=a');
    expect(get).not.toHaveBeenCalledWith('/site-checks/sites/dev');
  });

  it('opens a real finding position including zero, preserves the project and checks later development pages by path', async () => {
    await show('/public/pages/0' + query);
    expect(get).toHaveBeenCalledWith('/site-checks/checks/' + id + '/findings/title-missing', { after: '-1' });
    expect(find('page-report')?.textContent).toContain('<h1>Example</h1>');
    expect(find('implement')?.getAttribute('href')).toBe(base + '/dev/edit/12' + query + '&type=page&finding=0&fromSite=public');
    expect(find('implement')?.textContent).toContain('Review a fix with Website Bot');
    expect(post).not.toHaveBeenCalled();
  });

  it('refuses a check from another website before loading any findings', async () => {
    result = { ...check, siteId: 'different' };
    await show('/public/pages/0' + query);
    expect(find('report-retry')).toBeTruthy();
    expect(get).not.toHaveBeenCalledWith('/site-checks/checks/' + id + '/findings');
    expect(find('implement')).toBeNull();
  });

  it('does not offer a draft for an unrelated origin with the same path', async () => {
    url = 'https://other.example/news/';
    await show('/public/pages/0' + query);
    expect(find('implement')).toBeNull();
    expect(find('brief')).toBeTruthy();
    expect(get.mock.calls.some(([path]) => path.endsWith('/items'))).toBe(false);
  });

  it('allows manual implementation without assignment and never requests development data', async () => {
    sites = [{ ...site, draftSiteId: undefined }];
    await show('/public/pages/0' + query);
    expect(find('brief')).toBeTruthy();
    expect(get.mock.calls.some(([path]) => path.startsWith('/site-drafts'))).toBe(false);
  });

  it('does not expose privileged controls to viewers', async () => {
    session.set({ role: 'viewer', features: { siteEditor: false, siteAudit: true } });
    await show('/public?project=example');
    expect(find('run')).toBeNull();
    expect(find('pages')).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });

  it('does not allow another manager to stop an audit', async () => {
    running = { ...check, status: 'running', result: null, yours: false };
    await show('/public');
    expect(find('running')).toBeTruthy();
    expect(find('stop')).toBeNull();
  });

  it('stops only the current audit and reads back its state', async () => {
    running = { ...check, status: 'running', result: null, yours: true };
    post.mockImplementationOnce(() => {
      running = null;
      return of({ check: { ...check, status: 'stopped' } });
    });
    await show('/public');
    await click('stop');
    expect(post).toHaveBeenCalledWith('/site-checks/checks/' + id + '/stop', {});
    expect(find('running')).toBeNull();
    expect(find('run')).toBeTruthy();
  });

  it('uses the specified audit for a shared full report', async () => {
    await show('/public?project=example&panel=health&check=' + id);
    expect(get).toHaveBeenCalledWith('/site-checks/checks/' + id);
    expect(find('plan')?.textContent).toContain('100 projected');
    await click('plan-brief');
    expect(find('brief-text')?.querySelector('textarea')?.value).toContain(url);
  });

  it('distinguishes template and page changes for the same rule through selection and handoff', async () => {
    fixes = [{ ...fix, id: 'template', shared: true, pages: 21 }, fix];
    await show('/public?project=example&panel=health');
    const template = 'Missing title (shared fix, 21 pages)';
    const page = 'Missing title (page edits, 1 page)';
    expect(find('plan')?.textContent).toContain(template);
    expect(find('plan')?.textContent).toContain(page);
    await click('compare');
    expect(find('select-fix')?.textContent).toContain(template);
    find('select-fix')?.querySelector('input')?.click();
    harness.detectChanges();
    await click('plan-brief');
    const text = find('brief-text')?.querySelector('textarea')?.value;
    expect(text).toContain(page);
    expect(text).not.toContain(template);
  });

  it('keeps the projection and brief in sync with selected recommendations', async () => {
    await show('/public?project=example&panel=health');
    await click('compare');
    expect(find('plan')?.textContent).toContain(url);
    const field = find('select-fix')?.querySelector('input');
    if (!field) throw new Error('Missing fix checkbox');
    field.click();
    harness.detectChanges();
    expect(find('plan')?.textContent).toContain('50 projected');
    expect(find('plan-brief')?.querySelector('button')?.disabled).toBe(true);
    field.click();
    harness.detectChanges();
    expect(find('plan')?.textContent).toContain('100 projected');
    expect(find('plan-brief')?.querySelector('button')?.disabled).toBe(false);
  });

  it('opens the example finding from the coverage drawer', async () => {
    await show('/public?project=example');
    await click('coverage');
    await click('coverage-finding');
    expect(find('review-finding')?.getAttribute('href')).toBe(base + '/public/pages/0' + query);
  });

  it('paginates only the assigned development website and links by item number', async () => {
    await show('/public?project=example&panel=pages');
    await click('pages-next');
    await click('pages-next');
    expect(get).toHaveBeenCalledWith('/site-drafts/sites/dev/items', { type: 'page', page: '2', search: '' });
    expect(find('edit-page')?.getAttribute('href')).toBe(base + '/dev/edit/12?project=example&type=page&fromSite=public');
    expect(find('pages-next')?.querySelector('button')?.disabled).toBe(true);
  });

  it('prevents duplicate starts and reuses the request ID after an uncertain response', async () => {
    const pending = new Subject<unknown>();
    post.mockReturnValueOnce(pending).mockReturnValueOnce(throwError(() => new Error('offline')));
    await show('/public');
    await click('run');
    expect(find('start')).not.toBeNull();
    await click('cancel');
    expect(post).not.toHaveBeenCalled();
    await click('run');
    await click('start');
    await click('run');
    expect(post).toHaveBeenCalledTimes(1);
    pending.error(new Error('offline'));
    harness.detectChanges();
    await click('run');
    await click('start');
    expect(post.mock.calls[1]).toEqual(post.mock.calls[0]);
    expect(post).toHaveBeenCalledWith('/site-checks/sites/public', { requestId: expect.stringMatching(/^[\da-f-]{36}$/) });
  });

  it('opens coverage and asks the server to filter unchecked URLs', async () => {
    await show('/public?panel=health');
    await click('coverage');
    expect(find('drawer')?.textContent).toContain(url);
    await click('unread');
    expect(get).toHaveBeenCalledWith('/site-checks/checks/' + id + '/addresses', { unread: '1', after: '-1' });
    expect(find('drawer')?.textContent).toContain('No matching URLs');
  });

  it('links the findings drawer to the exact report with the project intact', async () => {
    await show('/public?project=example&panel=health');
    await click('group');
    expect(find('review-finding')?.getAttribute('href')).toBe(base + '/public/pages/0' + query);
  });

  it('projects only selected repairs, preserves small percentages and flattens quoted lines', () => {
    const score = check.result!.score;
    expect(projectedScore(score, [])).toBe(50);
    expect(projectedScore(score, [fix])).toBe(100);
    expect(projectedScore({ ...score, score: null }, [fix])).toBeNull();
    expect(topicShare({ id: 'titles', state: 'measured', atLeast: false, total: 10000, pages: 1 })).toBe('<0.1%');
    expect(briefLine('one\nsecond\u202e line')).toBe('one second line');
  });

  it('loads the fifth site overview immediately even when the first four sites have active running audits and tears down polls on destroy', async () => {
    const fiveSites: AuditSite[] = [1, 2, 3, 4, 5].map((n) => ({
      id: `site-${n}`,
      address: `https://site-${n}.example`,
      name: `Site ${n}`,
      approved: true,
      canStart: true,
      canEdit: false,
      canPublish: false,
    }));
    sites = fiveSites;
    get.mockImplementation((path: string) => {
      if (path === '/site-checks/sites') return of({ sites: fiveSites });
      const match = /^\/site-checks\/sites\/(site-\d)$/.exec(path);
      if (match) {
        const currentSite = fiveSites.find((s) => s.id === match[1])!;
        const idx = Number(match[1].split('-')[1]);
        const activeCheck: AuditCheck | null =
          idx <= 4 ? { ...check, id: `run-${idx}`, siteId: currentSite.id, home: currentSite.address, status: 'running' } : null;
        return of({
          site: currentSite,
          approved: true,
          canStart: true,
          pageLimit: 200,
          role: 'admin',
          last: { ...check, siteId: currentSite.id, home: currentSite.address },
          running: activeCheck,
        });
      }
      if (path.endsWith('/preview')) return of({ preview: null });
      return of({});
    });

    vi.useFakeTimers();
    try {
      await show('');
      expect(get).toHaveBeenCalledWith('/site-checks/sites/site-5');
      expect(document.body.textContent).toContain('Site 5');
      const callsBeforeDestroy = get.mock.calls.filter((c) => c[0] === '/site-checks/sites/site-1').length;
      harness.fixture.destroy();
      await vi.advanceTimersByTimeAsync(15_000);
      const callsAfterDestroy = get.mock.calls.filter((c) => c[0] === '/site-checks/sites/site-1').length;
      expect(callsAfterDestroy).toBe(callsBeforeDestroy);
    } finally {
      vi.useRealTimers();
    }
  });

  it('guards query-only navigation for dirty/saving Composer and keeps Composer mounted with receipt handling if background audit polling fails', async () => {
    const overviewStream = new Subject<unknown>();
    const createStream = new Subject<unknown>();
    const originalGet = get.getMockImplementation()!;
    get.mockImplementation((path: string, params?: Record<string, string>) => {
      if (path === '/site-checks/sites/public') return overviewStream;
      return originalGet(path, params);
    });
    post.mockImplementation((path: string) => {
      if (path === '/site-drafts/sites/dev/create') return createStream;
      return of({});
    });

    await show('/public?panel=pages');
    overviewStream.next({ site, approved: true, canStart: true, pageLimit: 200, role: 'admin', last: check, running: null });
    harness.detectChanges();

    // Open New Page Composer and type unsaved title
    const newPageBtn = document.querySelector<HTMLButtonElement>('[data-testid="sites-new-page"] button');
    expect(newPageBtn).not.toBeNull();
    newPageBtn!.click();
    harness.detectChanges();

    const composerHost = document.querySelector('lfx-website-composer');
    expect(composerHost).not.toBeNull();
    const titleInput = document.querySelector<HTMLInputElement>('[data-testid="composer-title"] input')!;
    titleInput.value = 'Unsaved Guarded Title';
    titleInput.dispatchEvent(new Event('input'));
    harness.detectChanges();

    // Attempt query-only navigation (e.g. Browser Back changing ?check=): canDeactivate must fire and open masked Discard modal
    const router = TestBed.inject(Router);
    const navPromise = router.navigateByUrl(base + '/public?panel=pages&check=other-check');
    await Promise.resolve();
    harness.detectChanges();

    const stayBtn = document.querySelector<HTMLButtonElement>('[data-testid="composer-leave-stay"] button');
    expect(stayBtn).not.toBeNull();
    expect(stayBtn!.closest('[data-dd-privacy="mask"]')?.getAttribute('data-dd-action-name')).toBe('Marketing OS website discard confirm');
    stayBtn!.click();
    harness.detectChanges();
    expect(await navPromise).toBe(false);
    expect(document.querySelector('lfx-website-composer')).toBe(composerHost);

    // Start pending save -> query-only navigation is blocked while busy, AND background audit poll failure keeps the SAME Composer mounted
    (document.querySelector('[data-testid="composer-save-draft"] button') as HTMLButtonElement).click();
    harness.detectChanges();
    expect(await router.navigateByUrl(base + '/public?panel=pages&check=another-check')).toBe(false);

    overviewStream.error(new Error('background audit poll failed'));
    harness.detectChanges();
    expect(document.querySelector('lfx-website-composer')).toBe(composerHost);
    expect((document.querySelector('[data-testid="composer-title"] input') as HTMLInputElement).value).toBe('Unsaved Guarded Title');

    // Pending save still completes and records the receipt cleanly
    createStream.next({
      item: {
        id: 777,
        type: 'page',
        status: 'draft',
        title: 'Unsaved Guarded Title',
        slug: 'unsaved-guarded-title',
        path: '/unsaved-guarded-title/',
        link: 'https://dev.example/unsaved-guarded-title/',
        modifiedAt: '2027-01-02T10:00:00Z',
        version: 'b'.repeat(64),
      },
    });
    createStream.complete();
    harness.detectChanges();
    expect(document.querySelector('[data-testid="composer-receipt"]')?.textContent).toContain('Saved draft');
  });

  it('keeps Design System mounted across audit poll failures/retries and guards tab navigation during pending saves and dirty edits', async () => {
    const overviewStream1 = new Subject<unknown>();
    const overviewStream2 = new Subject<unknown>();
    const saveStream = new Subject<unknown>();
    let overviewCalls = 0;
    const designPayload = {
      siteId: site.id,
      siteName: site.name,
      siteUrl: site.address,
      current: {
        version: 1,
        source: 'extracted',
        summary: 'Initial v1',
        updatedBy: 'admin',
        updatedAt: '2027-01-01T09:00:00Z',
        sourceUrl: site.address,
        content: {
          colors: [{ name: 'Primary', value: '#051545', role: 'Primary' }],
          fonts: [{ name: 'Inter', family: 'Inter', role: 'Body' }],
          typeScale: [],
          spacing: [],
          containerMaxWidth: '1200px',
          buttons: [],
          cards: [],
          patterns: [],
          logos: [],
          mediaAssets: [],
          layouts: [],
          voiceAndTone: 'Initial Voice',
          voiceAttributes: [],
          writingStyle: 'Initial Style',
        },
      },
      versions: [{ version: 1, source: 'extracted', summary: 'Initial v1', updatedBy: 'admin', updatedAt: '2027-01-01T09:00:00Z', sourceUrl: site.address }],
    };

    const originalGet = get.getMockImplementation()!;
    get.mockImplementation((path: string, params?: Record<string, string>) => {
      if (path === `/site-checks/sites/${site.id}`) return (++overviewCalls === 1 ? overviewStream1 : overviewStream2).asObservable();
      if (path === `/site-checks/sites/${site.id}/design`) return of({ design: designPayload });
      if (path.includes('/media')) return of({ rows: [], more: false });
      return originalGet(path, params);
    });
    post.mockImplementation((path: string) => {
      if (path === `/site-checks/sites/${site.id}/design/save`) return saveStream.asObservable();
      return of({});
    });

    await show('/public?panel=design');
    overviewStream1.next({ site, approved: true, canStart: true, pageLimit: 200, role: 'admin', last: check, running: null });
    harness.detectChanges();

    const designHost = document.querySelector('lfx-website-design-system');
    expect(designHost).not.toBeNull();

    // Open Edit Tokens, type an edit, and start a delayed save
    (document.querySelector('[data-testid="design-edit-btn"] button') as HTMLButtonElement).click();
    harness.detectChanges();
    const voiceInput = document.querySelector<HTMLTextAreaElement>('[data-testid="design-edit-voice"] textarea')!;
    voiceInput.value = 'Updated Design Voice';
    voiceInput.dispatchEvent(new Event('input'));
    harness.detectChanges();

    (document.querySelector('[data-testid="design-save-btn"] button') as HTMLButtonElement).click();
    harness.detectChanges();

    // Background audit poll fails and user clicks Try again -> SAME Design System instance stays mounted & save stays alive
    overviewStream1.error(new Error('audit poll dropped'));
    harness.detectChanges();
    expect(document.querySelector('lfx-website-design-system')).toBe(designHost);
    const retryBtn = document.querySelector<HTMLButtonElement>('[data-testid="sites-overview-retry"] button');
    expect(retryBtn).not.toBeNull();
    retryBtn!.click();
    harness.detectChanges();
    expect(document.querySelector('lfx-website-design-system')).toBe(designHost);

    // Tab switch (?panel=pages) is blocked while save is pending
    const router = TestBed.inject(Router);
    expect(await router.navigateByUrl(base + '/public?panel=pages')).toBe(false);
    expect(document.querySelector('lfx-website-design-system')).toBe(designHost);

    // Complete delayed save -> version updates to v2 without cancellation
    saveStream.next({ design: { ...designPayload, current: { ...designPayload.current, version: 2 } } });
    saveStream.complete();
    harness.detectChanges();
    expect(document.querySelector('[data-testid="design-notice"]')?.textContent).toContain('version 2');

    // Reopen Edit Tokens and leave dirty -> tab switch prompts masked Discard modal
    (document.querySelector('[data-testid="design-edit-btn"] button') as HTMLButtonElement).click();
    harness.detectChanges();
    const voiceInput2 = document.querySelector<HTMLTextAreaElement>('[data-testid="design-edit-voice"] textarea')!;
    voiceInput2.value = 'Dirty Unsaved Voice';
    voiceInput2.dispatchEvent(new Event('input'));
    harness.detectChanges();

    const blockedNav = router.navigateByUrl(base + '/public?panel=pages');
    await Promise.resolve();
    harness.detectChanges();
    const stayBtn = document.querySelector<HTMLButtonElement>('[data-testid="design-discard-stay"] button');
    expect(stayBtn).not.toBeNull();
    stayBtn!.click();
    harness.detectChanges();
    expect(await blockedNav).toBe(false);
    expect(document.querySelector('lfx-website-design-system')).toBe(designHost);

    // Confirming Discard allows leaving to ?panel=pages
    const confirmNav = router.navigateByUrl(base + '/public?panel=pages');
    await Promise.resolve();
    harness.detectChanges();
    (document.querySelector('[data-testid="design-discard-confirm"] button') as HTMLButtonElement).click();
    harness.detectChanges();
    expect(await confirmNav).toBe(true);
  });
});
