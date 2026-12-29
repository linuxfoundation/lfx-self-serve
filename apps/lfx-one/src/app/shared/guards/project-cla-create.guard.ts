// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { PROJECT_EASYCLA_LIST_ROUTE } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import { projectClaCreateState } from '@lfx-one/shared/utils';
import { catchError, map, of, switchMap } from 'rxjs';

import { ProjectEasyclaService } from '../services/project-easycla.service';
import { ProjectRecoveryService } from '../services/project-recovery.service';
import { UserService } from '../services/user.service';

export const projectClaCreateGuard: CanActivateFn = (route) => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;

  const router = inject(Router);
  const projectRecoveryService = inject(ProjectRecoveryService);
  const projectEasycla = inject(ProjectEasyclaService);
  const userService = inject(UserService);

  const slug = route.queryParamMap.get('project');
  const easyclaPage = router.createUrlTree(PROJECT_EASYCLA_LIST_ROUTE, slug ? { queryParams: { project: slug } } : {});
  if (!slug) return easyclaPage;

  return projectRecoveryService.resolve(slug).pipe(
    switchMap((project) =>
      project.stage !== ProjectStage.Active
        ? of(easyclaPage)
        : projectEasycla
            .getAccess(project.uid)
            .pipe(map((access) => (projectClaCreateState(access, userService.impersonating()) === 'enabled' ? true : easyclaPage)))
    ),
    catchError(() => of(easyclaPage))
  );
};
