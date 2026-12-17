// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  ORG_DEFAULT_PROJECT_SCOPE_LABEL,
  ORG_EVENTS_EMPLOYEE_MATCH_CAPTION_PHRASE,
  ORG_EVENTS_PARTICIPATION_CAPTION_PHRASE,
  ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE,
  ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE,
  ORG_EVENTS_SPEAKERS_CAPTION_PHRASE,
  ORG_LENS_DEFAULT_VIEW_PHRASE,
  ORG_OVERVIEW_ACTIVE_CONTRIBUTORS_DEFINITION,
  ORG_OVERVIEW_ATTENDEES_PAGE_NOTE,
  ORG_OVERVIEW_CDP_PAGE_NOTE,
  ORG_OVERVIEW_EVENTS_PAGE_NOTE,
  ORG_OVERVIEW_EVENT_ATTENDEES_SUBTITLE,
  ORG_OVERVIEW_EVENTS_DISTINCT_PEOPLE_NOTE,
  ORG_OVERVIEW_MAINTAINER_ROLES_DEFINITION,
  ORG_TRAINING_STAT_DEFINITIONS,
} from '@lfx-one/shared/constants';
import type { Account, DashboardMetricCard, OrgTrainingMonthly, OrgTrainingStats } from '@lfx-one/shared/interfaces';
import { buildOrgTrainingStatTiles } from '@lfx-one/shared/utils';
import { MetricCardComponent } from '@components/metric-card/metric-card.component';
import { SelectComponent } from '@components/select/select.component';
import { AccountContextService } from '@services/account-context.service';
import { OrgInvolvementAnalyticsService } from '@services/org-involvement-analytics.service';
import { OrgLensTrainingService } from '@shared/services/org-lens-training.service';
import { OrgLensViewModeService } from '@shared/services/org-lens-view-mode.service';
import { OrgOverviewCompanyService } from '@shared/services/org-overview-company.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgOverviewCardDrawerComponent } from './org-overview-card-drawer/org-overview-card-drawer.component';
import { OrgOverviewInvolvementComponent } from './org-overview-involvement.component';

/** The pages the all employee view hides (`OrgLensViewModeService.hiddenPages`); empty is the full view. */
const hiddenPages = signal<readonly string[]>([]);

beforeEach(() => hiddenPages.set([]));

const ACCOUNT_ID = 'acc-1';
const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

const TRAINING_STATS: OrgTrainingStats = {
  range: '730d',
  asOf: '2030-03-05T09:48:21.094Z',
  rosterMembers: 1250,
  rosterMembersAsOf: '2030-03-04T23:00:00.000Z',
  peopleWithTrainingActivity: 1830,
  learnersOutsidePeopleList: 12,
  coursesTaken: 400,
  certifications: 190,
  certifiedPeople: 140,
  trainingsCompleted: 60,
  completionRatePct: 63,
  coursesInProgress: 150,
  peopleInTraining: 25,
};

const TRAINING_MONTHLY: OrgTrainingMonthly = {
  monthlyLabels: ['Jan 2030', 'Feb 2030', 'Mar 2030'],
  peopleMonthly: [30, 0, 45],
  certifiedPeopleMonthly: [5, 0, 9],
  coursesMonthly: [60, 0, 80],
};

async function buildMetrics(
  maintainers: object = { accountId: ACCOUNT_ID, maintainerRoles: 20, monthlyData: [12, 15], monthlyLabels: ['Jan 2030', 'Feb 2030'] },
  trainingStats: Observable<OrgTrainingStats> = of(TRAINING_STATS),
  cdpCompany = false,
  trainingMonthly: Observable<OrgTrainingMonthly> = of(TRAINING_MONTHLY)
): Promise<DashboardMetricCard[]> {
  const selectedAccount = signal<Account>({ accountId: ACCOUNT_ID, accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1', slug: 'acme' });
  const analytics = {
    getFoundationCoverage: () => of({ accountId: ACCOUNT_ID, foundationCount: 1, foundations: [] }),
    getContributorsMonthly: () => of({ accountId: ACCOUNT_ID, totalActiveContributors: 100, monthlyData: [10], monthlyLabels: ['Jan 2030'] }),
    getMaintainersMonthly: () => of(maintainers),
    getEventAttendanceMonthly: () =>
      of({
        accountId: ACCOUNT_ID,
        accountName: 'Acme Motors',
        totalAttended: 200,
        totalSpeakers: 40,
        attendeesMonthlyData: [50],
        speakersMonthlyData: [10],
        monthlyLabels: ['Jan 2030'],
      }),
  };

  TestBed.configureTestingModule({
    imports: [OrgOverviewInvolvementComponent],
    providers: [
      { provide: AccountContextService, useValue: { selectedAccount, selectedUrlSegment: signal('acme'), isRollUp: signal(false) } },
      { provide: OrgInvolvementAnalyticsService, useValue: analytics },
      { provide: OrgLensViewModeService, useValue: { hiddenPages } },
      { provide: OrgLensTrainingService, useValue: { getTrainingStats: () => trainingStats, getTrainingMonthly: () => trainingMonthly } },
      ...(cdpCompany
        ? [
            {
              provide: OrgOverviewCompanyService,
              useValue: {
                company: signal({ kind: 'cdp', key: CDP_ID, lensKey: CDP_ID, name: 'Acme Motors', membershipTier: null }),
                isCdp: signal(true),
              },
            },
          ]
        : []),
    ],
  });
  // The cards' state lives in `primaryMetrics`; the template only renders it (and needs a canvas for charts).
  TestBed.overrideComponent(OrgOverviewInvolvementComponent, { set: { template: '', imports: [] } });

  const fixture = TestBed.createComponent(OrgOverviewInvolvementComponent);
  // `toObservable(selectedAccount)` emits on the first change-detection pass, which starts the loads.
  await fixture.whenStable();
  return fixture.componentInstance.primaryMetrics();
}

function certifiedCard(metrics: DashboardMetricCard[]): DashboardMetricCard {
  const card = metrics.find((metric) => metric.title === ORG_TRAINING_STAT_DEFINITIONS.certifiedPeople.label);
  if (!card) {
    throw new Error('Certified card missing');
  }
  return card;
}

function peopleCard(metrics: DashboardMetricCard[]): DashboardMetricCard {
  const card = metrics.find((metric) => metric.testId === 'org-overview-involvement-card-people-with-training-activity');
  if (!card) {
    throw new Error('People with training activity card missing');
  }
  return card;
}

function trainingCard(metrics: DashboardMetricCard[]): DashboardMetricCard {
  const card = metrics.find((metric) => metric.title === ORG_TRAINING_STAT_DEFINITIONS.coursesTaken.label);
  if (!card) {
    throw new Error('Training card missing');
  }
  return card;
}

describe('OrgOverviewInvolvementComponent training tile', () => {
  // lfx-self-serve#4290: both Education tiles show the Training page's numbers for its default state (Past 2 years, no filters).
  it('headlines courses taken for Past 2 years, as the shared stat tile does, with unit, window and the as-of date, instead of the year-to-date enrollment total', async () => {
    const metrics = await buildMetrics();
    const card = trainingCard(metrics);

    expect(card.value).toBe('400');
    expect(card.subtitle).toBe('Person-course pairs · Past 2 years · as of Mar 5, 2030');
    expect(card.tooltipText).toContain('Mar 5, 2030');
    expect(card.tooltipText).toContain('Past 2 years');
    expect(card.title).not.toMatch(/this year/i);
  });

  it('headlines certified people for Past 2 years with the certifications (person-course pairs) in the subtitle, instead of the monthly table totals', async () => {
    const metrics = await buildMetrics();
    const card = certifiedCard(metrics);

    expect(card.value).toBe('140');
    expect(card.subtitle).toBe('190 certifications · Past 2 years · as of Mar 5, 2030');
    expect(card.tooltipText).toContain('Past 2 years');
    expect(card.tooltipText).toContain('Mar 5, 2030');
    expect(card.value).not.toContain('employees');
  });

  it('headlines the people on the people list with training activity for Past 2 years, equal to the Training page tile, first of the three Education cards', async () => {
    const metrics = await buildMetrics();
    const card = peopleCard(metrics);
    const pageTile = buildOrgTrainingStatTiles(TRAINING_STATS, '730d').find((tile) => tile.key === 'peopleWithTrainingActivity')!;

    expect(card.title).toBe('People with training activity');
    expect(card.value).toBe('1,830');
    expect(card.value).toBe(pageTile.display);
    expect(card.subtitle).toBe('People · Past 2 years · as of Mar 5, 2030');
    expect(card.subtitle).toBe(pageTile.caption);
    expect(card.tooltipText).toContain(pageTile.tooltip);
    expect(card.tooltipText).toContain('do not add up to the headline');
    expect(card.tooltipText).toContain('people list');
    // The learners outside the people list are not part of the headline.
    expect(card.value).not.toBe((TRAINING_STATS.peopleWithTrainingActivity + (TRAINING_STATS.learnersOutsidePeopleList ?? 0)).toLocaleString('en-US'));
    expect(metrics.filter((metric) => metric.category === 'education').map((metric) => metric.testId)).toEqual([
      'org-overview-involvement-card-people-with-training-activity',
      'org-overview-involvement-card-certified-employees',
      'org-overview-involvement-card-training-enrollments',
    ]);
  });

  it('charts the three Education cards from the monthly read: violet line, teal bars and an orange line, with the distinct-per-month caption', async () => {
    const metrics = await buildMetrics();

    const people = peopleCard(metrics);
    const certified = certifiedCard(metrics);
    const courses = trainingCard(metrics);
    for (const card of [people, certified, courses]) {
      expect(card.hideChart).toBe(false);
      expect(card.chartCaption).toBe(`Distinct ${card === courses ? 'person-course pairs' : 'people'} per month, Jan 2030 – Mar 2030 to date`);
      expect(card.chartData?.labels).toEqual(TRAINING_MONTHLY.monthlyLabels);
      expect(card.tooltipText).toContain('do not add up to the headline');
    }
    expect(people.chartType).toBe('line');
    expect(people.chartData?.datasets[0].data).toEqual([30, 0, 45]);
    expect(certified.chartType).toBe('bar');
    expect(certified.chartData?.datasets[0].data).toEqual([5, 0, 9]);
    expect(courses.chartData?.datasets[0].data).toEqual([60, 0, 80]);
    const hues = [people, certified, courses].map((card) => card.chartData?.datasets[0].borderColor);
    expect(new Set(hues).size).toBe(3);
    // Every one of the seven cards now shows a chart.
    expect(metrics.filter((metric) => metric.hideChart)).toHaveLength(0);
  });

  it('keeps the headline and hides the chart when the monthly read fails, never a flat zero line', async () => {
    const metrics = await buildMetrics(
      undefined,
      of(TRAINING_STATS),
      false,
      throwError(() => new Error('boom'))
    );

    for (const card of [peopleCard(metrics), trainingCard(metrics), certifiedCard(metrics)]) {
      expect(card.hideChart).toBe(true);
      expect(card.chartData).toBeUndefined();
      expect(card.chartCaption).toBeUndefined();
      expect(card.tooltipText).not.toContain('do not add up');
    }
    expect(peopleCard(metrics).value).toBe('1,830');
  });

  it('hides the chart and shows the dash when the stats read fails, even if the monthly read answered', async () => {
    const metrics = await buildMetrics(
      undefined,
      throwError(() => new Error('boom'))
    );

    for (const card of [peopleCard(metrics), trainingCard(metrics), certifiedCard(metrics)]) {
      expect(card.value).toBe('—');
      expect(card.hideChart).toBe(true);
      expect(card.tooltipText).not.toContain('do not add up');
    }
  });

  it('shows no chart for a CDP company, whose training figures carry no monthly data', async () => {
    const metrics = await buildMetrics(undefined, of(TRAINING_STATS), true);

    for (const card of [peopleCard(metrics), trainingCard(metrics), certifiedCard(metrics)]) {
      expect(card.hideChart).toBe(true);
      expect(card.chartData).toBeUndefined();
    }
  });

  it('opens the card panel, linking to Training with no query, when an Education tile is clicked', async () => {
    const open = vi.spyOn(OrgOverviewCardDrawerComponent, 'open').mockReturnValue(undefined as never);
    const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
    await buildMetrics();
    const fixture = TestBed.createComponent(OrgOverviewInvolvementComponent);
    await fixture.whenStable();
    fixture.componentInstance.openCard('org-overview-involvement-card-people-with-training-activity');

    expect(open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        card: expect.objectContaining({ testId: 'org-overview-involvement-card-people-with-training-activity' }),
        link: { commands: ['/company', 'acme', 'training'], queryParams: {} },
        footerLabel: 'View training',
      })
    );
    expect(navigate).not.toHaveBeenCalled();
    open.mockRestore();
    navigate.mockRestore();
  });

  it('shows a dash, not zero, when the training stats cannot load', async () => {
    const metrics = await buildMetrics(
      undefined,
      throwError(() => new Error('boom'))
    );

    expect(trainingCard(metrics).value).toBe('—');
    expect(trainingCard(metrics).loading).toBe(false);
    // As on the strip: no number, so no as-of date in the subtitle or the tooltip.
    expect(trainingCard(metrics).subtitle).toBe('Person-course pairs · Past 2 years');
    expect(certifiedCard(metrics).value).toBe('—');
    expect(trainingCard(metrics).tooltipText).not.toMatch(/as of|as-of/i);
    expect(peopleCard(metrics).value).toBe('—');
    expect(peopleCard(metrics).loading).toBe(false);
    expect(peopleCard(metrics).subtitle).toBe('People · Past 2 years');
    expect(peopleCard(metrics).tooltipText).not.toMatch(/as of|as-of/i);
  });

  it('shows dashes, and does not throw, for a legacy-shaped stats payload that lacks the newer fields (rolling deployment)', async () => {
    const legacy = { range: '730d', peopleWithTrainingActivity: 1830 } as unknown as OrgTrainingStats;
    const metrics = await buildMetrics(undefined, of(legacy));

    expect(trainingCard(metrics).value).toBe('—');
    expect(certifiedCard(metrics).value).toBe('—');
    expect(trainingCard(metrics).loading).toBe(false);
    // The legacy payload does carry the people number: it is shown, as on the Training page strip.
    expect(peopleCard(metrics).value).toBe('1,830');
    expect(peopleCard(metrics).loading).toBe(false);
  });

  it("never shows the previous organization's number while the next organization's stats load", async () => {
    const selectedAccount = signal<Account>({ accountId: ACCOUNT_ID, accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1', slug: 'acme' });
    const pending = new Subject<OrgTrainingStats>();
    const getTrainingStats = vi.fn((uid: string) => (uid === 'org-uid-1' ? of(TRAINING_STATS) : pending));
    TestBed.configureTestingModule({
      imports: [OrgOverviewInvolvementComponent],
      providers: [
        { provide: AccountContextService, useValue: { selectedAccount, selectedUrlSegment: signal('acme'), isRollUp: signal(false) } },
        {
          provide: OrgInvolvementAnalyticsService,
          useValue: {
            getFoundationCoverage: () => of({ accountId: ACCOUNT_ID, foundationCount: 0, foundations: [] }),
            getContributorsMonthly: () => of({ accountId: ACCOUNT_ID, totalActiveContributors: 0, monthlyData: [], monthlyLabels: [] }),
            getMaintainersMonthly: () => of({ accountId: ACCOUNT_ID, maintainerRoles: 0, monthlyData: [], monthlyLabels: [] }),
            getEventAttendanceMonthly: () =>
              of({
                accountId: ACCOUNT_ID,
                accountName: '',
                totalAttended: 0,
                totalSpeakers: 0,
                attendeesMonthlyData: [],
                speakersMonthlyData: [],
                monthlyLabels: [],
              }),
          },
        },
        { provide: OrgLensViewModeService, useValue: { hiddenPages } },
        { provide: OrgLensTrainingService, useValue: { getTrainingStats, getTrainingMonthly: () => of(TRAINING_MONTHLY) } },
      ],
    });
    TestBed.overrideComponent(OrgOverviewInvolvementComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(OrgOverviewInvolvementComponent);
    await fixture.whenStable();
    expect(trainingCard(fixture.componentInstance.primaryMetrics()).value).toBe('400');

    selectedAccount.set({ accountId: 'acc-2', accountName: 'Other Org', membershipTier: '', uid: 'org-uid-2', slug: 'other' });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(getTrainingStats).toHaveBeenCalledWith('org-uid-1', { range: '730d', foundation: null, project: null, course: null, level: null, format: null }, '');
    expect(getTrainingStats).toHaveBeenLastCalledWith(
      'org-uid-2',
      { range: '730d', foundation: null, project: null, course: null, level: null, format: null },
      ''
    );
    const card = trainingCard(fixture.componentInstance.primaryMetrics());
    expect(card.value).toBe('—');
    expect(card.subtitle).not.toContain('Mar 5, 2030');

    pending.next({ ...TRAINING_STATS, coursesTaken: 7 });
    pending.complete();
    await fixture.whenStable();

    expect(trainingCard(fixture.componentInstance.primaryMetrics()).value).toBe('7');
  });

  it('marks the loading state on the people card too, and clears it once the read settles', async () => {
    const selectedAccount = signal<Account>({ accountId: ACCOUNT_ID, accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1', slug: 'acme' });
    const pending = new Subject<OrgTrainingStats>();
    TestBed.configureTestingModule({
      imports: [OrgOverviewInvolvementComponent],
      providers: [
        { provide: AccountContextService, useValue: { selectedAccount, selectedUrlSegment: signal('acme'), isRollUp: signal(false) } },
        {
          provide: OrgInvolvementAnalyticsService,
          useValue: {
            getFoundationCoverage: () => of({ accountId: ACCOUNT_ID, foundationCount: 0, foundations: [] }),
            getContributorsMonthly: () => of({ accountId: ACCOUNT_ID, totalActiveContributors: 0, monthlyData: [], monthlyLabels: [] }),
            getMaintainersMonthly: () => of({ accountId: ACCOUNT_ID, maintainerRoles: 0, monthlyData: [], monthlyLabels: [] }),
            getEventAttendanceMonthly: () =>
              of({
                accountId: ACCOUNT_ID,
                accountName: '',
                totalAttended: 0,
                totalSpeakers: 0,
                attendeesMonthlyData: [],
                speakersMonthlyData: [],
                monthlyLabels: [],
              }),
          },
        },
        { provide: OrgLensViewModeService, useValue: { hiddenPages } },
        { provide: OrgLensTrainingService, useValue: { getTrainingStats: () => pending, getTrainingMonthly: () => of(TRAINING_MONTHLY) } },
      ],
    });
    TestBed.overrideComponent(OrgOverviewInvolvementComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(OrgOverviewInvolvementComponent);
    await fixture.whenStable();

    expect(peopleCard(fixture.componentInstance.primaryMetrics())).toMatchObject({ loading: true, value: '—' });
    const open = vi.spyOn(OrgOverviewCardDrawerComponent, 'open').mockReturnValue(undefined as never);
    fixture.componentInstance.openCard('org-overview-involvement-card-people-with-training-activity');
    expect(open).not.toHaveBeenCalled();

    pending.next(TRAINING_STATS);
    pending.complete();
    await fixture.whenStable();

    expect(peopleCard(fixture.componentInstance.primaryMetrics())).toMatchObject({ loading: false, value: '1,830' });
    fixture.componentInstance.openCard('org-overview-involvement-card-people-with-training-activity');
    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });
});

// The real template, without the chart cards jsdom cannot draw: each Education card is clickable and opens Training & Certification
// with no query. The card's own Enter/Space entry point is covered by the metric-card spec.
describe('OrgOverviewInvolvementComponent Education tooltips of a CDP company', () => {
  // A CDP company has no people list: its tiles count people credited by work email domain, so no tooltip may define them by a list.
  it('describes all three Education tiles by the work email domain, never by the people list the account definitions name', async () => {
    const metrics = await buildMetrics(undefined, of(TRAINING_STATS), true);

    for (const card of [peopleCard(metrics), certifiedCard(metrics), trainingCard(metrics)]) {
      expect(card.tooltipText).toContain('work email domain');
      expect(card.tooltipText).not.toMatch(/on (this|the) company's people list|for people on/i);
    }
  });

  it("opens a CDP company's own sections, passing the query only to People, the one section that reads it", async () => {
    await buildMetrics(undefined, of(TRAINING_STATS), true);
    const links = TestBed.createComponent(OrgOverviewInvolvementComponent).componentInstance.cardLinks();

    expect(links['org-overview-involvement-card-maintainers']).toEqual({
      commands: ['/company', CDP_ID, 'people'],
      queryParams: { tab: 'contributors', maintainers: 'only' },
    });
    expect(links['org-overview-involvement-card-event-speakers']).toEqual({ commands: ['/company', CDP_ID, 'events'], queryParams: {} });
    expect(links['org-overview-involvement-card-certified-employees']).toEqual({ commands: ['/company', CDP_ID, 'training'], queryParams: {} });
  });

  it("tells a CDP company's Events and Training panels that the page's totals differ, and People's panels nothing", async () => {
    const open = vi.spyOn(OrgOverviewCardDrawerComponent, 'open').mockReturnValue(undefined as never);
    await buildMetrics(undefined, of(TRAINING_STATS), true);
    const fixture = TestBed.createComponent(OrgOverviewInvolvementComponent);
    await fixture.whenStable();
    const component = fixture.componentInstance;

    component.openCard('org-overview-involvement-card-certified-employees');
    expect(open).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ note: ORG_OVERVIEW_CDP_PAGE_NOTE }));
    component.openCard('org-overview-involvement-card-active-contributors');
    expect(open).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ note: null }));
    open.mockRestore();
  });

  it('explains on the Events panels that the Events page lists events, not people', async () => {
    const open = vi.spyOn(OrgOverviewCardDrawerComponent, 'open').mockReturnValue(undefined as never);
    await buildMetrics();
    const fixture = TestBed.createComponent(OrgOverviewInvolvementComponent);
    await fixture.whenStable();
    const component = fixture.componentInstance;

    component.openCard('org-overview-involvement-card-event-attendees');
    expect(open).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ note: ORG_OVERVIEW_ATTENDEES_PAGE_NOTE }));
    component.openCard('org-overview-involvement-card-event-speakers');
    expect(open).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ note: ORG_OVERVIEW_EVENTS_PAGE_NOTE }));
    open.mockRestore();
  });

  it("keeps the account definitions on an account company's Education tiles", async () => {
    const metrics = await buildMetrics();

    expect(certifiedCard(metrics).tooltipText).toContain(ORG_TRAINING_STAT_DEFINITIONS.certifiedPeople.definition);
    expect(trainingCard(metrics).tooltipText).not.toContain('work email domain');
  });
});

describe('OrgOverviewInvolvementComponent Education cards in the template', () => {
  async function renderCards(): Promise<{ cards: (HTMLElement & { testId: string; clickable: boolean })[] }> {
    const selectedAccount = signal<Account>({ accountId: ACCOUNT_ID, accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1', slug: 'acme' });
    TestBed.configureTestingModule({
      imports: [OrgOverviewInvolvementComponent],
      providers: [
        { provide: AccountContextService, useValue: { selectedAccount, selectedUrlSegment: signal('acme'), isRollUp: signal(false) } },
        {
          provide: OrgInvolvementAnalyticsService,
          useValue: {
            getFoundationCoverage: () => of({ accountId: ACCOUNT_ID, foundationCount: 0, foundations: [] }),
            getContributorsMonthly: () => of({ accountId: ACCOUNT_ID, totalActiveContributors: 0, monthlyData: [], monthlyLabels: [] }),
            getMaintainersMonthly: () => of({ accountId: ACCOUNT_ID, maintainerRoles: 0, monthlyData: [], monthlyLabels: [] }),
            getEventAttendanceMonthly: () =>
              of({
                accountId: ACCOUNT_ID,
                accountName: '',
                totalAttended: 0,
                totalSpeakers: 0,
                attendeesMonthlyData: [],
                speakersMonthlyData: [],
                monthlyLabels: [],
              }),
          },
        },
        { provide: OrgLensViewModeService, useValue: { hiddenPages } },
        { provide: OrgLensTrainingService, useValue: { getTrainingStats: () => of(TRAINING_STATS), getTrainingMonthly: () => of(TRAINING_MONTHLY) } },
      ],
    });
    TestBed.overrideComponent(OrgOverviewInvolvementComponent, { remove: { imports: [MetricCardComponent] }, add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] } });
    const fixture = TestBed.createComponent(OrgOverviewInvolvementComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    return {
      cards: [...(fixture.nativeElement as HTMLElement).querySelectorAll('lfx-metric-card')] as (HTMLElement & { testId: string; clickable: boolean })[],
    };
  }

  it('binds clickable on every involvement card and opens each card panel linking to its page, tab and filter, without navigating', async () => {
    const open = vi.spyOn(OrgOverviewCardDrawerComponent, 'open').mockReturnValue(undefined as never);
    const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
    const { cards } = await renderCards();

    expect(cards.every((card) => card.clickable)).toBe(true);
    const expected: Record<string, { link: { commands: string[]; queryParams: Record<string, string> }; footerLabel: string }> = {
      'org-overview-involvement-card-active-contributors': {
        link: { commands: ['/company', 'acme', 'people'], queryParams: { tab: 'contributors' } },
        footerLabel: 'View contributors',
      },
      'org-overview-involvement-card-maintainers': {
        link: { commands: ['/company', 'acme', 'people'], queryParams: { tab: 'contributors', maintainers: 'only' } },
        footerLabel: 'View maintainers',
      },
      'org-overview-involvement-card-event-attendees': {
        link: { commands: ['/company', 'acme', 'events'], queryParams: { tab: 'past', status: 'registered' } },
        footerLabel: 'View past events',
      },
      'org-overview-involvement-card-event-speakers': {
        link: { commands: ['/company', 'acme', 'events'], queryParams: { tab: 'past', status: 'speaker-accepted' } },
        footerLabel: 'View past events',
      },
      'org-overview-involvement-card-certified-employees': {
        link: { commands: ['/company', 'acme', 'training'], queryParams: { tab: 'certifications' } },
        footerLabel: 'View certifications',
      },
      'org-overview-involvement-card-training-enrollments': {
        link: { commands: ['/company', 'acme', 'training'], queryParams: { tab: 'trainings' } },
        footerLabel: 'View trainings',
      },
      'org-overview-involvement-card-people-with-training-activity': {
        link: { commands: ['/company', 'acme', 'training'], queryParams: {} },
        footerLabel: 'View training',
      },
    };
    expect(cards.map((card) => card.testId).sort()).toEqual(Object.keys(expected).sort());
    for (const card of cards) {
      open.mockClear();
      card.dispatchEvent(new Event('cardClick'));
      expect(open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ ...expected[card.testId], card: expect.objectContaining({ testId: card.testId }) })
      );
    }
    expect(navigate).not.toHaveBeenCalled();
    open.mockRestore();
    navigate.mockRestore();
  });

  it('opens the panel without a page link for a page the all employee view hides, and keeps every card clickable', async () => {
    const open = vi.spyOn(OrgOverviewCardDrawerComponent, 'open').mockReturnValue(undefined as never);
    hiddenPages.set(['memberships', 'people', 'easycla', 'profile', 'groups']);
    const { cards } = await renderCards();

    expect(cards.every((card) => card.clickable)).toBe(true);
    cards.find((card) => card.testId === 'org-overview-involvement-card-maintainers')?.dispatchEvent(new Event('cardClick'));
    expect(open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ link: null, footerLabel: 'View maintainers' }));
    open.mockRestore();
  });
});

describe('OrgOverviewInvolvementComponent maintainer roles', () => {
  it('names the default view under the headline and shows the roles held per month as the trend', async () => {
    const metrics = await buildMetrics();
    const card = metrics.find((metric) => metric.title === 'Maintainer roles');

    expect(card).toMatchObject({
      value: '20',
      tooltipText: ORG_OVERVIEW_MAINTAINER_ROLES_DEFINITION,
      loading: false,
    });
    expect(card?.subtitle).toBe(ORG_LENS_DEFAULT_VIEW_PHRASE);
    expect(card?.subtitle).not.toMatch(/employee/i);
    expect(card?.chartCaption).toContain('Jan 2030');
    expect(card?.chartCaption).toContain('Feb 2030');
    expect(card?.chartData?.labels).toEqual(['Jan 2030', 'Feb 2030']);
    expect(card?.chartData?.datasets[0]?.data).toEqual([12, 15]);
  });

  it('shows a dash, not zero, when the maintainer roles are unavailable', async () => {
    const metrics = await buildMetrics({ accountId: ACCOUNT_ID, maintainerRoles: null, monthlyData: [], monthlyLabels: [] });

    expect(metrics.find((metric) => metric.title === 'Maintainer roles')?.value).toBe('—');
  });

  it('shows zero when the account holds no maintainer roles', async () => {
    const metrics = await buildMetrics({ accountId: ACCOUNT_ID, maintainerRoles: 0, monthlyData: [], monthlyLabels: [] });

    expect(metrics.find((metric) => metric.title === 'Maintainer roles')?.value).toBe('0');
  });

  it('states no chart window when there is no trend', async () => {
    const metrics = await buildMetrics({ accountId: ACCOUNT_ID, maintainerRoles: 0, monthlyData: [], monthlyLabels: [] });

    expect(metrics.find((metric) => metric.title === 'Maintainer roles')?.chartCaption).toBeUndefined();
  });
});

describe('OrgOverviewInvolvementComponent events', () => {
  it('says registered or attended, counts distinct people and explains the headline is not the sum of the monthly points', async () => {
    const metrics = await buildMetrics();
    const attendees = metrics.find((metric) => metric.title === 'Event Attendees');
    const speakers = metrics.find((metric) => metric.title === 'Event Speakers');

    expect(attendees?.value).toBe('200');
    expect(attendees?.subtitle).toBe(ORG_OVERVIEW_EVENT_ATTENDEES_SUBTITLE);
    expect(attendees?.subtitle).toBe('Employees who registered or attended foundation events');
    expect(attendees?.tooltipText).toContain(ORG_EVENTS_PARTICIPATION_CAPTION_PHRASE.all);
    expect(attendees?.tooltipText).toContain(ORG_EVENTS_EMPLOYEE_MATCH_CAPTION_PHRASE);
    expect(attendees?.tooltipText).toContain(ORG_OVERVIEW_EVENTS_DISTINCT_PEOPLE_NOTE);
    expect(attendees?.chartCaption).toContain('Distinct people per month');
    expect(speakers?.value).toBe('40');
    expect(speakers?.subtitle).toBe('Employee speakers accepted at foundation events');
    expect(speakers?.tooltipText).toContain(ORG_EVENTS_SPEAKERS_CAPTION_PHRASE);
    expect(speakers?.tooltipText).toContain(ORG_EVENTS_EMPLOYEE_MATCH_CAPTION_PHRASE);
    expect(speakers?.tooltipText).toContain(ORG_OVERVIEW_EVENTS_DISTINCT_PEOPLE_NOTE);
  });
});

describe('OrgOverviewInvolvementComponent active contributors', () => {
  it('names the default view and the company under the headline and states the trend window under the chart', async () => {
    const metrics = await buildMetrics();
    const card = metrics.find((metric) => metric.title === 'Active Contributors');

    expect(card).toMatchObject({ value: '100', tooltipText: ORG_OVERVIEW_ACTIVE_CONTRIBUTORS_DEFINITION, loading: false });
    expect(card?.subtitle).toContain(ORG_LENS_DEFAULT_VIEW_PHRASE);
    expect(card?.subtitle).toContain('Acme Motors');
    expect(card?.chartCaption).toContain('Jan 2030');
    expect(card?.chartCaption).toContain(ORG_DEFAULT_PROJECT_SCOPE_LABEL);
  });
});

// lfx-self-serve-ops#1219: the Overview has no organization scope picker and always counts the default scope.
describe('OrgOverviewInvolvementComponent organization scope', () => {
  it('shows no organization scope picker and asks for the Active Contributors without a scope, the BFF default', async () => {
    const selectedAccount = signal<Account>({ accountId: ACCOUNT_ID, accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1', slug: 'acme' });
    const getContributorsMonthly = vi.fn(() => of({ accountId: ACCOUNT_ID, totalActiveContributors: 100, monthlyData: [], monthlyLabels: [] }));
    TestBed.configureTestingModule({
      imports: [OrgOverviewInvolvementComponent],
      providers: [
        { provide: AccountContextService, useValue: { selectedAccount, selectedUrlSegment: signal('acme'), isRollUp: signal(false) } },
        {
          provide: OrgInvolvementAnalyticsService,
          useValue: {
            getFoundationCoverage: () => of({ accountId: ACCOUNT_ID, foundationCount: 1, foundations: [] }),
            getContributorsMonthly,
            getMaintainersMonthly: () => of({ accountId: ACCOUNT_ID, maintainerRoles: 1, monthlyData: [], monthlyLabels: [] }),
            getEventAttendanceMonthly: () =>
              of({
                accountId: ACCOUNT_ID,
                accountName: '',
                totalAttended: 0,
                totalSpeakers: 0,
                attendeesMonthlyData: [],
                speakersMonthlyData: [],
                monthlyLabels: [],
              }),
          },
        },
        { provide: OrgLensViewModeService, useValue: { hiddenPages } },
        { provide: OrgLensTrainingService, useValue: { getTrainingStats: () => of(TRAINING_STATS), getTrainingMonthly: () => of(TRAINING_MONTHLY) } },
      ],
    });
    // The real template, without the chart cards jsdom cannot draw.
    TestBed.overrideComponent(OrgOverviewInvolvementComponent, { remove: { imports: [MetricCardComponent] }, add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] } });
    const fixture = TestBed.createComponent(OrgOverviewInvolvementComponent);
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[data-testid="dashboard-organization-involvement-section"]')).not.toBeNull();
    expect(element.querySelector('lfx-org-scope-select')).toBeNull();
    expect(element.querySelector('[data-test="dashboard-involvement-org-scope-filter"]')).toBeNull();
    expect(getContributorsMonthly).toHaveBeenCalledWith(ACCOUNT_ID, '');
    expect(getContributorsMonthly.mock.calls.every((call: unknown[]) => call.length === 2 && call[1] === '')).toBe(true);
  });
});

describe('OrgOverviewInvolvementComponent in a family roll-up', () => {
  const ROLL_UP_KEY = 'family-001000000000001AAA';
  const ALPHA = { accountId: '001000000000002AAA', name: 'Alpha Inc' };
  const ZETA = { accountId: '001000000000003AAA', name: 'Zeta Corp' };
  const ROLL_UP = { organizations: [ALPHA, ZETA], rollUp: { complete: true, excludedCount: 0 } };

  async function buildRollUp(
    url = `/company/${ROLL_UP_KEY}/overview`,
    template = false,
    served: { organizations?: (typeof ROLL_UP)['organizations']; rollUp?: (typeof ROLL_UP)['rollUp'] } = ROLL_UP
  ) {
    const selectedAccount = signal<Account>({ accountId: ROLL_UP_KEY, accountName: 'All Alpha Companies', membershipTier: '', uid: ROLL_UP_KEY, slug: null });
    const analytics = {
      getFoundationCoverage: vi.fn(() => of({ accountId: ROLL_UP_KEY, foundationCount: 3, foundations: [] })),
      getContributorsMonthly: vi.fn((accountId: string) =>
        of({ accountId, totalActiveContributors: 70, monthlyData: [10], monthlyLabels: ['Jan 2030'], ...served })
      ),
      getMaintainersMonthly: vi.fn((accountId: string) => of({ accountId, maintainerRoles: 9, monthlyData: [4], monthlyLabels: ['Jan 2030'], ...served })),
      getEventAttendanceMonthly: vi.fn((accountId: string) =>
        of({
          accountId,
          accountName: '',
          totalAttended: 30,
          totalSpeakers: 5,
          attendeesMonthlyData: [30],
          speakersMonthlyData: [5],
          monthlyLabels: ['Jan 2030'],
          ...served,
        })
      ),
    };
    const getTrainingStats = vi.fn(() => of(TRAINING_STATS));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [OrgOverviewInvolvementComponent],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount,
            selectedUrlSegment: signal(ROLL_UP_KEY),
            isRollUp: signal(true),
            selectedRollUpOrganizations: signal([{ uid: ZETA.accountId, ...ZETA, logoUrl: null }]),
          },
        },
        { provide: OrgInvolvementAnalyticsService, useValue: analytics },
        { provide: OrgLensViewModeService, useValue: { hiddenPages } },
        { provide: OrgLensTrainingService, useValue: { getTrainingStats, getTrainingMonthly: () => of(TRAINING_MONTHLY) } },
      ],
    });
    if (template) {
      TestBed.overrideComponent(OrgOverviewInvolvementComponent, {
        remove: { imports: [MetricCardComponent, SelectComponent] },
        add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
      });
    } else {
      TestBed.overrideComponent(OrgOverviewInvolvementComponent, { set: { template: '', imports: [] } });
    }
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(OrgOverviewInvolvementComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, analytics, getTrainingStats };
  }

  it('reads every card for the whole family by its roll-up key', async () => {
    const { analytics, getTrainingStats } = await buildRollUp();

    expect(analytics.getContributorsMonthly).toHaveBeenCalledWith(ROLL_UP_KEY, '');
    expect(analytics.getMaintainersMonthly).toHaveBeenCalledWith(ROLL_UP_KEY, '');
    expect(analytics.getEventAttendanceMonthly).toHaveBeenCalledWith(ROLL_UP_KEY, '');
    expect(getTrainingStats).toHaveBeenCalledWith(ROLL_UP_KEY, expect.anything(), '');
  });

  it('reads the foundation count for the whole family, so the heading counts each foundation once', async () => {
    const { fixture, analytics } = await buildRollUp();

    expect(analytics.getFoundationCoverage).toHaveBeenCalledWith(ROLL_UP_KEY, '');
    expect(fixture.componentInstance.subtitleText()).toBe('across 3 LF foundations');
  });

  it('narrows the foundation count to the company the address picks', async () => {
    const { analytics } = await buildRollUp(`/company/${ROLL_UP_KEY}/overview?company=${ZETA.accountId}`);

    expect(analytics.getFoundationCoverage).toHaveBeenLastCalledWith(ROLL_UP_KEY, ZETA.accountId);
  });

  it("falls back to the caller's own list of the family's companies when the family answers name none", async () => {
    const { fixture } = await buildRollUp(undefined, false, {});

    expect(fixture.componentInstance.companyOptions().map((option) => option.value)).toEqual(['', ZETA.accountId]);
  });

  it('heads the section Involvement and credits contributors to each company, since the page title names the family', async () => {
    const { fixture } = await buildRollUp();
    const contributors = fixture.componentInstance.primaryMetrics().find((card) => card.title === 'Active Contributors');

    expect(fixture.componentInstance.heading()).toBe('Involvement');
    expect(contributors?.subtitle).toContain('credited to each company at the time of their work');
  });

  it('offers every company the family answer served in the Company filter', async () => {
    const { fixture } = await buildRollUp();

    expect(fixture.componentInstance.companyOptions().map((option) => option.value)).toEqual(['', ALPHA.accountId, ZETA.accountId]);
  });

  it('narrows every card read to the company the address picks, once the family answer can check it', async () => {
    const { analytics, getTrainingStats } = await buildRollUp(`/company/${ROLL_UP_KEY}/overview?company=${ZETA.accountId}`);

    expect(analytics.getContributorsMonthly).toHaveBeenLastCalledWith(ROLL_UP_KEY, ZETA.accountId);
    expect(analytics.getMaintainersMonthly).toHaveBeenLastCalledWith(ROLL_UP_KEY, ZETA.accountId);
    expect(analytics.getEventAttendanceMonthly).toHaveBeenLastCalledWith(ROLL_UP_KEY, ZETA.accountId);
    expect(getTrainingStats).toHaveBeenLastCalledWith(ROLL_UP_KEY, expect.anything(), ZETA.accountId);
  });

  it('writes a Company pick to the address', async () => {
    const { fixture } = await buildRollUp();
    const router = TestBed.inject(Router);

    fixture.componentInstance.companyForm.controls.company.setValue(ALPHA.accountId);
    await fixture.whenStable();

    expect(router.parseUrl(router.url).queryParamMap.get('company')).toBe(ALPHA.accountId);
  });

  it('opens Training & Certification, on its Certifications tab, for the company the address picks', async () => {
    const { fixture } = await buildRollUp(`/company/${ROLL_UP_KEY}/overview?company=${ZETA.accountId}`);
    const open = vi.spyOn(OrgOverviewCardDrawerComponent, 'open').mockReturnValue(undefined as never);

    fixture.componentInstance.openCard('org-overview-involvement-card-certified-employees');

    expect(open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ link: { commands: ['/company', ROLL_UP_KEY, 'training'], queryParams: { tab: 'certifications', company: ZETA.accountId } } })
    );
    open.mockRestore();
  });

  it('opens Training & Certification with no company when none is picked, and gives People no link in a roll-up', async () => {
    const { fixture } = await buildRollUp();
    const open = vi.spyOn(OrgOverviewCardDrawerComponent, 'open').mockReturnValue(undefined as never);

    fixture.componentInstance.openCard('org-overview-involvement-card-people-with-training-activity');

    expect(open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ link: { commands: ['/company', ROLL_UP_KEY, 'training'], queryParams: {} } })
    );
    open.mockRestore();
    expect(fixture.componentInstance.cardLinks()['org-overview-involvement-card-active-contributors']).toBeNull();
    expect(fixture.componentInstance.cardLinks()['org-overview-involvement-card-maintainers']).toBeNull();
    expect(fixture.componentInstance.cardLinks()['org-overview-involvement-card-event-speakers']).toEqual({
      commands: ['/company', ROLL_UP_KEY, 'events'],
      queryParams: { tab: 'past', status: 'speaker-accepted' },
    });
  });

  it('clears the Company pick from the address when All companies is chosen', async () => {
    const { fixture } = await buildRollUp(`/company/${ROLL_UP_KEY}/overview?company=${ZETA.accountId}&range=730d`);
    const router = TestBed.inject(Router);

    fixture.componentInstance.companyForm.controls.company.setValue('');
    await fixture.whenStable();

    const params = router.parseUrl(router.url).queryParamMap;
    expect(params.has('company')).toBe(false);
    expect(params.get('range')).toBe('730d');
  });

  it("says when some of the family's companies are left out or could not load", async () => {
    const { fixture } = await buildRollUp(undefined, true, { organizations: [ALPHA, ZETA], rollUp: { complete: false, excludedCount: 2 } });
    const notice = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="org-overview-roll-up-notice"]');

    expect(notice?.textContent).toContain(ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE);
    expect(notice?.textContent).toContain(ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE);
  });

  it('shows no coverage notice when every company of the family is counted', async () => {
    const { fixture } = await buildRollUp(undefined, true);

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="org-overview-roll-up-notice"]')).toBeNull();
  });

  it('shows the Company filter and says a person in more than one company is counted once', async () => {
    const { fixture } = await buildRollUp(undefined, true);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('lfx-select')).not.toBeNull();
    expect(element.querySelector('[data-testid="org-overview-roll-up-totals-note"]')?.textContent?.trim()).toBe(
      'A person in more than one company is counted once in the totals.'
    );
  });
});
