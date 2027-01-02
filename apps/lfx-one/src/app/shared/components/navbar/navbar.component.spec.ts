// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, signal } from '@angular/core';
import type { Signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DefaultUrlSerializer, NavigationEnd, Router } from '@angular/router';
import {
  ALL_LENSES,
  NAVBAR_PEEK_CLOSE_DELAY_MS,
  NAVBAR_PEEK_RECHECK_DELAY_MS,
  NAVBAR_ROLE_STYLES,
  NAVBAR_THEME_STORAGE_KEY,
  PROFILE_REDESIGN_FLAG,
} from '@lfx-one/shared/constants';
import type {
  Lens,
  LensOption,
  NavbarMenuBlock,
  NavbarRoleMark,
  NavbarTabIndicator,
  PersonaProject,
  PersonaType,
  SidebarMenuItem,
  User,
} from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { AppService } from '@services/app.service';
import { NavbarCollapseService } from '@services/navbar-collapse.service';
import { NavbarThemeService } from '@services/navbar-theme.service';
import { ChangelogService } from '@services/changelog.service';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { CreateArtifactDialogService } from '@services/create-artifact-dialog.service';
import { CreatePermissionService } from '@services/create-permission.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { LensService } from '@services/lens.service';
import { NavigationService } from '@services/navigation.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { SidebarNavService } from '@services/sidebar-nav.service';
import { UserService } from '@services/user.service';
import { WriterGrantsService } from '@services/writer-grants.service';
import { NavTooltipDirective } from '@shared/directives/nav-tooltip.directive';
import { EMPTY, Observable, of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NavbarComponent } from './navbar.component';

/** The navbar's protected view state, reached through a narrow cast (template is overridden empty). */
interface NavbarView {
  openChangelogDrawer: () => void;
  lfid: Signal<string | null>;
  menuBlocks: Signal<NavbarMenuBlock<SidebarMenuItem & { trackKey: string }>[]>;
  lensTabs: Signal<LensOption[]>;
  roleMarks: Signal<NavbarRoleMark[]>;
  isDocsActive: Signal<boolean>;
  showNoAccessState: Signal<'foundation' | 'project' | null>;
  menuPending: Signal<boolean>;
  menuLookupFailed: Signal<boolean>;
  retryingLookups: Signal<boolean>;
  menuStateReady: Signal<boolean>;
  announcedNoAccessState: Signal<'foundation' | 'project' | null>;
  showPartialLookupFailed: Signal<boolean>;
  announcedPartialLookupFailed: Signal<boolean>;
  showWriterSummaryFailed: Signal<boolean>;
  menuNoticeCount: Signal<number>;
  retryingWriterSummary: Signal<boolean>;
  retryWriterSummary(): void;
  tabIndicator: Signal<NavbarTabIndicator | null>;
  hydrated: WritableSignal<boolean>;
  activeLensId: Signal<Lens>;
  retryMenu(): void;
  switchLens(lens: Lens): void;
  onOrgSelected(): void;
  railVisible: Signal<boolean>;
  showSidebarToggle: Signal<boolean>;
  toggleLabel: Signal<string>;
  headTooltipPlacement: Signal<string>;
  onToggleClick(event: MouseEvent): void;
  brandMenuOpen: WritableSignal<boolean>;
  openCreateDialog(): void;
  profileRedesignEnabled: Signal<boolean>;
  navigateToProfileSettings(): void;
}

/**
 * A `LensService` stand-in whose menu lens behaves as the real one's (#4208): a preview shows another lens's menu while
 * `activeLens` — what the page renders from — stays put, a commit makes it active, a clear drops it.
 */
const createLensServiceFake = (lens: Lens, lenses: LensOption[]) => {
  const activeLens = signal<Lens>(lens);
  const preview = signal<Lens | null>(null);
  const menuLens = computed(() => preview() ?? activeLens());
  return {
    activeLens,
    menuLens,
    previewingMenuLens: computed(() => menuLens() !== activeLens()),
    menuPickPending: signal(false),
    displayMenuLens: menuLens,
    isHybridPersona: signal(false),
    availableLenses: signal(lenses),
    displayLenses: signal([ALL_LENSES.me, ALL_LENSES.project]),
    displayActiveLens: activeLens,
    setLens: vi.fn((next: Lens) => {
      activeLens.set(next);
      return true;
    }),
    switchLens: vi.fn(),
    previewMenuLens: vi.fn((next: Lens) => preview.set(next === activeLens() ? null : next)),
    commitMenuLens: vi.fn(() => {
      activeLens.set(menuLens());
      preview.set(null);
    }),
    clearMenuLensPreview: vi.fn(() => preview.set(null)),
  };
};

const retryMenuLookups = vi.fn();
const openCreateArtifactDialog = vi.fn();

const createNavbarFixture = async (
  items: SidebarMenuItem[],
  personas: PersonaType[] = [],
  personaProjects: Partial<Record<PersonaType, PersonaProject[]>> = {},
  {
    lens = 'me',
    itemsPending = false,
    tierResolved = true,
    lookupFailed = false,
    writerSummaryFailed = false,
    lenses = [ALL_LENSES.me, ALL_LENSES.project],
    mobile = false,
    url = '/',
    retrying = false,
    template = '',
    routerEvents = EMPTY,
    navigation = null,
    profileRedesign = false,
  }: {
    lens?: Lens;
    itemsPending?: boolean;
    tierResolved?: boolean;
    lookupFailed?: boolean;
    writerSummaryFailed?: boolean;
    lenses?: LensOption[];
    mobile?: boolean;
    url?: string;
    retrying?: boolean;
    template?: string;
    routerEvents?: Observable<unknown>;
    navigation?: { extras: { replaceUrl?: boolean }; trigger: string } | null;
    profileRedesign?: boolean;
  } = {}
): Promise<ComponentFixture<NavbarComponent>> => {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [NavbarComponent],
    providers: [
      {
        provide: Router,
        useValue: {
          url,
          events: routerEvents,
          currentNavigation: () => navigation,
          navigate: vi.fn(),
          parseUrl: (value: string) => new DefaultUrlSerializer().parse(value),
        },
      },
      { provide: FeatureFlagService, useValue: { getBooleanFlag: vi.fn((key: string) => signal(key === PROFILE_REDESIGN_FLAG && profileRedesign)) } },
      { provide: LensService, useValue: createLensServiceFake(lens, lenses) },
      {
        provide: OrgLensNavigationService,
        useValue: { orgLensLink: vi.fn((page: string) => ['/company', 'acme', page]), orgLensHomePage: vi.fn(() => 'overview') },
      },
      {
        provide: UserService,
        useValue: {
          user: signal({ user_id: 'u1', name: 'Ada Lovelace' } as unknown as User),
          userInitials: computed(() => 'AL'),
          viewerUsername: signal('auth0|alovelace'),
          effectiveAvatarUrl: computed(() => ''),
          canImpersonate: signal(false),
          impersonating: signal(false),
        },
      },
      { provide: ProjectContextService, useValue: { activeContext: signal(null), menuContext: signal(null), activeRouteLensKind: signal(null) } },
      {
        provide: PersonaService,
        useValue: {
          isRootWriter: signal(false),
          personaProjects: signal(personaProjects),
          detectedProjects: signal([{ projectUid: 'uid-k8s', isFoundation: false, tierResolved }]),
          allPersonas: signal(personas),
          currentPersona: signal('contributor'),
        },
      },
      { provide: NavigationService, useValue: { contextReady: vi.fn(() => signal(true)) } },
      { provide: AccountContextService, useValue: { hasOrgSelectorAccess: vi.fn(() => false) } },
      { provide: ChangelogService, useValue: { unseenChangelogCount: signal(0), loadUnseenCount: vi.fn() } },
      {
        provide: SidebarNavService,
        useValue: { sidebarItemsPending: signal(itemsPending), menuLookupFailed: signal(lookupFailed), menuRetryPending: signal(retrying), retryMenuLookups },
      },
      { provide: WriterGrantsService, useValue: { lookupFailed: signal(writerSummaryFailed), retrySummary: vi.fn(() => of(undefined)) } },
      { provide: CreatePermissionService, useValue: { canShowCreateButton: signal(false) } },
      { provide: CreateArtifactDialogService, useValue: { open: openCreateArtifactDialog } },
    ],
  });
  TestBed.overrideComponent(NavbarComponent, { set: { template, imports: [], providers: [] } });
  const fixture = TestBed.createComponent(NavbarComponent);
  fixture.componentRef.setInput('items', items);
  fixture.componentRef.setInput('mobile', mobile);
  await fixture.whenStable();
  return fixture;
};

const createNavbar = async (...args: Parameters<typeof createNavbarFixture>): Promise<NavbarView> =>
  (await createNavbarFixture(...args)).componentInstance as unknown as NavbarView;

describe('NavbarComponent', () => {
  describe("What's New drawer (#6577)", () => {
    it('opens one drawer at a time and opens again once it closes', async () => {
      const navbar = await createNavbar([], [], {});
      const closed = new Subject<void>();
      const open = vi.spyOn(TestBed.inject(UiDrawerService), 'open').mockReturnValue({ closed } as never);

      navbar.openChangelogDrawer();
      navbar.openChangelogDrawer();
      expect(open).toHaveBeenCalledTimes(1);

      closed.next();
      navbar.openChangelogDrawer();
      expect(open).toHaveBeenCalledTimes(2);
    });
  });

  describe('writer-summary recovery (#6468)', () => {
    it.each<Lens>(['me', 'org', 'foundation', 'project'])('offers recovery on %s without depending on menu items or available writer lenses', async (lens) => {
      const navbar = await createNavbar([], [], {}, { lens, lenses: [ALL_LENSES.me, ALL_LENSES.org], writerSummaryFailed: true });
      navbar.hydrated.set(false);
      expect(navbar.showWriterSummaryFailed()).toBe(false);
      expect(navbar.menuNoticeCount()).toBe(0);
      navbar.hydrated.set(true);
      expect(navbar.showWriterSummaryFailed()).toBe(true);
      expect(navbar.menuNoticeCount()).toBe(1);
    });

    it.each([false, true])('keeps recovery busy, retries only the summary, and clears after recovery (mobile=%s)', async (mobile) => {
      const navbar = await createNavbar([], [], {}, { lens: 'me', lenses: [ALL_LENSES.me, ALL_LENSES.org], mobile, writerSummaryFailed: true });
      navbar.hydrated.set(true);
      const writerGrants = TestBed.inject(WriterGrantsService);
      const pending = new Subject<void>();
      vi.mocked(writerGrants.retrySummary).mockReturnValue(pending);
      retryMenuLookups.mockClear();

      navbar.retryWriterSummary();
      navbar.retryWriterSummary();
      expect(writerGrants.retrySummary).toHaveBeenCalledTimes(1);
      expect(navbar.retryingWriterSummary()).toBe(true);
      expect(navbar.showWriterSummaryFailed()).toBe(true);
      expect(retryMenuLookups).not.toHaveBeenCalled();

      (writerGrants.lookupFailed as WritableSignal<boolean>).set(false);
      pending.next();
      pending.complete();
      expect(navbar.retryingWriterSummary()).toBe(false);
      expect(navbar.showWriterSummaryFailed()).toBe(false);
    });

    it('defers to the menu Retry on the foundation lens, which already re-runs the writer summary', async () => {
      const items = [{ label: 'Overview', routerLink: '/foundation/overview' }];
      const partial = await createNavbar(
        items,
        [],
        {},
        { lens: 'foundation', lenses: [ALL_LENSES.me, ALL_LENSES.foundation], lookupFailed: true, writerSummaryFailed: true }
      );
      partial.hydrated.set(true);
      expect(partial.showPartialLookupFailed()).toBe(true);
      expect(partial.showWriterSummaryFailed()).toBe(false);
      // One pinned notice, the menu's own, never a second Retry for the same failure.
      expect(partial.menuNoticeCount()).toBe(1);

      const empty = await createNavbar(
        [],
        [],
        {},
        { lens: 'foundation', lenses: [ALL_LENSES.me, ALL_LENSES.foundation], lookupFailed: true, writerSummaryFailed: true }
      );
      empty.hydrated.set(true);
      expect(empty.showNoAccessState()).toBe('foundation');
      expect(empty.showWriterSummaryFailed()).toBe(false);
    });

    it('keeps a failed retry available and hides recovery after a complete answer', async () => {
      const navbar = await createNavbar([], [], {}, { writerSummaryFailed: true });
      navbar.hydrated.set(true);
      navbar.retryWriterSummary();
      expect(navbar.retryingWriterSummary()).toBe(false);
      expect(navbar.showWriterSummaryFailed()).toBe(true);
      navbar.retryWriterSummary();
      expect(TestBed.inject(WriterGrantsService).retrySummary).toHaveBeenCalledTimes(2);

      (TestBed.inject(WriterGrantsService).lookupFailed as WritableSignal<boolean>).set(false);
      navbar.retryWriterSummary();
      expect(navbar.showWriterSummaryFailed()).toBe(false);
      expect(TestBed.inject(WriterGrantsService).retrySummary).toHaveBeenCalledTimes(2);
    });
  });

  describe('profile redesign entry points (#6069)', () => {
    it('keeps the single Profile & Account link and the old Settings page with the flag off', async () => {
      const fixture = await createNavbarFixture([]);
      const navbar = fixture.componentInstance as unknown as NavbarView;

      navbar.navigateToProfileSettings();

      expect(navbar.profileRedesignEnabled()).toBe(false);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/profile/settings']);
    });

    it('splits the link and sends Settings to Account & Settings with the flag on, once hydrated', async () => {
      const fixture = await createNavbarFixture([], [], {}, { profileRedesign: true });
      const navbar = fixture.componentInstance as unknown as NavbarView;
      navbar.hydrated.set(false);
      expect(navbar.profileRedesignEnabled()).toBe(false);

      navbar.hydrated.set(true);
      navbar.navigateToProfileSettings();

      expect(navbar.profileRedesignEnabled()).toBe(true);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/account']);
    });
  });

  it('groups top-level runs and sections into spaced blocks, ruling off a dividerBefore run', async () => {
    const navbar = await createNavbar([
      { label: 'Dashboard', routerLink: '/dashboard' },
      { label: 'Meetings', routerLink: '/meetings' },
      { label: 'My Engagement', isSection: true, items: [{ label: 'Groups', routerLink: '/groups' }] },
      { label: 'Education', routerLink: '/education', dividerBefore: true },
      { label: 'Mentorship', routerLink: '/mentorship' },
    ]);

    const blocks = navbar.menuBlocks();

    expect(blocks.map((block) => block.section?.label ?? null)).toEqual([null, 'My Engagement', null]);
    expect(blocks.map((block) => block.items.map((item) => item.label))).toEqual([['Dashboard', 'Meetings'], ['Groups'], ['Education', 'Mentorship']]);
    expect(blocks.map((block) => block.ruleBefore)).toEqual([false, false, true]);
  });

  it('keys the native and the embedded Marketing OS sections apart, though they share a label', async () => {
    const navbar = await createNavbar([
      {
        label: 'Marketing OS',
        isSection: true,
        testId: 'sidebar-project-marketing-os',
        items: [{ label: 'Files', routerLink: '/project/marketing-os/files' }],
      },
      { label: 'Marketing OS', isSection: true, testId: 'sidebar-mktg-os-section', items: [{ label: 'Files', routerLink: '/project/mktg-os-agents/files' }] },
    ]);

    const keys = navbar.menuBlocks().map((block) => block.key);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });

  it('derives the account menu LFID from the viewer username, without the auth prefix (#5318)', async () => {
    const navbar = await createNavbar([]);

    expect(navbar.lfid()).toBe('alovelace');
  });

  it('presents the Me lens as Home and leaves the other lenses as they are', async () => {
    const navbar = await createNavbar([]);

    expect(navbar.lensTabs().map((lens) => lens.label)).toEqual(['Home', ALL_LENSES.project.label]);
    expect(navbar.lensTabs()[0].activeIcon).toBe('fa-solid fa-house');
  });

  it('orders role marks by persona priority with each role’s navbar ink', async () => {
    const navbar = await createNavbar([], ['contributor', 'board-member', 'maintainer']);

    expect(navbar.roleMarks().map((role) => role.persona)).toEqual(['board-member', 'maintainer', 'contributor']);
    expect(navbar.roleMarks()[0].ink).toBe(NAVBAR_ROLE_STYLES['board-member'].ink);
  });

  it('turns a role’s projects into chips, taking the tier from detection and else from the role’s scope', async () => {
    const navbar = await createNavbar([], ['board-member'], {
      'board-member': [
        { projectUid: 'uid-k8s', projectSlug: 'kubernetes', projectName: 'Kubernetes' },
        { projectUid: 'uid-cncf', projectSlug: 'cncf', projectName: null },
      ],
    });

    const [mark] = navbar.roleMarks();

    expect(mark.projects.map((project) => [project.slug, project.name, project.isFoundation])).toEqual([
      ['kubernetes', 'Kubernetes', false],
      ['cncf', 'cncf', true],
    ]);
    expect(mark.chips).toEqual([
      { key: 'kubernetes', label: 'Kubernetes' },
      { key: 'cncf', label: 'cncf' },
    ]);
  });

  it('opens a role’s projects in a lens the viewer has, and lists one with no such lens as a plain label', async () => {
    const projects = {
      'board-member': [
        { projectUid: 'uid-k8s', projectSlug: 'kubernetes', projectName: 'Kubernetes' },
        { projectUid: 'uid-cncf', projectSlug: 'cncf', projectName: 'CNCF' },
      ],
    };

    // Board Member with Foundation but no Project lens: the confirmed non-foundation project has nowhere to open.
    const [foundationOnly] = (await createNavbar([], ['board-member'], projects, { lenses: [ALL_LENSES.me, ALL_LENSES.foundation] })).roleMarks();
    expect(foundationOnly.projects.map((project) => [project.slug, project.lens])).toEqual([
      ['kubernetes', null],
      ['cncf', 'foundation'],
    ]);
    expect(foundationOnly.chips).toEqual([
      { key: 'kubernetes', label: 'Kubernetes', static: true },
      { key: 'cncf', label: 'CNCF' },
    ]);

    // Project-only viewer: a foundation opens in the Project lens, as the selector shows it.
    const [projectOnly] = (await createNavbar([], ['board-member'], projects)).roleMarks();
    expect(projectOnly.projects.map((project) => project.lens)).toEqual(['project', 'project']);
  });

  it('trusts only an enrichment-resolved tier, falling back to the role’s scope before enrichment or on a batch miss', async () => {
    const projects = { 'board-member': [{ projectUid: 'uid-k8s', projectSlug: 'kubernetes', projectName: 'Kubernetes' }] };

    const [unenriched] = (await createNavbar([], ['board-member'], projects, { tierResolved: false })).roleMarks();
    const [enriched] = (await createNavbar([], ['board-member'], projects)).roleMarks();

    expect(unenriched.projects[0].isFoundation).toBe(true);
    expect(enriched.projects[0].isFoundation).toBe(false);
  });

  it('marks the Documentation button active anywhere under /docs, and only there', async () => {
    expect((await createNavbar([], [], {}, { url: '/docs/meetings/schedule-meeting' })).isDocsActive()).toBe(true);
    expect((await createNavbar([], [], {}, { url: '/docs' })).isDocsActive()).toBe(true);
    expect((await createNavbar([], [], {}, { url: '/meetings' })).isDocsActive()).toBe(false);
  });

  it('opens the create dialog on its type step through the shared dialog service', async () => {
    const navbar = await createNavbar([]);
    openCreateArtifactDialog.mockClear();

    navbar.openCreateDialog();

    expect(openCreateArtifactDialog).toHaveBeenCalledWith();
  });

  it('closes its body-level overlays as soon as the mobile drawer starts closing', async () => {
    const navbar = await createNavbar([], [], {}, { mobile: true });
    // The context selectors' panels are appended to `body` too; the template is empty, so stand in for them.
    const closeProjectPanel = vi.fn();
    const closeOrgPanel = vi.fn();
    Object.assign(navbar, { projectSelector: () => ({ closePanel: closeProjectPanel }), orgSelector: () => ({ closePanel: closeOrgPanel }) });
    const appService = TestBed.inject(AppService);
    appService.openMobileSidebar();
    TestBed.tick();
    const hideWithin = vi.spyOn(NavTooltipDirective, 'hideWithin');

    appService.closeMobileSidebar();
    TestBed.tick();
    expect(hideWithin).toHaveBeenCalledTimes(1);
    expect(closeProjectPanel).toHaveBeenCalledTimes(1);
    expect(closeOrgPanel).toHaveBeenCalledTimes(1);
    hideWithin.mockRestore();
  });

  it('announces the no-access state only through the same gate that shows the visible panel', async () => {
    const resolved = await createNavbar([], [], {}, { lens: 'foundation' });
    resolved.hydrated.set(false);
    expect(resolved.menuStateReady()).toBe(false);
    expect(resolved.announcedNoAccessState()).toBeNull();
    resolved.hydrated.set(true);
    expect(resolved.menuStateReady()).toBe(true);
    expect(resolved.announcedNoAccessState()).toBe(resolved.showNoAccessState());
    expect(resolved.announcedNoAccessState()).toBe('foundation');

    // Still pending: neither the panel nor the live region shows a state.
    const pending = await createNavbar([], [], {}, { lens: 'foundation', itemsPending: true });
    pending.hydrated.set(true);
    expect(pending.menuStateReady()).toBe(false);
    expect(pending.announcedNoAccessState()).toBeNull();
  });

  it('keeps the lookup-error card (not the skeleton) up while a retry runs', async () => {
    const navbar = await createNavbar([], [], {}, { lens: 'foundation', itemsPending: true, lookupFailed: true, retrying: true });

    expect(navbar.retryingLookups()).toBe(true);
    expect(navbar.menuPending()).toBe(false);
    expect(navbar.showNoAccessState()).toBe('foundation');
  });

  it('shows the no-access state once an empty project or foundation menu has resolved', async () => {
    expect((await createNavbar([], [], {}, { lens: 'foundation' })).showNoAccessState()).toBe('foundation');
    expect((await createNavbar([], [], {}, { lens: 'project' })).showNoAccessState()).toBe('project');
  });

  it('keeps the no-access state hidden while the menu is still pending, when it has items, or off a nav lens', async () => {
    expect((await createNavbar([], [], {}, { lens: 'project', itemsPending: true })).showNoAccessState()).toBeNull();
  });

  it('holds the skeleton while an empty nav-lens menu is pending, and only then', async () => {
    expect((await createNavbar([], [], {}, { lens: 'project', itemsPending: true })).menuPending()).toBe(true);
    expect((await createNavbar([], [], {}, { lens: 'project' })).menuPending()).toBe(false);
    expect((await createNavbar([], [], {}, { lens: 'me', itemsPending: true })).menuPending()).toBe(false);
    expect((await createNavbar([{ label: 'Dashboard', routerLink: '/project/overview' }], [], {}, { lens: 'project' })).showNoAccessState()).toBeNull();
    expect((await createNavbar([], [], {}, { lens: 'me' })).showNoAccessState()).toBeNull();
  });

  it('marks the empty-menu state as a failed lookup, not a denial, and retries through the service', async () => {
    const failed = await createNavbar([], [], {}, { lens: 'foundation', lookupFailed: true });
    const denied = await createNavbar([], [], {}, { lens: 'foundation' });

    expect(failed.showNoAccessState()).toBe('foundation');
    expect(failed.menuLookupFailed()).toBe(true);
    expect(denied.menuLookupFailed()).toBe(false);

    retryMenuLookups.mockClear();
    failed.retryMenu();
    expect(retryMenuLookups).toHaveBeenCalledTimes(1);
  });

  it('offers an inline retry when a lookup failed but the menu still has items (#3824)', async () => {
    const items: SidebarMenuItem[] = [{ label: 'Dashboard', routerLink: '/foundation/overview' }];
    const partial = await createNavbar(items, [], {}, { lens: 'foundation', lookupFailed: true });
    partial.hydrated.set(true);

    expect(partial.showNoAccessState()).toBeNull();
    expect(partial.showPartialLookupFailed()).toBe(true);
    expect(partial.announcedPartialLookupFailed()).toBe(true);

    retryMenuLookups.mockClear();
    partial.retryMenu();
    expect(retryMenuLookups).toHaveBeenCalledTimes(1);

    // The row stays up, busy, while that retry runs.
    expect((await createNavbar(items, [], {}, { lens: 'foundation', itemsPending: true, retrying: true })).showPartialLookupFailed()).toBe(true);
  });

  it('leaves the inline retry to the error card when the menu is empty, and hides it when nothing failed', async () => {
    const empty = await createNavbar([], [], {}, { lens: 'foundation', lookupFailed: true });
    expect(empty.showNoAccessState()).toBe('foundation');
    expect(empty.showPartialLookupFailed()).toBe(false);

    const healthy = await createNavbar([{ label: 'Dashboard', routerLink: '/foundation/overview' }], [], {}, { lens: 'foundation' });
    expect(healthy.showPartialLookupFailed()).toBe(false);

    // Off the foundation / project lenses the failed lookups don't shape the menu: no row on Home or Org.
    expect((await createNavbar([{ label: 'Dashboard', routerLink: '/' }], [], {}, { lens: 'me', lookupFailed: true })).showPartialLookupFailed()).toBe(false);
    expect(
      (await createNavbar([{ label: 'Overview', routerLink: '/company/overview' }], [], {}, { lens: 'org', lookupFailed: true })).showPartialLookupFailed()
    ).toBe(false);

    // Not announced before the visible panel shows the row.
    const unhydrated = await createNavbar([{ label: 'Dashboard', routerLink: '/foundation/overview' }], [], {}, { lens: 'foundation', lookupFailed: true });
    unhydrated.hydrated.set(false);
    expect(unhydrated.showPartialLookupFailed()).toBe(true);
    expect(unhydrated.announcedPartialLookupFailed()).toBe(false);
    // Nor pinned: the visible notice and its announcement share one gate.
    expect(unhydrated.menuNoticeCount()).toBe(0);
  });

  describe('mobile lens tabs preview a lens menu (#4208)', () => {
    const pickTemplate =
      '<a class="lfxn__item" href="/foundation/meetings" data-testid="pick">Meetings</a>' +
      '<a class="lfxn__item" href="https://docs.example.org" data-testid="external">Docs</a>';

    const lensServiceOf = () => TestBed.inject(LensService) as unknown as ReturnType<typeof createLensServiceFake>;

    it('switches lens and lands on its page from the desktop tabs, as before', async () => {
      const navbar = await createNavbar([], [], {}, { lens: 'me' });
      const lensService = lensServiceOf();

      navbar.switchLens('project');

      expect(lensService.switchLens).toHaveBeenCalledWith('project');
      expect(lensService.previewMenuLens).not.toHaveBeenCalled();
    });

    it('only previews the lens menu in the drawer: no navigation, the drawer stays open and the page lens is untouched', async () => {
      const navbar = await createNavbar([], [], {}, { lens: 'me', mobile: true });
      const lensService = lensServiceOf();
      const appService = TestBed.inject(AppService);
      appService.openMobileSidebar();
      TestBed.tick();

      navbar.switchLens('project');

      expect(lensService.previewMenuLens).toHaveBeenCalledWith('project');
      expect(lensService.switchLens).not.toHaveBeenCalled();
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
      expect(appService.showMobileSidebar()).toBe(true);
      expect(navbar.activeLensId()).toBe('project');
      expect(lensService.activeLens()).toBe('me');
    });

    it('drops the preview when the drawer closes without a pick, leaving the page lens as it was', async () => {
      const navbar = await createNavbar([], [], {}, { lens: 'me', mobile: true });
      const lensService = lensServiceOf();
      const appService = TestBed.inject(AppService);
      appService.openMobileSidebar();
      TestBed.tick();
      navbar.switchLens('project');

      appService.closeMobileSidebar();
      TestBed.tick();

      expect(lensService.clearMenuLensPreview).toHaveBeenCalled();
      expect(lensService.menuLens()).toBe('me');
      expect(lensService.activeLens()).toBe('me');
      expect(lensService.setLens).not.toHaveBeenCalled();
      expect(lensService.commitMenuLens).not.toHaveBeenCalled();
    });

    it('drops the preview when the drawer navbar is destroyed before the drawer reports closing (a jump to another layout)', async () => {
      const fixture = await createNavbarFixture([], [], {}, { lens: 'me', mobile: true });
      const lensService = lensServiceOf();
      (fixture.componentInstance as unknown as NavbarView).switchLens('project');

      fixture.destroy();

      expect(lensService.previewingMenuLens()).toBe(false);
      expect(lensService.activeLens()).toBe('me');
    });

    it('commits the previewed lens when a page link in its menu is followed, before the router sees the click', async () => {
      const fixture = await createNavbarFixture([], [], {}, { lens: 'me', mobile: true, template: pickTemplate });
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const lensService = lensServiceOf();
      navbar.switchLens('project');
      const link = fixture.nativeElement.querySelector('[data-testid="pick"]') as HTMLAnchorElement;
      // Stands in for RouterLink's own listener on the anchor: the lens must already be committed when it runs.
      let lensWhenRouted: Lens | null = null;
      link.addEventListener('click', (event) => {
        lensWhenRouted = lensService.activeLens();
        event.preventDefault();
      });

      link.click();

      expect(lensWhenRouted).toBe('project');
      expect(lensService.commitMenuLens).toHaveBeenCalledTimes(1);
      expect(lensService.previewingMenuLens()).toBe(false);
    });

    it('commits nothing for an external link, a modified click or a click without a preview', async () => {
      const fixture = await createNavbarFixture([], [], {}, { lens: 'me', mobile: true, template: pickTemplate });
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const lensService = lensServiceOf();
      const pick = fixture.nativeElement.querySelector('[data-testid="pick"]') as HTMLAnchorElement;
      const external = fixture.nativeElement.querySelector('[data-testid="external"]') as HTMLAnchorElement;
      for (const link of [pick, external]) link.addEventListener('click', (event) => event.preventDefault());

      pick.click();
      expect(lensService.commitMenuLens).not.toHaveBeenCalled();

      navbar.switchLens('project');
      external.click();
      pick.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }));

      expect(lensService.commitMenuLens).not.toHaveBeenCalled();
      expect(lensService.activeLens()).toBe('me');
    });

    it("lands an organization picked in a previewed Org Lens on that organization's overview, with Org Lens committed", async () => {
      const navbar = await createNavbar([], [], {}, { lens: 'me', mobile: true, lenses: [ALL_LENSES.me, ALL_LENSES.org] });
      const lensService = lensServiceOf();
      navbar.switchLens('org');

      navbar.onOrgSelected();

      expect(lensService.activeLens()).toBe('org');
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/company', 'acme', 'overview']);
    });

    // #4133: a roll-up picked in a previewed Org Lens keeps the selector's landing, its Memberships page.
    it('lands a roll-up picked in a previewed Org Lens on its home page', async () => {
      const navbar = await createNavbar([], [], {}, { lens: 'me', mobile: true, lenses: [ALL_LENSES.me, ALL_LENSES.org] });
      vi.mocked(TestBed.inject(OrgLensNavigationService).orgLensHomePage).mockReturnValue('memberships');
      navbar.switchLens('org');

      navbar.onOrgSelected();

      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/company', 'acme', 'memberships']);
    });

    it('only closes the drawer on an organization pick without a preview, leaving the address to the selector', async () => {
      const navbar = await createNavbar([], [], {}, { lens: 'org', mobile: true, lenses: [ALL_LENSES.me, ALL_LENSES.org] });
      const lensService = lensServiceOf();
      const appService = TestBed.inject(AppService);
      appService.openMobileSidebar();

      navbar.onOrgSelected();

      expect(appService.showMobileSidebar()).toBe(false);
      expect(lensService.commitMenuLens).not.toHaveBeenCalled();
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    });
  });

  describe('lens-tab pill (#3825)', () => {
    /** A ResizeObserver stand-in: records what it observes and lets a test fire its callback. */
    class FakeResizeObserver {
      public static readonly instances: FakeResizeObserver[] = [];
      public readonly observe = vi.fn();
      public readonly disconnect = vi.fn();

      public constructor(public readonly callback: () => void) {
        FakeResizeObserver.instances.push(this);
      }
    }

    // Only the measured markup: the tab group and its active tab.
    const tabsTemplate =
      '<div #lensTabGroup><button type="button" class="lfxn__tab">Home</button><button type="button" class="lfxn__tab is-active">Project</button></div>';

    afterEach(() => {
      vi.unstubAllGlobals();
      FakeResizeObserver.instances.length = 0;
    });

    it('re-measures the active tab when the group resizes, and stops observing on destroy', async () => {
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
      const fixture = await createNavbarFixture([], [], {}, { lens: 'project', template: tabsTemplate });
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const group = fixture.nativeElement.querySelector('div') as HTMLElement;
      const active = group.querySelector('.is-active') as HTMLElement;

      // jsdom lays nothing out: an unmeasurable (0px) tab leaves the pill to the active tab's own styling.
      expect(navbar.tabIndicator()).toBeNull();
      expect(FakeResizeObserver.instances).toHaveLength(1);
      const [observer] = FakeResizeObserver.instances;
      expect(observer.observe).toHaveBeenCalledWith(group);

      // The group gets laid out (e.g. the mobile drawer opens): the resize callback places the pill.
      Object.defineProperty(active, 'offsetLeft', { configurable: true, value: 12 });
      Object.defineProperty(active, 'offsetWidth', { configurable: true, value: 64 });
      observer.callback();
      expect(navbar.tabIndicator()).toEqual({ left: 12, width: 64 });

      fixture.destroy();
      expect(observer.disconnect).toHaveBeenCalledTimes(1);
    });

    it('leaves the pill unplaced where ResizeObserver is unavailable', async () => {
      vi.stubGlobal('ResizeObserver', undefined);
      const fixture = await createNavbarFixture([], [], {}, { lens: 'project', template: tabsTemplate });

      expect((fixture.componentInstance as unknown as NavbarView).tabIndicator()).toBeNull();
      expect(() => fixture.destroy()).not.toThrow();
    });
  });

  describe('sidebar collapse', () => {
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      localStorage.clear();
      sessionStorage.clear();
    });

    /** Reports every viewport as narrow when `narrow`, and the device as touch when `touch`; otherwise matches nothing. */
    const stubViewport = (narrow: boolean, touch = false): void => {
      vi.stubGlobal(
        'matchMedia',
        vi.fn(
          (media: string) =>
            ({
              matches: (narrow && media.includes('max-width')) || (touch && media.includes('pointer: coarse')),
              media,
              addEventListener: vi.fn(),
              removeEventListener: vi.fn(),
            }) as unknown as MediaQueryList
        )
      );
    };

    const click = new MouseEvent('click', { detail: 1 });

    it('docks to the rail from the toggle, relabelling it and moving rail tooltips beside their triggers', async () => {
      stubViewport(false);
      const fixture = await createNavbarFixture([]);
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const collapse = TestBed.inject(NavbarCollapseService);

      expect(navbar.toggleLabel()).toBe('Close sidebar');
      expect(navbar.headTooltipPlacement()).toBe('bottom');

      navbar.onToggleClick(click);
      await fixture.whenStable();
      expect(collapse.collapsed()).toBe(true);
      expect(navbar.railVisible()).toBe(true);
      expect(navbar.toggleLabel()).toBe('Show sidebar');
      expect(navbar.headTooltipPlacement()).toBe('right');
      expect(fixture.nativeElement.classList).toContain('is-collapsed');
    });

    it('shows the sidebar over the page from the rail’s toggle, then docks it open from the peek', async () => {
      stubViewport(false);
      const fixture = await createNavbarFixture([]);
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const collapse = TestBed.inject(NavbarCollapseService);
      collapse.setCollapsed(true);
      await fixture.whenStable();

      navbar.onToggleClick(click);
      await fixture.whenStable();
      expect(collapse.peek()).toBe(true);
      expect(collapse.peekPinned()).toBe(false);
      expect(collapse.collapsed()).toBe(true);
      expect(collapse.overlay()).toBe(true);
      expect(navbar.showSidebarToggle()).toBe(true);
      expect(fixture.nativeElement.classList).toContain('is-overlay');
      expect(fixture.nativeElement.classList).not.toContain('is-collapsed');

      navbar.onToggleClick(click);
      await fixture.whenStable();
      expect(collapse.collapsed()).toBe(false);
      expect(collapse.peek()).toBe(false);
      expect(fixture.nativeElement.classList).not.toContain('is-collapsed');
    });

    it('drives the toggle’s Show sidebar label, bars icon and aria-expanded from the rail state', async () => {
      stubViewport(false);
      // A copy of the toggle's bindings in navbar.component.html (without the tooltip directive the test module leaves out):
      // this checks the state they read, not the real markup, which the fixture cannot render with its faked router.
      const toggleTemplate = `
        <button type="button" data-testid="navbar-collapse-toggle" [attr.aria-label]="toggleLabel()" [attr.aria-expanded]="!railVisible()">
          @if (railVisible()) {
            <i class="fa-light fa-bars" aria-hidden="true"></i>
          } @else {
            <svg aria-hidden="true"></svg>
          }
        </button>`;
      const fixture = await createNavbarFixture([], [], {}, { template: toggleTemplate });
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const collapse = TestBed.inject(NavbarCollapseService);
      const toggle = fixture.nativeElement.querySelector('[data-testid="navbar-collapse-toggle"]') as HTMLElement;
      collapse.setCollapsed(true);
      await fixture.whenStable();

      expect(navbar.toggleLabel()).toBe('Show sidebar');
      expect(toggle.getAttribute('aria-label')).toBe('Show sidebar');
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(toggle.querySelector('i.fa-light.fa-bars')).not.toBeNull();

      navbar.onToggleClick(click);
      await fixture.whenStable();
      expect(toggle.getAttribute('aria-label')).toBe('Keep sidebar open');
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(toggle.querySelector('.fa-bars')).toBeNull();
    });

    it('never peeks open from the pointer moving over the rail: only the toggle’s click shows the sidebar', async () => {
      stubViewport(false);
      const fixture = await createNavbarFixture([], [], {}, { template: '<nav #panel><button type="button" data-flip="side">Toggle</button></nav>' });
      const collapse = TestBed.inject(NavbarCollapseService);
      const toggle = fixture.nativeElement.querySelector('[data-flip="side"]') as HTMLElement;
      collapse.setCollapsed(true);
      vi.useFakeTimers();

      toggle.dispatchEvent(new MouseEvent('mouseenter'));
      toggle.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 20, clientY: 20 }));
      vi.advanceTimersByTime(1000);
      expect(collapse.peek()).toBe(false);
      vi.useRealTimers();
    });

    it('pins the peek a touch device opens from the rail, as it has no pointer to leave it', async () => {
      stubViewport(false, true);
      const fixture = await createNavbarFixture([]);
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const collapse = TestBed.inject(NavbarCollapseService);
      collapse.setCollapsed(true);
      await fixture.whenStable();

      expect(collapse.touch()).toBe(true);
      navbar.onToggleClick(click);
      expect(collapse.peek()).toBe(true);
      expect(collapse.peekPinned()).toBe(true);
    });

    it('docks open from a wide-viewport peek instead of closing it', async () => {
      stubViewport(false);
      const fixture = await createNavbarFixture([]);
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const collapse = TestBed.inject(NavbarCollapseService);
      collapse.setCollapsed(true);
      collapse.openPeek();

      expect(navbar.toggleLabel()).toBe('Keep sidebar open');
      expect(navbar.showSidebarToggle()).toBe(true);
      navbar.onToggleClick(click);

      expect(collapse.collapsed()).toBe(false);
      expect(collapse.peek()).toBe(false);
    });

    it('opens a peek from the toggle on a narrow viewport that closes as the pointer leaves, without touching the preference', async () => {
      stubViewport(true);
      const fixture = await createNavbarFixture([]);
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const collapse = TestBed.inject(NavbarCollapseService);

      expect(navbar.railVisible()).toBe(true);
      navbar.onToggleClick(click);

      expect(collapse.peek()).toBe(true);
      expect(collapse.peekPinned()).toBe(false);
      expect(collapse.collapsed()).toBe(false);
      expect(navbar.railVisible()).toBe(false);
    });

    describe('closing a peek', () => {
      const panelTemplate = '<nav #panel><button type="button" class="inside">Menu item</button></nav><button type="button" class="outside">Page</button>';
      const move = (x: number): void => {
        document.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: 100 }));
      };

      /** A desktop navbar docked to the rail, its panel laid out 280px wide from x=8 when it peeks. */
      const createPeekFixture = async (routerEvents?: Observable<unknown>) => {
        stubViewport(false);
        const navigation = routerEvents ? { extras: {}, trigger: 'imperative' } : null;
        const fixture = await createNavbarFixture([], [], {}, { template: panelTemplate, routerEvents, navigation });
        const panel = fixture.nativeElement.querySelector('nav') as HTMLElement;
        vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(new DOMRect(8, 8, 280, 800));
        const collapse = TestBed.inject(NavbarCollapseService);
        collapse.setCollapsed(true);
        vi.useFakeTimers();
        return { fixture, panel, collapse, navbar: fixture.componentInstance as unknown as NavbarView };
      };

      afterEach(() => {
        vi.useRealTimers();
      });

      it('closes a peek opened from the rail’s toggle once the pointer leaves the panel', async () => {
        const { collapse, navbar } = await createPeekFixture();
        navbar.onToggleClick(click);
        expect(collapse.peek()).toBe(true);

        move(20);
        vi.advanceTimersByTime(1000);
        expect(collapse.peek()).toBe(true);

        move(600);
        vi.advanceTimersByTime(NAVBAR_PEEK_CLOSE_DELAY_MS);
        expect(collapse.peek()).toBe(false);
        expect(collapse.collapsed()).toBe(true);
      });

      it('closes an unpinned peek 150ms after the pointer leaves the panel, unless it comes back', async () => {
        const { collapse } = await createPeekFixture();
        collapse.openPeek();

        move(600);
        vi.advanceTimersByTime(100);
        move(100);
        vi.advanceTimersByTime(200);
        expect(collapse.peek()).toBe(true);

        move(600);
        vi.advanceTimersByTime(NAVBAR_PEEK_CLOSE_DELAY_MS);
        expect(collapse.peek()).toBe(false);
      });

      it('closes 150ms after the pointer leaves, however much it keeps moving outside', async () => {
        const { collapse } = await createPeekFixture();
        collapse.openPeek();

        move(600);
        vi.advanceTimersByTime(100);
        move(650);
        vi.advanceTimersByTime(NAVBAR_PEEK_CLOSE_DELAY_MS - 100);
        expect(collapse.peek()).toBe(false);
      });

      it('stays open while the pointer is on one of its tooltips outside the panel', async () => {
        const { collapse } = await createPeekFixture();
        const tooltip = document.createElement('div');
        tooltip.className = 'lfxn-tooltip';
        document.body.appendChild(tooltip);
        collapse.openPeek();

        tooltip.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 320, clientY: 100 }));
        vi.advanceTimersByTime(1000);
        expect(collapse.peek()).toBe(true);

        move(600);
        vi.advanceTimersByTime(NAVBAR_PEEK_CLOSE_DELAY_MS);
        expect(collapse.peek()).toBe(false);
        tooltip.remove();
      });

      it('stays open under a menu opened from it, and re-checks the pointer once the menu closes', async () => {
        const { collapse, navbar } = await createPeekFixture();
        collapse.openPeek();
        navbar.brandMenuOpen.set(true);
        TestBed.tick();

        move(600);
        vi.advanceTimersByTime(1000);
        expect(collapse.peek()).toBe(true);

        navbar.brandMenuOpen.set(false);
        TestBed.tick();
        vi.advanceTimersByTime(NAVBAR_PEEK_RECHECK_DELAY_MS);
        expect(collapse.peek()).toBe(false);
      });

      it('stays open while keyboard focus is inside it, and re-checks once focus leaves', async () => {
        const { fixture, panel, collapse } = await createPeekFixture();
        const inside = panel.querySelector('.inside') as HTMLElement;
        const outside = fixture.nativeElement.querySelector('.outside') as HTMLElement;
        collapse.openPeek();
        inside.focus();
        vi.spyOn(inside, 'matches').mockImplementation((selector: string) => selector === ':focus-visible');

        move(600);
        vi.advanceTimersByTime(1000);
        expect(collapse.peek()).toBe(true);

        outside.focus();
        inside.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }));
        vi.advanceTimersByTime(NAVBAR_PEEK_CLOSE_DELAY_MS);
        expect(collapse.peek()).toBe(false);
      });

      it('keeps an unpinned peek open through a navigation picked from it, closing once the pointer leaves', async () => {
        const events = new Subject<unknown>();
        const { collapse } = await createPeekFixture(events);
        collapse.openPeek();

        move(100);
        events.next(new NavigationEnd(1, '/company/acme/overview', '/company/acme/overview'));
        vi.advanceTimersByTime(1000);
        expect(collapse.peek()).toBe(true);

        move(600);
        vi.advanceTimersByTime(NAVBAR_PEEK_CLOSE_DELAY_MS);
        expect(collapse.peek()).toBe(false);
      });

      it('keeps an unpinned peek open through a navigation while the pointer is on one of its tooltips outside the panel', async () => {
        const events = new Subject<unknown>();
        const { collapse } = await createPeekFixture(events);
        const tooltip = document.createElement('div');
        tooltip.className = 'lfxn-tooltip';
        document.body.appendChild(tooltip);
        collapse.openPeek();

        tooltip.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 320, clientY: 100 }));
        events.next(new NavigationEnd(1, '/project/overview', '/project/overview'));
        expect(collapse.peek()).toBe(true);

        move(600);
        vi.advanceTimersByTime(NAVBAR_PEEK_CLOSE_DELAY_MS);
        expect(collapse.peek()).toBe(false);
        tooltip.remove();
      });

      it('closes an unpinned peek on a navigation once the tooltip the pointer was on is gone (a role chip clicked)', async () => {
        const events = new Subject<unknown>();
        const { collapse } = await createPeekFixture(events);
        const tooltip = document.createElement('div');
        tooltip.className = 'lfxn-tooltip';
        document.body.appendChild(tooltip);
        collapse.openPeek();

        tooltip.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 320, clientY: 100 }));
        tooltip.remove();
        events.next(new NavigationEnd(1, '/project/overview', '/project/overview'));
        expect(collapse.peek()).toBe(false);
      });

      it('closes an unpinned peek on a navigation once the pointer is off it', async () => {
        const events = new Subject<unknown>();
        const { collapse } = await createPeekFixture(events);
        collapse.openPeek();

        move(600);
        events.next(new NavigationEnd(1, '/meetings', '/meetings'));
        expect(collapse.peek()).toBe(false);
      });

      it('closes a pinned peek on a navigation picked from it, even with the pointer over it', async () => {
        const events = new Subject<unknown>();
        const { collapse } = await createPeekFixture(events);
        collapse.openPeek(true);

        move(100);
        events.next(new NavigationEnd(1, '/meetings', '/meetings'));
        expect(collapse.peek()).toBe(false);
      });

      it('closes on Escape', async () => {
        const { collapse } = await createPeekFixture();
        collapse.openPeek();

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(collapse.peek()).toBe(false);
      });

      it('leaves the first Escape to an open navbar tooltip, closing on the next', async () => {
        const { collapse } = await createPeekFixture();
        const tooltip = document.createElement('div');
        tooltip.className = 'lfxn-tooltip';
        document.body.appendChild(tooltip);
        collapse.openPeek();

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(collapse.peek()).toBe(true);

        tooltip.remove();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(collapse.peek()).toBe(false);
      });

      it('keeps a pinned peek open as the pointer leaves, and closes it on an outside click', async () => {
        const { fixture, panel, collapse } = await createPeekFixture();
        collapse.openPeek(true);

        move(600);
        vi.advanceTimersByTime(1000);
        panel.querySelector('.inside')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(collapse.peek()).toBe(true);

        (fixture.nativeElement.querySelector('.outside') as HTMLElement).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(collapse.peek()).toBe(false);
      });

      it('closes an unpinned peek opened from the keyboard on an outside click, before the pointer has moved', async () => {
        const { fixture, panel, collapse } = await createPeekFixture();
        collapse.openPeek();

        panel.querySelector('.inside')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(collapse.peek()).toBe(true);

        (fixture.nativeElement.querySelector('.outside') as HTMLElement).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(collapse.peek()).toBe(false);
      });

      it('closes a pinned peek when keyboard focus leaves it', async () => {
        const { fixture, panel, collapse } = await createPeekFixture();
        collapse.openPeek(true);
        const inside = panel.querySelector('.inside') as HTMLElement;
        const outside = fixture.nativeElement.querySelector('.outside') as HTMLElement;

        inside.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: panel }));
        expect(collapse.peek()).toBe(true);

        inside.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }));
        expect(collapse.peek()).toBe(false);
      });
    });

    it('repeats the footer actions in the account menu on the rail only, not over a peek or the open panel', async () => {
      stubViewport(false);
      // The account menu's gated rows as navbar.component.html renders them, behind railVisible().
      const menuTemplate = `
        <nav #panel>
          @if (railVisible()) {
            <button type="button" data-testid="lens-docs-menu-item">Documentation</button>
            <button type="button" data-testid="lens-changelog-menu-item">What's New</button>
          }
        </nav>`;
      const fixture = await createNavbarFixture([], [], {}, { template: menuTemplate });
      const collapse = TestBed.inject(NavbarCollapseService);
      const rows = (): number => fixture.nativeElement.querySelectorAll('[data-testid="lens-docs-menu-item"], [data-testid="lens-changelog-menu-item"]').length;
      expect(rows()).toBe(0);

      collapse.setCollapsed(true);
      await fixture.whenStable();
      expect(rows()).toBe(2);

      collapse.openPeek();
      await fixture.whenStable();
      expect(rows()).toBe(0);
    });

    it('moves keyboard focus to the brand when a narrow-viewport peek hides the toggle, keeping it there once Escape returns the rail', async () => {
      stubViewport(true);
      // The head's controls as navbar.component.html renders them: the brand, and the toggle behind showSidebarToggle().
      const headTemplate = `
        <nav #panel>
          <button type="button" class="lfxn__brand">Brand</button>
          @if (showSidebarToggle()) {
            <button type="button" data-flip="side" (click)="onToggleClick($event)">Toggle</button>
          }
        </nav>`;
      const fixture = await createNavbarFixture([], [], {}, { template: headTemplate });
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const collapse = TestBed.inject(NavbarCollapseService);
      const brand = fixture.nativeElement.querySelector('.lfxn__brand') as HTMLElement;
      (fixture.nativeElement.querySelector('[data-flip="side"]') as HTMLElement).focus();

      navbar.onToggleClick(new MouseEvent('click', { detail: 0 }));
      await fixture.whenStable();
      expect(collapse.peek()).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-flip="side"]')).toBeNull();
      expect(document.activeElement).toBe(brand);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();
      expect(collapse.peek()).toBe(false);
      // Back on the rail the toggle returns, and focus stays on the brand, which the rail still shows.
      expect(fixture.nativeElement.querySelector('[data-flip="side"]')).not.toBeNull();
      expect(document.activeElement).toBe(brand);
    });

    it('hides the toggle over a narrow-viewport peek, which cannot dock open, and shows it again on the rail', async () => {
      stubViewport(true);
      const fixture = await createNavbarFixture([]);
      const navbar = fixture.componentInstance as unknown as NavbarView;
      const collapse = TestBed.inject(NavbarCollapseService);
      expect(navbar.showSidebarToggle()).toBe(true);

      collapse.openPeek();
      await fixture.whenStable();
      expect(navbar.showSidebarToggle()).toBe(false);

      collapse.resetPeek();
      await fixture.whenStable();
      expect(navbar.showSidebarToggle()).toBe(true);
    });

    it('closes an unpinned peek on a navigation the viewer made', async () => {
      stubViewport(false);
      const events = new Subject<unknown>();
      await createNavbarFixture([], [], {}, { routerEvents: events, navigation: { extras: {}, trigger: 'imperative' } });
      const collapse = TestBed.inject(NavbarCollapseService);
      collapse.setCollapsed(true);
      collapse.openPeek();

      events.next(new NavigationEnd(1, '/meetings', '/meetings'));
      expect(collapse.peek()).toBe(false);
    });

    it('leaves the desktop peek to the desktop navbar: the mounted mobile drawer navbar never closes it', async () => {
      stubViewport(false);
      const events = new Subject<unknown>();
      await createNavbarFixture([], [], {}, { mobile: true, routerEvents: events, navigation: { extras: {}, trigger: 'imperative' } });
      const collapse = TestBed.inject(NavbarCollapseService);
      collapse.setCollapsed(true);
      collapse.openPeek();

      events.next(new NavigationEnd(1, '/meetings', '/meetings'));
      expect(collapse.peek()).toBe(true);
    });

    it('keeps a pinned peek open while a page rewrites its own address, and closes it on a real navigation', async () => {
      // A touch device pins its peeks: the only way a peek is pinned now.
      stubViewport(false, true);
      const events = new Subject<unknown>();
      const navigation = { extras: { replaceUrl: true }, trigger: 'imperative' };
      await createNavbarFixture([], [], {}, { routerEvents: events, navigation });
      const collapse = TestBed.inject(NavbarCollapseService);
      collapse.setCollapsed(true);
      collapse.openPeek(true);

      events.next(new NavigationEnd(1, '/company/overview', '/company/overview?org=acme'));
      expect(collapse.peek()).toBe(true);

      navigation.trigger = 'popstate';
      events.next(new NavigationEnd(2, '/meetings', '/meetings'));
      expect(collapse.peek()).toBe(false);

      collapse.openPeek(true);
      navigation.extras.replaceUrl = false;
      navigation.trigger = 'imperative';
      events.next(new NavigationEnd(3, '/votes', '/votes'));
      expect(collapse.peek()).toBe(false);
    });

    it('moves focus to the toggle when the rail appears without a morph and hides the focused control', async () => {
      stubViewport(false);
      const fixture = await createNavbarFixture(
        [],
        [],
        {},
        {
          template: '<nav #panel><button type="button" data-flip="side">Toggle</button><a href="/meetings" class="link">Meetings</a></nav>',
        }
      );
      const collapse = TestBed.inject(NavbarCollapseService);
      const link = fixture.nativeElement.querySelector('.link') as HTMLElement;
      const toggle = fixture.nativeElement.querySelector('[data-flip="side"]') as HTMLElement;
      link.focus();

      collapse.setCollapsed(true);
      await fixture.whenStable();
      expect(document.activeElement).toBe(toggle);
    });

    it('never collapses the mobile drawer’s navbar', async () => {
      stubViewport(true);
      const fixture = await createNavbarFixture([], [], {}, { mobile: true });
      const navbar = fixture.componentInstance as unknown as NavbarView;

      expect(navbar.railVisible()).toBe(false);
      expect(navbar.showSidebarToggle()).toBe(false);
      expect(fixture.nativeElement.classList).not.toContain('lfxn-host--dock');
    });
  });
  describe('sidebar theme', () => {
    afterEach(() => localStorage.clear());

    type ThemeView = Record<'onSidebarThemeChange', (theme: string | null) => void>;

    it('restores a stored light theme on the desktop navbar once it has rendered', async () => {
      localStorage.setItem(NAVBAR_THEME_STORAGE_KEY, 'light');
      const fixture = await createNavbarFixture([]);
      fixture.detectChanges();

      expect(fixture.nativeElement.classList).toContain('is-light');
    });

    it('switches the desktop navbar between dark and light, remembering the choice', async () => {
      const fixture = await createNavbarFixture([]);
      const navbar = fixture.componentInstance as unknown as ThemeView;
      expect(fixture.nativeElement.classList).not.toContain('is-light');

      navbar.onSidebarThemeChange('light');
      fixture.detectChanges();
      expect(fixture.nativeElement.classList).toContain('is-light');
      expect(localStorage.getItem(NAVBAR_THEME_STORAGE_KEY)).toBe('light');

      navbar.onSidebarThemeChange('dark');
      fixture.detectChanges();
      expect(fixture.nativeElement.classList).not.toContain('is-light');
      expect(localStorage.getItem(NAVBAR_THEME_STORAGE_KEY)).toBe('dark');
    });

    it('ignores a value that is not a theme', async () => {
      const fixture = await createNavbarFixture([]);
      (fixture.componentInstance as unknown as ThemeView).onSidebarThemeChange(null);

      expect(TestBed.inject(NavbarThemeService).theme()).toBe('dark');
      expect(localStorage.getItem(NAVBAR_THEME_STORAGE_KEY)).toBeNull();
    });

    it('keeps the mobile drawer dark whatever the stored theme', async () => {
      localStorage.setItem(NAVBAR_THEME_STORAGE_KEY, 'light');
      const fixture = await createNavbarFixture([], [], {}, { mobile: true });
      TestBed.inject(NavbarThemeService).setTheme('light');
      fixture.detectChanges();

      expect(fixture.nativeElement.classList).not.toContain('is-light');
    });
  });
});
