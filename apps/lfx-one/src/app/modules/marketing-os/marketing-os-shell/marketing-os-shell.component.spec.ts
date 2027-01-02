// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MARKETING_OS_ACCOUNT_HEADER, MARKETING_OS_APPROVALS_REFRESH_MS } from '@lfx-one/shared/constants';
import { MarketingOsSession, MarketingOsSessionStatus } from '@lfx-one/shared/interfaces';
import { MarketingOsPlaybooksService } from '@services/marketing-os-playbooks.service';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';
import { EMPTY } from 'rxjs';
import { MarketingOsService } from '@services/marketing-os.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MARKETING_OS_ROUTES } from '../marketing-os.routes';
import { MarketingOsShellComponent } from './marketing-os-shell.component';

@Component({ selector: 'lfx-test-page', template: '<p data-testid="page-content"></p>' })
class PageComponent {}

describe('MarketingOsShellComponent', () => {
  const status = signal<MarketingOsSessionStatus>('idle');
  const session = signal<Partial<MarketingOsSession> | null>(null);
  const pendingCount = signal(0);
  const impersonating = signal(false);
  const projectUid = signal('project-a');
  const generation = signal(1);
  const marketingOs = { status, session, pendingCount, generation, open: vi.fn(), close: vi.fn(), loadApprovals: vi.fn(), checkAccess: vi.fn() };

  const show = async (path = 'chat') => {
    const harness = await RouterTestingHarness.create(`/marketing-os/${path}`);
    await harness.fixture.whenStable();
    const find = (id: string) => harness.routeNativeElement?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null;
    return { harness, find };
  };
  const ready = (features?: MarketingOsSession['features']) => {
    status.set('ready');
    session.set({ foundation: { id: 'tlf', name: 'Example Foundation' }, features });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    status.set('idle');
    session.set(null);
    pendingCount.set(0);
    impersonating.set(false);
    projectUid.set('project-a');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'marketing-os',
            component: MarketingOsShellComponent,
            children: [
              'chat',
              'approvals',
              'spaces/brand-manager',
              'spaces/agntcon-event',
              'spaces/new',
              'spaces/playbooks/start/:slug',
              'spaces/campaigns/:runId',
              'spaces/playbooks',
              'spaces/:spaceId',
              'spaces',
              'files',
              'admin/model-settings',
            ].map((path) => ({
              path,
              component: PageComponent,
            })),
          },
        ]),
        { provide: MarketingOsPlaybooksService, useValue: { overview: () => EMPTY } },
        { provide: MarketingOsSpacesService, useValue: { list: () => EMPTY } },
        { provide: MarketingOsService, useValue: marketingOs },
        { provide: ProjectContextService, useValue: { activeContextUid: projectUid, activeContext: signal({ name: 'Example' }) } },
        { provide: UserService, useValue: { impersonating } },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it.each([
    ['admin', true, true],
    ['admin', false, false],
    ['admin', undefined, false],
    ['marketing_admin', true, false],
    ['viewer', true, false],
  ] as const)('opens model settings only for enabled administrators (%s, %s)', async (role, modelSettings, permitted) => {
    status.set('ready');
    session.set({ role, features: { modelSettings } });
    const { find } = await show('admin/model-settings');
    expect(!!find('page-content')).toBe(permitted);
    expect(!!find('marketing-os-models-unavailable')).toBe(!permitted);
  });

  it('opens the session of the active project, and of the next one when it changes', async () => {
    const { harness, find } = await show();
    expect(marketingOs.open).toHaveBeenCalledExactlyOnceWith('project-a');
    expect(find('marketing-os-loading')).not.toBeNull();

    projectUid.set('project-b');
    await harness.fixture.whenStable();
    expect(marketingOs.open).toHaveBeenLastCalledWith('project-b');
  });

  it.each([
    ['denied', 'marketing-os-denied'],
    ['unavailable', 'marketing-os-unavailable'],
    ['error', 'marketing-os-error'],
  ] as const)('shows the %s state without any page', async (state, id) => {
    status.set(state);
    const { find } = await show();
    expect(find(id)).not.toBeNull();
    expect(find('page-content')).toBeNull();
  });

  it('takes the page away when access ends', async () => {
    ready();
    const { harness, find } = await show();
    expect(find('page-content')).not.toBeNull();
    status.set('denied');
    session.set(null);
    await harness.fixture.whenStable();
    expect(find('page-content')).toBeNull();
    expect(find('marketing-os-denied')).not.toBeNull();
  });

  it('draws the page again for a new session, even one that opened before the page was drawn', async () => {
    ready();
    const { harness, find } = await show();
    const before = find('page-content');
    generation.update((value) => value + 1);
    await harness.fixture.whenStable();
    expect(find('page-content')).not.toBeNull();
    expect(find('page-content')).not.toBe(before);
  });

  it('checks the access when the person comes back to the page, until it closes', async () => {
    ready();
    const { harness } = await show();
    expect(marketingOs.checkAccess).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(marketingOs.checkAccess).toHaveBeenCalledTimes(2);

    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    hidden.mockRestore();
    expect(marketingOs.checkAccess).toHaveBeenCalledTimes(2);
    harness.fixture.destroy();
    window.dispatchEvent(new Event('focus'));
    expect(marketingOs.checkAccess).toHaveBeenCalledTimes(2);
  });

  it('leaves the canvas to the page: no tabs, no heading of its own', async () => {
    ready({ approvals: true });
    const { harness, find } = await show('approvals');
    expect(find('page-content')).not.toBeNull();
    expect(find('page-content')?.closest('[data-dd-privacy="mask"]')).toBe(find('marketing-os'));
    expect(find('page-content')?.closest('[data-dd-action-name]')?.getAttribute('data-dd-action-name')).toBe('Marketing OS workspace');
    expect(harness.routeNativeElement?.querySelector('[role="tab"], h1, header')).toBeNull();
  });

  it('says so on the address of a page the project has not turned on', async () => {
    ready({ approvals: false, brand: true });
    const { find } = await show('approvals');
    expect(find('page-content')).toBeNull();
    expect(find('marketing-os-page-unavailable')).not.toBeNull();
    expect(marketingOs.loadApprovals).not.toHaveBeenCalled();
  });

  it('closes only Brand Manager when the project has no Brand Book', async () => {
    ready({ brand: false });
    const { harness, find } = await show('spaces/brand-manager');
    expect(find('marketing-os-page-unavailable')).not.toBeNull();
    for (const path of ['files']) {
      await harness.navigateByUrl(`/marketing-os/${path}`);
      await harness.fixture.whenStable();
      expect(find('page-content')).not.toBeNull();
    }
  });

  it.each(['spaces', 'spaces/agntcon-event'])('preserves %s bookmarks for Brand Book readers after the session opens', async (path) => {
    const { harness, find } = await show(path + '?project=example');
    expect(find('page-content')).toBeNull();
    ready({ brand: true, spaces: true });
    session.update((value) => ({ ...value, role: 'viewer' }));
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/marketing-os/spaces/brand-manager?project=example');
    expect(find('page-content')).not.toBeNull();
  });

  it('opens Playbooks from the former event link for campaign managers when Spaces is enabled', async () => {
    ready({ spaces: true });
    session.update((value) => ({ ...value, role: 'marketing_admin' }));
    const { find } = await show('spaces/agntcon-event?project=example');
    expect(TestBed.inject(Router).url).toBe('/marketing-os/spaces/playbooks?project=example');
    expect(find('page-content')).not.toBeNull();
  });

  it.each(['spaces', 'spaces/new', 'spaces/playbooks', 'spaces/playbooks/start/event-launch-campaign', 'spaces/campaigns/a'])(
    'requires enabled Spaces access at %s (independent of playbooks flag)',
    async (path) => {
      ready({ spaces: true });
      session.update((value) => ({ ...value, role: 'viewer' }));
      const { harness, find } = await show(path);
      expect(find('page-content')).toBeNull();
      session.set({ role: 'admin', features: { playbooks: true } });
      await harness.fixture.whenStable();
      expect(find('page-content')).toBeNull();
      session.set({ role: 'marketing_admin', features: { spaces: true } });
      await harness.fixture.whenStable();
      expect(find('page-content')).not.toBeNull();
    }
  );

  it('keeps the pending count current and stops when the page closes', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    ready({ approvals: true });
    const { harness } = await show();
    expect(marketingOs.loadApprovals).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(MARKETING_OS_APPROVALS_REFRESH_MS);
    expect(marketingOs.loadApprovals).toHaveBeenCalledTimes(2);

    harness.fixture.destroy();
    vi.advanceTimersByTime(MARKETING_OS_APPROVALS_REFRESH_MS);
    expect(marketingOs.loadApprovals).toHaveBeenCalledTimes(2);
    expect(marketingOs.close).toHaveBeenCalled();
  });

  it('opens nothing while viewing as someone else', async () => {
    impersonating.set(true);
    const { find } = await show();
    expect(marketingOs.open).not.toHaveBeenCalled();
    expect(find('marketing-os-impersonating')).not.toBeNull();
    expect(find('page-content')).toBeNull();
  });
});

/** The real pages and the real service, so every request they make is seen. */
describe('MarketingOsShellComponent, moving to a page that is turned off', () => {
  const open = async (features: MarketingOsSession['features'], role: MarketingOsSession['role'] = 'viewer') => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'marketing-os', children: MARKETING_OS_ROUTES.map((route) => ({ ...route, canActivate: [] })) }]),
        { provide: ProjectContextService, useValue: { activeContextUid: signal('project-a') } },
        { provide: UserService, useValue: { impersonating: signal(false), user: signal(null) } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/marketing-os/files');
    http
      .expectOne('/api/marketing-os/projects/project-a/session')
      .flush({ foundation: { id: 'tlf', name: 'Example Foundation' }, role, features }, { headers: { [MARKETING_OS_ACCOUNT_HEADER]: 'account-a' } });
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('[data-testid="marketing-os-files-preview"]')).not.toBeNull();
    const go = async (path: string) => {
      await harness.navigateByUrl(`/marketing-os/${path}`);
      await harness.fixture.whenStable();
    };
    const unavailable = () => harness.routeNativeElement?.querySelector('[data-testid="marketing-os-page-unavailable"]') ?? null;
    const adminUnavailable = () => harness.routeNativeElement?.querySelector('[data-testid="marketing-os-admin-unavailable"]') ?? null;
    return { go, unavailable, adminUnavailable, requests: (part: string) => http.match(({ url }) => url.includes(part)) };
  };

  it.each([{ plans: false }, {}])('blocks a direct Plans link without a grant (%j)', async (features) => {
    const { go, unavailable, requests } = await open(features);
    await go('plans');
    expect(unavailable()).not.toBeNull();
    expect(requests('/plans')).toHaveLength(0);
  });

  it.each([
    ['false', { approvals: false, brand: false }],
    ['missing', { approvals: false }],
  ])('never asks for the Brand Book when the feature is %s', async (_name, features) => {
    const { go, unavailable, requests } = await open(features);
    await go('spaces/brand-manager');
    expect(unavailable()).not.toBeNull();
    await go('files');
    await go('brand-book');
    expect(unavailable()).not.toBeNull();
    expect(requests('/brand-book')).toEqual([]);
  });

  it('asks for the Brand Book once when it is turned on', async () => {
    const { go, unavailable, requests } = await open({ approvals: false, brand: true });
    await go('spaces/brand-manager');
    expect(unavailable()).toBeNull();
    expect(requests('/brand-book')).toHaveLength(1);
  });

  it('reuses the shell’s in-flight Inbox requests and refreshes both sources on return', async () => {
    const { go, unavailable, requests } = await open({ approvals: true, brand: true });
    const [approvals] = requests('/approvals');
    const [brand] = requests('/brand-book');
    await go('approvals');
    expect(unavailable()).toBeNull();
    expect(requests('/approvals')).toEqual([]);
    expect(requests('/brand-book')).toEqual([]);
    approvals.flush({ approvals: [] });
    brand.flush({ canManage: false, revisions: [] });
    await go('files');
    await go('approvals');
    expect(requests('/approvals')).toHaveLength(1);
    expect(requests('/brand-book')).toHaveLength(1);
  });

  it.each([
    ['false', { approvals: false, brand: true }],
    ['missing', { brand: true }],
    ['missing with every other feature', undefined],
  ])('never asks for approvals when the feature is %s', async (_name, features) => {
    const { go, unavailable, requests } = await open(features);
    await go('approvals');
    expect(unavailable()).not.toBeNull();
    expect(requests('/approvals')).toEqual([]);
  });

  it('refuses marketing_admin on admin-only routes like Credentials with generic Admin denial copy', async () => {
    const { go, adminUnavailable, requests } = await open({ approvals: true, brand: true, modelSettings: true, usage: true }, 'marketing_admin');
    await go('admin/credentials');
    expect(adminUnavailable()).not.toBeNull();
    expect(requests('/admin/controls/credentials')).toEqual([]);
  });
});
