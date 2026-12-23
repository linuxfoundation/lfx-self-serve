// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { GOOGLE_BID_STRATEGY_LABELS, GOOGLE_BID_STRATEGY_OUTCOME_UNCONFIRMED } from '@lfx-one/shared/constants/campaign-google-bid-strategy.constants';
import type { CampaignServiceGoogleBidStrategy, GoogleBidStrategyName, GoogleBidStrategySaveOutcome } from '@lfx-one/shared/interfaces';
import {
  describeGoogleBidStrategy,
  googleBidStrategyChangeError,
  googleBidStrategySaveUnconfirmed,
  googleBidStrategyTarget,
  googleBidStrategyTargetText,
  isGoogleBidStrategyName,
  parseGoogleBidStrategyTarget,
} from '@lfx-one/shared/utils/campaign-google-bid-strategy.utils';
import { CampaignService } from '@services/campaign.service';
import { extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';
import { filter, startWith } from 'rxjs';

import { OptimizationWriteStateService } from '../optimization-tab/optimization-write-state.service';

/**
 * The **Bid strategy** card on a Google Ads row of the Optimize tab (G27, #7572), behind
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE`. It reads the campaign's current strategy and target, then
 * offers the strategies campaign-service allows on the campaign's channel with the target that strategy carries. The
 * rules are `campaign-google-bid-strategy.utils.ts`'s; campaign-service (cs#957) is the authority.
 *
 * A change in flight and its outcome are kept per campaign on the tab shell's `OptimizationWriteStateService`, not on the
 * card: closing the card does not abort the write, so a reopened card must still block a second change until the first
 * settles, and still show how it settled.
 */
@Component({
  selector: 'lfx-google-bid-strategy-card',
  imports: [ButtonComponent, InputTextComponent, SelectComponent],
  templateUrl: './google-bid-strategy-card.component.html',
})
export class GoogleBidStrategyCardComponent implements OnInit {
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly writeState = inject(OptimizationWriteStateService, { optional: true }) ?? new OptimizationWriteStateService();

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  public readonly closePanel = output<void>();

  protected readonly form = new FormGroup({
    strategy: new FormControl<string | null>(null),
    target: new FormControl<string | null>(''),
  });
  protected readonly loadState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadError = signal('');
  protected readonly current = signal<CampaignServiceGoogleBidStrategy | null>(null);
  /** A change to this campaign is in flight, sent by this card or by an earlier one since closed. */
  protected readonly saving = computed(() => !!this.writeState.googleBidStrategyPending()[this.campaignId()]);
  private readonly outcome = computed(() => this.writeState.googleBidStrategyOutcome()[this.campaignId()]);
  protected readonly saveError = computed(() => {
    const outcome = this.outcome();
    return outcome && outcome.state !== 'saved' ? outcome.message : '';
  });
  protected readonly saved = computed(() => this.outcome()?.state === 'saved');

  private destroyed = false;
  /** Opened while an earlier card's change was in flight: the first read waits until that change settles. */
  private reloadWhenSettled = false;
  /**
   * Bumped by every read and by a confirmed save: only the latest one may apply its answer, so a slower earlier read
   * never overwrites the bidding a later read or the save returned.
   */
  private readGeneration = 0;

  private readonly formValue = toSignal(this.form.valueChanges.pipe(startWith(this.form.getRawValue())), { initialValue: this.form.getRawValue() });

  protected readonly summary = computed(() => {
    const state = this.current();
    return state ? describeGoogleBidStrategy(state) : '';
  });
  /** Why the campaign cannot be changed here, or `''`: campaign-service offers no strategy for it. */
  protected readonly unchangeableReason = computed(() => {
    const state = this.current();
    if (!state || state.allowed_strategies.length > 0) return '';
    return state.portfolio
      ? 'A portfolio bid strategy governs this campaign; change it in Google Ads.'
      : 'This campaign’s bid strategy cannot be changed here (it was not created by LFX, or it is removed).';
  });
  protected readonly strategyOptions = computed(() =>
    (this.current()?.allowed_strategies ?? []).filter(isGoogleBidStrategyName).map((name) => ({ label: GOOGLE_BID_STRATEGY_LABELS[name], value: name }))
  );
  /** The target the chosen strategy carries: `cpa`, `roas` or `null` (none). */
  protected readonly targetKind = computed(() => googleBidStrategyTarget(this.formValue().strategy ?? ''));
  protected readonly change = computed(() => {
    const { strategy, target } = this.formValue();
    const value = parseGoogleBidStrategyTarget(target);
    const kind = googleBidStrategyTarget(strategy ?? '');
    return {
      strategy: strategy ?? '',
      ...(kind === 'cpa' ? { targetCpa: value } : {}),
      ...(kind === 'roas' ? { targetRoas: value } : {}),
    };
  });
  protected readonly changeError = computed(() => googleBidStrategyChangeError(this.change(), this.current()?.allowed_strategies));
  protected readonly canSave = computed(() => this.loadState() === 'ready' && !this.unchangeableReason() && !this.saving() && this.changeError() === null);

  public constructor() {
    // A strategy choice refills the target with the campaign's current target of that strategy's kind, so a target of the
    // previous strategy's kind is never sent as this one's.
    this.form.controls.strategy.valueChanges.pipe(takeUntilDestroyed()).subscribe((strategy) => {
      this.form.controls.target.setValue(googleBidStrategyTargetText(this.current(), strategy));
    });
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    // A card opened while an earlier card's change was in flight reads the bidding once that change settles, not before:
    // a read sent before then could return the bidding from before the change.
    toObservable(this.saving)
      .pipe(
        filter((saving) => !saving && this.reloadWhenSettled),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.reloadWhenSettled = false;
        this.load();
      });
  }

  public ngOnInit(): void {
    if (this.saving()) this.reloadWhenSettled = true;
    else this.load();
  }

  protected load(): void {
    const generation = ++this.readGeneration;
    this.loadState.set('loading');
    this.campaignService
      .getGoogleBidStrategy(this.projectSlug(), this.briefId(), this.campaignId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (state) => {
          if (generation !== this.readGeneration) return;
          this.applyState(state);
          this.loadState.set('ready');
        },
        error: (error: unknown) => {
          if (generation !== this.readGeneration) return;
          this.loadError.set(extractFieldOrEnvelopeMessage(error, 'The bid strategy could not be read from Google Ads. Try again.'));
          this.loadState.set('error');
        },
      });
  }

  /**
   * Sends the change once. Not bound to this card's lifetime: closing the card must not abort a write that may already
   * have reached Google Ads, so the pending flag and the outcome go to the write state. A failure that may have reached
   * Google (`googleBidStrategySaveUnconfirmed`) is reported as unconfirmed and the bidding is read again; only a definite
   * refusal says nothing changed.
   */
  protected save(): void {
    if (!this.canSave()) return;
    const change = this.change();
    const campaignId = this.campaignId();
    const dispatchedIn = this.writeState.contextGeneration;
    this.settle(campaignId, true, undefined);
    this.campaignService
      .updateGoogleBidStrategy(this.projectSlug(), this.campaignId(), {
        briefId: this.briefId(),
        ...change,
        strategy: change.strategy as GoogleBidStrategyName,
      })
      .subscribe({
        next: (state) => {
          if (dispatchedIn !== this.writeState.contextGeneration) return;
          this.settle(campaignId, false, { state: 'saved', message: '' });
          if (this.destroyed) return;
          this.readGeneration++;
          this.applyState(state);
          this.loadState.set('ready');
        },
        error: (error: unknown) => {
          if (dispatchedIn !== this.writeState.contextGeneration) return;
          const unconfirmed = !(error instanceof HttpErrorResponse) || googleBidStrategySaveUnconfirmed(error.status, error.error);
          this.settle(
            campaignId,
            false,
            unconfirmed
              ? { state: 'unconfirmed', message: GOOGLE_BID_STRATEGY_OUTCOME_UNCONFIRMED }
              : { state: 'failed', message: extractFieldOrEnvelopeMessage(error, 'The bid strategy was not changed. Try again.') }
          );
          if (unconfirmed && !this.destroyed) this.load();
        },
      });
  }

  /** Records a campaign's pending flag and last outcome on the shared write state. */
  private settle(campaignId: string, pending: boolean, outcome: GoogleBidStrategySaveOutcome | undefined): void {
    this.writeState.googleBidStrategyPending.update((all) => ({ ...all, [campaignId]: pending }));
    this.writeState.googleBidStrategyOutcome.update((all) => ({ ...all, [campaignId]: outcome }));
  }

  private applyState(state: CampaignServiceGoogleBidStrategy): void {
    this.current.set(state);
    this.form.controls.strategy.setValue(state.strategy ?? null);
  }
}
