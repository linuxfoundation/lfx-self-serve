// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CanDeactivateFn, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MARKETING_OS_PAGES } from '@lfx-one/shared/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MARKETING_OS_ROUTES } from './marketing-os.routes';

/** The shell while the session opens, or once it was refused: there is no outlet, so no page. */
@Component({ selector: 'lfx-test-closed-shell', template: '<p>Closed</p>' })
class ClosedShellComponent {}

@Component({ selector: 'lfx-test-elsewhere', template: '' })
class ElsewhereComponent {}

@Component({ selector: 'lfx-test-chat-setup', template: '' })
class ChatSetupComponent {
  public readonly canLeave = vi.fn((backToBook: boolean) => backToBook);
}

describe('MARKETING_OS_ROUTES', () => {
  const brandBook = MARKETING_OS_ROUTES[0].children?.find((route) => route.path === 'spaces/brand-manager');
  const guard = brandBook?.canDeactivate?.[0] as CanDeactivateFn<{ canLeave: () => boolean } | null>;
  const ask = (component: { canLeave: () => boolean } | null) => guard(component, null!, null!, null!);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'marketing-os',
            component: ClosedShellComponent,
            children: [
              { path: 'spaces/brand-manager', component: ElsewhereComponent, canDeactivate: brandBook?.canDeactivate },
              ...(MARKETING_OS_ROUTES[0].children ?? []).filter((route) => route.redirectTo !== undefined),
            ],
          },
          { path: 'elsewhere', component: ElsewhereComponent },
        ]),
      ],
    });
  });

  it('opens the Inbox by its name too', () => {
    expect(MARKETING_OS_ROUTES[0].children?.find((route) => route.path === 'inbox')?.redirectTo).toBe('approvals');
  });

  it.each([
    'chat',
    'plans',
    'spaces/brand-manager',
    'spaces/new',
    'spaces/playbooks/start/:slug',
    'artifacts',
    'artifacts/:artifactId',
    'presentations/:deckId',
  ])('defers project switches on %s until the page allows leaving', (path) => {
    const route = MARKETING_OS_ROUTES[0].children?.find((item) => item.path === path);
    expect(route?.data?.['deferProjectSwitch']).toBe(true);
    const leave = route?.canDeactivate?.[0] as CanDeactivateFn<{ canLeave: () => boolean } | null>;
    expect(leave({ canLeave: () => false }, null!, null!, null!)).toBe(false);
    expect(leave({ canLeave: () => true }, null!, null!, null!)).toBe(true);
    expect(leave(null, null!, null!, null!)).toBe(true);
  });

  it('only treats the same project’s Brand Book as a return to an edited chat setup', async () => {
    const chat = MARKETING_OS_ROUTES[0].children?.find((route) => route.path === 'chat');
    const router = TestBed.inject(Router);
    router.resetConfig([
      {
        path: 'marketing-os',
        children: [
          { path: 'chat', component: ChatSetupComponent, canDeactivate: chat?.canDeactivate },
          { path: 'spaces/brand-manager', component: ElsewhereComponent },
          { path: 'approvals', component: ElsewhereComponent },
        ],
      },
    ]);
    const harness = await RouterTestingHarness.create();
    const start = '/marketing-os/chat?project=example';
    const setup = await harness.navigateByUrl(start, ChatSetupComponent);
    await harness.navigateByUrl('/marketing-os/approvals?project=example');
    expect(router.url).toBe(start);
    await harness.navigateByUrl('/marketing-os/spaces/brand-manager?project=other');
    expect(router.url).toBe(start);
    await harness.navigateByUrl('/marketing-os/spaces/brand-manager?project=example', ElsewhereComponent);
    expect(setup.canLeave.mock.calls).toEqual([[false], [false], [true]]);
  });

  it('has a page for each address in the sidebar', async () => {
    const paths = (MARKETING_OS_ROUTES[0].children ?? []).flatMap((route) => {
      if (!route.loadComponent) return [];
      const own = route.path ? [route.path] : [];
      const nested = (route.children ?? []).filter((child) => child.loadComponent && child.path).map((child) => `${route.path}/${child.path}`);
      return [...own, ...nested];
    });
    // The document index opens from Files, without adding another primary destination.
    expect(paths?.filter((path) => !path?.includes(':')).sort()).toEqual([...MARKETING_OS_PAGES.map(({ page }) => page), 'artifacts'].sort());
    const load = async (path: string) => {
      const route = MARKETING_OS_ROUTES[0].children?.find((item) => item.path === path);
      return ((await route?.loadComponent?.()) as { name: string } | undefined)?.name;
    };
    expect(await load('spaces/brand-manager')).toContain('MarketingOsBrandBookComponent');
    expect(await load('spaces')).toContain('MarketingOsSpacesComponent');
    expect(await load('spaces/new')).toContain('MarketingOsSpaceCreateComponent');
    expect(await load('spaces/playbooks')).toContain('MarketingOsSpacesComponent');
    expect(await load('spaces/playbooks/start/:slug')).toContain('MarketingOsSpaceCreateComponent');
    expect(await load('spaces/:spaceId')).toContain('MarketingOsSpaceShellComponent');
    expect(await load('spaces/campaigns/:runId')).toContain('MarketingOsCampaignWorkspaceComponent');
    expect(await load('files')).toContain('MarketingOsFilesComponent');
    for (const path of ['artifacts', 'artifacts/:artifactId', 'presentations/:deckId']) {
      expect(await load(path)).toContain('MarketingOsArtifactsComponent');
    }
  });

  it.each(['brand-book'])('sends /%s to Brand Manager with its query', async (path) => {
    await RouterTestingHarness.create(`/marketing-os/${path}?project=example`);
    expect(TestBed.inject(Router).url).toBe('/marketing-os/spaces/brand-manager?project=example');
  });

  it('asks an open Brand Book before it is left', () => {
    const canLeave = vi.fn(() => false);
    expect(ask({ canLeave })).toBe(false);
    expect(canLeave).toHaveBeenCalledTimes(1);
  });

  it('lets a person leave a linked Brand Book that is loading, denied or unavailable', async () => {
    expect(ask(null)).toBe(true);
    const harness = await RouterTestingHarness.create('/marketing-os/spaces/brand-manager');
    await harness.navigateByUrl('/elsewhere');
    expect(TestBed.inject(Router).url).toBe('/elsewhere');
  });
});
