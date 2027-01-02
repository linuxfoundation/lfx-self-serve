// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  AKRITES_ENABLED_FLAG,
  COMMITTEE_LABEL,
  FORMATION_ENABLED_FLAG,
  MAILING_LIST_LABEL,
  MARKETING_OS_NATIVE_FLAG,
  MKTG_OS_AGENTS_ENABLED_FLAG,
  MKTG_OS_AGENTS_LABEL,
  CF_ORG_DONATIONS_FLAG,
  ORG_LENS_AUDIT_LOG_FLAG,
  MARKETING_OPS_FGA_ENABLED_FLAG,
  ORG_LENS_EMPLOYEE_VIEW_HIDDEN_PAGES,
} from '@lfx-one/shared/constants';
import { CdpCompanyNavContext, Lens, SidebarMenuItem } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { AnalyticsService } from '@services/analytics.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { ProjectApplicationService } from '@services/project-application.service';
import { LensService } from '@services/lens.service';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { SocialListeningService } from '@services/social-listening.service';
import { UserService } from '@services/user.service';
import { WriterGrantsService } from '@services/writer-grants.service';
import { Observable, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SidebarNavService } from './sidebar-nav.service';

describe('SidebarNavService', () => {
  const activeLens = signal<Lens>('foundation');
  // The mobile drawer's previewed lens (#4208); the menu follows it while set, otherwise the active lens.
  const menuLensPreview = signal<Lens | null>(null);
  const mktgOsEnabled = signal(false);
  const marketingOsNativeEnabled = signal(false);
  const marketingOsPending = signal(0);
  const workspace = signal<{ project: { uid: string }; role: string; features: { modelSettings: boolean; playbooks?: boolean; spaces?: boolean } } | null>(
    null
  );
  const menuAccess = vi.fn<() => Observable<{ admin: boolean; plans: boolean; playbooks: boolean; spaces: boolean }>>(() =>
    of({ admin: false, plans: false, playbooks: false, spaces: false })
  );
  const cfOrgDonationsEnabled = signal(false);
  const orgAuditLogEnabled = signal(false);
  const lfStaff = signal(false);
  const impersonating = signal(false);
  const orgSegment = signal<string | null>(null);
  // Null off CDP routes, which is every test but the CDP navigation one.
  const cdpContext = signal<CdpCompanyNavContext | null>(null);
  const akritesEnabled = signal(false);
  const easyclaMenuEntryVisible = signal(false);
  const formationEnabled = signal(false);
  const activeProjectStage = signal<string | null>(null);
  const activeProjectStageResolved = signal(true);
  const hasFullFoundationAccess = signal(true);
  const currentPersona = signal('executive-director');
  const personaProjects = signal<Record<string, { projectUid: string; projectSlug: string; projectName: string | null }[]>>({});
  const isAuditor = signal(false);
  const canWrite = signal(false);
  const selectedOrgUid = signal<string | null>(null);
  const employeeViewOrgUids = signal<ReadonlySet<string>>(new Set());
  const orgWriterSet = signal(new Set<string>());
  const orgAuditorSet = signal(new Set<string>());
  const orgStaff = signal(false);
  const claManagerOrgSet = signal(new Set<string>());
  /** Settable so tests can pick the selected project. */
  const selectedProject = signal<{ slug: string } | null>(null);
  const activeProject = signal<{ uid: string; parent_uid?: string } | null>(null);
  const selectedFoundation = signal<{ slug: string } | null>(null);
  let pipelineAccess = { isFormationTeam: true, isLfStaff: false };
  const hasBoardRole = signal(false);
  const getSocialListeningAccess = vi.fn(() => of({ canView: false, reason: 'none' }));
  const personaLoaded = signal(true);
  const personaLookupFailed = signal(false);
  const marketingOpsEnabled = signal(false);
  const authenticated = signal(false);
  const writerGrantsResolved = signal(true);
  const grantsByScope = signal<ReadonlyMap<string | null, { isCampaignManager: boolean; isMarketingAuditor: boolean }>>(new Map());
  const writerLookupFailed = signal(false);
  let retrySummary = vi.fn((): Observable<void> => of(undefined));
  let refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>(() => of({}));

  const labels = (items: SidebarMenuItem[]): string[] => items.map((item) => item.label);

  const findByLink = (items: SidebarMenuItem[], routerLink: string): SidebarMenuItem | undefined => items.find((item) => item.routerLink === routerLink);

  /** The whole project-lens sidebar for a Formation-stage project (#2754, #3059, #7028), in order. */
  const formationStageLabels = ['Dashboard', 'Meetings', MAILING_LIST_LABEL.plural, COMMITTEE_LABEL.plural];

  const sectionItems = (items: SidebarMenuItem[], label: string): SidebarMenuItem[] =>
    items.find((item) => item.isSection && item.label === label)?.items ?? [];

  /** Makes the active project one the executive director directs, so the Participating companies entry shows. */
  const grantParticipatingOrgs = (): void => {
    selectedProject.set({ uid: 'p-uid', slug: 'p-slug' } as never);
    personaProjects.set({ 'executive-director': [{ projectUid: 'p-uid', projectSlug: 'p-slug', projectName: 'P' }] });
  };

  beforeEach(() => {
    activeLens.set('foundation');
    menuLensPreview.set(null);
    selectedProject.set(null);
    activeProject.set(null);
    selectedFoundation.set(null);
    pipelineAccess = { isFormationTeam: true, isLfStaff: false };
    mktgOsEnabled.set(false);
    marketingOsNativeEnabled.set(false);
    marketingOsPending.set(0);
    workspace.set(null);
    menuAccess.mockReset().mockReturnValue(of({ admin: false, plans: false, playbooks: false, spaces: false }));
    cfOrgDonationsEnabled.set(false);
    orgAuditLogEnabled.set(false);
    lfStaff.set(false);
    impersonating.set(false);
    orgSegment.set(null);
    cdpContext.set(null);
    akritesEnabled.set(false);
    easyclaMenuEntryVisible.set(false);
    formationEnabled.set(false);
    activeProjectStage.set(null);
    activeProjectStageResolved.set(true);
    hasFullFoundationAccess.set(true);
    currentPersona.set('executive-director');
    personaProjects.set({});
    isAuditor.set(false);
    canWrite.set(false);
    selectedOrgUid.set(null);
    employeeViewOrgUids.set(new Set());
    orgWriterSet.set(new Set());
    orgAuditorSet.set(new Set());
    orgStaff.set(false);
    claManagerOrgSet.set(new Set());
    hasBoardRole.set(false);
    getSocialListeningAccess.mockReset().mockReturnValue(of({ canView: false, reason: 'none' }));
    personaLoaded.set(true);
    personaLookupFailed.set(false);
    marketingOpsEnabled.set(false);
    authenticated.set(false);
    writerGrantsResolved.set(true);
    grantsByScope.set(new Map());
    writerLookupFailed.set(false);
    retrySummary = vi.fn((): Observable<void> => of(undefined));
    refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>(() => of({}));

    TestBed.configureTestingModule({
      providers: [
        SidebarNavService,
        { provide: ProjectApplicationService, useValue: { getAccessState: vi.fn(() => of(pipelineAccess)) } },
        {
          provide: FeatureFlagService,
          useValue: {
            getBooleanFlag: vi.fn((key: string) => {
              if (key === MKTG_OS_AGENTS_ENABLED_FLAG) return mktgOsEnabled;
              if (key === MARKETING_OS_NATIVE_FLAG) return marketingOsNativeEnabled;
              if (key === CF_ORG_DONATIONS_FLAG) return cfOrgDonationsEnabled;
              if (key === ORG_LENS_AUDIT_LOG_FLAG) return orgAuditLogEnabled;
              if (key === AKRITES_ENABLED_FLAG) return akritesEnabled;
              if (key === FORMATION_ENABLED_FLAG) return formationEnabled;
              if (key === MARKETING_OPS_FGA_ENABLED_FLAG) return marketingOpsEnabled;
              return signal(false);
            }),
          },
        },
        { provide: LensService, useValue: { activeLens, menuLens: computed(() => menuLensPreview() ?? activeLens()) } },
        { provide: CdpCompanyContextService, useValue: { context: cdpContext } },
        {
          provide: PersonaService,
          useValue: {
            hasBoardRole,
            isRootWriter: hasFullFoundationAccess,
            isLFStaff: lfStaff,
            canViewExecutiveDashboards: hasFullFoundationAccess,
            currentPersona,
            personaProjects,
            grantsByScope,
            marketingGrantSlug: signal(null),
            isMarketingAuditor: signal(false),
            isCampaignManager: signal(false),
            isAuditor,
            personaLoaded,
            personaLookupFailed,
            // Late-bound so a case can swap in a probe that stays in flight.
            refreshEnrichedPersonas: (force?: boolean, slug?: string) => refreshEnrichedPersonas(force, slug),
          },
        },
        {
          provide: ProjectContextService,
          useValue: {
            selectedFoundation,
            selectedProject,
            menuContext: computed(() => ((menuLensPreview() ?? activeLens()) === 'foundation' ? selectedFoundation() : selectedProject())),
            menuProject: activeProject,
            menuCanWrite: canWrite,
            menuProjectStage: activeProjectStage,
            menuProjectStageResolved: activeProjectStageResolved,
          },
        },
        {
          provide: MarketingOsSpacesService,
          useValue: { sidebar: () => ({ visible: [{ id: 'a', title: 'Forum' }], toggle: 'More (1)' }), toggle: vi.fn() },
        },
        {
          provide: MarketingOsService,
          useValue: { pendingCount: marketingOsPending, session: workspace, status: computed(() => (workspace() ? 'ready' : 'idle')), menuAccess },
        },
        { provide: UserService, useValue: { authenticated, impersonating } },
        {
          provide: WriterGrantsService,
          useValue: {
            hasWriterFoundation: signal(false),
            summaryResolved: writerGrantsResolved,
            lookupFailed: writerLookupFailed,
            retrySummary: (...args: []) => retrySummary(...args),
          },
        },
        {
          provide: AnalyticsService,
          useValue: { getFoundationProjectsDetailGrouped: vi.fn(() => of({ totalCount: 0 })) },
        },
        // Spec 050 US2: Company Lens items address the selected company. Most cases assert the tree
        // shape, so the builder is stubbed to the legacy form; `orgSegment` names a company for
        // the cases that assert the org-scoped form.
        {
          provide: OrgLensNavigationService,
          useValue: { orgLensPath: (page: string) => (orgSegment() ? `/company/${orgSegment()}/${page}` : `/company/${page}`) },
        },
        {
          provide: AccountContextService,
          useValue: {
            selectedAccount: () => ({ accountId: '', accountName: 'Acme', uid: selectedOrgUid() }),
            isRollUp: () => selectedOrgUid()?.startsWith('family-') ?? false,
          },
        },
        {
          provide: OrgRoleGrantsService,
          useValue: {
            isStaff: orgStaff,
            writerSet: orgWriterSet,
            auditorSet: orgAuditorSet,
            inheritedWriterSet: signal(new Set<string>()),
            inheritedAuditorSet: signal(new Set<string>()),
            claManagerOrgSet,
            claManagerLookupFailed: signal(false),
            lookupOutcome: signal('ok'),
            employeeViewLookupFailed: signal(false),
            employeeViewOrgUid: signal<string | null>(null),
            employeeViewOrgUids,
            fullAccessOrgUid: signal<string | null>(null),
            fullAccessOrgUids: signal<ReadonlySet<string>>(new Set()),
            noteEmployeeViewAddressed: vi.fn(),
            noteFullAccessAddressed: vi.fn(),
          },
        },
        { provide: SocialListeningService, useValue: { getAccess: getSocialListeningAccess } },
        { provide: ProjectEasyclaService, useValue: { menuEntryVisible: easyclaMenuEntryVisible } },
      ],
    });
  });

  it('builds the menu for the lens the mobile drawer previews, and returns to the active lens once the preview ends (#4208)', () => {
    const service = TestBed.inject(SidebarNavService);
    activeLens.set('me');
    const meItems = service.sidebarItems();

    menuLensPreview.set('project');
    expect(service.sidebarItems().some((item) => item.routerLink?.startsWith('/project/'))).toBe(true);
    expect(service.sidebarItems()).not.toEqual(meItems);

    menuLensPreview.set(null);
    expect(service.sidebarItems()).toEqual(meItems);
  });

  it('hides Marketing OS on foundation lens when the flag is off', () => {
    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(findByLink(items, '/foundation/mktg-os-agents')).toBeUndefined();
    expect(findByLink(items, '/project/mktg-os-agents')).toBeUndefined();
    expect(labels(items)).not.toContain(MKTG_OS_AGENTS_LABEL.nav);
  });

  it('inserts Marketing OS between Documents and Governance on foundation lens when the flag is on', () => {
    mktgOsEnabled.set(true);

    const items = TestBed.inject(SidebarNavService).sidebarItems();
    const itemLabels = labels(items);
    const documents = itemLabels.indexOf('Documents');
    const marketingOs = itemLabels.indexOf(MKTG_OS_AGENTS_LABEL.nav);
    const governance = itemLabels.indexOf('Governance');

    expect(findByLink(items, '/foundation/mktg-os-agents')).toEqual(
      expect.objectContaining({
        label: MKTG_OS_AGENTS_LABEL.nav,
        routerLink: '/foundation/mktg-os-agents',
        testId: 'sidebar-foundation-mktg-os-agents',
      })
    );
    expect(findByLink(items, '/project/mktg-os-agents')).toBeUndefined();
    expect(documents).toBeGreaterThanOrEqual(0);
    expect(marketingOs).toBe(documents + 1);
    expect(governance).toBe(marketingOs + 1);
  });

  it('still shows Marketing OS for users without full foundation sidebar access when the flag is on', () => {
    mktgOsEnabled.set(true);
    hasFullFoundationAccess.set(false);
    currentPersona.set('contributor');

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(findByLink(items, '/foundation/mktg-os-agents')).toEqual(
      expect.objectContaining({
        label: MKTG_OS_AGENTS_LABEL.nav,
        routerLink: '/foundation/mktg-os-agents',
      })
    );
    expect(labels(items)).not.toContain('Documents');
    expect(labels(items)).not.toContain('Governance');
  });

  it('keeps the project-lens Marketing OS entry after Participating companies and before Governance', () => {
    activeLens.set('project');
    grantParticipatingOrgs();
    mktgOsEnabled.set(true);

    const items = TestBed.inject(SidebarNavService).sidebarItems();
    const itemLabels = labels(items);

    expect(findByLink(items, '/project/mktg-os-agents')).toEqual(
      expect.objectContaining({
        label: MKTG_OS_AGENTS_LABEL.nav,
        routerLink: '/project/mktg-os-agents',
        testId: 'sidebar-project-mktg-os-agents',
      })
    );
    expect(findByLink(items, '/foundation/mktg-os-agents')).toBeUndefined();
    expect(itemLabels.indexOf(MKTG_OS_AGENTS_LABEL.nav)).toBe(itemLabels.indexOf('Participating companies') + 1);
    expect(itemLabels.indexOf('Governance')).toBe(itemLabels.indexOf(MKTG_OS_AGENTS_LABEL.nav) + 1);
  });

  describe('native Marketing OS section (marketing-os-native)', () => {
    const sections = (service: SidebarNavService, lens: string) => service.sidebarItems().filter((item) => item.testId === `sidebar-${lens}-marketing-os`);

    it.each(['project', 'foundation'] as const)('follows its own flag on the %s lens, independent of the built-in entry', (lens) => {
      activeLens.set(lens);
      mktgOsEnabled.set(true);
      const service = TestBed.inject(SidebarNavService);
      expect(sections(service, lens)).toEqual([]);

      marketingOsNativeEnabled.set(true);
      expect(sections(service, lens)).toEqual([
        expect.objectContaining({
          label: 'Marketing OS',
          isSection: true,
          expanded: true,
          items: [
            expect.objectContaining({ label: 'CMO Agent', icon: 'lfx-icon-cmo-agent', routerLink: `/${lens}/marketing-os/chat` }),
            expect.objectContaining({ label: 'Inbox', icon: 'fa-light fa-inbox', routerLink: `/${lens}/marketing-os/approvals` }),
            {
              label: 'Spaces',
              icon: 'fa-light fa-layer-group',
              isGroup: true,
              expanded: true,
              testId: `sidebar-${lens}-marketing-os-spaces`,
              items: [
                {
                  label: 'Brand Book',
                  icon: 'fa-light fa-file',
                  routerLink: `/${lens}/marketing-os/spaces/brand-manager`,
                  testId: `sidebar-${lens}-marketing-os-spaces-brand-manager`,
                },
              ],
            },
            expect.objectContaining({ label: 'Files', icon: 'fa-light fa-folder-open', routerLink: `/${lens}/marketing-os/files` }),
            expect.objectContaining({ label: 'Connections', icon: 'fa-light fa-plug', routerLink: `/${lens}/marketing-os/connections` }),
          ],
        }),
      ]);
      expect(findByLink(service.sidebarItems(), `/${lens}/mktg-os-agents`)).toBeDefined();

      mktgOsEnabled.set(false);
      expect(sections(service, lens)).toHaveLength(1);
      expect(findByLink(service.sidebarItems(), `/${lens}/mktg-os-agents`)).toBeUndefined();
    });

    it('shows the Admin entry only for the selected project after a positive answer, with open sessions taking precedence', () => {
      activeLens.set('project');
      authenticated.set(true);
      marketingOsNativeEnabled.set(true);
      grantParticipatingOrgs();
      const answer = new Subject<{ admin: boolean; plans: boolean; playbooks: boolean; spaces: boolean }>();
      menuAccess.mockReturnValueOnce(answer);
      const service = TestBed.inject(SidebarNavService);
      const adminItem = () => sections(service, 'project')[0].items?.find((item) => item.label === 'Admin');
      const spaces = () => sections(service, 'project')[0].items?.find((item) => item.label === 'Spaces')?.items ?? [];
      TestBed.tick();
      expect(adminItem()).toBeUndefined();
      const plans = () => findByLink(sections(service, 'project')[0].items ?? [], '/project/marketing-os/plans');
      expect(plans()).toBeUndefined();
      answer.next({ admin: true, plans: true, playbooks: true, spaces: true });
      expect(findByLink(spaces(), '/project/marketing-os/spaces/new')).toBeDefined();
      expect(findByLink(spaces(), '/project/marketing-os/spaces/playbooks')).toBeUndefined();
      expect(plans()?.label).toBe('Plans');
      expect(adminItem()?.routerLink).toBe('/project/marketing-os/admin');
      const session = { project: { uid: 'p-uid' }, role: 'admin', features: { modelSettings: true, usage: true } };
      workspace.set({ ...session, role: 'viewer' });
      expect(adminItem()).toBeUndefined();
      expect(plans()).toBeUndefined();
      workspace.set({ ...session, role: 'marketing_admin' });
      expect(adminItem()?.routerLink).toBe('/project/marketing-os/admin');
      workspace.set(session);
      expect(adminItem()?.routerLink).toBe('/project/marketing-os/admin');
      expect(findByLink(spaces(), '/project/marketing-os/spaces/new')).toBeUndefined();
      workspace.set({ ...session, features: { modelSettings: true, playbooks: true } });
      expect(findByLink(spaces(), '/project/marketing-os/spaces/new')).toBeUndefined();
      workspace.set({ ...session, features: { modelSettings: true, spaces: true } });
      expect(findByLink(spaces(), '/project/marketing-os/spaces/a')).toMatchObject({
        label: 'Forum',
        maskedActionName: 'Marketing OS open space',
      });
      expect(findByLink(spaces(), '/project/marketing-os/spaces/new')?.maskedActionName).toBeUndefined();
      expect(adminItem()).toBeDefined();
      impersonating.set(true);
      expect(adminItem()).toBeUndefined();
      impersonating.set(false);
      selectedProject.set({ uid: 'other', slug: 'other' } as never);
      expect(adminItem()).toBeUndefined();
    });

    it('shows the Inbox count only for the open project, including when previewing another menu', () => {
      activeLens.set('project');
      selectedProject.set({ uid: 'p-uid', slug: 'project' } as never);
      selectedFoundation.set({ uid: 'f-uid', slug: 'foundation' } as never);
      marketingOsNativeEnabled.set(true);
      const service = TestBed.inject(SidebarNavService);
      const inbox = () => sections(service, menuLensPreview() ?? activeLens())[0].items?.[1];
      workspace.set({ project: { uid: 'p-uid' }, role: 'admin', features: { modelSettings: false } });
      expect(inbox()?.badge).toBeUndefined();
      marketingOsPending.set(3);
      expect(inbox()).toMatchObject({ badge: '3', badgeLabel: '3 waiting for your review' });
      expect(sections(service, 'project')[0].items?.filter((item) => item.badge)).toHaveLength(1);
      menuLensPreview.set('foundation');
      expect(inbox()?.badge).toBeUndefined();
      menuLensPreview.set(null);
      expect(inbox()?.badge).toBe('3');
      workspace.set(null);
      expect(inbox()?.badge).toBeUndefined();
    });

    it('is shown once to users without full foundation sidebar access', () => {
      marketingOsNativeEnabled.set(true);
      hasFullFoundationAccess.set(false);
      currentPersona.set('contributor');
      expect(sections(TestBed.inject(SidebarNavService), 'foundation')).toHaveLength(1);
    });
  });

  it('shows Initiatives after the Documents-anchored entries on the project and foundation lenses only for writers', () => {
    const service = TestBed.inject(SidebarNavService);
    grantParticipatingOrgs();

    for (const lens of ['project', 'foundation'] as const) {
      activeLens.set(lens);

      canWrite.set(false);
      expect(findByLink(service.sidebarItems(), `/${lens}/initiatives`)).toBeUndefined();

      canWrite.set(true);
      const items = service.sidebarItems();
      const itemLabels = labels(items);
      expect(findByLink(items, `/${lens}/initiatives`)).toEqual(
        expect.objectContaining({ label: 'Crowdfunding Initiatives', testId: `sidebar-${lens}-initiatives` })
      );
      // On the project lens Participating companies sits between Documents and Initiatives.
      const anchor = lens === 'project' ? 'Participating companies' : 'Documents';
      expect(itemLabels.indexOf('Crowdfunding Initiatives')).toBe(itemLabels.indexOf(anchor) + 1);
    }
  });

  it('shows Mentorship Programs right after Crowdfunding Initiatives on the project and foundation lenses only for writers', () => {
    const service = TestBed.inject(SidebarNavService);

    for (const lens of ['project', 'foundation'] as const) {
      activeLens.set(lens);

      canWrite.set(false);
      expect(findByLink(service.sidebarItems(), `/${lens}/mentorship`)).toBeUndefined();

      canWrite.set(true);
      const items = service.sidebarItems();
      const itemLabels = labels(items);
      expect(findByLink(items, `/${lens}/mentorship`)).toEqual(
        expect.objectContaining({ label: 'Mentorship Programs', testId: `sidebar-${lens}-mentorship-programs` })
      );
      expect(itemLabels.indexOf('Mentorship Programs')).toBe(itemLabels.indexOf('Crowdfunding Initiatives') + 1);
    }
  });

  it('shows Participating companies right after Documents for an ED whose scope covers the active project, and not on the foundation lens', () => {
    const service = TestBed.inject(SidebarNavService);
    activeLens.set('project');
    canWrite.set(false);
    grantParticipatingOrgs();

    const items = service.sidebarItems();
    const itemLabels = labels(items);
    expect(findByLink(items, '/project/participating-orgs')).toEqual(
      expect.objectContaining({ label: 'Participating companies', testId: 'sidebar-project-participating-orgs' })
    );
    expect(itemLabels.indexOf('Participating companies')).toBe(itemLabels.indexOf('Documents') + 1);

    activeLens.set('foundation');
    expect(findByLink(service.sidebarItems(), '/project/participating-orgs')).toBeUndefined();
  });

  describe('project-lens EasyCLA entry (#6710)', () => {
    it('shows EasyCLA after Participating companies and before Crowdfunding Initiatives when the project allows it', () => {
      const service = TestBed.inject(SidebarNavService);
      activeLens.set('project');
      canWrite.set(true);
      grantParticipatingOrgs();
      easyclaMenuEntryVisible.set(true);

      const items = service.sidebarItems();
      const itemLabels = labels(items);
      expect(findByLink(items, '/project/easycla')).toEqual(
        expect.objectContaining({ label: 'EasyCLA', icon: 'fa-light fa-file-signature', activeOnSubpaths: true, testId: 'sidebar-project-easycla' })
      );
      expect(itemLabels.indexOf('EasyCLA')).toBe(itemLabels.indexOf('Participating companies') + 1);
      expect(itemLabels.indexOf('Crowdfunding Initiatives')).toBe(itemLabels.indexOf('EasyCLA') + 1);
    });

    it('hides EasyCLA when the project does not allow it', () => {
      activeLens.set('project');

      expect(findByLink(TestBed.inject(SidebarNavService).sidebarItems(), '/project/easycla')).toBeUndefined();
    });

    it('never shows EasyCLA outside the project lens', () => {
      const service = TestBed.inject(SidebarNavService);
      easyclaMenuEntryVisible.set(true);

      for (const lens of ['foundation', 'me'] as Lens[]) {
        activeLens.set(lens);
        expect(findByLink(service.sidebarItems(), '/project/easycla')).toBeUndefined();
      }
    });

    it('leaves EasyCLA out of a Formation-stage project’s reduced menu', () => {
      activeLens.set('project');
      formationEnabled.set(true);
      activeProjectStage.set('Formation - Engaged');
      easyclaMenuEntryVisible.set(true);

      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).toEqual(formationStageLabels);
    });
  });

  it('shows Participating companies to LF staff on any project', () => {
    activeLens.set('project');
    lfStaff.set(true);
    selectedProject.set({ uid: 'other', slug: 'other' } as never);

    expect(findByLink(TestBed.inject(SidebarNavService).sidebarItems(), '/project/participating-orgs')).toBeDefined();
  });

  it('shows Participating companies when the stored selection carries the parent foundation uid', () => {
    activeLens.set('project');
    selectedProject.set({ uid: 'child', slug: 'child', parent_uid: 'f-uid' } as never);
    personaProjects.set({ 'executive-director': [{ projectUid: 'f-uid', projectSlug: 'f', projectName: 'F' }] });

    expect(findByLink(TestBed.inject(SidebarNavService).sidebarItems(), '/project/participating-orgs')).toBeDefined();
  });

  it('shows Participating companies when only the slug matches, case-insensitively (as the BFF gate does)', () => {
    activeLens.set('project');
    selectedProject.set({ uid: 'p-uid', slug: 'p-slug' } as never);
    personaProjects.set({ 'executive-director': [{ projectUid: 'other-uid', projectSlug: 'P-Slug', projectName: 'P' }] });

    expect(findByLink(TestBed.inject(SidebarNavService).sidebarItems(), '/project/participating-orgs')).toBeDefined();
  });

  it('does not throw when the selection has no uid and no project record has been fetched', () => {
    activeLens.set('project');
    selectedProject.set({ slug: 'p-slug' } as never);
    activeProject.set(null);
    personaProjects.set({ 'executive-director': [{ projectUid: 'f-uid', projectSlug: 'f', projectName: 'F' }] });

    expect(findByLink(TestBed.inject(SidebarNavService).sidebarItems(), '/project/participating-orgs')).toBeUndefined();
  });

  it('ignores a fetched record that describes a different project (stale during a switch or a foundation preview)', () => {
    activeLens.set('project');
    selectedProject.set({ uid: 'child', slug: 'child' } as never);
    activeProject.set({ uid: 'previous', parent_uid: 'f-uid' });
    personaProjects.set({ 'executive-director': [{ projectUid: 'f-uid', projectSlug: 'f', projectName: 'F' }] });

    expect(findByLink(TestBed.inject(SidebarNavService).sidebarItems(), '/project/participating-orgs')).toBeUndefined();
  });

  it('shows Participating companies when only the fetched project record carries the parent foundation uid', () => {
    activeLens.set('project');
    selectedProject.set({ uid: 'child', slug: 'child' } as never);
    activeProject.set({ uid: 'child', parent_uid: 'f-uid' });
    personaProjects.set({ 'executive-director': [{ projectUid: 'f-uid', projectSlug: 'f', projectName: 'F' }] });

    expect(findByLink(TestBed.inject(SidebarNavService).sidebarItems(), '/project/participating-orgs')).toBeDefined();
  });

  it.each([
    [
      'an ED who directs a different foundation',
      () => personaProjects.set({ 'executive-director': [{ projectUid: 'x', projectSlug: 'x', projectName: 'X' }] }),
    ],
    ['an ED persona with no scoped projects (e.g. a root writer)', () => personaProjects.set({})],
    ['a non-ED, non-staff user', () => currentPersona.set('contributor')],
  ])('hides Participating companies from %s', (_label, setup) => {
    activeLens.set('project');
    grantParticipatingOrgs();
    setup();

    expect(findByLink(TestBed.inject(SidebarNavService).sidebarItems(), '/project/participating-orgs')).toBeUndefined();
  });

  it('keeps the full project-lens nav without Formation when the flag is off, even for a Formation-stage project', () => {
    activeLens.set('project');
    formationEnabled.set(false);
    activeProjectStage.set('Formation - Exploratory');

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(findByLink(items, '/project/formation')).toBeUndefined();
    expect(labels(items)).toEqual(expect.arrayContaining(['Dashboard', 'Meetings', 'Governance']));
  });

  it('keeps the full project-lens nav without Formation when the flag is on but the project is not in a Formation stage', () => {
    activeLens.set('project');
    formationEnabled.set(true);
    activeProjectStage.set('Active');

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(findByLink(items, '/project/formation')).toBeUndefined();
    expect(labels(items)).toEqual(expect.arrayContaining(['Dashboard', 'Meetings', 'Governance']));
  });

  it('keeps the full project-lens nav without Formation for a disengaged formation project', () => {
    activeLens.set('project');
    formationEnabled.set(true);
    activeProjectStage.set('Formation - Disengaged');

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(findByLink(items, '/project/formation')).toBeUndefined();
    expect(labels(items)).toEqual(expect.arrayContaining(['Dashboard', 'Meetings', 'Governance']));
  });

  it('reduces the project-lens nav to Dashboard, Meetings, Mailing Lists and Groups, with no formation checklist entry, when the flag is on and the project is in a Formation stage', () => {
    activeLens.set('project');
    formationEnabled.set(true);
    activeProjectStage.set('Formation - Exploratory');

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(items).toEqual([
      expect.objectContaining({ label: 'Dashboard', routerLink: '/project/overview' }),
      expect.objectContaining({ label: 'Meetings', routerLink: '/project/meetings' }),
      expect.objectContaining({ label: MAILING_LIST_LABEL.plural, routerLink: '/project/mailing-lists' }),
      expect.objectContaining({ label: COMMITTEE_LABEL.plural, routerLink: '/project/groups' }),
    ]);
  });

  it('keeps the formation-stage nav for a Formation-stage project even when every other project-lens gate is open', () => {
    activeLens.set('project');
    formationEnabled.set(true);
    activeProjectStage.set('Formation - Engaged');
    mktgOsEnabled.set(true);
    canWrite.set(true);
    currentPersona.set('executive-director');
    hasFullFoundationAccess.set(true);

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(labels(items)).toEqual(formationStageLabels);
  });

  it('renders no project-lens items while the stage is still resolving with the flag on, rather than a nav that then collapses', () => {
    activeLens.set('project');
    formationEnabled.set(true);
    activeProjectStageResolved.set(false);
    activeProjectStage.set(null);

    expect(TestBed.inject(SidebarNavService).sidebarItems()).toEqual([]);
  });

  it('keeps the full project-lens nav while the stage is still resolving when the flag is off', () => {
    activeLens.set('project');
    formationEnabled.set(false);
    activeProjectStageResolved.set(false);
    activeProjectStage.set(null);

    expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).toEqual(expect.arrayContaining(['Dashboard', 'Meetings', 'Governance']));
  });

  it('hides My Formations from the Me lens while formation-enabled is off', () => {
    activeLens.set('me');

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(findByLink(sectionItems(items, 'Engagement'), '/formations')).toBeUndefined();
    expect(findByLink(items, '/formations')).toBeUndefined();
  });

  it('appends My Formations as the last My Engagement item on the Me lens when formation-enabled is on', () => {
    activeLens.set('me');
    formationEnabled.set(true);

    const items = TestBed.inject(SidebarNavService).sidebarItems();
    const engagementLinks = sectionItems(items, 'Engagement').map((item) => item.routerLink);

    expect(findByLink(sectionItems(items, 'Engagement'), '/formations')).toEqual(
      expect.objectContaining({ label: 'Formations', routerLink: '/formations', testId: 'sidebar-my-formations' })
    );
    expect(engagementLinks[engagementLinks.length - 1]).toBe('/formations');
    expect(engagementLinks).not.toContain('/documents');
    expect(engagementLinks.indexOf('/formations')).toBe(engagementLinks.indexOf('/surveys') + 1);
    // The section gate keeps filtering independently of the new item gate.
    expect(labels(items)).not.toContain('Security');
  });

  it('shows the Mentorship section on the Me lens with no flag', () => {
    activeLens.set('me');

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    // Akrites stays off here: its section gate must not take Mentorship with it.
    expect(labels(items)).not.toContain('Security');
    expect(findByLink(sectionItems(items, 'Mentorship'), '/mentorship/admin')).toEqual(
      expect.objectContaining({ label: 'Admin', routerLink: '/mentorship/admin' })
    );
  });

  it('puts the Security section last on the Me lens when its flag is on', () => {
    activeLens.set('me');
    akritesEnabled.set(true);

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(items[items.length - 1]).toEqual(expect.objectContaining({ label: 'Security', isSection: true }));
    expect(findByLink(sectionItems(items, 'Security'), '/akrites')).toEqual(expect.objectContaining({ label: 'Akrites Program' }));
  });

  /**
   * Copilot on PR #4415. `orgLensPath` prefixes every item with the selected segment, so in
   * roll-up mode Profile linked to `/company/family-{id}/profile`, where the page asks for
   * `/api/orgs/uid/family-{id}`, the SFID validator refuses the sentinel and the caller lands on an error
   * page. Profile is single-org by definition (#4125), so it is dropped rather than re-pointed.
   */
  it('drops Company Profile in roll-up mode, and keeps every other Org Lens item', () => {
    activeLens.set('org');
    selectedOrgUid.set('family-0014100000RootAAAA');

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(labels(items)).not.toContain('Company Profile');
    expect(findByLink(items, '/company/family-0014100000RootAAAA/profile')).toBeUndefined();
    expect(labels(items)).toContain('Dashboard');
    expect(labels(items)).toContain('Memberships');
    expect(labels(sectionItems(items, 'Company Engagement'))).toContain('People');
  });

  // #5856 — the People page is hidden in the all employee view (epic #5845): no left-nav link, and the Company Engagement
  // section keeps its other pages. The full view is unchanged.
  it('drops the People nav item in the all employee view only', () => {
    activeLens.set('org');
    selectedOrgUid.set('0014100000Te2ovAAB');
    const service = TestBed.inject(SidebarNavService);

    expect(labels(sectionItems(service.sidebarItems(), 'Company Engagement'))).toContain('People');

    (TestBed.inject(OrgRoleGrantsService) as unknown as { employeeViewOrgUids: { set(uids: ReadonlySet<string>): void } }).employeeViewOrgUids.set(
      new Set(['0014100000Te2ovAAB'])
    );
    const items = service.sidebarItems();

    expect(findByLink(items, '/company/people')).toBeUndefined();
    expect(labels(sectionItems(items, 'Company Engagement'))).not.toContain('People');
    expect(labels(items)).toContain('Dashboard');
  });

  // Epic #5845 / #5859: the all employee view has no Groups link; the full view keeps it.
  it('drops the Groups link in the all employee view only', () => {
    activeLens.set('org');
    selectedOrgUid.set('0014100000Te2ovAAB');

    expect(labels(sectionItems(TestBed.inject(SidebarNavService).sidebarItems(), 'Company Engagement'))).toContain(COMMITTEE_LABEL.plural);

    employeeViewOrgUids.set(new Set(['0014100000Te2ovAAB']));

    const items = TestBed.inject(SidebarNavService).sidebarItems();
    expect(labels(sectionItems(items, 'Company Engagement'))).not.toContain(COMMITTEE_LABEL.plural);
    expect(labels(items)).toContain('Dashboard');
  });

  // EasyCLA is single-company for the same reason as Profile: a corporate CLA belongs to one
  // company, so `/company/family-{id}/easycla` could only error (#4415, Copilot).
  it('drops EasyCLA in roll-up mode', () => {
    activeLens.set('org');
    selectedOrgUid.set('family-0014100000RootAAAA');

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(labels(items)).not.toContain('EasyCLA');
    expect(findByLink(items, '/company/family-0014100000RootAAAA/easycla')).toBeUndefined();
  });

  // Epic #5845 (#5857): the all employee view hides EasyCLA entirely; the full view keeps it.
  it('drops the EasyCLA item in the all employee view and keeps it in the full view', () => {
    activeLens.set('org');
    selectedOrgUid.set('0014100000MgaAAAAA');
    const grants = TestBed.inject(OrgRoleGrantsService);

    expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).toContain('EasyCLA');

    (grants.employeeViewOrgUids as unknown as { set(uids: ReadonlySet<string>): void }).set(new Set(['0014100000MgaAAAAA']));
    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(labels(items)).not.toContain('EasyCLA');
    expect(findByLink(items, '/company/easycla')).toBeUndefined();
    expect(labels(items)).toContain('Dashboard');
  });

  // An employee who is also the company's CLA Manager keeps EasyCLA (the server admits them by their `cla-manager` scope); the other hidden pages stay hidden.
  it('keeps the EasyCLA item in the all employee view for a CLA Manager of the selected company', () => {
    activeLens.set('org');
    selectedOrgUid.set('0014100000MgaAAAAA');
    const grants = TestBed.inject(OrgRoleGrantsService);
    (grants.employeeViewOrgUids as unknown as { set(uids: ReadonlySet<string>): void }).set(new Set(['0014100000MgaAAAAA']));
    claManagerOrgSet.set(new Set(['0014100000MgaAAAAA']));

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(labels(items)).toContain('EasyCLA');
    expect(labels(items)).toContain('Dashboard');
    expect(labels(items)).not.toContain('Company Profile');
  });

  // Epic #5845: Crowdfunding is hidden entirely in the all employee view. An employee holds no writer grant, but the
  // Donations tab lists to every viewer, so the single link must be dropped by the view itself.
  it('drops the Crowdfunding link in the all employee view and keeps it for a writer in the full view', () => {
    const uid = '0014100000MgaAAAAA';
    const engagement = (): SidebarMenuItem[] => sectionItems(TestBed.inject(SidebarNavService).sidebarItems(), 'Company Engagement');
    activeLens.set('org');
    orgSegment.set('acme-inc');
    cfOrgDonationsEnabled.set(true);
    selectedOrgUid.set(uid);
    const grants = TestBed.inject(OrgRoleGrantsService);
    (grants.writerSet as unknown as { set(uids: ReadonlySet<string>): void }).set(new Set([uid]));

    expect(findByLink(engagement(), '/company/acme-inc/crowdfunding')).toBeDefined();

    (grants.writerSet as unknown as { set(uids: ReadonlySet<string>): void }).set(new Set());
    (grants.employeeViewOrgUids as unknown as { set(uids: ReadonlySet<string>): void }).set(new Set([uid]));

    expect(findByLink(engagement(), '/company/acme-inc/crowdfunding')).toBeUndefined();
  });

  // Both Crowdfunding tabs are single-company: their endpoints take one `orgUid` (#4415, Copilot).
  it('drops Crowdfunding in roll-up mode even with the flag on', () => {
    activeLens.set('org');
    cfOrgDonationsEnabled.set(true);
    selectedOrgUid.set('family-0014100000RootAAAA');

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(labels(sectionItems(items, 'Company Engagement'))).not.toContain('Crowdfunding');
  });

  it('drops Meetings, Groups and ROI Metrics in roll-up mode, closing Company Engagement on Training & Certification', () => {
    activeLens.set('org');
    orgSegment.set('family-0014100000RootAAAA');
    selectedOrgUid.set('family-0014100000RootAAAA');

    const items = TestBed.inject(SidebarNavService).sidebarItems();
    const engagement = labels(sectionItems(items, 'Company Engagement'));

    expect(findByLink(items, '/company/family-0014100000RootAAAA/memberships')).toBeDefined();
    expect(engagement).not.toContain('Meetings');
    expect(engagement).not.toContain(COMMITTEE_LABEL.plural);
    expect(engagement[engagement.length - 1]).toBe('Training & Certification');
    expect(engagement).not.toContain('ROI Metrics');
    for (const page of ['meetings', 'groups', 'roi']) {
      expect(findByLink([...items, ...sectionItems(items, 'Company Engagement')], `/company/family-0014100000RootAAAA/${page}`)).toBeUndefined();
    }
  });

  it('keeps Meetings, Groups and ROI Metrics for a concrete organization', () => {
    activeLens.set('org');
    selectedOrgUid.set('0014100000MgaAAAAA');

    const items = TestBed.inject(SidebarNavService).sidebarItems();
    const engagement = labels(sectionItems(items, 'Company Engagement'));

    expect(engagement.slice(-3)).toEqual(['Meetings', COMMITTEE_LABEL.plural, 'ROI Metrics']);
  });

  it('keeps Company Profile for a concrete organization', () => {
    activeLens.set('org');
    selectedOrgUid.set('0014100000MgaAAAAA');

    expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).toContain('Company Profile');
  });

  // Epic #5845 (#5858): the all employee view hides the company Profile page entirely.
  it('drops Company Profile in the all employee view, and keeps it for a caller who holds a grant', () => {
    activeLens.set('org');
    selectedOrgUid.set('0014100000MgaAAAAA');
    employeeViewOrgUids.set(new Set(['0014100000MgaAAAAA']));

    expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).not.toContain('Company Profile');

    orgWriterSet.set(new Set(['0014100000MgaAAAAA']));
    expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).toContain('Company Profile');
    orgWriterSet.set(new Set());
  });

  it('places EasyCLA as a top-level item directly before Company Profile, under the org-admin divider', () => {
    activeLens.set('org');

    const items = TestBed.inject(SidebarNavService).sidebarItems();
    const itemLabels = labels(items);
    const easycla = findByLink(items, '/company/easycla');

    expect(easycla).toEqual(
      expect.objectContaining({ label: 'EasyCLA', icon: 'fa-light fa-file-signature', testId: 'sidebar-org-easycla', dividerBefore: true })
    );
    expect(easycla?.isSection).toBeFalsy();
    // ROI Metrics closes Company Engagement, so the org-admin divider opens on EasyCLA right after the section (#6682).
    expect(itemLabels.indexOf('EasyCLA')).toBe(itemLabels.indexOf('Company Engagement') + 1);
    expect(itemLabels.indexOf('Company Profile')).toBe(itemLabels.indexOf('EasyCLA') + 1);
    expect(items.find((item) => item.label === 'Company Profile')?.dividerBefore).toBe(false);
    expect(labels(sectionItems(items, 'Company Engagement'))).toEqual([
      'People',
      'Code Contributions',
      'Events',
      'Training & Certification',
      'Meetings',
      COMMITTEE_LABEL.plural,
      'ROI Metrics',
    ]);
  });

  it('opts only EasyCLA into subpath highlighting across the Company Lens tree', () => {
    activeLens.set('org');

    const flatten = (items: SidebarMenuItem[]): SidebarMenuItem[] => items.flatMap((item) => [item, ...flatten(item.items ?? [])]);
    const optedIn = flatten(TestBed.inject(SidebarNavService).sidebarItems()).filter((item) => item.activeOnSubpaths);

    expect(labels(optedIn)).toEqual(['EasyCLA']);
  });

  it('aliases only EasyCLA, to the leftover /company/easycla mount, so an addressed link still highlights there', () => {
    activeLens.set('org');
    orgSegment.set('acme-inc');

    const flatten = (items: SidebarMenuItem[]): SidebarMenuItem[] => items.flatMap((item) => [item, ...flatten(item.items ?? [])]);
    const aliased = flatten(TestBed.inject(SidebarNavService).sidebarItems()).filter((item) => item.activeAliases);

    expect(aliased).toEqual([expect.objectContaining({ label: 'EasyCLA', routerLink: '/company/acme-inc/easycla', activeAliases: ['/company/easycla'] })]);
  });

  it('keeps EasyCLA directly above Company Profile, which closes the menu', () => {
    activeLens.set('org');

    const itemLabels = labels(TestBed.inject(SidebarNavService).sidebarItems());

    expect(itemLabels.indexOf('Company Profile')).toBe(itemLabels.indexOf('EasyCLA') + 1);
    expect(itemLabels[itemLabels.length - 1]).toBe('Company Profile');
  });

  describe('Audit Log', () => {
    const ORG_UID = '0014100000MgaAAAAA';

    beforeEach(() => {
      activeLens.set('org');
      orgSegment.set('acme-inc');
      selectedOrgUid.set(ORG_UID);
      orgAuditLogEnabled.set(true);
    });

    it('sits directly under Company Profile, in its group, for an Editor', () => {
      orgWriterSet.set(new Set([ORG_UID]));

      const items = TestBed.inject(SidebarNavService).sidebarItems();
      const itemLabels = labels(items);

      expect(itemLabels.indexOf('Audit Log')).toBe(itemLabels.indexOf('Company Profile') + 1);
      expect(itemLabels[itemLabels.length - 1]).toBe('Audit Log');
      expect(findByLink(items, '/company/acme-inc/audit-log')).toEqual({
        label: 'Audit Log',
        icon: 'fa-light fa-clock-rotate-left',
        routerLink: '/company/acme-inc/audit-log',
        testId: 'sidebar-org-audit-log',
      });
    });

    it('shows for a Viewer and for LF staff', () => {
      orgAuditorSet.set(new Set([ORG_UID]));
      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).toContain('Audit Log');

      orgAuditorSet.set(new Set());
      orgStaff.set(true);
      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).toContain('Audit Log');
    });

    it('stays hidden while the flag is off', () => {
      orgWriterSet.set(new Set([ORG_UID]));
      orgAuditLogEnabled.set(false);

      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).not.toContain('Audit Log');
    });

    it('stays hidden from a caller with no Editor or Viewer grant on the company, including the all employee view', () => {
      orgWriterSet.set(new Set(['0014100000OtherOrg']));
      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).not.toContain('Audit Log');

      orgWriterSet.set(new Set());
      employeeViewOrgUids.set(new Set([ORG_UID]));
      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).not.toContain('Audit Log');
    });

    it('stays hidden from LF staff while no company is selected', () => {
      orgStaff.set(true);
      selectedOrgUid.set(null);

      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).not.toContain('Audit Log');
    });

    it('stays hidden on a family roll-up, even for LF staff', () => {
      orgStaff.set(true);
      selectedOrgUid.set('family-0014100000RootAAAA');

      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).not.toContain('Audit Log');
    });
  });

  describe('a CLA-only company (M3)', () => {
    const CLA_ONLY_UID = '0014100000ClaOnlyA';

    beforeEach(() => {
      activeLens.set('org');
      orgSegment.set(CLA_ONLY_UID);
      selectedOrgUid.set(CLA_ONLY_UID);
      claManagerOrgSet.set(new Set([CLA_ONLY_UID]));
    });

    it('shows the EasyCLA item and nothing else', () => {
      const items = TestBed.inject(SidebarNavService).sidebarItems();

      expect(items).toEqual([expect.objectContaining({ label: 'EasyCLA', routerLink: `/company/${CLA_ONLY_UID}/easycla` })]);
      expect(items[0].dividerBefore).toBeFalsy();
    });

    it('keeps the full org sidebar for any other selected company', () => {
      selectedOrgUid.set('0014100000OtherOrg');

      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).toContain('Dashboard');
    });
  });

  it('addresses every Company Lens item to the selected company, ROI Metrics among them', () => {
    activeLens.set('org');
    orgSegment.set('acme-inc');

    const items = TestBed.inject(SidebarNavService).sidebarItems();
    const engagement = sectionItems(items, 'Company Engagement');
    const itemLabels = labels(items);

    expect(findByLink(items, '/company/acme-inc/overview')).toEqual(expect.objectContaining({ label: 'Dashboard' }));
    expect(findByLink(engagement, '/company/acme-inc/roi')).toEqual(expect.objectContaining({ label: 'ROI Metrics', testId: 'sidebar-org-roi' }));
    expect(findByLink(engagement, '/company/acme-inc/people')).toEqual(expect.objectContaining({ label: 'People' }));
    // Phase 2 (lfx-self-serve#2743): EasyCLA is addressed like every other Company Lens item.
    expect(findByLink(items, '/company/acme-inc/easycla')).toEqual(expect.objectContaining({ label: 'EasyCLA', testId: 'sidebar-org-easycla' }));
    const orgLinks = [...items, ...engagement].map((item) => item.routerLink).filter((link): link is string => !!link);
    expect(orgLinks.filter((link) => !link.startsWith('/company/acme-inc/'))).toEqual([]);
    expect(itemLabels[itemLabels.length - 1]).toBe('Company Profile');
    expect(itemLabels.indexOf('Company Profile')).toBe(itemLabels.indexOf('EasyCLA') + 1);
  });

  // lfx-self-serve-ops#1219: only the pages with a company scope picker carry it; the Dashboard always shows the default.
  it('carries the company scope and the team members pick to Projects, People and Code Contributions, and not to the Dashboard', () => {
    activeLens.set('org');
    orgSegment.set('acme-inc');

    const items = TestBed.inject(SidebarNavService).sidebarItems();
    const engagement = sectionItems(items, 'Company Engagement');

    expect(findByLink(items, '/company/acme-inc/overview')?.carryQueryParams).toBeUndefined();
    expect(findByLink(items, '/company/acme-inc/projects')?.carryQueryParams).toEqual(['orgScope', 'teamMembers']);
    expect(findByLink(engagement, '/company/acme-inc/people')?.carryQueryParams).toEqual(['range', 'participation', 'orgScope', 'teamMembers']);
    expect(findByLink(engagement, '/company/acme-inc/contributions')?.carryQueryParams).toEqual(['range', 'orgScope', 'teamMembers']);
  });

  // lfx-self-serve#4598: Counted by and Count carry between People and Events only; each page opts in on both ends.
  it('carries the range, Counted by and Count between People and Events, and not to Code Contributions', () => {
    activeLens.set('org');
    orgSegment.set('acme-inc');

    const engagement = sectionItems(TestBed.inject(SidebarNavService).sidebarItems(), 'Company Engagement');

    expect(findByLink(engagement, '/company/acme-inc/events')?.carryQueryParams).toEqual(['range', 'participation']);
    expect(findByLink(engagement, '/company/acme-inc/contributions')?.carryQueryParams).not.toContain('participation');
  });

  it('shows one Crowdfunding link right below Groups on the org lens for a direct writer on the selected company (#5838)', () => {
    const orgUid = '001000000000000AAA';
    activeLens.set('org');
    orgSegment.set('acme-inc');
    selectedOrgUid.set(orgUid);
    const service = TestBed.inject(SidebarNavService);

    orgWriterSet.set(new Set(['001000000000000BBB']));
    expect(findByLink(sectionItems(service.sidebarItems(), 'Company Engagement'), '/company/acme-inc/crowdfunding')).toBeUndefined();

    orgWriterSet.set(new Set([orgUid]));
    const items = service.sidebarItems();
    const engagement = sectionItems(items, 'Company Engagement');
    expect(findByLink(engagement, '/company/acme-inc/crowdfunding')).toEqual(
      expect.objectContaining({ label: 'Crowdfunding', testId: 'sidebar-org-crowdfunding' })
    );
    expect(labels(engagement).slice(-3)).toEqual([COMMITTEE_LABEL.plural, 'Crowdfunding', 'ROI Metrics']);
    expect(labels(items)).not.toContain('Crowdfunding');
    expect(labels(engagement)).not.toContain('Crowdfunding Initiatives');
    expect(labels(engagement)).not.toContain('Crowdfunding Donations');
  });

  it('shows the single Crowdfunding link with the donations flag on, without a writer grant (#415, #5838)', () => {
    activeLens.set('org');
    orgSegment.set('acme-inc');
    selectedOrgUid.set('001000000000000AAA');
    const service = TestBed.inject(SidebarNavService);

    expect(findByLink(sectionItems(service.sidebarItems(), 'Company Engagement'), '/company/acme-inc/crowdfunding')).toBeUndefined();

    cfOrgDonationsEnabled.set(true);
    const engagement = labels(sectionItems(service.sidebarItems(), 'Company Engagement'));
    expect(engagement.filter((label) => label.startsWith('Crowdfunding'))).toEqual(['Crowdfunding']);
    expect(engagement.slice(-3)).toEqual([COMMITTEE_LABEL.plural, 'Crowdfunding', 'ROI Metrics']);
  });

  // #6682: ROI Metrics is an ordinary Company Lens page, open to every caller the lens admits.
  describe('ROI Metrics', () => {
    const ROI_LINK = '/company/acme-inc/roi';

    beforeEach(() => {
      activeLens.set('org');
      orgSegment.set('acme-inc');
    });

    it('is the last row of Company Engagement, so it keeps the section row spacing, above EasyCLA', () => {
      const items = TestBed.inject(SidebarNavService).sidebarItems();
      const itemLabels = labels(items);

      expect(labels(items.filter((item) => !item.isSection))).not.toContain('ROI Metrics');
      expect(labels(sectionItems(items, 'Company Engagement')).slice(-1)).toEqual(['ROI Metrics']);
      expect(itemLabels.indexOf('EasyCLA')).toBe(itemLabels.indexOf('Company Engagement') + 1);
      expect(itemLabels.filter((label) => label.includes('Staff'))).toEqual([]);
    });

    const roiItem = (): SidebarMenuItem | undefined =>
      findByLink(sectionItems(TestBed.inject(SidebarNavService).sidebarItems(), 'Company Engagement'), ROI_LINK);

    it('is shown to a caller who is not LF staff', () => {
      expect(roiItem()).toEqual(expect.objectContaining({ label: 'ROI Metrics' }));
    });

    it('is shown to a session acting as another user', () => {
      lfStaff.set(true);
      impersonating.set(true);

      expect(roiItem()).toEqual(expect.objectContaining({ label: 'ROI Metrics' }));
    });

    it('keeps that place on a CDP company page, linked to its "no linked company account" page as EasyCLA is', () => {
      cdpContext.set({
        cdpId: 'cdp-0001',
        settled: true,
        page: {
          state: 'ok',
          company: { cdpId: 'cdp-0001', name: 'Acme Motors' },
          sections: [{ key: 'overview', state: 'on' }],
        },
      } as CdpCompanyNavContext);

      const items = TestBed.inject(SidebarNavService).sidebarItems();
      const itemLabels = labels(items);
      const roi = sectionItems(items, 'Company Engagement').find((item) => item.label === 'ROI Metrics');
      const easycla = items.find((item) => item.label === 'EasyCLA');

      expect(labels(sectionItems(items, 'Company Engagement')).slice(-1)).toEqual(['ROI Metrics']);
      expect(itemLabels.indexOf('EasyCLA')).toBe(itemLabels.indexOf('Company Engagement') + 1);
      expect(roi).toEqual(expect.objectContaining({ routerLink: '/company/cdp-0001/roi', testId: 'sidebar-cdp-roi' }));
      expect(roi?.disabled).toBeFalsy();
      expect(easycla).toEqual(expect.objectContaining({ routerLink: '/company/cdp-0001/easycla', testId: 'sidebar-cdp-easycla', dividerBefore: true }));
      expect(easycla?.disabled).toBeFalsy();
    });
  });

  // #6611: a CDP company's People page reuses the account People page.
  it('links People on a CDP company page when the page reports it on', () => {
    const cdpId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
    activeLens.set('org');
    cdpContext.set({
      cdpId,
      settled: true,
      page: {
        state: 'ok',
        company: { cdpId, name: 'Acme Motors' },
        sections: [
          { key: 'overview', state: 'on' },
          { key: 'people', state: 'on' },
        ],
      },
    } as CdpCompanyNavContext);

    const flatten = (items: SidebarMenuItem[]): SidebarMenuItem[] => items.flatMap((item) => [item, ...flatten(item.items ?? [])]);
    const people = flatten(TestBed.inject(SidebarNavService).sidebarItems()).find((item) => item.testId === 'sidebar-cdp-people');

    expect(people).toEqual(expect.objectContaining({ label: 'People', routerLink: `/company/${cdpId}/people` }));
    expect(people?.disabled).toBeFalsy();
  });

  describe('the all employee view hides Memberships (#5855)', () => {
    const MEMBERSHIPS_LINK = '/company/acme-inc/memberships';

    const itemsFor = (employeeView: boolean): SidebarMenuItem[] => {
      TestBed.overrideProvider(OrgLensViewModeService, {
        useValue: { isEmployeeView: signal(employeeView), hiddenPages: signal(employeeView ? ORG_LENS_EMPLOYEE_VIEW_HIDDEN_PAGES : []) },
      });
      activeLens.set('org');
      orgSegment.set('acme-inc');
      return TestBed.inject(SidebarNavService).sidebarItems();
    };

    it('drops the Memberships link in the employee view', () => {
      const items = itemsFor(true);

      expect(findByLink(items, MEMBERSHIPS_LINK)).toBeUndefined();
      expect(labels(items)).not.toContain('Memberships');
      expect(findByLink(items, '/company/acme-inc/overview')).toBeDefined();
    });

    it('keeps the Memberships link in the full view', () => {
      expect(findByLink(itemsFor(false), MEMBERSHIPS_LINK)).toEqual(expect.objectContaining({ label: 'Memberships' }));
    });
  });

  /** The access read feeds the nav through an effect-driven stream, so flush it before reading the items. */
  const formationItems = (): SidebarMenuItem[] => {
    authenticated.set(true);
    const service = TestBed.inject(SidebarNavService);
    service.sidebarItems();
    TestBed.tick();
    return service.sidebarItems();
  };

  it('inserts Formations between Events and Mailing Lists on foundation lens for a full-access user when the flag is on', () => {
    formationEnabled.set(true);
    selectedFoundation.set({ slug: 'tlf' });

    const items = formationItems();
    const itemLabels = labels(items);

    expect(findByLink(items, '/foundation/formations')).toEqual(
      expect.objectContaining({
        label: 'Formations',
        routerLink: '/foundation/formations',
        testId: 'sidebar-foundation-formations',
      })
    );
    expect(itemLabels.indexOf('Formations')).toBe(itemLabels.indexOf('Events') + 1);
    expect(itemLabels.indexOf('Mailing Lists')).toBe(itemLabels.indexOf('Formations') + 1);
  });

  it('still shows Formations for an auditor without full foundation sidebar access when the flag is on', () => {
    formationEnabled.set(true);
    selectedFoundation.set({ slug: 'tlf' });
    hasFullFoundationAccess.set(false);
    currentPersona.set('contributor');
    isAuditor.set(true);

    const items = formationItems();

    expect(findByLink(items, '/foundation/formations')).toEqual(
      expect.objectContaining({
        label: 'Formations',
        routerLink: '/foundation/formations',
      })
    );
    expect(labels(items)).not.toContain('Dashboard');
  });

  it('shows Formations to LF staff, who read the Pipeline', () => {
    formationEnabled.set(true);
    selectedFoundation.set({ slug: 'tlf' });
    pipelineAccess = { isFormationTeam: false, isLfStaff: true };

    expect(findByLink(formationItems(), '/foundation/formations')).toBeDefined();
  });

  it('hides Formations from an auditor outside the formation team and LF staff, who cannot see the Pipeline (#7028)', () => {
    formationEnabled.set(true);
    selectedFoundation.set({ slug: 'tlf' });
    isAuditor.set(true);
    pipelineAccess = { isFormationTeam: false, isLfStaff: false };

    expect(findByLink(formationItems(), '/foundation/formations')).toBeUndefined();
  });

  it('hides Formations on a foundation other than The Linux Foundation, even for the formation team (#7028)', () => {
    formationEnabled.set(true);
    selectedFoundation.set({ slug: 'cncf' });

    expect(findByLink(formationItems(), '/foundation/formations')).toBeUndefined();
  });

  it('hides Formations on foundation lens when the flag is off, even for an auditor', () => {
    formationEnabled.set(false);
    isAuditor.set(true);

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(findByLink(items, '/foundation/formations')).toBeUndefined();
  });

  it('hides Formations on foundation lens for a user who is neither auditor nor root-writer, even when the flag is on', () => {
    formationEnabled.set(true);
    hasFullFoundationAccess.set(false);
    currentPersona.set('contributor');
    isAuditor.set(false);

    const items = TestBed.inject(SidebarNavService).sidebarItems();

    expect(findByLink(items, '/foundation/formations')).toBeUndefined();
  });
  describe('foundation-lens Communications', () => {
    beforeEach(() => {
      activeLens.set('foundation');
      selectedFoundation.set({ slug: 'tlf' } as never);
    });

    it("points Newsletters at LFX's own page", () => {
      const items = sectionItems(TestBed.inject(SidebarNavService).sidebarItems(), 'Communications');

      expect(findByLink(items, '/foundation/newsletters')).toEqual(expect.objectContaining({ testId: 'sidebar-foundation-newsletters' }));
    });

    it('hides Communications from a non-ED without write access', () => {
      currentPersona.set('contributor');

      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).not.toContain('Communications');
    });
  });

  describe('project-lens Newsletters', () => {
    beforeEach(() => {
      activeLens.set('project');
      selectedProject.set({ slug: 'tlf' } as never);
    });

    it('lists Newsletters directly after Mailing Lists, with no Communications section', () => {
      const items = TestBed.inject(SidebarNavService).sidebarItems();
      const itemLabels = labels(items);

      expect(itemLabels).not.toContain('Communications');
      expect(itemLabels.indexOf('Newsletters')).toBe(itemLabels.indexOf(MAILING_LIST_LABEL.plural) + 1);
      expect(findByLink(items, '/project/newsletters')).toEqual(expect.objectContaining({ testId: 'sidebar-project-newsletters' }));
    });

    it('hides Newsletters from a non-ED without write access', () => {
      currentPersona.set('contributor');

      expect(labels(TestBed.inject(SidebarNavService).sidebarItems())).not.toContain('Newsletters');
    });

    it('shows Newsletters to a non-ED who has write access — the other half of the gate', () => {
      // canSeeNewsletters() is ED *or* canWrite(); every other positive case here goes through the
      // ED branch, so without this the writer half is never exercised.
      currentPersona.set('contributor');
      canWrite.set(true);

      const items = TestBed.inject(SidebarNavService).sidebarItems();

      expect(labels(items)).toContain('Newsletters');
      expect(findByLink(items, '/project/newsletters')).toBeDefined();
    });
  });

  describe('foundation-lens Metrics for group members (lfx-self-serve-ops#387)', () => {
    beforeEach(() => {
      authenticated.set(true);
      hasFullFoundationAccess.set(false);
      hasBoardRole.set(true);
      currentPersona.set('board-member');
      selectedFoundation.set({ slug: 'tlf' });
    });

    it('keeps the full Metrics section for the executive-dashboard audience without asking the access endpoint', () => {
      hasFullFoundationAccess.set(true);
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();

      expect(labels(sectionItems(service.sidebarItems(), 'Metrics'))).toEqual(['Health Metrics', 'Social Listening', 'Participating companies']);
      expect(getSocialListeningAccess).not.toHaveBeenCalled();
    });

    it('shows only Social Listening when one of the user’s groups on the foundation has the setting on', () => {
      getSocialListeningAccess.mockReturnValue(of({ canView: true, reason: 'group-member' }));
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();

      expect(getSocialListeningAccess).toHaveBeenCalledWith('tlf');
      expect(labels(sectionItems(service.sidebarItems(), 'Metrics'))).toEqual(['Social Listening']);
    });

    it('does not show Participating companies to a group member', () => {
      getSocialListeningAccess.mockReturnValue(of({ canView: true, reason: 'group-member' }));
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();

      expect(labels(sectionItems(service.sidebarItems(), 'Metrics'))).toEqual(['Social Listening']);
    });

    it('does not probe for an anonymous visitor', () => {
      authenticated.set(false);
      TestBed.inject(SidebarNavService);
      TestBed.tick();

      expect(getSocialListeningAccess).not.toHaveBeenCalled();
    });

    it('shows no Metrics section when no group grants access', () => {
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();

      expect(sectionItems(service.sidebarItems(), 'Metrics')).toEqual([]);
    });
  });

  describe('sidebarItemsPending', () => {
    it('is pending until persona detection has loaded', () => {
      personaLoaded.set(false);
      const service = TestBed.inject(SidebarNavService);

      expect(service.sidebarItemsPending()).toBe(true);
      personaLoaded.set(true);
      expect(service.sidebarItemsPending()).toBe(false);
    });

    it('waits for the writer grants on the foundation lens only', () => {
      writerGrantsResolved.set(false);
      const service = TestBed.inject(SidebarNavService);

      expect(service.sidebarItemsPending()).toBe(true);
      activeLens.set('me');
      expect(service.sidebarItemsPending()).toBe(false);
      activeLens.set('foundation');
      writerGrantsResolved.set(true);
      expect(service.sidebarItemsPending()).toBe(false);
    });

    it('reports a failed writer lookup on the foundation lens, and retry reruns it before settling', () => {
      writerLookupFailed.set(true);
      const service = TestBed.inject(SidebarNavService);

      expect(service.menuLookupFailed()).toBe(true);
      activeLens.set('me');
      expect(service.menuLookupFailed()).toBe(false);
      activeLens.set('foundation');

      const summary = new Subject<void>();
      retrySummary = vi.fn(() => summary);
      service.retryMenuLookups();
      expect(retrySummary).toHaveBeenCalledTimes(1);
      expect(service.sidebarItemsPending()).toBe(true);

      writerLookupFailed.set(false);
      summary.next();
      summary.complete();
      expect(service.sidebarItemsPending()).toBe(false);
      expect(service.menuLookupFailed()).toBe(false);
    });

    it('waits for the foundation-lens auditor probe until it settles', () => {
      const probe = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn(() => probe);
      authenticated.set(true);
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();

      expect(service.sidebarItemsPending()).toBe(true);

      probe.next({});
      probe.complete();
      expect(service.sidebarItemsPending()).toBe(false);
    });

    it('waits for the scoped marketing-grant probe of the selected foundation', () => {
      const probe = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn(() => probe);
      marketingOpsEnabled.set(true);
      authenticated.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();

      expect(service.sidebarItemsPending()).toBe(true);

      // The same stubbed probe also answers the foundation-lens auditor probe, which waits for completion.
      probe.next({});
      probe.complete();
      expect(service.sidebarItemsPending()).toBe(false);
    });

    it('reports a failed lookup, and holds the menu pending while a retry refresh runs', () => {
      personaLookupFailed.set(true);
      const service = TestBed.inject(SidebarNavService);
      expect(service.menuLookupFailed()).toBe(true);

      const retry = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn(() => retry);
      service.retryMenuLookups();
      expect(refreshEnrichedPersonas).toHaveBeenCalledTimes(1);
      expect(service.sidebarItemsPending()).toBe(true);

      // A second click while it runs doesn't stack another refresh.
      service.retryMenuLookups();
      expect(refreshEnrichedPersonas).toHaveBeenCalledTimes(1);

      personaLookupFailed.set(false);
      retry.next({});
      retry.complete();
      expect(service.sidebarItemsPending()).toBe(false);
      expect(service.menuLookupFailed()).toBe(false);
    });

    it('flags a failed scoped marketing probe on its own, and a scoped retry re-runs only the scoped request', () => {
      const firstScoped = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>((...[, slug]) => (slug ? firstScoped : of({})));
      marketingOpsEnabled.set(true);
      authenticated.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();

      // The scoped probe fails while the root lookup is fine.
      firstScoped.next(null);
      firstScoped.complete();
      expect(service.menuLookupFailed()).toBe(true);

      // The scoped answer also refreshes personas and ROOT grants, so no parallel ROOT-only request runs:
      // its ROOT-only marketing grants would otherwise land over the scoped ones.
      const scoped = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>(() => scoped);
      service.retryMenuLookups();
      expect(refreshEnrichedPersonas).toHaveBeenCalledTimes(1);
      expect(refreshEnrichedPersonas).toHaveBeenCalledWith(false, 'cncf');
      expect(service.sidebarItemsPending()).toBe(true);

      scoped.next({ error: null });
      scoped.complete();
      expect(service.sidebarItemsPending()).toBe(false);
      expect(service.menuLookupFailed()).toBe(false);
    });

    it('keeps a late retry result for a previous scope from overwriting the selected scope', () => {
      const failingCncf = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>((...[, slug]) =>
        slug === 'cncf' ? failingCncf : of({ error: null })
      );
      marketingOpsEnabled.set(true);
      authenticated.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();
      failingCncf.next(null);
      failingCncf.complete();
      expect(service.menuLookupFailed()).toBe(true);

      // Retry for cncf is still running when the user switches to aaif, whose probe succeeds.
      const retryCncf = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>((...[, slug]) =>
        slug === 'cncf' ? retryCncf : of({ error: null })
      );
      service.retryMenuLookups();
      selectedFoundation.set({ slug: 'aaif' });
      TestBed.tick();
      expect(service.menuLookupFailed()).toBe(false);

      // cncf's late failure lands — aaif stays clean.
      retryCncf.next(null);
      retryCncf.complete();
      expect(service.menuLookupFailed()).toBe(false);
    });

    it('flags a scoped probe whose answer arrived but whose grant checks could not be verified', () => {
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>((...[, slug]) =>
        slug ? of({ error: null, marketingGrantCheckFailed: true }) : of({})
      );
      marketingOpsEnabled.set(true);
      authenticated.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();
      expect(service.menuLookupFailed()).toBe(true);

      // Retry: the checks answer this time.
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>(() => of({ error: null, marketingGrantCheckFailed: false }));
      service.retryMenuLookups();
      expect(service.menuLookupFailed()).toBe(false);
    });

    it("hides the previous scope's marketing grant while the new scope's probe is in flight", () => {
      // A campaign_manager-only viewer: no ED persona, no executive dashboards.
      currentPersona.set('contributor');
      hasFullFoundationAccess.set(false);
      grantsByScope.set(new Map([['cncf', { isCampaignManager: true, isMarketingAuditor: false }]]));
      marketingOpsEnabled.set(true);
      authenticated.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();
      const showsCampaigns = (): boolean => JSON.stringify(service.sidebarItems()).includes('sidebar-marketing-campaigns');
      expect(showsCampaigns()).toBe(true);

      // Switch to aaif (no grant) while its probe is still in flight.
      const aaifProbe = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>(() => aaifProbe);
      selectedFoundation.set({ slug: 'aaif' });
      TestBed.tick();
      expect(showsCampaigns()).toBe(false);

      aaifProbe.next({ error: null });
      aaifProbe.complete();
      expect(showsCampaigns()).toBe(false);
    });

    it("keeps showing a ROOT marketing grant while the new scope's probe is in flight", () => {
      currentPersona.set('contributor');
      hasFullFoundationAccess.set(false);
      grantsByScope.set(new Map([[null, { isCampaignManager: true, isMarketingAuditor: false }]]));
      marketingOpsEnabled.set(true);
      authenticated.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();
      const showsCampaigns = (): boolean => JSON.stringify(service.sidebarItems()).includes('sidebar-marketing-campaigns');
      expect(showsCampaigns()).toBe(true);

      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>(() => new Subject<unknown>());
      selectedFoundation.set({ slug: 'aaif' });
      TestBed.tick();
      expect(showsCampaigns()).toBe(true);
    });

    it('reports a running retry only for the scope it started on', () => {
      personaLookupFailed.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      const retry = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn(() => retry);
      service.retryMenuLookups();
      expect(service.menuRetryPending()).toBe(true);

      selectedFoundation.set({ slug: 'aaif' });
      expect(service.menuRetryPending()).toBe(false);

      selectedFoundation.set({ slug: 'cncf' });
      expect(service.menuRetryPending()).toBe(true);
      retry.next({});
      retry.complete();
      expect(service.menuRetryPending()).toBe(false);
    });

    it("doesn't hold another scope's menu pending or block its retry while an older scope's retry runs", () => {
      personaLookupFailed.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      const cncfRetry = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn(() => cncfRetry);
      service.retryMenuLookups();
      expect(service.sidebarItemsPending()).toBe(true);

      // Switch to aaif: its menu isn't held by cncf's retry, and it can retry on its own.
      selectedFoundation.set({ slug: 'aaif' });
      expect(service.sidebarItemsPending()).toBe(false);
      const aaifRetry = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn(() => aaifRetry);
      service.retryMenuLookups();
      expect(refreshEnrichedPersonas).toHaveBeenCalled();
      expect(service.menuRetryPending()).toBe(true);

      // cncf's retry settles late: it must not end aaif's.
      cncfRetry.next({});
      cncfRetry.complete();
      expect(service.menuRetryPending()).toBe(true);
      aaifRetry.next({});
      aaifRetry.complete();
      expect(service.menuRetryPending()).toBe(false);
    });

    it('keeps a grant already confirmed for the scope on screen while its probe re-runs (A → B → A)', () => {
      currentPersona.set('contributor');
      hasFullFoundationAccess.set(false);
      grantsByScope.set(new Map([['cncf', { isCampaignManager: true, isMarketingAuditor: false }]]));
      marketingOpsEnabled.set(true);
      authenticated.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();
      const showsCampaigns = (): boolean => JSON.stringify(service.sidebarItems()).includes('sidebar-marketing-campaigns');
      selectedFoundation.set({ slug: 'aaif' });
      TestBed.tick();

      // Back to cncf with its probe in flight: the cached cncf grant still counts.
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>(() => new Subject<unknown>());
      selectedFoundation.set({ slug: 'cncf' });
      TestBed.tick();
      expect(showsCampaigns()).toBe(true);
    });

    it('keeps a retry pending for its own scope after another scope starts and finishes one', () => {
      personaLookupFailed.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      const cncfRetry = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn(() => cncfRetry);
      service.retryMenuLookups();

      selectedFoundation.set({ slug: 'aaif' });
      refreshEnrichedPersonas = vi.fn(() => of({}));
      service.retryMenuLookups();

      // Back on cncf: its run is still in flight, so it reads pending and a second click doesn't stack.
      selectedFoundation.set({ slug: 'cncf' });
      expect(service.menuRetryPending()).toBe(true);
      refreshEnrichedPersonas = vi.fn(() => of({}));
      service.retryMenuLookups();
      expect(refreshEnrichedPersonas).not.toHaveBeenCalled();
      cncfRetry.next({});
      cncfRetry.complete();
      expect(service.menuRetryPending()).toBe(false);
    });

    it('keeps an older retry from overwriting a newer probe for the same scope after A → B → A', () => {
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>((...[, slug]) =>
        slug === 'cncf' ? of(null) : of({ error: null })
      );
      marketingOpsEnabled.set(true);
      authenticated.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();
      expect(service.menuLookupFailed()).toBe(true);

      // Retry for cncf: its scoped probe succeeds at once, the root refresh stays pending.
      const root = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>((...[, slug]) => {
        if (!slug) return root;
        return of({ error: null });
      });
      service.retryMenuLookups();

      // cncf → aaif → cncf: the newer automatic cncf probe fails.
      selectedFoundation.set({ slug: 'aaif' });
      TestBed.tick();
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>((...[, slug]) =>
        slug === 'cncf' ? of(null) : of({ error: null })
      );
      selectedFoundation.set({ slug: 'cncf' });
      TestBed.tick();
      expect(service.menuLookupFailed()).toBe(true);

      // The older retry settles last — its success must not clear the newer failure.
      root.next({});
      root.complete();
      expect(service.menuLookupFailed()).toBe(true);
    });

    it("keeps a late successful retry for a previous scope from clearing the selected scope's failure", () => {
      const failingCncf = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>((...[, slug]) =>
        slug === 'cncf' ? failingCncf : of({ error: null })
      );
      marketingOpsEnabled.set(true);
      authenticated.set(true);
      selectedFoundation.set({ slug: 'cncf' });
      const service = TestBed.inject(SidebarNavService);
      TestBed.tick();
      failingCncf.next(null);
      failingCncf.complete();
      expect(service.menuLookupFailed()).toBe(true);

      // Retry for cncf is still running when the user switches to aaif, whose own probe fails.
      const retryCncf = new Subject<unknown>();
      refreshEnrichedPersonas = vi.fn<(force?: boolean, slug?: string) => Observable<unknown>>((...[, slug]) => {
        if (slug === 'cncf') return retryCncf;
        return slug === 'aaif' ? of(null) : of({ error: null });
      });
      service.retryMenuLookups();
      selectedFoundation.set({ slug: 'aaif' });
      TestBed.tick();
      expect(service.menuLookupFailed()).toBe(true);

      // cncf's late success lands — aaif keeps its retryable error.
      retryCncf.next({ error: null });
      retryCncf.complete();
      expect(service.menuLookupFailed()).toBe(true);
    });
  });
});
