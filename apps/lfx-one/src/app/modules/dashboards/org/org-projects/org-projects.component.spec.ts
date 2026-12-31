// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  DEFAULT_ORG_PROJECTS_WORKSPACE_ID,
  DEFAULT_ORG_PROJECTS_WORKSPACE_NAME,
  ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE,
  ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE,
  ORG_LENS_ROLL_UP_PAGES,
  ORG_LENS_URL_ROOT,
  ORG_PROJECTS_CONTRIBUTORS_TOOLTIP,
  ORG_PROJECTS_ROLL_UP_PAGE_DESCRIPTION,
  ORG_SCOPE_PROJECTS_NOTE,
  ORG_TEAM_MEMBERS_PROJECTS_TOOLTIP,
  ORG_TEAM_MEMBERS_UNAVAILABLE_NOTE,
} from '@lfx-one/shared/constants';
import type {
  OrgLensEmptyStateName,
  OrgLensOrgScope,
  OrgLensProject,
  OrgLensProjectsResponse,
  OrgLensRollUpCoverage,
  OrgScopeFilter,
  OrgTeamMembersFilter,
} from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { OrgLensOrgScopeService } from '@services/org-lens-org-scope.service';
import { OrgLensProjectsService } from '@services/org-lens-projects.service';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { OrgNavigationService } from '@services/org-navigation.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { MessageService } from 'primeng/api';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgProjectsComponent } from './org-projects.component';

const employeeView = signal(false);

beforeEach(() => employeeView.set(false));

describe('OrgProjectsComponent', () => {
  const pageState = signal<OrgLensEmptyStateName | null>(null);
  const pageReady = signal(true);
  const settled = signal(true);
  let fixture: ComponentFixture<OrgProjectsComponent>;

  beforeEach(async () => {
    pageState.set(null);
    pageReady.set(true);
    settled.set(true);
    employeeView.set(false);

    await TestBed.configureTestingModule({
      imports: [OrgProjectsComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: AccountContextService, useValue: { selectedAccount: signal({ uid: '001Dn00000ExAmPleA', accountName: 'Acme' }), isRollUp: signal(false) } },
        { provide: OrgRoleGrantsService, useValue: { correlationId: signal(null) } },
        { provide: OrgEditAccessService, useValue: { canEditSelected: signal(false) } },
        { provide: OrgLensViewModeService, useValue: { isEmployeeView: employeeView } },
        // The org list never finishes loading, as for an admitted contractor with no switcher access (#2961).
        { provide: OrgNavigationService, useValue: { loaded: signal(false) } },
        { provide: OrgLensNavigationService, useValue: { orgLensLink: vi.fn(() => []) } },
        { provide: OrgLensOrgScopeService, useValue: { current: signal(null), retryFailedRead: () => undefined } },
        { provide: OrgLensProjectsService, useValue: { getWorkspaces: () => of({ workspaces: [] }), getProjects: () => NEVER } },
        {
          provide: OrgLensEmptyStateService,
          useValue: {
            pageState,
            hasPageState: computed(() => pageState() !== null),
            employerName: signal(null),
            pageReady,
            settled,
            retrying: signal(false),
            retry: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OrgProjectsComponent);
  });

  function has(testid: string): boolean {
    return !!(fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testid}"]`);
  }

  function title(): string {
    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="org-projects-title"]')?.textContent ?? '';
  }

  it('shows the loading skeleton, no projects content and no organization name until the page is ready', async () => {
    pageReady.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(has('org-projects-loading')).toBe(true);
    expect(has('org-projects-table-card')).toBe(false);
    expect(title()).not.toContain('Acme');
  });

  it('renders the projects content and names the organization once the page is ready, even though the org list never loads', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    expect(has('org-projects-table-card')).toBe(true);
    expect(has('org-projects-loading')).toBe(false);
    expect(title()).toContain('Acme');
  });

  it('replaces the projects content with the page-level state for a contractor without a grant, without naming the organization', async () => {
    pageState.set('contractor-no-grant');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(has('org-projects-no-access-state')).toBe(true);
    expect(has('org-projects-table-card')).toBe(false);
    expect(has('org-projects-loading')).toBe(false);
    expect(title()).not.toContain('Acme');
  });

  it('shows the Employees filter in the full view and removes it in the all employee view', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    expect(has('org-projects-employee-filter')).toBe(true);

    employeeView.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(has('org-projects-employee-filter')).toBe(false);
  });

  it('links the contributors count to the project detail page alone in the all employee view, since no card panel opens there', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance['contributorsDrawerQueryParams']()).toMatchObject({ card: 'contributors' });

    employeeView.set(true);

    expect(fixture.componentInstance['contributorsDrawerQueryParams']()).not.toHaveProperty('card');
  });
});

const makeProject = (name: string, overrides: Partial<OrgLensProject> = {}): OrgLensProject => ({
  slug: name.toLowerCase(),
  name,
  logoUrl: '',
  foundation: { slug: 'cncf', name: 'CNCF', logoUrl: '' },
  health: 'excellent',
  healthOverallScore: 88,
  healthMaxScore: 100,
  healthCoveredCategoryCount: 3,
  healthMaintainer: 35,
  healthSecurity: 30,
  healthDevelopment: 23,
  technicalInfluence: 'leading',
  ecosystemInfluence: 'leading',
  influenceScore: 90,
  priorYearScore: 80,
  // An empty series renders the flat placeholder instead of a chart, which jsdom cannot draw.
  trend: { deltaPct: 0, technicalDeltaPct: 0, ecosystemDeltaPct: 0, direction: 'flat', series: [] },
  maintainers: [],
  contributors: [],
  participants: [],
  commits1y: 0,
  changeDriver: { label: 'Not calculated yet', direction: 'flat' },
  description: '',
  metricsState: 'full',
  ...overrides,
});

const UNSCORED: Partial<OrgLensProject> = {
  health: 'unavailable',
  healthOverallScore: null,
  healthMaxScore: null,
  healthMaintainer: null,
  healthSecurity: null,
  healthDevelopment: null,
};

// Badge label, accessible name and CSV cell share one rule: `*` on a partial band, never on Unavailable.
describe('OrgProjectsComponent — health label', () => {
  const PROJECTS: OrgLensProject[] = [
    // Partial, Maintainer Health uncovered: 21 of a capped 60.
    makeProject('Alpha', {
      health: 'concerning',
      healthOverallScore: 21,
      healthMaxScore: 60,
      healthCoveredCategoryCount: 2,
      healthMaintainer: null,
      healthSecurity: 12,
      healthDevelopment: 9,
    }),
    // Partial, Security & Supply Chain uncovered: 52 of a capped 65.
    makeProject('Bravo', {
      health: 'healthy',
      healthOverallScore: 52,
      healthMaxScore: 65,
      healthCoveredCategoryCount: 2,
      healthMaintainer: 30,
      healthSecurity: null,
      healthDevelopment: 22,
    }),
    makeProject('Charlie'),
    makeProject('Delta', { ...UNSCORED, healthCoveredCategoryCount: null }),
    // A stray covered count of 2 on an unscored row must not mark it.
    makeProject('Echo', { ...UNSCORED, healthCoveredCategoryCount: 2 }),
  ];
  let responseExtra: { maintainerRolesUnavailable?: true; teamMembersUnavailable?: true } = {};

  let fixture: ComponentFixture<OrgProjectsComponent>;
  let component: OrgProjectsComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OrgProjectsComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        { provide: AccountContextService, useValue: { selectedAccount: signal({ uid: '001Dn00000ExAmPleA', accountName: 'Acme' }), isRollUp: signal(false) } },
        { provide: OrgRoleGrantsService, useValue: { correlationId: signal(null) } },
        { provide: OrgEditAccessService, useValue: { canEditSelected: signal(false) } },
        { provide: OrgLensViewModeService, useValue: { isEmployeeView: employeeView } },
        { provide: OrgNavigationService, useValue: { loaded: signal(true) } },
        { provide: OrgLensNavigationService, useValue: { orgLensLink: vi.fn(() => []) } },
        { provide: OrgLensOrgScopeService, useValue: { current: signal(null), retryFailedRead: () => undefined } },
        {
          provide: OrgLensProjectsService,
          useValue: {
            getWorkspaces: () =>
              of({
                workspaces: [
                  { id: DEFAULT_ORG_PROJECTS_WORKSPACE_ID, name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME, projectSlugs: PROJECTS.map((project) => project.slug) },
                ],
              }),
            getProjects: () => of({ orgSlug: 'acme-test', orgName: 'Acme', dataUpdatedAt: '2026-09-30T00:00:00Z', projects: PROJECTS, ...responseExtra }),
          },
        },
        {
          provide: OrgLensEmptyStateService,
          useValue: {
            pageState: signal(null),
            hasPageState: computed(() => false),
            employerName: signal(null),
            pageReady: signal(true),
            settled: signal(true),
            retrying: signal(false),
            retry: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OrgProjectsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  const badge = (slug: string): HTMLElement => {
    const el = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="org-projects-health-${slug}"]`);
    if (!el) {
      throw new Error(`no health badge rendered for ${slug}`);
    }
    return el;
  };

  // Runs exportCsv() through the real downloadCsv() and reads back the Blob it hands to the browser.
  const exportedHealthByProject = async (): Promise<Record<string, string>> => {
    let csvBlob: Blob | undefined;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = ((blob: Blob) => {
      csvBlob = blob;
      return 'blob:mock-url';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = (() => undefined) as typeof URL.revokeObjectURL;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    try {
      component['exportCsv']();
    } finally {
      clickSpy.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }

    if (!csvBlob) {
      throw new Error('exportCsv() did not trigger a download');
    }
    // Project names and health labels carry no commas or quotes, so a plain split keeps the columns aligned.
    const [header, ...lines] = (await csvBlob.text()).split('\r\n').map((line) => line.split(','));
    const nameColumn = header.indexOf('Project');
    const healthColumn = header.indexOf('Health Score');
    return Object.fromEntries(lines.map((cells) => [cells[nameColumn], cells[healthColumn]]));
  };

  it.each([
    { case: 'glues an asterisk to the band of a partial Concerning score', name: 'Alpha', label: 'Concerning*' },
    { case: 'glues an asterisk to the band of a partial Healthy score', name: 'Bravo', label: 'Healthy*' },
    { case: 'leaves a full score as the bare band', name: 'Charlie', label: 'Excellent' },
    { case: 'shows Unavailable for an unscored project', name: 'Delta', label: 'Unavailable' },
    { case: 'never marks Unavailable, even with a covered count of 2', name: 'Echo', label: 'Unavailable' },
  ])('healthLabelFor $case', ({ name, label }) => {
    const project = PROJECTS.find((p) => p.name === name) as OrgLensProject;

    expect(component['healthLabelFor'](project)).toBe(label);
  });

  it('healthLabelFor never marks an out-of-enum band, even with a covered count of 2', () => {
    expect(component['healthLabelFor'](makeProject('Foxtrot', { health: 'bogus' as never, healthCoveredCategoryCount: 2 }))).toBe('Unavailable');
  });

  it('renders the same label on the badge, and spells a partial score out in its accessible name', () => {
    expect(badge('alpha').textContent?.trim()).toBe('Concerning*');
    expect(badge('alpha').getAttribute('aria-label')).toBe(
      'Health: Concerning, partial score (21/60). Maintainer Health -/40, Security & Supply Chain 12/35, Development Activity 9/25.'
    );
    expect(badge('charlie').textContent?.trim()).toBe('Excellent');
    expect(badge('charlie').getAttribute('aria-label')).toBe(
      'Health: Excellent (88/100). Maintainer Health 35/40, Security & Supply Chain 30/35, Development Activity 23/25.'
    );
    ['delta', 'echo'].forEach((slug) => {
      expect(badge(slug).textContent?.trim()).toBe('Unavailable');
      expect(badge(slug).getAttribute('aria-label')).toBe('Health: Unavailable.');
    });
  });

  it('exports the badge label in the Health Score column', async () => {
    const exported = await exportedHealthByProject();

    expect(exported).toEqual({ Alpha: 'Concerning*', Bravo: 'Healthy*', Charlie: 'Excellent', Delta: 'Unavailable', Echo: 'Unavailable' });
    expect(exported).toEqual(Object.fromEntries(PROJECTS.map((project) => [project.name, badge(project.slug).textContent?.trim()])));
  });

  it('notes that maintainer data is unavailable only when the response flags it', async () => {
    const note = (): Element | null => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="org-projects-maintainer-roles-unavailable"]');
    expect(note()).toBeNull();

    responseExtra = { maintainerRolesUnavailable: true };
    try {
      component['reload'].update((n: number) => n + 1);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(note()?.textContent).toContain('Maintainer data is currently unavailable');
      // The Employees filter still works off contributors only.
      expect(component['employeeOptions']()).toEqual([]);
    } finally {
      responseExtra = {};
    }
  });

  it('notes that team members are counted only when the response says the team-member data is unavailable', async () => {
    const note = (): Element | null => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="org-projects-team-members-unavailable"]');
    expect(note()).toBeNull();

    responseExtra = { teamMembersUnavailable: true };
    try {
      component['reload'].update((n: number) => n + 1);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(note()?.textContent).toContain(ORG_TEAM_MEMBERS_UNAVAILABLE_NOTE);
    } finally {
      responseExtra = {};
    }
  });
});

describe('OrgProjectsComponent — Employees filter', () => {
  const ORG_A = { uid: 'org-a', accountName: 'Org A' };
  const ORG_B = { uid: 'org-b', accountName: 'Org B' };
  const PROJECTS_BY_ORG: Record<string, OrgLensProject[]> = {
    [ORG_A.uid]: [
      makeProject('Alpha', { contributors: [{ id: 'p-known', name: 'Known Person', avatarUrl: '' }] }),
      makeProject('Bravo', { participants: [{ id: 'p-other', name: 'Other Person', avatarUrl: '' }] }),
      makeProject('Charlie', { foundation: { slug: 'other-foundation', name: 'Other Foundation', logoUrl: '' } }),
    ],
    [ORG_B.uid]: [makeProject('Delta', { contributors: [{ id: 'p-org-b', name: 'Org B Person', avatarUrl: '' }] }), makeProject('Echo')],
  };
  // Before the organization resolves the context holds a placeholder account with no uid, never null.
  const selectedAccount = signal<{ uid?: string; accountId?: string; accountName: string }>(ORG_A);

  let fixture: ComponentFixture<OrgProjectsComponent>;
  let component: OrgProjectsComponent;
  let router: Router;

  /** Loads the page from `url`, the way a shared deep link opens it. */
  const open = async (url: string): Promise<void> => {
    router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    fixture = TestBed.createComponent(OrgProjectsComponent);
    component = fixture.componentInstance;
    await settle();
  };

  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const rowNames = (): string[] => component['sortedProjects']().map((p) => p.name);
  const queryParams = (): Record<string, string> => router.parseUrl(router.url).queryParams;

  // Runs exportCsv() through the real downloadCsv() and returns the exported project names.
  const exportedProjectNames = async (): Promise<string[]> => {
    let csvBlob: Blob | undefined;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = ((blob: Blob) => {
      csvBlob = blob;
      return 'blob:mock-url';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = (() => undefined) as typeof URL.revokeObjectURL;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      component['exportCsv']();
    } finally {
      clickSpy.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
    if (!csvBlob) {
      throw new Error('exportCsv() did not trigger a download');
    }
    const [, ...lines] = (await csvBlob.text()).split('\r\n');
    return lines.map((line) => line.split(',')[0]);
  };

  const requestedScopes: OrgScopeFilter[] = [];
  const requestedTeamMembers: OrgTeamMembersFilter[] = [];

  beforeEach(async () => {
    requestedScopes.length = 0;
    requestedTeamMembers.length = 0;
    selectedAccount.set(ORG_A);
    await TestBed.configureTestingModule({
      imports: [OrgProjectsComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        // `selectedUrlSegment` / `isAddressedSelection` serve the real OrgLensNavigationService in the routed switch test.
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount,
            selectedUrlSegment: computed(() => selectedAccount()?.uid ?? null),
            isAddressedSelection: signal(true),
            isRollUp: signal(false),
          },
        },
        { provide: OrgRoleGrantsService, useValue: { correlationId: signal(null) } },
        { provide: OrgEditAccessService, useValue: { canEditSelected: signal(false) } },
        { provide: OrgLensViewModeService, useValue: { isEmployeeView: employeeView } },
        { provide: OrgNavigationService, useValue: { loaded: signal(true) } },
        { provide: OrgLensNavigationService, useValue: { orgLensLink: vi.fn(() => []) } },
        { provide: OrgLensOrgScopeService, useValue: { current: signal(null), retryFailedRead: () => undefined } },
        {
          provide: OrgLensProjectsService,
          useValue: {
            getWorkspaces: (accountUid: string) =>
              of({
                workspaces: [
                  {
                    id: DEFAULT_ORG_PROJECTS_WORKSPACE_ID,
                    name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME,
                    projectSlugs: PROJECTS_BY_ORG[accountUid].map((project) => project.slug),
                  },
                  // Every project but the first, so for Org A it leaves out the only project listing `p-known`.
                  { id: 'ws-rest', name: 'Rest', projectSlugs: PROJECTS_BY_ORG[accountUid].slice(1).map((project) => project.slug) },
                ],
              }),
            getProjects: (accountUid: string, accountName: string, slugs: string[], orgScope: OrgScopeFilter, teamMembers: OrgTeamMembersFilter) => {
              requestedScopes.push(orgScope);
              requestedTeamMembers.push(teamMembers);
              return of({
                orgSlug: accountUid,
                orgName: accountName,
                dataUpdatedAt: '2026-09-30T00:00:00Z',
                projects: PROJECTS_BY_ORG[accountUid].filter((project) => slugs.includes(project.slug)),
              });
            },
          },
        },
        {
          provide: OrgLensEmptyStateService,
          useValue: {
            pageState: signal(null),
            hasPageState: computed(() => false),
            pageReady: signal(true),
            settled: signal(true),
            retrying: signal(false),
            retry: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  it('shows every project with no employees selected', async () => {
    await open('/');

    expect(rowNames()).toEqual(expect.arrayContaining(['Alpha', 'Bravo', 'Charlie']));
    expect(component['totalRecords']()).toBe(3);
  });

  it('matches employees on code activity only, not event participation', async () => {
    await open('/');
    expect(component['employeeOptions']().map((o: { value: string }) => o.value)).toEqual(['p-known']);

    await open('/?employees=p-other');
    expect(rowNames()).toEqual([]);
  });

  it('ignores an employees link in the all employee view: every project shows, in the table and the CSV, and the selection is cleared from the URL', async () => {
    employeeView.set(true);
    await open('/?employees=p-known');

    expect(rowNames()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(await exportedProjectNames()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    await settle();
    expect(queryParams()['employees']).toBeUndefined();
  });

  it('opens a link with only an unknown employee on the explained empty state, with Export disabled', async () => {
    await open('/?employees=p-unknown');

    expect(rowNames()).toEqual([]);
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('No results for filters');
    expect(page.querySelector('[data-testid="org-projects-export-csv"] button')?.hasAttribute('disabled')).toBe(true);
  });

  it('opens a link with a known and an unknown employee on the known person’s projects only, in the table and the CSV', async () => {
    await open('/?employees=p-known,p-unknown');

    expect(rowNames()).toEqual(['Alpha']);
    expect(await exportedProjectNames()).toEqual(['Alpha']);
  });

  it('offers an unknown selected employee under their id so the picker can show and remove them', async () => {
    await open('/?employees=p-known,p-unknown');

    expect(component['employeeOptions']()).toEqual(expect.arrayContaining([{ value: 'p-unknown', label: 'p-unknown' }]));

    component['filterForm'].controls.employees.setValue(['p-known']);
    await settle();

    expect(component['employeeOptions']()).not.toContainEqual(expect.objectContaining({ value: 'p-unknown' }));
    expect(queryParams()['employees']).toBe('p-known');
  });

  it('keeps the last-seen name of a selected employee the current workspace does not list', async () => {
    await open('/?employees=p-known');

    component['selectWorkspace']('ws-rest');
    await settle();

    expect(rowNames()).toEqual([]);
    expect(component['employeeOptions']()).toContainEqual({ value: 'p-known', label: 'Known Person' });
  });

  // The org selector switches the account, then re-addresses the page through the real navigation service.
  it.each([
    { mount: 'legacy', url: '/company/projects?employees=p-known&utm_source=x' },
    { mount: 'organization-addressed', url: '/company/org-a/projects?employees=p-known&utm_source=x' },
  ])('strips ?employees= when switching company from the $mount address, and shows the new org’s projects', async ({ url }) => {
    TestBed.overrideProvider(OrgLensNavigationService, { useFactory: () => new OrgLensNavigationService() });
    TestBed.inject(Router).resetConfig([
      { path: 'company/projects', component: OrgProjectsComponent },
      { path: 'company/:orgSegment/projects', component: OrgProjectsComponent },
    ]);
    const harness = await RouterTestingHarness.create(url);
    router = TestBed.inject(Router);
    let page = harness.routeDebugElement?.componentInstance as OrgProjectsComponent;
    expect(page['sortedProjects']().map((p) => p.name)).toEqual(['Alpha']);

    selectedAccount.set(ORG_B);
    TestBed.inject(OrgLensNavigationService).navigateToSelectedOrg('switch');
    await harness.fixture.whenStable();
    harness.detectChanges();
    await harness.fixture.whenStable();

    // The legacy address re-mounts the page under the addressed route, so read the instance again.
    page = harness.routeDebugElement?.componentInstance as OrgProjectsComponent;
    expect(router.url).toBe('/company/org-b/projects?utm_source=x');
    expect(page['filterForm'].controls.employees.value).toEqual([]);
    const names = page['sortedProjects']().map((p) => p.name);
    expect(names.sort()).toEqual(['Delta', 'Echo']);
  });

  it('clears the Employees selection, in the form and the URL, when the organization changes', async () => {
    await open('/?employees=p-known');
    expect(rowNames()).toEqual(['Alpha']);

    selectedAccount.set(ORG_B);
    await settle();

    expect(component['filterForm'].controls.employees.value).toEqual([]);
    expect(queryParams()['employees']).toBeUndefined();
    expect(rowNames()).toEqual(expect.arrayContaining(['Delta', 'Echo']));
  });

  it('does not restore the selection on Back across an organization switch', async () => {
    await open('/?employees=p-known');
    selectedAccount.set(ORG_B);
    await settle();

    // Back: the router returns to org A's pre-switch entry, still carrying its `?employees=`.
    await router.navigateByUrl('/?employees=p-known');
    selectedAccount.set(ORG_A);
    await settle();

    expect(component['filterForm'].controls.employees.value).toEqual([]);
    expect(queryParams()['employees']).toBeUndefined();
    expect(rowNames()).toEqual(expect.arrayContaining(['Alpha', 'Bravo', 'Charlie']));
  });

  it('keeps a deep-linked selection when the organization resolves after the page starts', async () => {
    selectedAccount.set({ accountId: '', accountName: '' });
    await open('/?employees=p-known');

    selectedAccount.set(ORG_A);
    await settle();

    expect(component['filterForm'].controls.employees.value).toEqual(['p-known']);
    expect(queryParams()['employees']).toBe('p-known');
    expect(rowNames()).toEqual(['Alpha']);
  });

  it.each([
    { case: 'writes a filter change once the pending navigation settles', destroy: false },
    { case: 'drops a filter change still waiting on a navigation when the page is destroyed', destroy: true },
  ])('$case', async ({ destroy }) => {
    await open('/');
    const navigate = vi.spyOn(router, 'navigate');

    const pending = router.navigateByUrl('/?elsewhere=1');
    expect(router.getCurrentNavigation()).not.toBeNull();
    component['filterForm'].controls.employees.setValue(['p-known']);
    if (destroy) fixture.destroy();
    await pending;
    await new Promise((resolve) => setTimeout(resolve));

    if (destroy) {
      expect(navigate).not.toHaveBeenCalled();
    } else {
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(queryParams()).toEqual({ elsewhere: '1', employees: 'p-known' });
    }
  });

  it('Reset filters clears the employees, foundation, workspace and page params from the URL in one go', async () => {
    await open('/?employees=p-unknown&foundation=cncf&workspace=ws-gone&page=2');

    component['resetFilters']();
    await settle();

    expect(queryParams()).toEqual({});
    expect(component['filterForm'].getRawValue().employees).toEqual([]);
    expect(rowNames()).toEqual(expect.arrayContaining(['Alpha', 'Bravo', 'Charlie']));
  });

  // lfx-self-serve-ops#1219 — a project's detail links keep All related organizations picked on another page.
  it('carries ?orgScope=all onto the project detail and contributors-drawer links, and nothing at the default', async () => {
    await open('/?orgScope=all');
    expect(component['projectDetailQueryParams']()).toEqual({ orgScope: 'all' });
    expect(component['contributorsDrawerQueryParams']()).toEqual({ orgScope: 'all', card: 'contributors' });
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('a[aria-label="View Alpha project detail"]');
    expect(link?.getAttribute('href')).toContain('orgScope=all');

    await router.navigateByUrl('/?orgScope=insights');
    await settle();
    expect(component['projectDetailQueryParams']()).toEqual({});
  });

  it('asks for the scope in the address, re-reads on a pick, and says the pick changes the Contributors column only', async () => {
    await open('/');
    expect(requestedScopes.at(-1)).toBe('insights');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-test="org-projects-org-scope-filter"]')).not.toBeNull();
    expect(component['orgScopeNote']()).toBe(ORG_SCOPE_PROJECTS_NOTE);

    component['scopeForm'].controls.orgScope.setValue('all');
    await settle();
    expect(requestedScopes.at(-1)).toBe('all');
    expect(router.url).toContain('orgScope=all');

    await router.navigateByUrl('/?orgScope=insights');
    await settle();
    expect(requestedScopes.at(-1)).toBe('insights');
  });

  it('starts again on page 1 when the organization scope is picked, keeping the Employees filter', async () => {
    await open('/?employees=p-known&page=2');

    component['scopeForm'].controls.orgScope.setValue('all');
    await settle();

    expect(queryParams()).toEqual({ employees: 'p-known', orgScope: 'all' });
  });

  // lfx-self-serve#4735: the organization scope sits behind "More filters".
  it('keeps the organization scope behind More filters, counted from the address, and Reset filters clears it', async () => {
    await open('/?orgScope=all&employees=p-known');
    const el = fixture.nativeElement as HTMLElement;
    const toggle = (): HTMLButtonElement => el.querySelector('[data-testid="org-projects-more-filters-toggle"]')!;
    const panel = (): HTMLElement => el.querySelector('#org-projects-more-filters')!;

    expect(panel().classList).toContain('hidden');
    expect(panel().querySelector('[data-test="org-projects-org-scope-filter"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-projects-toolbar"] [data-test="org-projects-org-scope-filter"]')).toBeNull();
    expect(toggle().getAttribute('aria-controls')).toBe('org-projects-more-filters');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().textContent?.trim()).toBe('More filters (1)');

    toggle().click();
    await settle();
    expect(panel().classList).not.toContain('hidden');
    expect(toggle().textContent?.trim()).toBe('Fewer filters');

    component['resetFilters']();
    await settle();
    expect(queryParams()).toEqual({});
    expect(component['scopeForm'].controls.orgScope.value).toBe('insights');
    toggle().click();
    await settle();
    expect(toggle().textContent?.trim()).toBe('More filters');
  });

  // lfx-self-serve-ops#1246 — the Contributors column leaves CDP team members out by default, as People and Code Contributions.
  it('excludes team members by default, re-reads on Include with ?teamMembers=include on page 1, and drops the param back at Exclude', async () => {
    await open('/?employees=p-known&page=2');
    expect(requestedTeamMembers.at(-1)).toBe('exclude');
    expect(component['scopeForm'].controls.teamMembers.value).toBe('exclude');
    expect(component['teamMembersTooltip']).toBe(ORG_TEAM_MEMBERS_PROJECTS_TOOLTIP);
    expect(component['contributorsTooltip']).toBe(ORG_PROJECTS_CONTRIBUTORS_TOOLTIP);
    expect(ORG_PROJECTS_CONTRIBUTORS_TOOLTIP).toContain('excluded by default');

    component['scopeForm'].controls.teamMembers.setValue('include');
    await settle();
    expect(requestedTeamMembers.at(-1)).toBe('include');
    expect(queryParams()).toEqual({ employees: 'p-known', teamMembers: 'include' });

    component['scopeForm'].controls.teamMembers.setValue('exclude');
    await settle();
    expect(requestedTeamMembers.at(-1)).toBe('exclude');
    expect(queryParams()).toEqual({ employees: 'p-known' });
  });

  it('reads ?teamMembers=include from a shared link and follows a query-only navigation', async () => {
    await open('/?teamMembers=include');
    expect(component['scopeForm'].controls.teamMembers.value).toBe('include');
    expect(requestedTeamMembers.at(-1)).toBe('include');

    await router.navigateByUrl('/');
    await settle();
    expect(component['scopeForm'].controls.teamMembers.value).toBe('exclude');
    expect(requestedTeamMembers.at(-1)).toBe('exclude');
  });

  it('keeps team members behind More filters, counted with the organization scope, and Reset filters clears both', async () => {
    await open('/?teamMembers=include&orgScope=all');
    const el = fixture.nativeElement as HTMLElement;
    const toggle = (): HTMLButtonElement => el.querySelector('[data-testid="org-projects-more-filters-toggle"]')!;
    const panel = (): HTMLElement => el.querySelector('#org-projects-more-filters')!;

    expect(panel().querySelector('[data-test="org-projects-team-members-filter"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-projects-toolbar"] [data-test="org-projects-team-members-filter"]')).toBeNull();
    expect(toggle().textContent?.trim()).toBe('More filters (2)');

    component['scopeForm'].controls.orgScope.setValue('insights');
    await settle();
    expect(toggle().textContent?.trim()).toBe('More filters (1)');

    component['resetFilters']();
    await settle();
    expect(queryParams()).toEqual({});
    expect(component['scopeForm'].controls.teamMembers.value).toBe('exclude');
    expect(toggle().textContent?.trim()).toBe('More filters');
  });
});

describe('OrgProjectsComponent — family roll-up', () => {
  const FAMILY = { uid: 'family-001Dn00000ExAmPleA', accountName: 'All Acme Companies' };
  const CLOUD = { accountId: '001Dn00000CloudAAA', name: 'Acme Cloud' };
  const LABS = { accountId: '001Dn00000LabsAAAA', name: 'Acme Labs' };
  const ROWS: OrgLensProject[] = [
    makeProject('Alpha', { organization: LABS, contributors: [{ id: 'p-1', name: 'Person One', avatarUrl: '' }], participants: [] }),
    makeProject('Alpha', { organization: CLOUD, contributors: [{ id: 'p-2', name: 'Person Two', avatarUrl: '' }] }),
    makeProject('Bravo', {
      organization: CLOUD,
      contributors: [
        { id: 'p-2', name: 'Person Two', avatarUrl: '' },
        { id: 'p-3', name: 'Person Three', avatarUrl: '' },
      ],
    }),
  ];
  const isRollUp = signal(true);
  const selectedAccount = signal<{ uid: string; accountName: string }>(FAMILY);
  const getWorkspaces = vi.fn(() =>
    of({ workspaces: [{ id: DEFAULT_ORG_PROJECTS_WORKSPACE_ID, name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME, projectSlugs: ['alpha', 'bravo'] }] })
  );
  const reads: { orgUid: string; slugs: readonly string[]; company: string | undefined }[] = [];
  let rows: OrgLensProject[] = ROWS;
  let coverage: OrgLensRollUpCoverage = { complete: true, excludedCount: 0 };
  let failRead = false;
  let scope: OrgLensOrgScope | null = null;

  let fixture: ComponentFixture<OrgProjectsComponent>;
  let component: OrgProjectsComponent;
  let router: Router;

  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const open = async (url: string): Promise<void> => {
    router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    fixture = TestBed.createComponent(OrgProjectsComponent);
    component = fixture.componentInstance;
    await settle();
  };

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const has = (testid: string): boolean => !!el().querySelector(`[data-testid="${testid}"]`);
  const rowKeys = (): string[] => component['rows']().map((row) => row.rowKey);
  const queryParams = (): Record<string, string> => router.parseUrl(router.url).queryParams;

  const exportedCsv = async (): Promise<string[][]> => {
    let csvBlob: Blob | undefined;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = ((blob: Blob) => {
      csvBlob = blob;
      return 'blob:mock-url';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = (() => undefined) as typeof URL.revokeObjectURL;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      component['exportCsv']();
    } finally {
      clickSpy.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
    if (!csvBlob) {
      throw new Error('exportCsv() did not trigger a download');
    }
    return (await csvBlob.text()).split('\r\n').map((line) => line.split(','));
  };

  beforeEach(async () => {
    isRollUp.set(true);
    selectedAccount.set(FAMILY);
    getWorkspaces.mockClear();
    reads.length = 0;
    rows = ROWS;
    coverage = { complete: true, excludedCount: 0 };
    failRead = false;
    scope = null;
    await TestBed.configureTestingModule({
      imports: [OrgProjectsComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        { provide: AccountContextService, useValue: { selectedAccount, isRollUp } },
        { provide: OrgRoleGrantsService, useValue: { correlationId: signal(null) } },
        { provide: OrgEditAccessService, useValue: { canEditSelected: signal(true) } },
        { provide: OrgLensViewModeService, useValue: { isEmployeeView: employeeView } },
        { provide: OrgNavigationService, useValue: { loaded: signal(true) } },
        { provide: OrgLensNavigationService, useValue: { orgLensLink: vi.fn((page: string, slug: string) => ['/company', FAMILY.uid, page, slug]) } },
        { provide: OrgLensOrgScopeService, useValue: { current: signal(null), getOrgScope: vi.fn(() => of(scope)), retryFailedRead: () => undefined } },
        {
          provide: OrgLensProjectsService,
          useValue: {
            getWorkspaces,
            getProjects: (
              orgUid: string,
              orgName: string,
              slugs: readonly string[],
              _orgScope: OrgScopeFilter,
              _teamMembers: OrgTeamMembersFilter,
              company?: string
            ) => {
              reads.push({ orgUid, slugs, company });
              if (failRead) return throwError(() => new Error('read failed'));
              if (slugs.length) {
                const own = rows.filter((row) => row.organization?.accountId === CLOUD.accountId).map((row) => ({ ...row, organization: undefined }));
                return of({ orgSlug: 'acme-cloud', orgName, dataUpdatedAt: '2026-12-01T00:00:00Z', projects: own });
              }
              const response: OrgLensProjectsResponse = {
                orgSlug: 'all-acme-companies',
                orgName,
                dataUpdatedAt: '2026-12-01T00:00:00Z',
                projects: rows.filter((row) => !company || row.organization?.accountId === company),
                organizations: [CLOUD, LABS],
                rollUp: coverage,
              };
              return of(response);
            },
          },
        },
        {
          provide: OrgLensEmptyStateService,
          useValue: {
            pageState: signal(null),
            hasPageState: computed(() => false),
            pageReady: signal(true),
            settled: signal(true),
            retrying: signal(false),
            retry: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  it('is offered in a family roll-up', () => {
    expect(ORG_LENS_ROLL_UP_PAGES['projects']).toBe(true);
  });

  it('reads the family once, with no saved workspaces and no project list', async () => {
    await open('/');

    expect(reads.length).toBeGreaterThan(0);
    expect(reads.every((read) => read.orgUid === FAMILY.uid && read.slugs.length === 0 && read.company === '')).toBe(true);
    expect(getWorkspaces).not.toHaveBeenCalled();
  });

  it('names the family in the title and the companies in the subtitle', async () => {
    await open('/');

    expect(el().querySelector('[data-testid="org-projects-title"]')?.textContent).toContain('Projects — All Acme Companies');
    expect(el().querySelector('[data-testid="org-projects-subtitle"]')?.textContent).toContain(ORG_PROJECTS_ROLL_UP_PAGE_DESCRIPTION);
  });

  it('lists one row per project and company, with a Company column and no Participants or row actions', async () => {
    await open('/');

    expect(rowKeys()).toEqual([`bravo-${CLOUD.accountId}`, `alpha-${CLOUD.accountId}`, `alpha-${LABS.accountId}`]);
    expect(has('org-projects-company-header')).toBe(true);
    expect(el().querySelector(`[data-testid="org-projects-company-alpha-${LABS.accountId}"]`)?.textContent?.trim()).toBe(LABS.name);
    expect(el().textContent).not.toContain('Participants');
    expect(el().querySelector('[data-testid^="org-projects-participants-"]')).toBeNull();
    expect(el().querySelector('[data-testid^="org-projects-row-menu-"]')).toBeNull();
  });

  it("opens each row's own company project detail page, leaving the roll-up", async () => {
    await open('/');

    const link = el().querySelector<HTMLAnchorElement>(`a[aria-label="View Alpha (${LABS.name}) project detail"]`);
    expect(link?.getAttribute('href')).toBe(`/${ORG_LENS_URL_ROOT}/${LABS.accountId}/projects/alpha`);
    const contributors = el().querySelector<HTMLAnchorElement>(`[data-testid="org-projects-contributors-alpha-${CLOUD.accountId}"]`);
    expect(contributors?.getAttribute('href')).toBe(`/${ORG_LENS_URL_ROOT}/${CLOUD.accountId}/projects/alpha?card=contributors`);
    expect(contributors?.getAttribute('aria-label')).toBe(`View 1 contributor for Alpha (${CLOUD.name})`);
  });

  it('hides the workspace picker and Add Project in a roll-up', async () => {
    await open('/');

    expect(has('org-projects-workspace-trigger')).toBe(false);
    expect(has('org-projects-add-project')).toBe(false);
    expect(has('org-projects-export-csv')).toBe(true);
    expect(el().querySelector('[data-test="org-projects-company-filter"]')).not.toBeNull();
    expect(component['canAddProjects']()).toBe(false);
  });

  it('shows an enabled workspace picker and Add Project on a single company page', async () => {
    isRollUp.set(false);
    selectedAccount.set({ uid: CLOUD.accountId, accountName: CLOUD.name });
    await open('/');
    await settle();

    const trigger = el().querySelector<HTMLButtonElement>('[data-testid="org-projects-workspace-trigger"]');
    expect(trigger?.disabled).toBe(false);
    expect(trigger?.textContent).toContain(DEFAULT_ORG_PROJECTS_WORKSPACE_NAME);
    expect(has('org-projects-add-project')).toBe(true);
  });

  it('breaks sort ties by project name, then company name, and sorts Company A to Z on the first click', async () => {
    await open('/?sort=name&dir=asc');
    expect(rowKeys()).toEqual([`alpha-${CLOUD.accountId}`, `alpha-${LABS.accountId}`, `bravo-${CLOUD.accountId}`]);

    component['toggleSort']('company');
    await settle();
    expect(queryParams()).toEqual({ sort: 'company', dir: 'asc' });
    expect(rowKeys()).toEqual([`alpha-${CLOUD.accountId}`, `bravo-${CLOUD.accountId}`, `alpha-${LABS.accountId}`]);

    component['toggleSort']('company');
    await settle();
    expect(queryParams()).toEqual({ sort: 'company' });
    expect(rowKeys()).toEqual([`alpha-${LABS.accountId}`, `alpha-${CLOUD.accountId}`, `bravo-${CLOUD.accountId}`]);
  });

  it('ignores a Participants sort in a roll-up, sorting by contributors instead', async () => {
    await open('/?sort=participants');

    expect(component['sortField']()).toBe('contributors');
  });

  it('sorts a leftover ascending Participants sort in a roll-up by contributors, highest first', async () => {
    await open('/?sort=participants&dir=asc');

    expect(component['sortField']()).toBe('contributors');
    expect(component['sortDir']()).toBe('desc');
    expect(rowKeys()[0]).toBe(`bravo-${CLOUD.accountId}`);
  });

  it('sorts a leftover ascending Company sort on a single company page by contributors, highest first', async () => {
    isRollUp.set(false);
    selectedAccount.set({ uid: CLOUD.accountId, accountName: CLOUD.name });
    await open('/?sort=company&dir=asc');
    await settle();

    expect(component['sortField']()).toBe('contributors');
    expect(component['sortDir']()).toBe('desc');
    expect(rowKeys()).toEqual(['bravo', 'alpha']);
  });

  it('keeps the page and leaves the other filters alone when the address switches company', async () => {
    await open('/?company=' + CLOUD.accountId + '&foundation=cncf');
    await settle();

    await router.navigateByUrl('/?company=' + LABS.accountId + '&page=2');
    await settle();
    await settle();

    expect(component['filterForm'].controls.company.value).toBe(LABS.accountId);
    expect(reads.at(-1)?.company).toBe(LABS.accountId);
    expect(queryParams()).toEqual({ company: LABS.accountId, page: '2' });
  });

  it('exports a Company column on every row and no Participants column', async () => {
    await open('/');

    const [header, ...rows] = await exportedCsv();
    expect(header).toEqual(['Project', 'Company', 'Health Score', 'Technical Influence', 'Ecosystem Influence', 'Influence Trend (1y) %', 'Our Contributors']);
    expect(rows.map((row) => [row[0], row[1], row[6]])).toEqual([
      ['Bravo', CLOUD.name, '2'],
      ['Alpha', CLOUD.name, '1'],
      ['Alpha', LABS.name, '1'],
    ]);
  });

  it("offers the family's companies and narrows the read to the one picked", async () => {
    await open('/');
    expect(component['companyOptions']().map((option) => option.value)).toEqual(['', CLOUD.accountId, LABS.accountId]);

    component['filterForm'].controls.company.setValue(LABS.accountId);
    await settle();
    await settle();

    expect(reads.at(-1)?.company).toBe(LABS.accountId);
    expect(queryParams()).toEqual({ company: LABS.accountId });
    expect(rowKeys()).toEqual([`alpha-${LABS.accountId}`]);
    expect(component['companyOptions']()).toHaveLength(3);
  });

  it('follows a query-only navigation to another company, and back to all of them', async () => {
    await open('/');

    await router.navigateByUrl('/?company=' + LABS.accountId);
    await settle();
    await settle();
    expect(component['filterForm'].controls.company.value).toBe(LABS.accountId);
    expect(reads.at(-1)?.company).toBe(LABS.accountId);
    expect(rowKeys()).toEqual([`alpha-${LABS.accountId}`]);

    await router.navigateByUrl('/');
    await settle();
    await settle();
    expect(component['filterForm'].controls.company.value).toBe('');
    expect(rowKeys()).toHaveLength(3);
  });

  it('treats a picked company with no projects as a filter miss, with Reset filters', async () => {
    rows = ROWS.filter((row) => row.organization?.accountId === CLOUD.accountId);
    await open('/?company=' + LABS.accountId);
    await settle();

    expect(reads.at(-1)?.company).toBe(LABS.accountId);
    expect(component['tableEmptyState']()).toMatchObject({ title: 'No results for filters', action: 'resetFilters' });
  });

  it('drops a Company pick from the address that is not one of the served companies', async () => {
    await open('/?company=001Dn00000OtherAAA');
    await settle();

    expect(queryParams()).toEqual({});
    expect(reads.every((read) => read.company === '')).toBe(true);
    expect(rowKeys()).toHaveLength(3);
  });

  it('shows the failed-load state without mentioning workspaces, and no rows', async () => {
    failRead = true;
    await open('/');

    const error = el().querySelector('[data-testid="org-projects-table-error"]');
    expect(error?.textContent).toContain('Something went wrong loading your projects.');
    expect(error?.textContent).toContain('Retry to load the project rows.');
    expect(error?.textContent).not.toContain('workspace');
    expect(has('org-projects-table')).toBe(false);
  });

  it('shows the no-activity empty state, not a workspace one, when the family has no projects', async () => {
    await open('/?foundation=none');
    expect(component['tableEmptyState']().title).toBe('No results for filters');
    expect(component['tableEmptyState']().subtitle).not.toContain('workspace');

    rows = [];
    component['reload'].update((n: number) => n + 1);
    await settle();

    expect(has('org-projects-empty-state')).toBe(true);
    expect(component['tableEmptyState']().title).toBe('No projects with activity yet');
    expect(component['tableEmptyState']().subtitle).not.toContain('workspace');
  });

  it('says when some companies are left out or could not all be loaded', async () => {
    await open('/');
    expect(has('org-projects-roll-up-notice')).toBe(false);

    coverage = { complete: false, excludedCount: 1 };
    component['reload'].update((n: number) => n + 1);
    await settle();

    const notice = el().querySelector('[data-testid="org-projects-roll-up-notice"]')?.textContent ?? '';
    expect(notice).toContain(ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE);
    expect(notice).toContain(ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE);
  });

  it('names the companies with no LFX Insights page in the scope note, after the Contributors-only note', async () => {
    scope = {
      accountId: FAMILY.uid,
      hasInsightsOrg: true,
      insightsOrgId: null,
      insightsOrgName: null,
      relatedOrgCount: 2,
      organizationsWithoutInsightsOrg: [LABS],
    };
    await open('/');

    expect(component['orgScopeNote']()).toBe(`${ORG_SCOPE_PROJECTS_NOTE} ${LABS.name} has no LFX Insights page, so it counts all its related companies.`);

    component['scopeForm'].controls.orgScope.setValue('all');
    await settle();
    expect(component['orgScopeNote']()).toBe(ORG_SCOPE_PROJECTS_NOTE);
  });

  it('keeps a single company page unchanged: Participants and no Company column, and a Company sort is ignored', async () => {
    isRollUp.set(false);
    selectedAccount.set({ uid: CLOUD.accountId, accountName: CLOUD.name });
    await open('/?sort=company&company=' + LABS.accountId);
    await settle();

    expect(getWorkspaces).toHaveBeenCalled();
    expect(component['sortField']()).toBe('contributors');
    expect(rowKeys()).toEqual(['bravo', 'alpha']);
    expect(has('org-projects-company-header')).toBe(false);
    expect(el().querySelector('[data-testid="org-projects-participants-alpha"]')).not.toBeNull();
    expect(queryParams()).toEqual({ sort: 'company' });
  });
});

/** Test-only subclass with no template: the CDP state assertions need the component's logic, not its DOM. */
@Component({ selector: 'lfx-org-projects-state-only', template: '' })
class StateOnlyOrgProjectsComponent extends OrgProjectsComponent {}

// A CDP company (lfx-self-serve#6610): the read-only default list, keyed by the CDP id, with no account control.
describe('OrgProjectsComponent — CDP company', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  const placeholders = (slug: string, role: string, count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: `${slug}:${role}:${index}`, name: '', avatarUrl: '' }));
  const CDP_PROJECTS: OrgLensProject[] = [
    makeProject('Alpha', { contributors: placeholders('alpha', 'contributor', 3), participants: placeholders('alpha', 'participant', 5) }),
    makeProject('Bravo', { contributors: placeholders('bravo', 'contributor', 1), participants: placeholders('bravo', 'participant', 2) }),
  ];
  const projects = signal<OrgLensProject[]>(CDP_PROJECTS);
  const getWorkspaces = vi.fn(() => of({ workspaces: [] }));
  const getProjects = vi.fn((cdpId: string, name: string) =>
    of<OrgLensProjectsResponse>({ orgSlug: cdpId, orgName: name, dataUpdatedAt: '2026-12-01T00:00:00Z', projects: projects() })
  );

  let fixture: ComponentFixture<OrgProjectsComponent>;
  let router: Router;

  /** Opens the page at `url` for the CDP company: the full render, or the empty-template subclass for state only. */
  const open = async (url: string, component: typeof OrgProjectsComponent = OrgProjectsComponent): Promise<void> => {
    router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    const cdpContext = TestBed.inject(CdpCompanyContextService);
    cdpContext.enter(CDP_ID);
    cdpContext.settle(CDP_ID, { state: 'ok', company: { cdpId: CDP_ID, name: 'Solo Co', lastActiveMonth: '2026-11', creditEligible: true }, sections: [] });
    fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const openStateOnly = (url: string): Promise<void> => open(url, StateOnlyOrgProjectsComponent);
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const has = (testid: string): boolean => !!el().querySelector(`[data-testid="${testid}"]`);

  beforeEach(async () => {
    projects.set(CDP_PROJECTS);
    getWorkspaces.mockClear();
    getProjects.mockClear();
    await TestBed.configureTestingModule({
      imports: [OrgProjectsComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        // A selected company account the caller may edit, a roll-up and the all employee view: none of it applies to a CDP company.
        { provide: AccountContextService, useValue: { selectedAccount: signal({ uid: '001Dn00000ExAmPleA', accountName: 'Acme' }), isRollUp: signal(true) } },
        { provide: OrgRoleGrantsService, useValue: { correlationId: signal(null) } },
        { provide: OrgEditAccessService, useValue: { canEditSelected: signal(true) } },
        { provide: OrgLensViewModeService, useValue: { isEmployeeView: signal(true) } },
        { provide: OrgNavigationService, useValue: { loaded: signal(false) } },
        { provide: OrgLensNavigationService, useValue: { orgLensLink: vi.fn(() => ['/company', 'acme', 'projects']) } },
        { provide: OrgLensOrgScopeService, useValue: { current: signal(null), retryFailedRead: () => undefined, getOrgScope: () => NEVER } },
        { provide: OrgLensProjectsService, useValue: { getWorkspaces, getProjects } },
        {
          // The account page-level state never replaces a CDP page: the CDP shell has already decided it renders.
          provide: OrgLensEmptyStateService,
          useValue: {
            pageState: signal<OrgLensEmptyStateName | null>('no-organization'),
            hasPageState: computed(() => true),
            pageReady: signal(false),
            settled: signal(false),
            retrying: signal(false),
            retry: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  it('reads the default list by the CDP id, with the default scope and team members, and never reads workspaces', async () => {
    await openStateOnly('/?orgScope=all&teamMembers=include');

    expect(getWorkspaces).not.toHaveBeenCalled();
    expect(getProjects).toHaveBeenCalled();
    for (const call of getProjects.mock.calls) {
      expect(call).toEqual([CDP_ID, 'Solo Co', [], 'insights', 'exclude']);
    }
    expect(fixture.componentInstance['sortedProjects']().map((project) => project.name)).toEqual(['Alpha', 'Bravo']);
  });

  it('names the CDP company in the title and renders its rows', async () => {
    await open('/');

    expect(el().querySelector('[data-testid="org-projects-title"]')?.textContent).toContain('Projects — Solo Co');
    expect(has('org-projects-table')).toBe(true);
    expect(has('org-projects-row-alpha')).toBe(true);
    expect(has('org-projects-row-bravo')).toBe(true);
  });

  it('has no workspace control, Add Project, row menu or More filters', async () => {
    await open('/');

    for (const testid of [
      'org-projects-workspace-trigger',
      'org-projects-add-project',
      'org-projects-row-menu-alpha',
      'org-projects-more-filters-toggle',
      'org-projects-more-filters',
    ]) {
      expect(has(testid), testid).toBe(false);
    }
    expect(has('org-projects-foundation-filter')).toBe(true);
    // `lfx-select` renders its `dataTest` input as `data-test`.
    for (const dataTest of ['org-projects-company-filter', 'org-projects-org-scope-filter', 'org-projects-team-members-filter']) {
      expect(el().querySelector(`[data-test="${dataTest}"]`), dataTest).toBeNull();
    }
  });

  it('shows the Employees filter disabled, with its reason, and never filters by it', async () => {
    await open('/');

    expect(has('org-projects-employee-filter')).toBe(true);
    expect(
      el().querySelector('[data-testid="org-projects-employee-filter"] .p-disabled, [data-testid="org-projects-employee-filter"] [aria-disabled="true"]')
    ).not.toBeNull();
    expect(has('org-projects-row-alpha')).toBe(true);
    expect(has('org-projects-row-bravo')).toBe(true);
  });

  it('shows the default workspace selector disabled and offers no way to add a workspace', async () => {
    await open('/');

    const trigger = el().querySelector<HTMLButtonElement>('[data-testid="org-projects-workspace-disabled"]');
    expect(trigger?.getAttribute('aria-disabled')).toBe('true');
    expect(trigger?.getAttribute('aria-label')).toBe('All Projects with Activities — Not available for non-member companies');
    expect(has('org-projects-workspace-trigger')).toBe(false);
    expect(has('org-projects-add-workspace')).toBe(false);
  });

  it('renders project names, contributors and participants as plain text, with the counts', async () => {
    await open('/');

    expect(el().querySelector('[data-testid="org-projects-row-alpha"] a')).toBeNull();
    expect(el().querySelector('[data-testid="org-projects-contributors-alpha"]')?.textContent?.trim()).toBe('3');
    expect(el().querySelector('[data-testid="org-projects-participants-alpha"]')?.textContent?.trim()).toBe('5');
  });

  it('ignores and clears an Employees selection that arrived by link', async () => {
    await openStateOnly('/?employees=alpha:contributor:0');

    expect(fixture.componentInstance['sortedProjects']().map((project) => project.name)).toEqual(['Alpha', 'Bravo']);
    await fixture.whenStable();
    expect(fixture.componentInstance['filterForm'].controls.employees.value).toEqual([]);
    expect(router.parseUrl(router.url).queryParams['employees']).toBeUndefined();
  });

  it('says when the company has no project with activity, with nothing to add', async () => {
    projects.set([]);
    await open('/');

    const empty = el().querySelector('[data-testid="org-projects-empty-state"]');
    expect(empty?.textContent).toContain('No projects with activity yet');
    expect(empty?.textContent).toContain('Linux Foundation projects will appear here once this company has activity in them.');
    expect(empty?.textContent).not.toMatch(/Add Project|workspace/i);
  });
});

describe('OrgProjectsComponent — editing the synthetic default workspace (lfx-self-serve#6681)', () => {
  const ACCOUNT = { uid: '001Dn00000ExAmPleA', accountName: 'Acme' };
  const OTHER_ACCOUNT = { uid: '001Dn00000OtHeRb', accountName: 'Other' };
  const REAL_ID = 'ws-real-uuid';
  const selectedAccount = signal(ACCOUNT);
  const removeProjectFromWorkspace = vi.fn();
  let fixture: ComponentFixture<OrgProjectsComponent>;

  beforeEach(async () => {
    selectedAccount.set(ACCOUNT);
    removeProjectFromWorkspace.mockReset();
    removeProjectFromWorkspace.mockReturnValue(of({ workspace: { id: REAL_ID, name: '', projectSlugs: ['k8s'] } }));
    await TestBed.configureTestingModule({
      imports: [OrgProjectsComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        { provide: AccountContextService, useValue: { selectedAccount, isRollUp: signal(false) } },
        { provide: OrgRoleGrantsService, useValue: { correlationId: signal(null) } },
        { provide: OrgEditAccessService, useValue: { canEditSelected: signal(true) } },
        { provide: OrgLensViewModeService, useValue: { isEmployeeView: employeeView } },
        { provide: OrgNavigationService, useValue: { loaded: signal(true) } },
        { provide: OrgLensNavigationService, useValue: { orgLensLink: vi.fn(() => []) } },
        { provide: OrgLensOrgScopeService, useValue: { current: signal(null), getOrgScope: vi.fn(() => of(null)), retryFailedRead: () => undefined } },
        {
          provide: OrgLensProjectsService,
          useValue: {
            getWorkspaces: () =>
              of({ workspaces: [{ id: DEFAULT_ORG_PROJECTS_WORKSPACE_ID, name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME, projectSlugs: ['k8s', 'envoy'] }] }),
            getProjects: () => NEVER,
            removeProjectFromWorkspace,
          },
        },
        {
          provide: OrgLensEmptyStateService,
          useValue: {
            pageState: signal(null),
            hasPageState: computed(() => false),
            pageReady: signal(true),
            settled: signal(true),
            retrying: signal(false),
            retry: vi.fn(),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OrgProjectsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('sends the real workspace id on the next edit once the server answered with it', async () => {
    const component = fixture.componentInstance as unknown as { hideFromWorkspace(slug: string): Promise<void> };

    await component.hideFromWorkspace('envoy');
    await component.hideFromWorkspace('k8s');

    expect(removeProjectFromWorkspace.mock.calls.map((call) => call[1])).toEqual([DEFAULT_ORG_PROJECTS_WORKSPACE_ID, REAL_ID]);
  });

  it('applies a second hide that started before the first swapped the synthetic default for its real id', async () => {
    removeProjectFromWorkspace
      .mockReturnValueOnce(of({ workspace: { id: REAL_ID, name: '', projectSlugs: ['k8s'] } }))
      .mockReturnValueOnce(of({ workspace: { id: REAL_ID, name: '', projectSlugs: [] } }));
    const component = fixture.componentInstance as unknown as {
      hideFromWorkspace(slug: string): Promise<void>;
      workspaces: () => { id: string; name: string; projectSlugs: string[] }[];
    };

    const first = component.hideFromWorkspace('envoy');
    const second = component.hideFromWorkspace('k8s');
    await Promise.all([first, second]);

    const canonical = component.workspaces().filter((item) => item.name === DEFAULT_ORG_PROJECTS_WORKSPACE_NAME);
    expect(canonical).toHaveLength(1);
    expect(canonical[0].id).toBe(REAL_ID);
    expect(canonical[0].projectSlugs).toEqual([]);
  });

  it('does not merge a hide answer into the company the writer switched to', async () => {
    const answer = new Subject<{ workspace: { id: string; name: string; projectSlugs: string[] } }>();
    removeProjectFromWorkspace.mockReturnValueOnce(answer.asObservable());
    const component = fixture.componentInstance as unknown as {
      hideFromWorkspace(slug: string): Promise<void>;
      workspaces: () => { id: string; name: string; projectSlugs: string[] }[];
    };

    const pending = component.hideFromWorkspace('envoy');
    selectedAccount.set(OTHER_ACCOUNT);
    answer.next({ workspace: { id: REAL_ID, name: '', projectSlugs: ['k8s'] } });
    answer.complete();
    await pending;

    const canonical = component.workspaces().filter((item) => item.name === DEFAULT_ORG_PROJECTS_WORKSPACE_NAME);
    expect(canonical[0].id).toBe(DEFAULT_ORG_PROJECTS_WORKSPACE_ID);
  });
});
