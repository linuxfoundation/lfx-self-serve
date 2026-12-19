// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import {
  REDDIT_TARGETING_UPDATE_CONFIRM_WARNING,
  REDDIT_TARGETING_UPDATE_LOCATIONS_NOTE,
  REDDIT_TARGETING_UPDATE_NOTE,
} from '@lfx-one/shared/constants/campaign-reddit-targeting-update.constants';
import type {
  RedditTargetingListsDraft,
  RedditTargetingReadState,
  RedditTargetingUpdateDraft,
  RedditTargetingUpdateOutcome,
  RedditTargetingUpdateStart,
} from '@lfx-one/shared/interfaces';
import {
  redditTargetingUpdateBody,
  redditTargetingUpdateChangedLabels,
  redditTargetingUpdateDraftRefusal,
  redditTargetingUpdateStartFromRead,
} from '@lfx-one/shared/utils/campaign-reddit-targeting-update.utils';
import { CampaignService } from '@services/campaign.service';
import { redditTargetingReadFailure, redditTargetingUpdateFailureOutcome } from '@shared/utils/campaign-reddit-targeting-update-error.utils';
import { MessageService } from 'primeng/api';
import { Subscription, take } from 'rxjs';

import { RedditGeoTargetsComponent } from '../reddit-geo-targets/reddit-geo-targets.component';
import { RedditTargetingListsComponent } from '../reddit-targeting-lists/reddit-targeting-lists.component';

/**
 * The Optimize tab's Reddit targeting change for one campaign row (#7525), behind
 * `LFX_CUTOVER_CAMPAIGN_SERVICE_REDDIT_TARGETING_UPDATE`. It opens on the campaign's LIVE targeting, read from
 * campaign-service on each opening (#912), and edits it with the Implement tab's Reddit pickers: communities and interests
 * (`lfx-reddit-targeting-lists`, with Reddit's interest search where the deployment has it) and countries
 * (`lfx-reddit-geo-targets`). A member campaign-service says cannot be changed is shown read-only with its reason, and a
 * location list the ad groups disagree on carries a warning.
 *
 * Save asks for confirmation, then sends only the members changed (`redditTargetingUpdateBody`) with the read's ETag as
 * If-Match, and reads the targeting again once it lands. campaign-service's 409 on the read is a not-editable state, not
 * a failure. The rules are `campaign-reddit-targeting-update.utils.ts`'s.
 */
@Component({
  selector: 'lfx-reddit-targeting-update-form',
  imports: [ButtonComponent, RedditGeoTargetsComponent, RedditTargetingListsComponent],
  templateUrl: './reddit-targeting-update-form.component.html',
})
export class RedditTargetingUpdateFormComponent implements OnInit {
  private readonly campaignService = inject(CampaignService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  /** Whether interests are picked from Reddit's search (`redditTargetingLookupEnabled`, D24) instead of typed. */
  public readonly lookupEnabled = input(false);

  /** A change landed: the row's new ETag, for the parent's next write on the row. */
  public readonly saved = output<string | undefined>();
  /** A change was sent (`true`) or settled (`false`): the parent keeps the panel open and the row's other writes held meanwhile. */
  public readonly pendingChange = output<boolean>();
  public readonly cancelEdit = output<void>();

  protected readonly note = REDDIT_TARGETING_UPDATE_NOTE;
  protected readonly confirmWarning = REDDIT_TARGETING_UPDATE_CONFIRM_WARNING;
  protected readonly locationsNote = REDDIT_TARGETING_UPDATE_LOCATIONS_NOTE;

  protected readonly read = signal<RedditTargetingReadState>({ status: 'loading', start: null, message: '' });
  protected readonly lists = signal<RedditTargetingListsDraft>({ subreddits: [], interests: [] });
  protected readonly interestNames = signal<Record<string, string>>({});
  protected readonly geolocations = signal<string[]>([]);
  protected readonly excludedGeolocations = signal<string[]>([]);
  /** Whether the confirm step is showing. */
  protected readonly confirming = signal(false);
  protected readonly pending = signal(false);
  /** Whether Save was pressed, so the refusal is shown only once the operator tried. */
  protected readonly attempted = signal(false);
  protected readonly outcome = signal<RedditTargetingUpdateOutcome | null>(null);

  protected readonly draft = computed<RedditTargetingUpdateDraft>(() => ({
    communities: this.lists().subreddits,
    interests: this.lists().interests,
    geolocations: this.geolocations(),
    excludedGeolocations: this.excludedGeolocations(),
  }));
  protected readonly refusal = computed(() => {
    const start = this.read().start;
    return start === null ? null : redditTargetingUpdateDraftRefusal(start, this.draft());
  });
  /** The communities and interests campaign-service will not take, with why: shown read-only by the lists. */
  protected readonly lockedLists = computed<Partial<Record<'subreddits' | 'interests', string>>>(() => {
    const members = this.read().start?.members;
    if (!members) return {};
    return {
      ...(members.communities.editable ? {} : { subreddits: members.communities.reason }),
      ...(members.interests.editable ? {} : { interests: members.interests.reason }),
    };
  });
  /** The members the confirm step names. */
  protected readonly changedLabels = computed(() => {
    const start = this.read().start;
    return start === null ? [] : redditTargetingUpdateChangedLabels(redditTargetingUpdateBody(start, this.draft()));
  });

  /** The read in flight, cancelled by a newer one so an older answer can never replace it. */
  private readSubscription: Subscription | null = null;
  /** Set once the panel is gone: a write that settles after it emits nothing and reads nothing. */
  private destroyed = false;

  public constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
  }

  public ngOnInit(): void {
    // Inputs are not readable in a field initializer; the panel is created fresh on each opening, so each opening reads.
    this.loadLiveTargeting();
  }

  /** Reads the live targeting and opens the editor on it; a failure leaves no editor, only the reason (and a retry). */
  protected loadLiveTargeting(): void {
    this.readSubscription?.unsubscribe();
    this.confirming.set(false);
    this.attempted.set(false);
    this.outcome.set(null);
    this.read.set({ status: 'loading', start: null, message: '' });
    this.readSubscription = this.campaignService
      .getRedditCampaignTargeting(this.projectSlug(), this.briefId(), this.campaignId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (raw) => {
          const start = redditTargetingUpdateStartFromRead(raw);
          if (start === null) {
            this.read.set(redditTargetingReadFailure(null));
            return;
          }
          this.open(start);
        },
        error: (err: unknown) => {
          console.error('Reddit targeting read failed:', err instanceof HttpErrorResponse ? err.status : err);
          this.read.set(redditTargetingReadFailure(err));
        },
      });
  }

  /** Save: checks the change, then shows the confirm step. */
  protected review(): void {
    if (this.pending() || this.read().start === null) return;
    this.attempted.set(true);
    if (this.refusal() !== null) return;
    this.confirming.set(true);
  }

  /** The confirm step's Change targeting: sends the changed members with the read's ETag, once. */
  protected confirm(): void {
    const start = this.read().start;
    if (this.pending() || start === null || this.refusal() !== null) return;
    const redditTargeting = redditTargetingUpdateBody(start, this.draft());
    const campaignName = this.campaignName();
    this.pending.set(true);
    this.pendingChange.emit(true);
    this.outcome.set(null);
    // `take(1)`, not `takeUntilDestroyed`: closing the panel or switching tabs must not abort a write against live spend.
    // The toast carries the outcome past the panel.
    this.campaignService
      .updateRedditCampaignTargeting({
        projectSlug: this.projectSlug(),
        briefId: this.briefId(),
        campaignId: this.campaignId(),
        redditTargeting,
        etag: start.etag,
      })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          this.messageService.add({
            severity: 'success',
            summary: `Targeting changed for ${campaignName}`,
            detail: 'Reddit now targets the lists you saved.',
            life: 5000,
          });
          if (this.destroyed) return;
          this.pending.set(false);
          // The ETag first, while the parent still holds the row: its next write needs it.
          this.saved.emit(result.etag);
          this.pendingChange.emit(false);
          this.loadLiveTargeting();
        },
        error: (err: unknown) => {
          const outcome = redditTargetingUpdateFailureOutcome(err);
          this.messageService.add({
            severity: outcome.state === 'unconfirmed' ? 'warn' : 'error',
            summary: outcome.state === 'unconfirmed' ? `Targeting change not confirmed for ${campaignName}` : `Targeting not changed for ${campaignName}`,
            detail: outcome.message,
            sticky: true,
          });
          if (this.destroyed) return;
          this.pending.set(false);
          this.pendingChange.emit(false);
          this.confirming.set(false);
          this.outcome.set(outcome);
        },
      });
  }

  private open(start: RedditTargetingUpdateStart): void {
    this.lists.set({ subreddits: [...start.draft.communities], interests: [...start.draft.interests] });
    this.geolocations.set([...start.draft.geolocations]);
    this.excludedGeolocations.set([...start.draft.excludedGeolocations]);
    this.outcome.set(null);
    this.read.set({ status: 'loaded', start, message: '' });
  }
}
