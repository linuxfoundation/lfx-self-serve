// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, linkedSignal, Signal, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_PANEL_IDLE } from '@lfx-one/shared/constants';
import type { CampaignGoogleConversionsByActionPanelState } from '@lfx-one/shared/interfaces';
import { buildGoogleConversionsByActionTable } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { campaignGoogleConversionsByActionFailureState } from '@shared/utils/campaign-optimize-error.utils';
import { catchError, map, of, startWith, switchMap, tap } from 'rxjs';

/**
 * One Google Ads campaign's conversions per conversion action (#7570, lfx-v2-campaign-service#952), beside
 * the search terms table on the Optimize tab row: conversions, all conversions and value by action, plus the
 * campaign's view-through conversions, over the trailing 30 days.
 *
 * The LinkedIn conversions-by-rule panel's twin: read only when the operator asks, because every read reaches
 * Google; a pure read; and a deployment whose campaign-service does not serve the read yet answers
 * `unavailable`, a quiet note with no button, never an error.
 */
@Component({
  selector: 'lfx-campaign-google-conversions-by-action-panel',
  templateUrl: './campaign-google-conversions-by-action-panel.component.html',
})
export class CampaignGoogleConversionsByActionPanelComponent {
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

  protected readonly state: Signal<CampaignGoogleConversionsByActionPanelState> = this.initState();
  /** What the status region announces once a read lands, so a screen reader hears that it finished. */
  protected readonly readyAnnouncement: Signal<string> = computed(() => {
    const rows = this.state().table?.rows.length ?? 0;
    if (rows === 0) {
      return 'No conversion action reported conversions.';
    }
    return rows === 1 ? 'Conversions read for 1 action.' : `Conversions read for ${rows} actions.`;
  });
  protected readonly buttonLabel: Signal<string> = computed(() => (this.state().status === 'idle' ? 'Show conversions by action' : 'Refresh by action'));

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
  private keepFocusWhenWithdrawn(state: CampaignGoogleConversionsByActionPanelState): void {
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

  private initState(): Signal<CampaignGoogleConversionsByActionPanelState> {
    const request = computed(() => ({ projectSlug: this.projectSlug(), briefId: this.briefId(), campaignId: this.campaignId(), attempt: this.attempts() }));
    return toSignal(
      toObservable(request).pipe(
        // switchMap drops an answer the operator has moved past, so a slow read cannot paint over the current row.
        switchMap((target) => {
          if (target.attempt === 0) {
            return of(CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_PANEL_IDLE);
          }
          return this.campaignService.getCampaignConversionsByAction(target.projectSlug, target.briefId, target.campaignId).pipe(
            map((read): CampaignGoogleConversionsByActionPanelState => ({ status: 'ready', table: buildGoogleConversionsByActionTable(read), message: '' })),
            catchError((error: unknown) => of(campaignGoogleConversionsByActionFailureState(error))),
            tap((state) => this.keepFocusWhenWithdrawn(state)),
            startWith<CampaignGoogleConversionsByActionPanelState>({ status: 'loading', table: null, message: '' })
          );
        })
      ),
      { initialValue: CAMPAIGN_GOOGLE_CONVERSIONS_BY_ACTION_PANEL_IDLE }
    );
  }
}
