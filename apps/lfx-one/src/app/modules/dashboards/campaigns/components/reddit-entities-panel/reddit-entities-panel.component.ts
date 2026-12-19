// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, Signal, signal, untracked } from '@angular/core';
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
  RedditEntityAction,
  RedditEntityChangeOutcome,
  RedditEntityDisplayRow,
  RedditEntityPanelRequest,
} from '@lfx-one/shared/interfaces';
import {
  redditEntityConfirmCopy,
  redditEntityFailureOutcome,
  redditEntitySuccessOutcome,
  toRedditEntityRows,
} from '@lfx-one/shared/utils/campaign-reddit-entity-status.utils';
import { CampaignService } from '@services/campaign.service';
import { isBffErrorEnvelope, readCampaignWriteErrorMessage } from '@shared/utils/campaign-write-error.utils';
import { extractErrorMessage } from '@shared/utils/http-error.utils';
import { catchError, EMPTY, map, of, switchMap, take } from 'rxjs';

/**
 * A Reddit campaign's recorded ad groups, with their ads nested, on the Optimize tab (#7524): each with Reddit's
 * status, a **Paused by LFX** marker where campaign-service holds it paused on purpose, and Pause or Resume behind a
 * confirmation step. An entity campaign-service could not read, or found elsewhere, is shown read-only with its reason.
 *
 * Owns its READ and its WRITE, unlike the Meta ad-set panel: the list read answers with the campaign row's ETag, which
 * is the levers' If-Match, so no other row state is needed. Every change, confirmed or not, is followed by a re-read
 * (a new ETag), and is never retried. The row's validator moves with it: `etagChanged` hands each new one to the parent
 * so its own writes on the row stay current, and `pendingChange` lets it hold them while a change is out. The rules
 * (which action an entity offers, the copy, how an answer reads) are in `campaign-reddit-entity-status.utils`.
 */
@Component({
  selector: 'lfx-reddit-entities-panel',
  imports: [ButtonComponent, DatePipe, TagComponent],
  templateUrl: './reddit-entities-panel.component.html',
})
export class RedditEntitiesPanelComponent {
  private readonly campaignService = inject(CampaignService);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  /** Why nothing can be changed right now (another write on the row, a stale row), or `''`. */
  public readonly blockedReason = input('');
  /**
   * The row's freshest validator. Another write on the row (a pause, budget or bid change) moves it, and the list's own
   * ETag is then dead: a change sent with it is a certain 412. So when it moves while nothing is in flight, the list is
   * read again for a current one.
   */
  public readonly rowEtag = input('');

  public readonly closePanel = output<void>();
  /** The campaign row's new validator, after a change or the re-read that follows it. */
  public readonly etagChanged = output<string>();
  /** Whether a change is in flight, so the row holds its other writes. */
  public readonly pendingChange = output<boolean>();

  protected readonly heldLabel = REDDIT_ENTITY_HELD_LABEL;
  protected readonly heldTooltip = REDDIT_ENTITY_HELD_TOOLTIP;

  protected readonly state = signal<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  protected readonly data = signal<CampaignServiceRedditEntities | null>(null);
  protected readonly errorMessage = signal('');
  protected readonly confirming = signal<RedditEntityPanelRequest | null>(null);
  protected readonly pending = signal<RedditEntityPanelRequest | null>(null);
  protected readonly outcome = signal<(RedditEntityChangeOutcome & { tone: string }) | null>(null);
  protected readonly rows: Signal<RedditEntityDisplayRow[]> = computed(() => toRedditEntityRows(this.data()));
  /** Whether no action may be pressed right now. */
  protected readonly locked: Signal<boolean> = computed(() => this.pending() !== null || this.blockedReason() !== '' || this.state() === 'loading');

  private readonly reload = signal(0);
  /** Set by a change so the re-read that follows it hands its validator to the parent. */
  private adoptNextReadEtag = false;

  public constructor() {
    this.initLoad();
    this.initRowEtagFollow();
  }

  /** The first click on an action: asks for confirmation; nothing is sent yet. */
  protected ask(row: RedditEntityDisplayRow, action: RedditEntityAction): void {
    if (this.locked()) {
      return;
    }
    const clearRecord = action.status === 'ACTIVE' && row.entity.configured_status === 'ACTIVE';
    const copy = redditEntityConfirmCopy(row.entity.kind, row.name, action.status, clearRecord);
    this.confirming.set({ id: row.entity.id, kind: row.entity.kind, name: row.name, status: action.status, clearRecord, ...copy });
  }

  protected cancelConfirm(): void {
    this.confirming.set(null);
  }

  /** Sends the confirmed change with the list's ETag as If-Match, then re-reads whatever the answer. */
  protected confirm(): void {
    const request = this.confirming();
    if (request === null || this.locked()) {
      return;
    }
    this.confirming.set(null);
    const etag = this.data()?.etag ?? '';
    if (etag === '') {
      this.settle({ state: 'conflict', message: REDDIT_ENTITY_MESSAGES.stale });
      return;
    }
    this.pending.set(request);
    this.pendingChange.emit(true);
    this.outcome.set(null);
    // `take(1)`, not `takeUntilDestroyed`: closing the panel must not abort a write on a live campaign.
    this.campaignService
      .updateRedditEntityStatus(this.projectSlug(), this.campaignId(), request.kind, request.id, { briefId: this.briefId(), status: request.status, etag })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          const outcome = redditEntitySuccessOutcome(request, result);
          if (outcome.state !== 'unconfirmed' && typeof result?.etag === 'string' && result.etag !== '') {
            this.etagChanged.emit(result.etag);
          }
          this.settle(outcome);
        },
        error: (err: unknown) => {
          const body: unknown = err instanceof HttpErrorResponse ? err.error : undefined;
          const enveloped = isBffErrorEnvelope(body);
          this.settle(
            redditEntityFailureOutcome({
              status: err instanceof HttpErrorResponse ? err.status : 0,
              code: enveloped ? (body as { code: string }).code : null,
              message: readCampaignWriteErrorMessage(body) ?? null,
              enveloped,
            })
          );
        },
      });
  }

  protected retry(): void {
    this.reload.update((n) => n + 1);
  }

  protected close(): void {
    if (this.pending() === null) {
      this.closePanel.emit();
    }
  }

  private settle(outcome: RedditEntityChangeOutcome): void {
    let tone = 'text-amber-700';
    if (outcome.state === 'applied' || outcome.state === 'already') {
      tone = 'text-emerald-700';
    } else if (outcome.state === 'failed') {
      tone = 'text-red-600';
    }
    this.outcome.set({ ...outcome, tone });
    if (this.pending() !== null) {
      this.pending.set(null);
      this.pendingChange.emit(false);
    }
    this.adoptNextReadEtag = true;
    this.reload.update((n) => n + 1);
  }

  /** Re-reads when the row's validator moves away from the list's, unless a change or a read is already out. */
  private initRowEtagFollow(): void {
    effect(() => {
      const rowEtag = this.rowEtag();
      untracked(() => {
        const listEtag = this.data()?.etag;
        if (rowEtag === '' || listEtag === undefined || rowEtag === listEtag || this.pending() !== null || this.state() === 'loading') {
          return;
        }
        this.reload.update((n) => n + 1);
      });
    });
  }

  /** One read per (campaign, reload). `switchMap`, so a superseded read never lands over a newer one. */
  private initLoad(): void {
    toObservable(computed(() => ({ projectSlug: this.projectSlug(), briefId: this.briefId(), campaignId: this.campaignId(), reload: this.reload() })))
      .pipe(
        switchMap(({ projectSlug, briefId, campaignId }) => {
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
        if (this.adoptNextReadEtag && typeof data.etag === 'string' && data.etag !== '') {
          this.etagChanged.emit(data.etag);
        }
        this.adoptNextReadEtag = false;
      });
  }
}
