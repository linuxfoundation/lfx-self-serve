// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import type {
  RedditCustomAudienceListRead,
  RedditRetargetingAudienceCreateLock,
  RedditRetargetingAudienceCreateOutcome,
  RedditRetargetingAudienceCreateRequest,
} from '@lfx-one/shared/interfaces';
import { redditRetargetingAudienceCreateFailure, redditRetargetingAudienceCreateLockOutcome } from '@lfx-one/shared/utils';
import { isBffErrorEnvelope } from '@shared/utils/campaign-write-error.utils';
import { extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';
import { Observable, Subject } from 'rxjs';

import { CampaignService } from './campaign.service';

/**
 * Owns Reddit retargeting audience creates and the lock that stops a second one while Reddit may have made the first
 * (#7567). The "Create audience" form sits in the Implement tab, which is torn down on a tab switch, and in the picker,
 * which drops it when a capability flickers. The create is subscribed here, so tearing the form down never cancels the
 * subscription while the BFF and campaign-service keep working, and the lock outlives every form.
 *
 * Root-provided and keyed by project. A lock is `pending` while the create is in flight and `unconfirmed` once it settled
 * without an answer; it lets go only as `redditRetargetingAudienceCreateLockOutcome` decides (a successful read of a
 * reload requested after the create settled), or when the operator confirms on Reddit Ads that it is safe. A full-page
 * navigation tears the instance down.
 */
@Injectable({ providedIn: 'root' })
export class RedditRetargetingAudienceCreateGuardService {
  private readonly campaignService = inject(CampaignService);
  private readonly locks = signal<Readonly<Record<string, RedditRetargetingAudienceCreateLock>>>({});
  private readonly outcomes = new Subject<RedditRetargetingAudienceCreateOutcome>();
  private lastReloadId = 0;

  /** Every settled create that was confirmed or definitely refused; a form shows the ones for its project. */
  public readonly outcomes$: Observable<RedditRetargetingAudienceCreateOutcome> = this.outcomes.asObservable();

  /** The project's held create, or `null`; reactive when read inside a computed or template. */
  public lockFor(projectSlug: string): RedditRetargetingAudienceCreateLock | null {
    const locks = this.locks();
    return Object.prototype.hasOwnProperty.call(locks, projectSlug) ? locks[projectSlug] : null;
  }

  /** Sends the create, holding the project as `pending` until it settles. Nothing is sent while the project is held. */
  public create(projectSlug: string, request: RedditRetargetingAudienceCreateRequest): void {
    if (this.lockFor(projectSlug) !== null) return;
    this.setLock(projectSlug, { state: 'pending', name: request.name, failure: null, settledAfterReload: null, awaitedReload: null, incompleteRead: false });
    this.campaignService.createRedditRetargetingAudience(projectSlug, request).subscribe({
      next: (audience) => {
        this.release(projectSlug);
        this.outcomes.next({ projectSlug, created: audience, refused: null });
      },
      error: (err: unknown) => {
        console.error('Failed to create the Reddit retargeting audience:', err);
        const status = err instanceof HttpErrorResponse ? err.status : 0;
        const envelope = err instanceof HttpErrorResponse && isBffErrorEnvelope(err.error);
        const failure = redditRetargetingAudienceCreateFailure(status, envelope, extractFieldOrEnvelopeMessage(err, '') || null);
        if (failure.state === 'failed') {
          this.release(projectSlug);
          this.outcomes.next({ projectSlug, created: null, refused: failure });
          return;
        }
        const held = this.lockFor(projectSlug);
        if (held !== null) this.setLock(projectSlug, { ...held, state: 'unconfirmed', failure, settledAfterReload: this.lastReloadId });
      },
    });
  }

  /** A fresh reload id, for a reload the picker starts itself (after a confirmed create). It releases no lock. */
  public nextReloadId(): number {
    this.lastReloadId += 1;
    return this.lastReloadId;
  }

  /** A fresh reload id for Reload audiences; the project's lock now waits for the read that serves it. */
  public requestReload(projectSlug: string): number {
    const reload = this.nextReloadId();
    const held = this.lockFor(projectSlug);
    if (held !== null) this.setLock(projectSlug, { ...held, awaitedReload: reload, incompleteRead: false });
    return reload;
  }

  /** A read of the project's audience list succeeded (`reload` 0 when no reload asked for it). */
  public readSucceeded(projectSlug: string, read: RedditCustomAudienceListRead): void {
    const held = this.lockFor(projectSlug);
    const outcome = redditRetargetingAudienceCreateLockOutcome(held, read);
    if (outcome === 'release') this.release(projectSlug);
    else if (outcome === 'incomplete' && held !== null) this.setLock(projectSlug, { ...held, incompleteRead: true });
  }

  /** The operator checked Reddit Ads after an incomplete list and allows creating again. Only an unconfirmed create can be let go. */
  public acknowledge(projectSlug: string): void {
    if (this.lockFor(projectSlug)?.state === 'unconfirmed') this.release(projectSlug);
  }

  private setLock(projectSlug: string, lock: RedditRetargetingAudienceCreateLock): void {
    this.locks.update((locks) => ({ ...locks, [projectSlug]: lock }));
  }

  private release(projectSlug: string): void {
    this.locks.update((locks) => Object.fromEntries(Object.entries(locks).filter(([key]) => key !== projectSlug)));
  }
}
