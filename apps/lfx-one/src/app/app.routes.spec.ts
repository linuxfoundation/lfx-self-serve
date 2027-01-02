// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, inject, PLATFORM_ID, REQUEST_CONTEXT, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  ActivatedRouteSnapshot,
  CanActivateFn,
  provideRouter,
  RedirectFunction,
  Router,
  RouterStateSnapshot,
  UrlSegment,
  UrlTree,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { DEFER_WRITER_GRANTS_ROUTE_DATA_KEY, HEALTH_METRICS_TABS, ORG_LENS_URL_ROOT, ORG_SEGMENT_PARAM } from '@lfx-one/shared/constants';
import { Lens } from '@lfx-one/shared/interfaces';
import { describe, expect, it, vi } from 'vitest';

import { routes } from './app.routes';
import { OrgAuditLogComponent } from './modules/dashboards/org/org-audit-log/org-audit-log.component';
import { OrgRollUpUnavailableComponent } from './modules/dashboards/org/org-rollup-unavailable/org-rollup-unavailable.component';
import { HealthMetricsTrainingComponent } from './modules/dashboards/health-metrics-training/health-metrics-training.component';
import { MyNewsletterFoundationsComponent } from './modules/newsletters/my-newsletter-foundations/my-newsletter-foundations.component';
import { MyNewslettersComponent } from './modules/newsletters/my-newsletters/my-newsletters.component';
import { NewsletterSharePreviewComponent } from './modules/newsletters/newsletter-share-preview/newsletter-share-preview.component';
import { NEWSLETTER_ROUTES } from './modules/newsletters/newsletters.routes';
import { EventRegisterComponent } from './modules/events/event-register/event-register.component';
import { PublicEventPageComponent } from './modules/events/public-event/public-event-page/public-event-page.component';
import { VoteDetailComponent } from './modules/votes/vote-detail/vote-detail.component';
import { authGuard } from './shared/guards/auth.guard';
import { eventRegisterLookGuard } from './shared/guards/event-register-look.guard';
import { lensRedirectGuard } from './shared/guards/lens-redirect.guard';
import { meetupsLensGuard } from './shared/guards/meetups-lens.guard';
import { myEventsRequestLensGuard } from './shared/guards/my-events-request-lens.guard';
import { openprofileMeLensGuard } from './shared/guards/openprofile-me-lens.guard';
import { newsletterAccessGuard } from './shared/guards/newsletter-access.guard';
import { orgAuditLogAccessGuard } from './shared/guards/org-audit-log-access.guard';
import { orgAuditLogFlagGuard } from './shared/guards/org-lens-flag.guard';
import { orgRollUpSingleOrgPageGuard } from './shared/guards/org-rollup-single-org-page.guard';
import { orgRollUpUnavailablePageGuard } from './shared/guards/org-rollup-unavailable-page.guard';
import { newsletterAnonymousSsrMatchGuard } from './shared/guards/newsletter-anonymous-ssr-match.guard';
import { projectQueryParamGuard } from './shared/guards/project-query-param.guard';
import { votePermalinkMatchGuard } from './shared/guards/vote-permalink-match.guard';
import { voteAnonymousSsrMatchGuard } from './shared/guards/vote-anonymous-ssr-match.guard';
import { voteTokenMatchGuard } from './shared/guards/vote-token-match.guard';
import { AccountContextService } from './shared/services/account-context.service';
import { LensService } from './shared/services/lens.service';
import { OrgLensViewModeService } from './shared/services/org-lens-view-mode.service';
import { OrgRoleGrantsService } from './shared/services/org-role-grants.service';

import type { Route } from '@angular/router';

function findRoute(tree: Route[], path: string): Route | undefined {
  for (const route of tree) {
    if (route.path === path) return route;
    const nested = route.children ? findRoute(route.children, path) : undefined;
    if (nested) return nested;
  }
  return undefined;
}

// The authenticated shell: the pathless route that hosts every logged-in page. Top-level chrome-less routes (such as
// the login-free vote link) are mounted before it, so it is not `routes[0]`.
const shellRoute = routes.find((route) => route.path === '' && !!route.children)!;

// The flag decides legacy page vs outlet inside the gate (its own spec); this pins the child routes.
describe('Health Metrics routes', () => {
  const healthMetrics = findRoute(routes, 'foundation/health-metrics');

  it('gives every tab in the bar a child route under the gate', () => {
    const childPaths = (healthMetrics?.children ?? []).map((child) => child.path);

    expect(childPaths).toEqual(HEALTH_METRICS_TABS.map((tab) => tab.route));
  });

  it('lazy-loads the Training page on its route', async () => {
    const training = healthMetrics?.children?.find((child) => child.path === 'training');

    expect(training?.title).toBe('Health Metrics — Training');
    expect(await training?.loadComponent?.()).toBe(HealthMetricsTrainingComponent);
  });
});

describe('Personal newsletter route isolation', () => {
  it('mounts the auth-only Me reader ahead of permalink and publisher matches', async () => {
    const children = shellRoute.children!;
    const personal = findRoute(routes, 'newsletters/my')!;
    expect(personal).toMatchObject({ pathMatch: 'full', title: 'Newsletters', data: { lens: 'me', preload: false }, canActivate: [authGuard] });
    expect(await personal.loadComponent!()).toBe(MyNewsletterFoundationsComponent);
    const foundation = findRoute(routes, 'newsletters/my/:foundationSlug')!;
    expect(foundation).toMatchObject({ title: 'Newsletters', data: { lens: 'me', preload: false }, canActivate: [authGuard] });
    expect(await foundation.loadComponent!()).toBe(MyNewslettersComponent);
    // Look these up in the shell: the signed-out share preview mounts its own top-level `newsletters/:projectSlug/:id`.
    for (const path of ['newsletters/:projectSlug/:id', 'newsletters']) {
      const later = children.find((route) => route.path === path)!;
      expect(children.indexOf(personal)).toBeLessThan(children.indexOf(later));
      expect(children.indexOf(foundation)).toBeLessThan(children.indexOf(later));
    }
    expect(NEWSLETTER_ROUTES.map((route) => route.path)).toEqual([
      '',
      'list',
      'create',
      ':projectUid/publications/create',
      ':projectUid/publications/:publicationUid/edit',
      ':projectUid/:id/edit',
      ':projectUid/:id/analytics',
    ]);
  });
  it('preserves reader and publisher guards', () => {
    expect(shellRoute.children!.find((route) => route.path === 'newsletters/:projectSlug/:id')?.canActivate).toEqual([authGuard]);
    expect(findRoute(routes, 'newsletters')?.canActivate).toEqual([lensRedirectGuard, projectQueryParamGuard]);
    for (const lens of ['foundation', 'project']) {
      expect(findRoute(routes, `${lens}/newsletters`)?.canActivate).toEqual([newsletterAccessGuard, projectQueryParamGuard]);
    }
    for (const route of NEWSLETTER_ROUTES.filter((route) => route.loadComponent)) {
      expect(route.canActivate).toEqual([authGuard, newsletterAccessGuard]);
    }
  });
});

describe('Newsletter share preview route (#4940)', () => {
  const preview = routes.find((route) => route.path === 'newsletters/:projectSlug/:id' && route.canMatch?.includes(newsletterAnonymousSsrMatchGuard))!;

  it('mounts the signed-out share preview ahead of the authenticated shell', async () => {
    expect(preview).toMatchObject({ pathMatch: 'full', canMatch: [newsletterAnonymousSsrMatchGuard] });
    expect(preview.canActivate).toBeUndefined();
    expect(routes.indexOf(preview)).toBeLessThan(routes.indexOf(shellRoute));
    expect(await preview.loadComponent!()).toBe(NewsletterSharePreviewComponent);
  });

  it('leaves the signed-in reader in the shell behind authGuard', () => {
    const reader = shellRoute.children!.find((route) => route.path === 'newsletters/:projectSlug/:id')!;
    expect(reader.canActivate).toEqual([authGuard]);
    expect(reader.canMatch).toBeUndefined();
  });
});

describe('Vote permalink route isolation', () => {
  const children = shellRoute.children!;
  const voteIdEntries = children.filter((route) => route.path === 'votes/:id');
  const flat = children.find((route) => route.path === 'votes')!;

  it('mounts the vote detail page as the only auth-only /votes/:id entry, ahead of the lens-redirected votes mount', async () => {
    expect(voteIdEntries).toHaveLength(1);
    const [page] = voteIdEntries;

    expect(await page.loadComponent!()).toBe(VoteDetailComponent);
    expect(children.indexOf(page)).toBeLessThan(children.indexOf(flat));
    expect(page).toMatchObject({ pathMatch: 'full', canMatch: [votePermalinkMatchGuard], canActivate: [authGuard] });
    expect(flat.canActivate).toEqual([lensRedirectGuard, projectQueryParamGuard]);
  });

  it('keeps the lens the user came from on the detail page — no lens data, no lens redirect', () => {
    const [page] = voteIdEntries;

    expect(page.data).toEqual({ preload: false });
    expect(page.canActivate).not.toContain(lensRedirectGuard);
  });

  it('leaves /votes/create to the votes module and matches a vote uid', () => {
    const segments = (id: string) => [new UrlSegment('votes', {}), new UrlSegment(id, {})];
    const [page] = voteIdEntries;
    expect(votePermalinkMatchGuard(page, segments('create'))).toBe(false);
    expect(votePermalinkMatchGuard(page, segments('3f2b6c1e-0000-4000-8000-000000000001'))).toBe(true);
  });
});

describe('Login-free vote link route (#4363)', () => {
  const tokenRoute = routes.find((route) => route.path === 'votes/:id')!;
  const segments = (...parts: string[]) => parts.map((part) => new UrlSegment(part, {}));
  const matchWith = (platformId: string, hash: string, parts: string[] = ['votes', 'abc123']) => {
    window.location.hash = hash;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: platformId }] });
    return TestBed.runInInjectionContext(() => voteTokenMatchGuard(tokenRoute, segments(...parts)) as boolean);
  };

  it('mounts a chrome-less top-level route before the authenticated shell', () => {
    expect(routes.indexOf(tokenRoute)).toBeGreaterThanOrEqual(0);
    expect(routes.indexOf(tokenRoute)).toBeLessThan(routes.indexOf(shellRoute));
    expect(tokenRoute).toMatchObject({ pathMatch: 'full', canMatch: [voteTokenMatchGuard] });
    expect(tokenRoute.canActivate).toBeUndefined();
    expect(tokenRoute.children).toBeUndefined();
  });

  it('matches only in the browser and only when the fragment carries vote_token', () => {
    expect(matchWith('browser', '#vote_token=synthetic')).toBe(true);
    expect(matchWith('browser', '#other=1&vote_token=synthetic')).toBe(true);
    expect(matchWith('browser', '')).toBe(false);
    expect(matchWith('browser', '#section')).toBe(false);
    expect(matchWith('server', '#vote_token=synthetic')).toBe(false);
    window.location.hash = '';
  });

  it('does not match the create segment', () => {
    expect(matchWith('browser', '#vote_token=synthetic', ['votes', 'create'])).toBe(false);
    window.location.hash = '';
  });

  it('renders the neutral page, not the authenticated shell, for an anonymous server render of /votes/:id', () => {
    const anonymousRoute = routes.find((route) => route.path === 'votes/:id' && route.canMatch?.includes(voteAnonymousSsrMatchGuard))!;
    expect(routes.indexOf(anonymousRoute)).toBeLessThan(routes.indexOf(shellRoute));

    const matches = (platformId: string, auth: unknown, parts = ['votes', 'abc123']) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          { provide: PLATFORM_ID, useValue: platformId },
          { provide: REQUEST_CONTEXT, useValue: auth === undefined ? null : { auth } },
        ],
      });
      return TestBed.runInInjectionContext(() => voteAnonymousSsrMatchGuard(anonymousRoute, segments(...parts)) as boolean);
    };

    expect(matches('server', { authenticated: false })).toBe(true);
    expect(matches('server', { authenticated: true })).toBe(false);
    expect(matches('server', undefined)).toBe(false);
    expect(matches('browser', { authenticated: false })).toBe(false);
    expect(matches('server', { authenticated: false }, ['votes', 'create'])).toBe(false);
  });

  it('leaves the authenticated permalink and presenter routes untouched', () => {
    const permalink = shellRoute.children!.find((route) => route.path === 'votes/:id')!;
    expect(permalink).toMatchObject({ canMatch: [votePermalinkMatchGuard], canActivate: [authGuard] });
    expect(findRoute(routes, 'votes/:id/present')?.canActivate).toContain(authGuard);
  });
});

@Component({ selector: 'lfx-route-sentinel', template: '{{ page }}' })
class RouteSentinelComponent {
  public readonly page = inject(ActivatedRoute).snapshot.data['page'];
}

describe('My Meetups routes', () => {
  const meetups = findRoute(routes, 'meetups');
  const legacyMeetups = findRoute(routes, 'me/meetups');

  it('guards the production meetup mount and keeps the full-match legacy redirect', () => {
    expect(meetups?.canActivate).toEqual([meetupsLensGuard]);
    expect(meetups?.loadChildren).toBeTypeOf('function');
    expect(legacyMeetups).toMatchObject({ redirectTo: 'meetups', pathMatch: 'full' });
  });

  for (const path of ['/meetups', '/me/meetups']) {
    it.each(['me', 'foundation', 'project', 'org'] as Lens[])(
      `retains query and fragment on ${path} from %s without a lens-prefixed rewrite or 404`,
      async (initialLens) => {
        expect(meetups).toBeDefined();
        expect(legacyMeetups).toBeDefined();
        const activeLens = signal<Lens>(initialLens);
        const setLens = vi.fn((lens: Lens) => activeLens.set(lens));
        // Keep production route policy; replace only the lazy page with a lightweight sentinel.
        const meetupMount = { ...meetups, loadChildren: undefined };
        TestBed.configureTestingModule({
          providers: [
            { provide: LensService, useValue: { activeLens, setLens } },
            provideRouter([
              { ...meetupMount, children: [{ path: '', component: RouteSentinelComponent, data: { page: 'My Meetups' } }] },
              { ...legacyMeetups! },
              { path: '**', component: RouteSentinelComponent, data: { page: 'Page Not Found' } },
            ]),
          ],
        });
        const harness = await RouterTestingHarness.create();

        await harness.navigateByUrl(`${path}?tab=past&community=synthetic#anchor`, RouteSentinelComponent);

        expect(TestBed.inject(Router).url).toBe('/meetups?tab=past&community=synthetic#anchor');
        expect(harness.routeNativeElement?.textContent).toBe('My Meetups');
        expect(activeLens()).toBe(initialLens === 'org' ? 'org' : 'me');
        if (initialLens === 'org') {
          expect(setLens).not.toHaveBeenCalled();
        } else {
          expect(setLens).toHaveBeenCalledExactlyOnceWith('me');
        }
      }
    );
  }
});

describe('Org Lens roll-up routes', () => {
  const org = shellRoute.children!.find((route) => route.path === ORG_LENS_URL_ROOT)!;
  const addressed = org.children!.find((route) => route.path === `:${ORG_SEGMENT_PARAM}`)!;
  const gates = (children: Route[]): Route[] => children.filter((route) => route.canMatch?.includes(orgRollUpUnavailablePageGuard));

  it.each([
    ['legacy', org.children!],
    ['addressed', addressed.children!],
  ])('declares the unavailable page ahead of every page a roll-up cannot render yet (%s mount)', (_mount, children) => {
    expect(gates(children).map((gate) => gate.path)).toEqual(['memberships/:foundationSlug', 'projects/:projectSlug']);
    for (const gate of gates(children)) {
      expect(children[children.indexOf(gate) + 1].path).toBe(gate.path);
    }
  });

  // A page's own match guards run on its stand-in first, so a page the caller may not match is never disclosed.
  it.each([
    ['legacy', org.children!],
    ['addressed', addressed.children!],
  ])("runs each page's own match guards ahead of the roll-up guard (%s mount)", (_mount, children) => {
    for (const gate of gates(children)) {
      const page = children[children.indexOf(gate) + 1];
      expect(gate.canMatch).toEqual([...(page.canMatch ?? []), orgRollUpUnavailablePageGuard]);
    }
  });

  it('lazy-loads the unavailable page for every address under a gated page', async () => {
    const memberships = gates(addressed.children!).find((gate) => gate.path === 'memberships/:foundationSlug')!;

    expect(memberships.children?.map((child) => child.path)).toEqual(['**']);
    expect(await memberships.children?.[0].loadComponent?.()).toBe(OrgRollUpUnavailableComponent);
  });

  it.each([
    ['legacy', org.children!],
    ['addressed', addressed.children!],
  ])('sends a roll-up home from Meetings, Groups and ROI Metrics (%s mount)', (_mount, children) => {
    for (const path of ['meetings', 'groups', 'roi']) {
      const pages = children.filter((route) => route.path === path);

      expect(pages).toHaveLength(1);
      expect(pages[0].canActivate![0]).toBe(orgRollUpSingleOrgPageGuard);
    }
    expect(children.find((route) => route.path === 'meetings')!.canActivate).toHaveLength(1);
    expect(children.find((route) => route.path === 'groups')!.canActivate).toHaveLength(2);
    expect(children.find((route) => route.path === 'roi')!.children!.map((child) => child.path)).toEqual(['', 'projects/:projectSlug']);
  });

  it("sends a bare roll-up address to its Memberships page and an organization's to its overview", () => {
    const redirect = addressed.children!.find((route) => route.path === '')!.redirectTo as RedirectFunction;

    expect(redirect({ params: { [ORG_SEGMENT_PARAM]: 'family-0014100000RootAAAA' } } as never)).toBe('memberships');
    expect(redirect({ params: { [ORG_SEGMENT_PARAM]: 'acme-inc' } } as never)).toBe('overview');
  });

  // The segment is normalized first, as the guards do, so a differently cased or padded roll-up key still lands home.
  it.each([['FAMILY-0014100000RootAAAA'], ['Family-0014100000RootAAAA'], [' family-0014100000RootAAAA ']])(
    'sends a non-canonical roll-up address (%j) to its Memberships page',
    (segment) => {
      const redirect = addressed.children!.find((route) => route.path === '')!.redirectTo as RedirectFunction;

      expect(redirect({ params: { [ORG_SEGMENT_PARAM]: segment } } as never)).toBe('memberships');
    }
  );

  describe('bare /company', () => {
    const legacyHome = org.children!.find((route) => route.path === '')!;
    const sentinel = (page: string): Route[] => [{ path: '**', component: RouteSentinelComponent, data: { page } }];

    // Keeps the production redirect; only the lazy pages are sentinels.
    async function visitBareOrg(isRollUp: boolean, home: Route = legacyHome): Promise<string | undefined> {
      TestBed.configureTestingModule({
        providers: [
          { provide: AccountContextService, useValue: { isRollUp: signal(isRollUp) } },
          provideRouter([
            {
              path: ORG_LENS_URL_ROOT,
              children: [home, { path: 'overview', children: sentinel('Overview') }, { path: 'memberships', children: sentinel('Memberships') }],
            },
          ]),
        ],
      });
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/company');
      return harness.routeNativeElement?.textContent?.trim();
    }

    it("sends a cookie-restored roll-up to the roll-up's Memberships page", async () => {
      expect(await visitBareOrg(true)).toBe('Memberships');
      expect(TestBed.inject(Router).url).toBe('/company/memberships');
    });

    it('sends an organization to its overview', async () => {
      expect(await visitBareOrg(false)).toBe('Overview');
      expect(TestBed.inject(Router).url).toBe('/company/overview');
    });

    it('does not gate the overview on a roll-up, which renders the whole family', () => {
      expect(gates(org.children!).some((gate) => gate.path === 'overview')).toBe(false);
      expect(gates(addressed.children!).some((gate) => gate.path === 'overview')).toBe(false);
    });
  });
});

// Company lens Crowdfunding (#5838): the Initiatives and Donations pages became tabs, and every old address must still land.
describe('Company lens Crowdfunding routes', () => {
  function collect(tree: Route[], predicate: (route: Route) => boolean): Route[] {
    return tree.flatMap((route) => [...(predicate(route) ? [route] : []), ...(route.children ? collect(route.children, predicate) : [])]);
  }
  const orgCrowdfunding = collect(routes, (route) => route.path === 'crowdfunding' && route.data?.['lens'] === 'org');

  it('mounts the page under both company address forms', () => {
    expect(orgCrowdfunding).toHaveLength(2);
  });

  it('gives the page its two tabs, plus the initiative detail page, behind the roll-up guard', () => {
    for (const page of orgCrowdfunding) {
      expect(page.canActivate).toBeDefined();
      const shell = page.children?.find((child) => child.path === '');
      // The last child is the flag-off fallback: a declined Donations tab lands on Initiatives, not outside Crowdfunding.
      expect(shell?.children?.map((child) => child.path)).toEqual(['initiatives', 'donations', 'donations']);
      expect(shell?.children?.[2]).toMatchObject({ redirectTo: 'initiatives' });
      expect(shell?.children?.slice(0, 2).every((child) => child.data?.['embedded'] === true && child.data?.['lens'] === 'org')).toBe(true);
      expect(page.children?.some((child) => child.path === 'initiatives/:slug')).toBe(true);
    }
  });

  it('redirects the old Initiatives and Donations addresses, detail pages included, to the tabs', () => {
    const redirects = collect(routes, (route) => route.redirectTo === 'crowdfunding/initiatives' || route.redirectTo === 'crowdfunding/donations');
    expect(redirects.map((route) => `${route.path}>${route.redirectTo}`).sort()).toEqual([
      'donations>crowdfunding/donations',
      'donations>crowdfunding/donations',
      'initiatives>crowdfunding/initiatives',
      'initiatives>crowdfunding/initiatives',
    ]);
    // A prefix redirect carries the rest of the address, so `initiatives/<initiative>` lands on its detail page.
    expect(redirects.every((route) => (route.pathMatch ?? 'prefix') === 'prefix')).toBe(true);
  });
});

// #5855 — the Memberships page and its detail page are closed to the all employee view (epic #5845). The guard's own
// behaviour is covered by its spec; this runs each route's real guard to pin that both routes carry it.
describe('Company Lens Memberships routes (#5855)', () => {
  const verdictFor = async (path: string, url: string, employeeView: boolean): Promise<string | true> => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OrgLensViewModeService, useValue: { isEmployeeView: signal(employeeView) } },
        { provide: OrgRoleGrantsService, useValue: { loaded: signal(true) } },
      ],
    });
    // A page that cannot render a family roll-up is preceded by its roll-up stand-in (same path, no guard); the page itself is the one that has `canActivate`.
    const pages = (tree: Route[]): Route[] =>
      tree.flatMap((route) => [...(route.path === path ? [route] : []), ...(route.children ? pages(route.children) : [])]);
    const guard = pages(routes).find((route) => route.canActivate)!.canActivate![0] as CanActivateFn;
    const result = await TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));
    return result === true ? true : TestBed.inject(Router).serializeUrl(result as UrlTree);
  };

  it.each([
    ['memberships', '/company/acme-inc/memberships'],
    ['memberships/:foundationSlug', '/company/acme-inc/memberships/linux-foundation'],
  ])('redirects %s to Overview in the employee view and opens it in the full view', async (path, url) => {
    expect(await verdictFor(path, url, true)).toBe('/company/acme-inc/overview');

    TestBed.resetTestingModule();
    expect(await verdictFor(path, url, false)).toBe(true);
  });
});

// #5856 — the People page is hidden in the all employee view (epic #5845): its route redirects to Overview there.
describe('Company Lens People route (all employee view)', () => {
  it('is guarded so the employee view redirects to Overview, and the full view opens it', async () => {
    // The page route itself, not its roll-up stand-in (same path, match guards only), on the legacy mount.
    const org = shellRoute.children!.find((route) => route.path === ORG_LENS_URL_ROOT)!;
    const peopleRoute = org.children!.find((route) => route.path === 'people' && !!route.loadComponent);
    expect(peopleRoute?.canActivate).toHaveLength(1);

    const isEmployeeView = signal(true);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OrgLensViewModeService, useValue: { isEmployeeView } },
        { provide: OrgRoleGrantsService, useValue: { loaded: signal(true) } },
      ],
    });
    const router = TestBed.inject(Router);
    const verdict = async (): Promise<unknown> =>
      TestBed.runInInjectionContext(() =>
        (peopleRoute?.canActivate?.[0] as CanActivateFn)({} as ActivatedRouteSnapshot, { url: '/company/acme-inc/people' } as RouterStateSnapshot)
      );

    expect(router.serializeUrl((await verdict()) as UrlTree)).toBe('/company/acme-inc/overview');

    isEmployeeView.set(false);
    expect(await verdict()).toBe(true);
  });
});

// Epic #5845 (#5858): the company Profile page redirects to Overview in the all employee view. The redirect itself is
// `orgLensFullViewOnlyGuard`'s own spec; this pins that both mounts of the page carry it beside the roll-up redirect.
describe('Org Lens Profile route in the all employee view', () => {
  const org = shellRoute.children!.find((route) => route.path === ORG_LENS_URL_ROOT)!;
  const addressed = org.children!.find((route) => route.path === `:${ORG_SEGMENT_PARAM}`)!;

  it.each([
    ['legacy', org.children!],
    ['addressed', addressed.children!],
  ])('keeps the roll-up redirect and adds the full-view-only guard (%s mount)', (_mount, children) => {
    const profile = children.find((route) => route.path === 'profile')!;

    expect(profile.canActivate).toHaveLength(2);
    expect(profile.canActivate![0]).toBe(orgRollUpSingleOrgPageGuard);
    expect(typeof profile.canActivate![1]).toBe('function');
  });
});

describe('Company Lens Audit Log route', () => {
  const org = shellRoute.children!.find((route) => route.path === ORG_LENS_URL_ROOT)!;
  const addressed = org.children!.find((route) => route.path === `:${ORG_SEGMENT_PARAM}`)!;

  it.each([
    ['legacy', org.children!],
    ['addressed', addressed.children!],
  ])('sits right after Profile behind the flag, the roll-up redirect and the access guard (%s mount)', (_mount, children) => {
    const pages = children.filter((route) => route.path === 'audit-log');

    expect(pages).toHaveLength(1);
    expect(children.indexOf(pages[0])).toBe(children.findIndex((route) => route.path === 'profile') + 1);
    expect(pages[0].canMatch).toEqual([orgAuditLogFlagGuard]);
    expect(pages[0].canActivate).toEqual([orgRollUpSingleOrgPageGuard, orgAuditLogAccessGuard]);
  });

  it('lazy-loads the Audit Log page', async () => {
    const page = addressed.children!.find((route) => route.path === 'audit-log')!;

    expect(await page.loadComponent?.()).toBe(OrgAuditLogComponent);
  });
});

// #6418 (epic #6417): the meeting join and meeting not-found pages never read writer grants, so their four top-level
// routes (redesigned and legacy) defer WriterGrantsService's lookup. Any other route carrying the flag would keep its
// lens set narrow until the next navigation, so pin that only these four do — lazily loaded child routes included.
describe('Writer-grants deferral route flag', () => {
  // Walks `children` and resolves every `loadChildren` route array, so a flag inside a lazy module is caught too.
  async function flaggedRoutes(tree: Route[]): Promise<Route[]> {
    const perRoute = await Promise.all(
      tree.map(async (route) => {
        const lazy = route.loadChildren ? await route.loadChildren() : undefined;
        return [
          ...(route.data?.[DEFER_WRITER_GRANTS_ROUTE_DATA_KEY] === true ? [route] : []),
          ...(route.children ? await flaggedRoutes(route.children) : []),
          ...(Array.isArray(lazy) ? await flaggedRoutes(lazy) : []),
        ];
      })
    );
    return perRoute.flat();
  }

  it('flags exactly the four top-level meeting join and not-found routes', async () => {
    const meetingPages = routes.filter((route) => route.path === 'meetings/not-found' || route.path === 'meetings/:id');

    expect(meetingPages).toHaveLength(4);
    expect(await flaggedRoutes(routes)).toEqual(meetingPages);
  });

  it('does not flag the in-shell meetings module or its lazy routes', async () => {
    const shellMeetings = shellRoute.children!.find((route) => route.path === 'meetings' && !!route.loadChildren)!;
    const meetingRoutes = await shellMeetings.loadChildren!();

    expect(shellMeetings.data?.[DEFER_WRITER_GRANTS_ROUTE_DATA_KEY]).toBeUndefined();
    expect(Array.isArray(meetingRoutes) && meetingRoutes.length).toBeTruthy();
    expect(await flaggedRoutes(meetingRoutes as Route[])).toEqual([]);
  });
});

describe('Event register permalink route isolation', () => {
  const children = shellRoute.children!;
  const register = children.find((route) => route.path === 'events/:slug/register')!;
  const eventsMount = children.find((route) => route.path === 'events')!;

  it('mounts the register route ahead of the lens-redirected events mount, behind authGuard only', async () => {
    expect(children.indexOf(register)).toBeLessThan(children.indexOf(eventsMount));
    expect(register).toMatchObject({ pathMatch: 'full', canActivate: [authGuard] });
    expect(await register.loadComponent!()).toBe(EventRegisterComponent);
  });

  it('stays reachable with a Project or Foundation lens active: no lens, project or request-lens guard runs on it', () => {
    for (const guard of [lensRedirectGuard, projectQueryParamGuard, myEventsRequestLensGuard, openprofileMeLensGuard]) {
      expect(register.canActivate).not.toContain(guard);
    }
    expect(register.data).toEqual({ preload: false });
    expect(shellRoute.canActivate).toEqual([authGuard]);
  });

  it('mounts the event-look register page chrome-less, ahead of the shell, behind the flag match and authGuard (#8130)', async () => {
    const look = routes.find((route) => route.path === 'events/:slug/register')!;
    expect(routes.indexOf(look)).toBeLessThan(routes.indexOf(shellRoute));
    expect(look).toMatchObject({ pathMatch: 'full', data: { preload: false, eventLook: true } });
    expect(look.canMatch).toEqual([eventRegisterLookGuard]);
    expect(look.canActivate).toEqual([authGuard]);
    expect(await look.loadComponent!()).toBe(EventRegisterComponent);
    // Everyone the match turns away keeps the shell's route.
    expect(register.data?.['eventLook']).toBeUndefined();
  });

  it('keeps the guards on the generic events mount', () => {
    expect(eventsMount.canActivate).toContain(lensRedirectGuard);
  });
});

describe('retired formation checklist page (#7028)', () => {
  @Component({ selector: 'lfx-overview-stub', template: '' })
  class OverviewStubComponent {}

  @Component({ selector: 'lfx-not-found-stub', template: '' })
  class NotFoundStubComponent {}

  it('redirects /project/formation to the project overview, keeping the project context in the query string', async () => {
    const retired = findRoute(routes, 'project/formation') as Route;
    expect(retired).toMatchObject({ pathMatch: 'full' });
    expect(typeof retired.redirectTo).toBe('function');

    // Mounted inside the same pathless shell as production, so a relative target would resolve against it (it once became /project/project/overview).
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', children: [retired, { path: 'project/overview', component: OverviewStubComponent }] },
          { path: '**', component: NotFoundStubComponent },
        ]),
      ],
    });
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/project/formation?project=open-data-consortium&item=legal-review');

    expect(router.url).toBe('/project/overview?project=open-data-consortium&item=legal-review');
  });

  it('redirects /foundation/formations/:slug to the project Dashboard for that project (#7083)', async () => {
    const retired = findRoute(routes, 'foundation/formations/:projectSlug') as Route;
    expect(retired).toMatchObject({ pathMatch: 'full' });
    expect(typeof retired.redirectTo).toBe('function');
    expect(retired.component).toBeUndefined();
    expect(retired.loadComponent).toBeUndefined();

    // Same pathless shell as production.
    expect(retired.canMatch).toBeUndefined();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: '',
            children: [retired, { path: 'project/overview', component: OverviewStubComponent }],
          },
          { path: '**', component: NotFoundStubComponent },
        ]),
      ],
    });
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/foundation/formations/open-data-consortium?project=tlf&tab=people');

    expect(router.url).toBe('/project/overview?project=open-data-consortium&tab=people');
  });

  it('keeps the overview itself free of any formation-checklist redirect or release guard', () => {
    const overview = findRoute(routes, 'project/overview');
    expect(overview?.canActivate).toEqual([projectQueryParamGuard]);
  });
});

describe('Public event page route (#7936)', () => {
  const publicPage = routes.find((route) => route.path === 'events/:slug')!;

  it('is a full one-segment match outside the shell, with no guard', async () => {
    expect(publicPage).toMatchObject({ pathMatch: 'full' });
    expect(publicPage.canActivate).toBeUndefined();
    expect(routes.indexOf(publicPage)).toBeLessThan(routes.indexOf(shellRoute));
    expect(await publicPage.loadComponent!()).toBe(PublicEventPageComponent);
  });

  it('leaves the register and share-kit URLs to their own routes', () => {
    // A `full` match on two segments cannot take a three-segment URL, so the router goes on to these.
    expect(shellRoute.children!.some((route) => route.path === 'events/:slug/register')).toBe(true);
    expect(routes.some((route) => route.path === 'events/:eventSlug/share-kit')).toBe(true);
    expect(publicPage.path!.split('/')).toHaveLength(2);
  });
});
