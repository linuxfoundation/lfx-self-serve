// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE } from '@lfx-one/shared/constants';
import type { Account, OrgLensFoundationProject, OrgLensFoundationsAndProjectsResponse } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { OrgLensFoundationsService } from '@services/org-lens-foundations.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { OrgOverviewRollUpService } from '@services/org-overview-roll-up.service';
import { PlausibleService } from '@services/plausible.service';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BoardMembersService } from '@modules/dashboards/org/org-people/services/board-members.service';
import { CommitteeMembersService } from '@modules/dashboards/org/org-people/services/committee-members.service';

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
        governanceSeats: { boardMember: true, committeeMember: false },
        projects,
      },
    ],
  };
}

const employeeView = signal(false);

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
      { provide: OrgLensFoundationsService, useValue: { getFoundationsAndProjects: () => of(response(projects)) } },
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
      { provide: BoardMembersService, useValue: { getBoardMembers: () => of({ assignments: [] }) } },
      { provide: CommitteeMembersService, useValue: { getCommitteeMembers: () => of({ assignments: [] }) } },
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

  it('replaces Company Role, Voting Status and Governance Participation with Board Member and Committee Member', async () => {
    employeeView.set(true);
    const fixture = await render([project('k8s')]);

    expect(headers(fixture)).toEqual(['Foundation', 'Board Member', 'Committee Member']);
  });

  it('keeps the role, voting and governance columns outside the all employee view', async () => {
    const fixture = await render([project('k8s')]);

    expect(headers(fixture)).toEqual(['Foundation', 'Company Role', 'Voting Status', 'Governance Participation']);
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
        { provide: OrgLensFoundationsService, useValue: { getFoundationsAndProjects } },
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
        { provide: BoardMembersService, useValue: { getBoardMembers: () => of({ assignments: [] }) } },
        { provide: CommitteeMembersService, useValue: { getCommitteeMembers: () => of({ assignments: [] }) } },
      ],
    }).compileComponents();
    const cdpContext = TestBed.inject(CdpCompanyContextService);
    cdpContext.enter(CDP_ID);
    cdpContext.settle(CDP_ID, { state: 'ok', company: { cdpId: CDP_ID, name: 'Solo Co', lastActiveMonth: '2026-11' }, sections: [] });
    const fixture = TestBed.createComponent(OrgOverviewFoundationsAndProjectsComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    cdpTrack = trackEvent;
    return fixture.nativeElement as HTMLElement;
  }
  let cdpTrack: ReturnType<typeof vi.fn>;

  it('shows the default 0 with a "Not available" tag on the Foundations tile and on the Company Role and Voting Status headers', async () => {
    const el = await renderCdp();
    const tile = el.querySelector('[data-testid="org-overview-foundations-and-projects-stat-strip-tile-foundations"]');

    expect(tile?.querySelector('[data-testid$="-foundations-total"]')?.textContent?.trim()).toBe('0');
    expect(tile?.textContent).toContain('Not available');
    expect(el.querySelector('[data-testid="org-overview-foundations-and-projects-company-role-header"]')?.textContent).toContain('Not available');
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
        { provide: OrgLensFoundationsService, useValue: { getFoundationsAndProjects } },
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
        { provide: BoardMembersService, useValue: { getBoardMembers: () => of({ assignments: [] }) } },
        { provide: CommitteeMembersService, useValue: { getCommitteeMembers: () => of({ assignments: [] }) } },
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

describe('OrgOverviewFoundationsAndProjectsComponent Governance Roles seats', () => {
  const person = (first: string) => ({ email: `${first}@example.com`, firstName: first, lastName: 'L', fullName: `${first} L`, personKey: null });
  const assignment = (id: string, first: string) => ({
    seatId: id,
    memberUid: id,
    committeeName: 'C',
    foundationName: 'F',
    foundationSlug: 'f',
    role: '',
    votingStatus: '',
    person: person(first),
  });

  async function build(boardRead: () => Observable<unknown>, committeeRead: () => Observable<unknown>, employee = false) {
    TestBed.resetTestingModule();
    employeeView.set(employee);
    await TestBed.configureTestingModule({
      imports: [OrgOverviewFoundationsAndProjectsComponent],
      providers: [
        provideRouter([]),
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount: signal<Account>({ accountId: 'acc-1', accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1', slug: 'acme' }),
          },
        },
        { provide: OrgLensFoundationsService, useValue: { getFoundationsAndProjects: () => of(response([project('k8s')])) } },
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
        { provide: BoardMembersService, useValue: { getBoardMembers: boardRead } },
        { provide: CommitteeMembersService, useValue: { getCommitteeMembers: committeeRead } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(OrgOverviewFoundationsAndProjectsComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  const strip = (fixture: ComponentFixture<OrgOverviewFoundationsAndProjectsComponent>) =>
    fixture.debugElement.query((d) => d.componentInstance instanceof FoundationsStatStripComponent).componentInstance as FoundationsStatStripComponent;

  it('reads the named seats once and hands them to the tile', async () => {
    const board = vi.fn(() => of({ assignments: [assignment('1', 'Ada')] }));
    const committee = vi.fn(() =>
      of({
        assignments: [
          assignment('2', 'Bo'),
          { ...assignment('3', ''), person: { ...person(''), firstName: '', lastName: '', fullName: 'x@example.com', email: 'x@example.com' } },
        ],
      })
    );
    const fixture = await build(board, committee);

    const seats = strip(fixture).governance();
    expect(seats.status).toBe('ready');
    expect(seats.seats.map((s) => s.kind)).toEqual(['Board', 'Committee']);
    expect(board).toHaveBeenCalledTimes(1);
    expect(committee).toHaveBeenCalledTimes(1);
  });

  it('marks the read as failed so the tile falls back to the warehouse figure', async () => {
    const fixture = await build(
      () => throwError(() => new Error('down')),
      () => of({ assignments: [] })
    );
    expect(strip(fixture).governance().status).toBe('error');
  });

  it('does not read the seats in the all employee view', async () => {
    const board = vi.fn(() => of({ assignments: [] }));
    const fixture = await build(board, () => of({ assignments: [] }), true);
    expect(strip(fixture).governance().status).toBe('off');
    expect(board).not.toHaveBeenCalled();
  });
});
