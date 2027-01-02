// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, computed, DestroyRef, Directive, ElementRef, inject, input, model, Signal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import type { IsActiveMatchOptions, Params } from '@angular/router';
import { environment } from '@environments/environment';
import { LENS_DEFAULT_ROUTES, ORG_LENS_TIME_RANGE_QUERY_PARAM, ORG_SCOPE_QUERY_PARAM, ORG_TEAM_MEMBERS_QUERY_PARAM } from '@lfx-one/shared/constants';
import { LensItem, NavLens, ProjectContext, SidebarMenuItem } from '@lfx-one/shared/interfaces';
import {
  lensItemToProjectContext,
  orgLensDestinationKey,
  orgLensTimeRangeUrlParam,
  orgScopeUrlParam,
  orgTeamMembersUrlParam,
  parseOrgLensTimeRange,
  parseOrgScopeFilter,
  parseOrgTeamMembersFilter,
} from '@lfx-one/shared/utils';
import { AccountContextService } from '@services/account-context.service';
import { LensService } from '@services/lens.service';
import { NavigationService } from '@services/navigation.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { filter, map } from 'rxjs';

/** `SidebarMenuItem` as rendered: derived test id, external-link flag and `@for` track key filled in at every level. */
type DecoratedSidebarMenuItem = Omit<SidebarMenuItem, 'items'> & {
  testId: string;
  trackKey: string;
  /** Tells sections and groups apart. Two can share a label (Marketing OS, Spaces), and two labels can make one test id (Field Ops, Field-Ops). */
  blockKey: string;
  external: boolean | undefined;
  activeMatchOptions: IsActiveMatchOptions;
  items?: DecoratedSidebarMenuItem[];
};

/**
 * The lens menu's behaviour, kept apart from the navbar's markup: item decoration (test ids, track keys,
 * active-route matching), group expansion, the SSR hydration gate and project / foundation context
 * switching. Abstract and selector-less; {@link NavbarComponent} is the one component that renders it.
 */
@Directive()
export abstract class NavMenuBase {
  private readonly projectContextService = inject(ProjectContextService);
  protected readonly personaService = inject(PersonaService);
  protected readonly lensService = inject(LensService);
  private readonly navigationService = inject(NavigationService);
  protected readonly router = inject(Router);
  protected readonly userService = inject(UserService);
  private readonly accountContextService = inject(AccountContextService);
  protected readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly destroyRef = inject(DestroyRef);

  private static readonly exactPathMatch: IsActiveMatchOptions = { paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' };
  private static readonly subpathMatch: IsActiveMatchOptions = { ...NavMenuBase.exactPathMatch, paths: 'subset' };

  public readonly items = input.required<SidebarMenuItem[]>();
  public readonly footerItems = input<SidebarMenuItem[]>([]);
  public readonly showProjectSelector = input<boolean>(false);
  /** Parent lens hint for the org-selector slot; ANDed with the grants/seeds gate to produce `effectiveShowOrgSelector` (spec 020 D-005). */
  public readonly showOrgSelector = input<boolean>(false);
  public readonly showMeSelector = input<boolean>(false);
  public readonly mobile = input<boolean>(false);
  public readonly selectorPanelOpen = model<boolean>(false);

  /** Final org-selector visibility — `parent input ∧ (writers ∨ auditors ∨ personaSeeds)` per research.md D-005. */
  protected readonly effectiveShowOrgSelector: Signal<boolean> = this.initEffectiveShowOrgSelector();

  /**
   * The lens the menu shows: the page's active lens, or the one the mobile drawer's lens tabs preview (#4208). The page's
   * own lens changes only when a pick from this menu commits it.
   */
  protected readonly menuLens = this.lensService.menuLens;
  protected readonly isOrgLens = computed(() => this.menuLens() === 'org');
  protected readonly isHybridPersona = this.lensService.isHybridPersona;
  protected readonly selectedProject: Signal<ProjectContext | null> = computed(() => this.projectContextService.menuContext());
  // Carried on every nav item's routerLink so switching tabs (Meetings, Groups, Mailing Lists, ...)
  // keeps ?project= in the URL instead of silently dropping it (LFXV2-2837). Gated on the route's
  // declared lens rather than just checking selectedProject — activeContext() falls back to the
  // cookie-restored selection on Me/Org lenses too, which would otherwise leak a foundation/project
  // slug into unrelated Me/Org navigation (e.g. /meetings, /org/overview).
  // A lens the mobile drawer previews (#4208) has no route yet: its own lens decides instead, so a Me or Org menu
  // previewed over a foundation page carries no slug, and a previewed foundation / project menu carries its selector's.
  // The same holds while a pick from it is still navigating: the route is still the page being left.
  protected readonly projectQueryParams: Signal<{ project?: string }> = computed(() => {
    const lensDecides = this.lensService.previewingMenuLens() || this.lensService.menuPickPending();
    const kind = lensDecides ? this.navLens() : this.projectContextService.activeRouteLensKind();
    if (kind !== 'foundation' && kind !== 'project') return {};
    const slug = this.selectedProject()?.slug;
    return slug ? { project: slug } : {};
  });
  protected readonly navLens: Signal<NavLens | null> = this.initNavLens();
  protected readonly lensLoaded: Signal<boolean> = this.initLensLoaded();

  // Browser-only hydration gate. Org-lens menu items are still shaped by browser-only LaunchDarkly
  // flags (Donations), so the server menu can differ from the client-resolved one; hydrating
  // one against the other leaves stale nodes on screen. Holding the concrete menu back until
  // afterNextRender means the server and the first client render both show the loading skeleton
  // (skeleton→skeleton reconciles cleanly), then the real menu is inserted as a post-hydration update.
  protected readonly hydrated = signal(false);

  protected readonly itemsWithTestIds = computed(() => this.items().map((item) => this.decorate(item)));

  protected readonly footerItemsWithTestIds = computed(() => this.footerItems().map((item) => this.decorate(item)));

  protected readonly navigatedUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  /**
   * `true` by track key for each item with `activeAliases` that the current address highlights. Those items
   * are highlighted here rather than by `routerLinkActive`, which only knows the item's own link:
   * left to both, `routerLinkActive` would strip the classes this adds on every navigation.
   */
  protected readonly aliasHighlightedKeys: Signal<Readonly<Record<string, boolean>>> = this.initAliasHighlightedKeys();

  /**
   * Query params per track key for the links whose `carryQueryParams` apply right now, on top of `projectQueryParams`;
   * absent keys use `projectQueryParams` alone. A link carries a parameter only from a page that is itself an item
   * carrying it, or a page under one (e.g. `?range=` between People and Code Contributions, `?orgScope=` from a project
   * detail page under Projects), so unrelated pages never leak theirs.
   */
  protected readonly carriedQueryParams: Signal<Readonly<Partial<Record<string, Params>>>> = this.initCarriedQueryParams();

  // Paired with items ref so lens switches auto-reset group expansion without needing an effect().
  private readonly expandedGroupOverrides = signal<{ itemsRef: SidebarMenuItem[]; overrides: Record<string, boolean> }>({
    itemsRef: [],
    overrides: {},
  });

  protected readonly expandedGroupStates = computed(() => {
    const items = this.items();
    const { itemsRef, overrides } = this.expandedGroupOverrides();
    const effectiveOverrides = itemsRef === items ? overrides : {};
    const states: Record<string, boolean> = {};
    const scanForGroups = (candidates: DecoratedSidebarMenuItem[]) => {
      for (const item of candidates) {
        if (item.isGroup) {
          states[item.blockKey] = item.blockKey in effectiveOverrides ? effectiveOverrides[item.blockKey] : (item.expanded ?? true);
        } else if (item.isSection && item.items?.length) {
          scanForGroups(item.items);
        }
      }
    };
    scanForGroups(this.itemsWithTestIds());
    return states;
  });

  public constructor() {
    // Runs browser-only, after the first client render is committed — flips the menu from skeleton to
    // the client-resolved lens menu once hydration is safely past the SSR/CSR reconciliation boundary.
    afterNextRender(() => {
      this.hydrated.set(true);
    });
  }

  protected toggleGroup(blockKey: string): void {
    const items = this.items();
    const current = this.expandedGroupStates()[blockKey] ?? true;
    const prev = this.expandedGroupOverrides();
    const baseOverrides = prev.itemsRef === items ? prev.overrides : {};
    this.expandedGroupOverrides.set({ itemsRef: items, overrides: { ...baseOverrides, [blockKey]: !current } });
  }

  protected onItemSelected(item: LensItem): void {
    const context = lensItemToProjectContext(item);
    // Project-only users still see foundations in their project list (NavigationService only filters
    // foundations out when the foundation lens is visible). Treat a foundation row as a project context
    // for those users — setLens('foundation') would be a no-op and the selection would silently fail.
    const foundationAllowed = this.lensService.availableLenses().some((option) => option.id === 'foundation');
    const asFoundation = item.isFoundation && foundationAllowed;
    // Changing context can tear down an editor before its canDeactivate guard runs. On guarded
    // pages, let the destination's projectQueryParamGuard and the layout commit the selection.
    let page = this.router.routerState?.snapshot.root;
    while (page?.firstChild) page = page.firstChild;
    if (page?.data['deferProjectSwitch'] === true) {
      const lens = asFoundation ? 'foundation' : 'project';
      void this.router.navigate([`/${lens}`, 'overview'], { queryParams: { project: context.slug } });
      return;
    }
    // A pick from a lens the mobile drawer previews has no page of that lens under it to re-target (#4208). It commits
    // like any pick from that menu, so a navigation that never leaves the page puts the page's lens back.
    const fromPreview = this.lensService.previewingMenuLens();
    if (fromPreview) {
      this.lensService.commitMenuLens(asFoundation ? 'foundation' : 'project', this.contextRestorer(asFoundation, context));
    } else {
      this.lensService.setLens(asFoundation ? 'foundation' : 'project');
    }
    // Decide the navigation before the context syncs the URL: a navigation owns the destination, so
    // the switch must not also `replaceState` the current history entry — that rewrote the page the
    // user came from to the new slug, and Back then landed on a URL the landing-page guards bounce
    // forward (Bugbot on #2757). Only a switch that keeps the page syncs `?project=` in place.
    const target = this.contextSwitchTarget(fromPreview);
    if (asFoundation) {
      this.projectContextService.setFoundation(context, target === null);
    } else {
      this.projectContextService.setProject(context, target === null);
    }
    if (target) {
      this.router.navigate([`/${target}`, 'overview'], { queryParams: { project: context.slug } });
    }
  }

  /**
   * The lens whose overview a context switch must navigate to, or `null` when the switch keeps the
   * current page and only re-targets it. Keeps the URL's lens prefix in sync with the selected
   * context so a hard refresh restores it (syncLensFromRoute + projectQueryParamGuard): navigate on a
   * lens-type change, off an entity page, or off the Project lens landing/checklist pages. A pick made in a previewed
   * lens always navigates: the page underneath belongs to another lens, so re-targeting it would write `?project=`
   * onto, say, a Me or Org page.
   */
  private contextSwitchTarget(fromPreview: boolean): NavLens | null {
    // activeLens reflects setLens() synchronously, clamped to what the persona may use.
    const targetLens: NavLens = this.lensService.activeLens() === 'foundation' ? 'foundation' : 'project';
    if (fromPreview) {
      return targetLens;
    }
    // Primary-outlet segments, not a split of the raw URL: `Router.url` serializes `path?query#fragment`,
    // so a fragment with no query string would otherwise stay glued to the last segment (same
    // approach as `MentorPageComponent.resolveActiveTab`).
    const segments = this.router.parseUrl(this.router.url).root.children['primary']?.segments.map((segment) => segment.path) ?? [];
    const currentPrefix = segments[0];
    if (currentPrefix !== 'project' && currentPrefix !== 'foundation') {
      return null;
    }
    const lensTypeChanged = currentPrefix !== targetLens;
    const onEntityPage = segments.length >= 3;
    // A same-lens switch otherwise keeps the page and only rewrites `?project=` (`Location.replaceState`, which never re-runs
    // guards), so on the Project lens landing page re-enter the lens through a real navigation and let its guards run for the new project.
    const onLandingPage = targetLens === 'project' && `/${segments.join('/')}` === LENS_DEFAULT_ROUTES.project;
    return lensTypeChanged || onEntityPage || onLandingPage ? targetLens : null;
  }

  /**
   * Puts the selector slot a previewed pick is about to overwrite back to its current value — for a pick whose navigation
   * never leaves the page — unless something has selected another context since. Never touches the address: the page
   * the viewer stayed on keeps its own `?project=`.
   */
  private contextRestorer(asFoundation: boolean, picked: ProjectContext): () => void {
    const slot = asFoundation ? this.projectContextService.selectedFoundation : this.projectContextService.selectedProject;
    const previous = slot();
    return () => {
      if (slot()?.uid !== picked.uid) return;
      if (previous) {
        if (asFoundation) this.projectContextService.setFoundation(previous, false);
        else this.projectContextService.setProject(previous, false);
      } else if (asFoundation) {
        this.projectContextService.clearFoundation(false);
      } else {
        this.projectContextService.clearProject(false);
      }
    };
  }

  private initEffectiveShowOrgSelector(): Signal<boolean> {
    return computed<boolean>(() => {
      if (!this.showOrgSelector()) return false;
      // Direct writer/auditor grants or a persona-seeded org list. The persona-seeds fallback keeps
      // the selector visible for users on dev sandbox accounts that have a seeded org list but no
      // settings-doc grants in the upstream b2b_org_settings docs.
      return this.accountContextService.hasOrgSelectorAccess();
    });
  }

  private initNavLens(): Signal<NavLens | null> {
    return computed(() => {
      const lens = this.menuLens();
      return lens === 'foundation' || lens === 'project' ? lens : null;
    });
  }

  private initLensLoaded(): Signal<boolean> {
    return computed(() => {
      if (this.isOrgLens()) return true;
      const lens = this.navLens();
      if (!lens) return true;
      // A lens the mobile drawer previews (#4208) loads nothing until its selector opens (#6981): show its card (saved
      // context or the "Select …" placeholder) rather than a skeleton that would never resolve.
      if (this.lensService.previewingMenuLens()) return true;
      // A selected context renders the card and menu with no list request; only a context-less visit waits (#6981).
      return this.navigationService.contextReady(lens)();
    });
  }

  private initAliasHighlightedKeys(): Signal<Readonly<Record<string, boolean>>> {
    return computed(() => {
      this.navigatedUrl();
      const keys: Record<string, boolean> = {};
      const scan = (items: DecoratedSidebarMenuItem[]): void => {
        for (const item of items) {
          const links = item.routerLink && item.activeAliases?.length ? [item.routerLink, ...item.activeAliases] : [];
          if (links.some((link) => this.router.isActive(link, item.activeMatchOptions))) keys[item.trackKey] = true;
          if (item.items) scan(item.items);
        }
      };
      scan(this.itemsWithTestIds());
      scan(this.footerItemsWithTestIds());
      return keys;
    });
  }

  private initCarriedQueryParams(): Signal<Readonly<Partial<Record<string, Params>>>> {
    return computed(() => {
      const current = this.router.parseUrl(this.navigatedUrl()).queryParams;
      const carriers: { trackKey: string; link: string; names: readonly string[] }[] = [];
      const collect = (items: DecoratedSidebarMenuItem[]): void => {
        for (const item of items) {
          if (item.routerLink && item.carryQueryParams?.length) {
            carriers.push({ trackKey: item.trackKey, link: item.routerLink, names: item.carryQueryParams });
          }
          if (item.items) collect(item.items);
        }
      };
      collect(this.itemsWithTestIds());
      collect(this.footerItemsWithTestIds());

      // A carrier's subpaths are its pages too (a project detail under Projects), so it is matched on them as well.
      const source = carriers.find((carrier) => this.router.isActive(carrier.link, NavMenuBase.subpathMatch));
      if (!source) return {};
      const project = this.projectQueryParams();
      const params: Record<string, Params> = {};
      for (const target of carriers) {
        const carried: Params = {};
        for (const name of target.names) {
          if (!source.names.includes(name) || current[name] === undefined) continue;
          // A range or organization scope is carried only as a valid, non-default value, so a legacy `12mo` or a typo
          // never spreads to the next page.
          const value = this.carriedQueryParamValue(name, current[name]);
          if (value !== null) carried[name] = value;
        }
        if (Object.keys(carried).length) params[target.trackKey] = { ...project, ...carried };
      }
      return params;
    });
  }

  private carriedQueryParamValue(name: string, raw: string): string | null {
    if (name === ORG_LENS_TIME_RANGE_QUERY_PARAM) return orgLensTimeRangeUrlParam(parseOrgLensTimeRange(raw));
    if (name === ORG_SCOPE_QUERY_PARAM) {
      const scope = parseOrgScopeFilter(raw);
      return scope === null ? null : orgScopeUrlParam(scope);
    }
    if (name === ORG_TEAM_MEMBERS_QUERY_PARAM) {
      const teamMembers = parseOrgTeamMembersFilter(raw);
      return teamMembers === null ? null : orgTeamMembersUrlParam(teamMembers);
    }
    return raw;
  }

  /** Test id, external-link flag and `@for` track key for an item and, recursively, its children. */
  private decorate(item: SidebarMenuItem): DecoratedSidebarMenuItem {
    const testId = item.testId || `sidebar-item-${item.label.toLowerCase().replace(/\s+/g, '-')}`;
    return {
      ...item,
      testId,
      blockKey: `${testId}\0${item.label}`,
      trackKey: this.trackKey(item),
      external: item.url ? this.isExternalUrl(item.url) : undefined,
      activeMatchOptions: item.activeOnSubpaths ? NavMenuBase.subpathMatch : NavMenuBase.exactPathMatch,
      items: item.items?.map((childItem) => this.decorate(childItem)),
    };
  }

  /**
   * Stable per-destination identity for the `@for` loops. The destination, not the address: Org Lens
   * links carry the selected organization (`/org/{segment}/{page}`, spec 050), so tracking by the
   * raw `routerLink` would key every row on the organization and a switch would tear down and
   * rebuild the whole nav — re-baking every Font Awesome icon on the way — when only the hrefs moved.
   */
  private trackKey(item: SidebarMenuItem): string {
    return item.routerLink ? orgLensDestinationKey(item.routerLink) : (item.url ?? item.label);
  }

  private isExternalUrl(url: string): boolean {
    if (!url) {
      return false;
    }

    if (url.startsWith('/')) {
      return false;
    }

    if (url.startsWith('http://') || url.startsWith('https://')) {
      return !url.startsWith(environment.urls.home);
    }

    return false;
  }
}
