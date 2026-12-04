// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, Signal } from '@angular/core';
import type { OrgOverviewCompany } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';

/**
 * The company the Company Lens Overview is showing. One page serves both kinds of company (lfx-self-serve#2092):
 *
 * - an account company: the selected company of `AccountContextService`, as before;
 * - a CDP company (`/company/{CDP id}/overview`): the company the CDP shell holds for the address. Its id is the key of
 *   every Overview read, and it is never written to the selected company, its cookie or the role-grants cache.
 *
 * The Overview and its sections read the company only from here, so they need no branch per kind beyond what `kind`
 * decides (the membership figures and the links a CDP company has no page for).
 */
@Injectable({ providedIn: 'root' })
export class OrgOverviewCompanyService {
  private readonly accountContext = inject(AccountContextService);
  private readonly cdpCompanyContext = inject(CdpCompanyContextService);

  public readonly company: Signal<OrgOverviewCompany> = computed((): OrgOverviewCompany => {
    const cdp = this.cdpCompanyContext.context();
    if (cdp) {
      // Until the shell holds an `ok` page for the address there is no company to read for: the keys stay empty.
      const page = cdp.page?.state === 'ok' ? cdp.page : null;
      return { kind: 'cdp', key: page ? cdp.cdpId : '', lensKey: page ? cdp.cdpId : '', name: page?.company.name ?? '', membershipTier: null };
    }
    const account = this.accountContext.selectedAccount();
    return { kind: 'account', key: account.accountId, lensKey: account.uid ?? '', name: account.accountName, membershipTier: account.membershipTier || null };
  });

  /** True on a CDP company's Overview: no linked company account, so no membership figure and no Memberships or project page. */
  public readonly isCdp: Signal<boolean> = computed(() => this.company().kind === 'cdp');
}
