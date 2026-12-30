// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { findMentorshipMenteeStipendApplication } from '@lfx-one/shared/utils';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { catchError, map, of } from 'rxjs';

/**
 * CanActivate guard on `/mentorship/mentee/stipend` (linuxfoundation/lfx-mentorship#521).
 *
 * - **SSR** → allow, and let the browser run decide: the server render reads the applications without the session cookie, so
 *   it would always send a mentee of a paid program to Overview.
 * - **Accepted or graduated application on a paid program, until 6 months after its term ends** → allow.
 * - **Otherwise** (or the applications read failed) → `/mentorship/mentee/overview`, where the tab is hidden.
 *
 * It reads the same cached applications as the shell, so opening the tab costs no extra request.
 */
export const menteeStipendGuard: CanActivateFn = () => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    return true;
  }

  const overview = inject(Router).createUrlTree(['/mentorship/mentee/overview']);
  return inject(MentorshipMenteeService)
    .getMenteeApplications()
    .pipe(
      map((response) => (findMentorshipMenteeStipendApplication(response.data) ? true : overview)),
      catchError(() => of(overview))
    );
};
