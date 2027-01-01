// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Routes } from '@angular/router';

import type { MentorshipMenteeDetailsSide } from '@lfx-one/shared/interfaces';
import type { EnrollProgramComponent } from './admin/enroll-program/enroll-program.component';
import { menteeApplyGuard } from '@shared/guards/mentee-apply.guard';
import { menteeRegisterGuard } from '@shared/guards/mentee-profile.guard';
import { menteeStipendGuard } from '@shared/guards/mentee-stipend.guard';
import { mentorRegisterGuard } from '@shared/guards/mentor-profile.guard';

/**
 * The Project and Foundation lenses' Mentorship Programs (lfx-mentorship#398), mounted at `/project/mentorship` and
 * `/foundation/mentorship` with their `data.lens`: the Admin list, enroll wizard and program page, scoped to the lens's
 * project or foundation. Each page reads the lens off the route and keeps its links on these routes, so an admin stays
 * in the lens they came from.
 */
export const MENTORSHIP_LENS_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./admin/admin.component').then((m) => m.AdminComponent),
  },
  {
    // Enroll, or the program page's Edit (`?programId=`). Listed before `:programId`, which would otherwise match `enroll`.
    path: 'enroll',
    title: 'Enroll Program',
    loadComponent: () => import('./admin/enroll-program/enroll-program.component').then((m) => m.EnrollProgramComponent),
    canDeactivate: [(component: EnrollProgramComponent) => component.canLeave()],
  },
  {
    path: ':programId',
    title: 'Program',
    loadComponent: () => import('./admin/program-detail/program-detail.component').then((m) => m.ProgramDetailComponent),
  },
  {
    // A mentee's name on the program page's tabs opens this.
    path: ':programId/applications/:applicationId',
    title: 'Mentee Details',
    data: { side: 'admin' satisfies MentorshipMenteeDetailsSide },
    loadComponent: () => import('./mentee-details/mentee-details.component').then((m) => m.MenteeDetailsComponent),
  },
];

export const MENTORSHIP_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'admin',
  },
  {
    path: 'admin',
    title: 'Mentorship',
    loadComponent: () => import('./admin/admin.component').then((m) => m.AdminComponent),
  },
  {
    path: 'admin/enroll',
    title: 'Enroll Program',
    loadComponent: () => import('./admin/enroll-program/enroll-program.component').then((m) => m.EnrollProgramComponent),
    // Asks before leaving with unsaved answers, or after a partial save that left the program without a logo.
    canDeactivate: [(component: EnrollProgramComponent) => component.canLeave()],
  },
  {
    path: 'admin/:programId',
    title: 'Program',
    loadComponent: () => import('./admin/program-detail/program-detail.component').then((m) => m.ProgramDetailComponent),
  },
  {
    // A mentee's name on the program page's tabs opens this.
    path: 'admin/:programId/applications/:applicationId',
    title: 'Mentee Details',
    data: { side: 'admin' satisfies MentorshipMenteeDetailsSide },
    loadComponent: () => import('./mentee-details/mentee-details.component').then((m) => m.MenteeDetailsComponent),
  },
  {
    // Landing page for the approve/reject links in the program-review email
    // (`?decision=approve|reject`). The page only records a decision on Confirm, so a
    // mail scanner prefetching the link cannot approve or reject anything.
    path: 'program-review/:programId',
    title: 'Review Program',
    loadComponent: () => import('./program-review/program-review.component').then((m) => m.ProgramReviewComponent),
  },
  {
    // Landing page for the file links in the admin mentee export (lfx-mentorship#530). A protected page rather than the
    // file's API route, so a signed-out reader is sent to sign in first; the page then shows (PDF, text) or downloads the file.
    // The BFF builds the links from `MENTORSHIP_TASK_FILE_PAGE_PATH`, so a change to this path must change that constant too.
    path: 'files/:taskId',
    title: 'Task File',
    loadComponent: () => import('./task-file/task-file.component').then((m) => m.TaskFileComponent),
  },
  {
    // Register form. `pathMatch: 'full'` keeps this route from swallowing the shell's
    // children below — `path: 'mentor'` with the default `prefix` match would otherwise
    // capture `/mentorship/mentor/programs` and `/mentorship/mentor/profile` too.
    //
    // `canActivate` checks whether the user already has a mentor profile and, if so,
    // redirects to the shell's My Programs tab. No profile, or a failed check, renders
    // the form.
    path: 'mentor',
    pathMatch: 'full',
    title: 'Become a Mentor',
    canActivate: [mentorRegisterGuard],
    loadComponent: () => import('./mentor/mentor-register/mentor-register.component').then((m) => m.MentorRegisterComponent),
  },
  {
    // Mentor program-detail — lives as a sibling of the `path: 'mentor'` shell, not a
    // child of it, because this page has its own H1 and back-to-programs chrome (the
    // design doesn't reuse the shell's underline tabs). Listed before the prefix-matched
    // shell so `/mentorship/mentor/programs/:programId` never falls through to the
    // shell's `programs` child.
    path: 'mentor/programs/:programId',
    title: 'Program',
    loadComponent: () => import('./mentor/mentor-program-detail/mentor-program-detail.component').then((m) => m.MentorProgramDetailComponent),
  },
  {
    // A mentee's name on the program page's tabs opens this.
    path: 'mentor/programs/:programId/applications/:applicationId',
    title: 'Mentee Details',
    data: { side: 'mentor' satisfies MentorshipMenteeDetailsSide },
    loadComponent: () => import('./mentee-details/mentee-details.component').then((m) => m.MenteeDetailsComponent),
  },
  {
    // Landing page for the link in the mentor invite email (`?token=`). Like program-review, it
    // only answers the invitation on a click, so a mail scanner prefetching the link changes
    // nothing. A sibling listed before the prefix-matched shell, so the shell does not swallow it.
    path: 'mentor/invites',
    title: 'Mentor Invitation',
    loadComponent: () => import('./mentor/mentor-invite/mentor-invite.component').then((m) => m.MentorInviteComponent),
  },
  {
    // Register form — matches `/mentorship/mentee` exactly. `canActivate` checks whether
    // the user already has a mentee profile; if so it redirects to the apply page when
    // both apply ids are on the URL, otherwise to the shell's overview. No profile, or a
    // failed check, renders the register form. `pathMatch: 'full'` keeps it from
    // swallowing shell children.
    path: 'mentee',
    pathMatch: 'full',
    title: 'Become a Mentee',
    canActivate: [menteeRegisterGuard],
    loadComponent: () => import('./mentee/mentee-register/mentee-register.component').then((m) => m.MenteeRegisterComponent),
  },
  {
    // Apply review. Sibling of the mentee shell, listed before the prefix-matched
    // `path: 'mentee'` shell, because this page has its own H1 and back link — the
    // shell's tabs and "My Mentorship" heading do not belong here. A prefix match
    // on the shell would otherwise swallow `/mentorship/mentee/apply`.
    path: 'mentee/apply',
    title: 'Apply',
    canActivate: [menteeApplyGuard],
    loadComponent: () => import('./mentee/mentee-apply/mentee-apply.component').then((m) => m.MenteeApplyComponent),
  },
  {
    // Mentee shell — owns the underline tabs and the page H1. No guard: child routes
    // like `/mentorship/mentee/overview` are always accessible (deep-linkable, and the
    // dev shortcut on the register page navigates here directly).
    path: 'mentee',
    loadComponent: () => import('./mentee/mentee-page/mentee-page.component').then((m) => m.MenteePageComponent),
    children: [
      {
        path: 'overview',
        title: 'Overview',
        loadComponent: () => import('./mentee/mentee-overview/mentee-overview.component').then((m) => m.MenteeOverviewComponent),
      },
      {
        path: 'tasks',
        title: 'My Tasks',
        loadComponent: () => import('./mentee/mentee-application-tasks/mentee-application-tasks.component').then((m) => m.MenteeApplicationTasksComponent),
      },
      {
        path: 'profile',
        title: 'Mentee Profile',
        loadComponent: () => import('./mentee/mentee-profile/mentee-profile.component').then((m) => m.MenteeProfileComponent),
      },
      {
        // Only for an accepted or graduated mentee of a paid program, until 6 months after the term ends; anyone else lands on Overview.
        path: 'stipend',
        title: 'Stipend',
        canActivate: [menteeStipendGuard],
        loadComponent: () => import('./mentee/mentee-stipend/mentee-stipend.component').then((m) => m.MenteeStipendComponent),
      },
      { path: '**', redirectTo: 'overview' },
    ],
  },
  {
    // Mentor shell — owns the underline tabs and the page H1. Each child renders only
    // its own tab content, so this is the one place tab semantics live for the mentor
    // surface.
    path: 'mentor',
    loadComponent: () => import('./mentor/mentor-page/mentor-page.component').then((m) => m.MentorPageComponent),
    children: [
      {
        path: 'programs',
        title: 'My Programs',
        loadComponent: () => import('./mentor/mentor-programs/mentor-programs.component').then((m) => m.MentorProgramsComponent),
      },
      {
        path: 'profile',
        title: 'Mentor Profile',
        loadComponent: () => import('./mentor/mentor-profile/mentor-profile.component').then((m) => m.MentorProfileComponent),
      },
      // Unknown children, and the empty path, fall to the shell's default view rather than 404.
      { path: '**', redirectTo: 'programs' },
    ],
  },
];
