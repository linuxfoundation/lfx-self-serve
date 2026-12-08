// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { ORG_OVERVIEW_COMPANY_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { OrgLensRowOrganization, OrgOverviewCompany, OrgRollUpSetOrg } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgRollUpFamiliesService } from '@services/org-roll-up-families.service';
import { filter, map } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class OrgOverviewRollUpService {
  private readonly accountContext = inject(AccountContextService);
  private readonly router = inject(Router);
  private readonly rollUpFamilies = inject(OrgRollUpFamiliesService);

  private readonly served = signal<{ rollUpKey: string; organizations: readonly OrgLensRowOrganization[] } | null>(null);
  private readonly unavailableKey = signal<string | null>(null);

  private readonly url: Signal<string> = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  public readonly isRollUp: Signal<boolean> = this.accountContext.isRollUp;

  public readonly organizations: Signal<readonly OrgLensRowOrganization[] | null> = computed(() => {
    if (!this.isRollUp()) return null;
    const rollUpKey = this.accountContext.selectedAccount().uid;
    const served = this.served();
    if (served?.rollUpKey === rollUpKey) return served.organizations;
    return this.unavailableKey() === rollUpKey ? this.familyOrganizations() : null;
  });

  private readonly familyOrganizations: Signal<readonly OrgLensRowOrganization[]> = computed(() => {
    const orgsByUid = this.rollUpFamilies.orgsByUid();
    return (this.accountContext.selectedRollUpFamily()?.orgUids ?? [])
      .map((uid) => orgsByUid.get(uid))
      .filter((org): org is OrgRollUpSetOrg => !!org)
      .map((org): OrgLensRowOrganization => ({ accountId: org.accountId, name: org.name }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.accountId.localeCompare(b.accountId));
  });

  private readonly pickedCompany: Signal<string> = computed(() => this.router.parseUrl(this.url()).queryParamMap.get(ORG_OVERVIEW_COMPANY_QUERY_PARAM) ?? '');

  public readonly company: Signal<string | null> = computed(() => {
    const picked = this.pickedCompany();
    if (!this.isRollUp() || !picked) return '';
    const organizations = this.organizations();
    if (!organizations) return null;
    return organizations.some((organization) => organization.accountId === picked) ? picked : '';
  });

  public readonly sections: Signal<OrgOverviewCompany[] | null> = computed(() => {
    const organizations = this.organizations();
    const company = this.company();
    if (!organizations || company === null) return null;
    return organizations
      .filter((organization) => !company || organization.accountId === company)
      .map(
        (organization): OrgOverviewCompany => ({
          kind: 'account',
          key: organization.accountId,
          lensKey: organization.accountId,
          name: organization.name,
          membershipTier: null,
        })
      );
  });

  public markUnavailable(rollUpKey: string): void {
    if (this.unavailableKey() !== rollUpKey) this.unavailableKey.set(rollUpKey);
  }

  public setOrganizations(rollUpKey: string, organizations: readonly OrgLensRowOrganization[]): void {
    const current = this.served();
    if (current?.rollUpKey === rollUpKey && OrgOverviewRollUpService.sameOrganizations(current.organizations, organizations)) return;
    this.served.set({ rollUpKey, organizations });
  }

  private static sameOrganizations(a: readonly OrgLensRowOrganization[], b: readonly OrgLensRowOrganization[]): boolean {
    return a.length === b.length && a.every((organization, index) => organization.accountId === b[index].accountId && organization.name === b[index].name);
  }
}
