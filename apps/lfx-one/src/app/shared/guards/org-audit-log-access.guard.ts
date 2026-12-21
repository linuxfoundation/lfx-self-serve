// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, Injector, PLATFORM_ID } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { ORG_CLA_ONLY_GRANTS_WAIT_MS } from '@lfx-one/shared/constants';
import { orgLensPagePath } from '@lfx-one/shared/utils';
import { filter, firstValueFrom, of, timeout } from 'rxjs';

import { AccountContextService } from '../services/account-context.service';
import { OrgRoleGrantsService } from '../services/org-role-grants.service';
import { canReadOrgAuditLog } from '../utils/org-audit-log-access.utils';

/**
 * Opens the Company Lens Audit Log only to a caller `canReadOrgAuditLog` admits for the selected company; everyone else is
 * redirected to the Overview of the company the address names.
 *
 * Waits (bounded) for the role grants, which carry the answer. Unlike `orgLensFullViewOnlyGuard`, a wait that runs out
 * redirects: this page is an allow-list, so an unknown answer must not admit. Browser-only for the same reason the grants are.
 */
export const orgAuditLogAccessGuard: CanActivateFn = async (_route, state): Promise<boolean | UrlTree> => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    return true;
  }
  // Everything is injected before the first await: the injection context does not survive it.
  const roleGrants = inject(OrgRoleGrantsService);
  const accountContext = inject(AccountContextService);
  const router = inject(Router);
  const injector = inject(Injector);

  const redirect = (): UrlTree => {
    const segments = router.parseUrl(state.url).root.children['primary']?.segments.map((segment) => segment.path) ?? [];
    return router.parseUrl(orgLensPagePath(segments, 'overview'));
  };

  if (!roleGrants.loaded()) {
    const loaded = await firstValueFrom(
      toObservable(roleGrants.loaded, { injector }).pipe(filter(Boolean), timeout({ first: ORG_CLA_ONLY_GRANTS_WAIT_MS, with: () => of(false) }))
    );
    if (!loaded) {
      return redirect();
    }
  }
  return canReadOrgAuditLog(roleGrants, accountContext.selectedAccount().uid) ? true : redirect();
};
