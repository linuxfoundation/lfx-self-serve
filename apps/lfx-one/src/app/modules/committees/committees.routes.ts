// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Routes } from '@angular/router';
import { COMMITTEE_LABEL } from '@lfx-one/shared/constants';
import { authGuard } from '@shared/guards/auth.guard';
import { groupPageRedesignGuard } from '@shared/guards/group-page-redesign.guard';
import { writerGuard } from '@shared/guards/writer.guard';

export const COMMITTEE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./groups-entry/groups-entry.component').then((m) => m.GroupsEntryComponent),
    canActivate: [authGuard],
    data: { preload: true, preloadDelay: 1500 },
  },
  {
    path: 'create',
    title: `Create ${COMMITTEE_LABEL.singular}`,
    loadComponent: () => import('./committee-manage/committee-manage.component').then((m) => m.CommitteeManageComponent),
    canActivate: [authGuard, writerGuard],
    data: { writeFeature: 'committees' },
  },
  // Paired by path: the redesigned page when `groupPageRedesignGuard` matches, else the legacy page below.
  {
    path: ':id',
    // Full match keeps `:id/edit` from running the flag guard first.
    pathMatch: 'full',
    title: COMMITTEE_LABEL.singular,
    canMatch: [groupPageRedesignGuard],
    loadComponent: () => import('./group-detail/group-detail.component').then((m) => m.GroupDetailComponent),
    canActivate: [authGuard],
  },
  {
    path: ':id',
    title: COMMITTEE_LABEL.singular,
    loadComponent: () => import('./committee-view/committee-view.component').then((m) => m.CommitteeViewComponent),
    canActivate: [authGuard],
  },
  {
    path: ':id/edit',
    title: `Edit ${COMMITTEE_LABEL.singular}`,
    loadComponent: () => import('./committee-manage/committee-manage.component').then((m) => m.CommitteeManageComponent),
    canActivate: [authGuard, writerGuard],
    // entityScopedSlug: writerGuard resolves the authorization slug from the committee itself on
    // this route. A route-data flag, not a path check, so a route rename/restructure
    // can't silently revert the guard to stale-context authorization.
    data: { writeFeature: 'committees', entityScopedSlug: true },
  },
];
