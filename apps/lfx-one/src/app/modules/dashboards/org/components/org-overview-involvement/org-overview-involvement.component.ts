// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, Signal, signal, viewChild, WritableSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { Router } from '@angular/router';
import { FilterPillsComponent } from '@components/filter-pills/filter-pills.component';
import { MetricCardComponent } from '@components/metric-card/metric-card.component';
import { SelectComponent } from '@components/select/select.component';
import {
  BASE_BAR_CHART_OPTIONS,
  BASE_LINE_CHART_OPTIONS,
  CDP_COMPANY_ROUTE_PREFIX,
  CDP_OVERVIEW_TRAINING_TOOLTIPS,
  DEFAULT_ORG_EVENTS_PARTICIPATION,
  lfxColors,
  ORG_INVOLVEMENT_METRICS,
  ORG_OVERVIEW_CARD_LINKS,
  ORG_OVERVIEW_CDP_PAGE_NOTE,
  ORG_MAINTAINER_ROLES_LABEL,
  ORG_DEFAULT_PROJECT_SCOPE_LABEL,
  ORG_EVENTS_ALL_COMPANIES_LABEL,
  ORG_EVENTS_EMPLOYEE_MATCH_CAPTION_PHRASE,
  ORG_EVENTS_PARTICIPATION_CAPTION_PHRASE,
  ORG_EVENTS_SPEAKERS_CAPTION_PHRASE,
  ORG_LENS_DEFAULT_VIEW_PHRASE,
  ORG_OVERVIEW_ACTIVE_CONTRIBUTORS_DEFINITION,
  ORG_OVERVIEW_EVENT_ATTENDEES_SUBTITLE,
  ORG_OVERVIEW_EVENT_SPEAKERS_SUBTITLE,
  ORG_OVERVIEW_EVENTS_DISTINCT_PEOPLE_NOTE,
  ORG_OVERVIEW_COMPANY_QUERY_PARAM,
  ORG_OVERVIEW_MAINTAINER_ROLES_DEFINITION,
  ORG_OVERVIEW_ROLL_UP_TOTALS_NOTE,
  ORG_OVERVIEW_TRAINING_MONTHLY_NOTE,
  ORG_TRAINING_STAT_DEFINITIONS,
} from '@lfx-one/shared/constants';
import { buildOrgTrainingStatTiles, hexToRgba, orgTrainingStatCaptionParts, orgTrainingStatsQuery, parseOrgTrainingViewState } from '@lfx-one/shared/utils';
import { OrgInvolvementAnalyticsService } from '@services/org-involvement-analytics.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgOverviewRollUpService } from '@services/org-overview-roll-up.service';
import { ScrollShadowDirective } from '@shared/directives/scroll-shadow.directive';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { OrgLensNavigationService } from '@shared/services/org-lens-navigation.service';
import { OrgLensViewModeService } from '@shared/services/org-lens-view-mode.service';
import { OrgLensTrainingService } from '@shared/services/org-lens-training.service';
import { OrgOverviewCardDrawerComponent } from './org-overview-card-drawer/org-overview-card-drawer.component';
import { catchError, distinctUntilChanged, finalize, Observable, of, startWith, switchMap, tap } from 'rxjs';

import type {
  DashboardMetricCard,
  FilterPillOption,
  OrgDropdownOption,
  OrgFoundationCoverageResponse,
  OrgInvolvementContributorsMonthlyResponse,
  OrgInvolvementEventAttendanceMonthlyResponse,
  OrgInvolvementMaintainersMonthlyResponse,
  OrgOverviewRollUpFields,
  ResolvedOrgOverviewCardLink,
  OrgTrainingMonthly,
  OrgTrainingStats,
  OrgTrainingStatsQuery,
} from '@lfx-one/shared/interfaces';
import type { ChartOptions, ChartType } from 'chart.js';

/**
 * The Education tiles read the shared stats in the Training page's default state (Past 2 years, no filters): the query
 * the page itself builds from a URL with no params, so the headline numbers are the page's numbers.
 */
const OVERVIEW_TRAINING_STATS_QUERY: OrgTrainingStatsQuery = orgTrainingStatsQuery(parseOrgTrainingViewState(() => null));

@Component({
  selector: 'lfx-org-overview-involvement',
  imports: [FilterPillsComponent, MetricCardComponent, ScrollShadowDirective, SelectComponent],
  templateUrl: './org-overview-involvement.component.html',
  styleUrl: './org-overview-involvement.component.scss',
})
export class OrgOverviewInvolvementComponent {
  private readonly analyticsService = inject(OrgInvolvementAnalyticsService);
  private readonly overviewCompany = inject(OrgOverviewCompanyService);
  private readonly trainingService = inject(OrgLensTrainingService);
  private readonly router = inject(Router);
  private readonly orgLensNavigation = inject(OrgLensNavigationService);
  private readonly rollUp = inject(OrgOverviewRollUpService);
  private readonly viewMode = inject(OrgLensViewModeService);
  private readonly drawer = inject(UiDrawerService);

  public readonly scrollShadowDirective = viewChild(ScrollShadowDirective);

  private readonly maintainersLoading = signal(true);
  private readonly contributorsLoading = signal(true);
  private readonly trainingStatsLoading = signal(true);
  private readonly trainingMonthlyLoading = signal(true);
  private readonly eventsLoading = signal(true);
  private readonly coverageLoading = signal(true);
  public readonly selectedFilter = signal<string>('all');
  public readonly companyForm = new FormGroup({ company: new FormControl<string>('', { nonNullable: true }) });
  public readonly totalsNote = ORG_OVERVIEW_ROLL_UP_TOTALS_NOTE;
  public readonly cardConfigs = ORG_OVERVIEW_CARD_LINKS;
  public readonly isRollUp: Signal<boolean> = this.rollUp.isRollUp;
  public readonly rollUpNotices: Signal<string[]> = this.rollUp.notices;

  public readonly filterOptions: FilterPillOption[] = [
    { id: 'all', label: 'All' },
    { id: 'contributors', label: 'Contribution' },
    { id: 'events', label: 'Event' },
    { id: 'education', label: 'Education' },
  ];

  private familyReads = 0;
  private familyReadMisses = { request: '', count: 0 };

  /** The key the involvement rows are read by (the account id, a CDP company's CDP id, or a family roll-up key), and the Company pick that narrows a roll-up. */
  private readonly request$: Observable<{ key: string; company: string }> = toObservable(
    computed(() => ({ key: this.overviewCompany.company().key, company: this.rollUp.company() ?? '' }))
  ).pipe(distinctUntilChanged((a, b) => a.key === b.key && a.company === b.company));

  private readonly coverageData = this.initializeCoverageData();
  private readonly maintainersData = this.initializeMaintainersData();
  private readonly contributorsData = this.initializeContributorsData();
  private readonly trainingStats = this.initializeTrainingStats();
  private readonly trainingMonthly = this.initializeTrainingMonthly();
  private readonly eventAttendanceMonthlyData = this.initializeEventAttendanceMonthlyData();

  public readonly accountName = computed<string>(() => this.overviewCompany.company().name || 'Company');

  public readonly heading = computed<string>(() => (this.isRollUp() ? 'Involvement' : `${this.accountName()}'s Involvement`));

  public readonly companyOptions: Signal<OrgDropdownOption[]> = computed(() => [
    { label: ORG_EVENTS_ALL_COMPANIES_LABEL, value: '' },
    ...(this.rollUp.organizations() ?? []).map((organization) => ({ label: organization.name, value: organization.accountId })),
  ]);

  public readonly subtitleText = computed<string>(() => this.initSubtitleText());

  private readonly activeContributorsCard = this.initializeActiveContributorsCard();
  private readonly maintainersCard = this.initializeMaintainersCard();
  private readonly eventAttendeesCard = this.initializeEventAttendeesCard();
  private readonly eventSpeakersCard = this.initializeEventSpeakersCard();
  private readonly peopleWithTrainingActivityCard = this.initializePeopleWithTrainingActivityCard();
  private readonly certifiedEmployeesCard = this.initializeCertifiedEmployeesCard();
  private readonly trainingEnrollmentsCard = this.initializeTrainingEnrollmentsCard();

  public readonly primaryMetrics = this.initializePrimaryMetrics();

  /** The address a card's panel links to, or null when it has none (no link for the card, the page hidden in the all employee view, or a roll-up's People page). */
  public readonly cardLinks: Signal<Record<string, ResolvedOrgOverviewCardLink | null>> = computed(() => this.initCardLinks());

  public constructor() {
    this.rollUp.reset();
    toObservable(this.rollUp.company)
      .pipe(takeUntilDestroyed())
      .subscribe((company) => this.companyForm.controls.company.setValue(company ?? '', { emitEvent: false }));
    this.companyForm.controls.company.valueChanges.pipe(takeUntilDestroyed()).subscribe((company) => this.navigateCompany(company));
  }

  public handleFilterChange(filter: string): void {
    this.selectedFilter.set(filter);
  }

  /**
   * A card opens a side panel with its number, what it counts and its monthly breakdown. The panel's footer links to the page and tab
   * behind the number (`ORG_OVERVIEW_CARD_LINKS`): the Company Lens address under the selection, with the Company pick a narrowed
   * roll-up carries. A CDP company's opens its own section (`/company/{CDP id}/{section}`). A card with no link here (its page hidden
   * in the all employee view, or a roll-up's People page) opens the panel without the footer link.
   */
  public openCard(testId: string): void {
    const card = this.primaryMetrics().find((metric) => metric.testId === testId);
    const config = ORG_OVERVIEW_CARD_LINKS[testId];
    // The panel holds a snapshot of the card, so a card still loading (or reloading for a new selection) opens nothing rather than stale figures.
    if (!card || !config || card.loading) return;
    const link = this.cardLinks()[testId] ?? null;
    const note = this.isCdpCompany() && link && !config.cdpReadsQuery ? ORG_OVERVIEW_CDP_PAGE_NOTE : (config.note ?? null);
    OrgOverviewCardDrawerComponent.open(this.drawer, { card, link, footerLabel: config.footerLabel, note });
  }

  private navigateCompany(company: string): void {
    if (company === (this.rollUp.company() ?? '')) return;
    const tree = this.router.parseUrl(this.router.url);
    const queryParams = { ...tree.queryParams };
    delete queryParams[ORG_OVERVIEW_COMPANY_QUERY_PARAM];
    if (company) queryParams[ORG_OVERVIEW_COMPANY_QUERY_PARAM] = company;
    tree.queryParams = queryParams;
    void this.router.navigateByUrl(tree, { replaceUrl: true });
  }

  /** One failed card read is not the family answer going missing: fall back to the caller's companies only once every family read has answered without them. */
  private noteFamilyReadMiss(request: string, rollUpKey: string): void {
    const count = this.familyReadMisses.request === request ? this.familyReadMisses.count + 1 : 1;
    this.familyReadMisses = { request, count };
    if (count >= this.familyReads) this.rollUp.markUnavailable(rollUpKey);
  }

  private initializeCoverageData(): Signal<OrgFoundationCoverageResponse> {
    return this.buildOrgDataSignal(
      (id, company) => this.analyticsService.getFoundationCoverage(id, company),
      (accountId) => ({ accountId, foundationCount: 0, foundations: [] }),
      this.coverageLoading
    );
  }

  private initializeMaintainersData(): Signal<OrgInvolvementMaintainersMonthlyResponse> {
    return this.buildOrgDataSignal(
      (id, company) => this.analyticsService.getMaintainersMonthly(id, company),
      (accountId) => ({ accountId, maintainerRoles: 0, monthlyData: [], monthlyLabels: [] }),
      this.maintainersLoading
    );
  }

  private initializeContributorsData(): Signal<OrgInvolvementContributorsMonthlyResponse> {
    return this.buildOrgDataSignal(
      (id, company) => this.analyticsService.getContributorsMonthly(id, company),
      (accountId) => ({ accountId, totalActiveContributors: 0, monthlyData: [], monthlyLabels: [] }),
      this.contributorsLoading
    );
  }

  /** The shared training stats for the Training page's default range, Past 2 years (Org Lens training route, keyed by org uid); null while loading or when the read fails. */
  private initializeTrainingStats(): Signal<OrgTrainingStats | null> {
    return toSignal(
      toObservable(computed(() => ({ uid: this.overviewCompany.company().lensKey, company: this.rollUp.company() ?? '' }))).pipe(
        distinctUntilChanged((a, b) => a.uid === b.uid && a.company === b.company),
        switchMap(({ uid, company }) => {
          if (!uid) {
            this.trainingStatsLoading.set(false);
            return of(null);
          }
          this.trainingStatsLoading.set(true);
          // Starts from null so the previous organization's stats never show while this one's load.
          return this.trainingService.getTrainingStats(uid, OVERVIEW_TRAINING_STATS_QUERY, company).pipe(
            catchError((error: unknown) => {
              console.error('Failed to load org training stats for the Overview training tile:', error);
              return of(null);
            }),
            startWith(null),
            finalize(() => this.trainingStatsLoading.set(false))
          );
        })
      ),
      { initialValue: null }
    );
  }

  /**
   * The 24-month trend behind the three Education charts, over the same pairs as the headline. Null while loading, when the
   * read fails, and for a CDP company (its training figures are one precomputed row with no monthly data): the cards then hide the chart.
   */
  private initializeTrainingMonthly(): Signal<OrgTrainingMonthly | null> {
    return toSignal(
      toObservable(computed(() => ({ uid: this.overviewCompany.company().lensKey, company: this.rollUp.company() ?? '', cdp: this.isCdpCompany() }))).pipe(
        distinctUntilChanged((a, b) => a.uid === b.uid && a.company === b.company && a.cdp === b.cdp),
        switchMap(({ uid, company, cdp }) => {
          if (!uid || cdp) {
            this.trainingMonthlyLoading.set(false);
            return of(null);
          }
          this.trainingMonthlyLoading.set(true);
          return this.trainingService.getTrainingMonthly(uid, OVERVIEW_TRAINING_STATS_QUERY, company).pipe(
            catchError((error: unknown) => {
              console.error('Failed to load the monthly training trend for the Overview Education charts:', error);
              return of(null);
            }),
            startWith(null),
            finalize(() => this.trainingMonthlyLoading.set(false))
          );
        })
      ),
      { initialValue: null }
    );
  }

  private initializeEventAttendanceMonthlyData(): Signal<OrgInvolvementEventAttendanceMonthlyResponse> {
    return this.buildOrgDataSignal(
      (id, company) => this.analyticsService.getEventAttendanceMonthly(id, company),
      (accountId) => ({
        accountId,
        accountName: '',
        totalAttended: 0,
        totalSpeakers: 0,
        attendeesMonthlyData: [],
        speakersMonthlyData: [],
        monthlyLabels: [],
      }),
      this.eventsLoading
    );
  }

  private initializeActiveContributorsCard(): Signal<DashboardMetricCard> {
    return computed(() => this.transformActiveContributors(this.contributorsData(), this.getMetricConfig('Active Contributors')));
  }

  private initializeMaintainersCard(): Signal<DashboardMetricCard> {
    return computed(() => this.transformMaintainers(this.maintainersData(), this.getMetricConfig(ORG_MAINTAINER_ROLES_LABEL)));
  }

  private initializeEventAttendeesCard(): Signal<DashboardMetricCard> {
    return computed(() => this.transformEventAttendees(this.eventAttendanceMonthlyData(), this.getMetricConfig('Event Attendees')));
  }

  private initializeEventSpeakersCard(): Signal<DashboardMetricCard> {
    return computed(() => this.transformEventSpeakers(this.eventAttendanceMonthlyData(), this.getMetricConfig('Event Speakers')));
  }

  private initializePeopleWithTrainingActivityCard(): Signal<DashboardMetricCard> {
    return computed(() =>
      this.transformPeopleWithTrainingActivity(
        this.trainingStats(),
        this.trainingMonthly(),
        this.getMetricConfig(ORG_TRAINING_STAT_DEFINITIONS.peopleWithTrainingActivity.label)
      )
    );
  }

  private initializeCertifiedEmployeesCard(): Signal<DashboardMetricCard> {
    return computed(() =>
      this.transformCertifiedEmployees(this.trainingStats(), this.trainingMonthly(), this.getMetricConfig(ORG_TRAINING_STAT_DEFINITIONS.certifiedPeople.label))
    );
  }

  private initializeTrainingEnrollmentsCard(): Signal<DashboardMetricCard> {
    return computed(() =>
      this.transformTrainingEnrollments(this.trainingStats(), this.trainingMonthly(), this.getMetricConfig(ORG_TRAINING_STAT_DEFINITIONS.coursesTaken.label))
    );
  }

  private initializePrimaryMetrics(): Signal<DashboardMetricCard[]> {
    return computed<DashboardMetricCard[]>(() => this.computePrimaryMetrics());
  }

  private initSubtitleText(): string {
    if (this.coverageLoading()) {
      return '';
    }
    const coverage = this.coverageData();
    // An unknown count (a CDP company's figure that could not be read) claims nothing.
    if (coverage.foundationCount === null) return '';
    return coverage.foundationCount > 0 ? `across ${coverage.foundationCount} LF foundations` : 'No engagement yet';
  }

  private computePrimaryMetrics(): DashboardMetricCard[] {
    const filter = this.selectedFilter();
    const allCards = [
      { card: this.activeContributorsCard(), category: 'contributors' },
      { card: this.maintainersCard(), category: 'contributors' },
      { card: this.eventAttendeesCard(), category: 'events' },
      { card: this.eventSpeakersCard(), category: 'events' },
      { card: this.peopleWithTrainingActivityCard(), category: 'education' },
      { card: this.certifiedEmployeesCard(), category: 'education' },
      { card: this.trainingEnrollmentsCard(), category: 'education' },
    ];

    if (filter === 'all') {
      return allCards.map((item) => item.card);
    }

    return allCards.filter((item) => item.category === filter).map((item) => item.card);
  }

  private initCardLinks(): Record<string, ResolvedOrgOverviewCardLink | null> {
    const company = this.overviewCompany.company();
    const hiddenPages = this.viewMode.hiddenPages();
    const isRollUp = this.isRollUp();
    const picked = this.rollUp.company();
    const links: Record<string, ResolvedOrgOverviewCardLink | null> = {};
    for (const [testId, link] of Object.entries(ORG_OVERVIEW_CARD_LINKS)) {
      if (hiddenPages.includes(link.page)) {
        links[testId] = null;
      } else if (company.kind === 'cdp') {
        links[testId] = company.key
          ? { commands: [`/${CDP_COMPANY_ROUTE_PREFIX}`, company.key, link.page], queryParams: link.cdpReadsQuery ? { ...link.query } : {} }
          : null;
      } else if (isRollUp && link.page === 'people') {
        // A family roll-up's People page is one list with no tabs, so a contributors link would not land on the number it was clicked for.
        links[testId] = null;
      } else {
        links[testId] = {
          commands: this.orgLensNavigation.orgLensLink(link.page),
          queryParams: picked ? { ...link.query, [ORG_OVERVIEW_COMPANY_QUERY_PARAM]: picked } : { ...link.query },
        };
      }
    }
    return links;
  }

  /** Skip HTTP on empty accountId, echo accountId in the empty envelope, and rely on the service's catchError. */
  private buildOrgDataSignal<T extends { accountId: string } & OrgOverviewRollUpFields>(
    loader: (accountId: string, company: string) => Observable<T>,
    emptyValue: (accountId: string) => T,
    loading: WritableSignal<boolean>
  ): Signal<T> {
    this.familyReads += 1;
    return toSignal(
      this.request$.pipe(
        switchMap(({ key: accountId, company }) => {
          if (!accountId) {
            loading.set(false);
            return of(emptyValue(accountId));
          }
          loading.set(true);
          return loader(accountId, company).pipe(
            tap((response) => {
              loading.set(false);
              if (response.organizations) {
                this.rollUp.setOrganizations(response.accountId, response.organizations, response.rollUp ?? null);
              } else if (this.isRollUp()) {
                this.noteFamilyReadMiss(`${accountId}|${company}`, response.accountId);
              }
            })
          );
        })
      ),
      { initialValue: emptyValue('') }
    );
  }

  private transformActiveContributors(data: OrgInvolvementContributorsMonthlyResponse, metric: DashboardMetricCard): DashboardMetricCard {
    return {
      ...metric,
      loading: this.contributorsLoading(),
      value: OrgOverviewInvolvementComponent.countOrDash(data.totalActiveContributors),
      // Everyone credited to the org at the time of the work, with or without an employment record.
      subtitle: `${ORG_LENS_DEFAULT_VIEW_PHRASE}, credited to ${this.isRollUp() ? 'each company' : this.accountName()} at the time of their work`,
      tooltipText: ORG_OVERVIEW_ACTIVE_CONTRIBUTORS_DEFINITION,
      chartOptions: this.createBarChartOptions('Active contributors'),
      chartCaption: OrgOverviewInvolvementComponent.monthlyWindowCaption(data.monthlyLabels),
      chartData:
        data.monthlyData.length > 0
          ? {
              labels: data.monthlyLabels,
              datasets: [
                {
                  data: data.monthlyData,
                  borderColor: lfxColors.blue[500],
                  backgroundColor: hexToRgba(lfxColors.blue[500], 0.5),
                  borderWidth: 0,
                  borderRadius: 4,
                },
              ],
            }
          : metric.chartData,
    };
  }

  private transformMaintainers(data: OrgInvolvementMaintainersMonthlyResponse, metric: DashboardMetricCard): DashboardMetricCard {
    return {
      ...metric,
      loading: this.maintainersLoading(),
      // `null` means the roles are unavailable (roles table missing or the read failed): a dash, never zero.
      value: OrgOverviewInvolvementComponent.countOrDash(data.maintainerRoles),
      subtitle: ORG_LENS_DEFAULT_VIEW_PHRASE,
      tooltipText: ORG_OVERVIEW_MAINTAINER_ROLES_DEFINITION,
      chartOptions: this.createBarChartOptions(ORG_MAINTAINER_ROLES_LABEL),
      chartCaption: OrgOverviewInvolvementComponent.monthlyWindowCaption(data.monthlyLabels),
      chartData:
        data.monthlyData.length > 0
          ? {
              labels: data.monthlyLabels,
              datasets: [
                {
                  data: data.monthlyData,
                  borderColor: lfxColors.blue[500],
                  backgroundColor: hexToRgba(lfxColors.blue[500], 0.5),
                  borderWidth: 0,
                  borderRadius: 4,
                },
              ],
            }
          : metric.chartData,
    };
  }

  private transformEventAttendees(data: OrgInvolvementEventAttendanceMonthlyResponse, metric: DashboardMetricCard): DashboardMetricCard {
    return {
      ...metric,
      loading: this.eventsLoading(),
      value: OrgOverviewInvolvementComponent.countOrDash(data.totalAttended),
      subtitle: ORG_OVERVIEW_EVENT_ATTENDEES_SUBTITLE,
      chartCaption: OrgOverviewInvolvementComponent.eventsWindowCaption(data.monthlyLabels),
      tooltipText: OrgOverviewInvolvementComponent.eventsTooltip(ORG_EVENTS_PARTICIPATION_CAPTION_PHRASE[DEFAULT_ORG_EVENTS_PARTICIPATION]),
      chartOptions: this.createLineChartOptions('Event attendees'),
      chartData:
        data.attendeesMonthlyData.length > 0
          ? {
              labels: data.monthlyLabels,
              datasets: [
                {
                  data: data.attendeesMonthlyData,
                  borderColor: lfxColors.emerald[500],
                  backgroundColor: hexToRgba(lfxColors.emerald[500], 0.1),
                  fill: true,
                  tension: 0,
                  borderWidth: 2,
                  pointRadius: 0,
                },
              ],
            }
          : metric.chartData,
    };
  }

  private transformEventSpeakers(data: OrgInvolvementEventAttendanceMonthlyResponse, metric: DashboardMetricCard): DashboardMetricCard {
    return {
      ...metric,
      loading: this.eventsLoading(),
      value: OrgOverviewInvolvementComponent.countOrDash(data.totalSpeakers),
      subtitle: ORG_OVERVIEW_EVENT_SPEAKERS_SUBTITLE,
      chartCaption: OrgOverviewInvolvementComponent.eventsWindowCaption(data.monthlyLabels),
      tooltipText: OrgOverviewInvolvementComponent.eventsTooltip(ORG_EVENTS_SPEAKERS_CAPTION_PHRASE),
      chartOptions: this.createLineChartOptions('Event speakers'),
      chartData:
        data.speakersMonthlyData.length > 0
          ? {
              labels: data.monthlyLabels,
              datasets: [
                {
                  data: data.speakersMonthlyData,
                  borderColor: lfxColors.amber[500],
                  backgroundColor: hexToRgba(lfxColors.amber[500], 0.1),
                  fill: true,
                  tension: 0,
                  borderWidth: 2,
                  pointRadius: 0,
                },
              ],
            }
          : metric.chartData,
    };
  }

  /** Headline: people on the people list with training activity for the Training page's default range (unit, window and as-of in the subtitle), over a monthly line of distinct people. */
  private transformPeopleWithTrainingActivity(
    stats: OrgTrainingStats | null,
    monthly: OrgTrainingMonthly | null,
    metric: DashboardMetricCard
  ): DashboardMetricCard {
    // A failed or pending stats read shows a dash, never a zero that reads as "nobody trained", and no as-of date.
    const people = buildOrgTrainingStatTiles(stats, OVERVIEW_TRAINING_STATS_QUERY.range).find((tile) => tile.key === 'peopleWithTrainingActivity')!;
    return {
      ...metric,
      loading: this.trainingStatsLoading(),
      value: people.display,
      subtitle: people.caption,
      tooltipText: this.withMonthlyNote(this.isCdpCompany() ? CDP_OVERVIEW_TRAINING_TOOLTIPS.peopleWithTrainingActivity : people.tooltip, stats, monthly),
      ...this.trainingChart(stats, monthly, monthly?.peopleMonthly, 'line', lfxColors.violet[500], 'People with training activity', 'people'),
    };
  }

  /**
   * Headline: certified people for the Training page's default range, subtitle the certifications (person-course
   * pairs) with the window and as-of date, over a monthly bar chart of distinct certified people.
   */
  private transformCertifiedEmployees(stats: OrgTrainingStats | null, monthly: OrgTrainingMonthly | null, metric: DashboardMetricCard): DashboardMetricCard {
    const tiles = buildOrgTrainingStatTiles(stats, OVERVIEW_TRAINING_STATS_QUERY.range);
    const people = tiles.find((tile) => tile.key === 'certifiedPeople')!;
    const certifications = tiles.find((tile) => tile.key === 'certifications')!;
    return {
      ...metric,
      loading: this.trainingStatsLoading(),
      value: people.display,
      // A failed or pending stats read shows a dash, never a zero that reads as "nobody certified", and no as-of date.
      subtitle: stats === null ? people.caption : this.certifiedEmployeesSubtitle(certifications.display, stats),
      tooltipText: this.withMonthlyNote(
        this.isCdpCompany() ? CDP_OVERVIEW_TRAINING_TOOLTIPS.certifiedPeople : `${people.tooltip} ${certifications.tooltip}`,
        stats,
        monthly
      ),
      ...this.trainingChart(stats, monthly, monthly?.certifiedPeopleMonthly, 'bar', lfxColors.teal[500], 'Certified people', 'people'),
    };
  }

  /** `N certifications · Past 2 years · as of <date>`: the certifications count, then the window and as-of parts of the people caption. */
  private certifiedEmployeesSubtitle(certifications: string, stats: OrgTrainingStats): string {
    const caption = orgTrainingStatCaptionParts(ORG_TRAINING_STAT_DEFINITIONS.certifiedPeople, OVERVIEW_TRAINING_STATS_QUERY.range, stats.asOf);
    return [`${certifications} certifications`, caption.window, caption.asOf].filter((part): part is string => !!part).join(' · ');
  }

  /** Headline: courses taken for the Training page's default range (unit, window and as-of in the subtitle), over a monthly line of distinct person-course pairs. */
  private transformTrainingEnrollments(stats: OrgTrainingStats | null, monthly: OrgTrainingMonthly | null, metric: DashboardMetricCard): DashboardMetricCard {
    // A failed or pending stats read shows a dash, never a zero that reads as "nobody trained", and no as-of date.
    const coursesTaken = buildOrgTrainingStatTiles(stats, OVERVIEW_TRAINING_STATS_QUERY.range).find((tile) => tile.key === 'coursesTaken')!;
    return {
      ...metric,
      loading: this.trainingStatsLoading(),
      value: coursesTaken.display,
      subtitle: coursesTaken.caption,
      tooltipText: this.withMonthlyNote(this.isCdpCompany() ? CDP_OVERVIEW_TRAINING_TOOLTIPS.coursesTaken : coursesTaken.tooltip, stats, monthly),
      ...this.trainingChart(stats, monthly, monthly?.coursesMonthly, 'line', lfxColors.orange[500], 'Courses taken', 'person-course pairs'),
    };
  }

  /**
   * The chart of an Education card. A failed read (headline or trend), and a CDP company with no monthly data, hide it: the headline
   * keeps its dash or number and no flat zero line stands in for data that was never read. While either read is pending the card is loading.
   */
  private trainingChart(
    stats: OrgTrainingStats | null,
    monthly: OrgTrainingMonthly | null,
    series: number[] | undefined,
    type: 'line' | 'bar',
    color: string,
    label: string,
    unit: 'people' | 'person-course pairs'
  ): Pick<DashboardMetricCard, 'hideChart' | 'chartData' | 'chartOptions' | 'chartCaption' | 'loading'> {
    const pending = this.trainingStatsLoading() || this.trainingMonthlyLoading();
    if (!monthly || !series || stats === null) {
      return { hideChart: !pending, loading: pending, chartData: undefined };
    }
    return {
      hideChart: false,
      loading: pending,
      chartCaption: OrgOverviewInvolvementComponent.eventsWindowCaption(monthly.monthlyLabels, unit),
      chartOptions: type === 'bar' ? this.createBarChartOptions(label) : this.createLineChartOptions(label),
      chartData: {
        labels: monthly.monthlyLabels,
        datasets: [
          type === 'bar'
            ? { data: series, borderColor: color, backgroundColor: hexToRgba(color, 0.5), borderWidth: 0, borderRadius: 4 }
            : { data: series, borderColor: color, backgroundColor: hexToRgba(color, 0.1), fill: true, tension: 0, borderWidth: 2, pointRadius: 0 },
        ],
      },
    };
  }

  /** Once a chart shows (both reads succeeded), the tooltip says its points are distinct per month, so they do not add up to the headline. */
  private withMonthlyNote(tooltip: string, stats: OrgTrainingStats | null, monthly: OrgTrainingMonthly | null): string {
    return stats !== null && monthly ? `${tooltip} ${ORG_OVERVIEW_TRAINING_MONTHLY_NOTE}` : tooltip;
  }

  /** A CDP company has no people list, so its training tiles say who they count instead. */
  private isCdpCompany(): boolean {
    return this.overviewCompany.company().kind === 'cdp';
  }

  /** Title-keyed lookup into ORG_INVOLVEMENT_METRICS; throws on missing card so renames surface as a clear error. */
  private getMetricConfig(title: string): DashboardMetricCard {
    const config = ORG_INVOLVEMENT_METRICS.find((m) => m.title === title);
    if (!config) {
      throw new Error(`ORG_INVOLVEMENT_METRICS is missing card titled '${title}'`);
    }
    return config;
  }

  /** A headline count, or the dash for one that could not be read (never a 0 that was not measured). */
  private static countOrDash(value: number | null): string {
    return value === null ? '—' : value.toString();
  }

  /** Overview Events tooltip: what is counted, by whom (the pinned Employee match default), and the distinct-people rule. */
  private static eventsTooltip(countPhrase: string): string {
    return `${countPhrase} ${ORG_EVENTS_EMPLOYEE_MATCH_CAPTION_PHRASE} ${ORG_OVERVIEW_EVENTS_DISTINCT_PEOPLE_NOTE}`;
  }

  /** Chart caption: the points are distinct people (or the stated unit) per month. */
  private static eventsWindowCaption(labels: string[], unit = 'people'): string | undefined {
    if (labels.length === 0) {
      return undefined;
    }
    return `Distinct ${unit} per month, ${labels[0]} – ${labels[labels.length - 1]} to date`;
  }

  /**
   * The window a monthly trend covers, stated under its chart: "Per month, Nov 2025 – Oct 2026 to date, LF and non-LF projects".
   * The BFF sends the 12 calendar months ending with this one, which is counted to date.
   */
  private static monthlyWindowCaption(labels: string[]): string | undefined {
    if (labels.length === 0) {
      return undefined;
    }
    return `Per month, ${labels[0]} – ${labels[labels.length - 1]} to date, ${ORG_DEFAULT_PROJECT_SCOPE_LABEL}`;
  }

  private createBarChartOptions(label: string): ChartOptions<ChartType> {
    return {
      ...BASE_BAR_CHART_OPTIONS,
      plugins: {
        ...BASE_BAR_CHART_OPTIONS.plugins,
        tooltip: {
          ...(BASE_BAR_CHART_OPTIONS.plugins?.tooltip ?? {}),
          callbacks: {
            title: (context) => context[0]?.label ?? '',
            label: (context) => `${label}: ${context.parsed.y ?? 0}`,
          },
        },
      },
    };
  }

  private createLineChartOptions(label: string): ChartOptions<ChartType> {
    return {
      ...BASE_LINE_CHART_OPTIONS,
      plugins: {
        ...BASE_LINE_CHART_OPTIONS.plugins,
        tooltip: {
          ...(BASE_LINE_CHART_OPTIONS.plugins?.tooltip ?? {}),
          callbacks: {
            title: (context) => context[0]?.label ?? '',
            label: (context) => `${label}: ${context.parsed.y ?? 0}`,
          },
        },
      },
    };
  }
}
