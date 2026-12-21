// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { computed, inject, Injector, PLATFORM_ID } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { ORG_CLA_ONLY_GRANTS_WAIT_MS } from '@lfx-one/shared/constants';
import { orgLensPagePath } from '@lfx-one/shared/utils';
import { filter, firstValueFrom, of, timeout } from 'rxjs';

import { AccountContextService } from '../services/account-context.service';
import { OrgRoleGrantsService } from '../services/org-role-grants.service';
import { canReadOrgAuditLog } from '../utils/org-audit-log-access.utils';

export const orgAuditLogAccessGuard: CanActivateFn = async (_route, state): Promise<boolean | UrlTree> => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    return true;
  }
  const roleGrants = inject(OrgRoleGrantsService);
  const accountContext = inject(AccountContextService);
  const router = inject(Router);
  const injector = inject(Injector);

  const redirect = (): UrlTree => {
    const segments = router.parseUrl(state.url).root.children['primary']?.segments.map((segment) => segment.path) ?? [];
    return router.parseUrl(orgLensPagePath(segments, 'overview'));
  };

  const ready = computed(() => roleGrants.loaded() && !!accountContext.selectedAccount().uid);
  if (!ready()) {
    const settled = await firstValueFrom(
      toObservable(ready, { injector }).pipe(filter(Boolean), timeout({ first: ORG_CLA_ONLY_GRANTS_WAIT_MS, with: () => of(false) }))
    );
    if (!settled) {
      return redirect();
    }
  }
  return canReadOrgAuditLog(roleGrants, accountContext.selectedAccount().uid) ? true : redirect();
};
