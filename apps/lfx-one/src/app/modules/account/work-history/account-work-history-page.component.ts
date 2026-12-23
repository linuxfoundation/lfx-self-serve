// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';

import { AccountWorkHistoryComponent } from './account-work-history.component';
import { AccountProjectInvolvementComponent } from './project-involvement/account-project-involvement.component';

/**
 * Account & Settings › Work history & Affiliations (#6073): the Work history card, then Project Involvement. A change to the work
 * history reloads the affiliations, and adding work experience from Project Involvement opens the Work history card's dialog.
 */
@Component({
  selector: 'lfx-account-work-history-page',
  imports: [AccountWorkHistoryComponent, AccountProjectInvolvementComponent],
  templateUrl: './account-work-history-page.component.html',
})
export class AccountWorkHistoryPageComponent {}
