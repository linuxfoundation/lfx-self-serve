// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import type {
  CampaignServiceGoogleCampaignNegatives,
  CampaignServiceGoogleNegativeKeyword,
  CampaignServiceGoogleSharedNegativeList,
  GoogleNegativeEditOutcome,
} from '@lfx-one/shared/interfaces/campaign-google-negatives.interface';
import { escapeHtml } from '@lfx-one/shared/utils';
import { summarizeGoogleNegativeEdit } from '@lfx-one/shared/utils/campaign-google-negatives.utils';
import { CampaignService } from '@services/campaign.service';
import { CampaignKeywordTargetingService } from '@services/campaign-keyword-targeting.service';
import { CampaignNegativeKeywordsService } from '@services/campaign-negative-keywords.service';
import { serverAuthoredMessage } from '@shared/utils/http-error.utils';
import { campaignKeywordWriteKey } from '@shared/utils/campaign-negative-keywords.utils';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { Observable } from 'rxjs';

import { GoogleSharedNegativeListsPickerComponent } from '../google-shared-negative-lists-picker/google-shared-negative-lists-picker.component';

/**
 * **Negatives** on a Google Search row of the Optimize tab (G29, #7573), behind
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_NEGATIVE_KEYWORD_REMOVE`: the campaign's negative keywords, each with **Remove**,
 * and its attached shared negative keyword lists, each with **Detach**, plus an attach picker over the account's lists.
 * Every write is confirmed first and holds the campaign in `CampaignNegativeKeywordsService` (`reserve` / `release`)
 * until it settles, so it runs alone among this campaign's keyword writes, across panels; a fresh read follows. A write
 * is not cancelled when the panel closes: it has already been sent to a live campaign. The rules are
 * `campaign-google-negatives.utils.ts`'s; campaign-service is the authority (the campaign's own criteria and lists only,
 * global_marketing_ops for the lists, so **Detach** is refused for anyone else).
 */
@Component({
  selector: 'lfx-google-negatives-panel',
  imports: [ButtonComponent, ConfirmDialogModule, GoogleSharedNegativeListsPickerComponent],
  providers: [ConfirmationService],
  templateUrl: './google-negatives-panel.component.html',
})
export class GoogleNegativesPanelComponent implements OnInit {
  private readonly campaignService = inject(CampaignService);
  private readonly targetingService = inject(CampaignKeywordTargetingService);
  private readonly negativeKeywordsService = inject(CampaignNegativeKeywordsService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  public readonly closePanel = output<void>();

  protected readonly negatives = signal<CampaignServiceGoogleCampaignNegatives | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal('');
  protected readonly writing = signal(false);
  /** The outcome of the latest write, in one sentence. */
  protected readonly outcome = signal('');
  protected readonly outcomeFailed = signal(false);
  /** The lists picked to attach, as resource names. */
  protected readonly toAttach = signal<string[]>([]);

  /** Another keyword write of this campaign (a pause, a removal, an add, a negative add, or this panel's own) is running. */
  protected readonly heldReason = computed(() => {
    if (this.writing()) return '';
    const writeKey = campaignKeywordWriteKey(this.projectSlug(), this.campaignId());
    const busy =
      !!this.targetingService.pendingWrites()[writeKey] ||
      !!this.negativeKeywordsService.pendingWrites()[writeKey] ||
      !!this.negativeKeywordsService.reservations()[writeKey];
    return busy ? 'Another keyword change to this campaign is running. Wait for it to finish before changing its negatives.' : '';
  });
  protected readonly canWrite = computed(() => !this.writing() && !this.loading() && this.negatives() !== null && this.heldReason() === '');

  /** Set once the panel is gone, so a write that settles afterwards does not start a read for it. */
  private destroyed = false;

  public constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
  }

  public ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    if (this.destroyed) return;
    this.loading.set(true);
    this.loadError.set('');
    this.campaignService
      .getGoogleNegatives(this.projectSlug(), this.briefId(), this.campaignId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.negatives.set(result);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.negatives.set(null);
          this.loading.set(false);
          this.loadError.set(serverAuthoredMessage(err, "The campaign's negatives could not be read. Try again."));
        },
      });
  }

  protected confirmRemove(keyword: CampaignServiceGoogleNegativeKeyword): void {
    if (!this.canWrite()) return;
    this.confirm(
      'Remove negative keyword?',
      `Remove the negative keyword "${escapeHtml(keyword.text)}" (${keyword.match_type}) from ${escapeHtml(this.campaignName())} on Google Ads? Ads can then show for searches it blocked.`,
      'Remove',
      () =>
        this.write(
          this.campaignService.removeGoogleNegativeKeywords(this.projectSlug(), this.campaignId(), {
            briefId: this.briefId(),
            criterionIds: [keyword.criterion_id],
          }),
          'negative keyword'
        )
    );
  }

  protected confirmDetach(list: CampaignServiceGoogleSharedNegativeList): void {
    if (!this.canWrite()) return;
    this.confirm(
      'Detach shared list?',
      `Detach the shared negative keyword list "${escapeHtml(list.name)}" from ${escapeHtml(this.campaignName())} on Google Ads? Ads can then show for searches it blocked.`,
      'Detach',
      () =>
        this.write(
          this.campaignService.changeGoogleSharedNegativeLists(this.projectSlug(), this.campaignId(), {
            briefId: this.briefId(),
            attach: [],
            detach: [list.resource_name],
          }),
          'list change'
        )
    );
  }

  protected confirmAttach(): void {
    const attach = [...this.toAttach()];
    if (!this.canWrite() || attach.length === 0) return;
    const count = attach.length === 1 ? '1 shared negative keyword list' : `${attach.length} shared negative keyword lists`;
    this.confirm('Attach shared lists?', `Attach ${count} to ${escapeHtml(this.campaignName())} on Google Ads? This changes a live campaign.`, 'Attach', () =>
      this.write(
        this.campaignService.changeGoogleSharedNegativeLists(this.projectSlug(), this.campaignId(), { briefId: this.briefId(), attach, detach: [] }),
        'list change',
        (done) => {
          // Kept picked after a refusal or an unconfirmed answer, so a retry does not mean picking again.
          if (done) this.toAttach.set([]);
        }
      )
    );
  }

  private confirm(header: string, message: string, acceptLabel: string, accept: () => void): void {
    this.confirmationService.confirm({
      key: `google-negatives-${this.campaignId()}`,
      header,
      message,
      acceptLabel,
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept,
    });
  }

  /**
   * Sends one write (not cancelled on destroy: it is already on its way to a live campaign), then reads the negatives
   * again. The campaign is reserved for the write and released when it settles, whether or not the panel is still open.
   * `onAnswered` learns whether every item was done.
   */
  private write<T extends { results: { outcome: GoogleNegativeEditOutcome; error_code?: string }[] }>(
    request: Observable<T>,
    noun: string,
    onAnswered?: (done: boolean) => void
  ): void {
    const projectSlug = this.projectSlug();
    const campaignId = this.campaignId();
    if (!this.canWrite() || !this.negativeKeywordsService.reserve(projectSlug, campaignId)) return;
    this.writing.set(true);
    this.outcome.set('');
    this.outcomeFailed.set(false);
    request.subscribe({
      next: (result) => {
        this.negativeKeywordsService.release(projectSlug, campaignId);
        this.writing.set(false);
        const failed = result.results.some((r) => r.outcome !== 'APPLIED' && r.outcome !== 'ALREADY_PRESENT');
        this.outcome.set(summarizeGoogleNegativeEdit(result.results, noun));
        this.outcomeFailed.set(failed);
        onAnswered?.(!failed);
        this.load();
      },
      error: (err: unknown) => {
        this.negativeKeywordsService.release(projectSlug, campaignId);
        this.writing.set(false);
        this.outcome.set(serverAuthoredMessage(err, 'The change could not be made. Reload the negatives before trying again.'));
        this.outcomeFailed.set(true);
        this.load();
      },
    });
  }
}
