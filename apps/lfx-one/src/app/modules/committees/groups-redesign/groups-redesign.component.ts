// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  PLATFORM_ID,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  BEHAVIORAL_CLASS_CONFIG,
  BEHAVIORAL_CLASS_TONE,
  GROUPS_HOME_LINK_STATE,
  GROUPS_HOME_PAGE_SIZE,
  IMPERSONATION_BANNER_HEIGHT_PX,
} from '@lfx-one/shared/constants';
import { GroupBehavioralClass, GroupLinkState, GroupsHomeTab, UiTabItem } from '@lfx-one/shared/interfaces';
import { CreateArtifactDialogService } from '@services/create-artifact-dialog.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiChipGroupComponent } from '@shared/uikit/chip/chip-group.component';
import { UiChipComponent } from '@shared/uikit/chip/chip.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiSwitchOptionComponent } from '@shared/uikit/switch/switch-option.component';
import { UiSwitchComponent } from '@shared/uikit/switch/switch.component';
import { UiTabsComponent } from '@shared/uikit/tabs/tabs.component';
import { EMPTY, Observable, switchMap } from 'rxjs';

import { GroupActionsComponent } from './components/group-actions/group-actions.component';
import { GroupApplicationsComponent } from './components/group-applications/group-applications.component';
import { GroupCardComponent } from './components/group-card/group-card.component';
import { GroupInvitationsComponent } from './components/group-invitations/group-invitations.component';
import { GroupsFiltersComponent } from './components/groups-filters/groups-filters.component';
import { GroupsTableComponent } from './components/groups-table/groups-table.component';
import { GroupsHomeStore } from './services/groups-home.store';

/**
 * Redesigned groups page (#5823): the Me lens list, or every group of the active project or foundation.
 * @description Sticky header with Create Group, sticky type tabs and the group card grid, shown 20 at a
 * time as the page scrolls. Rendered by `GroupsEntryComponent` behind `GROUPS_REDESIGN_FLAG`. The host cancels
 * `main-layout`'s content padding so the design's gutters start at the page edge; the window scrolls.
 */
@Component({
  selector: 'lfx-groups-redesign',
  imports: [
    NgTemplateOutlet,
    UiButtonComponent,
    UiChipComponent,
    UiChipGroupComponent,
    UiEmptyStateComponent,
    UiSearchInputComponent,
    UiSkeletonComponent,
    UiSwitchComponent,
    UiSwitchOptionComponent,
    UiTabsComponent,
    GroupActionsComponent,
    GroupCardComponent,
    GroupsFiltersComponent,
    GroupsTableComponent,
    GroupApplicationsComponent,
    GroupInvitationsComponent,
  ],
  templateUrl: './groups-redesign.component.html',
  providers: [GroupsHomeStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block -mx-5 -my-6 bg-white md:-mx-8',
    '[style.min-height.px]': 'pageMinHeight()',
    '(window:resize)': 'measure()',
    '(window:scroll)': 'updateScroll()',
  },
})
export class GroupsRedesignComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userService = inject(UserService);
  private readonly createArtifactDialog = inject(CreateArtifactDialogService);
  private readonly router = inject(Router);
  private readonly projectContext = inject(ProjectContextService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  protected readonly store = inject(GroupsHomeStore);
  protected readonly projectScope = this.store.scope === 'project';
  /** Anyone may create a group from the Me lens; a project page needs write access to the project. */
  protected readonly canCreate: Signal<boolean> = computed(() => !this.projectScope || this.projectContext.canWrite());
  protected readonly contextKind: Signal<'foundation' | 'project'> = computed(() => (this.projectContext.isFoundationContext() ? 'foundation' : 'project'));
  /** Me lens links restore the Me lens on Back; project page links return to this lens and context. */
  protected readonly linkState: Signal<GroupLinkState | typeof GROUPS_HOME_LINK_STATE> = computed(() => {
    const backProject = this.projectContext.activeContext()?.slug;
    if (!this.projectScope || !backProject) return GROUPS_HOME_LINK_STATE;
    return { backLabel: 'Groups', backPath: '/groups', fromMeLens: false, backLens: this.contextKind(), backProject };
  });
  protected readonly emptyDescription: Signal<string> = computed(() =>
    this.projectScope ? `This ${this.contextKind()} has no groups set up yet.` : "Groups you're a member of will appear here."
  );

  private readonly header = viewChild<ElementRef<HTMLElement>>('header');
  private readonly toolbar = viewChild<ElementRef<HTMLElement>>('toolbar');
  private readonly panels = viewChild<ElementRef<HTMLElement>>('panels');
  private readonly loadMoreTrigger = viewChild<ElementRef<HTMLElement>>('loadMoreTrigger');
  /** Takes focus when the last filter chip is removed. */
  protected readonly filtersControl = viewChild(GroupsFiltersComponent);

  protected readonly idPrefix = 'groups-redesign';
  protected readonly pageSize = GROUPS_HOME_PAGE_SIZE;
  protected readonly skeletonCards = [0, 1, 2];
  /** The card grid: at most 3 columns, then 2 and 1 as the width falls below 3 and 2 times 220px. */
  protected readonly skeletonGridClass = 'grid grid-cols-[repeat(auto-fill,minmax(max(220px,calc((100%_-_32px)/3)),1fr))] gap-[16px]';
  /** Measured header height; the toolbar sticks right below it. */
  protected readonly headerHeight = signal(0);
  /** Where the sticky header stops: below the mobile menu bar and impersonation banner. */
  protected readonly stickyTop = signal(0);
  /** Viewport height below the page's top less the layout footer, so the white page reaches the footer. */
  protected readonly pageMinHeight = signal<number | null>(null);
  /** True once the page has scrolled past the top. */
  protected readonly scrolled = signal(false);
  /** True once the toolbar has reached its sticky position; the fade then sits under it instead of the header. */
  protected readonly toolbarStuck = signal(false);
  protected readonly hasGroups: Signal<boolean> = computed(() => !this.store.loading() && this.store.groups().length > 0);
  protected readonly tabs: Signal<UiTabItem[]> = this.initTabs();
  protected readonly noResultsDescription: Signal<string> = this.initNoResultsDescription();

  public constructor() {
    this.initLoadMore();
    afterNextRender(() => {
      const observer = new ResizeObserver(() => this.measure());
      const header = this.header()?.nativeElement;
      if (header) observer.observe(header);
      this.destroyRef.onDestroy(() => observer.disconnect());
      this.measure();
    });
  }

  protected onTabChange(value: string): void {
    this.store.setTab(value as GroupsHomeTab);
    if (!isPlatformBrowser(this.platformId)) return;
    // A new tab or view starts at the top of the grid when the grid has scrolled under the toolbar.
    const panels = this.panels()?.nativeElement;
    const toolbar = this.toolbar()?.nativeElement;
    if (!panels || !toolbar) return;
    const offset = panels.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom;
    if (offset < 0) window.scrollBy({ top: offset });
  }

  protected onViewChange(value: string | null): void {
    if (value !== 'card' && value !== 'list') return;
    this.store.setView(value);
    this.onTabChange(this.store.tab());
  }

  protected createGroup(): void {
    // The project page creates in the active context, on its own tier.
    if (this.projectScope) {
      const slug = this.projectContext.activeContext()?.slug;
      void this.router.navigate([`/${this.contextKind()}/groups/create`], slug ? { queryParams: { project: slug } } : undefined);
      return;
    }
    this.createArtifactDialog.open('group');
  }

  protected measure(): void {
    const header = this.header()?.nativeElement;
    if (header) this.headerHeight.set(header.offsetHeight);
    // The layout's mobile menu bar is `sticky top-0` (below the banner while impersonating) and hidden on desktop.
    const menuBar = document.querySelector<HTMLElement>('[data-testid="mobile-menu-button"]')?.parentElement;
    this.stickyTop.set((this.userService.impersonating() ? IMPERSONATION_BANNER_HEIGHT_PX : 0) + (menuBar?.offsetHeight ?? 0));
    const top = this.host.nativeElement.getBoundingClientRect().top + window.scrollY;
    const footer = document.querySelector<HTMLElement>('[data-testid="main-layout-footer"]')?.offsetHeight ?? 0;
    this.pageMinHeight.set(Math.max(0, window.innerHeight - top - footer));
    this.updateScroll();
  }

  protected updateScroll(): void {
    const scrolled = window.scrollY > 2;
    const toolbar = this.toolbar()?.nativeElement;
    this.scrolled.set(scrolled);
    this.toolbarStuck.set(scrolled && !!toolbar && toolbar.getBoundingClientRect().top - this.stickyTop() <= this.headerHeight() + 1);
  }

  private initTabs(): Signal<UiTabItem[]> {
    return computed(() => {
      const counts = this.store.classCounts();
      const types = (Object.keys(BEHAVIORAL_CLASS_CONFIG) as GroupBehavioralClass[])
        .filter((type) => counts[type] > 0)
        .map((type) => ({ value: type, label: BEHAVIORAL_CLASS_CONFIG[type].label, count: counts[type], dotTone: BEHAVIORAL_CLASS_TONE[type] }));
      return [{ value: 'all', label: 'All', selectLabel: 'All types', count: this.store.groups().length }, ...types];
    });
  }

  private initNoResultsDescription(): Signal<string> {
    return computed(() => {
      const filtered = this.store.filterChips().length > 0;
      const searched = this.store.search().trim() !== '';
      if (filtered) return searched ? 'No groups match your filters' : 'Try adjusting your filter criteria';
      return searched ? 'No groups match your search' : 'No groups in this category';
    });
  }

  /** Shows the next batch once the skeletons below the grid come within 280px of the viewport; a new batch re-creates them. */
  private initLoadMore(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    toObservable(this.loadMoreTrigger)
      .pipe(
        switchMap((trigger) =>
          trigger
            ? new Observable<void>((subscriber) => {
                const observer = new IntersectionObserver(
                  (entries) => {
                    if (entries.some((entry) => entry.isIntersecting)) subscriber.next();
                  },
                  { rootMargin: '0px 0px 280px 0px' }
                );
                observer.observe(trigger.nativeElement);
                return () => observer.disconnect();
              })
            : EMPTY
        ),
        takeUntilDestroyed()
      )
      .subscribe(() => this.store.loadMore());
  }
}
