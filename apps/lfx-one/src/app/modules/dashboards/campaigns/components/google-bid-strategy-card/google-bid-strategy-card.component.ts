// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { GOOGLE_BID_STRATEGY_LABELS } from '@lfx-one/shared/constants/campaign-google-bid-strategy.constants';
import type { CampaignServiceGoogleBidStrategy, GoogleBidStrategyName } from '@lfx-one/shared/interfaces';
import {
  describeGoogleBidStrategy,
  googleBidStrategyChangeError,
  googleBidStrategyTarget,
  googleBidStrategyTargetText,
  isGoogleBidStrategyName,
  parseGoogleBidStrategyTarget,
} from '@lfx-one/shared/utils/campaign-google-bid-strategy.utils';
import { CampaignService } from '@services/campaign.service';
import { extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';
import { startWith } from 'rxjs';

/**
 * The **Bid strategy** card on a Google Ads row of the Optimize tab (G27, #7572), behind
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_GOOGLE_BID_STRATEGY_UPDATE`. It reads the campaign's current strategy and target, then
 * offers the strategies campaign-service allows on the campaign's channel with the target that strategy carries. The
 * rules are `campaign-google-bid-strategy.utils.ts`'s; campaign-service (cs#957) is the authority.
 */
@Component({
  selector: 'lfx-google-bid-strategy-card',
  imports: [ButtonComponent, InputTextComponent, SelectComponent],
  templateUrl: './google-bid-strategy-card.component.html',
})
export class GoogleBidStrategyCardComponent implements OnInit {
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);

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
  protected readonly saving = signal(false);
  protected readonly saveError = signal('');
  protected readonly saved = signal(false);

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
  }

  public ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loadState.set('loading');
    this.campaignService
      .getGoogleBidStrategy(this.projectSlug(), this.briefId(), this.campaignId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (state) => {
          this.applyState(state);
          this.loadState.set('ready');
        },
        error: (error: unknown) => {
          this.loadError.set(extractFieldOrEnvelopeMessage(error, 'The bid strategy could not be read from Google Ads. Try again.'));
          this.loadState.set('error');
        },
      });
  }

  /**
   * Sends the change once. Not bound to this card's lifetime: closing the card must not abort a write that may already
   * have reached Google Ads.
   */
  protected save(): void {
    if (!this.canSave()) return;
    const change = this.change();
    this.saving.set(true);
    this.saveError.set('');
    this.saved.set(false);
    this.campaignService
      .updateGoogleBidStrategy(this.projectSlug(), this.campaignId(), {
        briefId: this.briefId(),
        ...change,
        strategy: change.strategy as GoogleBidStrategyName,
      })
      .subscribe({
        next: (state) => {
          this.applyState(state);
          this.saving.set(false);
          this.saved.set(true);
        },
        error: (error: unknown) => {
          this.saveError.set(extractFieldOrEnvelopeMessage(error, 'The bid strategy was not changed. Try again.'));
          this.saving.set(false);
        },
      });
  }

  private applyState(state: CampaignServiceGoogleBidStrategy): void {
    this.current.set(state);
    this.form.controls.strategy.setValue(state.strategy ?? null);
  }
}
