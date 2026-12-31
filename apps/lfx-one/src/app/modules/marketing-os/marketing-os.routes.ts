// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Routes } from '@angular/router';
import { authGuard } from '@shared/guards/auth.guard';

import type { MarketingOsBrandBookComponent } from './components/marketing-os-brand-book/marketing-os-brand-book.component';

import type { MarketingOsPlansComponent } from './components/marketing-os-plans/marketing-os-plans.component';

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
      {
        path: 'plans',
        loadComponent: () => import('./components/marketing-os-plans/marketing-os-plans.component').then((m) => m.MarketingOsPlansComponent),
        canDeactivate: [(component: MarketingOsPlansComponent | null) => component?.canLeave() ?? true],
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
      {
        path: 'spaces/agntcon-event',
        loadComponent: () =>
          import('./components/marketing-os-space-preview/marketing-os-space-preview.component').then((m) => m.MarketingOsSpacePreviewComponent),
      },
      { path: 'spaces', pathMatch: 'full', redirectTo: 'spaces/brand-manager' },
      {
        path: 'admin/model-settings',
        loadComponent: () =>
          import('./components/marketing-os-model-settings/marketing-os-model-settings.component').then((m) => m.MarketingOsModelSettingsComponent),
      },
      {
        path: 'files',
        loadComponent: () =>
          import('./components/marketing-os-files-preview/marketing-os-files-preview.component').then((m) => m.MarketingOsFilesPreviewComponent),
      },
    ],
  },
];
