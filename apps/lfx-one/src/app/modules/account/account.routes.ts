// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject } from '@angular/core';
import { CanActivateFn, Route, Router, Routes } from '@angular/router';
import { ACCOUNT_SETTINGS_SECTIONS } from '@lfx-one/shared/constants';
import { accountPathForProfileTab } from '@lfx-one/shared/utils';

import { accountUnsavedChangesGuard } from '../../shared/guards/account-unsaved-changes.guard';

/**
 * A full-page load of an old `/profile/settings#password` link reaches the server without its fragment, so the server sends
 * it here; the browser still has the fragment and moves on to the section's own page.
 */
const settingsSectionFragmentGuard: CanActivateFn = (route) => {
  const target = route.fragment ? accountPathForProfileTab('settings', route.fragment) : null;
  return target && !target.endsWith(`/${route.routeConfig?.path}`) ? inject(Router).createUrlTree([target], { queryParams: route.queryParams }) : true;
};

/** Every page asks before it is left with unsaved changes; a page with none goes straight through (#6070). */
const withUnsavedChangesGuard = (routes: Route[]): Route[] =>
  routes.map((route) => (route.loadComponent ? { ...route, canDeactivate: [...(route.canDeactivate ?? []), accountUnsavedChangesGuard] } : route));

/**
 * Account & Settings (#6067), behind the profile redesign flag. Each page is its own redesign, most extending the
 * Profile & Account hub tab it replaces so the hub keeps working unchanged until it is removed (#6094).
 */
export const ACCOUNT_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('@app/layouts/account-layout/account-layout.component').then((m) => m.AccountLayoutComponent),
    children: withUnsavedChangesGuard([
      {
        path: '',
        pathMatch: 'full',
        title: 'Account & Settings',
        loadComponent: () => import('./landing/account-landing.component').then((m) => m.AccountLandingComponent),
      },
      {
        path: 'personal-information',
        title: 'Personal information',
        loadComponent: () => import('./personal-information/account-personal-information.component').then((m) => m.AccountPersonalInformationComponent),
      },
      {
        path: 'work-history',
        title: 'Work history & Affiliations',
        loadComponent: () => import('./work-history/account-work-history-page.component').then((m) => m.AccountWorkHistoryPageComponent),
      },
      {
        path: 'identities',
        title: 'Identities',
        loadComponent: () => import('./identities/account-identities.component').then((m) => m.AccountIdentitiesComponent),
      },
      {
        path: 'linux-email',
        title: 'Linux.com email',
        loadComponent: () => import('./linux-email/account-linux-email-page.component').then((m) => m.AccountLinuxEmailPageComponent),
      },
      {
        path: 'individual-enrollment',
        title: 'Individual Enrollment',
        loadComponent: () => import('./individual-enrollment/account-individual-enrollment.component').then((m) => m.AccountIndividualEnrollmentComponent),
      },
      {
        path: 'clas',
        title: 'CLAs',
        loadComponent: () => import('./clas/account-clas.component').then((m) => m.AccountClasComponent),
      },
      {
        path: 'transactions',
        title: 'Transactions',
        data: { embedded: true },
        loadComponent: () => import('./transactions/account-transactions.component').then((m) => m.AccountTransactionsComponent),
      },
      {
        path: 'email-settings',
        title: 'Email settings',
        canActivate: [settingsSectionFragmentGuard],
        data: { embedded: true, section: ACCOUNT_SETTINGS_SECTIONS.EMAIL_SETTINGS },
        loadComponent: () => import('./email-settings/account-email-settings.component').then((m) => m.AccountEmailSettingsComponent),
      },
      {
        path: 'password',
        title: 'Password',
        data: { embedded: true, section: ACCOUNT_SETTINGS_SECTIONS.PASSWORD },
        loadComponent: () => import('./password/account-password.component').then((m) => m.AccountPasswordComponent),
      },
      {
        path: 'developer-settings',
        title: 'Developer settings',
        data: { embedded: true, section: ACCOUNT_SETTINGS_SECTIONS.DEVELOPER_SETTINGS },
        loadComponent: () => import('./developer-settings/account-developer-settings.component').then((m) => m.AccountDeveloperSettingsComponent),
      },
    ]),
  },
];
