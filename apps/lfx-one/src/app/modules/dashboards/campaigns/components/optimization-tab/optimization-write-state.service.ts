// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injectable, signal } from '@angular/core';

import type {
  CampaignBidOutcome,
  CampaignBudgetChange,
  CampaignBudgetOutcome,
  CampaignConfirmedBid,
  CampaignToggleAction,
  CampaignValidatorHold,
  GoogleBidStrategySaveOutcome,
  LinkedInScheduleUpdateOutcome,
  LinkedInTargetingUpdateOutcome,
  MetaAdAddContent,
  MetaAdSetPendingChange,
  MetaAdSetToggleOutcome,
  RedditEntityPanelRequest,
  RedditEntityRowOutcome,
  RedditTargetingUpdateOutcome,
} from '@lfx-one/shared/interfaces';

/**
 * The Optimize tab's per-campaign WRITE state, held outside the tab so it survives a tab switch (#7533).
 *
 * The campaigns page renders the Optimize tab inside its `@switch`, so leaving the tab destroys the
 * component. Every write on a live campaign is sent with `take(1)` rather than `takeUntilDestroyed`,
 * so it still settles after that, but it used to settle into the destroyed component's own signals:
 * coming back built a fresh tab with no row lock, no kept validator and no conflict, so a row could
 * be edited again while its first write was still running, and a 412's message was gone. The
 * server's If-Match still refused a stale write; this keeps the screen honest about it.
 *
 * Provided by `CampaignsComponent` (the tab shell, which stays mounted), never `providedIn: 'root'`,
 * per the tab-shell rule in `docs/architecture/frontend/component-architecture.md`: it resets when the
 * operator leaves the page. The tab reads and writes these signals as its own (the same objects), so
 * a write that settles after the tab is gone lands here, and the rebuilt tab shows it.
 *
 * Only the write state lives here: the row locks (`*Pending`), the kept outcomes, the confirmed
 * overlays and validators, the conflicted rows and validator holds, and the bookkeeping that judges a
 * list refresh against them, and the panels' reload tokens. Which editor or panel is open, and reads, stay on the tab.
 *
 * The tab resets it on a (project, brief) change, as before, through `enterContext`: the context is
 * remembered here, so a tab rebuilt for a different project or brief drops the old context's state
 * instead of carrying it over, and one rebuilt for the same context keeps it.
 */
@Injectable()
export class OptimizationWriteStateService {
  // Row locks: one write per row at a time (`rowWriteInFlight`).
  public readonly togglePending = signal<Record<string, Exclude<CampaignToggleAction, 'unavailable'> | undefined>>({});
  public readonly budgetPending = signal<Record<string, boolean>>({});
  public readonly bidPending = signal<Record<string, boolean>>({});
  public readonly schedulePending = signal<Record<string, boolean>>({});
  public readonly linkedInTargetingPending = signal<Record<string, boolean>>({});
  public readonly redditTargetingPending = signal<Record<string, boolean>>({});
  public readonly redditEntityPending = signal<Partial<Record<string, RedditEntityPanelRequest>>>({});
  public readonly adSetPending = signal<Partial<Record<string, MetaAdSetPendingChange>>>({});
  /** Google Ads rows with a bid strategy change in flight (G27): the card blocks another until it settles, even reopened. */
  public readonly googleBidStrategyPending = signal<Record<string, boolean>>({});

  // Kept outcomes.
  public readonly toggleError = signal<Record<string, string>>({});
  public readonly budgetOutcome = signal<Partial<Record<string, CampaignBudgetOutcome>>>({});
  public readonly bidOutcome = signal<Partial<Record<string, CampaignBidOutcome>>>({});
  public readonly scheduleOutcome = signal<Partial<Record<string, LinkedInScheduleUpdateOutcome>>>({});
  public readonly scheduleRetryDate = signal<Partial<Record<string, string>>>({});
  /** The start date sent with a row's unconfirmed Google Ads date change (#7548), re-sent with it on retry. */
  public readonly scheduleRetryStartDate = signal<Partial<Record<string, string>>>({});
  public readonly linkedInTargetingOutcome = signal<Partial<Record<string, LinkedInTargetingUpdateOutcome>>>({});
  public readonly redditTargetingOutcome = signal<Partial<Record<string, RedditTargetingUpdateOutcome>>>({});
  public readonly redditTargetingSaves = signal<Partial<Record<string, number>>>({});
  public readonly redditEntityOutcome = signal<Partial<Record<string, RedditEntityRowOutcome>>>({});
  public readonly adSetOutcome = signal<Partial<Record<string, MetaAdSetToggleOutcome>>>({});
  /** The last refused new Meta ad (#7961), kept because the refresh a refusal asks for removes the form that held it. */
  public readonly refusedMetaAd = signal<Partial<Record<string, MetaAdAddContent>>>({});
  /** How each Google Ads row's last bid strategy change settled (G27), shown by the card even after it was reopened. */
  public readonly googleBidStrategyOutcome = signal<Partial<Record<string, GoogleBidStrategySaveOutcome>>>({});

  // Reload tokens of the Reddit entity and Meta ad-set panels: a write that settles after a tab switch must still make
  // the panel the rebuilt tab shows re-read, so the token is shared rather than the sending tab's.
  public readonly redditEntitiesReload = signal<Partial<Record<string, number>>>({});
  public readonly adSetsReload = signal<Partial<Record<string, number>>>({});

  // Confirmed overlays and validators.
  public readonly confirmedBudget = signal<Partial<Record<string, CampaignBudgetChange>>>({});
  public readonly confirmedBid = signal<Partial<Record<string, CampaignConfirmedBid>>>({});
  public readonly toggledStatus = signal<Record<string, string>>({});
  public readonly toggledEtag = signal<Record<string, string>>({});
  public readonly conflictedCampaignIds = signal<ReadonlySet<string>>(new Set<string>());

  /**
   * Rows whose validator is UNKNOWN after a write that may have bumped the row's version, keyed by
   * campaign id; see `OptimizationTabComponent.holdUnknownValidator`.
   */
  public readonly validatorHolds = new Map<string, CampaignValidatorHold>();
  /** Mints each hold's identity, so an answer meant for an earlier hold can never touch a later one. */
  public holdSequence = 0;
  /** Mints each authoritative read's sequence; within one hold, only the LATEST read may release it. */
  public recordReadSequence = 0;

  /**
   * Bumped on every (project, brief) change; a toggle captures it at dispatch.
   *
   * The discriminator for a response that outlives its context. `toggleCampaign`'s response arms
   * write `toggledEtag`, `toggledStatus`, `toggleError` and the conflicted-id set by campaign id,
   * and `takeUntilDestroyed` does not fire on a context change — the component stays mounted under
   * `@case ('optimization')`. So a toggle dispatched against brief A that answers after a switch
   * to brief B would write A's id into B's state, and a 412 would re-arm the banner for a brief
   * that was never conflicted. Worse, that id is not in B's list, so no delivery can ever clear
   * it: the per-row clear only removes ids a delivered row advanced.
   *
   * Same shape as `briefCampaignsGeneration` on the parent, and for the same reason — a late
   * response has to be identified as late rather than prevented.
   *
   * Held here rather than on the tab, so a response that settles into a destroyed tab is judged
   * against the context the page is in now.
   */
  public contextGeneration = 0;

  /**
   * The etag each row carried the last time a list was DELIVERED, keyed by campaign id.
   *
   * The reference point for "did this row actually move?". Compared against the next delivered
   * list rather than against `toggledEtag`, because the question a refresh has to answer is
   * whether the INDEX advanced — see `initConflictClearOnRefresh`.
   */
  public lastDeliveredEtags: Record<string, string | undefined> = {};
  /** Whether any list has been delivered yet; the first one is a baseline, not a re-read. */
  public hasDeliveredList = false;
  /**
   * Ids whose cached etag was minted while a list read was already in flight.
   *
   * The discriminator that makes a refresh safe. `loadBriefCampaigns` sets `briefCampaigns` to
   * `null` the moment it begins a read, so a toggle answering after that `null` produced its etag
   * CONCURRENTLY with the read now landing. That etag came from campaign-service, which bumps the
   * version synchronously on the write, so it is necessarily ahead of what this Query Service read
   * could have carried — and the row must keep it even though the index reports the row advanced.
   *
   * This is the case a `togglePending` guard cannot catch: the success arm sets `togglePending` to
   * `false` BEFORE writing `toggledEtag`, so by the time the fresh rows arrive the row is no
   * longer pending yet holds the fresher validator.
   */
  public etagsWrittenDuringRead = new Set<string>();
  /** True between the parent's `null` push and the delivery that answers it. */
  public listReadInFlight = false;

  /** The (project, brief) this state belongs to; `null` until a tab first enters one. */
  private context: string | null = null;

  /**
   * Record the tab's (project, brief). `true` when it LEFT another context, so the caller must drop
   * that context's state; `false` the first time and when it is unchanged (a rebuilt tab).
   */
  public enterContext(context: string): boolean {
    const previous = this.context;
    this.context = context;
    return previous !== null && previous !== context;
  }
}
