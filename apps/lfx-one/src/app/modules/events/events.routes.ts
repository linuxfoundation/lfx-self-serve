// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Routes } from '@angular/router';
import { authGuard } from '@shared/guards/auth.guard';

export const EVENTS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./events-dashboard/events-dashboard.component').then((m) => m.EventsDashboardComponent),
    canActivate: [authGuard],
    data: { preload: true, preloadDelay: 1500 },
  },
  {
    // Placeholder until the real register flow (#6531) lands; the BFF deep link (#6530) sends native/mixed events here.
    path: ':slug/register',
    loadComponent: () => import('./event-register/event-register.component').then((m) => m.EventRegisterComponent),
    canActivate: [authGuard],
  },
];
