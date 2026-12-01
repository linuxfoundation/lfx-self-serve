// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, viewChild } from '@angular/core';
import { AccountCardComponent } from '@components/account-card/account-card.component';
import { ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';

import { ProfileAffiliationsComponent } from '../../profile/affiliations/profile-affiliations.component';
import { AccountWorkHistoryComponent } from './account-work-history.component';

/**
 * Account & Settings › Work history & Affiliations (#6073): the Work history card, then Project Involvement. A change to the work
 * history reloads the affiliations, and adding work experience from Project Involvement opens the Work history card's dialog.
 */
@Component({
  selector: 'lfx-account-work-history-page',
  imports: [AccountCardComponent, AccountWorkHistoryComponent, ProfileAffiliationsComponent],
  templateUrl: './account-work-history-page.component.html',
})
export class AccountWorkHistoryPageComponent {
  private readonly workHistory = viewChild(AccountWorkHistoryComponent);
  private readonly affiliations = viewChild(ProfileAffiliationsComponent);

  protected readonly copy = ACCOUNT_WORK_HISTORY_COPY;

  protected onAddWorkExperience(): void {
    this.workHistory()?.onAdd();
  }

  protected onWorkExperienceChanged(): void {
    this.affiliations()?.refreshWorkExperience();
  }
}
