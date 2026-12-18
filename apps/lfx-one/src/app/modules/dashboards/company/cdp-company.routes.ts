// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Routes } from '@angular/router';
import { CDP_COMPANY_DEFAULT_SECTION, CDP_COMPANY_NO_ACCOUNT_PAGES, CDP_COMPANY_SECTION_META } from '@lfx-one/shared/constants';

/**
 * Pages of a CDP company, `/company/{CDP id}/{page}`. `overview`, `projects`, `people`, `contributions`, `events` and
 * `training` are the Company Lens pages themselves, the pages a non-member company with an account gets, reading the same
 * endpoints by the CDP id. Every other section is routable:
 * which ones are off is the server's answer, delivered with the page, so an off section renders "off by design" in place.
 * `easycla` and `roi` are not sections: they are always open and never read anything.
 * Titles are static — a CDP company's name never reaches the document title before the server has answered.
 */
export const CDP_COMPANY_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: CDP_COMPANY_DEFAULT_SECTION },
  {
    path: 'overview',
    data: { lens: 'org', title: CDP_COMPANY_SECTION_META.overview.label },
    loadComponent: () => import('../org/org-overview/org-overview.component').then((m) => m.OrgOverviewComponent),
  },
  // The former CDP Dashboard: its address opens the Overview.
  { path: 'dashboard', pathMatch: 'full', redirectTo: CDP_COMPANY_DEFAULT_SECTION },
  {
    path: 'projects',
    data: { lens: 'org', title: CDP_COMPANY_SECTION_META.projects.label },
    loadComponent: () => import('../org/org-projects/org-projects.component').then((m) => m.OrgProjectsComponent),
  },
  {
    path: 'people',
    data: { lens: 'org', title: CDP_COMPANY_SECTION_META.people.label },
    loadComponent: () => import('../org/org-people/org-people.component').then((m) => m.OrgPeopleComponent),
  },
  {
    path: 'contributions',
    data: { lens: 'org', title: CDP_COMPANY_SECTION_META.contributions.label },
    loadComponent: () => import('../org/org-contributions/org-contributions.component').then((m) => m.OrgContributionsComponent),
  },
  {
    path: 'profile',
    data: { lens: 'org', title: CDP_COMPANY_SECTION_META.profile.label },
    loadComponent: () => import('./cdp-company-profile/cdp-company-profile.component').then((m) => m.CdpCompanyProfileComponent),
  },
  {
    path: 'events',
    data: { lens: 'org', title: CDP_COMPANY_SECTION_META.events.label },
    loadComponent: () => import('../../events/org-events-dashboard/org-events-dashboard.component').then((m) => m.OrgEventsDashboardComponent),
  },
  {
    path: 'training',
    data: { lens: 'org', title: CDP_COMPANY_SECTION_META.training.label },
    loadComponent: () => import('../org/org-training/org-training.component').then((m) => m.OrgTrainingComponent),
  },
  {
    path: 'meetings',
    data: { lens: 'org', title: CDP_COMPANY_SECTION_META.meetings.label },
    loadComponent: () => import('./cdp-company-meetings/cdp-company-meetings.component').then((m) => m.CdpCompanyMeetingsComponent),
  },
  {
    path: 'groups',
    data: { lens: 'org', title: CDP_COMPANY_SECTION_META.groups.label },
    loadComponent: () => import('./cdp-company-groups/cdp-company-groups.component').then((m) => m.CdpCompanyGroupsComponent),
  },
  // EasyCLA and ROI Metrics open as pages that read nothing and say why: their data exists only for a company account.
  {
    path: 'easycla',
    data: { lens: 'org', title: CDP_COMPANY_NO_ACCOUNT_PAGES.easycla.label, noAccountPage: 'easycla' },
    loadComponent: () => import('./cdp-company-no-account/cdp-company-no-account.component').then((m) => m.CdpCompanyNoAccountComponent),
  },
  {
    path: 'roi',
    data: { lens: 'org', title: CDP_COMPANY_NO_ACCOUNT_PAGES.roi.label, noAccountPage: 'roi' },
    loadComponent: () => import('./cdp-company-no-account/cdp-company-no-account.component').then((m) => m.CdpCompanyNoAccountComponent),
  },
  // A Company Lens page a CDP company has no route for (`/company/{CDP id}/memberships`) opens its Overview.
  { path: '**', redirectTo: CDP_COMPANY_DEFAULT_SECTION },
];
