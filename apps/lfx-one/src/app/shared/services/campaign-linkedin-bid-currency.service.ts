// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject, Injectable, Signal, signal } from '@angular/core';
import { CampaignService } from '@services/campaign.service';
import { LINKEDIN_BID_CURRENCY_READ_CONCURRENCY } from '@lfx-one/shared/constants';
import type { CampaignLinkedInBidCurrencyRead } from '@lfx-one/shared/interfaces';
import { linkedInBidCurrencyFromSettings } from '@lfx-one/shared/utils';
import { catchError, finalize, map, of, Subscription, take } from 'rxjs';

/**
 * The currency each LinkedIn campaign bids in (#7397), by campaign id: its live `unit_cost_currency`
 * from the settings readback, read once per campaign while the campaigns page stays on one project.
 * `null` when the readback named none; a failed read records nothing and is asked again on the next
 * visit. Either way the bid line claims no currency until one is read.
 *
 * Root-provided for the reason `CampaignRemovedKeywordsService` gives: the Optimize tab is rendered
 * inside `@case ('optimization')`, so every tab switch destroys it, and a cache held there repeated a
 * live LinkedIn read per row on every return to the tab. The campaigns page (`CampaignsComponent`)
 * reports its project through `setScope` and calls `releaseScope` when it is destroyed. Scoped by
 * project only, because a campaign's currency does not depend on the brief that lists it: a project
 * change or leaving the page forgets everything, and a read that settles after its project was left
 * is dropped.
 */
@Injectable({ providedIn: 'root' })
export class CampaignLinkedInBidCurrencyService {
  private readonly campaignService = inject(CampaignService);

  private readonly state = signal<Partial<Record<string, string | null>>>({});
  private asked = new Set<string>();
  private queue: CampaignLinkedInBidCurrencyRead[] = [];
  private inFlight = 0;
  private readonly running = new Set<Subscription>();
  /** The campaigns page's project; `undefined` until `setScope` is first called, `null` once released. */
  private activeProject: string | null | undefined = undefined;

  /** The currency read for each campaign id; absent until its read settles. */
  public readonly currencies: Signal<Partial<Record<string, string | null>>> = this.state.asReadonly();

  /**
   * Reads one campaign's bid currency, unless it was already asked for under the page's project, or
   * the caller's project is no longer the page's (a bid save that settled after a project switch).
   * At most `LINKEDIN_BID_CURRENCY_READ_CONCURRENCY` reads are in flight; the rest wait their turn.
   */
  public read(projectSlug: string, briefId: string, campaignId: string): void {
    if (this.activeProject === null || (this.activeProject !== undefined && projectSlug !== this.activeProject) || this.asked.has(campaignId)) {
      return;
    }
    this.asked.add(campaignId);
    this.queue.push({ projectSlug, briefId, campaignId });
    this.drain();
  }

  /**
   * Called by the Optimize tab with the brief it shows, and with `null` when it closes. Queued reads
   * for any other brief are dropped before they start, and their campaigns released, so returning to
   * that brief asks for them again and a newly opened brief's rows don't wait behind them. Reads
   * already in flight keep running, and their results are kept.
   */
  public setVisibleBrief(briefId: string | null): void {
    const kept: CampaignLinkedInBidCurrencyRead[] = [];
    for (const queued of this.queue) {
      if (queued.briefId === briefId) {
        kept.push(queued);
      } else {
        this.asked.delete(queued.campaignId);
      }
    }
    this.queue = kept;
  }

  /** Called by the campaigns page whenever its project changes; a change forgets everything. */
  public setScope(projectSlug: string): void {
    if (projectSlug === this.activeProject) {
      return;
    }
    const first = this.activeProject === undefined;
    this.activeProject = projectSlug;
    if (!first) {
      this.forget();
    }
  }

  /** Called when the campaigns page is destroyed. */
  public releaseScope(): void {
    this.activeProject = null;
    this.forget();
  }

  /** Drops the queue first, then cancels the reads in flight, whose `finalize` frees their slots for the next project. */
  private forget(): void {
    this.asked = new Set<string>();
    this.queue = [];
    for (const subscription of [...this.running]) {
      subscription.unsubscribe();
    }
    this.running.clear();
    this.state.set({});
  }

  private drain(): void {
    while (this.inFlight < LINKEDIN_BID_CURRENCY_READ_CONCURRENCY && this.queue.length > 0) {
      const next = this.queue.shift();
      if (next === undefined) {
        return;
      }
      const { projectSlug, briefId, campaignId } = next;
      const askedSet = this.asked;
      this.inFlight++;
      // Created first: a read that settles synchronously runs `finalize` before `subscribe` returns.
      const subscription = new Subscription();
      this.running.add(subscription);
      subscription.add(
        this.campaignService
          .getCampaignSettings(projectSlug, briefId, campaignId)
          .pipe(
            take(1),
            map((readback): string | null => linkedInBidCurrencyFromSettings(readback)),
            catchError((error: unknown) => {
              console.error('Failed to read the LinkedIn bid currency for the Optimize tab:', { campaignId, error });
              return of(undefined);
            }),
            finalize(() => {
              this.inFlight--;
              this.running.delete(subscription);
              this.drain();
            })
          )
          .subscribe((currency) => {
            // A scope change replaces `asked`; a read sent before it belongs to a project the page left.
            if (askedSet !== this.asked) {
              return;
            }
            if (currency === undefined) {
              // A failed read (throttled, say) records nothing, so the next visit to the tab asks again.
              askedSet.delete(campaignId);
              return;
            }
            this.state.update((all) => ({ ...all, [campaignId]: currency }));
          })
      );
    }
  }
}
