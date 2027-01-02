// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  COMMITTEE_LABEL,
  DEFER_WRITER_GRANTS_ROUTE_DATA_KEY,
  DOCUMENT_LABEL,
  MAILING_LIST_LABEL,
  MARKETING_OS_LABEL,
  MARKETING_OS_ROUTE_SEGMENT,
  MKTG_OS_AGENTS_LABEL,
  MKTG_OS_AGENTS_ROUTE_SEGMENT,
  ORG_LENS_ROLL_UP_HOME_PAGE,
  ORG_LENS_ROLL_UP_PAGES,
  ORG_LENS_URL_ROOT,
  ORG_SEGMENT_PARAM,
  SURVEY_LABEL,
  VOTE_LABEL,
} from '@lfx-one/shared/constants';
import { isOrgRollUpSegment, normalizeOrgSegment } from '@lfx-one/shared/utils';
import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';

import { authGuard } from './shared/guards/auth.guard';
import { cdpCompanyGuard, cdpCompanyMatchGuard } from './shared/guards/cdp-company.guard';
import { authenticatedMatchGuard } from './shared/guards/authenticated-match.guard';
import { newsletterAnonymousSsrMatchGuard } from './shared/guards/newsletter-anonymous-ssr-match.guard';
import { dashboardAccessGuard } from './shared/guards/dashboard-access.guard';
import { campaignAccessGuard } from './shared/guards/campaign-access.guard';
import { orgLensFullViewOnlyGuard } from './shared/guards/org-lens-full-view-only.guard';
import { formationEnabledGuard } from './shared/guards/formation-enabled.guard';
import { formationMeEnabledGuard } from './shared/guards/formation-me-enabled.guard';
import { formationsPipelineAccessGuard } from './shared/guards/formations-pipeline-access.guard';
import { formationsQueueAuditorGuard } from './shared/guards/formations-queue-auditor.guard';
import { flatDocumentsRedirect } from './shared/guards/flat-documents-redirect.guard';
import { lensRedirectGuard } from './shared/guards/lens-redirect.guard';
import { marketingImpactAccessGuard } from './shared/guards/marketing-impact-access.guard';
import { meetupsLensGuard } from './shared/guards/meetups-lens.guard';
import { newsletterAccessGuard } from './shared/guards/newsletter-access.guard';
import { legacyOrgLensMatcher, legacyOrgLensRedirect } from './shared/utils/legacy-org-lens-redirect.utils';
import { orgPathParamGuard } from './shared/guards/org-path-param.guard';
import { orgClaOnlyPageGuard } from './shared/guards/org-cla-only-page.guard';
import { socialListeningAccessGuard } from './shared/guards/social-listening-access.guard';
import { orgRollUpSingleOrgPageGuard } from './shared/guards/org-rollup-single-org-page.guard';
import { orgRollUpUnavailablePageGuard } from './shared/guards/org-rollup-unavailable-page.guard';
import { orgSegmentMatchGuard } from './shared/guards/org-segment-match.guard';
import { cfOrgDonationsTabGuard, orgAuditLogFlagGuard } from './shared/guards/org-lens-flag.guard';
import { orgAuditLogAccessGuard } from './shared/guards/org-audit-log-access.guard';
import { akritesEnabledGuard } from './shared/guards/akrites-enabled.guard';
import { marketingOsEnabledGuard } from './shared/guards/marketing-os-enabled.guard';
import { mktgOsAgentsEnabledGuard } from './shared/guards/mktg-os-agents-enabled.guard';
import { myEventsRequestLensGuard } from './shared/guards/my-events-request-lens.guard';
import { openprofileMeLensGuard } from './shared/guards/openprofile-me-lens.guard';
import { profileRedesignEnabledGuard, profileRedesignOnlyGuard } from './shared/guards/profile-redesign.guard';
import { projectClaCreateGuard } from './shared/guards/project-cla-create.guard';
import { projectLensClaEnabledGuard } from './shared/guards/project-lens-cla-enabled.guard';
import { projectQueryParamGuard } from './shared/guards/project-query-param.guard';
import { settingsLensRedirectGuard } from './shared/guards/settings-lens-redirect.guard';
import { votePermalinkMatchGuard } from './shared/guards/vote-permalink-match.guard';
import { voteAnonymousSsrMatchGuard } from './shared/guards/vote-anonymous-ssr-match.guard';
import { voteTokenMatchGuard } from './shared/guards/vote-token-match.guard';
import { votePresenterGuard } from './shared/guards/vote-presenter.guard';
import { meetingPageRedesignGuard } from './shared/guards/meeting-page-redesign.guard';
import { publicCalendarRedesignGuard } from './shared/guards/public-calendar-redesign.guard';
import { AccountContextService } from './shared/services/account-context.service';

const loadOrgProfilePage = () => import('./modules/dashboards/org/org-profile/org-profile.component').then((m) => m.OrgProfileComponent);
const loadOrgRollUpUnavailablePage = () =>
  import('./modules/dashboards/org/org-rollup-unavailable/org-rollup-unavailable.component').then((m) => m.OrgRollUpUnavailableComponent);

/**
 * Org Lens page routes, EasyCLA included (its DR-004 exemption ended with lfx-self-serve#2743: the
 * legacy `/company/easycla*` mount stays one release for in-flight signing returns). Built by a
 * function so the same definitions can be mounted twice without sharing route objects: once under
 * `/company/{page}` (legacy form; Phase 5 adds the redirect guard) and once under
 * `/company/:orgSegment/{page}` (spec 050 address scheme).
 */
function orgLensPageRoutes(): Routes {
  return withRollUpUnavailablePages([
    {
      path: 'easycla',
      // A corporate CLA belongs to one company, so the roll-up redirects to its own home page (#4415, #4133).
      canActivate: [orgRollUpSingleOrgPageGuard, orgLensFullViewOnlyGuard(undefined, { keepForClaManager: true })],
      data: {
        lens: 'org',
        title: 'EasyCLA',
        description: 'Corporate CLAs your company has signed.',
        icon: 'fa-light fa-file-signature',
      },
      children: [
        {
          path: '',
          loadComponent: () => import('./modules/dashboards/org/org-easycla/org-easycla.component').then((m) => m.OrgEasyclaComponent),
        },
        {
          // Keyed on the CLA Group, not the CCLA signature (#2364): the group id is the only
          // identifier that exists before a signature does, which is what lets this address
          // be shared, and returned to after signing. Where an organization holds two
          // agreements at one group id — two signing entities — the clicked one is named by a
          // query parameter, so no second path shape is needed.
          //
          // One child for three states. The pre-sign preview shares this address rather than
          // a reserved word segment, because it is the same screen: a reserved segment would
          // have to be declared ahead of this one and is a second address for one page.
          path: ':claGroupId',
          data: { title: 'CLA Group', description: "Corporate CLA for one of your company's CLA Groups." },
          loadComponent: () =>
            import('./modules/dashboards/org/org-easycla/org-easycla-detail/org-easycla-detail.component').then((m) => m.OrgEasyclaDetailComponent),
        },
      ],
    },
    {
      // One Crowdfunding page for the company (#5838): Initiatives (#348) and Donations (#415) as tabs under a shared
      // header. Componentless parent; the shell renders the header and tab bar, each tab is a child route.
      path: 'crowdfunding',
      data: { lens: 'org', title: 'Crowdfunding', description: 'Crowdfunding initiatives and donations for your company.', icon: 'fa-light fa-box-dollar' },
      // Both tabs take one `orgUid`, so the roll-up redirects (#4415).
      // Hidden entirely in the all employee view (epic #5845): the route redirects to Overview and the API refuses an employee.
      canActivate: [orgRollUpSingleOrgPageGuard, orgLensFullViewOnlyGuard()],
      children: [
        {
          // The bare address has no tab child: the shell lands on the viewer's first tab once their grants have loaded.
          path: '',
          loadComponent: () => import('./modules/crowdfunding/org-crowdfunding/org-crowdfunding.component').then((m) => m.OrgCrowdfundingComponent),
          children: [
            {
              // `data` sits on each tab: a child of a component route only inherits it from an empty-path parent.
              path: 'initiatives',
              data: { lens: 'org', title: 'Crowdfunding', embedded: true },
              loadComponent: () => import('./modules/crowdfunding/my-initiatives/my-initiatives.component').then((m) => m.MyInitiativesComponent),
            },
            {
              // Dark-launched behind `cf-org-donations`.
              path: 'donations',
              canMatch: [cfOrgDonationsTabGuard],
              data: { lens: 'org', title: 'Crowdfunding', embedded: true },
              loadComponent: () => import('./modules/crowdfunding/org-donations/org-donations.component').then((m) => m.OrgDonationsComponent),
            },
            // The flag is off, so the Donations tab declined to match: land on Initiatives rather than leave Crowdfunding.
            { path: 'donations', redirectTo: 'initiatives' },
          ],
        },
        {
          path: 'initiatives/:slug',
          data: { title: 'Initiative' },
          loadComponent: () => import('./modules/crowdfunding/initiative-detail/initiative-detail.component').then((m) => m.InitiativeDetailComponent),
        },
      ],
    },
    // The pages before they became tabs (#5838): keep every old link, including an initiative's detail page.
    { path: 'initiatives', redirectTo: 'crowdfunding/initiatives' },
    { path: 'donations', redirectTo: 'crowdfunding/donations' },
    {
      path: 'overview',
      data: {
        lens: 'org',
        title: 'Company Overview',
        description: 'A summary of your company across the Linux Foundation.',
        icon: 'fa-light fa-grid-2',
        showDevelopmentNotice: true,
      },
      loadComponent: () => import('./modules/dashboards/org/org-overview/org-overview.component').then((m) => m.OrgOverviewComponent),
    },
    {
      path: 'memberships',
      canActivate: [orgLensFullViewOnlyGuard()],
      data: { lens: 'org', title: 'Memberships', description: 'Active memberships and tier history.', icon: 'fa-light fa-display' },
      loadComponent: () => import('./modules/dashboards/org/org-memberships/org-memberships.component').then((m) => m.OrgMembershipsComponent),
    },
    {
      path: 'memberships/:foundationSlug',
      canActivate: [orgLensFullViewOnlyGuard()],
      data: {
        lens: 'org',
        title: 'Membership Detail',
        description: 'Key contacts, board, governance, and documentation for a membership.',
        icon: 'fa-light fa-id-card',
      },
      loadComponent: () => import('./modules/dashboards/org/org-membership-detail/org-membership-detail.component').then((m) => m.OrgMembershipDetailComponent),
    },
    {
      path: 'projects',
      data: { lens: 'org', title: 'Projects', description: 'Projects your company participates in.', icon: 'fa-light fa-folder' },
      loadComponent: () => import('./modules/dashboards/org/org-projects/org-projects.component').then((m) => m.OrgProjectsComponent),
    },
    {
      path: 'projects/:projectSlug',
      data: {
        lens: 'org',
        title: 'Project Detail',
        description: "Your company's involvement and competitive standing on a project.",
        icon: 'fa-light fa-folder',
      },
      loadComponent: () => import('./modules/dashboards/org/org-project-detail/org-project-detail.component').then((m) => m.OrgProjectDetailComponent),
    },
    {
      // Componentless parent, so the page and its project detail child share one `data` block and one
      // place to declare any future match guard, rather than each child restating it.
      path: 'roi',
      data: {
        lens: 'org',
        title: 'ROI Metrics',
        description: "Modelled return on your company's open source investment.",
        icon: 'fa-light fa-chart-mixed-up-circle-dollar',
      },
      canActivate: [orgRollUpSingleOrgPageGuard],
      children: [
        {
          path: '',
          loadComponent: () => import('./modules/dashboards/org/org-roi/org-roi.component').then((m) => m.OrgRoiComponent),
        },
        {
          path: 'projects/:projectSlug',
          data: { title: 'Project ROI Detail', description: "Modelled return on your company's investment in one project." },
          loadComponent: () =>
            import('./modules/dashboards/org/org-roi/org-roi-project-detail/org-roi-project-detail.component').then((m) => m.OrgRoiProjectDetailComponent),
        },
      ],
    },
    {
      // INFO: Future Epic implementation — the Governance page is hidden; deep links
      // fall back to the org overview until the org governance feature is built.
      path: 'governance',
      redirectTo: 'overview',
      pathMatch: 'full',
    },
    {
      path: 'people',
      canActivate: [orgLensFullViewOnlyGuard()],
      data: { lens: 'org', title: 'People', description: 'Employees and contributors associated with your company.', icon: 'fa-light fa-users' },
      loadComponent: () => import('./modules/dashboards/org/org-people/org-people.component').then((m) => m.OrgPeopleComponent),
    },
    {
      path: 'contributions',
      data: {
        lens: 'org',
        title: 'Code Contributions',
        description: "Open-source contributions from your company's contributors.",
        icon: 'fa-light fa-code',
      },
      loadComponent: () => import('./modules/dashboards/org/org-contributions/org-contributions.component').then((m) => m.OrgContributionsComponent),
    },
    {
      path: 'events',
      data: { lens: 'org', title: 'Events', description: 'Events your company is sponsoring or attending.', icon: 'fa-light fa-calendar' },
      loadComponent: () => import('./modules/events/org-events-dashboard/org-events-dashboard.component').then((m) => m.OrgEventsDashboardComponent),
    },
    {
      path: 'training',
      data: {
        lens: 'org',
        title: 'Training & Certification',
        description: 'Training enrollments and certifications across your company.',
        icon: 'fa-light fa-graduation-cap',
      },
      loadComponent: () => import('./modules/dashboards/org/org-training/org-training.component').then((m) => m.OrgTrainingComponent),
    },
    {
      path: 'meetings',
      data: {
        lens: 'org',
        title: 'Meetings',
        description: "How your company's employees engage across Linux Foundation projects.",
        icon: 'fa-light fa-video',
      },
      canActivate: [orgRollUpSingleOrgPageGuard],
      loadComponent: () => import('./modules/dashboards/org/org-meetings/org-meetings.component').then((m) => m.OrgMeetingsComponent),
    },
    {
      path: 'groups',
      data: {
        lens: 'org',
        title: 'Groups',
        description: "Working groups and committees your company's employees participate in.",
        icon: 'fa-light fa-users-rectangle',
      },
      canActivate: [orgRollUpSingleOrgPageGuard, orgLensFullViewOnlyGuard()],
      loadComponent: () => import('./modules/dashboards/org/org-groups/org-groups.component').then((m) => m.OrgGroupsComponent),
    },
    {
      path: 'profile',
      data: { lens: 'org', title: 'Profile', description: 'Public-facing details about your company.', icon: 'fa-light fa-file' },
      // Single-organization by definition, so the roll-up redirects to its own home page (#4415, #4133).
      canActivate: [orgRollUpSingleOrgPageGuard, orgLensFullViewOnlyGuard()],
      loadComponent: loadOrgProfilePage,
    },
    {
      path: 'audit-log',
      data: {
        lens: 'org',
        title: 'Audit Log',
        description: "Every change to your company's LFX records, by employees, LF staff and automated syncs.",
        icon: 'fa-light fa-clock-rotate-left',
      },
      canMatch: [orgAuditLogFlagGuard],
      canActivate: [orgRollUpSingleOrgPageGuard, orgAuditLogAccessGuard],
      loadComponent: () => import('./modules/dashboards/org/org-audit-log/org-audit-log.component').then((m) => m.OrgAuditLogComponent),
    },
  ]);
}

/**
 * Declares the roll-up-unavailable page ahead of every page route that cannot render a family roll-up
 * yet, so on a roll-up that page never loads (#4133). Skips the roll-up pages (`ORG_LENS_ROLL_UP_PAGES`),
 * the single-organization pages, which send a roll-up home through `orgRollUpSingleOrgPageGuard`, and
 * redirects, which render nothing.
 */
function withRollUpUnavailablePages(pages: Routes): Routes {
  return pages.flatMap((page) =>
    !page.path || page.redirectTo || ORG_LENS_ROLL_UP_PAGES[page.path] === true || page.canActivate?.includes(orgRollUpSingleOrgPageGuard)
      ? [page]
      : [
          {
            path: page.path,
            // The page's own match guards first: a page this caller may not match must not be revealed
            // by its roll-up stand-in.
            canMatch: [...(page.canMatch ?? []), orgRollUpUnavailablePageGuard],
            data: page.data,
            children: [{ path: '**', loadComponent: loadOrgRollUpUnavailablePage }],
          },
          page,
        ]
  );
}

export const routes: Routes = [
  // Login-free vote link (`/votes/:id#vote_token=...`, #4363): a chrome-less top-level route mounted before the
  // authenticated shell so the token holder is never sent through login. The guard matches only in the browser and
  // only when the fragment carries a token; every other `/votes/*` URL falls through to the shell unchanged.
  {
    path: 'votes/:id',
    pathMatch: 'full',
    canMatch: [voteTokenMatchGuard],
    loadComponent: () => import('./modules/votes/vote-link-ballot/vote-link-ballot.component').then((m) => m.VoteLinkBallotComponent),
  },
  // Anonymous SSR of `/votes/:id` renders the same chrome-less page (its loading state) rather than the authenticated
  // shell, which the server-side `authGuard` would otherwise wave through for a logged-out visitor.
  {
    path: 'votes/:id',
    pathMatch: 'full',
    canMatch: [voteAnonymousSsrMatchGuard],
    loadComponent: () => import('./modules/votes/vote-link-ballot/vote-link-ballot.component').then((m) => m.VoteLinkBallotComponent),
  },
  // Newsletter invite / subscription-confirmation landing (#5235): chrome-less, no authGuard. Signed out,
  // the guest modal reads the signed token from the URL fragment; signed in, the page hands over to the
  // `/newsletters/my/:foundationSlug?invite=` confirm card. Declared ahead of the shell.
  {
    path: 'newsletters/invite',
    pathMatch: 'full',
    loadComponent: () =>
      import('./modules/newsletters/newsletter-invite-guest/newsletter-invite-guest.component').then((m) => m.NewsletterInviteGuestComponent),
  },
  // Signed-out newsletter permalink: a chrome-less page. On the server its Open Graph tags carry the issue
  // subject, so a link-preview crawler (LinkedIn, X) never unfurls the login page (#4940); in the browser a
  // signed-out reader gets the member-benefit email prompt (#5235). Signed-in visitors fall through to the shell.
  {
    path: 'newsletters/:projectSlug/:id',
    pathMatch: 'full',
    canMatch: [newsletterAnonymousSsrMatchGuard],
    loadComponent: () =>
      import('./modules/newsletters/newsletter-share-preview/newsletter-share-preview.component').then((m) => m.NewsletterSharePreviewComponent),
  },
  // Public event share kit (#6059): a chrome-less page any visitor can open, signed in or not. Declared ahead of the
  // shell because the shell owns `/events` (the events dashboard) and its trailing catch-all would otherwise claim it.
  {
    path: 'events/:eventSlug/share-kit',
    pathMatch: 'full',
    title: 'Share kit',
    loadComponent: () => import('./modules/events/share-kit/share-kit-page/share-kit-page.component').then((m) => m.ShareKitPageComponent),
  },
  // Public event page (#7936): chrome-less and open to any visitor, ahead of the shell for the same reason as the share kit. A full match
  // on one segment, so `/events`, `/events/:slug/register` and the share kit keep their own routes.
  {
    path: 'events/:slug',
    pathMatch: 'full',
    title: 'Event',
    loadComponent: () => import('./modules/events/public-event/public-event-page/public-event-page.component').then((m) => m.PublicEventPageComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layouts/main-layout/main-layout.component').then((m) => m.MainLayoutComponent),
    children: [
      // Me Lens dashboard (root route)
      {
        path: '',
        pathMatch: 'full',
        title: 'Dashboard',
        data: { lens: 'me' },
        loadComponent: () => import('./modules/dashboards/dashboard.component').then((m) => m.DashboardComponent),
      },
      // Foundation Lens dashboard (placeholder — reuses DashboardComponent for now)
      {
        path: 'foundation/overview',
        title: 'Foundation Dashboard',
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadComponent: () => import('./modules/dashboards/dashboard.component').then((m) => m.DashboardComponent),
      },
      // Foundation Lens — Health Metrics page (ED + LF Staff). Renders the LFXV2-3365 overview
      // replacement once health-metrics-overview-enabled is on; a single stable route/component
      // keeps SSR and the post-hydration flag decision on the same DOM tree (see HealthMetricsGateComponent).
      {
        path: 'foundation/health-metrics',
        title: 'Health Metrics',
        data: { lens: 'foundation' },
        canActivate: [dashboardAccessGuard, projectQueryParamGuard],
        loadComponent: () => import('./modules/dashboards/health-metrics-gate/health-metrics-gate.component').then((m) => m.HealthMetricsGateComponent),
        // No `redirectTo` on the empty child — `/foundation/health-metrics` must keep its exact URL,
        // since with the flag off the gate renders the legacy page and never mounts an outlet at all.
        children: [
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () =>
              import('./modules/dashboards/health-metrics-overview/health-metrics-overview.component').then((m) => m.HealthMetricsOverviewComponent),
          },
          {
            path: 'engagement',
            title: 'Health Metrics — Engagement',
            loadComponent: () =>
              import('./modules/dashboards/health-metrics-engagement/health-metrics-engagement.component').then((m) => m.HealthMetricsEngagementComponent),
          },
          {
            path: 'events',
            title: 'Health Metrics — Events',
            loadComponent: () =>
              import('./modules/dashboards/health-metrics-events/health-metrics-events.component').then((m) => m.HealthMetricsEventsComponent),
          },
          {
            path: 'members',
            title: 'Health Metrics — Members',
            loadComponent: () =>
              import('./modules/dashboards/health-metrics-members/health-metrics-members.component').then((m) => m.HealthMetricsMembersComponent),
          },
          {
            path: 'non-members',
            title: 'Health Metrics — Non-Members',
            loadComponent: () =>
              import('./modules/dashboards/health-metrics-non-members/health-metrics-non-members.component').then((m) => m.HealthMetricsNonMembersComponent),
          },
          {
            path: 'training',
            title: 'Health Metrics — Training',
            loadComponent: () =>
              import('./modules/dashboards/health-metrics-training/health-metrics-training.component').then((m) => m.HealthMetricsTrainingComponent),
          },
        ],
      },
      // Foundation Lens — Campaign Impact page (ED + LF Staff always; marketing_auditor when marketing-ops-fga-enabled is on — LF Staff still see only the Social Listening tab)
      {
        path: 'foundation/marketing-impact',
        title: 'Campaign Impact',
        data: { lens: 'foundation' },
        canActivate: [marketingImpactAccessGuard, projectQueryParamGuard],
        loadComponent: () => import('./modules/dashboards/marketing-impact/marketing-impact.component').then((m) => m.MarketingImpactComponent),
      },
      // Foundation Lens — Campaigns page (ED always; campaign_manager when marketing-ops-fga-enabled is on)
      {
        path: 'foundation/campaigns',
        title: 'Campaigns',
        data: { lens: 'foundation' },
        canActivate: [campaignAccessGuard, projectQueryParamGuard],
        loadComponent: () => import('./modules/dashboards/campaigns/campaigns.component').then((m) => m.CampaignsComponent),
      },
      // Foundation Lens — Social Listening page (ED + LF Staff; members of the foundation's groups that opt in)
      {
        path: 'foundation/social-listening',
        title: 'Social Listening',
        data: { lens: 'foundation' },
        canActivate: [socialListeningAccessGuard], // also seeds the foundation from ?project=
        loadComponent: () => import('./modules/dashboards/social-listening/social-listening.component').then((m) => m.SocialListeningComponent),
      },
      // Foundation Lens — Participating Companies page (ED + LF Staff, same policy as Health Metrics; #5697)
      {
        path: 'foundation/participating-orgs',
        title: 'Participating Companies',
        data: { lens: 'foundation' },
        canActivate: [dashboardAccessGuard, projectQueryParamGuard],
        loadComponent: () =>
          import('./modules/dashboards/foundation-participating-orgs/foundation-participating-orgs.component').then(
            (m) => m.FoundationParticipatingOrgsComponent
          ),
      },
      // Foundation Lens — Projects page
      {
        path: 'foundation/projects',
        title: 'Projects',
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadComponent: () => import('./modules/dashboards/foundation-projects/foundation-projects.component').then((m) => m.FoundationProjectsComponent),
      },
      // Project Lens dashboard (placeholder — reuses DashboardComponent for now). Every project lands here, formation-stage
      // ones included. The guard must also re-run when only `?project=` changes — the project selector re-enters the lens that
      // way while already on this route (`NavMenuBase.contextSwitchTarget`), and the default `paramsChange` policy would let
      // that navigation complete without re-validating the project.
      {
        path: 'project/overview',
        title: 'Project Dashboard',
        data: { lens: 'project' },
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        canActivate: [projectQueryParamGuard],
        loadComponent: () => import('./modules/dashboards/dashboard.component').then((m) => m.DashboardComponent),
      },
      // The formation checklist page is retired (#7028): nothing in LFX shows a formation checklist. The old path keeps working for
      // bookmarks and old links and lands on the project overview, with `?project=` carried over so the project context is unchanged.
      // A function, not a string: a relative target resolves against the parent route's segments (it landed on /project/project/overview),
      // and an absolute string target drops the query string, so the absolute tree is built here with `?project=` and the rest carried over.
      {
        path: 'project/formation',
        pathMatch: 'full',
        redirectTo: ({ queryParams }) => inject(Router).createUrlTree(['/project/overview'], { queryParams }),
      },
      // Participating Organizations (#2091) — companies contributing code to the project, split by parent-foundation
      // membership. Project-only (no foundation counterpart, so not in LENS_REDIRECT_RESOURCES). Executive directors
      // and LF staff only (as Health Metrics). The guard checks the role only; the sidebar entry is hidden unless the
      // ED's scope covers the active project, and the BFF scopes an ED to projects under a foundation they direct
      // (a direct URL outside that scope gets a 403 and the no-access state) and requires project `viewer`.
      {
        path: 'project/participating-orgs',
        title: 'Participating Companies',
        data: { lens: 'project', accessDeniedRedirect: '/project/overview' },
        // As on project/overview: a `?project=` change on this same route must re-run
        // projectQueryParamGuard, which seeds the project context the page reads its slug from.
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        canActivate: [dashboardAccessGuard, projectQueryParamGuard],
        loadComponent: () => import('./modules/dashboards/participating-orgs/participating-orgs.component').then((m) => m.ParticipatingOrgsComponent),
      },
      {
        path: 'project/easycla',
        title: 'EasyCLA',
        data: { lens: 'project' },
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        canMatch: [projectLensClaEnabledGuard],
        canActivate: [projectQueryParamGuard],
        loadComponent: () => import('./modules/project-easycla/project-easycla.component').then((m) => m.ProjectEasyclaComponent),
      },
      {
        path: 'project/easycla/cla-groups/new',
        title: 'Add new CLA Group',
        data: { lens: 'project' },
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        canMatch: [projectLensClaEnabledGuard],
        canActivate: [projectClaCreateGuard, projectQueryParamGuard],
        canDeactivate: [(component: { canLeave(): boolean | Promise<boolean> }) => component.canLeave()],
        loadComponent: () =>
          import('./modules/project-easycla/project-cla-group-create/project-cla-group-create.component').then((m) => m.ProjectClaGroupCreateComponent),
      },
      {
        path: 'project/easycla/cla-groups/:claGroupId',
        title: 'EasyCLA',
        data: { lens: 'project' },
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        canMatch: [projectLensClaEnabledGuard],
        canActivate: [projectQueryParamGuard],
        loadComponent: () =>
          import('./modules/project-easycla/project-cla-group-detail/project-cla-group-detail.component').then((m) => m.ProjectClaGroupDetailComponent),
      },
      // Pre-rename addresses (#5064): every `/org/…` form — `/org`, `/org/not-found`, `/org/{slug|SFID}/{page}`,
      // the legacy `/org/{page}` — redirects to the same address under `/company`, query and fragment kept.
      // The Express layer answers full page loads with a 301 before this runs; this covers in-app and
      // client-side navigations. Declared before the `company` nodes so nothing there can claim `org`.
      {
        matcher: legacyOrgLensMatcher,
        redirectTo: legacyOrgLensRedirect,
      },
      // Company Lens dead end (spec 050 US4/US5, FR-022). Declared BEFORE the `company` node, as a sibling
      // outside the `company/:orgSegment` subtree: `orgPathParamGuard` (CanActivate on that subtree)
      // redirects here, so the address must resolve without re-entering the guard that sent the
      // viewer to it (no loop).
      {
        path: `${ORG_LENS_URL_ROOT}/not-found`,
        title: 'Company Not Found',
        data: { lens: 'org' },
        loadComponent: () => import('./modules/dashboards/org/org-not-found/org-not-found.component').then((m) => m.OrgNotFoundComponent),
      },
      // Org Lens (GA), addressed `/company/…` — unresolvable addresses land on the dead end above via `orgPathParamGuard`.
      {
        path: ORG_LENS_URL_ROOT,
        data: { lens: 'org' },
        children: [
          {
            // Bare `/org` names no organization, so the restored selection picks the home page: a roll-up's
            // is Memberships. Decided here because the unavailable-page guard reads the URL being recognized,
            // which after this redirect is still `/org`, not `/org/overview` (#4133).
            path: '',
            pathMatch: 'full',
            redirectTo: () => (inject(AccountContextService).isRollUp() ? ORG_LENS_ROLL_UP_HOME_PAGE : 'overview'),
          },
          // Legacy `/company/{page}` addresses (no organization named) (spec 050 Phase 5 adds the default-organization redirect guard).
          ...orgLensPageRoutes(),
          {
            // `/company/{CDP id}/{section}`: a company seen only in open source activity. Declared
            // before `:orgSegment` and matched only by a CDP-shaped segment, which `isOrgSlugSegment` rejects, so the
            // two trees never share an address. The shell renders every outcome in place: an outsider, an unknown and
            // a malformed id read the same. The id is never adopted as the selected B2B company.
            path: ':cdpId',
            canMatch: [cdpCompanyMatchGuard],
            canActivate: [cdpCompanyGuard],
            data: { lens: 'org' },
            loadComponent: () => import('./modules/dashboards/company/cdp-company-shell/cdp-company-shell.component').then((m) => m.CdpCompanyShellComponent),
            loadChildren: () => import('./modules/dashboards/company/cdp-company.routes').then((m) => m.CDP_COMPANY_ROUTES),
          },
          {
            // Spec 050 — `/company/{orgSegment}/{page}`: the organization is named in the address (slug, or
            // 18-char SFID when it has none). Declared after every static page so a page name can never
            // be taken for an organization; the matcher rejects those values as belt-and-braces and the
            // guard resolves the segment through the access-filtered BFF before any child renders.
            path: `:${ORG_SEGMENT_PARAM}`,
            canMatch: [orgSegmentMatchGuard],
            canActivate: [orgPathParamGuard],
            // M3: a CLA-only organization opens the EasyCLA page only; runs after the address is adopted.
            canActivateChild: [orgClaOnlyPageGuard],
            data: { lens: 'org' },
            children: [
              {
                path: '',
                pathMatch: 'full',
                redirectTo: ({ params }) =>
                  isOrgRollUpSegment(normalizeOrgSegment(params[ORG_SEGMENT_PARAM] ?? '')) ? ORG_LENS_ROLL_UP_HOME_PAGE : 'overview',
              },
              ...orgLensPageRoutes(),
            ],
          },
        ],
      },
      // Foundation Lens — feature routes (lens-tagged so deep links restore the foundation lens)
      {
        path: 'foundation/meetings',
        title: 'Foundation Meetings',
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/meetings/meetings.routes').then((m) => m.MEETING_ROUTES),
      },
      {
        // Foundation lens event workspace (#6720). Declared ahead of `foundation/events`, whose lazy children own only the list.
        path: 'foundation/events/:eventId',
        title: 'Event Workspace',
        data: { lens: 'foundation' },
        canActivate: [dashboardAccessGuard, projectQueryParamGuard],
        loadComponent: () => import('./modules/events/foundation-event-workspace/event-workspace-page.component').then((m) => m.EventWorkspacePageComponent),
      },
      {
        path: 'foundation/events',
        title: 'Foundation Events',
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/events/events.routes').then((m) => m.EVENTS_ROUTES),
      },
      {
        path: 'foundation/mailing-lists',
        title: `Foundation ${MAILING_LIST_LABEL.plural}`,
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/mailing-lists/mailing-lists.routes').then((m) => m.MAILING_LIST_ROUTES),
      },
      {
        path: 'foundation/groups',
        title: `Foundation ${COMMITTEE_LABEL.plural}`,
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/committees/committees.routes').then((m) => m.COMMITTEE_ROUTES),
      },
      {
        path: 'foundation/documents',
        title: `Foundation ${DOCUMENT_LABEL.plural}`,
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/documents/documents.routes').then((m) => m.DOCUMENT_ROUTES),
      },
      // Initiatives attributed to the lens project (#347) — the My Initiatives page, scoped by `data.lens`.
      {
        path: 'foundation/initiatives',
        title: 'Foundation Initiatives',
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadComponent: () => import('./modules/crowdfunding/my-initiatives/my-initiatives.component').then((m) => m.MyInitiativesComponent),
      },
      {
        path: 'foundation/initiatives/:slug',
        title: 'Initiative',
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadComponent: () => import('./modules/crowdfunding/initiative-detail/initiative-detail.component').then((m) => m.InitiativeDetailComponent),
      },
      // Every mentorship program of the lens foundation and its sub-projects (lfx-mentorship#398), scoped by `data.lens`.
      {
        path: 'foundation/mentorship',
        title: 'Mentorship Programs',
        data: { lens: 'foundation' },
        // The list, program and wizard share this parent, so a `?project=` change between them (Back/Forward to an older
        // selection) must re-run projectQueryParamGuard, as on project/participating-orgs.
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/mentorship/mentorship.routes').then((m) => m.MENTORSHIP_LENS_ROUTES),
      },
      // Formations page (GH-1958) — the Pipeline and Project proposals tabs, dark-launched behind `formation-enabled`
      // (CanMatch), auditor-only (CanActivate). projectQueryParamGuard seeds an explicit selection from a `?project=<slug>`
      // deep link, same as every other `foundation/*` route.
      {
        path: 'foundation/formations',
        title: 'Formations',
        data: { lens: 'foundation' },
        canMatch: [formationEnabledGuard],
        // #7028: viewers who cannot see the Pipeline (not formation team or LF staff, or a non-LF foundation) go to the overview.
        canActivate: [formationsQueueAuditorGuard, formationsPipelineAccessGuard, projectQueryParamGuard],
        loadComponent: () => import('./modules/formations/formations-queue/formations-queue.component').then((m) => m.FormationsQueueComponent),
      },
      // The per-formation page is retired (#7083): a project in formation uses its own Dashboard. The old path keeps working for
      // bookmarks and lands there with `?project=` set to the project. A function with an absolute tree (a relative target resolved
      // to /project/project/overview, #7056); other query params are carried over. No guard: Angular refuses `redirectTo` with `canMatch`, and the
      // Dashboard it lands on applies its own.
      {
        path: 'foundation/formations/:projectSlug',
        pathMatch: 'full',
        redirectTo: ({ params, queryParams }) =>
          inject(Router).createUrlTree(['/project/overview'], { queryParams: { ...queryParams, project: params['projectSlug'] } }),
      },
      // Marketing OS agents — dark-launched behind `mktg-os-agents-enabled` (CanMatch); invisible when the flag is off.
      {
        path: `foundation/${MKTG_OS_AGENTS_ROUTE_SEGMENT}`,
        title: MKTG_OS_AGENTS_LABEL.nav,
        data: { lens: 'foundation' },
        canMatch: [mktgOsAgentsEnabledGuard],
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/mktg-os-agents/mktg-os-agents.routes').then((m) => m.MKTG_OS_AGENTS_ROUTES),
      },
      // Native Marketing OS: dark-launched behind `marketing-os-native` (CanMatch); invisible when the flag is off.
      {
        path: `foundation/${MARKETING_OS_ROUTE_SEGMENT}`,
        title: MARKETING_OS_LABEL.title,
        data: { lens: 'foundation' },
        canMatch: [marketingOsEnabledGuard],
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/marketing-os/marketing-os.routes').then((m) => m.MARKETING_OS_ROUTES),
      },
      {
        path: 'foundation/votes',
        title: `Foundation ${VOTE_LABEL.plural}`,
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/votes/votes.routes').then((m) => m.VOTE_ROUTES),
      },
      {
        path: 'foundation/surveys',
        title: `Foundation ${SURVEY_LABEL.plural}`,
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/surveys/surveys.routes').then((m) => m.SURVEY_ROUTES),
      },
      {
        path: 'foundation/newsletters',
        title: 'Foundation Newsletters',
        data: { lens: 'foundation' },
        canActivate: [newsletterAccessGuard, projectQueryParamGuard],
        loadChildren: () => import('./modules/newsletters/newsletters.routes').then((m) => m.NEWSLETTER_ROUTES),
      },
      {
        path: 'foundation/settings',
        title: 'Permissions',
        data: { lens: 'foundation' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/settings/settings.routes').then((m) => m.SETTINGS_ROUTES),
      },
      // Project Lens — feature routes (lens-tagged so deep links restore the project lens)
      {
        path: 'project/meetings',
        title: 'Project Meetings',
        data: { lens: 'project' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/meetings/meetings.routes').then((m) => m.MEETING_ROUTES),
      },
      {
        path: 'project/mailing-lists',
        title: `Project ${MAILING_LIST_LABEL.plural}`,
        data: { lens: 'project' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/mailing-lists/mailing-lists.routes').then((m) => m.MAILING_LIST_ROUTES),
      },
      {
        path: 'project/groups',
        title: `Project ${COMMITTEE_LABEL.plural}`,
        data: { lens: 'project' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/committees/committees.routes').then((m) => m.COMMITTEE_ROUTES),
      },
      {
        path: 'project/documents',
        title: `Project ${DOCUMENT_LABEL.plural}`,
        data: { lens: 'project' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/documents/documents.routes').then((m) => m.DOCUMENT_ROUTES),
      },
      // Initiatives attributed to the lens project (#347) — the My Initiatives page, scoped by `data.lens`.
      {
        path: 'project/initiatives',
        title: 'Project Initiatives',
        data: { lens: 'project' },
        canActivate: [projectQueryParamGuard],
        loadComponent: () => import('./modules/crowdfunding/my-initiatives/my-initiatives.component').then((m) => m.MyInitiativesComponent),
      },
      {
        path: 'project/initiatives/:slug',
        title: 'Initiative',
        data: { lens: 'project' },
        canActivate: [projectQueryParamGuard],
        loadComponent: () => import('./modules/crowdfunding/initiative-detail/initiative-detail.component').then((m) => m.InitiativeDetailComponent),
      },
      // Every mentorship program of the lens project (lfx-mentorship#398) — the Mentorship Admin pages, scoped by `data.lens`.
      {
        path: 'project/mentorship',
        title: 'Mentorship Programs',
        data: { lens: 'project' },
        // As on foundation/mentorship: a `?project=` change between the list, program and wizard re-runs the guard.
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/mentorship/mentorship.routes').then((m) => m.MENTORSHIP_LENS_ROUTES),
      },
      // Marketing OS agents — dark-launched behind `mktg-os-agents-enabled` (CanMatch); invisible when the flag is off.
      {
        path: `project/${MKTG_OS_AGENTS_ROUTE_SEGMENT}`,
        title: MKTG_OS_AGENTS_LABEL.nav,
        data: { lens: 'project' },
        canMatch: [mktgOsAgentsEnabledGuard],
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/mktg-os-agents/mktg-os-agents.routes').then((m) => m.MKTG_OS_AGENTS_ROUTES),
      },
      // Native Marketing OS: dark-launched behind `marketing-os-native` (CanMatch); invisible when the flag is off.
      {
        path: `project/${MARKETING_OS_ROUTE_SEGMENT}`,
        title: MARKETING_OS_LABEL.title,
        data: { lens: 'project' },
        canMatch: [marketingOsEnabledGuard],
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/marketing-os/marketing-os.routes').then((m) => m.MARKETING_OS_ROUTES),
      },
      {
        path: 'project/votes',
        title: `Project ${VOTE_LABEL.plural}`,
        data: { lens: 'project' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/votes/votes.routes').then((m) => m.VOTE_ROUTES),
      },
      {
        path: 'project/surveys',
        title: `Project ${SURVEY_LABEL.plural}`,
        data: { lens: 'project' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/surveys/surveys.routes').then((m) => m.SURVEY_ROUTES),
      },
      {
        path: 'project/newsletters',
        title: 'Project Newsletters',
        data: { lens: 'project' },
        canActivate: [newsletterAccessGuard, projectQueryParamGuard],
        loadChildren: () => import('./modules/newsletters/newsletters.routes').then((m) => m.NEWSLETTER_ROUTES),
      },
      {
        path: 'project/settings',
        title: 'Permissions',
        data: { lens: 'project' },
        canActivate: [projectQueryParamGuard],
        loadChildren: () => import('./modules/settings/settings.routes').then((m) => m.SETTINGS_ROUTES),
      },
      {
        path: 'meetings',
        title: 'Meetings',
        canActivate: [openprofileMeLensGuard, lensRedirectGuard, projectQueryParamGuard],
        loadChildren: () => import('./modules/meetings/meetings.routes').then((m) => m.MEETING_ROUTES),
      },
      {
        path: 'meetups',
        title: 'Meetups',
        canActivate: [meetupsLensGuard],
        loadChildren: () => import('./modules/meetups/meetups.routes').then((m) => m.MEETUPS_ROUTES),
      },
      {
        path: 'groups',
        title: COMMITTEE_LABEL.plural,
        canMatch: [authenticatedMatchGuard],
        canActivate: [lensRedirectGuard, projectQueryParamGuard],
        loadChildren: () => import('./modules/committees/committees.routes').then((m) => m.COMMITTEE_ROUTES),
      },
      {
        path: 'mailing-lists',
        title: MAILING_LIST_LABEL.plural,
        canActivate: [lensRedirectGuard, projectQueryParamGuard],
        loadChildren: () => import('./modules/mailing-lists/mailing-lists.routes').then((m) => m.MAILING_LIST_ROUTES),
      },
      {
        // Vote detail page (#3913), the canonical shareable vote permalink (#3659) and the target of
        // vote reminder emails. Mounted ahead of the lens-redirected `votes` mount below so the URL never
        // rewrites to /foundation/... or /project/.... No `data.lens` and no `lensRedirectGuard`: opening
        // a vote keeps the lens the user came from while the URL stays /votes/:id. Access is decided in
        // the component: a vote the user can't view renders the shared not-found page in place (HTTP 404
        // under SSR). `pathMatch: 'full'` leaves `votes/:id/edit` on the mount below; the match guard
        // does the same for `votes/create`.
        path: 'votes/:id',
        pathMatch: 'full',
        title: VOTE_LABEL.singular,
        data: { preload: false },
        canMatch: [votePermalinkMatchGuard],
        canActivate: [authGuard],
        loadComponent: () => import('./modules/votes/vote-detail/vote-detail.component').then((m) => m.VoteDetailComponent),
      },
      {
        path: 'votes',
        title: VOTE_LABEL.plural,
        canActivate: [lensRedirectGuard, projectQueryParamGuard],
        loadChildren: () => import('./modules/votes/votes.routes').then((m) => m.VOTE_ROUTES),
      },
      {
        path: 'surveys',
        title: SURVEY_LABEL.plural,
        canActivate: [lensRedirectGuard, projectQueryParamGuard],
        loadChildren: () => import('./modules/surveys/surveys.routes').then((m) => m.SURVEY_ROUTES),
      },
      {
        // Personal reader: route data restores Me on deep links from any lens.
        path: 'newsletters/my',
        pathMatch: 'full',
        title: 'Newsletters',
        data: { lens: 'me', preload: false },
        canActivate: [authGuard],
        loadComponent: () =>
          import('./modules/newsletters/my-newsletter-foundations/my-newsletter-foundations.component').then((m) => m.MyNewsletterFoundationsComponent),
      },
      {
        // One foundation's newsletters (#3483), and where a newsletter invite lands
        // (`?invite=<group uid>`). Must stay ahead of the `newsletters/:projectSlug/:id`
        // permalink, which would otherwise read `my` as a project slug.
        path: 'newsletters/my/:foundationSlug',
        title: 'Newsletters',
        data: { lens: 'me', preload: false },
        canActivate: [authGuard],
        loadComponent: () => import('./modules/newsletters/my-newsletters/my-newsletters.component').then((m) => m.MyNewslettersComponent),
      },
      {
        // Canonical shareable newsletter permalink (GH-1550). Mounted ahead of
        // the lens-redirected `newsletters` mount below so the URL never
        // rewrites to /foundation/... or /project/..., whose mount-level
        // newsletterAccessGuard would block non-manager readers. Any
        // authenticated user may view sent issues; drafts 404 in-place for
        // non-writers (enforced in the component).
        path: 'newsletters/:projectSlug/:id',
        title: 'Newsletter',
        canActivate: [authGuard],
        loadComponent: () => import('./modules/newsletters/newsletter-reader/newsletter-reader.component').then((m) => m.NewsletterReaderComponent),
      },
      {
        path: 'newsletters',
        title: 'Newsletters',
        // Publisher children apply newsletterAccessGuard in newsletters.routes.ts;
        // the personal reader has its own Me-only route above.
        canActivate: [lensRedirectGuard, projectQueryParamGuard],
        loadChildren: () => import('./modules/newsletters/newsletters.routes').then((m) => m.NEWSLETTER_ROUTES),
      },
      {
        // Me-lens My Documents is removed (#2990). Foundation and project still have their
        // own mounts above; this flat path only redirects so old links do not 404.
        path: 'documents',
        pathMatch: 'full',
        redirectTo: flatDocumentsRedirect,
      },
      {
        // Me lens → /profile/settings (canonical); foundation/project → lens-prefixed settings.
        path: 'settings',
        title: 'Settings',
        canActivate: [settingsLensRedirectGuard, projectQueryParamGuard],
        loadChildren: () => import('./modules/settings/settings.routes').then((m) => m.SETTINGS_ROUTES),
      },
      {
        // The Profile page (#6082), behind the profile redesign flag; with it off, `/profile` falls through to the hub below.
        path: 'profile',
        pathMatch: 'full',
        title: 'Profile',
        data: { lens: 'me' },
        canMatch: [profileRedesignOnlyGuard],
        loadComponent: () => import('./modules/profile/profile-page/profile-page.component').then((m) => m.ProfilePageComponent),
      },
      {
        // A Me page, like crowdfunding/mentorship/formations: `data.lens: 'me'` makes every way in (a
        // link from another lens, a deep link, a refresh, back/forward) switch to the Me lens and its
        // menu (MainLayoutComponent.syncLensFromRoute), rather than keeping the previous lens (#2533).
        path: 'profile',
        title: 'Profile',
        data: { lens: 'me' },
        loadChildren: () => import('./modules/profile/profile.routes').then((m) => m.PROFILE_ROUTES),
      },
      {
        // Account & Settings (#6067): the hub's account tabs behind the profile redesign flag, a Me page like /profile.
        path: 'account',
        title: 'Account & Settings',
        data: { lens: 'me' },
        canMatch: [profileRedesignEnabledGuard],
        loadChildren: () => import('./modules/account/account.routes').then((m) => m.ACCOUNT_ROUTES),
      },
      {
        path: 'me/training',
        title: 'Training & Certifications',
        loadChildren: () => import('./modules/trainings/trainings.routes').then((m) => m.TRAINING_ROUTES),
      },
      {
        path: 'badges',
        title: 'Badges',
        loadChildren: () => import('./modules/badges/badges.routes').then((m) => m.BADGE_ROUTES),
      },
      {
        // Transactions now live as a Profile tab — redirect the legacy path.
        path: 'me/transactions',
        redirectTo: 'profile/transactions',
        pathMatch: 'full',
      },
      {
        // Register deep link (#6530): placeholder until the real flow (#6531). Mounted ahead of the generic events mount and, like the vote
        // permalink, without lensRedirectGuard / project guards so the persisted lens (Project, Foundation) cannot rewrite the canonical URL.
        path: 'events/:slug/register',
        pathMatch: 'full',
        title: 'Register',
        data: { preload: false },
        canActivate: [authGuard],
        loadComponent: () => import('./modules/events/event-register/event-register.component').then((m) => m.EventRegisterComponent),
      },
      {
        path: 'events',
        title: 'Events',
        canActivate: [openprofileMeLensGuard, myEventsRequestLensGuard, lensRedirectGuard, projectQueryParamGuard],
        loadChildren: () => import('./modules/events/events.routes').then((m) => m.EVENTS_ROUTES),
      },
      {
        path: 'crowdfunding',
        title: 'Crowdfunding',
        data: { lens: 'me' },
        loadChildren: () => import('./modules/crowdfunding/crowdfunding.routes').then((m) => m.CROWDFUNDING_ROUTES),
      },
      {
        path: 'mentorship',
        title: 'Mentorship',
        data: { lens: 'me' },
        loadChildren: () => import('./modules/mentorship/mentorship.routes').then((m) => m.MENTORSHIP_ROUTES),
      },
      {
        // My Formations (#2753, rebuilt in #7028) — the Me-lens list of projects in formation the caller
        // belongs to, off the dashboard. A Me-only page like crowdfunding/mentorship: `data.lens: 'me'`
        // makes a deep link switch to the Me lens (MainLayoutComponent.syncLensFromRoute) instead of
        // lensRedirectGuard rewriting it to /foundation/formations (the auditor-only queue) or the
        // non-existent /project/formations. No projectQueryParamGuard either: the page carries no
        // `?project=` context of its own. Dark-launched behind `formation-enabled` (CanMatch; denies
        // to Dashboard).
        path: 'formations',
        title: 'Formations',
        data: { lens: 'me' },
        canMatch: [formationMeEnabledGuard],
        loadComponent: () => import('./modules/formations/my-formations/my-formations.component').then((m) => m.MyFormationsComponent),
      },
      {
        // Propose a project (#3037) — the intake form behind My Formations' header CTA. Open to any
        // signed-in user (no project grant needed), same Me lens and the same `formation-enabled`
        // dark-launch gate as My Formations above.
        path: 'formations/propose',
        title: 'Propose a project',
        data: { lens: 'me' },
        canMatch: [formationMeEnabledGuard],
        loadComponent: () => import('./modules/formations/propose-project/propose-project.component').then((m) => m.ProposeProjectComponent),
      },
      {
        path: 'me/events',
        redirectTo: 'events',
        pathMatch: 'full',
      },
      {
        path: 'me/meetups',
        redirectTo: 'meetups',
        pathMatch: 'full',
      },
      {
        path: 'me/badges',
        redirectTo: 'badges',
        pathMatch: 'full',
      },
      {
        path: 'ossprey',
        redirectTo: 'akrites',
        pathMatch: 'prefix',
      },
      {
        path: 'akrites',
        title: 'Akrites Program',
        canMatch: [akritesEnabledGuard],
        loadChildren: () => import('./modules/akrites/akrites.routes').then((m) => m.AKRITES_ROUTES),
      },
    ],
  },
  // Public-facing user documentation portal (LFXV2-2001).
  // Sibling of the authGuard'd root: every /docs/** URL renders inside
  // DocsLayoutComponent without requiring authentication. The auth-aware
  // shell (full chrome for signed-in users vs. minimal docs sidebar for
  // unauthenticated visitors) is implemented inside DocsLayoutComponent
  // itself (research R6) so the URL is identical across auth states (FR-009c).
  {
    path: 'docs',
    title: 'LFX Documentation',
    loadComponent: () => import('./layouts/docs-layout/docs-layout.component').then((m) => m.DocsLayoutComponent),
    loadChildren: () => import('./modules/docs/docs.routes').then((m) => m.DOCS_ROUTES),
  },
  // Chrome-less presenter (#4140): top-level sibling of the MainLayout root so it renders full-viewport with no navbar/sidebar.
  // A child of votes.routes.ts would inherit the shell. Gated on vote#writer; must precede the in-shell `**` catch-all.
  {
    path: 'votes/:id/present',
    title: 'Present Vote',
    canActivate: [authGuard, votePresenterGuard],
    data: { preload: false },
    loadComponent: () => import('./modules/votes/vote-presenter/vote-presenter.component').then((m) => m.VotePresenterComponent),
  },
  // Paired like `meetings/:id` below: the redesigned not-found page when `meetingPageRedesignGuard` matches, else the legacy one.
  // All four top-level meeting routes defer the writer-grants lookup: these pages never read it (#6417/#6418).
  {
    path: 'meetings/not-found',
    title: 'Meeting Not Found',
    canMatch: [meetingPageRedesignGuard],
    data: { [DEFER_WRITER_GRANTS_ROUTE_DATA_KEY]: true },
    loadComponent: () => import('./modules/meetings/meeting-page/not-found/meeting-page-not-found.component').then((m) => m.MeetingPageNotFoundComponent),
  },
  {
    path: 'meetings/not-found',
    title: 'Meeting Not Found',
    data: { [DEFER_WRITER_GRANTS_ROUTE_DATA_KEY]: true },
    loadComponent: () => import('./modules/meetings/meeting-not-found/meeting-not-found.component').then((m) => m.MeetingNotFoundComponent),
  },
  // Paired by path: the redesigned page when `meetingPageRedesignGuard` matches, else the legacy page below.
  // Fallback rule: whatever the redesigned page doesn't serve yet (see `MeetingPageComponent`) renders the legacy page.
  {
    path: 'meetings/:id',
    title: 'Meeting',
    canMatch: [meetingPageRedesignGuard],
    data: { [DEFER_WRITER_GRANTS_ROUTE_DATA_KEY]: true },
    loadComponent: () => import('./modules/meetings/meeting-page/meeting-page.component').then((m) => m.MeetingPageComponent),
  },
  {
    path: 'meetings/:id',
    title: 'Meeting',
    data: { [DEFER_WRITER_GRANTS_ROUTE_DATA_KEY]: true },
    loadComponent: () => import('./modules/meetings/meeting-join/meeting-join.component').then((m) => m.MeetingJoinComponent),
  },
  {
    path: 'groups/not-found',
    title: 'Group Not Found',
    loadComponent: () => import('./modules/groups/group-not-found/group-not-found.component').then((m) => m.GroupNotFoundComponent),
  },
  {
    path: 'groups/:id',
    title: COMMITTEE_LABEL.singular,
    loadComponent: () => import('./modules/groups/group-detail/group-detail.component').then((m) => m.GroupDetailComponent),
  },
  // Public contributor profile (LFXV2-2631). Sibling of the authGuard'd root so /u/:username
  // renders for anonymous visitors; a missing or private profile renders an inline not-found view
  // (no reserved `/u/...` path), so a contributor whose username is e.g. `not-found` still resolves.
  {
    path: 'u/:username',
    title: 'Profile',
    loadComponent: () => import('./modules/public-profile/public-profile-page/public-profile-page.component').then((m) => m.PublicProfilePageComponent),
  },
  // Public foundation groups directory — lists all public groups for a foundation (no auth required).
  {
    path: 'foundations/:foundationSlug/groups',
    title: COMMITTEE_LABEL.plural,
    loadComponent: () => import('./modules/groups/public-foundation-groups/public-foundation-groups.component').then((m) => m.PublicFoundationGroupsComponent),
  },
  // Public project groups directory — lists all public groups for a project (no auth required).
  {
    path: 'projects/:projectSlug/groups',
    title: COMMITTEE_LABEL.plural,
    loadComponent: () => import('./modules/groups/public-project-groups/public-project-groups.component').then((m) => m.PublicProjectGroupsComponent),
  },
  // Public project calendar — month/week calendar of a project's public meetings, optionally scoped
  // to a single committee via ?committee=<uid> (no auth required). Paired like `meetings/:id`: the redesign when
  // `publicCalendarRedesignGuard` matches, else the legacy page below.
  {
    path: 'projects/:projectSlug/calendar',
    title: 'Calendar',
    canMatch: [publicCalendarRedesignGuard],
    loadComponent: () => import('./modules/meetings/public-calendar-page/public-calendar-page.component').then((m) => m.PublicCalendarPageComponent),
  },
  {
    path: 'projects/:projectSlug/calendar',
    title: 'Calendar',
    loadComponent: () => import('./modules/meetings/public-project-calendar/public-project-calendar.component').then((m) => m.PublicProjectCalendarComponent),
  },
  // Invite acceptance — authGuard preserves ?token= through the Auth0 login redirect.
  {
    path: 'invite',
    title: 'Accept Invite',
    canActivate: [authGuard],
    loadComponent: () => import('./modules/invite/invite.component').then((m) => m.InviteComponent),
  },
  // Error page is outside the auth guard so expired/invalid links are visible without login.
  {
    path: 'invite/error',
    title: 'Invite Error',
    loadComponent: () => import('./modules/invite/invite-error/invite-error.component').then((m) => m.InviteErrorComponent),
  },
  // Branded landing for browser-navigation auth failures (e.g. a Valkey session-store write
  // fault) redirected here by the server instead of receiving a raw JSON error body. Outside the
  // auth guard since the whole point is reaching it without a valid session.
  {
    path: 'auth-error',
    title: 'Sign-in Error',
    loadComponent: () => import('./modules/auth-error/auth-error.component').then((m) => m.AuthErrorComponent),
  },
  // Trailing in-shell catch-all — branded 404 in place (no redirect), inside the shell for the left nav.
  // MUST be last so it never shadows the public sibling routes above; server sets 404 via the flag.
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layouts/main-layout/main-layout.component').then((m) => m.MainLayoutComponent),
    children: [
      {
        path: 'unavailable',
        title: 'Temporarily Unavailable',
        loadComponent: () => import('./modules/unavailable/unavailable.component').then((m) => m.UnavailableComponent),
      },
      {
        path: '**',
        title: 'Page Not Found',
        loadComponent: () => import('./modules/not-found/not-found.component').then((m) => m.NotFoundComponent),
      },
    ],
  },
];
