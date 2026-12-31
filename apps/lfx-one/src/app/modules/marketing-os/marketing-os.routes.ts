// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Routes } from '@angular/router';
import { authGuard } from '@shared/guards/auth.guard';

import type { MarketingOsArtifactsComponent } from './components/marketing-os-artifacts/marketing-os-artifacts.component';
import type { MarketingOsBrandBookComponent } from './components/marketing-os-brand-book/marketing-os-brand-book.component';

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
        loadComponent: () => import('./components/marketing-os-chat/marketing-os-chat.component').then((m) => m.MarketingOsChatComponent),
      },
      {
        path: 'approvals',
        loadComponent: () => import('./components/marketing-os-approvals/marketing-os-approvals.component').then((m) => m.MarketingOsApprovalsComponent),
      },
      // The sidebar calls this page Inbox, so its name works as an address too.
      { path: 'inbox', pathMatch: 'full', redirectTo: 'approvals' },
      {
        path: 'spaces/brand-manager',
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
        path: 'admin/model-settings',
        loadComponent: () =>
          import('./components/marketing-os-model-settings/marketing-os-model-settings.component').then((m) => m.MarketingOsModelSettingsComponent),
      },
      {
        path: 'files',
        loadComponent: () => import('./components/marketing-os-files/marketing-os-files.component').then((m) => m.MarketingOsFilesComponent),
      },
      ...['artifacts', 'artifacts/:artifactId', 'presentations/:deckId'].map((path) => ({
        path,
        runGuardsAndResolvers: 'paramsChange' as const,
        loadComponent: () => import('./components/marketing-os-artifacts/marketing-os-artifacts.component').then((m) => m.MarketingOsArtifactsComponent),
        canDeactivate: [(component: MarketingOsArtifactsComponent | null) => component?.canLeave() ?? true],
      })),
    ],
  },
];
