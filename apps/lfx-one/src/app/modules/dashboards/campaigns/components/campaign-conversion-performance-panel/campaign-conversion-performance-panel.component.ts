// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, linkedSignal, Signal, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CAMPAIGN_CONVERSION_PERFORMANCE_PANEL_IDLE } from '@lfx-one/shared/constants';
import type { CampaignConversionPerformancePanelState } from '@lfx-one/shared/interfaces';
import { buildConversionPerformanceTable } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { campaignConversionPerformanceFailureState } from '@shared/utils/campaign-optimize-error.utils';
import { catchError, map, of, startWith, switchMap, tap } from 'rxjs';

/**
 * One LinkedIn campaign's conversions per conversion rule (#7556, lfx-v2-campaign-service#938), below
 * the per-creative table under the Optimize tab row's live counters: conversions, post-click, post-view
 * and value by rule, over the trailing 30 days.
 *
 * The creative panel's twin: read only when the operator asks, because every read reaches LinkedIn; a
 * pure read; and a deployment whose campaign-service does not serve the read yet answers `unavailable`,
 * a quiet note with no button, never an error.
 */
@Component({
  selector: 'lfx-campaign-conversion-performance-panel',
  templateUrl: './campaign-conversion-performance-panel.component.html',
})
export class CampaignConversionPerformancePanelComponent {
  private readonly campaignService = inject(CampaignService);
  private readonly injector = inject(Injector);
  private readonly loadButton = viewChild<ElementRef<HTMLButtonElement>>('loadButton');
  private readonly unavailableNote = viewChild<ElementRef<HTMLElement>>('unavailableNote');

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input('');

  /** The route refuses an empty project or brief, so the button is withheld until both are known. */
  protected readonly canRead: Signal<boolean> = computed(() => this.projectSlug() !== '' && this.briefId() !== '');

  /** How many times the operator asked THIS campaign; reset when the row's campaign changes. */
  private readonly attempts = linkedSignal<string, number>({
    source: () => JSON.stringify([this.projectSlug(), this.briefId(), this.campaignId()]),
    computation: () => 0,
  });

  protected readonly state: Signal<CampaignConversionPerformancePanelState> = this.initState();
  /** What the status region announces once a read lands, so a screen reader hears that it finished. */
  protected readonly readyAnnouncement: Signal<string> = computed(() => {
    const rows = this.state().table?.rows.length ?? 0;
    if (rows === 0) {
      return 'No conversion rule reported conversions.';
    }
    return rows === 1 ? 'Conversions read for 1 rule.' : `Conversions read for ${rows} rules.`;
  });
  protected readonly buttonLabel: Signal<string> = computed(() => (this.state().status === 'idle' ? 'Show conversions by rule' : 'Refresh by rule'));

  /** Reads (or re-reads) the table. Ignored while a read is in flight, once unavailable, or when the row is not addressable. */
  public load(): void {
    const status = this.state().status;
    if (!this.canRead() || status === 'loading' || status === 'unavailable') {
      return;
    }
    this.attempts.update((n) => n + 1);
  }

  /**
   * An `unavailable` answer removes the button. If it still had keyboard focus, focus moves to the note
   * that replaces it, so a keyboard user keeps their place in the page.
   */
  private keepFocusWhenWithdrawn(state: CampaignConversionPerformancePanelState): void {
    const button = this.loadButton()?.nativeElement;
    if (state.status !== 'unavailable' || !button || button.ownerDocument.activeElement !== button) {
      return;
    }
    const doc = button.ownerDocument;
    // Only if removing the button dropped focus to the page: a user who moved on keeps their place.
    afterNextRender(
      () => {
        if (doc.activeElement === null || doc.activeElement === doc.body) {
          this.unavailableNote()?.nativeElement.focus();
        }
      },
      { injector: this.injector }
    );
  }

  private initState(): Signal<CampaignConversionPerformancePanelState> {
    const request = computed(() => ({ projectSlug: this.projectSlug(), briefId: this.briefId(), campaignId: this.campaignId(), attempt: this.attempts() }));
    return toSignal(
      toObservable(request).pipe(
        // switchMap drops an answer the operator has moved past, so a slow read cannot paint over the current row.
        switchMap((target) => {
          if (target.attempt === 0) {
            return of(CAMPAIGN_CONVERSION_PERFORMANCE_PANEL_IDLE);
          }
          return this.campaignService.getCampaignConversionPerformance(target.projectSlug, target.briefId, target.campaignId).pipe(
            map((read): CampaignConversionPerformancePanelState => ({ status: 'ready', table: buildConversionPerformanceTable(read), message: '' })),
            catchError((error: unknown) => of(campaignConversionPerformanceFailureState(error))),
            tap((state) => this.keepFocusWhenWithdrawn(state)),
            startWith<CampaignConversionPerformancePanelState>({ status: 'loading', table: null, message: '' })
          );
        })
      ),
      { initialValue: CAMPAIGN_CONVERSION_PERFORMANCE_PANEL_IDLE }
    );
  }
}
