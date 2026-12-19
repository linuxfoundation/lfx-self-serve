// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, effect, inject, input, OnInit, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON } from '@lfx-one/shared/constants';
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
  RedditTargetingUpdateSubmission,
} from '@lfx-one/shared/interfaces';
import {
  redditTargetingUpdateBody,
  redditTargetingUpdateChangedLabels,
  redditTargetingUpdateDraftRefusal,
  redditTargetingUpdateReadStale,
  redditTargetingUpdateStartFromRead,
} from '@lfx-one/shared/utils/campaign-reddit-targeting-update.utils';
import { CampaignService } from '@services/campaign.service';
import { redditTargetingReadFailure } from '@shared/utils/campaign-reddit-targeting-update-error.utils';
import { Subscription } from 'rxjs';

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
 * Save asks for confirmation, then emits `submitTargeting` with only the members changed (`redditTargetingUpdateBody`)
 * and the read's ETag. The parent owns the write, its pending state and its outcome, as for LinkedIn (#7404), so a list
 * refresh that rebuilds this panel loses none of them; it bumps `savedCount` when a change lands and the panel reads the
 * targeting again. campaign-service's 409 on the read is a not-editable state, not a failure. The rules are
 * `campaign-reddit-targeting-update.utils.ts`'s.
 */
@Component({
  selector: 'lfx-reddit-targeting-update-form',
  imports: [ButtonComponent, RedditGeoTargetsComponent, RedditTargetingListsComponent],
  templateUrl: './reddit-targeting-update-form.component.html',
})
export class RedditTargetingUpdateFormComponent implements OnInit {
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  /** Whether interests are picked from Reddit's search (`redditTargetingLookupEnabled`, D24) instead of typed. */
  public readonly lookupEnabled = input(false);
  /** The row's freshest ETag: once it is past the read's, Save is held until the targeting is read again. */
  public readonly rowEtag = input<string | undefined>(undefined);
  /** Whether the parent's write of this panel's change is in flight: the editors go inert and Save waits. */
  public readonly pending = input(false);
  /** The parent's reason Save waits (the row is conflicted, or another write on it is in flight), or `''`. */
  public readonly blockedReason = input('');
  /** The last failed or unconfirmed change, held by the parent so it outlives this panel. */
  public readonly outcome = input<RedditTargetingUpdateOutcome | null>(null);
  /** How many changes have landed on the row: each one makes the panel read the live targeting again. */
  public readonly savedCount = input(0);

  /** Save was confirmed: the changed members and the read's ETag, for the parent to send. */
  public readonly submitTargeting = output<RedditTargetingUpdateSubmission>();
  /** A read of the live targeting LOADED, with its ETag: the parent reconciles the row (a 412 conflict ends there). */
  public readonly readLoaded = output<string>();
  /** The panel reads the targeting again, so the parent's kept outcome no longer describes what is shown. */
  public readonly dismissOutcome = output<void>();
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
  /** Whether Save was pressed, so the refusal is shown only once the operator tried. */
  protected readonly attempted = signal(false);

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
  /**
   * Why Save is held, or `''`: the parent's reason (a conflict, another write on the row in flight), or a write on the
   * row since the read, so Save would send lists made against old targeting.
   */
  protected readonly heldReason = computed(() => {
    if (this.blockedReason() !== '') return this.blockedReason();
    const start = this.read().start;
    return start !== null && redditTargetingUpdateReadStale(start.etag, this.rowEtag()) ? LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON : '';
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
  /** The `savedCount` this panel last read at, so only a change landing after it reads again. */
  private readAtSaves: number | null = null;

  public constructor() {
    effect(() => {
      const saves = this.savedCount();
      untracked(() => {
        if (this.readAtSaves !== null && saves !== this.readAtSaves) this.loadLiveTargeting();
      });
    });
  }

  public ngOnInit(): void {
    // Inputs are not readable in a field initializer; the panel is created fresh on each opening, so each opening reads.
    // The parent's kept outcome stays: a list refresh rebuilds the panel and must not lose it.
    this.loadLiveTargeting();
  }

  /** Try again, Reload targeting: reads the targeting again, so the kept outcome no longer applies. */
  protected reload(): void {
    this.dismissOutcome.emit();
    this.loadLiveTargeting();
  }

  /** Save: checks the change, then shows the confirm step. */
  protected review(): void {
    const start = this.read().start;
    if (this.pending() || this.heldReason() !== '' || start === null || start.notEditableReason !== '') return;
    this.attempted.set(true);
    if (this.refusal() !== null) return;
    this.confirming.set(true);
  }

  /** The confirm step's Change targeting: hands the changed members and the read's ETag to the parent, once. */
  protected confirm(): void {
    const start = this.read().start;
    if (this.pending() || this.heldReason() !== '' || start === null || start.notEditableReason !== '' || this.refusal() !== null) return;
    this.confirming.set(false);
    this.submitTargeting.emit({ redditTargeting: redditTargetingUpdateBody(start, this.draft()), etag: start.etag });
  }

  /** Reads the live targeting and opens the editor on it; a failure leaves no editor, only the reason (and a retry). */
  private loadLiveTargeting(): void {
    this.readSubscription?.unsubscribe();
    this.readAtSaves = this.savedCount();
    this.confirming.set(false);
    this.attempted.set(false);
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

  private open(start: RedditTargetingUpdateStart): void {
    this.lists.set({ subreddits: [...start.draft.communities], interests: [...start.draft.interests] });
    this.geolocations.set([...start.draft.geolocations]);
    this.excludedGeolocations.set([...start.draft.excludedGeolocations]);
    this.read.set({ status: 'loaded', start, message: '' });
    this.readLoaded.emit(start.etag);
  }
}
