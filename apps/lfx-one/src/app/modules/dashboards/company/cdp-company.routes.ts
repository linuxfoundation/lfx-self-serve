// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Routes } from '@angular/router';
import { CDP_COMPANY_DEFAULT_SECTION, CDP_COMPANY_SECTION_META } from '@lfx-one/shared/constants';

/**
 * Pages of a CDP company, `/company/{CDP id}/{page}`. `overview`, `projects`, `people` and `contributions` are the Company
 * Lens Overview, Projects, People and Code Contributions pages themselves, the pages a non-member company with an account gets, reading the same endpoints
 * by the CDP id. Every other section is routable:
 * which ones are off is the server's answer, delivered with the page, so an off section renders "off by design" in place.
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
    loadComponent: () => import('./cdp-company-events/cdp-company-events.component').then((m) => m.CdpCompanyEventsComponent),
  },
  {
    path: 'training',
    data: { lens: 'org', title: CDP_COMPANY_SECTION_META.training.label },
    loadComponent: () => import('./cdp-company-training/cdp-company-training.component').then((m) => m.CdpCompanyTrainingComponent),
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
  // A Company Lens page a CDP company has no route for (`/company/{CDP id}/memberships`) opens its Overview.
  { path: '**', redirectTo: CDP_COMPANY_DEFAULT_SECTION },
];
