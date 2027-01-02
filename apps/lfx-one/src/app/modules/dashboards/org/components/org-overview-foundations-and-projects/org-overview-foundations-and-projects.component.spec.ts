// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { OverlayContainer } from '@angular/cdk/overlay';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import {
  ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE,
  ORG_OVERVIEW_PROJECT_COLLABORATORS_DEFINITION,
  ORG_OVERVIEW_PROJECT_CONTRIBUTORS_DEFINITION,
} from '@lfx-one/shared/constants';
import type { Account, OrgLensFoundationProject, OrgLensFoundationsAndProjectsResponse, OrgOverviewCompany } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { OrgLensFoundationsService } from '@services/org-lens-foundations.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgOverviewRollUpService } from '@services/org-overview-roll-up.service';
import { PlausibleService } from '@services/plausible.service';
import { Tooltip } from 'primeng/tooltip';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FoundationRowComponent } from './components/foundation-row.component';
import { FoundationsStatStripComponent } from './components/foundations-stat-strip.component';
import { OrgOverviewFoundationsAndProjectsComponent } from './org-overview-foundations-and-projects.component';

function project(projectId: string, overrides: Partial<OrgLensFoundationProject> = {}): OrgLensFoundationProject {
  return {
    projectId,
    projectSlug: projectId,
    projectName: projectId,
    isLfProject: true,
    influence: 'Leading',
    technicalInfluence: 'Leading',
    maintainers: 2,
    contributors: 9,
    collaborators: 4,
    commits: 120,
    ...overrides,
  };
}

function response(projects: OrgLensFoundationProject[]): OrgLensFoundationsAndProjectsResponse {
  return {
    ...ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE,
    accountId: 'acc-1',
    accountName: 'Acme Motors',
    rows: [
      {
        foundationId: 'cncf',
        foundationSlug: 'cncf',
        foundationName: 'CNCF',
        foundationLogoUrl: null,
        rowKind: 'member',
        membershipTierClass: 'Platinum',
        membershipTierDisplayName: 'Platinum Membership',
        projectCount: projects.length,
        badges: { orgRole: 'Member', votingStatus: 'Voting', governanceParticipation: 'Active', governanceAttendancePct: 1 },
        governanceSeats: { boardMember: true, committeeMember: false, tacTocMember: false },
        projects,
      },
    ],
  };
}

const employeeView = signal(false);
const getGovernanceRoles = () => of({ boardMembers: 1, committeeMembers: 2, total: 3 });

async function render(projects: OrgLensFoundationProject[]): Promise<ComponentFixture<OrgOverviewFoundationsAndProjectsComponent>> {
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [OrgOverviewFoundationsAndProjectsComponent],
    providers: [
      provideRouter([]),
      {
        provide: AccountContextService,
        useValue: { selectedAccount: signal<Account>({ accountId: 'acc-1', accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1', slug: 'acme' }) },
      },
      { provide: OrgLensFoundationsService, useValue: { getFoundationsAndProjects: () => of(response(projects)), getGovernanceRoles } },
      {
        provide: OrgLensNavigationService,
        useValue: {
          orgLensLink: (...segments: string[]) => ['/company', ...segments],
          companyLink: (key: string, ...segments: string[]) => ['/company', key, ...segments],
        },
      },
      { provide: OrgLensViewModeService, useValue: { isEmployeeView: employeeView } },
      { provide: OrgOverviewRollUpService, useValue: { reportSection: vi.fn() } },
      { provide: PlausibleService, useValue: { trackEvent: vi.fn() } },
    ],
  }).compileComponents();
  // The foundation row and stat strip are not under test; only the expanded project table is.
  TestBed.overrideComponent(OrgOverviewFoundationsAndProjectsComponent, {
    remove: { imports: [FoundationRowComponent, FoundationsStatStripComponent] },
    add: { schemas: [NO_ERRORS_SCHEMA] },
  });

  const fixture = TestBed.createComponent(OrgOverviewFoundationsAndProjectsComponent);
  await fixture.whenStable();
  (fixture.componentInstance as unknown as { toggleExpansion: (foundationId: string) => void }).toggleExpansion('cncf');
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

describe('OrgOverviewFoundationsAndProjectsComponent maintainer roles (lfx-self-serve#4482)', () => {
  it('shows LF maintainer roles per project, and a dash, not zero, for unavailable roles or a non-LF project', async () => {
    const fixture = await render([
      project('k8s', { maintainers: 1234 }),
      project('envoy', { maintainers: 0 }),
      project('unavailable', { maintainers: null }),
      project('non-lf', { isLfProject: false, maintainers: 0 }),
    ]);
    const maintainers = (projectId: string): string =>
      (fixture.nativeElement as HTMLElement)
        .querySelector(`[data-testid="org-overview-foundations-and-projects-project-${projectId}-maintainers"]`)
        ?.textContent?.trim() ?? '';

    expect(maintainers('k8s')).toBe('1,234');
    expect(maintainers('envoy')).toBe('0');
    expect(maintainers('unavailable')).toBe('—');
    expect(maintainers('non-lf')).toBe('—');
  });
});

describe('OrgOverviewFoundationsAndProjectsComponent project table headers (lfx-self-serve#7771)', () => {
  const prefix = 'org-overview-foundations-and-projects';

  it('titles the project column with the project count, with no separate caption line', async () => {
    const el = (await render([project('k8s'), project('envoy')])).nativeElement as HTMLElement;
    const caption = el.querySelector(`[data-testid="${prefix}-row-cncf-detail-caption"]`);

    expect(caption?.tagName).toBe('TH');
    expect(caption?.textContent?.trim()).toBe('Projects involved (2)');
    expect(el.textContent?.match(/projects involved/gi)).toHaveLength(1);
  });

  it('shows each project’s technical influence, not the combined level, as a word, between the project name and Maintainers, with no colored dot', async () => {
    const el = (await render([project('k8s', { influence: 'Leading', technicalInfluence: 'Contributing' })])).nativeElement as HTMLElement;
    const table = el.querySelector(`[data-testid="${prefix}-row-cncf-detail"] table`)!;
    const headers = Array.from(table.querySelectorAll('th')).map((th) => th.textContent?.trim());

    expect(headers.slice(0, 3)).toEqual(['Projects involved (1)', 'Technical influence', 'Maintainers']);
    expect(el.querySelector(`[data-testid="${prefix}-project-k8s-technical-influence"]`)?.textContent?.trim()).toBe('Contributing');
    expect(table.querySelector('.rounded-full')).toBeNull();
    // Contributing: three of the four bars filled, as on the Projects page.
    const bars = Array.from(el.querySelectorAll(`[data-testid="${prefix}-project-k8s-technical-influence"] rect`));
    expect(bars.map((bar) => bar.getAttribute('class'))).toEqual(['fill-blue-500', 'fill-blue-500', 'fill-blue-500', 'fill-blue-200']);
  });

  it('titles the count columns and explains each one on hover', async () => {
    const fixture = await render([project('k8s')]);
    const el = fixture.nativeElement as HTMLElement;
    const header = (key: string): string => el.querySelector(`[data-testid="${prefix}-${key}-header"]`)?.textContent?.trim() ?? '';
    const definition = (key: string): string =>
      fixture.debugElement.query(By.css(`[data-testid="${prefix}-${key}-info"]`)).injector.get(Tooltip).content as string;

    expect(header('maintainers')).toBe('Maintainers');
    expect(header('contributors')).toBe('Contributors');
    expect(header('collaborators')).toBe('Collaborators');
    expect(definition('maintainers')).not.toContain('team members');
    expect(definition('technical-influence')).toContain('code work');
    expect(definition('contributors')).toBe(ORG_OVERVIEW_PROJECT_CONTRIBUTORS_DEFINITION);
    expect(definition('collaborators')).toBe(ORG_OVERVIEW_PROJECT_COLLABORATORS_DEFINITION);
  });
});

// lfx-self-serve-ops#1219: the Overview has no organization scope, so its project rows carry none (the default).
describe('OrgOverviewFoundationsAndProjectsComponent project navigation', () => {
  interface Rows {
    onProjectRowClick: (row: OrgLensFoundationProject) => void;
    onProjectRowKeydown: (event: KeyboardEvent, row: OrgLensFoundationProject) => void;
  }

  async function navigateFrom(url: string, open: (component: Rows, row: OrgLensFoundationProject) => void) {
    const fixture = await render([project('k8s')]);
    const router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    open(fixture.componentInstance as unknown as Rows, project('k8s'));
    return navigate;
  }

  it('opens the project with no organization scope, by click and by keyboard, whatever the address names', async () => {
    for (const url of ['/', '/?orgScope=all']) {
      const clicked = await navigateFrom(url, (component, row) => component.onProjectRowClick(row));
      expect(clicked.mock.calls).toEqual([[['/company', 'projects', 'k8s']]]);

      const keyed = await navigateFrom(url, (component, row) => component.onProjectRowKeydown(new KeyboardEvent('keydown', { key: 'Enter' }), row));
      expect(keyed.mock.calls).toEqual([[['/company', 'projects', 'k8s']]]);
    }
  });
});

// Epic #5845: the all employee view has no Memberships page, so the section must not link to it.
describe('OrgOverviewFoundationsAndProjectsComponent all employee view', () => {
  const link = (fixture: ComponentFixture<OrgOverviewFoundationsAndProjectsComponent>) =>
    fixture.nativeElement.querySelector('[data-testid="org-overview-foundations-and-projects-view-all-link"]');

  it('links to the Memberships page for a full-view user', async () => {
    employeeView.set(false);
    expect(link(await render([project('k8s')]))).not.toBeNull();
  });

  it('renders no link to the hidden Memberships page for an employee-view user', async () => {
    employeeView.set(true);
    const fixture = await render([project('k8s')]);
    employeeView.set(false);
    expect(link(fixture)).toBeNull();
  });
});

describe('OrgOverviewFoundationsAndProjectsComponent all employee view columns', () => {
  const headers = (fixture: ComponentFixture<OrgOverviewFoundationsAndProjectsComponent>): string[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('thead tr')[0].querySelectorAll('th')).map((th) => th.textContent?.trim() ?? '');

  afterEach(() => employeeView.set(false));

  it('replaces Governance, Voting Status and Governance Participation with Board Member and Committee Member', async () => {
    employeeView.set(true);
    const fixture = await render([project('k8s')]);

    expect(headers(fixture)).toEqual(['Foundation', 'Board Member', 'Committee Member']);
    expect(fixture.nativeElement.querySelector('caption')?.textContent).toContain('each active foundation’s own committees, excluding subprojects');
  });

  it('keeps the governance, voting and participation columns outside the all employee view', async () => {
    const fixture = await render([project('k8s')]);

    expect(headers(fixture)).toEqual(['Foundation', 'Governance', 'Voting Status', 'Governance Participation']);
    expect(fixture.nativeElement.querySelector('caption')).toBeNull();
  });
});

describe('OrgOverviewFoundationsAndProjectsComponent for a company with no linked account', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

  async function renderCdp(): Promise<HTMLElement> {
    const unknownRow = {
      ...response([project('k8s')]).rows[0],
      rowKind: 'lf_membership_unknown' as const,
      badges: { orgRole: null, votingStatus: null, governanceParticipation: 'Partial' as const, governanceAttendancePct: 0.5 },
    };
    const cdpResponse: OrgLensFoundationsAndProjectsResponse = {
      ...ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE,
      accountId: CDP_ID,
      accountName: 'Solo Co',
      membership: { available: false, reason: 'no-linked-account' },
      statStrip: { ...ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE.statStrip, foundations: { total: null, breakdown: {} } },
      rows: [unknownRow],
    };
    const getFoundationsAndProjects = vi.fn(() => of(cdpResponse));
    const trackEvent = vi.fn();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgOverviewFoundationsAndProjectsComponent],
      providers: [
        provideRouter([]),
        {
          provide: AccountContextService,
          useValue: { selectedAccount: signal<Account>({ accountId: 'acc-1', accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1' }) },
        },
        { provide: OrgLensFoundationsService, useValue: { getFoundationsAndProjects, getGovernanceRoles } },
        {
          provide: OrgLensNavigationService,
          useValue: {
            orgLensLink: (...segments: string[]) => ['/company', ...segments],
            companyLink: (key: string, ...segments: string[]) => ['/company', key, ...segments],
          },
        },
        { provide: OrgLensViewModeService, useValue: { isEmployeeView: signal(false) } },
        { provide: OrgOverviewRollUpService, useValue: { reportSection: vi.fn() } },
        { provide: PlausibleService, useValue: { trackEvent } },
      ],
    }).compileComponents();
    const cdpContext = TestBed.inject(CdpCompanyContextService);
    cdpContext.enter(CDP_ID);
    cdpContext.settle(CDP_ID, { state: 'ok', company: { cdpId: CDP_ID, name: 'Solo Co', lastActiveMonth: '2026-11', creditEligible: true }, sections: [] });
    const fixture = TestBed.createComponent(OrgOverviewFoundationsAndProjectsComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    cdpTrack = trackEvent;
    return fixture.nativeElement as HTMLElement;
  }
  let cdpTrack: ReturnType<typeof vi.fn>;

  it('shows the default 0 with a "Not available" tag on the Foundations tile and on the Voting Status header, not on Governance', async () => {
    const el = await renderCdp();
    const tile = el.querySelector('[data-testid="org-overview-foundations-and-projects-stat-strip-tile-foundations"]');

    expect(tile?.querySelector('[data-testid$="-foundations-total"]')?.textContent?.trim()).toBe('0');
    expect(tile?.textContent).toContain('Not available');
    expect(el.querySelector('[data-testid="org-overview-foundations-and-projects-governance-header"]')?.textContent?.trim()).toBe('Governance');
    expect(el.querySelector('[data-testid="org-overview-foundations-and-projects-voting-status-header"]')?.textContent).toContain('Not available');
    expect(el.textContent).not.toMatch(/non-member/i);
  });

  it('hides "View all on Memberships page", and sends no company id to product analytics', async () => {
    const el = await renderCdp();

    expect(el.querySelector('[data-testid="org-overview-foundations-and-projects-view-all-link"]')).toBeNull();
    (el.querySelector('[data-testid$="-caret"]') as HTMLButtonElement).click();
    expect(cdpTrack).not.toHaveBeenCalled();
  });
});

describe('OrgOverviewFoundationsAndProjectsComponent for one company of a family roll-up', () => {
  const ZETA = { kind: 'account' as const, key: '001000000000003AAA', lensKey: '001000000000003AAA', name: 'Zeta Corp', membershipTier: null };

  const reportSection = vi.fn();

  async function renderSection(
    getFoundationsAndProjects: () => Observable<OrgLensFoundationsAndProjectsResponse>
  ): Promise<ComponentFixture<OrgOverviewFoundationsAndProjectsComponent>> {
    reportSection.mockClear();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgOverviewFoundationsAndProjectsComponent],
      providers: [
        provideRouter([]),
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount: signal<Account>({
              accountId: 'family-001000000000001AAA',
              accountName: 'All Alpha Companies',
              membershipTier: '',
              uid: 'family-001000000000001AAA',
              slug: null,
            }),
          },
        },
        { provide: OrgLensFoundationsService, useValue: { getFoundationsAndProjects, getGovernanceRoles } },
        {
          provide: OrgLensNavigationService,
          useValue: {
            orgLensLink: (...segments: string[]) => ['/company', 'family-001000000000001AAA', ...segments],
            companyLink: (segment: string, ...segments: string[]) => ['/company', segment, ...segments],
          },
        },
        { provide: OrgLensViewModeService, useValue: { isEmployeeView: signal(false) } },
        { provide: OrgOverviewRollUpService, useValue: { reportSection } },
        { provide: PlausibleService, useValue: { trackEvent: vi.fn() } },
      ],
    }).compileComponents();
    TestBed.overrideComponent(OrgOverviewFoundationsAndProjectsComponent, {
      remove: { imports: [FoundationRowComponent, FoundationsStatStripComponent] },
      add: { schemas: [NO_ERRORS_SCHEMA] },
    });

    const fixture = TestBed.createComponent(OrgOverviewFoundationsAndProjectsComponent);
    fixture.componentRef.setInput('company', ZETA);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it("reads, names and links the section by its own company, not the roll-up's", async () => {
    const getFoundationsAndProjects = vi.fn(() => of(response([project('k8s')])));
    const fixture = await renderSection(getFoundationsAndProjects);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const el = fixture.nativeElement as HTMLElement;

    expect(getFoundationsAndProjects).toHaveBeenCalledWith(ZETA.lensKey);
    expect(el.querySelector('[data-testid="org-overview-foundations-and-projects-title"]')?.textContent?.trim()).toBe("Zeta Corp's Foundations and Projects");
    expect(el.querySelector('[data-testid="org-overview-foundations-and-projects-view-all-link"]')?.getAttribute('href')).toBe(
      `/company/${ZETA.key}/memberships`
    );

    (fixture.componentInstance as unknown as { onProjectRowClick: (row: OrgLensFoundationProject) => void }).onProjectRowClick(project('k8s'));
    expect(navigate).toHaveBeenCalledWith(['/company', ZETA.key, 'projects', 'k8s']);
  });

  it('reports its foundations and projects, so the page can order the sections', async () => {
    const data = response([project('k8s')]);
    const strip = ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE.statStrip;
    await renderSection(() =>
      of({ ...data, statStrip: { ...strip, foundations: { ...strip.foundations, total: 3 }, projects: { ...strip.projects, total: 12 } } })
    );

    expect(reportSection).toHaveBeenCalledExactlyOnceWith(ZETA.key, { foundations: 3, projects: 12 });
  });

  it('reports an unknown foundation count as no foundations', async () => {
    const data = response([]);
    const strip = ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE.statStrip;
    await renderSection(() =>
      of({ ...data, statStrip: { ...strip, foundations: { ...strip.foundations, total: null }, projects: { ...strip.projects, total: 4 } } })
    );

    expect(reportSection).toHaveBeenCalledExactlyOnceWith(ZETA.key, { foundations: 0, projects: 4 });
  });

  it('reports a failed read as no answer, so it does not hold up the order', async () => {
    await renderSection(() => throwError(() => new Error('boom')));

    expect(reportSection).toHaveBeenCalledExactlyOnceWith(ZETA.key, null);
  });
});

describe('OrgOverviewFoundationsAndProjectsComponent Governance Roles', () => {
  const company = (key: string, kind: OrgOverviewCompany['kind'] = 'account'): OrgOverviewCompany => ({
    kind,
    key,
    lensKey: key,
    name: key,
    membershipTier: null,
    engagementMeasured: true,
  });
  const selected = signal(company('alpha'));
  const counts = { boardMembers: 1, committeeMembers: 0, total: 1 };
  let http: HttpTestingController;

  beforeEach(() => {
    employeeView.set(false);
    selected.set(company('alpha'));
    TestBed.configureTestingModule({
      imports: [OrgOverviewFoundationsAndProjectsComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: OrgOverviewCompanyService, useValue: { company: selected } },
        { provide: OrgLensViewModeService, useValue: { isEmployeeView: employeeView } },
        { provide: OrgOverviewRollUpService, useValue: { reportSection: vi.fn() } },
        { provide: PlausibleService, useValue: { trackEvent: vi.fn() } },
        {
          provide: OrgLensNavigationService,
          useValue: {
            orgLensLink: (...segments: string[]) => ['/company', ...segments],
            companyLink: (key: string, ...segments: string[]) => ['/company', key, ...segments],
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    employeeView.set(false);
    http.verify();
  });

  function renderSection(rollUpKey?: string) {
    const fixture = TestBed.createComponent(OrgOverviewFoundationsAndProjectsComponent);
    if (rollUpKey) fixture.componentRef.setInput('company', company(rollUpKey));
    fixture.detectChanges();
    return fixture;
  }

  const foundations = (key: string) => http.expectOne(`/api/orgs/${key}/lens/foundations-and-projects`);
  const governance = (key: string) => http.expectOne({ method: 'GET', url: `/api/orgs/${key}/lens/governance-roles` });
  const tile = (fixture: ComponentFixture<OrgOverviewFoundationsAndProjectsComponent>): HTMLElement =>
    fixture.nativeElement.querySelector('[data-testid$="-tile-governance"]');

  it('reads counts alongside foundations and only loads named seats when opened, without replacing the people total', async () => {
    const fixture = renderSection();
    const request = governance('alpha');
    expect(request.request.cache).toBe('no-store');
    expect(request.request.transferCache).toBe(false);
    foundations('alpha').flush(ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE);
    request.flush(counts);
    fixture.detectChanges();
    expect(tile(fixture).textContent).toContain('Board members (1)');
    http.expectNone((req) => req.url.includes('/lens/people/'));

    tile(fixture).click();
    await fixture.whenStable();
    const seat = { person: { firstName: 'Ada', lastName: 'L', fullName: 'Ada L', email: 'ada@example.com' }, foundationName: 'F', committeeName: 'C' };
    http.expectOne('/api/orgs/alpha/lens/people/board-members').flush({
      assignments: [
        { ...seat, seatId: 'a' },
        { ...seat, seatId: 'b' },
      ],
    });
    http.expectOne('/api/orgs/alpha/lens/people/committee-members').flush({ assignments: [] });
    await fixture.whenStable();
    const drawer = TestBed.inject(OverlayContainer).getContainerElement();
    expect(drawer.querySelector('[data-testid="tile-panel-total"]')?.textContent?.trim()).toBe('2');
    expect(drawer.querySelector('[data-testid="governance-panel-list"]')?.textContent).toContain('Ada L');
    expect(tile(fixture).querySelector('[data-testid$="-total"]')?.textContent?.trim()).toBe('1');
    employeeView.set(true);
    await fixture.whenStable();
    expect(drawer.querySelector('[data-testid="governance-panel-list"]')).toBeNull();
    expect(tile(fixture).textContent).toContain('Not available');
  });

  it('makes no governance or People request in employee view', () => {
    employeeView.set(true);
    const fixture = renderSection();
    foundations('alpha').flush(response([]));
    fixture.detectChanges();
    expect(tile(fixture).textContent).toContain('Not available');
    expect(tile(fixture).querySelector('button')).toBeNull();
    expect(tile(fixture).tagName).not.toBe('BUTTON');
    http.expectNone((req) => req.url.includes('/lens/'));
  });

  it('keeps the table and withholds counts and retry when the seat read is denied', () => {
    const fixture = renderSection();
    foundations('alpha').flush(response([]));
    governance('alpha').flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('table')).not.toBeNull();
    expect(tile(fixture).textContent).toContain('Not available');
    expect(tile(fixture).textContent).not.toMatch(/\d/);
    expect(tile(fixture).querySelector('button')).toBeNull();
  });

  it('shows the governance count even if foundations fail', () => {
    const fixture = renderSection();
    governance('alpha').flush(counts);
    fixture.detectChanges();
    expect(tile(fixture).textContent).toContain('Board members (1)');
    foundations('alpha').flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(tile(fixture).textContent).toContain('Board members (1)');
    expect(fixture.nativeElement.querySelector('[data-testid$="tile-projects"]')).toBeNull();
  });

  it('discards settled and in-flight counts when switching companies', () => {
    const fixture = renderSection();
    foundations('alpha').flush(ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE);
    governance('alpha').flush(counts);
    fixture.detectChanges();
    expect(tile(fixture).textContent).toContain('Board members (1)');
    selected.set(company('beta'));
    fixture.detectChanges();
    foundations('beta').flush(ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE);
    const pending = governance('beta');
    fixture.detectChanges();
    expect(tile(fixture).textContent).toContain('Loading');
    expect(tile(fixture).textContent).not.toContain('Board members (1)');
    selected.set(company('gamma'));
    fixture.detectChanges();
    expect(pending.cancelled).toBe(true);
    foundations('gamma').flush(ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE);
    governance('gamma').flush({ boardMembers: 0, committeeMembers: 3, total: 3 });
    fixture.detectChanges();
    expect(tile(fixture).textContent).toContain('Committee individuals (3)');
  });

  it('shows empty foundations independently, gives a CDP read 20 seconds and retries just the tile', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    selected.set(company('solo', 'cdp'));
    const fixture = renderSection();
    const pending = governance('solo');
    foundations('solo').flush({ ...ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE, membership: { available: false, reason: 'no-linked-account' } });
    vi.advanceTimersByTime(19_999);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No foundations or projects yet.');
    expect(tile(fixture).textContent).toContain('Loading');
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(pending.cancelled).toBe(true);
    expect(tile(fixture).textContent).toContain('Not available');
    tile(fixture).click();
    fixture.detectChanges();
    governance('solo').flush(counts);
    fixture.detectChanges();
    expect(tile(fixture).textContent).toContain('Board members (1)');
    expect(tile(fixture).getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('admits only visible roll-up sections, releasing all three stalled slots after 10 seconds', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const visibility = new Map<Element, (visible: boolean) => void>();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private target!: Element;
        public constructor(private readonly notify: (entries: { isIntersecting: boolean }[]) => void) {}
        public observe(target: Element): void {
          this.target = target;
          visibility.set(target, (isIntersecting) => this.notify([{ isIntersecting }]));
        }
        public disconnect(): void {
          visibility.delete(this.target);
        }
      }
    );
    const keys = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const sections = keys.map(renderSection);
    keys.forEach((key) => foundations(key).flush(ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE));
    http.expectNone((req) => req.url.endsWith('/governance-roles'));
    for (const section of sections.slice(0, 7)) visibility.get(section.nativeElement)!(true);
    const stalled = keys.slice(0, 3).map(governance);
    visibility.get(sections[3].nativeElement)!(false);
    vi.advanceTimersByTime(9_999);
    http.expectNone((req) => req.url.endsWith('/governance-roles'));
    vi.advanceTimersByTime(1);
    for (const [i, request] of stalled.entries()) {
      sections[i].detectChanges();
      expect(request.cancelled).toBe(true);
      expect(tile(sections[i]).textContent).toContain('Not available');
    }
    for (const key of ['e', 'f', 'g']) governance(key).flush(counts);
    http.expectNone((req) => req.url.endsWith('/governance-roles'));
    visibility.get(sections[3].nativeElement)!(true);
    governance('d').flush(counts);
    sections[3].detectChanges();
    expect(tile(sections[3]).textContent).toContain('Board members (1)');
  });
});
