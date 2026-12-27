// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { LF_FOUNDATION_ROOT_SLUG } from '@lfx-one/shared/constants';
import { map, Observable, of } from 'rxjs';

import { ProjectApplicationService } from '../services/project-application.service';
import { ProjectContextService } from '../services/project-context.service';

/**
 * CanActivate guard for the `foundation/formations` queue (#7028). The page is the Pipeline (formation team, and LF staff
 * read-only) plus the team's Project proposals tab, so anyone else — foundation auditors outside the team and staff, or a
 * foundation other than The Linux Foundation, named by `?project=` or else already selected — is sent to the foundation overview instead of an empty page.
 * On the server it returns `true` and defers to the client-side rerun, like `formationsQueueAuditorGuard`.
 */
export const formationsPipelineAccessGuard: CanActivateFn = (route): boolean | Observable<boolean | UrlTree> => {
  const platformId = inject(PLATFORM_ID);
  if (!isPlatformBrowser(platformId)) {
    return true;
  }

  const router = inject(Router);
  const requested = route.queryParamMap.get('project');
  // With no `?project=` the page opens on the selected foundation, so that one is checked too (#7120).
  const foundation = requested ?? inject(ProjectContextService).selectedFoundation()?.slug;
  // Named from this route or that selection — `preserve` would copy the page being left instead.
  const overview = router.createUrlTree(['/foundation/overview'], { queryParams: foundation ? { project: foundation } : {} });
  if (foundation && foundation !== LF_FOUNDATION_ROOT_SLUG) {
    return of(overview);
  }

  return inject(ProjectApplicationService)
    .getAccessState()
    .pipe(map((access) => (access.isFormationTeam || access.isLfStaff ? true : overview)));
};
