// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, DecimalPipe, PercentPipe } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, input, linkedSignal, output, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  CAMPAIGN_METRICS_WINDOW_LABELS,
  LIVE_REGION_MOUNT_DELAY_MS,
  META_AD_ADD_PENDING_NOTE,
  META_AD_UNLISTED_NOTE,
  META_ADS_READ_FAILED_MESSAGE,
  META_ADS_TRUNCATED_NOTE,
  NO_META_AD_ADD_ACCESS,
} from '@lfx-one/shared/constants';
import type {
  CampaignServiceMetaAds,
  MetaAdAddAccess,
  MetaAdAddContent,
  MetaAdListRow,
  MetaAdRankingTone,
  MetaAdSetCampaignEligibility,
  MetaAdSetPendingChange,
  MetaAdSetToggleOutcome,
  MetaAdToggleChange,
} from '@lfx-one/shared/interfaces';
import { metaAdSetCampaignEligibility } from '@lfx-one/shared/utils';
import { toMetaAdListRow } from '@lfx-one/shared/utils/campaign-meta-ad-review.utils';
import { TagComponent } from '@components/tag/tag.component';
import { ButtonComponent } from '@components/button/button.component';
import { CampaignService } from '@services/campaign.service';
import { extractErrorMessage } from '@shared/utils/http-error.utils';
import { catchError, EMPTY, map, of, switchMap } from 'rxjs';

import { MetaAdAddFormComponent } from '../meta-ad-add-form/meta-ad-add-form.component';
import { MetaAdPreviewComponent } from '../meta-ad-preview/meta-ad-preview.component';

/**
 * The ads under ONE Meta ad set, inside the Optimize tab's ad-set panel: each ad's name, status,
 * creative and delivery, with a Pause/Resume per ad (`toMetaAdDisplayRow` decides which).
 *
 * It only ASKS for a change (`toggleAd`, or `addAd` for a new ad, #7961); the panel forwards it to the Optimize tab, which sends it
 * with the campaign row's validator, exactly as for an ad set, and bumps `reloadToken` afterwards.
 *
 * The panel mounts it only when its ad set is expanded, so the read (`GET
 * /api/campaigns/:id/meta-ad-sets/:adSetId/ads`) is lazy: one per expansion, then one per bump of
 * `reloadToken` (the panel's, after an ad-set change) or in-section Retry.
 */
@Component({
  selector: 'lfx-meta-ad-set-ads',
  imports: [ButtonComponent, DatePipe, DecimalPipe, MetaAdAddFormComponent, MetaAdPreviewComponent, PercentPipe, TagComponent],
  templateUrl: './meta-ad-set-ads.component.html',
  styleUrl: './meta-ad-set-ads.component.scss',
})
export class MetaAdSetAdsComponent {
  private readonly campaignService = inject(CampaignService);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly addForm = viewChild(MetaAdAddFormComponent, { read: ElementRef<HTMLElement> });

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly adSetId = input.required<string>();
  public readonly adSetName = input.required<string>();
  /** Bumped by the panel to re-read, as it re-reads the ad sets. */
  public readonly reloadToken = input(0);
  /** Whether this ad set is the one this service created: only its ads can be resumed here. */
  public readonly adSetRecorded = input(false);
  /** Which directions the campaign's state allows. Defaults to refusing both (fails closed). */
  public readonly eligibility = input<MetaAdSetCampaignEligibility>(metaAdSetCampaignEligibility(undefined));
  /** The change in flight on this campaign, if any, so only the running button shows a spinner. */
  public readonly pending = input<MetaAdSetPendingChange | null>(null);
  /** Whether no action may be pressed right now (the panel's lock). */
  public readonly locked = input(true);

  /** Whether **Add ad** is offered here, and whether it may carry a video. */
  public readonly adAdd = input<MetaAdAddAccess>(NO_META_AD_ADD_ACCESS);
  /** How the campaign's last ad-set or ad change ended: an add that took, or may have, closes the form. */
  public readonly outcome = input<MetaAdSetToggleOutcome | null>(null);

  /** The campaign's last refused ad: Add ad starts from it when it was for this ad set. */
  public readonly refusedAd = input<MetaAdAddContent | null>(null);

  public readonly toggleAd = output<MetaAdToggleChange>();
  public readonly addAd = output<MetaAdAddContent>();

  protected readonly truncatedNote = META_ADS_TRUNCATED_NOTE;
  protected readonly unlistedNote = META_AD_UNLISTED_NOTE;
  protected readonly addingNote = META_AD_ADD_PENDING_NOTE;

  protected readonly state = signal<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  protected readonly data = signal<CampaignServiceMetaAds | null>(null);
  protected readonly errorMessage = signal('');
  /** Bumped by the in-section Retry; combined with the panel's reloadToken. */
  protected readonly retryToken = signal(0);
  /** Persistent and empty until after first render, so its text is announced (see the ad-set panel's region). */
  private readonly liveRegionMounted = signal(false);

  /** The colour of a Meta ranking (#919) by its tone; the class names live here so Tailwind keeps them. */
  protected readonly rankingToneClass: Record<MetaAdRankingTone, string> = {
    above: 'text-green-700',
    average: 'text-gray-700',
    below: 'text-amber-700',
    none: 'text-gray-500',
  };

  protected readonly rows: Signal<MetaAdListRow[]> = this.initRows();
  /** The reporting window the counters cover, as the read names it ("Last 30 days"), or `''` before a read. */
  protected readonly windowLabel: Signal<string> = this.initWindowLabel();
  /**
   * The panel's lock, plus this section's own read: while the ads are re-read (or the read failed) the
   * rows on screen may predate the last change, so no action is offered on them.
   */
  protected readonly actionsLocked: Signal<boolean> = computed(() => this.locked() || this.state() !== 'loaded');
  /** Only the ad set this service created takes new ads here. */
  protected readonly addOffered: Signal<boolean> = computed(() => this.adAdd().enabled && this.adSetRecorded());
  /** Also refused while the campaign's state refuses a resume: campaign-service adds under the same states. */
  protected readonly addLocked: Signal<boolean> = computed(() => this.actionsLocked() || !this.eligibility().resume);
  protected readonly adding: Signal<boolean> = computed(() => this.pending()?.kind === 'add' && this.pending()?.adSetId === this.adSetId());
  /** Closed by an add that took or may have, so it is not sent twice; a refused one keeps the text. */
  protected readonly addFormOpen = linkedSignal<MetaAdSetToggleOutcome | null, boolean>({
    source: this.outcome,
    computation: (outcome, previous) => {
      const mayExist = outcome?.added === true && outcome.adSetId === this.adSetId() && (outcome.state === 'applied' || outcome.state === 'unconfirmed');
      return previous?.value === true && !mayExist;
    },
  });
  protected readonly formStart: Signal<MetaAdAddContent | null> = computed(() => (this.refusedAd()?.adSetId === this.adSetId() ? this.refusedAd() : null));
  protected readonly loadingAnnouncement: Signal<string> = computed(() => (this.liveRegionMounted() && this.state() === 'loading' ? 'Loading ads' : ''));

  public constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const handle = setTimeout(() => this.liveRegionMounted.set(true), LIVE_REGION_MOUNT_DELAY_MS);
      destroyRef.onDestroy(() => clearTimeout(handle));
    });
    this.initLoad();
    this.initAddFormFocus();
  }

  protected toggle(row: MetaAdListRow): void {
    if (!this.actionsLocked() && row.action !== null && row.actionBlockedReason === '') {
      this.toggleAd.emit({ ad: { id: row.id, name: row.name }, status: row.action, kind: 'toggle' });
    }
  }

  protected recordAction(row: MetaAdListRow): void {
    if (!this.actionsLocked() && row.recordAction !== null && row.recordActionBlockedReason === '') {
      this.toggleAd.emit({ ad: { id: row.id, name: row.name }, status: row.recordAction, kind: 'record' });
    }
  }

  protected submitAdd(ad: MetaAdAddContent): void {
    if (!this.addLocked()) {
      this.addAd.emit(ad);
    }
  }

  protected retry(): void {
    this.retryToken.update((n) => n + 1);
  }

  /** One read per (ad set, reload). `switchMap`, so a superseded read never lands over a newer one. */
  private initLoad(): void {
    toObservable(
      computed(() => ({
        projectSlug: this.projectSlug(),
        briefId: this.briefId(),
        campaignId: this.campaignId(),
        adSetId: this.adSetId(),
        reload: this.reloadToken(),
        retry: this.retryToken(),
      }))
    )
      .pipe(
        switchMap(({ projectSlug, briefId, campaignId, adSetId }) => {
          this.errorMessage.set('');
          if (projectSlug === '' || briefId === '' || campaignId === '' || adSetId === '') {
            this.data.set(null);
            this.state.set('idle');
            return EMPTY;
          }
          // The previous list stays on screen while it is re-read, as the ad-set list does.
          this.state.set('loading');
          return this.campaignService.listMetaAds(projectSlug, briefId, campaignId, adSetId).pipe(
            map((data) => ({ data, error: '' })),
            catchError((err: unknown) => of({ data: null, error: extractErrorMessage(err, META_ADS_READ_FAILED_MESSAGE) }))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe(({ data, error }) => {
        this.data.set(data);
        this.errorMessage.set(error);
        this.state.set(data !== null ? 'loaded' : 'error');
      });
  }

  /**
   * Focus inside a closing form would fall to the page, so it moves to the section's heading. Not to **Add ad**, which is
   * disabled while the ads are re-read. Runs before the template drops the form.
   */
  private initAddFormFocus(): void {
    toObservable(this.addFormOpen)
      .pipe(takeUntilDestroyed())
      .subscribe((open) => {
        const form = this.addForm()?.nativeElement;
        if (!open && form?.contains(form.ownerDocument.activeElement)) {
          this.heading()?.nativeElement.focus();
        }
      });
  }

  /** An unknown window is shown verbatim rather than hidden: the counters still cover it. */
  private initWindowLabel(): Signal<string> {
    return computed(() => {
      const window: unknown = this.data()?.window;
      if (typeof window !== 'string' || window === '') {
        return '';
      }
      return Object.hasOwn(CAMPAIGN_METRICS_WINDOW_LABELS, window)
        ? CAMPAIGN_METRICS_WINDOW_LABELS[window as keyof typeof CAMPAIGN_METRICS_WINDOW_LABELS]
        : window;
    });
  }

  private initRows(): Signal<MetaAdListRow[]> {
    return computed(() => {
      const ads = this.data()?.ads;
      const recorded = this.adSetRecorded();
      const eligibility = this.eligibility();
      return Array.isArray(ads) ? ads.map((ad) => toMetaAdListRow(ad, recorded, eligibility)) : [];
    });
  }
}
