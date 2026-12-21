// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, output, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { TagComponent } from '@components/tag/tag.component';
import {
  REDDIT_ENTITY_HELD_LABEL,
  REDDIT_ENTITY_HELD_TOOLTIP,
  REDDIT_ENTITY_MESSAGES,
} from '@lfx-one/shared/constants/campaign-reddit-entity-status.constants';
import type {
  CampaignServiceRedditEntities,
  RedditAdCreativeChange,
  RedditEntityAction,
  RedditEntityCampaignEligibility,
  RedditEntityDisplayRow,
  RedditEntityPanelRequest,
  RedditEntityRowOutcome,
} from '@lfx-one/shared/interfaces';
import { redditAdCreativeBlockedReason, redditAdCreativeOffered, redditAdCreativePanelRequest } from '@lfx-one/shared/utils';
import { redditEntityPanelRequest, redditEntityRequestStillCurrent, toRedditEntityRows } from '@lfx-one/shared/utils/campaign-reddit-entity-status.utils';
import { CampaignService } from '@services/campaign.service';
import { extractErrorMessage } from '@shared/utils/http-error.utils';
import { catchError, EMPTY, map, of, switchMap } from 'rxjs';

import { RedditAdCreativeFormComponent } from '../reddit-ad-creative-form/reddit-ad-creative-form.component';

/**
 * A Reddit campaign's recorded ad groups, with their ads nested, on the Optimize tab (#7524): each with Reddit's
 * status, a **Paused by LFX** marker where campaign-service holds it paused on purpose, and Pause or Resume behind a
 * confirmation step. An entity campaign-service could not read, or found elsewhere, is shown read-only with its reason.
 *
 * Owns its READ and the confirmation step only, like the Meta ad-set panel. A confirmed change is emitted
 * (`changeRequested`) and the Optimize tab sends it through the row's guarded write path: the row's validator, its
 * one-write-at-a-time rule, its holds after an unknown outcome. The tab keeps the change in flight (`pending`) and how
 * it ended (`outcome`), so both outlive this panel, and bumps `reloadToken` after every write on the row (this panel's
 * or any other) so the list is read again and an open confirmation is dropped. The list's own ETag is never used for a write or handed to the row. The rules (which action an entity offers
 * in the campaign's state, the copy) are in `campaign-reddit-entity-status.utils`.
 *
 * Where `creativeEnabled` (#7566), an ad read from Reddit also offers **Change creative**: an inline
 * `lfx-reddit-ad-creative-form` whose change goes through the same confirmation step and is emitted the same way, as a
 * request carrying `creative` (`campaign-reddit-ad-creative.utils`).
 */
@Component({
  selector: 'lfx-reddit-entities-panel',
  imports: [ButtonComponent, DatePipe, RedditAdCreativeFormComponent, TagComponent],
  templateUrl: './reddit-entities-panel.component.html',
})
export class RedditEntitiesPanelComponent {
  private readonly campaignService = inject(CampaignService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  /** Why nothing can be changed right now (another write on the row, a stale or held validator), or `''`. */
  public readonly blockedReason = input('');
  /** Which directions campaign-service accepts in the campaign's state; a refused one is disabled with its reason. */
  public readonly eligibility = input<RedditEntityCampaignEligibility>({ pause: true, resume: true, reason: '' });
  /** The change the tab has in flight for this campaign, or `null`. */
  public readonly pending = input<RedditEntityPanelRequest | null>(null);
  /** How the campaign's last change ended, kept by the tab. */
  public readonly outcome = input<RedditEntityRowOutcome | null>(null);
  /** Bumped by the tab after every write on the row (this panel's, a campaign toggle, a budget...): the list is read again. */
  public readonly reloadToken = input(0);
  /** Whether ads offer **Change creative** (`CampaignListResult.redditAdCreativeUpdateEnabled`, #7566). */
  public readonly creativeEnabled = input(false);
  /** Whether that form may send an image stored for the brief (`CampaignListResult.redditAssetUploadEnabled`). */
  public readonly creativeAssetsEnabled = input(false);

  public readonly closePanel = output<void>();
  /** A confirmed change, for the tab to send. */
  public readonly changeRequested = output<RedditEntityPanelRequest>();

  protected readonly heldLabel = REDDIT_ENTITY_HELD_LABEL;
  protected readonly heldTooltip = REDDIT_ENTITY_HELD_TOOLTIP;

  protected readonly state = signal<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  protected readonly data = signal<CampaignServiceRedditEntities | null>(null);
  protected readonly errorMessage = signal('');
  protected readonly confirming = signal<RedditEntityPanelRequest | null>(null);
  protected readonly rows: Signal<RedditEntityDisplayRow[]> = computed(() => toRedditEntityRows(this.data(), this.eligibility()));
  /** The ad whose creative form is open, or `null`. */
  protected readonly editingCreative = signal<string | null>(null);
  /** The ad whose creative change is being confirmed, or `null`: its form is hidden behind the confirmation. */
  protected readonly confirmingCreativeId: Signal<string | null> = computed(() => {
    const request = this.confirming();
    return request !== null && request.creative !== undefined ? request.id : null;
  });
  /** The ads that offer **Change creative**, by id. */
  protected readonly creativeAdIds: Signal<ReadonlySet<string>> = computed(
    () =>
      new Set(
        this.rows()
          .filter((row) => redditAdCreativeOffered(this.creativeEnabled(), row.entity))
          .map((row) => row.entity.id)
      )
  );
  /** Why the campaign's state refuses a creative change, or `''`. */
  protected readonly creativeBlockedReason: Signal<string> = computed(() => redditAdCreativeBlockedReason(this.eligibility()));
  /** Whether no action may be pressed right now. */
  protected readonly locked: Signal<boolean> = computed(() => this.pending() !== null || this.blockedReason() !== '' || this.state() === 'loading');

  private readonly retries = signal(0);

  public constructor() {
    this.initLoad();
  }

  /** The first click on an action: asks for confirmation; nothing is sent yet. */
  protected ask(row: RedditEntityDisplayRow, action: RedditEntityAction): void {
    if (this.locked() || action.blockedReason !== '') {
      return;
    }
    this.confirming.set(redditEntityPanelRequest(row, action));
  }

  /** Opens one ad's creative form (closing any open confirmation). */
  protected openCreative(row: RedditEntityDisplayRow): void {
    if (this.locked() || this.creativeBlockedReason() !== '' || !this.creativeAdIds().has(row.entity.id)) {
      return;
    }
    this.confirming.set(null);
    this.editingCreative.set(row.entity.id);
  }

  protected closeCreative(): void {
    this.editingCreative.set(null);
  }

  /**
   * The form's valid change: asks for confirmation, like a status change; nothing is sent yet. The form stays mounted
   * but hidden while it is confirmed, so Cancel (or a re-read that drops the confirmation) shows it again with what was
   * typed. A re-read since the form opened may have withdrawn the action (the ad archived, the campaign's state
   * changed): then the form closes unsent.
   */
  protected askCreative(row: RedditEntityDisplayRow, change: RedditAdCreativeChange): void {
    if (this.locked()) {
      return;
    }
    if (this.creativeBlockedReason() !== '' || !this.creativeAdIds().has(row.entity.id)) {
      this.editingCreative.set(null);
      return;
    }
    this.confirming.set(redditAdCreativePanelRequest(row, change));
    // The focused Review change is now hidden: move focus to the confirmation, which reads its question.
    this.focusAfterRender(`[data-testid="reddit-entity-confirm-${row.entity.id}"] [data-testid="reddit-entity-confirm-yes"] button`);
  }

  protected cancelConfirm(): void {
    const creativeId = this.confirmingCreativeId();
    this.confirming.set(null);
    if (creativeId !== null && this.editingCreative() === creativeId) {
      // Back to the form it came from, where focus was.
      this.focusAfterRender(`[data-testid="reddit-entity-creative-form-${creativeId}"] [data-testid="reddit-ad-creative-submit"] button`);
    }
  }

  /**
   * Hands the confirmed change to the tab, which sends it, but only while the latest read still shows the entity in the
   * status the confirmation was built on. Otherwise nothing is sent and the list is read again.
   */
  protected confirm(): void {
    const request = this.confirming();
    if (request === null || this.locked()) {
      return;
    }
    this.confirming.set(null);
    if (!redditEntityRequestStillCurrent(request, this.data())) {
      this.retry();
      return;
    }
    if (request.creative !== undefined) {
      this.editingCreative.set(null);
    }
    this.changeRequested.emit(request);
  }

  protected retry(): void {
    this.retries.update((n) => n + 1);
  }

  protected close(): void {
    if (this.pending() === null) {
      this.closePanel.emit();
    }
  }

  /**
   * One read per (campaign, reload token, retry). `switchMap`, so a superseded read never lands over a newer one. Every
   * read clears an open confirmation: it was asked against the old list, and the entity may have changed since (a
   * "Clear LFX pause" confirmed against a list where Reddit now reports it PAUSED would be a real resume).
   */
  private initLoad(): void {
    toObservable(
      computed(() => ({
        projectSlug: this.projectSlug(),
        briefId: this.briefId(),
        campaignId: this.campaignId(),
        reloadToken: this.reloadToken(),
        retries: this.retries(),
      }))
    )
      .pipe(
        switchMap(({ projectSlug, briefId, campaignId }) => {
          this.confirming.set(null);
          if (projectSlug === '' || briefId === '' || campaignId === '') {
            this.state.set('idle');
            return EMPTY;
          }
          // The previous list stays on screen while it is re-read.
          this.state.set('loading');
          return this.campaignService.listRedditEntities(projectSlug, briefId, campaignId).pipe(
            map((data) => ({ data, error: '' })),
            catchError((err: unknown) => of({ data: null, error: extractErrorMessage(err, REDDIT_ENTITY_MESSAGES.readFailed) }))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe(({ data, error }) => {
        this.errorMessage.set(error);
        if (data === null) {
          this.state.set('error');
          return;
        }
        this.data.set(data);
        this.state.set('loaded');
        // A creative form for an ad the new read no longer offers it on (archived, deleted, unread) is closed.
        const editing = this.editingCreative();
        if (editing !== null && !this.creativeAdIds().has(editing)) {
          this.editingCreative.set(null);
        }
      });
  }

  /** Focuses the button `selector` finds in this panel once the next render has shown it. */
  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}
