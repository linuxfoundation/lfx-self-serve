// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe } from '@angular/common';
import { Component, computed, Signal } from '@angular/core';
import type { CdpCompanyContributionRow } from '@lfx-one/shared/interfaces';
import { CardComponent } from '@components/card/card.component';
import { TableComponent } from '@components/table/table.component';

import { CdpCompanySectionFrameComponent } from '../components/cdp-company-section-frame/cdp-company-section-frame.component';
import { CdpCompanySectionLoader } from '../cdp-company-section.loader';

/** CDP Code Contributions: LF-project code activity per repository over the last 2 years, counts only. */
@Component({
  selector: 'lfx-cdp-company-contributions',
  imports: [CdpCompanySectionFrameComponent, CardComponent, TableComponent, DecimalPipe],
  templateUrl: './cdp-company-contributions.component.html',
})
export class CdpCompanyContributionsComponent {
  protected readonly section = new CdpCompanySectionLoader('contributions');

  protected readonly rows: Signal<CdpCompanyContributionRow[]> = computed(() => this.section.data()?.rows ?? []);
}
