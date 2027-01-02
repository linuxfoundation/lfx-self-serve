// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Routes } from '@angular/router';
import { authGuard } from '@shared/guards/auth.guard';

import type { MarketingOsArtifactsComponent } from './components/marketing-os-artifacts/marketing-os-artifacts.component';
import type { MarketingOsBrandBookComponent } from './components/marketing-os-brand-book/marketing-os-brand-book.component';

import type { MarketingOsCampaignSetupComponent } from './components/marketing-os-campaign-setup/marketing-os-campaign-setup.component';
import type { MarketingOsChatComponent } from './components/marketing-os-chat/marketing-os-chat.component';
import type { MarketingOsPlansComponent } from './components/marketing-os-plans/marketing-os-plans.component';
import type { MarketingOsWebsitesAuditComponent } from './websites/audit/marketing-os-websites-audit.component';
import type { MarketingOsWebsitesEditorComponent } from './websites/editor/marketing-os-websites-editor.component';

/** One address per page, so the sidebar can link to each. The shell, and the session it holds, stay while the page changes. */
export const MARKETING_OS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./marketing-os-shell/marketing-os-shell.component').then((m) => m.MarketingOsShellComponent),
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'chat' },
      {
        path: 'chat',
        data: { deferProjectSwitch: true },
        canDeactivate: [
          (component: MarketingOsChatComponent | null, route, _current, next) => {
            if (!component) return true;
            // The setup can return to the same project's Brand Book without losing its edits.
            let target = next?.root;
            while (target?.firstChild) target = target.firstChild;
            const backToBook =
              target?.routeConfig?.path === 'spaces/brand-manager' &&
              target.parent?.routeConfig === route.parent?.routeConfig &&
              target.queryParams['project'] === route.queryParams['project'];
            return component.canLeave(backToBook);
          },
        ],
        loadComponent: () => import('./components/marketing-os-chat/marketing-os-chat.component').then((m) => m.MarketingOsChatComponent),
      },
      {
        path: 'approvals',
        loadComponent: () => import('./components/marketing-os-approvals/marketing-os-approvals.component').then((m) => m.MarketingOsApprovalsComponent),
      },
      {
        path: 'sites/:siteId/edit/:pageId',
        data: { deferProjectSwitch: true },
        loadComponent: () => import('./websites/editor/marketing-os-websites-editor.component').then((m) => m.MarketingOsWebsitesEditorComponent),
        canDeactivate: [(component: MarketingOsWebsitesEditorComponent | null) => component?.canLeave() ?? true],
      },
      ...['sites/:siteId/pages/:pageId', 'sites/:siteId', 'sites'].map((path) => ({
        path,
        data: { deferProjectSwitch: true },
        runGuardsAndResolvers: 'paramsOrQueryParamsChange' as const,
        loadComponent: () => import('./websites/audit/marketing-os-websites-audit.component').then((m) => m.MarketingOsWebsitesAuditComponent),
        canDeactivate: [(component: MarketingOsWebsitesAuditComponent | null) => component?.canLeave() ?? true],
      })),
      {
        path: 'plans',
        data: { deferProjectSwitch: true },
        loadComponent: () => import('./components/marketing-os-plans/marketing-os-plans.component').then((m) => m.MarketingOsPlansComponent),
        canDeactivate: [(component: MarketingOsPlansComponent | null) => component?.canLeave() ?? true],
      },
      // The sidebar calls this page Inbox, so its name works as an address too.
      { path: 'inbox', pathMatch: 'full', redirectTo: 'approvals' },
      {
        path: 'spaces/brand-manager',
        data: { deferProjectSwitch: true },
        loadComponent: () => import('./components/marketing-os-brand-book/marketing-os-brand-book.component').then((m) => m.MarketingOsBrandBookComponent),
        // Asks before unsaved text is lost. There is no component while the session opens, or when it was refused.
        canDeactivate: [(component: MarketingOsBrandBookComponent | null) => component?.canLeave() ?? true],
      },
      // The Brand Book's address before it moved under Spaces. Saved links keep working.
      { path: 'brand-book', pathMatch: 'full', redirectTo: 'spaces/brand-manager' },
      // The shell resolves this saved link after the project's capabilities arrive.
      { path: 'spaces/agntcon-event', pathMatch: 'full', children: [] },
      {
        path: 'spaces/playbooks/start/:slug',
        data: { deferProjectSwitch: true },
        canDeactivate: [(component: MarketingOsCampaignSetupComponent | null) => component?.canLeave() ?? true],
        loadComponent: () =>
          import('./components/marketing-os-campaign-setup/marketing-os-campaign-setup.component').then((m) => m.MarketingOsCampaignSetupComponent),
      },
      {
        path: 'spaces/campaigns/:runId',
        loadComponent: () =>
          import('./components/marketing-os-campaign-workspace/marketing-os-campaign-workspace.component').then((m) => m.MarketingOsCampaignWorkspaceComponent),
      },
      {
        path: 'spaces/playbooks',
        data: { playbooks: true },
        loadComponent: () => import('./components/marketing-os-spaces/marketing-os-spaces.component').then((m) => m.MarketingOsSpacesComponent),
      },
      {
        path: 'spaces',
        pathMatch: 'full',
        loadComponent: () => import('./components/marketing-os-spaces/marketing-os-spaces.component').then((m) => m.MarketingOsSpacesComponent),
      },
      {
        path: 'connections',
        loadComponent: () => import('./components/marketing-os-admin/marketing-os-connections.component').then((m) => m.MarketingOsConnectionsComponent),
      },
      {
        path: 'admin',
        loadComponent: () => import('./components/marketing-os-admin/marketing-os-admin-shell.component').then((m) => m.MarketingOsAdminShellComponent),
        children: [
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () => import('./components/marketing-os-admin/marketing-os-admin-hub.component').then((m) => m.MarketingOsAdminHubComponent),
          },
          {
            path: 'credentials',
            loadComponent: () =>
              import('./components/marketing-os-admin/marketing-os-admin-controls.component').then((m) => m.MarketingOsAdminCredentialsComponent),
          },
          {
            path: 'boundaries',
            loadComponent: () =>
              import('./components/marketing-os-admin/marketing-os-admin-controls.component').then((m) => m.MarketingOsAdminBoundariesComponent),
          },
          {
            path: 'approvals',
            loadComponent: () =>
              import('./components/marketing-os-admin/marketing-os-admin-controls.component').then((m) => m.MarketingOsAdminApprovalsComponent),
          },
          {
            path: 'email',
            loadComponent: () => import('./components/marketing-os-admin/marketing-os-admin-controls.component').then((m) => m.MarketingOsAdminEmailComponent),
          },
          {
            path: 'computers',
            loadComponent: () =>
              import('./components/marketing-os-admin/marketing-os-admin-controls.component').then((m) => m.MarketingOsAdminComputersComponent),
          },
          {
            path: 'models',
            loadComponent: () =>
              import('./components/marketing-os-model-settings/marketing-os-model-settings.component').then((m) => m.MarketingOsModelSettingsComponent),
          },
          {
            path: 'model-settings',
            loadComponent: () =>
              import('./components/marketing-os-model-settings/marketing-os-model-settings.component').then((m) => m.MarketingOsModelSettingsComponent),
          },
          {
            path: 'plugins',
            loadComponent: () =>
              import('./components/marketing-os-admin/marketing-os-admin-controls.component').then((m) => m.MarketingOsAdminPluginsComponent),
          },
          {
            path: 'skills',
            loadComponent: () => import('./components/marketing-os-admin/marketing-os-admin-controls.component').then((m) => m.MarketingOsAdminSkillsComponent),
          },
          {
            path: 'people',
            loadComponent: () => import('./components/marketing-os-admin/marketing-os-admin-people.component').then((m) => m.MarketingOsAdminPeopleComponent),
          },
          {
            path: 'invites',
            loadComponent: () =>
              import('./components/marketing-os-admin/marketing-os-admin-org-views.component').then((m) => m.MarketingOsAdminInvitesComponent),
          },
          {
            path: 'roles',
            loadComponent: () => import('./components/marketing-os-admin/marketing-os-admin-org-views.component').then((m) => m.MarketingOsAdminRolesComponent),
          },
          {
            path: 'model-usage',
            loadComponent: () => import('./components/marketing-os-admin/marketing-os-model-usage.component').then((m) => m.MarketingOsModelUsageComponent),
          },
          {
            path: 'audit',
            loadComponent: () => import('./components/marketing-os-admin/marketing-os-audit-log.component').then((m) => m.MarketingOsAuditLogComponent),
          },
          {
            path: 'access-log',
            loadComponent: () =>
              import('./components/marketing-os-admin/marketing-os-admin-org-views.component').then((m) => m.MarketingOsAdminAccessLogComponent),
          },
        ],
      },
      {
        path: 'files',
        loadComponent: () => import('./components/marketing-os-files/marketing-os-files.component').then((m) => m.MarketingOsFilesComponent),
      },
      ...['artifacts', 'artifacts/:artifactId', 'presentations/:deckId'].map((path) => ({
        path,
        data: { deferProjectSwitch: true },
        runGuardsAndResolvers: 'paramsChange' as const,
        loadComponent: () => import('./components/marketing-os-artifacts/marketing-os-artifacts.component').then((m) => m.MarketingOsArtifactsComponent),
        canDeactivate: [(component: MarketingOsArtifactsComponent | null) => component?.canLeave() ?? true],
      })),
    ],
  },
];
