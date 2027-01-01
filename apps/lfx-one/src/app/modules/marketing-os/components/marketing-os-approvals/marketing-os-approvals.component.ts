// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { RouterLink } from '@angular/router';
import { Component, computed, effect, inject, signal, Signal, untracked } from '@angular/core';
import { MARKETING_OS_APPROVAL_STATUS } from '@lfx-one/shared/constants';
import { MarketingOsBrandBookState, MarketingOsApproval, UiTabItem } from '@lfx-one/shared/interfaces';
import { marketingOsHasBrandBook, isMarketingOsRevisionReviewable, marketingOsHasApprovals } from '@lfx-one/shared/utils';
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

  private readonly brand = signal<MarketingOsBrandBookState | null>(null);
  protected readonly brandFailed = signal(false);
  protected readonly brandWaiting = computed(() => {
    const book = this.brand();
    return book?.canManage ? book.revisions.filter((row) => isMarketingOsRevisionReviewable(row, book.current)) : [];
  });
  protected readonly brandReviewed = computed(() => {
    const book = this.brand();
    return book?.canManage ? book.revisions.filter((row) => row.approvedAt || row.declinedAt) : [];
  });
  protected readonly count = computed(() => this.pending().length + this.brandWaiting().length);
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
    // The router draws this page a moment before the shell can say that approvals are off.
    if (marketingOsHasApprovals(this.marketingOs.session())) this.reload();
    // Follow the shell's existing refresh, including unsuccessful attempts. Do not start a second polling clock.
    effect((onCleanup) => {
      const session = this.marketingOs.session();
      if (!marketingOsHasApprovals(session) || !marketingOsHasBrandBook(session)) {
        this.brand.set(null);
        this.brandFailed.set(false);
        return;
      }
      this.marketingOs.approvals();
      this.marketingOs.approvalsFailure();
      const request = untracked(() =>
        this.marketingOs.getBrandBook().subscribe({
          next: (book) => {
            this.brand.set(book);
            this.brandFailed.set(false);
          },
          error: () => {
            this.brand.set(null);
            this.brandFailed.set(true);
          },
        })
      );
      onCleanup(() => request.unsubscribe());
    });
  }

  protected reload(): void {
    this.marketingOs.loadApprovals();
  }
}
