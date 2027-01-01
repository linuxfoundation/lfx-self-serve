// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { RouterLink } from '@angular/router';
import { Component, computed, inject, signal, Signal } from '@angular/core';
import { MARKETING_OS_APPROVAL_STATUS } from '@lfx-one/shared/constants';
import { MarketingOsApproval, UiTabItem } from '@lfx-one/shared/interfaces';
import { marketingOsHasApprovals } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { UiTabsComponent } from '../../../../shared/uikit/tabs/tabs.component';
import { MarketingOsApprovalCardComponent } from '../marketing-os-approval-card/marketing-os-approval-card.component';

/**
 * The Inbox: what waits for an answer, and what this person answered since Marketing OS opened. The service lists only
 * pending requests, so an older answer is not shown here.
 */
@Component({
  selector: 'lfx-marketing-os-approvals',
  imports: [RouterLink, MarketingOsApprovalCardComponent, UiButtonComponent, UiEmptyStateComponent, UiNoteComponent, UiSpinnerComponent, UiTabsComponent],
  templateUrl: './marketing-os-approvals.component.html',
})
export class MarketingOsApprovalsComponent {
  private readonly marketingOs = inject(MarketingOsService);

  protected readonly brandFailed = this.marketingOs.brandReviewsFailed;
  protected readonly brandWaiting = this.marketingOs.brandWaiting;
  protected readonly brandReviewed = this.marketingOs.brandReviewed;
  protected readonly count = this.marketingOs.pendingCount;
  protected readonly loadFailure = this.marketingOs.approvalsFailure;
  protected readonly receipts = this.marketingOs.receipts;

  protected readonly view = signal('open');
  protected readonly loaded: Signal<boolean> = computed(() => this.marketingOs.approvals() !== null);
  protected readonly pending: Signal<MarketingOsApproval[]> = computed(() => this.marketingOs.approvals() ?? []);
  protected readonly tabs: Signal<UiTabItem[]> = computed(() => [
    { value: 'open', label: 'Open', count: this.count(), countLabel: `${this.count()} waiting for your review` },
    { value: 'reviewed', label: 'Reviewed' },
  ]);
  /** An answered request leaves the list, so its outcome is said here. */
  protected readonly outcome: Signal<{ title: string; label: string; failed: boolean } | null> = computed(() => {
    const [latest] = this.receipts();
    if (!latest || this.alreadyAnswered.has(latest.id)) return null;
    const { label, tone } = MARKETING_OS_APPROVAL_STATUS[latest.status] ?? { label: latest.status, tone: 'neutral' };
    return { title: latest.title, label, failed: tone === 'danger' };
  });

  private readonly alreadyAnswered = new Set(this.marketingOs.receipts().map(({ id }) => id));

  public constructor() {
    // The shell starts the first read. Refresh an existing list on return from a decision.
    if (marketingOsHasApprovals(this.marketingOs.session()) && this.loaded()) this.reload();
  }

  protected reload(): void {
    this.marketingOs.loadApprovals();
  }
}
