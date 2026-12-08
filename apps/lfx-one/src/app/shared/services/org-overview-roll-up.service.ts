// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE, ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE, ORG_OVERVIEW_COMPANY_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { OrgLensRollUpCoverage, OrgLensRowOrganization, OrgOverviewCompany } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { filter, map } from 'rxjs';

interface OrgOverviewRollUpAnswer {
  rollUpKey: string;
  organizations: readonly OrgLensRowOrganization[];
  coverage: OrgLensRollUpCoverage | null;
}

@Injectable({ providedIn: 'root' })
export class OrgOverviewRollUpService {
  private readonly accountContext = inject(AccountContextService);
  private readonly overviewCompany = inject(OrgOverviewCompanyService);
  private readonly router = inject(Router);

  private readonly served = signal<OrgOverviewRollUpAnswer | null>(null);
  private readonly unavailableKey = signal<string | null>(null);

  private readonly url: Signal<string> = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  /** A CDP company's Overview keeps the selected account behind it, so a selected family must not turn that page into a roll-up. */
  public readonly isRollUp: Signal<boolean> = computed(() => this.accountContext.isRollUp() && !this.overviewCompany.isCdp());

  private readonly answer: Signal<OrgOverviewRollUpAnswer | null> = computed(() => {
    const served = this.served();
    return this.isRollUp() && served && served.rollUpKey === this.accountContext.selectedAccount().uid ? served : null;
  });

  public readonly organizations: Signal<readonly OrgLensRowOrganization[] | null> = computed(() => {
    if (!this.isRollUp()) return null;
    const answer = this.answer();
    if (answer) return answer.organizations;
    return this.unavailableKey() === this.accountContext.selectedAccount().uid ? this.familyOrganizations() : null;
  });

  public readonly notices: Signal<string[]> = computed(() => {
    const coverage = this.answer()?.coverage;
    if (!coverage) return [];
    return [...(coverage.excludedCount > 0 ? [ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE] : []), ...(!coverage.complete ? [ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE] : [])];
  });

  private readonly familyOrganizations: Signal<readonly OrgLensRowOrganization[]> = computed(() =>
    this.accountContext
      .selectedRollUpOrganizations()
      .map((org): OrgLensRowOrganization => ({ accountId: org.accountId, name: org.name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'en-US') || a.accountId.localeCompare(b.accountId, 'en-US'))
  );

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

  /** Forgets the previous visit's answer, so a company that has since left the family is not accepted from it. */
  public reset(): void {
    this.served.set(null);
    this.unavailableKey.set(null);
  }

  public markUnavailable(rollUpKey: string): void {
    if (this.unavailableKey() !== rollUpKey) this.unavailableKey.set(rollUpKey);
  }

  public setOrganizations(rollUpKey: string, organizations: readonly OrgLensRowOrganization[], coverage: OrgLensRollUpCoverage | null = null): void {
    const current = this.served();
    if (
      current?.rollUpKey === rollUpKey &&
      OrgOverviewRollUpService.sameOrganizations(current.organizations, organizations) &&
      current.coverage?.complete === coverage?.complete &&
      current.coverage?.excludedCount === coverage?.excludedCount
    ) {
      return;
    }
    this.served.set({ rollUpKey, organizations, coverage });
  }

  private static sameOrganizations(a: readonly OrgLensRowOrganization[], b: readonly OrgLensRowOrganization[]): boolean {
    return a.length === b.length && a.every((organization, index) => organization.accountId === b[index].accountId && organization.name === b[index].name);
  }
}
