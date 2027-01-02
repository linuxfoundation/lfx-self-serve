// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { computed, inject, Injectable, PLATFORM_ID, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  AKRITES_ENABLED_FLAG,
  CDP_COMPANY_ENGAGEMENT_SECTION_KEYS,
  CDP_COMPANY_NO_ACCOUNT_PAGES,
  CDP_COMPANY_OFF_BY_DESIGN_REASON,
  CDP_COMPANY_OFF_NAV_ITEMS,
  CDP_COMPANY_ROUTE_PREFIX,
  CDP_COMPANY_SECTION_META,
  COMMITTEE_LABEL,
  DOCUMENT_LABEL,
  FORMATION_ENABLED_FLAG,
  LF_FOUNDATION_ROOT_SLUG,
  MAILING_LIST_LABEL,
  MARKETING_OPS_FGA_ENABLED_FLAG,
  MENTORSHIP_FOUNDATION_PROGRAMS_PATH,
  MENTORSHIP_PROJECT_PROGRAMS_PATH,
  MENTORSHIP_PROJECT_PROGRAMS_TITLE,
  MARKETING_OS_LABEL,
  MARKETING_OS_NATIVE_FLAG,
  MARKETING_OS_NAV,
  MARKETING_OS_ROUTE_SEGMENT,
  MKTG_OS_AGENTS_ENABLED_FLAG,
  MKTG_OS_AGENTS_LABEL,
  ORG_EASYCLA_PATH,
  CF_ORG_DONATIONS_FLAG,
  ORG_EVENTS_PARTICIPATION_QUERY_PARAM,
  ORG_LENS_AUDIT_LOG_FLAG,
  ORG_LENS_TIME_RANGE_QUERY_PARAM,
  ORG_SCOPE_QUERY_PARAM,
  ORG_TEAM_MEMBERS_QUERY_PARAM,
  PROJECT_EASYCLA_PATH,
  SURVEY_LABEL,
  VOTE_LABEL,
} from '@lfx-one/shared/constants';
import { CdpCompanyNavItem, CdpSectionKey, MarketingOsNavPage, PersonaApiResponse, SidebarMenuItem } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { isFormationStageGate, marketingOsCanAccessAdmin, marketingOsHasPlaybooks, marketingOsHasSpaces } from '@lfx-one/shared/utils';
import { AccountContextService } from '@services/account-context.service';
import { AnalyticsService } from '@services/analytics.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { LensService } from '@services/lens.service';
import { OrgClaOnlyAccessService } from '@services/org-cla-only-access.service';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { canReadOrgAuditLog } from '../utils/org-audit-log-access.utils';
import { withoutEmployeeViewHiddenPages } from '../utils/org-lens-employee-nav.utils';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { PersonaService } from '@services/persona.service';
import { ProjectApplicationService } from '@services/project-application.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { SocialListeningService } from '@services/social-listening.service';
import { UserService } from '@services/user.service';
import { WriterGrantsService } from '@services/writer-grants.service';
import { finalize, forkJoin, map, of, startWith, switchMap, tap } from 'rxjs';

/**
 * Builds the lens-aware sidebar menu items. Extracted from MainLayoutComponent so both the main
 * layout and the docs shell can render the same lens navigation. In the docs shell the previously
 * active lens tab stays selected and no menu item is active (there is no lens route under /docs).
 */
@Injectable({
  providedIn: 'root',
})
export class SidebarNavService {
  private readonly personaService = inject(PersonaService);
  private readonly lensService = inject(LensService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly spacesService = inject(MarketingOsSpacesService);
  private readonly marketingOs = inject(MarketingOsService);
  private readonly analyticsService = inject(AnalyticsService);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly userService = inject(UserService);
  private readonly projectApplicationService = inject(ProjectApplicationService);
  private readonly writerGrantsService = inject(WriterGrantsService);
  private readonly orgLensNavigation = inject(OrgLensNavigationService);
  private readonly accountContext = inject(AccountContextService);
  private readonly orgRoleGrants = inject(OrgRoleGrantsService);
  private readonly orgClaOnlyAccess = inject(OrgClaOnlyAccessService);
  private readonly orgLensViewMode = inject(OrgLensViewModeService);
  private readonly socialListeningService = inject(SocialListeningService);
  private readonly cdpCompanyContext = inject(CdpCompanyContextService);
  private readonly projectEasycla = inject(ProjectEasyclaService);

  /** The Me lens section Formations (#2753) is appended to; matched by label because the tree is built inline. */
  private readonly meEngagementSectionLabel = 'Engagement';
  private readonly orgEngagementSectionLabel = 'Company Engagement';

  /** Dark-launch gate for the Akrites admin dashboard; hides the Security nav section when off. */
  private readonly isAkritesEnabled = this.featureFlagService.getBooleanFlag(AKRITES_ENABLED_FLAG, false);
  /** Dark-launch gate for the Marketing OS marketplace; hides the nav item on project and foundation lenses when off. */
  private readonly isMktgOsAgentsEnabled = this.featureFlagService.getBooleanFlag(MKTG_OS_AGENTS_ENABLED_FLAG, false);
  /** Dark-launch gate for the native Marketing OS page, matching `marketingOsEnabledGuard`; independent of the entry above. */
  private readonly isMarketingOsNativeEnabled = this.featureFlagService.getBooleanFlag(MARKETING_OS_NATIVE_FLAG, false);
  /** Dark-launch gate for the Org Lens Donations entry (#415), matching `cfOrgDonationsGuard`. */
  private readonly isCfOrgDonationsEnabled = this.featureFlagService.getBooleanFlag(CF_ORG_DONATIONS_FLAG, false);
  private readonly isOrgAuditLogEnabled = this.featureFlagService.getBooleanFlag(ORG_LENS_AUDIT_LOG_FLAG, false);
  /** Dual-gated with `ServerFeatureFlag.MarketingOpsFga` — unlocks Marketing nav for marketing_auditor/campaign_manager grants (LFXV2-2235/LFXV2-2236). */
  private readonly isMarketingOpsFgaEnabled = this.featureFlagService.getBooleanFlag(MARKETING_OPS_FGA_ENABLED_FLAG, false);
  /**
   * Dark-launch gate for the formation routes (GH-1958, #2753); hides the project checklist, foundation
   * queue and Me-lens My Formations nav items when off. With it on, a Formation-stage project's sidebar
   * is the checklist plus Meetings, Mailing Lists and Groups (#2754, #3059).
   */
  private readonly isFormationEnabled = this.featureFlagService.getBooleanFlag(FORMATION_ENABLED_FLAG, false);

  /**
   * True when the user has non-marketing foundation access (board role, root-writer, LF-staff, or
   * writer grant on a foundation). Marketing FGA grants alone do NOT set this flag — those users
   * still reach the foundation lens but should only see the marketing-specific nav items, not the
   * full foundation sidebar (Dashboard, Meetings, Governance, etc.).
   */
  private readonly hasFullFoundationAccess = computed(
    () =>
      this.personaService.hasBoardRole() ||
      this.personaService.isRootWriter() ||
      this.personaService.isLFStaff() ||
      this.writerGrantsService.hasWriterFoundation()
  );

  /**
   * The lens the menu is built for — the page's active lens, or the lens the mobile drawer previews (#4208). Everything
   * here shapes the menu only, so it follows the menu lens and leaves the page's lens alone.
   */
  private readonly menuLens = this.lensService.menuLens;

  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly marketingScope = computed(() => {
    const lens = this.menuLens();
    if (!this.browser || !this.isMarketingOsNativeEnabled() || !this.userService.authenticated() || this.userService.impersonating()) return '';
    if (lens !== 'project' && lens !== 'foundation') return '';
    return this.projectContextService.menuContext()?.uid ?? '';
  });
  private readonly pendingMenuScope = computed(() => {
    const uid = this.marketingScope();
    return uid && this.marketingOs.status() === 'idle' ? uid : '';
  });
  /** Outside the workspace, ask for a menu hint. Never let a previous project's answer stand in for an open session. */
  private readonly menuHint = toSignal(
    toObservable(this.pendingMenuScope).pipe(
      switchMap((uid) =>
        uid
          ? this.marketingOs.menuAccess(uid).pipe(
              map((access) => ({ ...access, uid })),
              startWith(null)
            )
          : of(null)
      )
    ),
    { initialValue: null }
  );
  private readonly menuAccess = computed(() => {
    const uid = this.marketingScope();
    if (!uid) return null;
    if (this.marketingOs.status() === 'idle') {
      const hint = this.menuHint();
      return hint?.uid === uid ? hint : null;
    }
    const session = this.marketingOs.session();
    if (this.marketingOs.status() !== 'ready' || session?.project.uid !== uid) return null;
    return {
      admin: marketingOsCanAccessAdmin(session),
      plans: session.features?.plans === true,
      playbooks: marketingOsHasPlaybooks(session),
      spaces: marketingOsHasSpaces(session),
    };
  });

  // Newsletter nav visibility: ED persona always sees it; non-ED users see it
  // when they have writer (or owner-equivalent) permission on the currently
  // active foundation/project. canWrite() is reactive to context changes.
  private readonly canSeeNewsletters: Signal<boolean> = this.initCanSeeNewsletters();

  /**
   * True when a non-ED, non-LF-Staff user can view Social Listening for the selected foundation because
   * one of their groups on it has the setting on (lfx-self-serve-ops#387).
   */
  private readonly canGroupMemberViewSocialListening: Signal<boolean> = this.initCanGroupMemberViewSocialListening();

  /**
   * Mirrors the BFF gate for the project Participating companies page so the entry is hidden, not a dead end: LF staff,
   * or an executive director with a scoped project that is the active project or its direct parent (the parent comes from the stored selection, else the fetched record for that same project). The BFF stays
   * authoritative (it walks the full ancestry), so a deeper-nested project an ED directs is hidden here rather than shown.
   */
  private readonly canSeeParticipatingOrgs: Signal<boolean> = computed(() => {
    if (this.personaService.isLFStaff()) return true;
    if (this.personaService.currentPersona() !== 'executive-director') return false;
    // The project slot, which is what the project-lens menu shows (a Projects preview reads the same slot). `menuContext()`
    // follows the route's lens instead, so it can point at the foundation while the project items are still on screen.
    const project = this.projectContextService.selectedProject();
    if (!project) return false;
    // The stored selection often carries no parent_uid; the fetched record does, but only trust it for this same project
    // (it can describe the previous project, or the foundation under a preview, while a switch is in flight).
    const fetched = this.projectContextService.menuProject();
    const parentUid = project.parent_uid || (fetched && fetched.uid === project.uid ? fetched.parent_uid : undefined);
    const scoped = this.personaService.personaProjects()['executive-director'] ?? [];
    return scoped.some(
      (scope) =>
        scope.projectUid === project.uid || (!!parentUid && scope.projectUid === parentUid) || scope.projectSlug.toLowerCase() === project.slug.toLowerCase()
    );
  });

  /** In flight while the foundation-lens auditor/root-writer probe (`foundationAuditorBootstrap`) runs. */
  private readonly foundationAuditorProbePending = signal(false);
  /**
   * Scopes whose latest marketing probe failed rather than answered, tracked apart from the root
   * lookup. Keyed by slug so a late result (a retry outliving a context switch) only touches its own
   * scope, never the one now selected.
   */
  private readonly marketingProbeFailedSlugs = signal<ReadonlySet<string>>(new Set());
  /**
   * Latest marketing probe started per scope (automatic or retry). An outcome only lands while its probe
   * is still the latest for its scope, so an older retry finishing late can't overwrite a newer result
   * for the same scope (A → B → A while A's retry is still running).
   */
  private readonly marketingProbeGenerations = new Map<string, number>();
  /**
   * `retryMenuLookups()` runs still in flight, by the menu scope (lens + selected foundation / project)
   * each started on → that run's id. Only a run's own finalizer clears its entry, so runs for several
   * scopes can overlap and an older run settling late can't end a newer one.
   */
  private readonly activeRetries = signal<ReadonlyMap<string, number>>(new Map());
  private retryRunId = 0;
  /**
   * True while a `retryMenuLookups()` run started on the scope still on screen is in flight, so its error
   * card can stay up with a busy Retry. Scoped: after a context switch the new scope's menu is neither held
   * pending by nor blocked from retrying behind a retry it didn't start.
   */
  public readonly menuRetryPending: Signal<boolean> = computed(() => this.activeRetries().has(this.menuScopeKey()));

  /**
   * True when a lookup that shapes the menu failed instead of answering — an empty menu then means
   * "couldn't check", not "no access". Retry with `retryMenuLookups()`.
   */
  public readonly menuLookupFailed: Signal<boolean> = computed(
    () =>
      this.personaService.personaLookupFailed() ||
      this.marketingProbeFailedSlugs().has(this.marketingScopeSlug()) ||
      // A foundation writer grant can be what unlocks the foundation menu (see sidebarItemsPending).
      (this.menuLens() === 'foundation' && this.writerGrantsService.lookupFailed())
  );

  /**
   * True while `sidebarItems` is empty only because what decides its shape is still loading — the
   * persona detection, the scoped marketing-grant probe, the writer-grant summary and auditor probe
   * (foundation lens), or (formation flag on) the active project's stage. Consumers that read an
   * empty list as "no access" must wait for this to clear.
   */
  public readonly sidebarItemsPending = computed((): boolean => {
    if (!this.personaService.personaLoaded()) return true;
    if (this.menuRetryPending()) return true;
    // A scoped marketing grant can be the only thing that fills the menu; wait for its probe too.
    if (this.marketingPersonaSlug() !== this.marketingScopeSlug()) return true;
    // A foundation writer grant can be what unlocks the foundation menu: wait for the writer-summary
    // lookup, which already includes inherited and global-team grants (#6419).
    if (this.menuLens() === 'foundation' && !this.writerGrantsService.summaryResolved()) return true;
    // The auditor / root-writer probe can surface the Formations item on its own.
    if (this.menuLens() === 'foundation' && this.foundationAuditorProbePending()) return true;
    return this.menuLens() === 'project' && this.isFormationEnabled() && !this.projectContextService.menuProjectStageResolved();
  });

  // Lens-aware sidebar items
  public readonly sidebarItems = computed((): SidebarMenuItem[] => {
    switch (this.menuLens()) {
      case 'foundation':
        return this.foundationLensItems();
      case 'project': {
        // A project in a Formation stage (GH-1958, #2754) gets a reduced sidebar: the Dashboard it lands on, plus the
        // Meetings, Mailing Lists and Groups a forming project already collaborates through (#3059). The documents,
        // governance, newsletters and Mktg OS entries stay hidden while it forms — for every persona, hybrid marketing-grant
        // users included: the Marketing section they regained in this lens under LFXV2-2235 (see the end of this case) is
        // knowingly withheld while the project is forming, a product decision on #2754. Dark-launched behind the formation
        // flag plus `isFormationStageGate` on the active project. With the flag on, the nav's shape depends on the stage, so
        // while that fetch is still in flight nothing is rendered rather than the full nav that the resolved stage may then
        // collapse (a click in that window would reach a route the formation experience hides). Flag off never waits: the
        // full nav is the answer regardless.
        if (this.isFormationEnabled()) {
          if (!this.projectContextService.menuProjectStageResolved()) {
            return [];
          }
          if (isFormationStageGate(this.projectContextService.menuProjectStage())) {
            return this.formationStageNavItems;
          }
        }
        // Governance (Votes / Surveys / Permissions) is always surfaced under Project lens —
        // matching Foundation lens behavior. Authorization for write actions (add user,
        // edit role, remove, etc.) is enforced server-side and by per-page UI gating where
        // implemented; pre-existing gaps in those gates are tracked separately.
        // Mktg OS agents is dark-launched: when its flag is on, the entry is inserted between
        // Documents (last of projectLensItems) and the Governance section in the project sidebar.
        const mktgOsItems = this.isMktgOsAgentsEnabled() ? [this.mktgOsAgentsNavItem] : [];
        const marketingOsNativeItems = this.marketingOsNavItems('project');
        // Initiatives (#347) follows canWrite — CF lists a project's initiatives to its writers only. So does Mentorship
        // Programs (lfx-mentorship#398), right after it: the gateway lists a project's programs on
        // `mentorship_program_creator`, which its writers hold.
        const writerItems = this.projectContextService.menuCanWrite() ? [this.projectInitiativesNavItem, this.projectMentorshipProgramsNavItem] : [];
        // Newsletters sits directly under Mailing Lists rather than in a Communications section of its own.
        const coreItems = this.canSeeNewsletters() ? this.withProjectNewslettersNavItem(this.projectLensItems) : this.projectLensItems;
        // Participating companies (#2091) is shown only to callers the BFF will serve: LF staff, or an executive
        // director whose scoped foundations cover the active project (see `canSeeParticipatingOrgs`).
        const participatingOrgsItems = this.canSeeParticipatingOrgs() ? [this.projectParticipatingOrgsNavItem] : [];
        const easyclaItems = this.projectEasycla.menuEntryVisible() ? [this.projectEasyclaNavItem] : [];
        const items = [
          ...coreItems,
          ...participatingOrgsItems,
          ...easyclaItems,
          ...writerItems,
          ...mktgOsItems,
          ...marketingOsNativeItems,
          this.projectGovernanceSection,
        ];
        // Marketing-only FGA users who are also hybrid personas (e.g. a project role plus a
        // marketing_auditor/campaign_manager grant) land here via getAllowedLensIds()/isHybridPersona
        // rather than the foundation lens — they must still reach Campaign Impact/Campaigns
        // (LFXV2-2235 review finding: hybrid marketing users lost the Marketing section in project lens).
        const marketingSection = this.marketingSectionItem();
        return marketingSection ? [...items, marketingSection] : items;
      }
      case 'org':
        // On a CDP company page, its own navigation; everywhere else (and on "no company") the B2B one.
        return this.cdpLensItems() ?? this.visibleOrgLensItems();
      default:
        return this.visibleMeLensItems();
    }
  });

  /**
   * The Company Lens navigation of the CDP company on screen: the sections its page marks `on` as
   * links to `/company/{CDP id}/{section}`, EasyCLA and ROI Metrics as links to their "no linked company account" pages, and
   * every other Company Lens section greyed in its usual place with the reason "Not available for CDP companies". Null
   * off CDP pages, and when the address opened no page
   * (no company, could not verify), so the B2B navigation shows as on any other Company Lens page. Empty while the
   * page is loading, so neither navigation flashes in before the answer, and on a low-activity page, which serves no
   * section and shows only its low-activity state.
   */
  private readonly cdpLensItems = computed((): SidebarMenuItem[] | null => {
    const context = this.cdpCompanyContext.context();
    if (!context) return null;
    if (!context.settled) return [];
    const page = context.page;
    if (!page) return null;
    if (page.state !== 'ok') return [];
    const base = `/${CDP_COMPANY_ROUTE_PREFIX}/${context.cdpId}`;
    const on = new Set(page.sections.filter((section) => section.state === 'on').map((section) => section.key));
    const off = (item: CdpCompanyNavItem): SidebarMenuItem => ({
      label: item.label,
      icon: item.icon,
      disabled: true,
      disabledReason: CDP_COMPANY_OFF_BY_DESIGN_REASON,
      testId: `sidebar-cdp-off-${item.key}`,
    });
    const link = (item: CdpCompanyNavItem): SidebarMenuItem => ({
      label: item.label,
      icon: item.icon,
      routerLink: `${base}/${item.key}`,
      testId: `sidebar-cdp-${item.key}`,
    });
    const sectionItem = (key: CdpSectionKey): SidebarMenuItem => (on.has(key) ? link(CDP_COMPANY_SECTION_META[key]) : off(CDP_COMPANY_SECTION_META[key]));
    const engagement = [
      sectionItem('people'),
      ...CDP_COMPANY_ENGAGEMENT_SECTION_KEYS.map((key) => sectionItem(key)),
      off(CDP_COMPANY_OFF_NAV_ITEMS.initiatives),
      // Donations stays dark-launched here as on B2B pages.
      ...(this.isCfOrgDonationsEnabled() ? [off(CDP_COMPANY_OFF_NAV_ITEMS.donations)] : []),
      // ROI Metrics keeps its B2B place, the last row of Company Engagement above the org-admin divider.
      link(CDP_COMPANY_NO_ACCOUNT_PAGES.roi),
    ];
    const items: SidebarMenuItem[] = [
      sectionItem('overview'),
      off(CDP_COMPANY_OFF_NAV_ITEMS.memberships),
      sectionItem('projects'),
      { label: this.orgEngagementSectionLabel, isSection: true, expanded: true, items: engagement },
      { ...link(CDP_COMPANY_NO_ACCOUNT_PAGES.easycla), dividerBefore: true },
      sectionItem('profile'),
    ];
    return items;
  });

  private readonly visibleOrgLensItems = computed((): SidebarMenuItem[] => {
    // M3: an org reached only as its CLA Manager has the EasyCLA tab and nothing else.
    if (this.orgClaOnlyAccess.isClaOnly(this.accountContext.selectedAccount().uid)) return [this.orgEasyclaNavItem()];
    const base = this.orgLensItems();
    // EasyCLA is single-organization too: a corporate CLA belongs to one company, so its requests
    // need a concrete organization and `/org/family-{id}/easycla` could only error (#4415, Copilot).
    const items = this.accountContext.isRollUp() ? base : this.withEasyclaNavItem(base);
    // One Crowdfunding page (#5838) with an Initiatives (#348) and a Donations (#415) tab. Initiatives follows a direct
    // writer grant on the selected organization — CF lists an organization's initiatives to its writers only, and
    // b2b_org writer access does not cascade from a parent. Donations is dark-launched behind `cf-org-donations` and
    // shown to every org viewer: CF lists them to auditors, which the lens route already requires. Both tabs are
    // single-organization — the CF endpoints take one `orgUid` their SFID validator refuses the sentinel for, so
    // `/org/family-{id}/crowdfunding` only errors (#4415, Copilot) — and the link shows when either tab is available.
    const hasInitiatives = this.orgRoleGrants.writerSet().has(this.accountContext.selectedAccount().uid ?? '');
    const hasDonations = this.isCfOrgDonationsEnabled();
    // The all employee view hides both tabs' pages (`initiatives`, `donations`), so it hides their one link too.
    const hiddenPages = this.orgLensViewMode.hiddenPages();
    const crowdfundingHidden = hiddenPages.includes('initiatives') && hiddenPages.includes('donations');
    const crowdfundingItems = (hasInitiatives || hasDonations) && !this.accountContext.isRollUp() && !crowdfundingHidden ? [this.orgCrowdfundingNavItem()] : [];
    // Crowdfunding then ROI Metrics close the Company Engagement section, right below Groups. ROI Metrics is a row of the
    // section, not a block of its own, so it keeps the section's row spacing instead of the wider gap between blocks.
    const roiItems = this.accountContext.isRollUp() ? [] : [this.orgRoiNavItem()];
    const withSectionTail = this.placeAfterOrgGroups(items, [...crowdfundingItems, ...roiItems]);
    const showAuditLog =
      this.isOrgAuditLogEnabled() && !this.accountContext.isRollUp() && canReadOrgAuditLog(this.orgRoleGrants, this.accountContext.selectedAccount().uid);
    const withAuditLog = showAuditLog ? this.withOrgAuditLogNavItem(withSectionTail) : withSectionTail;
    return withoutEmployeeViewHiddenPages(withAuditLog, this.orgLensViewMode.hiddenPages());
  });

  // Me Lens nav with feature-flagged sections stripped (Security/Akrites is dark-launched),
  // then My Formations (#2753) appended to Engagement while `formation-enabled` is on — the first
  // item-level gate on this lens; the section gate subtracts a whole section by label.
  private readonly visibleMeLensItems = computed((): SidebarMenuItem[] => {
    const hiddenSections = new Set<string>();
    if (!this.isAkritesEnabled()) {
      hiddenSections.add('Security');
    }

    const items = hiddenSections.size > 0 ? this.meLensItems.filter((item) => !hiddenSections.has(item.label)) : this.meLensItems;
    return this.isFormationEnabled() ? this.withMyFormationsNavItem(items) : items;
  });

  // --- Me Lens Items ---
  // Crowdfunding is a top-level section (peer of Engagement / Education), with its
  // sub-pages as section children. Security/Akrites is always the last section and is filtered out
  // reactively in visibleMeLensItems.
  private readonly meLensItems: SidebarMenuItem[] = [
    {
      label: 'Dashboard',
      icon: 'fa-light fa-grid-2',
      routerLink: '/',
      testId: 'sidebar-item-my-dashboard',
    },
    {
      label: this.meEngagementSectionLabel,
      isSection: true,
      testId: 'sidebar-item-my-engagement',
      expanded: true,
      items: [
        {
          label: 'Meetings',
          icon: 'fa-light fa-calendar',
          routerLink: '/meetings',
          testId: 'sidebar-item-my-meetings',
        },
        {
          label: 'Events',
          icon: 'fa-light fa-ticket',
          routerLink: '/events',
          testId: 'sidebar-item-my-events',
        },
        {
          label: 'Meetups',
          icon: 'fa-light fa-handshake',
          routerLink: '/meetups',
          testId: 'sidebar-item-my-meetups',
        },
        {
          label: COMMITTEE_LABEL.plural,
          icon: 'fa-light fa-users-between-lines',
          routerLink: '/groups',
          testId: 'sidebar-item-my-groups',
        },
        {
          label: MAILING_LIST_LABEL.plural,
          icon: 'fa-light fa-envelope',
          routerLink: '/mailing-lists',
          testId: 'sidebar-item-my-mailing-lists',
        },
        {
          label: 'Newsletters',
          icon: 'fa-light fa-paper-plane',
          routerLink: '/newsletters/my',
          // Stay highlighted on a foundation drill-down (/newsletters/my/:foundationSlug).
          activeOnSubpaths: true,
          testId: 'sidebar-my-newsletters',
        },
        {
          label: VOTE_LABEL.plural,
          icon: 'fa-light fa-check-to-slot',
          routerLink: '/votes',
          testId: 'sidebar-item-my-votes',
        },
        {
          label: SURVEY_LABEL.plural,
          icon: 'fa-light fa-clipboard-list',
          routerLink: '/surveys',
          testId: 'sidebar-item-my-surveys',
        },
      ],
    },
    {
      label: 'Education',
      isSection: true,
      expanded: true,
      items: [
        {
          label: 'Training & Certifications',
          icon: 'fa-light fa-graduation-cap',
          routerLink: '/me/training',
        },
        {
          label: 'Badges',
          icon: 'fa-light fa-award',
          routerLink: '/badges',
        },
      ],
    },
    {
      label: 'Crowdfunding',
      isSection: true,
      expanded: true,
      items: [
        {
          label: 'Initiatives',
          icon: 'fa-light fa-box-dollar',
          routerLink: '/crowdfunding/initiatives',
          testId: 'sidebar-item-my-initiatives',
        },
        {
          label: 'Donations',
          icon: 'fa-light fa-hand-heart',
          routerLink: '/crowdfunding/donations',
          testId: 'sidebar-item-my-donations',
        },
      ],
    },
    {
      label: 'Mentorship',
      isSection: true,
      expanded: true,
      items: [
        {
          label: 'Mentee',
          icon: 'fa-light fa-user-graduate',
          routerLink: '/mentorship/mentee',
        },
        {
          label: 'Mentor',
          icon: 'fa-light fa-user-tie',
          routerLink: '/mentorship/mentor',
        },
        {
          label: 'Admin',
          icon: 'fa-light fa-shield-halved',
          routerLink: '/mentorship/admin',
        },
      ],
    },
    {
      label: 'Security',
      isSection: true,
      expanded: true,
      items: [
        {
          label: 'Akrites Program',
          icon: 'lfx-icon-akrites',
          routerLink: '/akrites',
        },
      ],
    },
  ];

  // Whether the currently selected foundation has project-level data in Snowflake.
  // Drives the conditional "Projects" sidebar entry — hidden when the foundation has no rows.
  // `startWith(false)` inside the inner pipe clears the previous value while the next
  // foundation's request is in flight, so the nav doesn't momentarily show "Projects"
  // for a foundation that hasn't been verified yet.
  private readonly foundationHasProjects: Signal<boolean> = toSignal(
    toObservable(
      computed(() => {
        // Only query when an authenticated user is actually on the foundation lens — this signal
        // only drives the foundation "Projects" entry. DocsLayoutComponent injects this service
        // even on public /docs pages, so an ungated query would fire (and 401) for anonymous visitors.
        if (!this.userService.authenticated() || this.menuLens() !== 'foundation') {
          return '';
        }
        return this.projectContextService.selectedFoundation()?.slug ?? '';
      })
    ).pipe(
      switchMap((slug) => {
        if (!slug) {
          return of(false);
        }
        // Grouped endpoint (not the flat one) so a foundation whose projects exist only under a
        // discovered sub-foundation still surfaces the "Projects" nav item (GH-1676 review).
        return this.analyticsService.getFoundationProjectsDetailGrouped(slug).pipe(
          // Use totalCount (response-level aggregate) rather than summing group project arrays
          // so the sidebar decision is decoupled from how many rows happen to be included.
          map((response) => response.totalCount > 0),
          startWith(false)
        );
      })
    ),
    { initialValue: false }
  );

  // Keeps PersonaService.grantsByScope populated for the active foundation/project — the root-scoped
  // fetch alone misses a per-project grant (LFXV2-2235 review finding). marketingSectionItem reads
  // this same slug to look up grantsByScope for the active scope.
  // For project-lens-only marketing users, `selectedFoundation` is never populated because
  // foundation rows that the sidebar shows under the project lens are stored in `selectedProject`
  // (NavMenuBase.onItemSelected). Fall back to selectedProject so the scoped probe fires as soon
  // as they pick any context, bootstrapping their first-session foundation grant.
  // Always re-probes on a selectedProject change — a scope switch from a confirmed project A to an
  // unprobed project B must not leave the sidebar showing A's (possibly no-longer-relevant) grant for
  // B (PR #2028 Copilot review finding). This used to stop probing once a grant was confirmed, to
  // avoid a `false` result for an unrelated project clobbering the confirmed grant — but that
  // clobber risk lived entirely in the legacy global isMarketingAuditor/isCampaignManager signals,
  // which marketingSectionItem no longer reads as its primary source. grantsByScope resolves each
  // relation to its own scope key (writeGrantForScope), so a denial for project B is written under
  // B's own key and cannot overwrite project A's already-confirmed entry.
  /** The scope the marketing probe should cover; `marketingPersonaSlug` catches up once its fetch resolves. */
  private readonly marketingScopeSlug: Signal<string> = computed(() => {
    if (!this.isMarketingOpsFgaEnabled() || !this.userService.authenticated()) {
      return '';
    }
    const foundationSlug = this.projectContextService.selectedFoundation()?.slug;
    if (foundationSlug) {
      return foundationSlug;
    }
    return this.projectContextService.selectedProject()?.slug ?? '';
  });

  private readonly marketingPersonaSlug: Signal<string> = toSignal(
    toObservable(this.marketingScopeSlug).pipe(
      switchMap((slug) => {
        if (!slug) {
          return of('');
        }
        const generation = this.startMarketingProbe(slug);
        return this.personaService.refreshEnrichedPersonas(false, slug).pipe(
          tap((response) => this.recordMarketingProbe(slug, generation, this.marketingProbeFailed(response))),
          map(() => slug)
        );
      })
    ),
    { initialValue: '' }
  );

  /**
   * Bootstraps `PersonaService.isAuditor`/`isRootWriter` (via a root-scoped, no-slug
   * `refreshEnrichedPersonas` probe) whenever an authenticated user is on the foundation lens — the
   * same reactive-per-lens pattern `marketingPersonaSlug` above uses. Without this, a formation-team
   * auditor with no other foundation grant could load straight into the foundation lens with those
   * signals still at their `false` default and never see the Formations item.
   */
  private readonly foundationAuditorBootstrap: Signal<unknown> = toSignal(
    toObservable(computed(() => this.userService.authenticated() && this.menuLens() === 'foundation')).pipe(
      switchMap((shouldProbe) => {
        if (!shouldProbe) return of(null);
        this.foundationAuditorProbePending.set(true);
        // Settles whichever way the probe ends (or is switched away), so a failure never pins "pending".
        return this.personaService.refreshEnrichedPersonas().pipe(finalize(() => this.foundationAuditorProbePending.set(false)));
      })
    ),
    { initialValue: null }
  );

  /**
   * Mirrors `formationsQueueAuditorGuard`'s allow condition (`isAuditor || isRootWriter`) as a
   * Signal — that guard is `CanActivate`-only (it needs to redirect via `UrlTree`), so it can't be
   * called directly from here; this reproduces its exact check instead of duplicating the guard's
   * redirect/observable plumbing under a different shape.
   */
  private readonly canSeeFormationsQueue = computed(() => {
    this.foundationAuditorBootstrap();
    return (this.personaService.isRootWriter() || this.personaService.isAuditor()) && this.canSeeFormationsPipeline();
  });

  /**
   * The queue is the Pipeline (formation team, LF staff) on The Linux Foundation only (#7028), so the entry is hidden for
   * everyone else. The access read fires only on the foundation lens with the flag on, and fails closed to hidden.
   */
  private readonly formationsPipelineAccess: Signal<{ isFormationTeam: boolean; isLfStaff: boolean } | null> = toSignal(
    toObservable(computed(() => this.userService.authenticated() && this.menuLens() === 'foundation' && this.isFormationEnabled())).pipe(
      switchMap((enabled) => (enabled ? this.projectApplicationService.getAccessState() : of(null)))
    ),
    { initialValue: null }
  );
  private readonly canSeeFormationsPipeline = computed(() => {
    const access = this.formationsPipelineAccess();
    return (
      this.projectContextService.selectedFoundation()?.slug === LF_FOUNDATION_ROOT_SLUG && (access?.isFormationTeam === true || access?.isLfStaff === true)
    );
  });

  // --- Foundation Lens Items ---
  private readonly foundationLensItems = computed((): SidebarMenuItem[] => {
    // Marketing-only FGA users (marketing_auditor / campaign_manager with no board, root-writer,
    // LF-staff, or foundation-writer access) reach this lens via hasMarketingGrant but must only
    // see marketing-specific items. The full foundation sidebar (Dashboard, Meetings, Governance,
    // etc.) is only surfaced when the user has broader foundation-level access.
    const items: SidebarMenuItem[] = [];

    if (this.hasFullFoundationAccess()) {
      items.push({
        label: 'Dashboard',
        icon: 'fa-light fa-grid-2',
        routerLink: '/foundation/overview',
      });

      if (this.foundationHasProjects()) {
        items.push({
          label: 'Projects',
          icon: 'fa-light fa-folders',
          routerLink: '/foundation/projects',
          testId: 'sidebar-foundation-projects',
        });
      }

      items.push(
        {
          label: 'Meetings',
          icon: 'fa-light fa-calendar',
          routerLink: '/foundation/meetings',
        },
        {
          label: 'Events',
          icon: 'fa-light fa-ticket',
          routerLink: '/foundation/events',
        }
      );

      if (this.isFormationEnabled() && this.canSeeFormationsQueue()) {
        items.push(this.formationsQueueNavItem);
      }

      items.push(
        {
          label: MAILING_LIST_LABEL.plural,
          icon: 'fa-light fa-envelope',
          routerLink: '/foundation/mailing-lists',
        },
        {
          label: COMMITTEE_LABEL.plural,
          icon: 'fa-light fa-users-between-lines',
          routerLink: '/foundation/groups',
        },
        {
          label: DOCUMENT_LABEL.plural,
          icon: 'fa-light fa-folder-open',
          routerLink: '/foundation/documents',
        }
      );

      // CF lists a project's initiatives to its writers only (403 otherwise), so the entry follows canWrite (#347). So does
      // Mentorship Programs (lfx-mentorship#398), right after it: the gateway lists a foundation's programs on
      // `mentorship_program_creator`, which its writers hold.
      if (this.projectContextService.menuCanWrite()) {
        items.push(this.foundationInitiativesNavItem, this.foundationMentorshipProgramsNavItem);
      }

      if (this.isMktgOsAgentsEnabled()) {
        items.push(this.foundationMktgOsAgentsNavItem);
      }
      items.push(...this.marketingOsNavItems('foundation'));

      items.push({
        label: 'Governance',
        isSection: true,
        expanded: true,
        items: [
          {
            label: VOTE_LABEL.plural,
            icon: 'fa-light fa-check-to-slot',
            routerLink: '/foundation/votes',
          },
          {
            label: SURVEY_LABEL.plural,
            icon: 'fa-light fa-clipboard-list',
            routerLink: '/foundation/surveys',
          },
          {
            label: 'Permissions',
            icon: 'fa-light fa-shield',
            routerLink: '/foundation/settings',
          },
        ],
      });

      if (this.canSeeNewsletters()) {
        items.push({
          label: 'Communications',
          isSection: true,
          expanded: true,
          items: [
            {
              label: 'Newsletters',
              icon: 'fa-light fa-paper-plane',
              routerLink: '/foundation/newsletters',
              testId: 'sidebar-foundation-newsletters',
            },
          ],
        });
      }

      const canViewExecutiveDashboards = this.personaService.canViewExecutiveDashboards();
      if (canViewExecutiveDashboards || this.canGroupMemberViewSocialListening()) {
        const metricsItems: SidebarMenuItem[] = [];
        if (canViewExecutiveDashboards) {
          metricsItems.push({
            label: 'Health Metrics',
            icon: 'fa-light fa-chart-line-up',
            routerLink: '/foundation/health-metrics',
            testId: 'sidebar-metrics-health-metrics',
          });
        }
        metricsItems.push({
          label: 'Social Listening',
          icon: 'fa-light fa-radar',
          routerLink: '/foundation/social-listening',
          testId: 'sidebar-metrics-social-listening',
        });

        // The page reads live PROJECT_PARTICIPATING_ORGS figures (#5697); its route and BFF admit only the foundation's executive director and LF staff,
        // so a group member here (Social Listening only) does not get it.
        if (canViewExecutiveDashboards) {
          metricsItems.push({
            label: 'Participating companies',
            icon: 'fa-light fa-building',
            routerLink: '/foundation/participating-orgs',
            testId: 'sidebar-metrics-participating-companies',
          });
        }

        items.push({
          label: 'Metrics',
          isSection: true,
          expanded: true,
          items: metricsItems,
        });
      }
    }

    // Marketing-only FGA users never enter the full-access block above, so the Documents /
    // Governance insertion point never runs. Still surface Marketing OS when the flag is on —
    // `/foundation/mktg-os-agents` is already routed and guarded for this lens.
    if (this.isMktgOsAgentsEnabled() && !this.hasFullFoundationAccess()) {
      items.push(this.foundationMktgOsAgentsNavItem);
    }
    if (!this.hasFullFoundationAccess()) {
      items.push(...this.marketingOsNavItems('foundation'));
    }

    // A root `auditor` FGA grant reaches this lens without any of hasFullFoundationAccess's grants
    // (board role, root-writer, LF-staff, writer-foundation) — same reduced-sidebar situation as
    // marketing-only FGA users above. Surface Formations here too, or an auditor-only formation-team
    // member has no way into a route `formationsQueueAuditorGuard` already lets them reach.
    if (this.isFormationEnabled() && this.canSeeFormationsQueue() && !this.hasFullFoundationAccess()) {
      items.push(this.formationsQueueNavItem);
    }

    const marketingSection = this.marketingSectionItem();
    if (marketingSection) {
      items.push(marketingSection);
    }

    return items;
  });

  // Marketing section visibility is independent of Metrics: while marketing-ops-fga-enabled is
  // on, a root/project-scoped marketing_auditor grant also unlocks Campaign Impact, and a
  // campaign_manager grant unlocks Campaigns — neither implies the other, so each item is built
  // independently and the section itself only appears once it has at least one item. LF Staff see
  // Campaign Impact via canViewExecutiveDashboards() the same as Metrics, but are restricted to the
  // Social Listening tab once inside — full Marketing Impact access is ED/marketing_auditor only
  // (LFXV2-2236 gap-analysis G4). Never widen the Metrics section itself for marketing_auditor.
  // Extracted so both foundationLensItems and the project-lens branch of sidebarItems (hybrid
  // marketing users) can surface the same section (LFXV2-2235 review finding). Both items below
  // route to /foundation/* paths tagged `lens: 'foundation'` in app.routes.ts, so a hybrid user
  // clicking one from the project lens gets flipped into the foundation lens by
  // MainLayoutComponent.syncLensFromRoute — the same lens-switch-on-navigate behavior the merged
  // 'Projects' switcher entry already relies on (lens.service.ts switchLens/isHybridPersona), not
  // an oversight introduced here.
  private readonly marketingSectionItem = computed((): SidebarMenuItem | null => {
    const slug = this.marketingPersonaSlug();
    const marketingItems: SidebarMenuItem[] = [];
    // While the probe for the scope on screen is still in flight, `slug` names the previous scope, whose
    // own grant must not show under the new one. What still counts: a ROOT grant (it covers every scope)
    // and a grant already confirmed for the scope on screen on an earlier visit (A → B → A).
    const hasCurrentScopeGrant = (relation: 'isMarketingAuditor' | 'isCampaignManager'): boolean => {
      if (!this.isMarketingOpsFgaEnabled()) return false;
      const scopeOnScreen = this.marketingScopeSlug();
      if (slug === scopeOnScreen) return this.hasMarketingGrant(slug, relation);
      const grants = this.personaService.grantsByScope();
      return !!(grants.get(null)?.[relation] || (scopeOnScreen && grants.get(scopeOnScreen)?.[relation]));
    };

    const canSeeMarketingImpact = this.personaService.canViewExecutiveDashboards() || hasCurrentScopeGrant('isMarketingAuditor');
    if (canSeeMarketingImpact) {
      marketingItems.push({
        label: 'Campaign Impact',
        icon: 'fa-light fa-bullseye-pointer',
        routerLink: '/foundation/marketing-impact',
        testId: 'sidebar-marketing-impact',
      });
    }

    // Campaigns needs ED, or — while marketing-ops-fga-enabled is on — a campaign_manager grant.
    // A campaign_manager-only user (no ED, no marketing_auditor, not LF Staff) must still see this
    // item, so it cannot be nested inside the Campaign Impact check above.
    const canSeeCampaigns = this.personaService.currentPersona() === 'executive-director' || hasCurrentScopeGrant('isCampaignManager');
    if (canSeeCampaigns) {
      marketingItems.push({
        label: 'Campaigns',
        icon: 'fa-light fa-megaphone',
        routerLink: '/foundation/campaigns',
        testId: 'sidebar-marketing-campaigns',
      });
    }

    if (marketingItems.length === 0) {
      return null;
    }

    return {
      label: 'Marketing',
      isSection: true,
      expanded: true,
      items: marketingItems,
    };
  });

  // --- Project — Meetings / Mailing Lists / Groups (shared by the full nav and the formation-stage nav, #3059) ---
  private readonly projectMeetingsNavItem: SidebarMenuItem = {
    label: 'Meetings',
    icon: 'fa-light fa-calendar',
    routerLink: '/project/meetings',
  };

  private readonly projectMailingListsNavItem: SidebarMenuItem = {
    label: MAILING_LIST_LABEL.plural,
    icon: 'fa-light fa-envelope',
    routerLink: '/project/mailing-lists',
  };

  private readonly projectGroupsNavItem: SidebarMenuItem = {
    label: COMMITTEE_LABEL.plural,
    icon: 'fa-light fa-users-between-lines',
    routerLink: '/project/groups',
  };

  // --- Project Lens Items (base) ---
  private readonly projectDashboardNavItem: SidebarMenuItem = {
    label: 'Dashboard',
    icon: 'fa-light fa-grid-2',
    routerLink: '/project/overview',
  };

  private readonly projectLensItems: SidebarMenuItem[] = [
    this.projectDashboardNavItem,
    this.projectMeetingsNavItem,
    this.projectMailingListsNavItem,
    this.projectGroupsNavItem,
    {
      label: DOCUMENT_LABEL.plural,
      icon: 'fa-light fa-folder-open',
      routerLink: '/project/documents',
    },
  ];

  // --- Project / Foundation — Initiatives (#347; the My Initiatives page scoped to the lens project) ---
  private readonly projectInitiativesNavItem: SidebarMenuItem = {
    label: 'Crowdfunding Initiatives',
    icon: 'fa-light fa-box-dollar',
    routerLink: '/project/initiatives',
    testId: 'sidebar-project-initiatives',
  };

  // --- Project / Foundation — Mentorship Programs (lfx-mentorship#398; every program of the lens project, for its admins) ---
  private readonly projectMentorshipProgramsNavItem: SidebarMenuItem = {
    label: MENTORSHIP_PROJECT_PROGRAMS_TITLE,
    icon: 'fa-light fa-chalkboard-user',
    routerLink: MENTORSHIP_PROJECT_PROGRAMS_PATH,
    testId: 'sidebar-project-mentorship-programs',
  };

  /** The foundation's programs and its sub-projects'. */
  private readonly foundationMentorshipProgramsNavItem: SidebarMenuItem = {
    label: MENTORSHIP_PROJECT_PROGRAMS_TITLE,
    icon: 'fa-light fa-chalkboard-user',
    routerLink: MENTORSHIP_FOUNDATION_PROGRAMS_PATH,
    testId: 'sidebar-foundation-mentorship-programs',
  };

  // --- Project — Participating Organizations (#2091) ---
  private readonly projectParticipatingOrgsNavItem: SidebarMenuItem = {
    label: 'Participating companies',
    icon: 'fa-light fa-building',
    routerLink: '/project/participating-orgs',
    testId: 'sidebar-project-participating-orgs',
  };

  private readonly projectEasyclaNavItem: SidebarMenuItem = {
    label: 'EasyCLA',
    icon: 'fa-light fa-file-signature',
    routerLink: PROJECT_EASYCLA_PATH,
    activeOnSubpaths: true,
    testId: 'sidebar-project-easycla',
  };

  private readonly foundationInitiativesNavItem: SidebarMenuItem = {
    label: 'Crowdfunding Initiatives',
    icon: 'fa-light fa-box-dollar',
    routerLink: '/foundation/initiatives',
    testId: 'sidebar-foundation-initiatives',
  };

  // The whole Project lens sidebar for a Formation-stage project (#2754, widened by #3059, #7028): the Dashboard it lands on,
  // then the three collaboration surfaces a forming project already uses. The checklist entry is gone with the checklist.
  private readonly formationStageNavItems: SidebarMenuItem[] = [
    this.projectDashboardNavItem,
    this.projectMeetingsNavItem,
    this.projectMailingListsNavItem,
    this.projectGroupsNavItem,
  ];

  // --- Me — My Formations page (#2753; dark-launched, appended to Engagement) ---
  private readonly myFormationsNavItem: SidebarMenuItem = {
    label: 'Formations',
    icon: 'fa-light fa-list-check',
    routerLink: '/formations',
    testId: 'sidebar-my-formations',
  };

  // --- Foundation — Formations queue (GH-1958; dark-launched, auditor-only) ---
  private readonly formationsQueueNavItem: SidebarMenuItem = {
    label: 'Formations',
    icon: 'fa-light fa-list-check',
    routerLink: '/foundation/formations',
    testId: 'sidebar-foundation-formations',
  };

  // --- Project / Foundation — Mktg OS agents (dark-launched; inserted directly under Documents) ---
  private readonly mktgOsAgentsNavItem: SidebarMenuItem = {
    label: MKTG_OS_AGENTS_LABEL.nav,
    icon: 'fa-light fa-robot',
    routerLink: '/project/mktg-os-agents',
    testId: 'sidebar-project-mktg-os-agents',
  };

  private readonly foundationMktgOsAgentsNavItem: SidebarMenuItem = {
    label: MKTG_OS_AGENTS_LABEL.nav,
    icon: 'fa-light fa-robot',
    routerLink: '/foundation/mktg-os-agents',
    testId: 'sidebar-foundation-mktg-os-agents',
  };

  // --- Project Lens — Governance section (always surfaced under the Project lens) ---
  private readonly projectGovernanceSection: SidebarMenuItem = {
    label: 'Governance',
    isSection: true,
    expanded: true,
    items: [
      {
        label: VOTE_LABEL.plural,
        icon: 'fa-light fa-check-to-slot',
        routerLink: '/project/votes',
      },
      {
        label: SURVEY_LABEL.plural,
        icon: 'fa-light fa-clipboard-list',
        routerLink: '/project/surveys',
      },
      {
        label: 'Permissions',
        icon: 'fa-light fa-shield',
        routerLink: '/project/settings',
      },
    ],
  };

  private readonly orgRoiNavItem: Signal<SidebarMenuItem> = computed(() => ({
    label: 'ROI Metrics',
    icon: 'fa-light fa-chart-mixed-up-circle-dollar',
    routerLink: this.orgLensNavigation.orgLensPath('roi'),
    testId: 'sidebar-org-roi',
  }));

  private readonly orgCrowdfundingNavItem: Signal<SidebarMenuItem> = computed(() => ({
    label: 'Crowdfunding',
    icon: 'fa-light fa-box-dollar',
    routerLink: this.orgLensNavigation.orgLensPath('crowdfunding'),
    // Stays lit on the Donations tab and on an initiative's detail page.
    activeOnSubpaths: true,
    testId: 'sidebar-org-crowdfunding',
  }));

  private readonly orgEasyclaNavItem: Signal<SidebarMenuItem> = computed(() => ({
    label: 'EasyCLA',
    icon: 'fa-light fa-file-signature',
    routerLink: this.orgLensNavigation.orgLensPath('easycla'),
    activeOnSubpaths: true,
    // A signing return on the leftover mount stays at `/org/easycla/…` after it adopts the organization.
    activeAliases: [ORG_EASYCLA_PATH],
    testId: 'sidebar-org-easycla',
  }));

  private readonly orgAuditLogNavItem: Signal<SidebarMenuItem> = computed(() => ({
    label: 'Audit Log',
    icon: 'fa-light fa-clock-rotate-left',
    routerLink: this.orgLensNavigation.orgLensPath('audit-log'),
    testId: 'sidebar-org-audit-log',
  }));

  /**
   * Org Lens items address the selected organization (`/org/{segment}/{page}`, spec 050 US2) and
   * re-render on every switch; while nothing is selected they fall back to the legacy `/org/{page}`
   * form, which the default-organization redirect resolves.
   */
  private readonly orgLensItems: Signal<SidebarMenuItem[]> = computed((): SidebarMenuItem[] => {
    const org = (page: string): string => this.orgLensNavigation.orgLensPath(page);
    const isRollUp = this.accountContext.isRollUp();
    return [
      // The organization scope carries between the pages with a scope picker — Projects, People, Code Contributions, and
      // Project Detail through Projects (lfx-self-serve-ops#1219) — so a pick of All related organizations survives the
      // sidebar. The team members pick carries between the pages with a team members picker — Projects, People and Code
      // Contributions (lfx-self-serve-ops#1246). The Dashboard always counts the defaults, so its link carries neither.
      {
        label: 'Dashboard',
        icon: 'fa-light fa-grid-2',
        routerLink: org('overview'),
      },
      {
        label: 'Memberships',
        icon: 'fa-light fa-folder-bookmark',
        routerLink: org('memberships'),
      },
      {
        label: 'Projects',
        icon: 'fa-light fa-folders',
        routerLink: org('projects'),
        carryQueryParams: [ORG_SCOPE_QUERY_PARAM, ORG_TEAM_MEMBERS_QUERY_PARAM],
      },
      // INFO: Future Epic implementation — the Governance page is hidden until built. Restore as a
      // top-level item or a section when re-enabled.
      {
        label: this.orgEngagementSectionLabel,
        isSection: true,
        expanded: true,
        items: [
          {
            label: 'People',
            icon: 'fa-light fa-people-group',
            routerLink: org('people'),
            // The time range carries between People and Code Contributions (lfx-self-serve#4159). Count (lfx-self-serve#4598) also
            // carries between People and Events, the only two pages that read it, so a pick is not reset by sidebar navigation;
            // each page opts in on both ends.
            carryQueryParams: [ORG_LENS_TIME_RANGE_QUERY_PARAM, ORG_EVENTS_PARTICIPATION_QUERY_PARAM, ORG_SCOPE_QUERY_PARAM, ORG_TEAM_MEMBERS_QUERY_PARAM],
          },
          {
            label: 'Code Contributions',
            icon: 'fa-light fa-code',
            routerLink: org('contributions'),
            carryQueryParams: [ORG_LENS_TIME_RANGE_QUERY_PARAM, ORG_SCOPE_QUERY_PARAM, ORG_TEAM_MEMBERS_QUERY_PARAM],
          },
          {
            label: 'Events',
            icon: 'fa-light fa-ticket',
            routerLink: org('events'),
            carryQueryParams: [ORG_LENS_TIME_RANGE_QUERY_PARAM, ORG_EVENTS_PARTICIPATION_QUERY_PARAM],
          },
          {
            label: 'Training & Certification',
            icon: 'fa-light fa-graduation-cap',
            routerLink: org('training'),
          },
          ...(isRollUp
            ? []
            : [
                { label: 'Meetings', icon: 'fa-light fa-calendar', routerLink: org('meetings') },
                { label: COMMITTEE_LABEL.plural, icon: 'fa-light fa-users-between-lines', routerLink: org('groups') },
              ]),
        ],
      },
      // Org admin — divider only (no section label); Profile sits under it, with EasyCLA above it.
      //
      // Profile is dropped in roll-up mode. It is single-org by definition (#4125) and will never
      // gain a combined rendering, and `orgLensPath` prefixes every item with the selected segment
      // — so the link read `/company/family-{id}/profile`, where the page asks for
      // `/api/orgs/uid/family-{id}`, the SFID validator refuses the roll-up key and the caller lands on an error page (#4415, Copilot).
      // `withEasyclaNavItem` already handles Profile being absent.
      ...(isRollUp
        ? []
        : [
            {
              label: 'Company Profile',
              icon: 'fa-light fa-memo',
              routerLink: org('profile'),
              dividerBefore: true,
            },
          ]),
    ];
  });

  /**
   * Re-runs the lookups that shape the menu after one failed: the persona refresh (the scoped marketing
   * probe when a scope is selected, else a forced root refresh; either refreshes root grants and auditor /
   * root-writer) and, when it failed, the writer-grant summary.
   * The menu stays pending until all settle, then shows the menu, the no-access state, or the error again.
   */
  public retryMenuLookups(): void {
    // One retry per scope at a time; a retry still running for another scope doesn't block this one.
    if (this.menuRetryPending()) return;
    const scope = this.menuScopeKey();
    const runId = ++this.retryRunId;
    this.activeRetries.update((runs) => new Map(runs).set(scope, runId));
    const slug = this.marketingScopeSlug();
    const generation = slug ? this.startMarketingProbe(slug) : 0;
    // The lookups re-run together and the menu stays pending until all settle, so none can resolve
    // the menu (or clear the error) while another is still in flight.
    // With a scope, only the scoped persona request runs: it refreshes personas and the ROOT writer /
    // auditor checks too, and a parallel ROOT-only answer would write its ROOT-only marketing grants
    // over the scoped ones before the scoped answer lands.
    forkJoin([
      slug ? this.personaService.refreshEnrichedPersonas(false, slug) : this.personaService.refreshEnrichedPersonas(true),
      this.writerGrantsService.lookupFailed() ? this.writerGrantsService.retrySummary() : of(null),
    ])
      .pipe(
        finalize(() =>
          this.activeRetries.update((runs) => {
            if (runs.get(scope) !== runId) return runs;
            const next = new Map(runs);
            next.delete(scope);
            return next;
          })
        )
      )
      .subscribe(([persona]) => {
        if (slug) this.recordMarketingProbe(slug, generation, this.marketingProbeFailed(persona));
      });
  }

  /**
   * A scoped marketing probe failed when it got no answer, an upstream `error`, or an answer whose grant
   * checks couldn't be verified — its `false` grants then mean "couldn't check", not "denied".
   */
  private marketingProbeFailed(response: PersonaApiResponse | null): boolean {
    return !response || !!response.error || !!response.marketingGrantCheckFailed;
  }

  /** Identifies the menu on screen: the active lens plus the selected foundation and project. */
  private menuScopeKey(): string {
    const foundation = this.projectContextService.selectedFoundation()?.slug ?? '';
    const project = this.projectContextService.selectedProject()?.slug ?? '';
    return `${this.menuLens()}|${foundation}|${project}`;
  }

  /** Marks a new marketing probe for `slug` as the latest, returning its generation. */
  private startMarketingProbe(slug: string): number {
    const generation = (this.marketingProbeGenerations.get(slug) ?? 0) + 1;
    this.marketingProbeGenerations.set(slug, generation);
    return generation;
  }

  /** Records one scope's marketing-probe outcome — only while it is that scope's latest probe, never touching another scope's. */
  private recordMarketingProbe(slug: string, generation: number, failed: boolean): void {
    if (this.marketingProbeGenerations.get(slug) !== generation) return;
    this.marketingProbeFailedSlugs.update((slugs) => {
      if (slugs.has(slug) === failed) return slugs;
      const next = new Set(slugs);
      if (failed) next.add(slug);
      else next.delete(slug);
      return next;
    });
  }

  /**
   * Inserts EasyCLA directly before Organization Profile, taking over Profile's divider so the two
   * share the org-admin group; appended if Profile ever goes away.
   */
  private withEasyclaNavItem(items: SidebarMenuItem[]): SidebarMenuItem[] {
    const profileIndex = items.findIndex((item) => item.routerLink === this.orgLensNavigation.orgLensPath('profile'));
    if (profileIndex === -1) return [...items, this.orgEasyclaNavItem()];
    const profile = items[profileIndex];
    return [
      ...items.slice(0, profileIndex),
      { ...this.orgEasyclaNavItem(), dividerBefore: profile.dividerBefore },
      { ...profile, dividerBefore: false },
      ...items.slice(profileIndex + 1),
    ];
  }

  private withOrgAuditLogNavItem(items: SidebarMenuItem[]): SidebarMenuItem[] {
    const afterProfile = items.findIndex((item) => item.routerLink === this.orgLensNavigation.orgLensPath('profile')) + 1;
    if (afterProfile === 0) return [...items, this.orgAuditLogNavItem()];
    return [...items.slice(0, afterProfile), this.orgAuditLogNavItem(), ...items.slice(afterProfile)];
  }

  /**
   * Appends My Formations (#2753) as the last child of the Me lens's Engagement section. Only
   * called while `formation-enabled` is on, so the static `meLensItems` tree stays flag-free.
   */
  private withMyFormationsNavItem(items: SidebarMenuItem[]): SidebarMenuItem[] {
    return items.map((item) => {
      if (!item.isSection || item.label !== this.meEngagementSectionLabel || !item.items) return item;
      return { ...item, items: [...item.items, this.myFormationsNavItem] };
    });
  }

  /**
   * Inserts the project-lens Newsletters item directly after Mailing Lists (appended if Mailing Lists
   * ever goes away). Only called while `canSeeNewsletters()` holds.
   */
  private withProjectNewslettersNavItem(items: SidebarMenuItem[]): SidebarMenuItem[] {
    const mailingListsIndex = items.indexOf(this.projectMailingListsNavItem);
    if (mailingListsIndex === -1) return [...items, this.buildProjectNewslettersNavItem()];
    const afterMailingLists = mailingListsIndex + 1;
    return [...items.slice(0, afterMailingLists), this.buildProjectNewslettersNavItem(), ...items.slice(afterMailingLists)];
  }

  /** Project-lens Newsletters item, shown when `canSeeNewsletters()` (ED persona or writer); inserted dynamically in sidebarItems(). */
  private buildProjectNewslettersNavItem(): SidebarMenuItem {
    return {
      label: 'Newsletters',
      icon: 'fa-light fa-paper-plane',
      routerLink: '/project/newsletters',
      testId: 'sidebar-project-newsletters',
    };
  }

  private initCanGroupMemberViewSocialListening(): Signal<boolean> {
    // Probe with the slug as stored: the server looks it up verbatim.
    // Only probe for an authenticated user on the foundation lens (the docs shell injects this service too).
    const groupFoundationSlug = computed((): string | null => {
      if (!this.userService.authenticated() || this.menuLens() !== 'foundation' || this.personaService.canViewExecutiveDashboards()) {
        return null;
      }
      return this.projectContextService.selectedFoundation()?.slug ?? null;
    });

    return toSignal(
      toObservable(groupFoundationSlug).pipe(
        switchMap((slug) =>
          slug
            ? this.socialListeningService.getAccess(slug).pipe(
                map((access) => access.canView),
                // Start each foundation's probe at false so the previous foundation's answer can't linger while it loads.
                startWith(false)
              )
            : of(false)
        )
      ),
      { initialValue: false }
    );
  }

  private initCanSeeNewsletters(): Signal<boolean> {
    return computed(() => this.personaService.currentPersona() === 'executive-director' || this.projectContextService.menuCanWrite());
  }

  /**
   * Scope-aware grant check, mirroring `marketing-impact.component.ts`'s `initHasFullMarketingAccess`
   * and `campaigns.component.ts`'s `hasCampaignAccess`. Reads `PersonaService.grantsByScope` for
   * `slug` first, then falls back to the ROOT (`null`) entry, before falling back to the legacy
   * global `isMarketingAuditor`/`isCampaignManager` signal gated by `marketingGrantSlug()` — the same
   * per-scope-first ordering those two components use, so the sidebar can't disagree with the page a
   * click lands on (PR #2028 Copilot review finding: sidebar visibility based on stale global signal).
   */
  private hasMarketingGrant(slug: string, relation: 'isMarketingAuditor' | 'isCampaignManager'): boolean {
    const grants = this.personaService.grantsByScope();
    const scopedGrant = slug ? grants.get(slug) : undefined;
    if (scopedGrant?.[relation]) {
      return true;
    }
    const rootGrant = grants.get(null);
    if (rootGrant?.[relation]) {
      return true;
    }
    // An authoritative `false` at either scope key must win over the legacy global signal below,
    // which can be stale `true` from a different scope's earlier probe.
    if (scopedGrant !== undefined || rootGrant !== undefined) {
      return false;
    }
    // No per-scope entry yet — fall back to the global signal with the slug gate.
    const grantSlug = this.personaService.marketingGrantSlug();
    if (slug && grantSlug !== null && grantSlug !== slug) {
      return false;
    }
    return relation === 'isMarketingAuditor' ? this.personaService.isMarketingAuditor() : this.personaService.isCampaignManager();
  }

  /**
   * Splices `extra` onto the end of the Company Engagement section, right below Groups.
   * Appends at the top level when the section is absent, so it can't jump to the top.
   */
  private placeAfterOrgGroups(items: SidebarMenuItem[], extra: SidebarMenuItem[]): SidebarMenuItem[] {
    if (extra.length === 0) return items;
    const sectionIndex = items.findIndex((item) => item.isSection && item.label === this.orgEngagementSectionLabel);
    if (sectionIndex === -1) return [...items, ...extra];
    const section = items[sectionIndex];
    return items.map((item, index) => (index === sectionIndex ? { ...section, items: [...(section.items ?? []), ...extra] } : item));
  }

  /** The native Marketing OS section, dark-launched behind its own flag. The Inbox counts what waits while its session is open. */
  private marketingOsNavItems(lens: 'project' | 'foundation'): SidebarMenuItem[] {
    if (!this.isMarketingOsNativeEnabled()) return [];
    const uid = this.projectContextService.menuContext()?.uid;
    const pending = uid && this.marketingOs.session()?.project.uid === uid ? this.marketingOs.pendingCount() : 0;
    const testId = `sidebar-${lens}-marketing-os`;
    const pageItem = ({ page, label, icon }: MarketingOsNavPage): SidebarMenuItem => ({
      label,
      icon,
      routerLink: `/${lens}/${MARKETING_OS_ROUTE_SEGMENT}/${page}`,
      testId: `${testId}-${page === 'spaces' ? 'spaces-day' : page.replace('/', '-')}`,
      ...(page === 'spaces/playbooks' && { activeOnSubpaths: true }),
      ...(page === 'approvals' && pending > 0 && { badge: String(pending), badgeLabel: `${pending} waiting for your review` }),
    });
    return [
      {
        label: MARKETING_OS_LABEL.title,
        isSection: true,
        expanded: true,
        testId,
        items: MARKETING_OS_NAV.filter((entry) => {
          if (!('page' in entry)) return true;
          if (entry.page === 'plans') return this.menuAccess()?.plans;
          return entry.page !== 'admin' || this.menuAccess()?.admin;
        }).map((entry) => {
          if (!('pages' in entry)) return pageItem(entry);
          const { group, label, icon, pages } = entry;
          const items = pages
            .filter(({ page }) => (page !== 'spaces' && page !== 'spaces/new' && page !== 'spaces/playbooks') || this.menuAccess()?.spaces)
            .map(pageItem);
          if (group === 'spaces' && this.menuAccess()?.spaces && this.marketingOs.status() === 'ready') {
            const spaceRows = this.spacesService.sidebar();
            for (const space of spaceRows.visible) {
              items.push({
                label: space.title,
                maskedActionName: 'Marketing OS open space',
                icon: 'fa-light fa-hashtag',
                routerLink: `/${lens}/${MARKETING_OS_ROUTE_SEGMENT}/spaces/${space.id}`,
                testId: `${testId}-space-${space.id}`,
              });
            }
            if (spaceRows.toggle) {
              items.push({
                label: spaceRows.toggle,
                icon: 'fa-light fa-ellipsis',
                command: () => this.spacesService.toggle(),
                testId: `${testId}-toggle-spaces`,
              });
            }
          }
          return { label, icon, isGroup: true, expanded: true, testId: `${testId}-${group}`, items };
        }),
      },
    ];
  }
}
