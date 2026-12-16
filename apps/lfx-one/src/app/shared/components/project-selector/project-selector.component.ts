// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, NgClass } from '@angular/common';
import { Component, computed, ElementRef, inject, input, model, output, PLATFORM_ID, signal, Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
  BOARD_SCOPED_PERSONA_PRIORITY,
  FORMATION_ENABLED_FLAG,
  NAVBAR_DEFAULT_ROLE_STYLE,
  NAVBAR_ROLE_STYLES,
  PROJECT_SCOPED_PERSONA_PRIORITY,
} from '@lfx-one/shared/constants';
import {
  ContextSelectorVariant,
  DisplayLensItem,
  LensItem,
  NavbarRoleStyle,
  NavLens,
  PersonaType,
  ProjectContext,
  SelectorTab,
} from '@lfx-one/shared/interfaces';
import { FavoriteProjectsService } from '@services/favorite-projects.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { NavigationService } from '@services/navigation.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { NavTooltipDirective } from '@shared/directives/nav-tooltip.directive';
import { OnRenderDirective } from '@shared/directives/on-render.directive';
import { TagComponent } from '@components/tag/tag.component';
import { AutoFocus } from 'primeng/autofocus';
import { InputTextModule } from 'primeng/inputtext';
import { Popover, PopoverModule } from 'primeng/popover';
import { TooltipModule } from 'primeng/tooltip';
import { filter } from 'rxjs';

@Component({
  selector: 'lfx-project-selector',
  imports: [NavTooltipDirective, NgClass, ReactiveFormsModule, PopoverModule, InputTextModule, AutoFocus, OnRenderDirective, TooltipModule, TagComponent],
  templateUrl: './project-selector.component.html',
  styleUrl: './project-selector.component.scss',
})
export class ProjectSelectorComponent {
  private readonly favoriteProjectsService = inject(FavoriteProjectsService);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly navigationService = inject(NavigationService);
  private readonly personaService = inject(PersonaService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly platformId = inject(PLATFORM_ID);

  /** False while impersonating — the BFF blocks favorite writes then, so the star is hidden. */
  protected readonly favoritesAvailable = this.favoriteProjectsService.favoritesAvailable;

  /** GH-1955 — see `FORMATION_ENABLED_FLAG`'s doc comment for what this does and doesn't gate. */
  protected readonly formationFlagEnabled = this.featureFlagService.getBooleanFlag(FORMATION_ENABLED_FLAG, false);

  private readonly popoverRef = viewChild<Popover>('popover');
  private readonly triggerRef = viewChild<ElementRef<HTMLElement>>('selectorTrigger');

  public readonly lens = input.required<NavLens>();
  public readonly selectedProject = input<ProjectContext | null>(null);
  public readonly searchPlaceholder = input<string>('Search...');
  public readonly emptyMessage = input<string>('No results found');
  public readonly hybridMode = input<boolean>(false);
  /**
   * Optional curated item list. When non-null, the selector renders THIS list with local
   * search + tab filtering and no pagination, instead of pulling from `NavigationService`.
   * The create-artifact dialog uses it to present a writer-scoped list in the familiar
   * selector UI. When null (the default, and every sidebar caller), nav-backed behavior is
   * unchanged. Intended to be paired with `hybridMode` so the All/Foundations/Projects tabs show.
   *
   * Divergence to note: role badges (`resolveRolePersona`) and All-tab parent nesting
   * (`buildAllTabItems`) key off persona-detection data (`personaService.personaProjects()` /
   * `detectedProjects()`), NOT the curated `items`. A curated entry that is writer-reachable but
   * not persona-detected therefore renders without a role badge and flat (un-nested) in the All
   * tab. It remains fully selectable — this is a cosmetic divergence from the nav-backed sidebar
   * UX, accepted for the writer-scoped create list.
   */
  public readonly items = input<LensItem[] | null>(null);
  /** `navbar` renders the navbar's dark context card as the trigger and pins the panel beside the 288px navbar. */
  public readonly variant = input<ContextSelectorVariant>('default');

  public readonly itemSelected = output<LensItem>();
  public readonly isPanelOpen = model<boolean>(false);

  protected readonly activeTab = signal<SelectorTab>('all');
  protected readonly selectorTabs: readonly SelectorTab[] = ['all', 'foundations', 'projects'];
  protected readonly searchControl = new FormControl<string>('', { nonNullable: true });
  /**
   * The term currently typed into the selector, mirrored for every mode. Curated mode filters on it
   * directly; nav mode routes it through `NavigationService` to drive the upstream query and reads
   * the settled term back from there (see `isSearchResult`).
   */
  private readonly searchTerm = signal<string>('');

  /** True when a curated `items` list is supplied — switches sourcing/search/pagination to local mode. */
  protected readonly isCurated: Signal<boolean> = computed(() => this.items() !== null);

  // Sidebar panel pins fixed to the right of the rail; the curated (dialog) variant drops that
  // sidebar-only positioning so PrimeNG anchors the popover to its own trigger inside the dialog.
  protected readonly panelStyleClass: Signal<string> = computed(() => {
    if (this.isCurated()) return 'project-selector-panel-curated';
    return this.variant() === 'navbar' ? 'project-selector-panel project-selector-panel-navbar' : 'project-selector-panel';
  });
  protected readonly lensTypeLabel: Signal<string> = this.initLensTypeLabel();
  protected readonly displayName: Signal<string> = this.initDisplayName();
  protected readonly displayLogo: Signal<string> = computed(() => this.selectedProject()?.logoUrl || '');
  protected readonly selectedRolePersona: Signal<PersonaType | null> = this.initSelectedRolePersona();
  protected readonly selectedRoleLabel: Signal<string> = computed(() => {
    const persona = this.selectedRolePersona();
    return persona ? this.personaTypeToLabel(persona) : '';
  });
  protected readonly selectedRoleIcon: Signal<string> = computed(() => {
    const persona = this.selectedRolePersona();
    return persona ? this.personaTypeToIcon(persona) : '';
  });
  /** The navbar trigger's accessible name — its `aria-label` hides the visible role pill, so the role is named here too. */
  protected readonly navbarTriggerLabel: Signal<string> = computed(() => {
    const role = this.selectedRoleLabel();
    return role ? `Switch from ${this.displayName()}, Role: ${role}` : `Switch from ${this.displayName()}`;
  });
  /** Glyph and ink of the navbar context card's role pill. */
  protected readonly navbarRoleStyle: Signal<NavbarRoleStyle> = computed(() => {
    const persona = this.selectedRolePersona();
    return persona ? NAVBAR_ROLE_STYLES[persona] : NAVBAR_DEFAULT_ROLE_STYLE;
  });

  protected readonly foundationItems: Signal<LensItem[]> = this.initFoundationItems();
  protected readonly rawProjectItems: Signal<LensItem[]> = this.initRawProjectItems();
  protected readonly loading: Signal<boolean> = this.initLoading();
  protected readonly hasMore: Signal<boolean> = this.initHasMore();
  protected readonly displayedItems: Signal<DisplayLensItem[]> = this.initDisplayedItems();

  protected readonly autoLoadTriggerIndex: Signal<number> = computed(() => Math.max(0, this.displayedItems().length - 8));

  public constructor() {
    this.searchControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((term) => {
      this.searchTerm.set(term);
      if (this.isCurated()) {
        return;
      }
      if (this.hybridMode()) {
        this.navigationService.setSearchTerm('foundation', term);
        this.navigationService.setSearchTerm('project', term);
      } else {
        this.navigationService.setSearchTerm(this.lens(), term);
      }
    });

    // A hybrid promotion while the panel is open (the post-hydration writer-summary lookup or a persona refresh) adds a
    // tab whose list nothing has asked for; ask now. A closed selector stays lazy until its next open or prefetch (#6981).
    // Desktop and mobile share the backdrop flag; only the selector with a visible popover owns the search. A curated
    // selector filters its own `items` and never touches the navigation lists.
    toObservable(this.hybridMode)
      .pipe(
        filter((hybrid) => hybrid && !this.isCurated() && this.popoverRef()?.overlayVisible === true),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        const term = this.searchTerm();
        this.navigationService.setSearchTerm('foundation', term);
        this.navigationService.setSearchTerm('project', term);
        if (!term.trim()) {
          this.requestNavLoad('open');
        }
      });
  }

  /** Closes the selector panel without moving focus — for a host that is going away (e.g. a closing drawer), since the panel is appended to `body`. */
  public closePanel(): void {
    this.popoverRef()?.hide();
  }

  protected selectItem(item: LensItem, popover: Popover): void {
    this.itemSelected.emit(item);
    popover.hide();
  }

  protected togglePanel(event: Event, popover: Popover): void {
    // Only an opening click asks for the list; the click that closes the panel needs nothing.
    if (!this.isPanelOpen()) {
      this.requestNavLoad('open');
    }
    popover.toggle(event);
  }

  /**
   * Asks `NavigationService` for the list this selector shows (#6981): on panel open, and as a prefetch when the pointer
   * or keyboard focus reaches the trigger. The service skips a request while one is in flight or the list is fresh.
   * The hybrid merged selector shows both lists. Curated mode is fed by its `items` input and never asks.
   */
  protected requestNavLoad(trigger: 'open' | 'prefetch'): void {
    if (this.isCurated()) {
      return;
    }
    if (this.hybridMode()) {
      this.navigationService.requestLoad('foundation', trigger);
      this.navigationService.requestLoad('project', trigger);
    } else {
      this.navigationService.requestLoad(this.lens(), trigger);
    }
  }

  protected onPopoverShow(): void {
    this.isPanelOpen.set(true);
    this.alignPanelTop();
  }

  protected onPopoverHide(): void {
    this.isPanelOpen.set(false);
    this.activeTab.set('all');
    this.searchControl.setValue('', { emitEvent: false });
    this.searchTerm.set('');
    if (this.isCurated()) {
      return;
    }
    if (this.hybridMode()) {
      this.navigationService.setSearchTerm('foundation', '');
      this.navigationService.setSearchTerm('project', '');
    } else {
      this.navigationService.setSearchTerm(this.lens(), '');
    }
  }

  protected toggleFavorite(_event: Event, uid: string): void {
    this.favoriteProjectsService.toggleFavorite(uid);
  }

  protected loadMore(): void {
    // Curated mode is fully loaded up-front — no pagination.
    if (this.isCurated()) {
      return;
    }
    if (this.hybridMode()) {
      const tab = this.activeTab();
      // All-tab drains foundations first so the higher-priority group completes before standalone projects appear.
      if (tab === 'foundations') {
        this.navigationService.loadNextPage('foundation');
        return;
      }
      if (tab === 'projects') {
        this.navigationService.loadNextPage('project');
        return;
      }
      if (this.navigationService.hasMore('foundation')()) {
        this.navigationService.loadNextPage('foundation');
      } else {
        this.navigationService.loadNextPage('project');
      }
    } else {
      this.navigationService.loadNextPage(this.lens());
    }
  }

  /**
   * Align the panel's top edge with the selector trigger. Only applies at lg+, where the SCSS sets
   * `position: fixed` (viewport-relative). Below that PrimeNG uses absolute (document-relative)
   * positioning, so a viewport-relative top would mis-place the panel on scroll.
   */
  private alignPanelTop(): void {
    // Curated (dialog) mode positions the popover against its own trigger via PrimeNG defaults —
    // the sidebar-relative top alignment (paired with the fixed left) would mis-place it in a dialog.
    if (this.isCurated()) {
      return;
    }
    if (!isPlatformBrowser(this.platformId) || !window.matchMedia('(min-width: 1024px)').matches) {
      return;
    }
    const trigger = this.triggerRef()?.nativeElement;
    const container = this.popoverRef()?.container as HTMLElement | null | undefined;
    if (trigger && container) {
      container.style.top = `${Math.round(trigger.getBoundingClientRect().top)}px`;
    }
  }

  private initLensTypeLabel(): Signal<string> {
    return computed(() => {
      if (this.hybridMode()) {
        const selectedUid = this.selectedProject()?.uid;
        if (selectedUid) {
          const detected = this.personaService.detectedProjects().find((p) => p.projectUid === selectedUid);
          if (detected) {
            return detected.isFoundation ? 'Foundation' : 'Project';
          }
          // Curated mode: the item's own `isFoundation` is authoritative for writer-reachable entries
          // that aren't persona-detected — resolve it before falling back to the active context's
          // kind, which would otherwise mislabel a foundation as "Project" (or vice versa) from the
          // wrong page.
          const curated = this.items()?.find((item) => item.uid === selectedUid);
          if (curated) {
            return curated.isFoundation ? 'Foundation' : 'Project';
          }
        }
        // Last resort: the *displayed* context's kind — isFoundationContext is kept in lockstep
        // with the activeContext this selector renders. activeLens would mislabel a wrong-tier
        // deep link (e.g. /project/groups/:uid on a foundation-owned group): the entity context
        // sync re-points routeLensKind at the entity's kind while activeLens still follows the URL
        // prefix, so the badge would read "Project" next to the corrected foundation (GH-1566).
        return this.projectContextService.isFoundationContext() ? 'Foundation' : 'Project';
      }
      return this.lens() === 'foundation' ? 'Foundation' : 'Project';
    });
  }

  private initDisplayName(): Signal<string> {
    return computed(() => {
      const project = this.selectedProject();
      return project?.name?.trim() || `Select ${this.lensTypeLabel()}`;
    });
  }

  private initSelectedRolePersona(): Signal<PersonaType | null> {
    return computed(() => {
      const uid = this.selectedProject()?.uid;
      if (!uid) return null;
      const detected = this.personaService.detectedProjects().find((p) => p.projectUid === uid);
      // Same corrected-context fallback as the lens type label — the role tier must agree with the
      // displayed context on wrong-tier deep links, not the URL-derived lens (GH-1566).
      const isFoundation = detected?.isFoundation ?? this.projectContextService.isFoundationContext();
      const priority = isFoundation ? BOARD_SCOPED_PERSONA_PRIORITY : PROJECT_SCOPED_PERSONA_PRIORITY;
      const personaProjects = this.personaService.personaProjects();
      for (const persona of priority) {
        if ((personaProjects[persona] ?? []).some((p) => p.projectUid === uid)) {
          return persona;
        }
      }
      return this.fallbackRolePersona(priority);
    });
  }

  private initFoundationItems(): Signal<LensItem[]> {
    return computed(() => {
      if (this.isCurated()) {
        return this.curatedItems(true);
      }
      return this.hybridMode() ? this.navigationService.items('foundation')() : [];
    });
  }

  private initRawProjectItems(): Signal<LensItem[]> {
    return computed(() => {
      if (this.isCurated()) {
        // Hybrid curated: non-foundations only (foundations come from foundationItems).
        // Non-hybrid curated: the whole curated list is the single projects column.
        return this.hybridMode() ? this.curatedItems(false) : this.curatedItems(null);
      }
      // NavigationService.applyVisibilityFilters already filters foundations from the project lens when the foundation lens is available; re-filtering here would hide rows project-only users are meant to select.
      return this.navigationService.items(this.hybridMode() ? 'project' : this.lens())();
    });
  }

  /** Curated-mode source: the `items` input filtered by kind (null = any) and the local search term. */
  private curatedItems(foundation: boolean | null): LensItem[] {
    const term = this.searchTerm().trim().toLowerCase();
    return (this.items() ?? [])
      .filter((item) => foundation === null || item.isFoundation === foundation)
      .filter((item) => !term || (item.name ?? '').toLowerCase().includes(term) || (item.slug ?? '').toLowerCase().includes(term));
  }

  private initLoading(): Signal<boolean> {
    return computed(() => {
      if (this.isCurated()) {
        return false;
      }
      if (this.hybridMode()) {
        return this.navigationService.loading('foundation')() || this.navigationService.loading('project')();
      }
      return this.navigationService.loading(this.lens())();
    });
  }

  private initHasMore(): Signal<boolean> {
    return computed(() => {
      if (this.isCurated()) {
        return false;
      }
      if (this.hybridMode()) {
        const tab = this.activeTab();
        if (tab === 'foundations') return this.navigationService.hasMore('foundation')();
        if (tab === 'projects') return this.navigationService.hasMore('project')();
        return this.navigationService.hasMore('foundation')() || this.navigationService.hasMore('project')();
      }
      return this.navigationService.hasMore(this.lens())();
    });
  }

  private initDisplayedItems(): Signal<DisplayLensItem[]> {
    return computed(() => {
      const selectedUid = this.selectedProject()?.uid ?? null;
      if (!this.hybridMode()) {
        return this.orderItems(this.rawProjectItems(), this.lens()).map((item) => this.toDisplayItem(item, false, selectedUid));
      }
      const tab = this.activeTab();
      if (tab === 'foundations') {
        return this.orderItems(this.foundationItems(), 'foundation').map((item) => this.toDisplayItem(item, false, selectedUid));
      }
      if (tab === 'projects') {
        return this.orderItems(this.rawProjectItems(), 'project').map((item) => this.toDisplayItem(item, false, selectedUid));
      }
      return this.buildAllTabItems(selectedUid);
    });
  }

  private toDisplayItem(item: LensItem, isNested: boolean, selectedUid: string | null): DisplayLensItem {
    const persona = this.resolveRolePersona(item);
    return {
      item,
      isNested,
      isSelected: selectedUid === item.uid,
      isFavorited: this.favoriteProjectsService.state().data.has(item.uid),
      roleLabel: persona ? this.personaTypeToLabel(persona) : '',
      roleIcon: persona ? this.personaTypeToIcon(persona).replace('fa-solid', 'fa-light') : '',
    };
  }

  private resolveRolePersona(item: LensItem): PersonaType | null {
    const priority = item.isFoundation ? BOARD_SCOPED_PERSONA_PRIORITY : PROJECT_SCOPED_PERSONA_PRIORITY;
    const personaProjects = this.personaService.personaProjects();
    for (const persona of priority) {
      if ((personaProjects[persona] ?? []).some((p) => p.projectUid === item.uid)) {
        return persona;
      }
    }
    return this.fallbackRolePersona(priority);
  }

  // personaProjects only covers projects with explicit detections, but the navigation API returns
  // every accessible project. For non-hybrid users the scope is unambiguous (board-only or
  // project-only), so we surface the highest-priority persona they hold within that scope.
  private fallbackRolePersona(priority: readonly PersonaType[]): PersonaType | null {
    if (this.hybridMode()) {
      return null;
    }
    const allPersonas = this.personaService.allPersonas();
    for (const persona of priority) {
      if (allPersonas.includes(persona)) {
        return persona;
      }
    }
    return null;
  }

  private personaTypeToLabel(persona: PersonaType): string {
    const map: Record<PersonaType, string> = {
      'executive-director': 'Executive Director',
      'board-member': 'Board Member',
      maintainer: 'Maintainer',
      contributor: 'Contributor',
    };
    return map[persona] ?? '';
  }

  private personaTypeToIcon(persona: PersonaType): string {
    // The navbar variant shares the sidebar's role icons; the context-card pill keeps their solid style,
    // the panel rows use the light one.
    if (this.variant() === 'navbar') return NAVBAR_ROLE_STYLES[persona].icon;
    const map: Record<PersonaType, string> = {
      'executive-director': 'fa-light fa-briefcase',
      'board-member': 'fa-light fa-building-columns',
      maintainer: 'fa-light fa-code',
      contributor: 'fa-light fa-code',
    };
    return map[persona] ?? '';
  }

  private roleIndex(item: LensItem): number {
    const priority = item.isFoundation ? BOARD_SCOPED_PERSONA_PRIORITY : PROJECT_SCOPED_PERSONA_PRIORITY;
    const personaProjects = this.personaService.personaProjects();
    for (let i = 0; i < priority.length; i++) {
      if ((personaProjects[priority[i]] ?? []).some((p) => p.projectUid === item.uid)) {
        return i;
      }
    }
    return priority.length;
  }

  /**
   * Whether the items currently held for `lens` are search results rather than the browse list.
   *
   * Curated mode filters locally, so the typed term is immediately true of what is on screen. Nav
   * mode debounces and round-trips, so the typed term is true of what was *requested*; reading it
   * here would restyle the still-visible browse list for ~300ms before the results replace it.
   * `NavigationService.resultsTerm` is the term the held items were actually fetched for.
   */
  private isSearchResult(lens: NavLens): boolean {
    const term = this.isCurated() ? this.searchTerm() : this.navigationService.resultsTerm(lens)();
    return term.trim().length > 0;
  }

  /**
   * Browse order: role tier first, then alphabetical. Search order: whatever the source already
   * produced, which is relevance for nav-backed search (`sort: 'best_match'`) and the curated
   * list's own order otherwise. Re-sorting search results would bury the closest match.
   */
  private orderItems(items: LensItem[], lens: NavLens): LensItem[] {
    return this.isSearchResult(lens) ? items : this.sortByRole(items);
  }

  private sortByRole(items: LensItem[]): LensItem[] {
    // Favorited items float to the top (GH-2995) — only currently-loaded items are considered, since
    // the nav lens list is paginated; a favorited item on a page not yet loaded won't be pulled forward.
    const favoritedUids = this.favoriteProjectsService.state().data;
    return [...items].sort((a, b) => {
      const favoriteDiff = Number(favoritedUids.has(b.uid)) - Number(favoritedUids.has(a.uid));
      if (favoriteDiff !== 0) return favoriteDiff;
      const diff = this.roleIndex(a) - this.roleIndex(b);
      return diff !== 0 ? diff : (a.name ?? '').localeCompare(b.name ?? '');
    });
  }

  private buildAllTabItems(selectedUid: string | null): DisplayLensItem[] {
    const sortedFoundations = this.orderItems(this.foundationItems(), 'foundation');
    const sortedProjects = this.orderItems(this.rawProjectItems(), 'project');

    // Nesting is a browse affordance: it helps someone scanning a hierarchy they already know.
    // Applied to search results it hides matches, because a strong project match is filed under
    // whatever position its parent foundation happened to take — or, when the parent didn't match
    // at all, it isn't filed anywhere and only the flat tail below saves it. During search the two
    // groups are emitted flat, each in its own relevance order (GH-2030).
    //
    // Foundations still lead. The two lenses are separate upstream queries whose scores aren't
    // comparable, so there is no meaningful way to interleave them; grouping is the honest
    // presentation. Both groups are relevance-ordered internally, and the Foundations and Projects
    // tabs give a single-group view when that matters.
    if (this.isSearchResult('foundation') || this.isSearchResult('project')) {
      return [...sortedFoundations, ...sortedProjects].map((item) => this.toDisplayItem(item, false, selectedUid));
    }

    // Pre-group projects by parent foundation in a single pass so nesting is O(F + P), not O(F × P).
    const detectedProjects = this.personaService.detectedProjects();
    const parentByProjectUid = new Map<string, string>();
    for (const dp of detectedProjects) {
      if (dp.parentProjectUid) {
        parentByProjectUid.set(dp.projectUid, dp.parentProjectUid);
      }
    }

    // Favorited projects are pinned flat directly under the favorited foundations, so a star is never
    // buried below the nested foundation block (GH-2995, #4397). They are excluded from nesting below,
    // and favorited foundations are emitted as header rows only: their unstarred children fall through
    // to the flat tail rather than sitting above the starred projects.
    const favoritedUids = this.favoriteProjectsService.state().data;
    const favoritedFoundations = sortedFoundations.filter((f) => favoritedUids.has(f.uid));
    const otherFoundations = sortedFoundations.filter((f) => !favoritedUids.has(f.uid));
    const favoritedProjects = sortedProjects.filter((p) => favoritedUids.has(p.uid));
    const unpinnedProjects = sortedProjects.filter((p) => !favoritedUids.has(p.uid));

    const foundationUidSet = new Set(otherFoundations.map((f) => f.uid));
    const childrenByFoundationUid = new Map<string, LensItem[]>();
    const nestedProjectUids = new Set<string>();
    for (const project of unpinnedProjects) {
      const parentUid = parentByProjectUid.get(project.uid);
      if (parentUid && foundationUidSet.has(parentUid)) {
        const bucket = childrenByFoundationUid.get(parentUid);
        if (bucket) {
          bucket.push(project);
        } else {
          childrenByFoundationUid.set(parentUid, [project]);
        }
        nestedProjectUids.add(project.uid);
      }
    }

    const result: DisplayLensItem[] = [];
    const pushFoundation = (foundation: LensItem): void => {
      result.push(this.toDisplayItem(foundation, false, selectedUid));
      for (const project of childrenByFoundationUid.get(foundation.uid) ?? []) {
        result.push(this.toDisplayItem(project, true, selectedUid));
      }
    };

    favoritedFoundations.forEach(pushFoundation);
    for (const project of favoritedProjects) {
      result.push(this.toDisplayItem(project, false, selectedUid));
    }
    otherFoundations.forEach(pushFoundation);

    for (const project of unpinnedProjects) {
      if (!nestedProjectUids.has(project.uid)) {
        result.push(this.toDisplayItem(project, false, selectedUid));
      }
    }

    return result;
  }
}
