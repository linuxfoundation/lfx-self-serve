// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CDP_COMPANY_NO_ACCOUNT_PAGES } from '@lfx-one/shared/constants';
import type { CdpCompanyNoAccountPage, CdpCompanyNoAccountPageKey, OrgLensEmptyStateValues } from '@lfx-one/shared/interfaces';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';

/**
 * A CDP company's EasyCLA or ROI Metrics page: its page header, then "Not available: no linked company account". Their
 * data exists only for a company account, so the page reads nothing and never says the company has none.
 */
@Component({
  selector: 'lfx-cdp-company-no-account',
  imports: [OrgLensEmptyStateComponent, PageHeaderComponent],
  templateUrl: './cdp-company-no-account.component.html',
})
export class CdpCompanyNoAccountComponent {
  private readonly key: CdpCompanyNoAccountPageKey = inject(ActivatedRoute).snapshot.data['noAccountPage'];
  protected readonly page: CdpCompanyNoAccountPage = CDP_COMPANY_NO_ACCOUNT_PAGES[this.key];
  protected readonly testIdPrefix = `cdp-company-${this.key}`;
  protected readonly emptyStateValues: OrgLensEmptyStateValues = { noun: this.page.noun };
}
