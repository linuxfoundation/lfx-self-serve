// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injectable, signal } from '@angular/core';
import type { RedditRetargetingAudienceCreateFailure, RedditRetargetingAudienceCreateLock } from '@lfx-one/shared/interfaces';
import { redditRetargetingAudienceCreateLockReleased } from '@lfx-one/shared/utils';

/**
 * Remembers Reddit retargeting audience creates whose outcome is unknown (#7567), beyond the "Create audience" form that
 * sent them. The form sits in the Implement tab, which is torn down on a tab switch, and in the picker, which drops it
 * when a capability flickers, so a lock held only in the form was lost and Create audience was offered again over an
 * audience Reddit may already have made on the shared ad account.
 *
 * Root-provided and keyed by project. A lock lets go only when the read that served the reload it asked for succeeds
 * (`redditRetargetingAudienceCreateLockReleased`); every reload gets a fresh id here, so no other read can release it.
 * A full-page navigation tears the instance down.
 */
@Injectable({ providedIn: 'root' })
export class RedditRetargetingAudienceCreateGuardService {
  private readonly locks = signal<Readonly<Record<string, RedditRetargetingAudienceCreateLock>>>({});
  private lastReloadId = 0;

  /** The project's unconfirmed create, or `null`; reactive when read inside a computed or template. */
  public lockFor(projectSlug: string): RedditRetargetingAudienceCreateLock | null {
    const locks = this.locks();
    return Object.prototype.hasOwnProperty.call(locks, projectSlug) ? locks[projectSlug] : null;
  }

  /** Holds the project's create after an unconfirmed outcome: only Reload audiences is offered until a reload reads the list. */
  public hold(projectSlug: string, failure: RedditRetargetingAudienceCreateFailure): void {
    this.locks.update((locks) => ({ ...locks, [projectSlug]: { failure, awaitedReload: null } }));
  }

  /** A fresh reload id, for a reload the picker starts itself (after a confirmed create). It releases no lock. */
  public nextReloadId(): number {
    this.lastReloadId += 1;
    return this.lastReloadId;
  }

  /** A fresh reload id for Reload audiences; the project's lock now waits for the read that serves it. */
  public requestReload(projectSlug: string): number {
    const reload = this.nextReloadId();
    this.locks.update((locks) =>
      Object.prototype.hasOwnProperty.call(locks, projectSlug) ? { ...locks, [projectSlug]: { ...locks[projectSlug], awaitedReload: reload } } : locks
    );
    return reload;
  }

  /** A read of the project's audience list succeeded for `reload` (0 when no reload asked for it). */
  public readSucceeded(projectSlug: string, reload: number): void {
    if (!redditRetargetingAudienceCreateLockReleased(this.lockFor(projectSlug), reload)) return;
    this.locks.update((locks) => Object.fromEntries(Object.entries(locks).filter(([key]) => key !== projectSlug)));
  }
}
