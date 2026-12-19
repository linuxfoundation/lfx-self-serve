// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, output, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import {
  GOOGLE_KEYWORD_ADD_MAX_LENGTH,
  GOOGLE_KEYWORD_ADD_NOT_SENT_REASON,
  GOOGLE_KEYWORD_MATCH_TYPES,
  MAX_GOOGLE_KEYWORD_ADDITIONS,
} from '@lfx-one/shared/constants/campaign-google-keyword-add.constants';
import type { GoogleKeywordAddAdGroupOption, GoogleKeywordAddEntry, GoogleKeywordAddState, GoogleKeywordMatchType } from '@lfx-one/shared/interfaces';
import {
  googleKeywordAddBlockedReason,
  googleKeywordAddRequestEntries,
  googleKeywordAddStagedAfter,
  isGoogleKeywordMatchType,
  summarizeGoogleKeywordAdd,
} from '@lfx-one/shared/utils/campaign-google-keyword-add.utils';
import { CampaignKeywordTargetingService } from '@services/campaign-keyword-targeting.service';
import { CampaignNegativeKeywordsService } from '@services/campaign-negative-keywords.service';
import { campaignKeywordWriteKey, campaignNegativeKeywordsKey } from '@shared/utils/campaign-negative-keywords.utils';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { filter } from 'rxjs';

/**
 * **Add keywords** on a Google Search row of the Optimize tab (G28, #7543), behind
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_KEYWORD_ADD`. Keywords are staged in the Implement tab's keyword-row editor
 * (text, match type, remove) with G8's optional per-keyword max CPC, then confirmed and handed to the root
 * `CampaignKeywordTargetingService`, which sends them once and keeps the outcome past this panel. The rules are
 * `campaign-google-keyword-add.utils.ts`'s; campaign-service is the authority (Search only, Manual CPC for a bid, an ad
 * group it created).
 */
@Component({
  selector: 'lfx-google-keyword-add',
  imports: [ButtonComponent, ConfirmDialogModule],
  providers: [ConfirmationService],
  templateUrl: './google-keyword-add.component.html',
})
export class GoogleKeywordAddComponent {
  private readonly targetingService = inject(CampaignKeywordTargetingService);
  private readonly negativeKeywordsService = inject(CampaignNegativeKeywordsService);
  private readonly confirmationService = inject(ConfirmationService);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  /**
   * The ad groups the Optimize keyword read shows for this campaign. That read is a performance slice and can miss a
   * group, so none is ever chosen for the user: with none picked, campaign-service uses the campaign's only ad group or
   * refuses.
   */
  public readonly adGroups = input<GoogleKeywordAddAdGroupOption[]>([]);
  /** A pause or removal of one of this campaign's keywords is running on the Optimize tab. */
  public readonly keywordActionRunning = input(false);
  public readonly closePanel = output<void>();

  protected readonly matchTypes = GOOGLE_KEYWORD_MATCH_TYPES;
  protected readonly maxKeywords = MAX_GOOGLE_KEYWORD_ADDITIONS;
  protected readonly maxLength = GOOGLE_KEYWORD_ADD_MAX_LENGTH;
  protected readonly staged = signal<GoogleKeywordAddEntry[]>([]);
  protected readonly draft = signal('');
  protected readonly selectedAdGroup = signal('');
  protected readonly notSentReason = signal('');
  private awaiting: { key: string; sent: GoogleKeywordAddEntry[] } | null = null;

  private readonly addition: Signal<GoogleKeywordAddState | null> = computed(
    () => this.targetingService.googleAdditions()[campaignNegativeKeywordsKey(this.projectSlug(), this.briefId(), this.campaignId())] ?? null
  );
  protected readonly adding = computed(() => this.addition()?.pending ?? false);
  protected readonly outcomeRows = computed(() => this.addition()?.outcomeRows ?? []);
  protected readonly batchOutcome = computed(() => this.addition()?.batchOutcome ?? null);
  protected readonly outcomeSummary = computed(() => summarizeGoogleKeywordAdd(this.outcomeRows()));
  /** The keywords the latest add sent, shown with a whole-add failure so the user knows what to check. */
  protected readonly sentEntries = computed(() => this.addition()?.sent ?? []);
  /** Where the latest add went, named beside its outcome. */
  protected readonly outcomeTarget = computed(() => {
    const addition = this.addition();
    if (!addition) return '';
    if (!addition.adGroupId) return "Sent to the campaign's only ad group.";
    const name = this.adGroups().find((group) => group.id === addition.adGroupId)?.name;
    return name ? `Sent to the ${name} ad group.` : `Sent to ad group ${addition.adGroupId}.`;
  });
  /** The ad group sent: the one picked, or none (campaign-service uses the campaign's only ad group, or refuses). */
  protected readonly adGroupId = computed(() => (this.adGroups().some((group) => group.id === this.selectedAdGroup()) ? this.selectedAdGroup() : ''));
  protected readonly needsAdGroup = computed(() => this.adGroups().length > 1 && this.adGroupId() === '');
  /** Another keyword write of this campaign (a pause, a removal, an add or a negative add) is running. */
  protected readonly heldReason = computed(() => {
    const writeKey = campaignKeywordWriteKey(this.projectSlug(), this.campaignId());
    const busy =
      this.keywordActionRunning() ||
      (!!this.targetingService.pendingWrites()[writeKey] && !this.adding()) ||
      !!this.negativeKeywordsService.pendingWrites()[writeKey] ||
      !!this.negativeKeywordsService.reservations()[writeKey];
    return busy ? 'Another keyword change to this campaign is running. Wait for it to finish before adding keywords.' : '';
  });
  protected readonly blockedReason = computed(() => (this.staged().length === 0 ? '' : googleKeywordAddBlockedReason(this.staged())));
  protected readonly canAdd = computed(
    () => !this.adding() && this.staged().length > 0 && this.blockedReason() === '' && this.heldReason() === '' && !this.needsAdGroup()
  );

  public constructor() {
    // Only this control's add, once settled, removes the confirmed keywords from the editor.
    toObservable(this.targetingService.googleAdditions)
      .pipe(
        filter(() => this.awaiting !== null),
        takeUntilDestroyed()
      )
      .subscribe((additions) => {
        const awaiting = this.awaiting;
        const settled = awaiting ? additions[awaiting.key] : undefined;
        if (!awaiting || !settled || settled.pending || settled.sent !== awaiting.sent) return;
        this.awaiting = null;
        this.staged.update((staged) => googleKeywordAddStagedAfter(staged, settled));
      });
  }

  protected onDraftInput(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
  }

  /** Stages the typed keyword as Phrase with no bid; the row's controls change both. */
  protected stageDraft(): void {
    const text = this.draft().trim();
    if (text === '' || this.staged().length >= this.maxKeywords) return;
    this.staged.update((staged) => [...staged, { text, matchType: 'Phrase', cpcBid: null }]);
    this.draft.set('');
  }

  protected onMatchTypeChange(index: number, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (!isGoogleKeywordMatchType(value)) return;
    this.updateEntry(index, { matchType: value as GoogleKeywordMatchType });
  }

  protected onBidInput(index: number, event: Event): void {
    const raw = (event.target as HTMLInputElement).value.trim();
    this.updateEntry(index, { cpcBid: raw === '' ? null : Number(raw) });
  }

  protected removeEntry(index: number): void {
    this.staged.update((staged) => staged.filter((_, i) => i !== index));
  }

  protected onAdGroupChange(event: Event): void {
    this.selectedAdGroup.set((event.target as HTMLSelectElement).value);
  }

  /** Asks before adding. What is sent is fixed here, so an edit while the dialog is open cannot change it. */
  protected confirmAdd(): void {
    if (!this.canAdd()) return;
    this.notSentReason.set('');
    const entries = googleKeywordAddRequestEntries(this.staged());
    const adGroupId = this.adGroupId();
    const adGroupName = this.adGroups().find((group) => group.id === adGroupId)?.name;
    const count = entries.length === 1 ? '1 keyword' : `${entries.length} keywords`;
    this.confirmationService.confirm({
      key: `google-keyword-add-${this.campaignId()}`,
      header: `Add ${count}?`,
      message: `Add ${entries.map((entry) => `"${entry.text}" (${entry.matchType})`).join(', ')} to ${adGroupName ? `the ${adGroupName} ad group of ` : ''}${this.campaignName()} on Google Ads? This changes a live campaign and can widen who sees its ads.`,
      acceptLabel: 'Add',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept: () => this.add(entries, adGroupId),
    });
  }

  private add(entries: GoogleKeywordAddEntry[], adGroupId: string): void {
    if (this.adding() || this.heldReason() !== '') {
      this.notSentReason.set(GOOGLE_KEYWORD_ADD_NOT_SENT_REASON);
      return;
    }
    this.awaiting = { key: campaignNegativeKeywordsKey(this.projectSlug(), this.briefId(), this.campaignId()), sent: entries };
    this.targetingService.addGoogle({
      projectSlug: this.projectSlug(),
      briefId: this.briefId(),
      campaignId: this.campaignId(),
      campaignName: this.campaignName(),
      ...(adGroupId ? { adGroupId } : {}),
      entries,
    });
  }

  private updateEntry(index: number, patch: Partial<GoogleKeywordAddEntry>): void {
    this.staged.update((staged) => staged.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
  }
}
