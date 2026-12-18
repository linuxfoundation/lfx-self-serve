// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject, Injectable, Signal, signal } from '@angular/core';
import { CampaignService } from '@services/campaign.service';
import { linkedInBidCurrencyFromSettings } from '@lfx-one/shared/utils';
import { catchError, map, of, take } from 'rxjs';

/**
 * The currency each LinkedIn campaign bids in (#7397), by campaign id: its live `unit_cost_currency`
 * from the settings readback, read once per campaign while the campaigns page stays on one project.
 * `null` when the readback named none or failed, so the bid line claims no currency.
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
  /** The campaigns page's project; `undefined` until `setScope` is first called, `null` once released. */
  private activeProject: string | null | undefined = undefined;

  /** The currency read for each campaign id; absent until its read settles. */
  public readonly currencies: Signal<Partial<Record<string, string | null>>> = this.state.asReadonly();

  /** Reads one campaign's bid currency, unless it was already asked for under the page's project. */
  public read(projectSlug: string, briefId: string, campaignId: string): void {
    if (this.activeProject === null || this.asked.has(campaignId)) {
      return;
    }
    this.asked.add(campaignId);
    const askedSet = this.asked;
    this.campaignService
      .getCampaignSettings(projectSlug, briefId, campaignId)
      .pipe(
        take(1),
        map((readback) => linkedInBidCurrencyFromSettings(readback)),
        catchError((error: unknown) => {
          console.error('Failed to read the LinkedIn bid currency for the Optimize tab:', { campaignId, error });
          return of(null);
        })
      )
      .subscribe((currency) => {
        // A scope change replaces `asked`; a read sent before it belongs to a project the page left.
        if (askedSet === this.asked) {
          this.state.update((all) => ({ ...all, [campaignId]: currency }));
        }
      });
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

  private forget(): void {
    this.asked = new Set<string>();
    this.state.set({});
  }
}
