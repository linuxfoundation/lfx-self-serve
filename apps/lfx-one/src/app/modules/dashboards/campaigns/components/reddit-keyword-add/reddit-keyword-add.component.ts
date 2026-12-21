// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { REDDIT_KEYWORD_ADD_HELD_REASON, REDDIT_KEYWORD_ADD_NOT_SENT_REASON } from '@lfx-one/shared/constants';
import type { RedditKeywordAddState } from '@lfx-one/shared/interfaces';
import { redditKeywordAddBlockedReason, redditKeywordAddRequestKeywords, redditKeywordAddStagedAfter, summarizeRedditKeywordAdd } from '@lfx-one/shared/utils';
import { CampaignKeywordTargetingService } from '@services/campaign-keyword-targeting.service';
import { CampaignNegativeKeywordsService } from '@services/campaign-negative-keywords.service';
import { campaignKeywordWriteKey, campaignNegativeKeywordsKey } from '@shared/utils/campaign-negative-keywords.utils';
import { ConfirmationService } from 'primeng/api';
import { filter } from 'rxjs';

import { RedditKeywordsComponent } from '../reddit-keywords/reddit-keywords.component';

/**
 * **Add keywords** in a Reddit campaign's keyword-targeting panel on Optimize (#7495), behind
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_KEYWORD_ADD`. Keywords are staged in the Implement tab's editor
 * (`lfx-reddit-keywords`) and, once confirmed, handed to the root `CampaignKeywordTargetingService`, which sends them
 * once to campaign-service's `add-keyword-targeting` and keeps the outcome past this panel. Its settle makes the panel
 * read the targeting again. The rules are `campaign-reddit-keyword-add.utils.ts`'s; the confirmation uses the panel's
 * own `ConfirmationService` and dialog (`confirmKey`).
 */
@Component({
  selector: 'lfx-reddit-keyword-add',
  imports: [ButtonComponent, RedditKeywordsComponent],
  templateUrl: './reddit-keyword-add.component.html',
})
export class RedditKeywordAddComponent {
  private readonly targetingService = inject(CampaignKeywordTargetingService);
  private readonly negativeKeywordsService = inject(CampaignNegativeKeywordsService);
  private readonly confirmationService = inject(ConfirmationService);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  /** The keywords the live read shows, so one already targeted is not offered as new. */
  public readonly targeted = input.required<string[]>();
  /** The panel's `p-confirmDialog` key. */
  public readonly confirmKey = input.required<string>();

  protected readonly staged = signal<string[]>([]);
  /** Why a confirmed add was not sent; cleared by the next confirm. */
  protected readonly notSentReason = signal('');
  /**
   * The add this control sent, by the key it was sent under and the keywords sent, so only ITS settle changes the
   * editor: a brief id change while it runs cannot match another add's settled state.
   */
  private awaiting: { key: string; keywords: string[] } | null = null;
  protected readonly hint =
    "Each keyword is added to the campaign's keyword ad group. A campaign that targets communities only has none, so it cannot take keywords.";

  private readonly addition: Signal<RedditKeywordAddState | null> = computed(
    () => this.targetingService.additions()[campaignNegativeKeywordsKey(this.projectSlug(), this.briefId(), this.campaignId())] ?? null
  );
  protected readonly adding: Signal<boolean> = computed(() => this.addition()?.pending ?? false);
  protected readonly outcomeRows = computed(() => this.addition()?.outcomeRows ?? []);
  protected readonly batchOutcome = computed(() => this.addition()?.batchOutcome ?? null);
  /** The keywords a whole-add failure was about, from the service, so they show whatever the editor now holds. */
  protected readonly batchSentText = computed(() => (this.batchOutcome() ? (this.addition()?.sent ?? []).join(', ') : ''));
  protected readonly outcomeSummary = computed(() => summarizeRedditKeywordAdd(this.outcomeRows()));
  /** Why nothing can be added now, whatever is staged: another keyword write of this campaign (a removal, an add or a negative add) is running. */
  protected readonly heldReason: Signal<string> = computed(() => {
    const writeKey = campaignKeywordWriteKey(this.projectSlug(), this.campaignId());
    const busy =
      (!!this.targetingService.pendingWrites()[writeKey] && !this.adding()) ||
      !!this.negativeKeywordsService.pendingWrites()[writeKey] ||
      !!this.negativeKeywordsService.reservations()[writeKey];
    return busy ? REDDIT_KEYWORD_ADD_HELD_REASON : '';
  });
  protected readonly blockedReason: Signal<string> = computed(() =>
    this.staged().length === 0 ? '' : redditKeywordAddBlockedReason(this.staged(), this.targeted())
  );
  protected readonly canAdd: Signal<boolean> = computed(
    () => !this.adding() && this.staged().length > 0 && this.blockedReason() === '' && this.heldReason() === ''
  );

  public constructor() {
    // The staged keywords stay until this control's add settles; then only the confirmed ones leave
    // (`redditKeywordAddStagedAfter`).
    toObservable(this.targetingService.additions)
      .pipe(
        filter(() => this.awaiting !== null),
        takeUntilDestroyed()
      )
      .subscribe((additions) => {
        const awaiting = this.awaiting;
        const settled = awaiting ? additions[awaiting.key] : undefined;
        if (!awaiting || !settled || settled.pending || settled.sent.join('\n') !== awaiting.keywords.join('\n')) {
          return;
        }
        this.awaiting = null;
        this.staged.update((staged) => redditKeywordAddStagedAfter(staged, settled));
      });
  }

  /** Asks before adding. What is sent is fixed here, so an edit while the dialog is open cannot change it. */
  protected confirmAdd(): void {
    if (!this.canAdd()) {
      return;
    }
    this.notSentReason.set('');
    const keywords = redditKeywordAddRequestKeywords(this.staged());
    const count = keywords.length === 1 ? '1 keyword' : `${keywords.length} keywords`;
    this.confirmationService.confirm({
      key: this.confirmKey(),
      header: `Add ${count}?`,
      message: `Add ${keywords.map((keyword) => `"${keyword}"`).join(', ')} to the keyword targeting of ${this.campaignName()} on Reddit? This changes a live campaign and can widen who sees its ads.`,
      acceptLabel: 'Add',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept: () => this.add(keywords),
    });
  }

  private add(keywords: string[]): void {
    // The keywords were fixed at confirm, so only a write that started while the dialog was open holds the add here,
    // and it says so rather than dropping it.
    if (this.adding() || this.heldReason() !== '') {
      this.notSentReason.set(REDDIT_KEYWORD_ADD_NOT_SENT_REASON);
      return;
    }
    this.awaiting = { key: campaignNegativeKeywordsKey(this.projectSlug(), this.briefId(), this.campaignId()), keywords };
    this.targetingService.add({
      projectSlug: this.projectSlug(),
      briefId: this.briefId(),
      campaignId: this.campaignId(),
      campaignName: this.campaignName(),
      keywords,
    });
  }
}
