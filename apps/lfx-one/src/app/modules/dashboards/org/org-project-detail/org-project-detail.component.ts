// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, ElementRef, inject, PLATFORM_ID, signal, type Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgLensProjectDetailService } from '@services/org-lens-project-detail.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import { buildChartExternalTooltip } from '@shared/utils/chart-tooltip.util';
import { bindLfxDocumentTitle } from '@shared/utils/document-title.util';
import { orgScopeQueryParams, readOrgScope, syncOrgScopeWithUrl } from '@shared/utils/org-scope-url.util';
import { BreadcrumbComponent } from '@components/breadcrumb/breadcrumb.component';
import { ChartComponent } from '@components/chart/chart.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { MoreFiltersToggleComponent } from '@components/more-filters-toggle/more-filters-toggle.component';
import { OrgScopeSelectComponent } from '@components/org-scope-select/org-scope-select.component';
import { PersonDetailDrawerComponent } from '@components/person-detail-drawer/person-detail-drawer.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { OrgLeaderboardDetailDrawerComponent } from '../../components/org-leaderboard-detail-drawer/org-leaderboard-detail-drawer.component';
import { OrgHealthPopupComponent } from '../components/org-health-popup/org-health-popup.component';
import { OrgProjectDetailTabBarComponent } from './org-project-detail-tab-bar.component';
import {
  BAND_CHIP_CLASS,
  BAND_SIGNAL_FILL,
  BAND_SIGNAL_FILL_LIGHT,
  BAND_SIGNAL_RANK,
  PD_BAND_TAG,
  PD_DEFAULT_METRIC,
  PD_DEFAULT_TAB,
  PD_VALID_TABS,
  PD_DEFAULT_TIME_RANGE,
  PD_DRAWER_QUERY_PARAM,
  HEALTH_SCORE_BADGE,
  HEALTH_SCORE_LABELS,
  PD_HEALTH_TAG,
  PD_NON_LF_MARKER,
  PD_VALID_DRAWER_CARD_KEYS,
  lfxColors,
  PD_METRIC_OPTIONS,
  PD_STACKED_PALETTE,
  PD_TIME_RANGE_MONTHS,
  PD_TIME_RANGE_OPTIONS,
  PD_VALID_METRICS,
  PD_VALID_TIME_RANGES,
  ORG_SCOPE_PROJECT_DETAIL_NOTE,
  DEFAULT_ORG_SCOPE,
} from '@lfx-one/shared/constants';
import type {
  BlockState,
  BoardDisplayRow,
  BoardRenderState,
  HeroState,
  InfluenceCardVm,
  LeaderboardDimension,
  OrgLensCardDetailRow,
  OrgLensCardDetailSection,
  OrgLensInfluenceBlock,
  OrgLensLeaderboardMetric,
  OrgLensLeaderboardTimeRange,
  OrgLensProjectBand,
  OrgLensProjectDetailTab,
  OrgLensProjectInfluenceCard,
  OrgLensProjectLeaderboardRow,
  OrgLensTrendBlock,
  OrgScopeFilter,
} from '@lfx-one/shared/interfaces';
import { buildHealthAriaLabel, formatHealthLabel, isPartialHealthScore, parseLocalDateString } from '@lfx-one/shared/utils';
import type { MenuItem } from 'primeng/api';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { InputTextModule } from 'primeng/inputtext';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import type { ChartData, ChartOptions, ChartType } from 'chart.js';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, filter, map, type Observable, of, scan, skip, startWith, switchMap } from 'rxjs';

/**
 * Org Lens · Project Detail sub-page (LFXV2-1885), routed at `/org/projects/:projectSlug`.
 *
 * The page is decomposed into the UX contract's independently-fetched data blocks (hero, the two
 * Our-Influence card groups, the influence-trend chart, the two leaderboard boards, and the per-card
 * drawer). Each block loads, renders, and fails on its own timeline; only the hero block gates the
 * whole page. The hero is range-independent; the Our-Influence and Leaderboards blocks fetch lazily
 * the first time their tab activates and re-fetch when the `?range=` toggle changes.
 */
@Component({
  selector: 'lfx-org-project-detail',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    BreadcrumbComponent,
    ChartComponent,
    EmptyStateComponent,
    InputTextComponent,
    OrgLensEmptyStateComponent,
    OrgLeaderboardDetailDrawerComponent,
    OrgProjectDetailTabBarComponent,
    MoreFiltersToggleComponent,
    OrgScopeSelectComponent,
    PersonDetailDrawerComponent,
    TableComponent,
    TagComponent,
    OrgHealthPopupComponent,
    DrawerModule,
    DrawerOverlayDirective,
    InputTextModule,
    SkeletonModule,
    TooltipModule,
  ],
  templateUrl: './org-project-detail.component.html',
})
export class OrgProjectDetailComponent {
  private readonly techTrackRef = viewChild<ElementRef<HTMLElement>>('technicalTrack');
  private readonly ecoTrackRef = viewChild<ElementRef<HTMLElement>>('ecosystemTrack');

  protected readonly accountContext = inject(AccountContextService);
  // All employee view (epic #5845, #5849): every influence card (Technical and Ecosystem) and the ecosystem leaderboard rows keep
  // their numbers and charts but open nothing. UX only; the BFF answers 403 for the same panels.
  protected readonly isEmployeeView = inject(OrgLensViewModeService).isEmployeeView;
  private readonly orgLens = inject(OrgLensNavigationService);
  private readonly detailService = inject(OrgLensProjectDetailService);
  private readonly orgRoleGrantsService = inject(OrgRoleGrantsService);
  protected readonly emptyState = inject(OrgLensEmptyStateService);
  private readonly drawer = inject(PersonDetailDrawerService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  // Organization scope (lfx-self-serve-ops#1219), kept in step with `?orgScope=`: the cards, rosters and boards the BFF
  // scopes re-read on a change; the hero and the influence trend are unscoped.
  protected readonly scopeForm = new FormGroup({
    orgScope: new FormControl<OrgScopeFilter>(readOrgScope(this.route), { nonNullable: true }),
  });
  // What the pick changes here, after the picker's tooltip: maintainer roles, health and influence scores stay.
  protected readonly orgScopeNote = ORG_SCOPE_PROJECT_DETAIL_NOTE;
  // The organization scope sits behind "More filters" (lfx-self-serve#4735): shown for this visit only, and counted
  // while not at its default so a pick from the URL stays visible on the collapsed link.
  protected readonly moreFiltersExpanded = signal(false);
  protected readonly hiddenFilterCount: Signal<number> = computed(() => (this.orgScope() !== DEFAULT_ORG_SCOPE ? 1 : 0));

  // Per-block retry counters — bumping one re-runs only that block's fetch, so one failed block
  // never forces a whole-page reload.
  private readonly heroRetry = signal(0);
  private readonly influenceRetry = signal(0);
  private readonly trendRetry = signal(0);

  // B7/B8 leaderboard boards — now server-paginated + server-searched. Each board holds its own
  // page render state (rows, total, paginator position, in-flight overlay) and is driven imperatively
  // (mirroring the roster drawer) so pagination keeps the prior rows visible under a loading overlay.
  protected readonly techBoard = signal<BoardRenderState>(this.emptyBoardState());
  protected readonly ecoBoard = signal<BoardRenderState>(this.emptyBoardState());
  // Monotonic request tokens so a superseded board fetch (newer page / filter) is ignored on arrival.
  private techBoardToken = 0;
  private ecoBoardToken = 0;

  protected readonly techArrows = signal({ left: false, right: false });
  protected readonly ecoArrows = signal({ left: false, right: false });
  private readonly selectedCardKey = signal<string | null>(null);
  protected readonly drawerOpen = signal(false);

  // Leaderboard row detail drawer (LFXV2-2934) — opened by clicking a technical/ecosystem row;
  // renders that org's category score breakdown, which the drawer fetches for itself.
  protected readonly leaderboardDetailOpen = signal(false);
  protected readonly leaderboardDetailDimension = signal<LeaderboardDimension>('technical');
  protected readonly leaderboardDetailOrganizationId = signal('');
  protected readonly leaderboardDetailOrgName = signal('');

  // B5 drawer state + per-(card, range) cache so re-opening the same card at the same range is
  // instant (no spinner flash); a range change closes the drawer and its cache key differs.
  protected readonly drawerState = signal<BlockState<OrgLensCardDetailSection>>({ status: 'loading', data: null });
  private readonly drawerCache = new Map<string, OrgLensCardDetailSection | null>();

  // B5 drawer roster (DN9) — fetched lazily and server-side paginated on open + page change, so the
  // big code-activity rosters never ship in the main payload.
  protected readonly rosterRows = signal<OrgLensCardDetailRow[]>([]);
  protected readonly rosterTotal = signal(0);
  protected readonly rosterFirst = signal(0);
  protected readonly rosterRowsPerPage = signal(10);
  protected readonly rosterLoading = signal(false);

  protected readonly tabs: { id: OrgLensProjectDetailTab; label: string; icon: string }[] = [
    { id: 'pd-influence', label: 'Our Influence', icon: 'fa-light fa-chart-network' },
    { id: 'pd-leaderboards', label: 'Leaderboards', icon: 'fa-light fa-ranking-star' },
  ];

  private readonly queryParamMap = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  protected readonly orgScope: Signal<OrgScopeFilter> = toSignal(this.scopeForm.controls.orgScope.valueChanges, {
    initialValue: this.scopeForm.controls.orgScope.value,
  });

  // Hoisted from the template: a method call there allocates a new command array on every change-detection pass (frontend-checklist §4).
  protected readonly projectsLink: Signal<string[]> = computed(() => this.orgLens.orgLensLink('projects'));
  /** The way back to Projects keeps the organization scope, so the sidebar carries it on from there (lfx-self-serve-ops#1219). */
  private readonly projectsQueryParams: Signal<Params> = computed(() => orgScopeQueryParams(this.queryParamMap()));
  /** Breadcrumb home, as one stable object: an inline literal in the template would be a new object per change-detection pass. */
  protected readonly breadcrumbHome: Signal<MenuItem> = computed(() => ({
    icon: 'fa-light fa-house',
    routerLink: this.projectsLink(),
    queryParams: this.projectsQueryParams(),
    styleClass: 'sr-only',
  }));

  protected readonly activeTab: Signal<OrgLensProjectDetailTab> = computed(() => this.initActiveTab());
  /** Whether the ecosystem leaderboard rows open their score breakdown; false in the all employee view. Bound by the template. */
  protected readonly ecosystemRowsOpenable = computed<boolean>(() => this.canOpenLeaderboardDetail('ecosystem'));

  protected readonly metric = computed<OrgLensLeaderboardMetric>(() => this.initMetric());
  protected readonly timeRange = computed<OrgLensLeaderboardTimeRange>(() => this.initTimeRange());
  // Spec 053 / #2961 — the page-level state replacing the whole page (`could-not-load`,
  // `staff-check-failed`, `contractor-no-grant`, `no-organization`), or null when the page renders.
  protected readonly pageState = this.emptyState.pageState;
  protected readonly correlationId = this.orgRoleGrantsService.correlationId;
  protected readonly hasCompany = computed(() => !!this.accountContext.selectedAccount().uid);
  protected readonly orgUid = computed(() => this.accountContext.selectedAccount()?.uid ?? '');
  private readonly orgName = computed(() => this.accountContext.selectedAccount()?.accountName ?? '');
  protected readonly projectSlug = toSignal(this.route.paramMap.pipe(map((params) => params.get('projectSlug'))), { initialValue: null });
  private readonly drawerCardParam = computed<string | null>(() => {
    const raw = this.queryParamMap().get(PD_DRAWER_QUERY_PARAM);
    return raw && PD_VALID_DRAWER_CARD_KEYS.has(raw) ? raw : null;
  });

  // Fetch triggers. Hero is range-independent (drops range$); the tab-scoped blocks gate on an
  // "activated" flag that flips true the first time their tab is shown and stays true, so returning
  // to a tab at the same range paints from cache while a range change re-fetches.
  private readonly orgUid$ = toObservable(computed(() => this.accountContext.selectedAccount()?.uid ?? null)).pipe(
    filter((uid): uid is string => !!uid),
    distinctUntilChanged()
  );
  // Losing the organization is a change the open drawers must see, and orgUid$ cannot carry it: it
  // filters the empty uid out. Clearing does not unmount this page either — the org-list empty
  // response keeps the user under /org so they meet the empty state rather than bouncing to the me
  // lens — so a drawer left open would hang on an organization the page no longer has.
  private readonly orgUidOrCleared$ = toObservable(this.orgUid).pipe(distinctUntilChanged());
  private readonly slug$ = this.route.paramMap.pipe(
    map((params) => params.get('projectSlug')),
    filter((slug): slug is string => !!slug),
    distinctUntilChanged()
  );
  private readonly range$ = toObservable(this.timeRange).pipe(distinctUntilChanged());
  private readonly metric$ = toObservable(this.metric).pipe(distinctUntilChanged());
  private readonly orgScope$ = toObservable(this.orgScope).pipe(distinctUntilChanged());
  private readonly influenceActivated$ = toObservable(this.activeTab).pipe(
    map((tab) => tab === 'pd-influence'),
    scan((seen, active) => seen || active, false),
    distinctUntilChanged()
  );
  private readonly leaderboardsActivated$ = toObservable(this.activeTab).pipe(
    map((tab) => tab === 'pd-leaderboards'),
    scan((seen, active) => seen || active, false),
    distinctUntilChanged()
  );

  // Per-block state signals, each driven by its own stream (see build*State).
  protected readonly heroState = toSignal(this.buildHeroState(), { initialValue: { status: 'loading', data: null } as HeroState });
  protected readonly influenceState = toSignal(this.buildInfluenceState(), {
    initialValue: { status: 'loading', data: null } as BlockState<OrgLensInfluenceBlock>,
  });
  protected readonly trendState = toSignal(this.buildTrendState(), { initialValue: { status: 'loading', data: null } as BlockState<OrgLensTrendBlock> });

  // Hero presentation — derived from the hero block.
  protected readonly hero = computed(() => this.heroState().data?.hero ?? null);
  protected readonly isNonLfProject = computed(() => this.heroState().data?.isNonLfProject ?? false);
  protected readonly breadcrumbItems = computed<MenuItem[]>(() => this.initBreadcrumb());
  protected readonly healthMeta = computed(() => {
    const hero = this.hero();
    const health = hero?.health;
    // Null health (no v2 category, LFXV2-3379) renders the same "Unavailable" tag the Org Lens
    // projects table shows for the identical condition, rather than omitting the badge entirely.
    if (!health) {
      return { label: HEALTH_SCORE_LABELS.unavailable, ...HEALTH_SCORE_BADGE.unavailable };
    }
    const tag = PD_HEALTH_TAG[health];
    // Colors stay on the bare band; only the label gets the partial marker, from the BFF's covered count.
    return { ...tag, label: formatHealthLabel(tag.label, isPartialHealthScore(hero?.healthCoveredCategoryCount ?? null)) };
  });
  protected readonly heroHealthAriaLabel = computed(() =>
    buildHealthAriaLabel({
      label: this.hero()?.health ?? null,
      score: this.hero()?.healthOverallScore ?? null,
      maxScore: this.hero()?.healthMaxScore ?? null,
      coveredCount: this.hero()?.healthCoveredCategoryCount ?? null,
      maintainer: this.hero()?.healthMaintainer ?? null,
      security: this.hero()?.healthSecurity ?? null,
      development: this.hero()?.healthDevelopment ?? null,
    })
  );
  // Appends the click action so assistive tech announces that the chip opens Insights in a new tab.
  protected readonly heroHealthBadgeAriaLabel = computed(() => {
    const label = this.heroHealthAriaLabel();
    return this.hero()?.lfxInsightsUrl ? `${label} Opens LFX Insights in a new tab.` : label;
  });
  protected readonly firstCommitLabel = computed(() => this.formatMonthYear(this.hero()?.firstCommit ?? null));
  protected readonly softwareValueLabel = computed(() => this.formatCompactUsd(this.hero()?.softwareValueUsd ?? null));
  protected readonly logoInitials = computed(() => this.initialsFor(this.hero()?.projectName ?? ''));

  // Section-title band badges — read the viewing org's precomputed tiers carried inline on the
  // Our-Influence block, so the Our-Influence tab never depends on (or waits for) the leaderboards.
  protected readonly technicalBandMeta = computed(() => {
    const level = this.influenceState().data?.levels.technical ?? null;
    return level ? this.bandMeta(level) : null;
  });
  protected readonly ecosystemBandMeta = computed(() => {
    // Non-LF is a project-level classification: surface the distinct marker whenever the project is
    // non-LF; otherwise show the viewing org's precomputed ecosystem tier.
    if (this.isNonLfProject()) return this.bandMeta(null);
    const level = this.influenceState().data?.levels.ecosystem ?? null;
    return level ? this.bandMeta(level) : null;
  });

  // Our Influence tab — Technical + Ecosystem cards (per-card chart type and data).
  private readonly monthLabels: string[] = this.buildMonthLabels();
  protected readonly technicalCards = computed(() => {
    const months = PD_TIME_RANGE_MONTHS[this.timeRange()];
    const periods = this.influenceState().data?.periods ?? null;
    const trimStart = this.lifetimeTrimStart();
    return (this.influenceState().data?.technical ?? []).map((card) =>
      this.toInfluenceCard(card, lfxColors.blue[500], 'technical', months, periods, trimStart)
    );
  });
  protected readonly ecosystemCards = computed(() => {
    const months = PD_TIME_RANGE_MONTHS[this.timeRange()];
    const periods = this.influenceState().data?.periods ?? null;
    const trimStart = this.lifetimeTrimStart();
    return (this.influenceState().data?.ecosystem ?? []).map((card) =>
      this.toInfluenceCard(card, lfxColors.violet[500], 'ecosystem', months, periods, trimStart)
    );
  });
  /**
   * First all-time bucket worth plotting on the influence cards. The lifetime spine can start well
   * before a project's first real activity, leaving empty leading buckets. Every card shares this one
   * index rather than trimming to its own first value, so the cards keep a common axis and stay
   * comparable with each other; a bucket is dropped only when no metric shows activity for either the
   * org or the project. Always 0 for 1y/2y, where the requested window is plotted in full.
   */
  private readonly lifetimeTrimStart = computed(() => {
    const data = this.influenceState().data;
    if (!data?.periods?.length) return 0;
    const cards = [...(data.technical ?? []), ...(data.ecosystem ?? [])];
    const width = cards.reduce((max, card) => Math.max(max, card.sparkline.length), 0);
    for (let i = 0; i < width; i++) {
      if (cards.some((card) => (card.sparkline[i] ?? 0) > 0 || (card.projectSparkline[i] ?? 0) > 0)) return i;
    }
    return 0;
  });
  // Live VM for the open drawer card, re-derived from the current (range-scoped) cards so the drawer
  // hero stat/caption track the ?range= toggle instead of a stale open-time snapshot.
  protected readonly selectedCard = computed<InfluenceCardVm | null>(() => {
    const key = this.selectedCardKey();
    if (!key) return null;
    return [...this.technicalCards(), ...this.ecosystemCards()].find((card) => card.key === key) ?? null;
  });

  // Leaderboards tab — URL-persisted metric toggle + time range + two side-by-side boards + stacked trend.
  protected readonly metricOptions = PD_METRIC_OPTIONS;
  protected readonly timeRangeOptions = PD_TIME_RANGE_OPTIONS;
  protected readonly isActivityMode = computed(() => this.metric() === 'activity');
  protected readonly technicalBoardTitle = computed(() => (this.isActivityMode() ? 'Contribution Activities Leaderboard' : 'Technical Influence Leaderboard'));
  protected readonly ecosystemBoardTitle = computed(() => (this.isActivityMode() ? 'Collaboration Activities Leaderboard' : 'Ecosystem Influence Leaderboard'));
  protected readonly technicalColumnLabel = computed(() => (this.isActivityMode() ? 'Total contributions' : 'Influence Score'));
  protected readonly ecosystemColumnLabel = computed(() => (this.isActivityMode() ? 'Total collaborations' : 'Influence Score'));
  /** Project-level Non-LF marker for the ecosystem leaderboard when the project has no ecosystem influence. */
  protected readonly ecosystemBoardNonLfMarker = computed(() => (this.isNonLfProject() ? PD_NON_LF_MARKER : null));
  protected readonly drawerTimeRangeLabel = computed(() => (this.timeRange() === 'all' ? 'All time' : `Last ${PD_TIME_RANGE_MONTHS[this.timeRange()]} months`));
  protected readonly searchForm = new FormGroup({
    technical: new FormControl('', { nonNullable: true }),
    ecosystem: new FormControl('', { nonNullable: true }),
  });
  protected readonly techSearch = signal('');
  protected readonly ecoSearch = signal('');
  protected readonly techSearchHasQuery = computed(() => this.techSearch().trim().length > 0);
  protected readonly ecoSearchHasQuery = computed(() => this.ecoSearch().trim().length > 0);

  // Stacked area trend chart — top-10 companies + "All others" stacked by combined influence score,
  // built from the real per-org monthly series on the wire.
  protected readonly hasStackedTrend = computed(() => (this.trendState().data?.trend.length ?? 0) > 0);
  protected readonly stackedTrendData = computed<ChartData<ChartType>>(() => this.buildStackedTrend());
  protected readonly stackedTrendOptions: ChartOptions<ChartType> = this.buildStackedTrendOptions();

  // Live drawer detail section for the open card.
  protected readonly cardDetail = computed<OrgLensCardDetailSection | null>(() => this.drawerState().data);

  public constructor() {
    bindLfxDocumentTitle(computed(() => this.hero()?.projectName));
    this.searchForm.controls.technical.valueChanges.pipe(debounceTime(250), takeUntilDestroyed()).subscribe((value) => this.techSearch.set(value));
    this.searchForm.controls.ecosystem.valueChanges.pipe(debounceTime(250), takeUntilDestroyed()).subscribe((value) => this.ecoSearch.set(value));
    syncOrgScopeWithUrl(this.scopeForm.controls.orgScope, this.route, this.router);

    // A refetch driver (range / org / slug / organization scope change) re-scopes every range-scoped block server-side.
    // Close any open card drawer so it can never pair a new range label with a stale payload.
    combineLatest([this.orgUidOrCleared$, this.slug$, this.range$, this.orgScope$])
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => this.closeCardDetail());

    // An org or slug change also invalidates the leaderboard drawer's subject: the row it was opened
    // from belonged to the previous board, and only the subject is pinned — slug, org and range are
    // live inputs. Left open it would refetch that company against the project the user navigated
    // to, which they never clicked a row on. Range changes are excluded: they legitimately re-scope
    // the open row.
    combineLatest([this.orgUidOrCleared$, this.slug$])
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => {
        this.resetLeaderboardSearch();
        this.leaderboardDetailOpen.set(false);
      });

    // Board reload driver — org / slug / range / metric / organization scope changes re-request BOTH boards at page 0,
    // once the Leaderboards tab has been activated (lazy on first activation). Superseded requests
    // are dropped by the per-board request token, so a burst of changes yields one applied result.
    combineLatest([this.orgUid$, this.slug$, this.range$, this.metric$, this.orgScope$, this.leaderboardsActivated$])
      .pipe(
        filter(([, , , , , activated]) => activated),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.reloadBoard('technical');
        this.reloadBoard('ecosystem');
      });

    // Server-side search — a debounced query change re-requests only that board at page 0.
    toObservable(this.techSearch)
      .pipe(distinctUntilChanged(), skip(1), takeUntilDestroyed())
      .subscribe(() => this.reloadBoard('technical'));
    toObservable(this.ecoSearch)
      .pipe(distinctUntilChanged(), skip(1), takeUntilDestroyed())
      .subscribe(() => this.reloadBoard('ecosystem'));

    // Refresh horizontal scroll arrows when the Our-Influence cards change.
    toObservable(
      computed(() => ({
        tab: this.activeTab(),
        techLen: this.technicalCards().length,
        ecoLen: this.ecosystemCards().length,
      }))
    )
      .pipe(
        filter(({ tab, techLen, ecoLen }) => tab === 'pd-influence' && (techLen > 0 || ecoLen > 0)),
        switchMap(() => Promise.resolve()),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.refreshArrows(this.techTrackRef()?.nativeElement, true);
        this.refreshArrows(this.ecoTrackRef()?.nativeElement, false);
      });

    if (isPlatformBrowser(this.platformId)) {
      toObservable(
        computed(() => {
          const slug = this.projectSlug();
          const key = this.drawerCardParam();
          if (!slug || !key) return null;
          const card = [...this.technicalCards(), ...this.ecosystemCards()].find((c) => c.key === key) ?? null;
          return card ? { navToken: `${slug}|${key}`, card } : null;
        })
      )
        .pipe(
          filter((match): match is { navToken: string; card: InfluenceCardVm } => match !== null),
          distinctUntilChanged((a, b) => a.navToken === b.navToken),
          takeUntilDestroyed()
        )
        .subscribe(({ card }) => this.openCardDetail(card));
    }
  }

  protected switchTab(tab: OrgLensProjectDetailTab): void {
    if (this.activeTab() === tab) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === PD_DEFAULT_TAB ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Opens the project's LFX Insights page (health score details) in a new tab. */
  protected openInsights(url: string | null): void {
    if (url && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  protected retryHero(): void {
    this.heroRetry.update((v) => v + 1);
  }

  protected retryInfluence(): void {
    this.influenceRetry.update((v) => v + 1);
  }

  protected retryTrend(): void {
    this.trendRetry.update((v) => v + 1);
  }

  protected retryTechnicalBoard(): void {
    this.reloadBoard('technical');
  }

  protected retryEcosystemBoard(): void {
    this.reloadBoard('ecosystem');
  }

  /** lfx-table lazy-load callback for a board — fetch the requested page / page size server-side. */
  protected onTechnicalBoardLazyLoad(event: { first?: number; rows?: number }): void {
    this.onBoardLazyLoad('technical', event);
  }

  protected onEcosystemBoardLazyLoad(event: { first?: number; rows?: number }): void {
    this.onBoardLazyLoad('ecosystem', event);
  }

  protected retryDrawer(): void {
    const key = this.selectedCardKey();
    if (key) {
      this.loadDrawer(key, true);
      this.loadRosterPage(key, 0, this.rosterRowsPerPage());
    }
  }

  protected setMetric(metric: OrgLensLeaderboardMetric): void {
    if (this.metric() === metric) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { metric: metric === PD_DEFAULT_METRIC ? null : metric },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected setTimeRange(range: OrgLensLeaderboardTimeRange): void {
    if (this.timeRange() === range) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { range: range === PD_DEFAULT_TIME_RANGE ? null : range },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** False for every card in the all employee view: no card detail panel opens there, Technical or Ecosystem Influence alike. */
  protected canOpenCard(): boolean {
    return !this.isEmployeeView();
  }

  /** False for the ecosystem leaderboard row panel in the all employee view. */
  protected canOpenLeaderboardDetail(dimension: LeaderboardDimension): boolean {
    return !this.isActivityMode() && (dimension === 'technical' || !this.isEmployeeView());
  }

  protected openCardDetail(card: InfluenceCardVm): void {
    if (!this.canOpenCard()) return;
    this.selectedCardKey.set(card.key);
    this.drawerOpen.set(true);
    this.resetRoster();
    this.loadDrawer(card.key);
    this.loadRosterPage(card.key, 0, this.rosterRowsPerPage());
  }

  protected closeCardDetail(): void {
    this.drawerOpen.set(false);
    this.selectedCardKey.set(null);
    this.resetRoster();
  }

  protected onDrawerVisibleChange(visible: boolean): void {
    if (!visible) this.closeCardDetail();
  }

  /**
   * Opens the leaderboard row score-breakdown drawer for the clicked technical/ecosystem row. No-op
   * in activity mode — the breakdown is influence-score only — and for a row with no organization id,
   * since the breakdown is keyed by it and a display name cannot stand in (names are not unique
   * within a project, so keying by one can open another company's figures).
   */
  protected openLeaderboardDetail(dimension: LeaderboardDimension, row: BoardDisplayRow): void {
    if (!this.canOpenLeaderboardDetail(dimension) || !row.organizationId) return;
    this.leaderboardDetailDimension.set(dimension);
    this.leaderboardDetailOrganizationId.set(row.organizationId);
    this.leaderboardDetailOrgName.set(row.orgName);
    this.leaderboardDetailOpen.set(true);
  }

  /** lfx-table lazy-load callback: fetch the requested page (and page size) of the open card's roster. */
  protected onRosterLazyLoad(event: { first?: number; rows?: number }): void {
    const cardKey = this.selectedCardKey();
    if (!cardKey) return;
    const rowsPerPage = event.rows && event.rows > 0 ? event.rows : this.rosterRowsPerPage();
    this.loadRosterPage(cardKey, event.first ?? 0, rowsPerPage);
  }

  // Roster rows (all 13 card types) carry only name/avatar/initials — no personKey or username (see
  // OrgLensCardDetailCell), so the drawer opens without an identity key and reports company emails
  // as unavailable.
  protected onRosterPersonClick(person: { name: string; avatarUrl?: string; initials: string }): void {
    this.drawer.open({
      name: person.name,
      avatarUrl: person.avatarUrl ?? null,
      initials: person.initials,
    });
  }

  /** Scrolls a card track by one card slot (336 px = w-80 + gap-4). */
  protected scrollCards(el: HTMLElement, direction: 1 | -1): void {
    el.scrollBy({ left: direction * 336, behavior: 'smooth' });
  }

  protected onTrackScroll(el: HTMLElement, track: 'tech' | 'eco'): void {
    this.refreshArrows(el, track === 'tech');
  }

  /** B5 — Lazy-fetch the drawer section for one card, cached per (org, project, card, range, scope); force bypasses the cache for retry. */
  private loadDrawer(cardKey: string, force = false): void {
    const uid = this.accountContext.selectedAccount()?.uid;
    const slug = this.projectSlug();
    if (!uid || !slug) return;
    const range = this.timeRange();
    const orgScope = this.orgScope();
    const cacheKey = `${uid}|${slug}|${cardKey}|${range}|${orgScope}`;

    if (force) this.drawerCache.delete(cacheKey);
    if (this.drawerCache.has(cacheKey)) {
      const cached = this.drawerCache.get(cacheKey) ?? null;
      this.drawerState.set({ status: cached ? 'ready' : 'empty', data: cached });
      return;
    }

    this.drawerState.set({ status: 'loading', data: null });
    this.detailService
      .getCardDrawer(uid, this.orgName(), slug, cardKey, range, orgScope)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (section) => {
          this.drawerCache.set(cacheKey, section);
          if (
            this.accountContext.selectedAccount()?.uid !== uid ||
            this.projectSlug() !== slug ||
            this.selectedCardKey() !== cardKey ||
            this.timeRange() !== range ||
            this.orgScope() !== orgScope
          )
            return;
          this.drawerState.set(section ? { status: 'ready', data: section } : { status: 'empty', data: null });
        },
        error: (err: unknown) => {
          console.error('[OrgProjectDetail] failed to load card detail', err);
          if (
            this.accountContext.selectedAccount()?.uid !== uid ||
            this.projectSlug() !== slug ||
            this.selectedCardKey() !== cardKey ||
            this.timeRange() !== range ||
            this.orgScope() !== orgScope
          )
            return;
          this.drawerState.set({ status: 'error', data: null });
        },
      });
  }

  private resetRoster(): void {
    this.rosterRows.set([]);
    this.rosterTotal.set(0);
    this.rosterFirst.set(0);
    this.rosterRowsPerPage.set(10);
    this.rosterLoading.set(false);
  }

  private resetLeaderboardSearch(): void {
    // Emit the reset so the empty value flows through the same debounced valueChanges pipe: debounceTime
    // keeps only the latest value, so a keystroke typed just before an org/slug change is superseded by
    // this '' and can't fire a stale server search after the input is already cleared.
    this.searchForm.reset({ technical: '', ecosystem: '' });
    this.techSearch.set('');
    this.ecoSearch.set('');
  }

  /** Fetch one server-paginated page of the open card's roster and update the drawer table state. */
  private loadRosterPage(cardKey: string, first: number, rowsPerPage: number): void {
    const uid = this.accountContext.selectedAccount()?.uid;
    const slug = this.projectSlug();
    if (!uid || !slug) return;
    const range = this.timeRange();
    const orgScope = this.orgScope();
    const page = Math.floor(first / rowsPerPage);
    this.rosterFirst.set(first);
    this.rosterRowsPerPage.set(rowsPerPage);
    this.rosterLoading.set(true);
    this.detailService
      .getCardRoster(uid, this.orgName(), slug, cardKey, range, page, rowsPerPage, orgScope)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (
            this.accountContext.selectedAccount()?.uid !== uid ||
            this.projectSlug() !== slug ||
            this.selectedCardKey() !== cardKey ||
            this.timeRange() !== range ||
            this.orgScope() !== orgScope ||
            this.rosterFirst() !== first ||
            this.rosterRowsPerPage() !== rowsPerPage
          )
            return;
          this.rosterRows.set(result.rows);
          this.rosterTotal.set(result.total);
          this.rosterLoading.set(false);
        },
        error: (err: unknown) => {
          console.error('[OrgProjectDetail] failed to load card roster', err);
          if (
            this.accountContext.selectedAccount()?.uid !== uid ||
            this.projectSlug() !== slug ||
            this.selectedCardKey() !== cardKey ||
            this.timeRange() !== range ||
            this.orgScope() !== orgScope ||
            this.rosterFirst() !== first ||
            this.rosterRowsPerPage() !== rowsPerPage
          )
            return;
          this.rosterRows.set([]);
          this.rosterTotal.set(0);
          this.rosterLoading.set(false);
        },
      });
  }

  private initMetric(): OrgLensLeaderboardMetric {
    const raw = this.queryParamMap().get('metric');
    return raw && PD_VALID_METRICS.has(raw) ? (raw as OrgLensLeaderboardMetric) : PD_DEFAULT_METRIC;
  }

  private initTimeRange(): OrgLensLeaderboardTimeRange {
    const raw = this.queryParamMap().get('range');
    return raw && PD_VALID_TIME_RANGES.has(raw) ? (raw as OrgLensLeaderboardTimeRange) : PD_DEFAULT_TIME_RANGE;
  }

  private emptyBoardState(): BoardRenderState {
    return { status: 'loading', rows: [], total: 0, first: 0, rowsPerPage: 10, loading: false };
  }

  private boardSignal(dimension: LeaderboardDimension) {
    return dimension === 'technical' ? this.techBoard : this.ecoBoard;
  }

  /** Reset a board to the first page and (re)fetch it — used on org / slug / range / metric / search change. */
  private reloadBoard(dimension: LeaderboardDimension): void {
    this.loadBoardPage(dimension, 0, this.boardSignal(dimension)().rowsPerPage);
  }

  /** Paginator lazy-load handler — fetch the requested page / page size for one board. */
  private onBoardLazyLoad(dimension: LeaderboardDimension, event: { first?: number; rows?: number }): void {
    const current = this.boardSignal(dimension)();
    const rowsPerPage = event.rows && event.rows > 0 ? event.rows : current.rowsPerPage;
    const first = event.first ?? 0;
    // Ignore the paginator echoing the page the programmatic reset already fetched.
    if (first === current.first && rowsPerPage === current.rowsPerPage && current.status !== 'loading') return;
    this.loadBoardPage(dimension, first, rowsPerPage);
  }

  /**
   * Fetch one server-paginated, server-searched page of a board and apply it, unless a newer request
   * has superseded this one (token guard). Keeps the prior rows visible under a loading overlay while
   * the page is in flight, so pagination never flashes a skeleton.
   */
  private loadBoardPage(dimension: LeaderboardDimension, first: number, rowsPerPage: number): void {
    const uid = this.accountContext.selectedAccount()?.uid;
    const slug = this.projectSlug();
    if (!uid || !slug) return;

    const range = this.timeRange();
    const metric = this.metric();
    const orgScope = this.orgScope();
    const isActivity = metric === 'activity';
    const search = (dimension === 'technical' ? this.techSearch() : this.ecoSearch()).trim();
    const page = rowsPerPage > 0 ? Math.floor(first / rowsPerPage) : 0;

    const boardState = this.boardSignal(dimension);
    const token = dimension === 'technical' ? ++this.techBoardToken : ++this.ecoBoardToken;

    boardState.update((s) => ({ ...s, first, rowsPerPage, loading: true, status: s.status === 'ready' ? 'ready' : 'loading' }));

    const fetch =
      dimension === 'technical'
        ? this.detailService.getTechnicalBoard(uid, this.orgName(), slug, range, metric, page, rowsPerPage, search, orgScope)
        : this.detailService.getEcosystemBoard(uid, this.orgName(), slug, range, metric, page, rowsPerPage, search, orgScope);

    fetch.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        if (this.isBoardRequestStale(dimension, token)) return;
        const rows = this.toDisplayRows(result?.rows ?? [], dimension, isActivity);
        boardState.set({ status: 'ready', rows, total: result?.total ?? 0, first, rowsPerPage, loading: false });
      },
      error: (err: unknown) => {
        console.error('[OrgProjectDetail] failed to load leaderboard board', err);
        if (this.isBoardRequestStale(dimension, token)) return;
        boardState.set({ status: 'error', rows: [], total: 0, first, rowsPerPage, loading: false });
      },
    });
  }

  private isBoardRequestStale(dimension: LeaderboardDimension, token: number): boolean {
    return token !== (dimension === 'technical' ? this.techBoardToken : this.ecoBoardToken);
  }

  /**
   * Map a server page of ranked rows to the board's display rows. Rows arrive pre-ranked and
   * pre-paged, so the rank is read straight from the warehouse; when a warehouse rank is genuinely
   * absent (nullable activity rank) the row keeps a null rank and the template renders an explicit
   * unknown marker — the client never re-derives rank from row position (a page offset would show a
   * misleading "#1" for an unranked org, especially after search resets the paginator to page 0).
   */
  private toDisplayRows(rows: OrgLensProjectLeaderboardRow[], dimension: LeaderboardDimension, isActivity: boolean): BoardDisplayRow[] {
    return rows.map((row) => {
      const rank = row.warehouseRank ?? null;
      if (isActivity) {
        const activity = dimension === 'technical' ? row.activityCount.contributions : row.activityCount.collaborations;
        const activityPct = dimension === 'technical' ? row.activityCount.contributionsPct : row.activityCount.collaborationsPct;
        return {
          rank,
          organizationId: row.organizationId,
          orgName: row.orgName,
          orgLogoUrl: row.orgLogoUrl,
          initials: this.initialsFor(row.orgName),
          activityLabel: `${activity.toLocaleString('en-US')} - ${Math.round(activityPct)}%`,
          bandLabel: '',
          bandSeverity: 'secondary',
          isViewingOrg: row.isViewingOrg,
        };
      }
      // Bands are precomputed per-org warehouse tiers; Non-LF is surfaced once at the board level
      // (ecosystemBoardNonLfMarker), never stamped on an individual org chip.
      const level = row.levels[dimension];
      const bandMeta = level ? PD_BAND_TAG[level] : null;
      return {
        rank,
        organizationId: row.organizationId,
        orgName: row.orgName,
        orgLogoUrl: row.orgLogoUrl,
        initials: this.initialsFor(row.orgName),
        activityLabel: '',
        bandLabel: bandMeta?.label ?? '',
        bandSeverity: bandMeta?.severity ?? 'secondary',
        isViewingOrg: row.isViewingOrg,
      };
    });
  }

  private initActiveTab(): OrgLensProjectDetailTab {
    const raw = this.queryParamMap().get('tab');
    return raw && PD_VALID_TABS.has(raw) ? (raw as OrgLensProjectDetailTab) : PD_DEFAULT_TAB;
  }

  /** B1 — Hero stream: range-independent, keyed on (org, slug); a null result is the page not-found. */
  private buildHeroState(): Observable<HeroState> {
    return combineLatest([this.orgUid$, this.slug$, toObservable(this.heroRetry)]).pipe(
      switchMap(([uid, slug]) =>
        this.detailService.getHero(uid, this.orgName(), slug).pipe(
          map((block): HeroState => (block === null ? { status: 'notFound', data: null } : { status: 'ready', data: block })),
          startWith<HeroState>({ status: 'loading', data: null }),
          catchError((err: unknown): Observable<HeroState> => {
            console.error('[OrgProjectDetail] failed to load hero', err);
            return of<HeroState>({ status: 'error', data: null });
          })
        )
      )
    );
  }

  /** B3/B4 — Our-Influence stream: lazy on first pd-influence activation, re-fetches on range or organization scope change. */
  private buildInfluenceState(): Observable<BlockState<OrgLensInfluenceBlock>> {
    return combineLatest([this.orgUid$, this.slug$, this.range$, this.orgScope$, this.influenceActivated$, toObservable(this.influenceRetry)]).pipe(
      filter(([, , , , activated]) => activated),
      switchMap(([uid, slug, range, orgScope]) =>
        this.detailService.getInfluenceBlock(uid, this.orgName(), slug, range, orgScope).pipe(
          map((block): BlockState<OrgLensInfluenceBlock> => (block ? { status: 'ready', data: block } : { status: 'empty', data: null })),
          startWith<BlockState<OrgLensInfluenceBlock>>({ status: 'loading', data: null }),
          catchError((err: unknown): Observable<BlockState<OrgLensInfluenceBlock>> => {
            console.error('[OrgProjectDetail] failed to load influence cards', err);
            return of<BlockState<OrgLensInfluenceBlock>>({ status: 'error', data: null });
          })
        )
      )
    );
  }

  /** B6 — Influence Trend stream: lazy on first pd-leaderboards activation, re-fetches on range change. */
  private buildTrendState(): Observable<BlockState<OrgLensTrendBlock>> {
    return combineLatest([this.orgUid$, this.slug$, this.range$, this.leaderboardsActivated$, toObservable(this.trendRetry)]).pipe(
      filter(([, , , activated]) => activated),
      switchMap(([uid, slug, range]) =>
        this.detailService.getTrendBlock(uid, this.orgName(), slug, range).pipe(
          map(
            (block): BlockState<OrgLensTrendBlock> => (block && block.trend.length > 0 ? { status: 'ready', data: block } : { status: 'empty', data: block })
          ),
          startWith<BlockState<OrgLensTrendBlock>>({ status: 'loading', data: null }),
          catchError((err: unknown): Observable<BlockState<OrgLensTrendBlock>> => {
            console.error('[OrgProjectDetail] failed to load influence trend', err);
            return of<BlockState<OrgLensTrendBlock>>({ status: 'error', data: null });
          })
        )
      )
    );
  }

  private initBreadcrumb(): MenuItem[] {
    const hero = this.hero();
    const root: MenuItem = { label: 'Projects', routerLink: this.projectsLink(), queryParams: this.projectsQueryParams() };
    return hero ? [root, { label: hero.projectName }] : [root];
  }

  private formatMonthYear(dateString: string | null): string {
    if (!dateString) return '—';
    try {
      return parseLocalDateString(dateString).toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
    } catch {
      return dateString;
    }
  }

  private formatCompactUsd(value: number | null): string {
    if (value === null || value === undefined) return '—';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(value);
  }

  private refreshArrows(el: HTMLElement | undefined, tech: boolean): void {
    if (!el || !isPlatformBrowser(this.platformId)) return;
    (tech ? this.techArrows : this.ecoArrows).set({
      left: el.scrollLeft > 0,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    });
  }

  /**
   * Section-title badge for a precomputed influence tier. A null band marks a non-LF project
   * (ecosystem has no tier) → the distinct Non-LF marker rather than a band chip.
   */
  private bandMeta(band: OrgLensProjectBand | null): { chipClass: string; bars: { x: number; y: number; h: number; fillClass: string }[]; label: string } {
    if (band === null) {
      return {
        chipClass: PD_NON_LF_MARKER.chipClass,
        bars: this.buildSignalBars(PD_NON_LF_MARKER.signalRank, PD_NON_LF_MARKER.signalFill, PD_NON_LF_MARKER.signalFillLight),
        label: PD_NON_LF_MARKER.label,
      };
    }
    return {
      chipClass: BAND_CHIP_CLASS[band],
      bars: this.buildSignalBars(BAND_SIGNAL_RANK[band], BAND_SIGNAL_FILL[band], BAND_SIGNAL_FILL_LIGHT[band]),
      label: PD_BAND_TAG[band].label,
    };
  }

  private buildSignalBars(rank: number, fill: string, fillLight: string): { x: number; y: number; h: number; fillClass: string }[] {
    const heights = [5, 8.3, 11.6, 15];
    const barWidth = 2.6;
    const gap = 1.8;
    return heights.map((h, i) => ({
      x: i * (barWidth + gap),
      y: 15 - h,
      h,
      fillClass: i < rank ? fill : fillLight,
    }));
  }

  private initialsFor(name: string): string {
    const parts = name.split(/[\s/]+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  private buildLineAreaCardOptions(valueSuffix = ''): ChartOptions<ChartType> {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { enabled: false, external: buildChartExternalTooltip({ valueSuffix }) } },
      scales: { x: { display: false }, y: { display: false } },
    };
  }

  private buildBarCardOptions(valueSuffix = ''): ChartOptions<ChartType> {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { enabled: false, external: buildChartExternalTooltip({ valueSuffix }) } },
      scales: { x: { display: false }, y: { display: false, beginAtZero: true } },
    };
  }

  /** Maps a card key to its preferred visualization variant. */
  private chartVariantFor(key: string): 'area' | 'bar' | 'line' {
    if (['pull-requests', 'meeting-attendance', 'event-attendance'].includes(key)) return 'bar';
    if (['avg-merge-time', 'board-members'].includes(key)) return 'line';
    return 'area';
  }

  /** 36 trailing short-month labels (oldest → newest) — UTC-aligned with the BFF month axis. */
  private buildMonthLabels(): string[] {
    const out: string[] = [];
    const now = new Date();
    for (let i = 35; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      out.push(d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }));
    }
    return out;
  }

  private toInfluenceCard(
    card: OrgLensProjectInfluenceCard,
    colorHex: string,
    group: 'technical' | 'ecosystem',
    months: number,
    periods: string[] | null,
    trimStart: number
  ): InfluenceCardVm {
    const variant = this.chartVariantFor(card.key);
    const valueSuffix = card.key === 'avg-merge-time' ? ' days' : '';
    // "All time" (periods present): the payload already carries the adaptive-bucket axis, so render
    // the series against the server-emitted labels, dropping the empty leading buckets the whole block
    // shares. 1y/2y: slice the trailing months and derive the fixed month labels client-side.
    const useBuckets = periods !== null && periods.length > 0;
    const sparkline = useBuckets ? card.sparkline.slice(trimStart) : card.sparkline.slice(-months);
    const projectSparkline = useBuckets ? card.projectSparkline.slice(trimStart) : card.projectSparkline.slice(-months);
    const labels = useBuckets ? periods.slice(-card.sparkline.length).slice(trimStart) : this.monthLabels.slice(-sparkline.length);
    return {
      key: card.key,
      title: card.label,
      scopeLabel: card.scopeLabel,
      hasData: sparkline.some((value) => value !== null),
      chartType: (variant === 'bar' ? 'bar' : 'line') as ChartType,
      chartData: this.buildCardChartData(sparkline, projectSparkline, colorHex, variant, labels),
      chartOptions: variant === 'bar' ? this.buildBarCardOptions(valueSuffix) : this.buildLineAreaCardOptions(valueSuffix),
      valueSuffix,
      caption: card.caption,
      statLabel: card.caption.suffix.trim().replace(/\.$/, ''),
      testId: `project-detail-${group}-card-${card.key}`,
      openable: this.canOpenCard(),
    };
  }

  private buildCardChartData(
    series: (number | null)[],
    projectSeries: number[],
    colorHex: string,
    variant: 'area' | 'bar' | 'line',
    labels: string[]
  ): ChartData<ChartType> {
    if (variant === 'bar') {
      return {
        labels,
        datasets: [{ label: 'Your company', data: series, backgroundColor: colorHex + '99', borderColor: colorHex, borderWidth: 0, borderRadius: 4 }],
      };
    }
    const fill = variant === 'area';
    const datasets: ChartData<ChartType>['datasets'] = [
      {
        label: 'Your company',
        data: series,
        borderColor: colorHex,
        backgroundColor: fill ? colorHex + '33' : 'transparent',
        fill: fill ? 'origin' : false,
        tension: 0.4,
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 0,
      },
    ];
    if (projectSeries.length > 0) {
      datasets.push({
        label: 'Project average',
        data: projectSeries,
        borderColor: lfxColors.gray[300],
        backgroundColor: 'transparent',
        fill: false,
        tension: 0.4,
        borderWidth: 1.5,
        pointRadius: 0,
        pointHoverRadius: 0,
      });
    }
    return { labels, datasets };
  }

  /**
   * Builds a 100%-stacked area chart from the real per-org combined-influence series. The server
   * already sends the top-N named orgs plus a single "All others" band that sums the complete
   * remaining tail, so no org is dropped client-side, and each point is normalized so all series
   * sum to 100%. For the all-time range, leading points where no org has any activity are trimmed
   * so the axis opens on the project's first real data rather than on empty spine buckets.
   */
  private buildStackedTrend(): ChartData<ChartType> {
    const trend = this.trendState().data?.trend ?? [];
    if (trend.length === 0) return { labels: [], datasets: [] };

    // "All time" (periods present): render the variable-length bucketed series as-is against the
    // server-emitted bucket labels (a shared lifetime axis for every org). 1y/2y: slice trailing
    // months + derive month labels client-side (unchanged).
    const periods = this.trendState().data?.periods ?? null;
    const useBuckets = periods !== null && periods.length > 0;
    const months = PD_TIME_RANGE_MONTHS[this.timeRange()];
    const series = trend.map((t) => ({ name: t.orgName, data: useBuckets ? t.combined : t.combined.slice(-months) }));
    const len = series.reduce((max, s) => Math.max(max, s.data.length), 0);
    if (len === 0) return { labels: [], datasets: [] };

    const allLabels = useBuckets ? periods.slice(-len) : this.monthLabels.slice(-len);
    const allEntries = series.map((s) => ({ name: s.name, data: this.padStart(s.data, len) }));

    // Total across every org at each point — also marks the points where nothing happened at all.
    const allTotals = Array.from({ length: len }, (_, i) => allEntries.reduce((sum, e) => sum + (e.data[i] ?? 0), 0));

    // All time: the lifetime bucket spine can start well before the project's first real activity,
    // which renders as leading 0% dead space. Open the axis on the first bucket that has data.
    // 1y/2y keep the whole requested window — an empty leading month there is real information.
    const firstWithData = useBuckets ? allTotals.findIndex((total) => total > 0) : 0;
    if (firstWithData === -1) return { labels: [], datasets: [] };

    const labels = allLabels.slice(firstWithData);
    const entries = allEntries.map((e) => ({ name: e.name, data: e.data.slice(firstWithData) }));
    const totals = allTotals.slice(firstWithData);

    // Normalize each point so all series sum to 100%.
    const pctSeries = entries.map((e) => e.data.map((val, i) => (totals[i] > 0 ? (val / totals[i]) * 100 : 0)));

    // Rank by most-recent share (most influential now → first/bottom of stack).
    const lastIdx = labels.length - 1;
    const ranked = entries.map((entry, i) => ({ entry, pct: pctSeries[i], lastShare: pctSeries[i][lastIdx] ?? 0 })).sort((a, b) => b.lastShare - a.lastShare);

    const datasets = ranked.map((item, rankIdx) => {
      const color = PD_STACKED_PALETTE[rankIdx] ?? lfxColors.gray[300];
      return {
        label: item.entry.name,
        data: item.pct,
        backgroundColor: color + '99',
        borderColor: color,
        borderWidth: 1.5,
        fill: 'stack',
        tension: 0.3,
        pointRadius: 0,
        pointHoverRadius: 3,
      };
    });

    return { labels, datasets };
  }

  /** Left-pads a monthly series with zeros so every org series aligns to the same length. */
  private padStart(data: number[], len: number): number[] {
    if (data.length >= len) return data.slice(-len);
    return [...Array.from({ length: len - data.length }, () => 0), ...data];
  }

  private buildStackedTrendOptions(): ChartOptions<ChartType> {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: true, position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 16 } },
        tooltip: {
          mode: 'index',
          intersect: false,
          callbacks: { label: (ctx) => ` ${ctx.dataset.label ?? ''}: ${(ctx.parsed as { y: number }).y.toFixed(1)}%` },
        },
      },
      scales: {
        x: { grid: { display: false } },
        y: { stacked: true, min: 0, max: 100, ticks: { maxTicksLimit: 6, callback: (v) => `${v}%` } },
      },
    };
  }
}
