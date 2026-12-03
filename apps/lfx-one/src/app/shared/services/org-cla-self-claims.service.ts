// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injectable, signal } from '@angular/core';

/**
 * Agreements the viewer claimed as first CLA manager after the Managers panel was gone, per
 * organization, still waiting for the page to re-read its CLA list.
 *
 * Held above the page for the same reason as the self-removals: leaving the tab does not cancel
 * the claim, and a panel that no longer exists cannot tell the page its roster flag is now stale.
 */
@Injectable({ providedIn: 'root' })
export class OrgClaSelfClaimsService {
  private readonly claims = signal<ReadonlySet<string>>(new Set());

  public pending(orgUid: string): boolean {
    const prefix = this.key(orgUid, '');
    return [...this.claims()].some((key) => key.startsWith(prefix));
  }

  public record(orgUid: string, signatureId: string): void {
    const key = this.key(orgUid, signatureId);
    this.claims.update((current) => new Set(current).add(key));
  }

  /** Drops this organization's claims once a re-read has been asked for, so each asks only once. */
  public forget(orgUid: string): void {
    const prefix = this.key(orgUid, '');
    this.claims.update((current) => {
      const kept = new Set([...current].filter((key) => !key.startsWith(prefix)));
      return kept.size === current.size ? current : kept;
    });
  }

  /** Called when an organization's CLA list is loaded afresh. */
  public forgetAll(): void {
    this.claims.update((current) => (current.size === 0 ? current : new Set()));
  }

  private key(orgUid: string, signatureId: string): string {
    return `${orgUid}::${signatureId}`;
  }
}
