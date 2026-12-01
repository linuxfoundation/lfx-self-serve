// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, Signal } from '@angular/core';
import { Router } from '@angular/router';
import { LENS_DEFAULT_ROUTES } from '@lfx-one/shared/constants';
import { Account, OrgLensEmptyStateName } from '@lfx-one/shared/interfaces';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgNavigationService } from '@services/org-navigation.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { SkeletonModule } from 'primeng/skeleton';

/**
 * Org Lens dead end (spec 050 US4, FR-022/FR-022a; spec 053 FR-007/FR-008): the address named an
 * organization that does not exist, that the viewer cannot read, or that Org Lens cannot serve right
 * now. Reads nothing about the address — no route params, no HTTP — so nothing here can tell
 * "unknown" from "no access" (DR-002) or leak the organization behind the address.
 *
 * What it does read is the caller's OWN list: a caller who holds at least one organization sees the
 * wrong-organization state with that list as the way out (FR-008); a caller who holds none sees the
 * no-access state (FR-007). Both keep the wording on "this organization".
 */
@Component({
  selector: 'lfx-org-not-found',
  imports: [OrgLensEmptyStateComponent, SkeletonModule],
  templateUrl: './org-not-found.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrgNotFoundComponent {
  private readonly router = inject(Router);
  private readonly accountContext = inject(AccountContextService);
  private readonly orgNavigation = inject(OrgNavigationService);
  private readonly orgLensNavigation = inject(OrgLensNavigationService);
  private readonly orgRoleGrants = inject(OrgRoleGrantsService);
  private readonly emptyState = inject(OrgLensEmptyStateService);

  /**
   * Both bootstrap loads have answered, and — when the caller can see the switcher at all — its list
   * has too. A caller without switcher access never triggers the list fetch and must not be held on
   * the skeleton for it.
   */
  // #4314 — `deadEndReady`, not `pageReady`: this page's classifier never reads the employer answer,
  // so it must not wait on that probe to show an already-decided state and its support action.
  protected readonly settled: Signal<boolean> = computed(() => this.emptyState.deadEndReady());

  /** The caller's own held organizations — the same access-filtered rows the switcher shows. */
  protected readonly orgList: Signal<{ uid: string; name: string }[]> = computed(() =>
    this.orgNavigation.items().map((item) => ({ uid: item.uid, name: item.name }))
  );

  /**
   * Whether the caller holds anything at all — from the grant sets (unfiltered) OR the list rows: the
   * switcher's search replaces `items()` wholesale, so an open search that matches nothing must not
   * turn a holder into "holds nothing" and flip this page's state.
   */
  private readonly holdsAnything: Signal<boolean> = computed(
    () =>
      this.orgList().length > 0 ||
      this.orgRoleGrants.writerSet().size > 0 ||
      this.orgRoleGrants.auditorSet().size > 0 ||
      this.orgRoleGrants.inheritedWriterSet().size > 0 ||
      this.orgRoleGrants.inheritedAuditorSet().size > 0
  );

  /**
   * `OrgLensEmptyStateService.classifyLookup` decides the outage head (FR-016 rules 2–4) so this
   * surface cannot drift from the page; here "holds anything" is `holdsAnything` — grant sets or list rows, unfiltered.
   * Only the tail is this dead end's own:
   *
   * - an LF-team caller holds every organization (the page's rule 1), so an unresolvable address can
   *   only mean no such organization or a resolver miss — never "no access" (FR-012). Checked ahead of
   *   the roster rules because their own list is empty by design and their way in is switcher search;
   * - a list that failed to load (`upstreamFailed`) says nothing about access either — the caller may
   *   well hold organizations that never arrived — so it is the outage state, with Retry (a caller
   *   whose grants already show holdings is still classified as holding: the rows may simply not be
   *   here yet, and the picker renders whatever did arrive);
   * - an LF contractor who holds nothing gets `contractor-no-grant` (#2961); one who holds other
   *   organizations keeps FR-008, since the list is the way out;
   * - otherwise FR-008 when the caller holds something to switch to, FR-007 when not.
   */
  protected readonly state: Signal<OrgLensEmptyStateName> = computed(() => {
    const held = this.holdsAnything();
    // Rule-1 analogue: LF team holds everything (a failed team check leaves `isStaff` false, so it
    // reaches `classifyLookup` and renders `staff-check-failed` from there, as on the page).
    if (this.orgRoleGrants.isStaff()) {
      return 'not-found-staff';
    }
    const blocker = this.emptyState.classifyLookup(held);
    if (blocker || this.orgNavigation.upstreamFailed()) {
      return blocker ?? 'could-not-load';
    }
    // #2961: a contractor who holds nothing gets the reason that applies to them, not the employee
    // no-access copy. One who holds other organizations keeps wrong-organization: its list is the way out.
    if (this.orgRoleGrants.isContractor() && !held) {
      return 'contractor-no-grant';
    }
    return held ? 'wrong-organization' : 'no-access';
  });

  /** FR-011 support reference; null unless the staff check failed. */
  protected readonly correlationId: Signal<string | null> = this.orgRoleGrants.correlationId;

  /** The dead end's Retry is in flight — the roster half only, since this page reads no employer answer. */
  protected readonly retrying: Signal<boolean> = this.emptyState.deadEndRetrying;

  /** Retry action of `could-not-load` / `staff-check-failed`: re-run the lookup and the list in place. */
  protected retry(): void {
    this.emptyState.retryDeadEnd();
  }

  /** Select one of the caller's own organizations and leave the dead end for its overview — the switcher's own selection path. */
  protected pick(uid: string): void {
    const item = this.orgNavigation.items().find((row) => row.uid === uid);
    if (!item) {
      return;
    }
    // Same shape the switcher builds on selection: tier is org-specific and arrives with Snowflake
    // enrichment, never carried over from the previous selection; `slug` is the indexed row's.
    const account: Account = {
      accountId: item.accountId ?? '',
      accountName: item.name,
      membershipTier: '',
      logoUrl: item.logoUrl ?? null,
      uid: item.uid,
      slug: item.slug ?? null,
    };
    this.accountContext.setAccount(account);
    this.accountContext.refreshCanonicalRecord(account).catch(() => {
      // Already logged inside refreshCanonicalRecord; the indexed snapshot stays.
    });
    // Never hand-build an Org Lens address: the navigation service owns address shape and history
    // semantics, including leaving `/org/not-found` (docs/architecture/frontend/lens-system.md). It is
    // a no-op for a selection with no URL segment (no slug, non-SFID uid) — that row still has to leave
    // the dead end, on the legacy address that renders the selected organization.
    if (!this.accountContext.selectedUrlSegment()) {
      void this.router.navigate([LENS_DEFAULT_ROUTES.org, 'overview']);
      return;
    }
    this.orgLensNavigation.navigateToSelectedOrg('switch');
  }
}
