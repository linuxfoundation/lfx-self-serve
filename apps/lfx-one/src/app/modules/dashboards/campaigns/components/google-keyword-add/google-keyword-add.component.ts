// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, input, linkedSignal, output, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormRecord } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import {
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
  imports: [ButtonComponent, ConfirmDialogModule, InputTextComponent, SelectComponent],
  providers: [ConfirmationService],
  templateUrl: './google-keyword-add.component.html',
})
export class GoogleKeywordAddComponent {
  private readonly targetingService = inject(CampaignKeywordTargetingService);
  private readonly negativeKeywordsService = inject(CampaignNegativeKeywordsService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);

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
  /** The campaign's Google id, kept with the add so the Optimize tab's keyword pause and removal wait for it. */
  public readonly platformCampaignId = input<string | undefined>(undefined);
  /** A pause or removal of one of this campaign's keywords is running on the Optimize tab. */
  public readonly keywordActionRunning = input(false);
  public readonly closePanel = output<void>();

  protected readonly matchTypeOptions = GOOGLE_KEYWORD_MATCH_TYPES.map((type) => ({ label: type, value: type }));
  protected readonly maxKeywords = MAX_GOOGLE_KEYWORD_ADDITIONS;
  /**
   * The panel's controls, for the LFX wrappers (frontend-checklist 14.1): `adGroup`, `draft`, and a `match-<id>` and
   * `bid-<id>` pair per staged row, keyed by the row's id so removing a row never shifts another row's controls.
   */
  protected readonly form = new FormRecord<FormControl<string | null>>({
    adGroup: new FormControl<string | null>(''),
    draft: new FormControl<string | null>(''),
  });
  protected readonly staged = signal<GoogleKeywordAddEntry[]>([]);
  /** Each staged row's id, in the order of `staged`. */
  protected readonly rowIds = signal<number[]>([]);
  /** The staged rows with their ids, so the template tracks each row by its own id and its controls stay bound to it. */
  protected readonly rows = computed(() => this.staged().map((entry, i) => ({ id: this.rowIds()[i], entry })));
  protected readonly selectedAdGroup = signal('');
  /**
   * Every ad group the keyword report has named for this campaign while the panel is open. A reload that names fewer
   * (another date range, a refresh) does not take a choice away or drop a picked group.
   */
  protected readonly knownAdGroups = linkedSignal<GoogleKeywordAddAdGroupOption[], GoogleKeywordAddAdGroupOption[]>({
    source: this.adGroups,
    computation: (groups, previous) => {
      const known = [...(previous?.value ?? [])];
      for (const group of groups) {
        if (!known.some((seen) => seen.id === group.id)) known.push(group);
      }
      return known;
    },
  });
  protected readonly adGroupOptions = computed(() => this.knownAdGroups().map((group) => ({ label: group.name, value: group.id })));
  private nextRowId = 0;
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
  /** Where an answered add went (campaign-service's `ad_group_id`, or the one asked for), named beside its results. */
  protected readonly outcomeTarget = computed(() => {
    const addition = this.addition();
    if (!addition || addition.batchOutcome !== null || addition.pending) return '';
    return addition.adGroupId ? `Sent to the ${this.adGroupLabel(addition.adGroupId)}.` : "Sent to the campaign's only ad group.";
  });
  /** The ad group a whole-add failure asked for; empty when it named none, since none was then established. */
  protected readonly requestedTarget = computed(() => {
    const addition = this.addition();
    if (!addition || addition.batchOutcome === null || !addition.adGroupId) return '';
    return `Asked for the ${this.adGroupLabel(addition.adGroupId)}.`;
  });
  /** The ad group sent: the one picked, or none (campaign-service uses the campaign's only ad group, or refuses). */
  protected readonly adGroupId = computed(() => (this.knownAdGroups().some((group) => group.id === this.selectedAdGroup()) ? this.selectedAdGroup() : ''));
  protected readonly needsAdGroup = computed(() => this.knownAdGroups().length > 1 && this.adGroupId() === '');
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
        const staged = this.staged();
        const kept = new Set(googleKeywordAddStagedAfter(staged, settled));
        this.rowIds()
          .filter((_, i) => !kept.has(staged[i]))
          .forEach((id) => this.dropRowControls(id));
        this.rowIds.update((ids) => ids.filter((_, i) => kept.has(staged[i])));
        this.staged.set(staged.filter((entry) => kept.has(entry)));
      });

    this.form.controls['adGroup'].valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => this.selectedAdGroup.set(value ?? ''));
  }

  /** Stages the typed keyword as Phrase with no bid; the row's controls change both. */
  protected stageDraft(): void {
    const draft = this.form.controls['draft'];
    const text = (draft.value ?? '').trim();
    if (text === '' || this.staged().length >= this.maxKeywords) return;
    const id = this.nextRowId++;
    const match = new FormControl<string | null>('Phrase');
    const bid = new FormControl<string | null>('');
    this.form.addControl(`match-${id}`, match);
    this.form.addControl(`bid-${id}`, bid);
    match.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (isGoogleKeywordMatchType(value)) this.updateEntry(id, { matchType: value as GoogleKeywordMatchType });
    });
    bid.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      const raw = String(value ?? '').trim();
      this.updateEntry(id, { cpcBid: raw === '' ? null : Number(raw) });
    });
    this.staged.update((staged) => [...staged, { text, matchType: 'Phrase', cpcBid: null }]);
    this.rowIds.update((ids) => [...ids, id]);
    draft.setValue('');
  }

  protected removeEntry(index: number): void {
    const id = this.rowIds()[index];
    if (id === undefined) return;
    this.dropRowControls(id);
    this.staged.update((staged) => staged.filter((_, i) => i !== index));
    this.rowIds.update((ids) => ids.filter((_, i) => i !== index));
  }

  /** Asks before adding. What is sent is fixed here, so an edit while the dialog is open cannot change it. */
  protected confirmAdd(): void {
    if (!this.canAdd()) return;
    this.notSentReason.set('');
    const entries = googleKeywordAddRequestEntries(this.staged());
    const adGroupId = this.adGroupId();
    const adGroupName = this.knownAdGroups().find((group) => group.id === adGroupId)?.name;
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
      ...(this.platformCampaignId() ? { platformCampaignId: this.platformCampaignId() } : {}),
      entries,
    });
  }

  private adGroupLabel(id: string): string {
    const name = this.knownAdGroups().find((group) => group.id === id)?.name;
    return name ? `${name} ad group` : `ad group ${id}`;
  }

  private updateEntry(id: number, patch: Partial<GoogleKeywordAddEntry>): void {
    const index = this.rowIds().indexOf(id);
    if (index < 0) return;
    this.staged.update((staged) => staged.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
  }

  private dropRowControls(id: number): void {
    this.form.removeControl(`match-${id}`);
    this.form.removeControl(`bid-${id}`);
  }
}
