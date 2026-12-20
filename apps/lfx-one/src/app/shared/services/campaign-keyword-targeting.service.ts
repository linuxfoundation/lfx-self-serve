// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, Signal, signal, WritableSignal } from '@angular/core';
import type {
  GoogleKeywordAddOutcomeRow,
  GoogleKeywordAddState,
  GoogleKeywordAddSubmission,
  KeywordTargetingRemovalOutcomeRow,
  KeywordTargetingRemovalState,
  KeywordTargetingRemovalSubmission,
  RedditKeywordAddOutcomeRow,
  RedditKeywordAddState,
  RedditKeywordAddSubmission,
} from '@lfx-one/shared/interfaces';
import { classifyRedditKeywordAddFailure, redditKeywordAddOutcomeRows, summarizeRedditKeywordAdd } from '@lfx-one/shared/utils';
import {
  classifyGoogleKeywordAddFailure,
  googleKeywordAddOutcomeRows,
  summarizeGoogleKeywordAdd,
} from '@lfx-one/shared/utils/campaign-google-keyword-add.utils';
import { CampaignService } from '@services/campaign.service';
import {
  classifyKeywordTargetingRemovalFailure,
  keywordTargetingRemovalOutcomeRows,
  summarizeKeywordTargetingRemovals,
} from '@shared/utils/campaign-keyword-targeting.utils';
import {
  campaignKeywordWriteKey,
  campaignNegativeKeywordsKey,
  negativeKeywordsScopesMatch,
  pendingKeywordWrites,
} from '@shared/utils/campaign-negative-keywords.utils';
import { isBffErrorEnvelope } from '@shared/utils/campaign-write-error.utils';
import { MessageService } from 'primeng/api';
import { take } from 'rxjs';

/**
 * Owns the Optimize tab's keyword-targeting removals and their per-keyword outcomes, keyed by
 * (project, brief, campaign).
 *
 * Root-provided for the reason `CampaignNegativeKeywordsService` gives: a removal is irreversible and
 * outlives the panel that sent it. Closing the panel (the row's toggle), a campaign-list re-read or a
 * tab switch destroys it mid-flight; held there, the per-keyword outcome was lost and a remounted
 * panel could start a second removal while the first still ran. Here one removal per campaign is in
 * flight at most, and a reopened panel shows it running and then its outcome.
 *
 * Bounded like that service: the campaigns page reports its (project, brief) through `setScope`
 * and calls `releaseScope` when destroyed; settled entries outside the scope are dropped, an entry in
 * flight never is, and one that settles outside the scope is dropped as it settles (its toast still
 * announces it). The Optimize tab's Refresh drops the scope's settled entries (`clearSettled`).
 *
 * It also owns Reddit's keyword ADD (#7495), for the same reasons and under the same rules: one keyword write per
 * campaign at a time (a removal or an add), and every settled add counts in `settledWrites`, so an open panel reads the
 * targeting again.
 */
@Injectable({ providedIn: 'root' })
export class CampaignKeywordTargetingService {
  private readonly campaignService = inject(CampaignService);
  private readonly messageService = inject(MessageService);

  private readonly state = signal<Record<string, KeywordTargetingRemovalState>>({});
  private readonly addState = signal<Record<string, RedditKeywordAddState>>({});
  private readonly googleAddState = signal<Record<string, GoogleKeywordAddState>>({});
  private readonly settled = signal<Record<string, number>>({});
  /** `undefined` until `setScope` is first called (nothing scoped), `null` once released. */
  private activeScope: string | null | undefined = undefined;

  /** The latest removal per (project, brief, campaign) key. */
  public readonly removals: Signal<Record<string, KeywordTargetingRemovalState>> = this.state.asReadonly();
  /**
   * The campaigns (by `campaignKeywordWriteKey`, brief-independent) with a removal or a Reddit keyword add in flight
   * under ANY brief key: what the other keyword levers hold on, and what refuses a second removal or add.
   */
  public readonly pendingWrites: Signal<Record<string, true>> = computed(() => ({
    ...pendingKeywordWrites(this.state()),
    ...pendingKeywordWrites(this.addState()),
    ...pendingKeywordWrites(this.googleAddState()),
  }));
  /** The latest Reddit keyword add per (project, brief, campaign) key. */
  public readonly additions: Signal<Record<string, RedditKeywordAddState>> = this.addState.asReadonly();
  /** The latest Google keyword add per (project, brief, campaign) key (G28, #7543). */
  public readonly googleAdditions: Signal<Record<string, GoogleKeywordAddState>> = this.googleAddState.asReadonly();
  /**
   * The Google campaigns (by Google id) with an add running, from every (project, brief) key: a pause or removal of their
   * keywords waits for it even after the open brief or the campaign list changes.
   */
  /**
   * How many Optimize keyword pauses and removals are running per Google campaign (by Google id). Kept here, not in the
   * Optimize tab, because those requests outlive a tab switch (`take(1)`): a remounted **Add keywords** stays held (G28).
   */
  private readonly googleKeywordActionCounts = signal<Record<string, number>>({});
  public readonly googleKeywordActionsRunning: Signal<Record<string, number>> = this.googleKeywordActionCounts.asReadonly();
  public readonly googleAddsPendingByPlatformId: Signal<Record<string, true>> = computed(() => {
    const out: Record<string, true> = {};
    for (const addition of Object.values(this.googleAddState())) {
      if (addition.pending && addition.platformCampaignId) out[addition.platformCampaignId] = true;
    }
    return out;
  });
  /** How many removals and adds of each campaign (by `campaignKeywordWriteKey`) have settled: a change means a revision read is stale. */
  public readonly settledWrites: Signal<Record<string, number>> = this.settled.asReadonly();

  /**
   * Counts a write that changed the campaign's ad-group targeting outside this service (a Reddit targeting change,
   * #7525) as settled: Reddit's revision fingerprints the whole ad-group targeting, so every open keyword panel and
   * negative-keyword editor of the campaign reads its revision again.
   */
  public invalidateRevision(projectSlug: string, campaignId: string): void {
    const writeKey = campaignKeywordWriteKey(projectSlug, campaignId);
    this.settled.update((all) => ({ ...all, [writeKey]: (all[writeKey] ?? 0) + 1 }));
  }

  /** Sends one removal, unless one is already in flight for the campaign. Sent once: never retried, never cancelled. */
  public remove(submission: KeywordTargetingRemovalSubmission): void {
    const { projectSlug, briefId, campaignId, campaignName, platform, request, sent } = submission;
    const key = campaignNegativeKeywordsKey(projectSlug, briefId, campaignId);
    const writeKey = campaignKeywordWriteKey(projectSlug, campaignId);
    // Campaign-wide, not per brief: the brief id can change under a removal in flight.
    if (this.pendingWrites()[writeKey]) {
      return;
    }
    const settleCount = this.state()[key]?.settleCount ?? 0;
    this.set(key, { pending: true, outcomeRows: [], batchOutcome: null, sent, settleCount });
    const countSettle = (): void => this.settled.update((all) => ({ ...all, [writeKey]: (all[writeKey] ?? 0) + 1 }));

    this.campaignService
      .removeKeywordTargeting(projectSlug, campaignId, request)
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          const rows = keywordTargetingRemovalOutcomeRows(sent, result);
          this.settle(key, { pending: false, outcomeRows: rows, batchOutcome: null, sent, settleCount: settleCount + 1 });
          countSettle();
          this.announce(campaignName, rows);
        },
        error: (err: unknown) => {
          const outcome = classifyKeywordTargetingRemovalFailure(err, platform);
          this.settle(key, { pending: false, outcomeRows: [], batchOutcome: outcome, sent, settleCount: settleCount + 1 });
          countSettle();
          this.messageService.add({
            severity: outcome.state === 'unconfirmed' ? 'warn' : 'error',
            summary: outcome.state === 'unconfirmed' ? `Keyword removal not confirmed for ${campaignName}` : `Keywords not removed from ${campaignName}`,
            detail: outcome.message,
            sticky: true,
          });
        },
      });
  }

  /** Sends one Reddit keyword add, unless a keyword write of the campaign is already in flight. Sent once: never retried, never cancelled. */
  public add(submission: RedditKeywordAddSubmission): void {
    const { projectSlug, briefId, campaignId, campaignName, keywords } = submission;
    const key = campaignNegativeKeywordsKey(projectSlug, briefId, campaignId);
    const writeKey = campaignKeywordWriteKey(projectSlug, campaignId);
    if (this.pendingWrites()[writeKey]) {
      return;
    }
    this.addState.update((all) => ({ ...all, [key]: { pending: true, outcomeRows: [], batchOutcome: null, sent: keywords } }));
    const settle = (entry: RedditKeywordAddState): void => {
      if (this.inScope(key)) {
        this.addState.update((all) => ({ ...all, [key]: entry }));
      } else {
        this.dropSettledIn(this.addState, (k) => k === key, true);
      }
      this.settled.update((all) => ({ ...all, [writeKey]: (all[writeKey] ?? 0) + 1 }));
    };

    this.campaignService
      .addRedditKeywordTargeting(projectSlug, campaignId, { briefId, keywords })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          const rows = redditKeywordAddOutcomeRows(result);
          settle({ pending: false, outcomeRows: rows, batchOutcome: null, sent: keywords });
          this.announceAdd(campaignName, rows);
        },
        error: (err: unknown) => {
          const status = err instanceof HttpErrorResponse ? err.status : 0;
          const body: unknown = err instanceof HttpErrorResponse ? err.error : undefined;
          const enveloped = isBffErrorEnvelope(body);
          const code = enveloped ? (body as { code: string }).code : null;
          const outcome = classifyRedditKeywordAddFailure(status, code, enveloped);
          settle({ pending: false, outcomeRows: [], batchOutcome: outcome, sent: keywords });
          this.messageService.add({
            severity: outcome.state === 'unconfirmed' ? 'warn' : 'error',
            summary: outcome.state === 'unconfirmed' ? `Keyword add not confirmed for ${campaignName}` : `Keywords not added to ${campaignName}`,
            detail: outcome.message,
            sticky: true,
          });
        },
      });
  }

  /**
   * Sends one Google keyword add (G28, #7543), unless a keyword write of the campaign is already in flight. Sent once:
   * never retried, never cancelled. The answer is positional over `entries`.
   */
  public addGoogle(submission: GoogleKeywordAddSubmission): void {
    const { projectSlug, briefId, campaignId, campaignName, adGroupId, platformCampaignId, entries } = submission;
    const key = campaignNegativeKeywordsKey(projectSlug, briefId, campaignId);
    const writeKey = campaignKeywordWriteKey(projectSlug, campaignId);
    if (this.pendingWrites()[writeKey]) {
      return;
    }
    const target = adGroupId ? { adGroupId } : {};
    const kept = { sent: entries, ...(platformCampaignId ? { platformCampaignId } : {}) };
    this.googleAddState.update((all) => ({ ...all, [key]: { pending: true, outcomeRows: [], batchOutcome: null, ...kept, ...target } }));
    const settle = (entry: GoogleKeywordAddState): void => {
      if (this.inScope(key)) {
        this.googleAddState.update((all) => ({ ...all, [key]: entry }));
      } else {
        this.dropSettledIn(this.googleAddState, (k) => k === key, true);
      }
      this.settled.update((all) => ({ ...all, [writeKey]: (all[writeKey] ?? 0) + 1 }));
    };

    this.campaignService
      .addGoogleKeywords(projectSlug, campaignId, { briefId, ...target, entries })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          const rows = googleKeywordAddOutcomeRows(entries, result);
          const answered = result.ad_group_id || adGroupId;
          settle({ pending: false, outcomeRows: rows, batchOutcome: null, ...kept, ...(answered ? { adGroupId: answered } : {}) });
          this.announceOutcome(campaignName, rows, summarizeGoogleKeywordAdd(rows), 'Keywords of');
        },
        error: (err: unknown) => {
          const status = err instanceof HttpErrorResponse ? err.status : 0;
          const body: unknown = err instanceof HttpErrorResponse ? err.error : undefined;
          const enveloped = isBffErrorEnvelope(body);
          const code = enveloped ? (body as { code: string }).code : null;
          const outcome = classifyGoogleKeywordAddFailure(status, code, enveloped);
          settle({ pending: false, outcomeRows: [], batchOutcome: outcome, ...kept, ...target });
          this.messageService.add({
            severity: outcome.state === 'unconfirmed' ? 'warn' : 'error',
            summary: outcome.state === 'unconfirmed' ? `Keyword add not confirmed for ${campaignName}` : `Keywords not added to ${campaignName}`,
            detail: outcome.message,
            sticky: true,
          });
        },
      });
  }

  /** Counts an Optimize keyword pause or removal once per Google campaign id it touches (one id per keyword sent). */
  public holdGoogleKeywordAdd(googleCampaignIds: readonly string[]): void {
    this.googleKeywordActionCounts.update((running) => {
      const next = { ...running };
      for (const id of googleCampaignIds) next[id] = (next[id] ?? 0) + 1;
      return next;
    });
  }

  /** Releases what {@link holdGoogleKeywordAdd} counted, when the request settles. */
  public releaseGoogleKeywordAdd(googleCampaignIds: readonly string[]): void {
    this.googleKeywordActionCounts.update((running) => {
      const next = { ...running };
      for (const id of googleCampaignIds) {
        const left = (next[id] ?? 0) - 1;
        if (left > 0) next[id] = left;
        else delete next[id];
      }
      return next;
    });
  }

  public setScope(projectSlug: string, briefId: string): void {
    const scope = campaignNegativeKeywordsKey(projectSlug, briefId, '');
    if (scope === this.activeScope) {
      return;
    }
    this.activeScope = scope;
    this.dropSettled((key) => !this.inScope(key));
  }

  public releaseScope(): void {
    this.activeScope = null;
    this.dropSettled(() => true);
  }

  /** Drops every SETTLED removal of one (project, brief). Removals in flight are kept. */
  public clearSettled(projectSlug: string, briefId: string): void {
    const prefix = campaignNegativeKeywordsKey(projectSlug, briefId, '');
    this.dropSettled((key) => key.startsWith(prefix));
  }

  /** Same rule as `CampaignNegativeKeywordsService`: an empty brief id on either side matches any brief of the project. */
  private inScope(key: string): boolean {
    const scope = this.activeScope;
    if (scope === undefined) {
      return true;
    }
    if (scope === null) {
      return false;
    }
    const [activeProject, activeBrief] = scope.split('|');
    const [project, brief] = key.split('|');
    return negativeKeywordsScopesMatch(project, brief, activeProject, activeBrief);
  }

  private set(key: string, removal: KeywordTargetingRemovalState): void {
    this.state.update((all) => ({ ...all, [key]: removal }));
  }

  private settle(key: string, removal: KeywordTargetingRemovalState): void {
    if (!this.inScope(key)) {
      this.dropSettled((k) => k === key, true);
      return;
    }
    this.set(key, removal);
  }

  private dropSettled(matches: (key: string) => boolean, includePending = false): void {
    this.dropSettledIn(this.state, matches, includePending);
    this.dropSettledIn(this.addState, matches, includePending);
    this.dropSettledIn(this.googleAddState, matches, includePending);
  }

  private dropSettledIn<T extends { pending: boolean }>(
    store: WritableSignal<Record<string, T>>,
    matches: (key: string) => boolean,
    includePending: boolean
  ): void {
    store.update((all) => {
      const kept: Record<string, T> = {};
      for (const [key, entry] of Object.entries(all)) {
        if ((entry.pending && !includePending) || !matches(key)) {
          kept[key] = entry;
        }
      }
      return kept;
    });
  }

  private announceAdd(campaignName: string, rows: RedditKeywordAddOutcomeRow[]): void {
    this.announceOutcome(campaignName, rows, summarizeRedditKeywordAdd(rows), 'Keyword targeting of');
  }

  private announceOutcome(
    campaignName: string,
    rows: readonly (RedditKeywordAddOutcomeRow | GoogleKeywordAddOutcomeRow)[],
    detail: string,
    prefix: string
  ): void {
    const unconfirmed = rows.some((row) => row.outcome === 'UNCONFIRMED');
    const failed = rows.some((row) => row.outcome === 'FAILED');
    let severity: 'success' | 'warn' | 'error' = 'success';
    if (unconfirmed) {
      severity = 'warn';
    } else if (failed) {
      severity = 'error';
    }
    this.messageService.add({
      severity,
      summary: `${prefix} ${campaignName}`,
      detail,
      ...(unconfirmed || failed ? { sticky: true } : { life: 5000 }),
    });
  }

  private announce(campaignName: string, rows: KeywordTargetingRemovalOutcomeRow[]): void {
    const unconfirmed = rows.some((row) => row.outcome === 'UNCONFIRMED');
    const failed = rows.some((row) => row.outcome === 'FAILED');
    let severity: 'success' | 'warn' | 'error' = 'success';
    if (unconfirmed) {
      severity = 'warn';
    } else if (failed) {
      severity = 'error';
    }
    this.messageService.add({
      severity,
      summary: `Keyword targeting of ${campaignName}`,
      detail: summarizeKeywordTargetingRemovals(rows),
      ...(unconfirmed || failed ? { sticky: true } : { life: 5000 }),
    });
  }
}
